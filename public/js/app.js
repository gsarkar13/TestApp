'use strict';

// ===== STATE =====
const S = {
  socket: null,
  playerId: null,
  roomId: null,
  isHost: false,
  gs: null,           // current game state from server
  pendingCardIdx: null,
};

// ===== SYMBOL MAP =====
const SYMBOLS = {
  skip: '⊘', reverse: '↺', draw2: '+2', wild: '★', wild4: '+4',
};
function sym(type) { return SYMBOLS[type] ?? type; }

// ===== CARD COLOR HELPER =====
function cardColorClass(card) {
  return card.color === 'wild' ? 'wild' : card.color;
}

// ===== VIEW SWITCHING =====
function showView(id) {
  document.querySelectorAll('.view').forEach(v => { v.hidden = true; });
  document.getElementById(id).hidden = false;
}

// ===== TOAST =====
let toastTimer;
function toast(msg, duration = 3000) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

// ===== CLIENT-SIDE VALIDITY CHECK (mirrors server logic) =====
function canPlayCard(card, gs) {
  if (gs.pendingDrawCount > 0) {
    const top = gs.topCard;
    if (top?.type === 'draw2') return card.type === 'draw2' || card.type === 'wild4';
    if (top?.type === 'wild4') return card.type === 'wild4';
    return false;
  }
  if (card.color === 'wild') return true;
  return card.color === gs.currentColor || card.type === gs.topCard?.type;
}

function isMyTurn(gs) {
  return gs?.players[gs.currentPlayerIndex]?.id === S.playerId;
}

// ===== RENDER: WAITING ROOM =====
function renderWaiting(room) {
  document.getElementById('waiting-room-name').textContent = room.name;
  document.getElementById('waiting-room-code').textContent = room.id;
  document.getElementById('waiting-max-players').textContent = room.maxPlayers;
  document.getElementById('waiting-player-count').textContent =
    `(${room.players.length}/${room.maxPlayers})`;

  const list = document.getElementById('waiting-players-list');
  list.innerHTML = '';
  room.players.forEach(p => {
    const li = document.createElement('li');
    if (p.id === S.playerId) li.classList.add('me');
    const hostBadge = p.id === room.host
      ? '<span class="host-badge">HOST</span>' : '';
    li.innerHTML = `${escHtml(p.name)} ${hostBadge}`;
    list.appendChild(li);
  });

  S.isHost = room.host === S.playerId;
  const startBtn = document.getElementById('start-game-btn');
  const hint = document.getElementById('start-hint');

  startBtn.hidden = !S.isHost;
  if (S.isHost) {
    const ready = room.players.length >= 3;
    startBtn.disabled = !ready;
    hint.textContent = ready
      ? `${room.players.length} players ready — click Start!`
      : `Need at least 3 players (${room.players.length} joined so far…)`;
  } else {
    hint.textContent = 'Waiting for the host to start the game…';
  }
}

// ===== RENDER: GAME BOARD =====
function renderGame() {
  const gs = S.gs;
  if (!gs) return;

  const myTurn = isMyTurn(gs);
  const currentPlayer = gs.players[gs.currentPlayerIndex];

  // Header
  document.getElementById('game-room-code').textContent = gs.id;
  const turnEl = document.getElementById('turn-indicator');
  turnEl.textContent = myTurn ? 'Your turn!' : `${currentPlayer?.name ?? '?'}'s turn`;
  turnEl.className = 'turn-text' + (myTurn ? ' my-turn' : '');
  document.getElementById('direction-indicator').textContent =
    gs.direction === 1 ? '→ Clockwise' : '↺ Counter-clockwise';

  // Pending draw alert
  const pdEl = document.getElementById('pending-draw');
  if (gs.pendingDrawCount > 0) {
    pdEl.textContent = `+${gs.pendingDrawCount} incoming!`;
    pdEl.hidden = false;
  } else {
    pdEl.hidden = true;
  }

  // Top card (discard pile)
  renderTopCard(gs.topCard);

  // Current color indicator
  const colorEl = document.getElementById('current-color');
  colorEl.className = `color-indicator ${gs.currentColor ?? 'wild'}`;
  colorEl.title = gs.currentColor ? `Color: ${gs.currentColor}` : '';

  // Deck
  document.getElementById('deck-count').textContent = gs.deckCount;
  const drawBtn = document.getElementById('draw-pile-btn');
  drawBtn.disabled = !myTurn || gs.state !== 'playing';
  if (gs.pendingDrawCount > 0 && myTurn) {
    drawBtn.querySelector('.draw-pile-label').textContent = `DRAW ${gs.pendingDrawCount}`;
    drawBtn.classList.add('must-draw');
  } else {
    drawBtn.querySelector('.draw-pile-label').textContent = 'DRAW';
    drawBtn.classList.remove('must-draw');
  }

  // Opponents
  renderOpponents(gs);

  // My hand
  renderHand(gs);

  // UNO button — show when I have exactly 1 card and haven't said UNO
  const me = gs.players.find(p => p.id === S.playerId);
  const myCardCount = gs.hand?.length ?? 0;
  document.getElementById('say-uno-btn').hidden = !(myCardCount === 1 && !me?.hasUno);
  document.getElementById('my-card-count').textContent =
    `You have ${myCardCount} card${myCardCount !== 1 ? 's' : ''}`;
}

function renderTopCard(card) {
  const el = document.getElementById('top-card');
  if (!card) { el.innerHTML = ''; el.className = 'card large'; return; }
  el.className = `card large ${cardColorClass(card)}`;
  el.innerHTML = `
    <div class="card-corner tl">${sym(card.type)}</div>
    <span class="card-symbol">${sym(card.type)}</span>
    <div class="card-corner br">${sym(card.type)}</div>
  `;
}

function renderOpponents(gs) {
  const container = document.getElementById('opponents-container');
  container.innerHTML = '';

  gs.players.filter(p => p.id !== S.playerId).forEach(player => {
    const active = gs.players[gs.currentPlayerIndex]?.id === player.id;
    const div = document.createElement('div');
    div.className = [
      'opponent',
      active ? 'active' : '',
      !player.isConnected ? 'disconnected' : '',
    ].filter(Boolean).join(' ');

    // Mini card backs (max 7 shown)
    const miniCount = Math.min(player.cardCount, 7);
    const miniBacks = Array.from({ length: miniCount }, () => '<div class="card-back-mini"></div>').join('');

    // Catch UNO button
    const canCatch = player.cardCount === 1 && !player.hasUno && gs.state === 'playing';
    const catchBtn = canCatch
      ? `<button class="catch-btn" data-id="${escAttr(player.id)}">Catch UNO!</button>`
      : '';

    const unoBadge = player.hasUno ? '<span class="uno-badge">UNO</span>' : '';

    div.innerHTML = `
      <div class="opponent-name">${escHtml(player.name)} ${unoBadge}</div>
      <div class="opponent-mini-cards">${miniBacks}</div>
      <div class="opponent-count">${player.cardCount} card${player.cardCount !== 1 ? 's' : ''}</div>
      ${catchBtn}
    `;

    container.appendChild(div);
  });

  // Attach catch-UNO handlers (event delegation)
  container.querySelectorAll('.catch-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      S.socket.emit('catch_uno', { roomCode: S.roomId, targetPlayerId: btn.dataset.id });
    });
  });
}

function renderHand(gs) {
  const container = document.getElementById('my-hand');
  container.innerHTML = '';
  const hand = gs.hand ?? [];
  const myTurn = isMyTurn(gs);

  hand.forEach((card, idx) => {
    const playable = myTurn && gs.state === 'playing' && canPlayCard(card, gs);
    const el = document.createElement('div');
    el.className = `card hand-card ${cardColorClass(card)} ${playable ? 'playable' : 'not-playable'}`;
    el.innerHTML = `
      <div class="card-corner tl">${sym(card.type)}</div>
      <span class="card-symbol">${sym(card.type)}</span>
      <div class="card-corner br">${sym(card.type)}</div>
    `;
    if (playable) {
      el.addEventListener('click', () => handlePlayCard(idx, card));
    }
    container.appendChild(el);
  });
}

// ===== ACTIONS =====
function handlePlayCard(idx, card) {
  if (card.color === 'wild') {
    S.pendingCardIdx = idx;
    document.getElementById('color-picker').hidden = false;
  } else {
    S.socket.emit('play_card', { roomCode: S.roomId, cardIndex: idx });
  }
}

function showGameOver(winner, gs) {
  document.getElementById('winner-name').textContent = winner.name;
  const isHost = gs.host === S.playerId;
  document.getElementById('play-again-btn').hidden = !isHost;
  document.getElementById('host-only-hint').hidden = isHost;
  document.getElementById('game-over-overlay').hidden = false;
}

// ===== ESCAPE HELPERS =====
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function escAttr(str) {
  return String(str).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// ===== SOCKET SETUP =====
function initSocket() {
  const socket = io();
  S.socket = socket;

  socket.on('error', ({ message }) => toast(`Error: ${message}`));

  socket.on('room_created', ({ room, playerId }) => {
    S.playerId = playerId;
    S.roomId = room.id;
    S.isHost = true;
    renderWaiting(room);
    showView('view-waiting');
  });

  socket.on('room_joined', ({ room, playerId }) => {
    S.playerId = playerId;
    S.roomId = room.id;
    S.isHost = room.host === playerId;
    renderWaiting(room);
    showView('view-waiting');
  });

  socket.on('player_joined', ({ playerName, room }) => {
    renderWaiting(room);
    toast(`${playerName} joined the room!`);
  });

  socket.on('player_left', ({ playerName, room }) => {
    // If host changed and we're now the host
    S.isHost = room.host === S.playerId;
    renderWaiting(room);
    toast(`${playerName} left the room.`);
  });

  socket.on('game_started', gs => {
    S.gs = gs;
    document.getElementById('game-over-overlay').hidden = true;
    renderGame();
    showView('view-game');
  });

  socket.on('game_state_update', gs => {
    S.gs = gs;
    renderGame();
  });

  socket.on('game_over', ({ winner, gameState }) => {
    S.gs = gameState;
    renderGame();
    showGameOver(winner, gameState);
  });

  socket.on('uno_called', ({ playerName }) => {
    toast(`${playerName} said UNO!`);
  });

  socket.on('uno_caught', ({ catcherName, targetName }) => {
    toast(`${catcherName} caught ${targetName} without UNO! +2 cards!`);
  });

  socket.on('player_disconnected', ({ playerName }) => {
    toast(`${playerName} disconnected.`);
  });

  socket.on('game_reset', ({ room }) => {
    S.gs = null;
    document.getElementById('game-over-overlay').hidden = true;
    renderWaiting(room);
    showView('view-waiting');
  });
}

// ===== DOM EVENT LISTENERS =====
function initListeners() {
  // Create room
  document.getElementById('create-room-form').addEventListener('submit', e => {
    e.preventDefault();
    const playerName = document.getElementById('create-player-name').value.trim();
    const roomName   = document.getElementById('create-room-name').value.trim();
    const maxPlayers = parseInt(document.getElementById('create-max-players').value);
    if (!playerName || !roomName) return;
    S.socket.emit('create_room', { playerName, roomName, maxPlayers });
  });

  // Join room
  document.getElementById('join-room-form').addEventListener('submit', e => {
    e.preventDefault();
    const playerName = document.getElementById('join-player-name').value.trim();
    const roomCode   = document.getElementById('join-room-code').value.trim().toUpperCase();
    if (!playerName || !roomCode) return;
    S.socket.emit('join_room', { playerName, roomCode });
  });

  // Start game
  document.getElementById('start-game-btn').addEventListener('click', () => {
    S.socket.emit('start_game', { roomCode: S.roomId });
  });

  // Leave room
  document.getElementById('leave-room-btn').addEventListener('click', () => {
    S.socket.emit('leave_room');
    S.playerId = null;
    S.roomId = null;
    S.isHost = false;
    S.gs = null;
    showView('view-lobby');
  });

  // Copy room code
  document.getElementById('copy-code-btn').addEventListener('click', () => {
    const code = document.getElementById('waiting-room-code').textContent;
    navigator.clipboard.writeText(code).then(() => toast('Room code copied!'));
  });

  // Draw card
  document.getElementById('draw-pile-btn').addEventListener('click', () => {
    if (!isMyTurn(S.gs)) return;
    S.socket.emit('draw_card', { roomCode: S.roomId });
  });

  // Say UNO
  document.getElementById('say-uno-btn').addEventListener('click', () => {
    S.socket.emit('say_uno', { roomCode: S.roomId });
  });

  // Color picker buttons
  document.querySelectorAll('.color-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.color;
      document.getElementById('color-picker').hidden = true;
      if (S.pendingCardIdx !== null) {
        S.socket.emit('play_card', { roomCode: S.roomId, cardIndex: S.pendingCardIdx, chosenColor: color });
        S.pendingCardIdx = null;
      }
    });
  });

  // Dismiss color picker by clicking backdrop
  document.getElementById('color-picker').addEventListener('click', e => {
    if (e.target === e.currentTarget) {
      document.getElementById('color-picker').hidden = true;
      S.pendingCardIdx = null;
    }
  });

  // Play again (host only)
  document.getElementById('play-again-btn').addEventListener('click', () => {
    S.socket.emit('play_again', { roomCode: S.roomId });
  });

  // Back to lobby from game over
  document.getElementById('back-to-lobby-btn').addEventListener('click', () => {
    S.socket.emit('leave_room');
    S.playerId = null;
    S.roomId = null;
    S.isHost = false;
    S.gs = null;
    document.getElementById('game-over-overlay').hidden = true;
    showView('view-lobby');
  });
}

// ===== BOOT =====
initSocket();
initListeners();
showView('view-lobby');
