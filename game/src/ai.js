// ai.js — the Croupier: an opponent whose choices you can read and counter.
//
// At the start of each round the Croupier telegraphs a lean — the suit it
// most wants to contest — so the player can decide whether to meet it
// there, bait it, or concede that lane and win the other two. When its
// turn comes it plays greedily but with a memory of the board: it values
// flipping a lane it is losing, extending a lane it is winning only up to
// the damage cap, affinity, and each ability's real worth (a Hex into an
// empty lane is worth nothing; a Surge behind two allies is a finisher).

import { LANES, SUITS } from './cards.js';
import { AFFINITY, DIFFICULTIES, LANE_CAP, LANE_DAMAGE_CAP, cardPower, lanePower } from './state.js';

/** The telegraphed lean: the suit of the strongest card it can afford. */
export function telegraphIntent(state) {
  const affordable = state.ai.hand.filter((c) => c.cost <= state.ai.energy);
  if (!affordable.length) {
    state.intent = { suit: null, text: 'The Croupier studies a poor hand…' };
    return state.intent;
  }
  const strongest = affordable.reduce((a, b) => (b.power + b.cost > a.power + a.cost ? b : a));
  const suit = strongest.suit === 'star' ? LANES[state.round % 3] : strongest.suit;
  state.intent = {
    suit,
    text: `The Croupier leans ${SUITS[suit].name} ${SUITS[suit].glyph} — expect pressure there.`,
  };
  return state.intent;
}

function abilityValue(state, card, laneIndex) {
  const ai = state.ai;
  const player = state.player;
  switch (card.ability) {
    case 'spark': return player.life <= 2 ? 6 : 2.2;
    case 'ward': return ai.life < ai.maxLife - 4 ? 2.4 : 1.4;
    case 'bloom': return ai.hand.length <= 3 ? 2.2 : 1.4;
    case 'surge': return ai.lanes[laneIndex].length * 2;
    case 'drain': return ai.life <= ai.maxLife - 2 ? 2 : 0.4;
    case 'hex': {
      const targets = player.lanes[laneIndex];
      if (!targets.length) return 0;
      const strongest = Math.max(...targets.map((c) => cardPower(c, laneIndex)));
      return Math.min(3, strongest) * 1.1;
    }
    case 'kindle': return ai.hand.some((c) => c !== card && c.cost > ai.energy - card.cost) ? 2.4 : 0.8;
    case 'echo': {
      const allies = ai.lanes[laneIndex];
      if (!allies.length) return 0;
      return Math.max(...allies.map((c) => cardPower(c, laneIndex))) - card.power;
    }
    default: return 0;
  }
}

/**
 * Score one candidate play by what it does to the clash: damage it adds,
 * damage it prevents, and whether it flips or ties a lane. Overcommitting
 * past the damage cap is worth almost nothing, which is exactly the bait
 * a good player sets.
 */
function playValue(state, card, laneIndex) {
  const mineBefore = lanePower(state.ai, laneIndex);
  const theirs = lanePower(state.player, laneIndex);
  const added = card.power + (LANES[laneIndex] === card.suit ? AFFINITY : 0)
    + (card.ability === 'surge' ? state.ai.lanes[laneIndex].length * 2 : 0)
    + (card.ability === 'echo' && state.ai.lanes[laneIndex].length
      ? Math.max(...state.ai.lanes[laneIndex].map((c) => cardPower(c, laneIndex))) - card.power : 0)
    + (card.ability === 'hex' && state.player.lanes[laneIndex].length
      ? Math.min(3, Math.max(...state.player.lanes[laneIndex].map((c) => cardPower(c, laneIndex)))) : 0);
  const marginBefore = mineBefore - theirs;
  const marginAfter = marginBefore + added;
  const clashValue = (margin) => Math.max(-LANE_DAMAGE_CAP, Math.min(LANE_DAMAGE_CAP, margin));
  let value = (clashValue(marginAfter) - clashValue(marginBefore)) * 1.6;
  if (marginBefore <= 0 && marginAfter > 0) value += 1.2; // flipping a lane also wins the round count
  if (marginBefore < 0 && marginAfter === 0) value += 0.7; // tying saves the damage
  value += abilityValue(state, card, laneIndex);
  value -= card.cost * 0.55; // lanterns are a budget, not a suggestion
  return value;
}

/**
 * Choose the Croupier's next play, or null when it is done. The controller
 * calls this repeatedly, animating each card as it lands, so the board the
 * player sees is the board the Croupier reasoned about.
 */
export function chooseAiPlay(state) {
  const ai = state.ai;
  const candidates = [];
  ai.hand.forEach((card, handIndex) => {
    if (card.cost > ai.energy) return;
    for (let lane = 0; lane < 3; lane++) {
      if (ai.lanes[lane].length >= LANE_CAP) continue;
      candidates.push({ handIndex, lane, value: playValue(state, card, lane) });
    }
  });
  if (!candidates.length) return null;
  candidates.sort((a, b) => b.value - a.value);
  const blunder = DIFFICULTIES[state.difficulty].aiBlunder;
  if (state.rng() < blunder && candidates.length > 2) {
    // A casual Croupier sometimes plays the card it likes, not the right one.
    return candidates[Math.floor(state.rng() * Math.min(4, candidates.length))];
  }
  // Passing with lanterns unspent is fine when every play is a waste —
  // unless it is the last round, when saved cards are worth nothing.
  if (candidates[0].value < 0.4 && state.round < 9 && ai.hand.length > 2) return null;
  return candidates[0];
}
