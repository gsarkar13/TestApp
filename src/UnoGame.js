'use strict';

class UnoGame {
  constructor(players) {
    this.players = players.map(p => ({ id: p.id, name: p.name, hand: [] }));
    this.deck = [];
    this.discardPile = [];
    this.currentPlayerIndex = 0;
    this.direction = 1; // 1 = clockwise, -1 = counter-clockwise
    this.currentColor = null;
    this.pendingDrawCount = 0;
  }

  start() {
    this.deck = this._shuffle(this._createDeck());
    for (const p of this.players) {
      p.hand = this.deck.splice(0, 7);
    }
    // First card must be a numbered card; push non-numbers to back of deck
    let first;
    do {
      first = this.deck.shift();
      if (!/^\d$/.test(first.type)) {
        this.deck.push(first);
        first = null;
      }
    } while (!first);

    this.discardPile = [first];
    this.currentColor = first.color;
  }

  _createDeck() {
    const colors = ['red', 'green', 'blue', 'yellow'];
    const deck = [];
    let id = 0;

    for (const color of colors) {
      deck.push({ color, type: '0', id: id++ });
      for (let n = 1; n <= 9; n++) {
        deck.push({ color, type: String(n), id: id++ });
        deck.push({ color, type: String(n), id: id++ });
      }
      for (const type of ['skip', 'reverse', 'draw2']) {
        deck.push({ color, type, id: id++ });
        deck.push({ color, type, id: id++ });
      }
    }
    for (let i = 0; i < 4; i++) {
      deck.push({ color: 'wild', type: 'wild', id: id++ });
      deck.push({ color: 'wild', type: 'wild4', id: id++ });
    }
    return deck; // 108 cards total
  }

  _shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  drawCards(count) {
    const drawn = [];
    for (let i = 0; i < count; i++) {
      if (this.deck.length === 0) {
        if (this.discardPile.length <= 1) break; // nothing to reshuffle
        const top = this.discardPile.pop();
        this.deck = this._shuffle(this.discardPile);
        this.discardPile = [top];
      }
      if (this.deck.length > 0) drawn.push(this.deck.shift());
    }
    return drawn;
  }

  // When pendingDrawCount > 0, the current player must draw or stack a draw card.
  // Stacking rule: draw2 can be stacked with draw2 or wild4; wild4 only with wild4.
  isValidPlay(card) {
    if (this.pendingDrawCount > 0) {
      const top = this.discardPile[this.discardPile.length - 1];
      if (top?.type === 'draw2') return card.type === 'draw2' || card.type === 'wild4';
      if (top?.type === 'wild4') return card.type === 'wild4';
      return false;
    }
    if (card.color === 'wild') return true;
    const top = this.discardPile[this.discardPile.length - 1];
    return card.color === this.currentColor || card.type === top?.type;
  }

  applyCardEffect(card) {
    const n = this.players.length;
    switch (card.type) {
      case 'skip':
        this.advanceTurn(); // land on skip target
        this.advanceTurn(); // skip past them
        break;
      case 'reverse':
        this.direction *= -1;
        // With 2 players reverse acts like skip
        if (n === 2) {
          this.advanceTurn();
          this.advanceTurn();
        } else {
          this.advanceTurn();
        }
        break;
      case 'draw2':
        this.pendingDrawCount += 2;
        this.advanceTurn();
        break;
      case 'wild4':
        this.pendingDrawCount += 4;
        this.advanceTurn();
        break;
      default:
        this.advanceTurn();
    }
  }

  advanceTurn() {
    const n = this.players.length;
    this.currentPlayerIndex = ((this.currentPlayerIndex + this.direction) % n + n) % n;
  }
}

module.exports = { UnoGame };
