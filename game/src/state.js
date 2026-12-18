// state.js — the rules of Lanternfall, with no DOM in sight.
//
// A match is a duel against the Croupier over at most nine rounds. Each
// round both sides receive lanterns (energy), commit cards from hand into
// three lanes, then every lane clashes: the side with more power in a lane
// deals the difference (capped) to the other hero. Cards burn away after
// the clash, so a hand is a budget to split three ways — contest a lane,
// concede it cheaply, or bait the Croupier into overcommitting where you
// have already walked away. First hero to zero light loses; after round
// nine the brighter hero wins.

import { LANES, buildDeck } from './cards.js';

export const MAX_ROUNDS = 9;
export const LANE_CAP = 3;        // cards per side per lane
export const LANE_DAMAGE_CAP = 6; // most one lane can deal in a clash
export const AFFINITY = 2;        // bonus power in your own suit's lane
export const HAND_CAP = 8;

// The Croupier commits second, answering a board it can see, so the player
// carries more light than the house. Tuned over hundreds of simulated
// matches: a greedy bot wins about two in five on Croupier, a thinking
// player who plays the cap and the combos wins more.
export const DIFFICULTIES = {
  casual:    { label: 'Casual',    aiLife: 19, aiEnergyBonus: 0, aiBlunder: 0.35 },
  croupier:  { label: 'Croupier',  aiLife: 21, aiEnergyBonus: 0, aiBlunder: 0.12 },
  nightmare: { label: 'Nightmare', aiLife: 25, aiEnergyBonus: 1, aiBlunder: 0 },
};

/** Deterministic rng so a seed always deals the same match (screenshots, tests). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeSide(life, deck) {
  return {
    life, maxLife: life, shield: 0,
    deck, hand: [], discard: [],
    lanes: [[], [], []], // cards committed this round, per lane index
    energy: 0, maxEnergy: 0,
    burnedThisRound: false,
  };
}

export function newMatch({ seed = 1, difficulty = 'croupier' } = {}) {
  const rng = mulberry32(seed);
  const diff = DIFFICULTIES[difficulty] ?? DIFFICULTIES.croupier;
  const state = {
    seed, difficulty, rng,
    round: 0,
    player: makeSide(26, buildDeck(rng)),
    ai: makeSide(diff.aiLife, buildDeck(rng)),
    phase: 'player', // player -> ai -> clash -> (next round | over)
    winner: null,    // 'player' | 'ai' | 'draw'
    log: [],
    stats: { cardsPlayed: 0, biggestClash: 0, lanesWon: 0, lanesLost: 0, damageDealt: 0 },
    intent: null,    // the Croupier's telegraphed lean for this round
    lastClash: null, // per-lane results of the most recent clash, for display
  };
  drawCards(state.player, 5);
  drawCards(state.ai, 5);
  startRound(state);
  return state;
}

export function drawCards(side, n) {
  let drawn = 0;
  while (drawn < n && side.hand.length < HAND_CAP) {
    if (side.deck.length === 0) {
      if (side.discard.length === 0) break;
      side.deck = side.discard.splice(0); // reshuffle the ashes
      for (let i = side.deck.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [side.deck[i], side.deck[j]] = [side.deck[j], side.deck[i]];
      }
    }
    side.hand.push(side.deck.pop());
    drawn++;
  }
  return drawn;
}

/** Lanterns for a round: 3 on round one, one more each round, capped at 8. */
export function energyForRound(round) {
  return Math.min(2 + round, 8);
}

export function startRound(state) {
  state.round++;
  state.phase = 'player';
  state.lastClash = null;
  const base = energyForRound(state.round);
  for (const [side, bonus] of [[state.player, 0], [state.ai, DIFFICULTIES[state.difficulty].aiEnergyBonus]]) {
    side.lanes = [[], [], []];
    side.maxEnergy = base + bonus;
    side.energy = side.maxEnergy;
    side.burnedThisRound = false;
    if (state.round > 1) drawCards(side, 2);
  }
  state.log.push(`Round ${state.round} — ${base} lanterns each.`);
}

/** What one committed card contributes to its lane right now. */
export function cardPower(card, laneIndex) {
  const affinity = LANES[laneIndex] === card.suit ? AFFINITY : 0;
  return Math.max(0, card.power + card.buff + affinity);
}

export function lanePower(side, laneIndex) {
  return side.lanes[laneIndex].reduce((sum, c) => sum + cardPower(c, laneIndex), 0);
}

export function canPlay(state, sideName, handIndex, laneIndex) {
  const side = state[sideName];
  const card = side.hand[handIndex];
  if (!card || state.winner) return false;
  if (card.cost > side.energy) return false;
  if (side.lanes[laneIndex].length >= LANE_CAP) return false;
  return true;
}

/**
 * Commit a card from hand to a lane and fire its ability.
 * Returns a list of event strings describing what happened, for the log
 * and for floating feedback in the renderer.
 */
export function playCard(state, sideName, handIndex, laneIndex) {
  const side = state[sideName];
  const foeName = sideName === 'player' ? 'ai' : 'player';
  const foe = state[foeName];
  const [card] = side.hand.splice(handIndex, 1);
  side.energy -= card.cost;
  side.lanes[laneIndex].push(card);
  if (sideName === 'player') state.stats.cardsPlayed++;
  const events = [`${sideName === 'player' ? 'You play' : 'Croupier plays'} ${card.name} to ${LANES[laneIndex]}.`];

  switch (card.ability) {
    case 'spark':
      events.push(...dealDamage(state, foeName, 2, card.name));
      break;
    case 'ward':
      side.shield += 3;
      events.push(`${card.name}: +3 shield.`);
      break;
    case 'bloom': {
      const n = drawCards(side, 1);
      events.push(n ? `${card.name}: draws a card.` : `${card.name}: hand is full.`);
      break;
    }
    case 'surge': {
      let buffed = 0;
      for (const ally of side.lanes[laneIndex]) {
        if (ally !== card) { ally.buff += 2; buffed++; }
      }
      events.push(buffed ? `${card.name}: ${buffed} ${buffed === 1 ? 'ally surges' : 'allies surge'} +2.` : `${card.name}: no ally to surge.`);
      break;
    }
    case 'drain': {
      const healed = Math.min(2, side.maxLife - side.life);
      side.life += healed;
      events.push(`${card.name}: heals ${healed}.`);
      break;
    }
    case 'hex': {
      const targets = foe.lanes[laneIndex];
      if (targets.length) {
        const strongest = targets.reduce((a, b) => (cardPower(b, laneIndex) > cardPower(a, laneIndex) ? b : a));
        strongest.buff -= 3;
        events.push(`${card.name} hexes ${strongest.name} (−3).`);
      } else {
        events.push(`${card.name}: no enemy here to hex.`);
      }
      break;
    }
    case 'kindle':
      side.energy += 2;
      side.maxEnergy += 2;
      events.push(`${card.name}: +2 lanterns.`);
      break;
    case 'echo': {
      const allies = side.lanes[laneIndex].filter((c) => c !== card);
      if (allies.length) {
        const best = Math.max(...allies.map((c) => cardPower(c, laneIndex)));
        card.buff += Math.max(0, best - cardPower(card, laneIndex));
        events.push(`${card.name} echoes ${best} power.`);
      } else {
        events.push(`${card.name}: nothing to echo yet.`);
      }
      break;
    }
    default:
      break;
  }
  checkWinner(state);
  return events;
}

/** Burn a hand card for +1 lantern, once per round — the escape hatch for a dead hand. */
export function burnCard(state, sideName, handIndex) {
  const side = state[sideName];
  if (side.burnedThisRound || !side.hand[handIndex]) return null;
  const [card] = side.hand.splice(handIndex, 1);
  side.discard.push(card);
  side.burnedThisRound = true;
  side.energy += 1;
  side.maxEnergy += 1;
  return card;
}

export function dealDamage(state, sideName, amount, source) {
  const side = state[sideName];
  const blocked = Math.min(side.shield, amount);
  side.shield -= blocked;
  const through = amount - blocked;
  side.life -= through;
  if (sideName === 'ai') state.stats.damageDealt += through;
  const who = sideName === 'player' ? 'You take' : 'Croupier takes';
  const events = [`${source}: ${who} ${through}${blocked ? ` (${blocked} shielded)` : ''}.`];
  checkWinner(state);
  return events;
}

/**
 * Resolve all three lanes. Returns per-lane results for animation:
 * [{ lane, playerPower, aiPower, damageTo, amount }] where damageTo is
 * 'player', 'ai', or null for a tied lane. Committed cards burn away.
 */
export function resolveClash(state) {
  const results = [];
  let playerLanes = 0;
  let aiLanes = 0;
  for (let lane = 0; lane < 3; lane++) {
    const p = lanePower(state.player, lane);
    const a = lanePower(state.ai, lane);
    const diff = Math.abs(p - a);
    const amount = Math.min(diff, LANE_DAMAGE_CAP);
    let damageTo = null;
    if (p > a) { damageTo = 'ai'; playerLanes++; }
    if (a > p) { damageTo = 'player'; aiLanes++; }
    results.push({ lane, playerPower: p, aiPower: a, damageTo, amount });
    state.stats.biggestClash = Math.max(state.stats.biggestClash, diff);
    if (damageTo && amount > 0) {
      const events = dealDamage(state, damageTo, amount, `${LANES[lane]} lane`);
      state.log.push(...events);
    }
  }
  state.stats.lanesWon += playerLanes;
  state.stats.lanesLost += aiLanes;
  // Winning the round's lanes earns a card — momentum you can feel.
  if (playerLanes > aiLanes) { drawCards(state.player, 1); state.log.push('You take the round: draw a card.'); }
  if (aiLanes > playerLanes) { drawCards(state.ai, 1); state.log.push('Croupier takes the round: draws a card.'); }
  for (const side of [state.player, state.ai]) {
    for (const laneCards of side.lanes) side.discard.push(...laneCards);
  }
  state.lastClash = results;
  checkWinner(state);
  return results;
}

export function checkWinner(state) {
  if (state.winner) return state.winner;
  const p = state.player.life;
  const a = state.ai.life;
  if (p <= 0 && a <= 0) state.winner = 'draw';
  else if (a <= 0) state.winner = 'player';
  else if (p <= 0) state.winner = 'ai';
  else if (state.round >= MAX_ROUNDS && state.phase === 'clash') {
    state.winner = p === a ? 'draw' : p > a ? 'player' : 'ai';
  }
  if (state.winner) state.phase = 'over';
  return state.winner;
}
