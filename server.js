'use strict';

const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { UnoGame } = require('./src/UnoGame');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

app.use(express.static(path.join(__dirname, 'public')));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// roomCode -> room object
const rooms = new Map();

function generateCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (rooms.has(code));
  return code;
}

// Build the game state object to send to one player (their hand is included, others' are hidden).
function buildState(room, forPlayerId = null) {
  const game = room.game;
  return {
    id: room.id,
    name: room.name,
    host: room.host,
    maxPlayers: room.maxPlayers,
    state: room.state,
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      cardCount: p.hand.length,
      isConnected: p.isConnected,
      hasUno: p.hasUno,
    })),
    currentPlayerIndex: game ? game.currentPlayerIndex : 0,
    direction: game ? game.direction : 1,
    currentColor: game ? game.currentColor : null,
    topCard: game ? game.discardPile[game.discardPile.length - 1] ?? null : null,
    deckCount: game ? game.deck.length : 0,
    pendingDrawCount: game ? game.pendingDrawCount : 0,
    winner: room.winner,
    hand: forPlayerId
      ? (room.players.find(p => p.id === forPlayerId)?.hand ?? [])
      : [],
  };
}

// Send each player their personalised game state.
function broadcast(room) {
  for (const player of room.players) {
    const s = io.sockets.sockets.get(player.id);
    if (s) s.emit('game_state_update', buildState(room, player.id));
  }
}

io.on('connection', socket => {
  socket.data = {};

  socket.on('create_room', ({ playerName, roomName, maxPlayers }) => {
    playerName = playerName?.trim();
    roomName = roomName?.trim();
    if (!playerName) return socket.emit('error', { message: 'Player name is required.' });
    if (!roomName) return socket.emit('error', { message: 'Room name is required.' });

    maxPlayers = Math.max(3, Math.min(10, parseInt(maxPlayers) || 6));
    const id = generateCode();

    const room = {
      id,
      name: roomName,
      host: socket.id,
      maxPlayers,
      state: 'waiting',
      players: [{ id: socket.id, name: playerName, hand: [], isConnected: true, hasUno: false }],
      game: null,
      winner: null,
    };

    rooms.set(id, room);
    socket.join(id);
    socket.data = { roomId: id };

    socket.emit('room_created', { room: buildState(room, socket.id), playerId: socket.id });
  });

  socket.on('join_room', ({ playerName, roomCode }) => {
    playerName = playerName?.trim();
    const code = roomCode?.trim().toUpperCase();
    if (!playerName) return socket.emit('error', { message: 'Player name is required.' });

    const room = rooms.get(code);
    if (!room) return socket.emit('error', { message: 'Room not found. Check the code and try again.' });
    if (room.state !== 'waiting') return socket.emit('error', { message: 'This game is already in progress.' });
    if (room.players.length >= room.maxPlayers) return socket.emit('error', { message: 'Room is full.' });

    const player = { id: socket.id, name: playerName, hand: [], isConnected: true, hasUno: false };
    room.players.push(player);
    socket.join(code);
    socket.data = { roomId: code };

    socket.emit('room_joined', { room: buildState(room, socket.id), playerId: socket.id });
    socket.to(code).emit('player_joined', { playerName, room: buildState(room) });
  });

  socket.on('start_game', ({ roomCode }) => {
    const room = rooms.get(roomCode);
    if (!room) return socket.emit('error', { message: 'Room not found.' });
    if (room.host !== socket.id) return socket.emit('error', { message: 'Only the host can start the game.' });
    if (room.players.length < 3) return socket.emit('error', { message: 'Need at least 3 players to start.' });
    if (room.state !== 'waiting') return socket.emit('error', { message: 'Game already started.' });

    const game = new UnoGame(room.players);
    game.start();
    room.game = game;
    room.state = 'playing';
    room.winner = null;

    // Sync hands from game engine to room players
    room.players.forEach((p, i) => { p.hand = game.players[i].hand; p.hasUno = false; });

    for (const player of room.players) {
      const s = io.sockets.sockets.get(player.id);
      if (s) s.emit('game_started', buildState(room, player.id));
    }
  });

  socket.on('play_card', ({ roomCode, cardIndex, chosenColor }) => {
    const room = rooms.get(roomCode);
    if (!room || room.state !== 'playing') return;

    const { game } = room;
    if (game.players[game.currentPlayerIndex]?.id !== socket.id) {
      return socket.emit('error', { message: 'It is not your turn.' });
    }

    const player = room.players.find(p => p.id === socket.id);
    if (!player || cardIndex < 0 || cardIndex >= player.hand.length) {
      return socket.emit('error', { message: 'Invalid card selection.' });
    }

    const card = player.hand[cardIndex];
    if (!game.isValidPlay(card)) {
      return socket.emit('error', { message: 'You cannot play that card right now.' });
    }

    if (card.color === 'wild') {
      if (!['red', 'green', 'blue', 'yellow'].includes(chosenColor)) {
        return socket.emit('error', { message: 'You must choose a color for a Wild card.' });
      }
    }

    // Commit the play
    player.hand.splice(cardIndex, 1);
    game.discardPile.push(card);
    game.currentColor = card.color === 'wild' ? chosenColor : card.color;
    player.hasUno = player.hand.length === 1;

    // Win check
    if (player.hand.length === 0) {
      room.state = 'finished';
      room.winner = { id: player.id, name: player.name };
      for (const p of room.players) {
        const s = io.sockets.sockets.get(p.id);
        if (s) s.emit('game_over', { winner: room.winner, gameState: buildState(room, p.id) });
      }
      return;
    }

    game.applyCardEffect(card);
    broadcast(room);
  });

  socket.on('draw_card', ({ roomCode }) => {
    const room = rooms.get(roomCode);
    if (!room || room.state !== 'playing') return;

    const { game } = room;
    if (game.players[game.currentPlayerIndex]?.id !== socket.id) {
      return socket.emit('error', { message: 'It is not your turn.' });
    }

    const player = room.players.find(p => p.id === socket.id);
    const count = game.pendingDrawCount > 0 ? game.pendingDrawCount : 1;
    game.pendingDrawCount = 0;

    const drawn = game.drawCards(count);
    player.hand.push(...drawn);
    player.hasUno = player.hand.length === 1;

    game.advanceTurn();
    broadcast(room);
  });

  socket.on('say_uno', ({ roomCode }) => {
    const room = rooms.get(roomCode);
    if (!room) return;
    const player = room.players.find(p => p.id === socket.id);
    if (!player || player.hand.length !== 1) return;

    player.hasUno = true;
    io.to(roomCode).emit('uno_called', { playerName: player.name });
    broadcast(room);
  });

  socket.on('catch_uno', ({ roomCode, targetPlayerId }) => {
    const room = rooms.get(roomCode);
    if (!room || room.state !== 'playing') return;

    const target = room.players.find(p => p.id === targetPlayerId);
    if (!target || target.hand.length !== 1 || target.hasUno) return;

    const drawn = room.game.drawCards(2);
    target.hand.push(...drawn);
    target.hasUno = false;

    const catcher = room.players.find(p => p.id === socket.id);
    io.to(roomCode).emit('uno_caught', { catcherName: catcher?.name ?? 'Someone', targetName: target.name });
    broadcast(room);
  });

  socket.on('play_again', ({ roomCode }) => {
    const room = rooms.get(roomCode);
    if (!room || room.host !== socket.id || room.state !== 'finished') return;

    room.state = 'waiting';
    room.game = null;
    room.winner = null;
    room.players.forEach(p => { p.hand = []; p.hasUno = false; });

    io.to(roomCode).emit('game_reset', { room: buildState(room) });
  });

  socket.on('leave_room', () => handleLeave(socket));
  socket.on('disconnect', () => handleLeave(socket));
});

function handleLeave(socket) {
  const { roomId } = socket.data;
  if (!roomId) return;

  const room = rooms.get(roomId);
  if (!room) return;

  const idx = room.players.findIndex(p => p.id === socket.id);
  if (idx === -1) return;

  const player = room.players[idx];
  socket.data.roomId = null;
  socket.leave(roomId);

  if (room.state === 'waiting') {
    room.players.splice(idx, 1);
    if (room.players.length === 0) {
      rooms.delete(roomId);
      return;
    }
    if (room.host === socket.id) room.host = room.players[0].id;
    io.to(roomId).emit('player_left', { playerName: player.name, room: buildState(room) });
  } else {
    // Mark disconnected; skip their turn if it's currently theirs
    player.isConnected = false;
    io.to(roomId).emit('player_disconnected', { playerName: player.name });

    if (room.state === 'playing' && room.game?.players[room.game.currentPlayerIndex]?.id === socket.id) {
      room.game.pendingDrawCount = 0;
      room.game.advanceTurn();
      broadcast(room);
    }
  }
}

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`UNO server running at http://localhost:${PORT}`);
});
