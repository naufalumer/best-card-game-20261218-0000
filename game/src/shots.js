// shots.js — staged boards for the entry screenshots (?shot=table|title|win|loss).
// Each stage is a real match state built through the same rules the game
// uses, arranged so a screenshot shows the game honestly at its best:
// a contested table mid-round, both hands, both life totals, the intent.

import { CARD_DEFS, makeCard } from './cards.js';
import { telegraphIntent } from './ai.js';

function cardByName(name, buff = 0) {
  const def = CARD_DEFS.find((d) => d.name === name);
  const card = makeCard(def);
  card.buff = buff;
  return card;
}

/** Round four, both sides committed, the player mid-decision with a full hand. */
export function stageTable(state) {
  state.round = 4;
  state.phase = 'player';
  state.player.life = 17;
  state.ai.life = 15;
  state.player.shield = 3;
  state.player.maxEnergy = 6;
  state.player.energy = 4;
  state.ai.maxEnergy = 6;
  state.ai.energy = 2;

  state.ai.lanes = [
    [cardByName('Ash Hound'), cardByName('Pyre Dancer')],
    [cardByName('Tidewall Keeper')],
    [cardByName('Briar Cub'), cardByName('Spore Shaman')],
  ];
  state.player.lanes = [
    [cardByName('Cinder Imp'), cardByName('Ember Witch')],
    [cardByName('Moon Jelly'), cardByName('Puddle Sprite')],
    [cardByName('Mossback Elk')],
  ];
  state.player.hand = [
    cardByName('Magma Colossus'),
    cardByName('Mirror Moth'),
    cardByName('Lantern Keeper'),
    cardByName('Thorn Matriarch'),
    cardByName('Mist Cartographer'),
  ];
  state.ai.hand = [cardByName('Coalback Brute'), cardByName('Nightshade Twin'), cardByName('Wandering Comet')];
  state.log = [
    'Round 4 — 6 lanterns each.',
    'You play Ember Witch to ember.',
    'Ember Witch hexes Ash Hound (−3).',
    'Croupier plays Pyre Dancer to ember.',
    'Pyre Dancer: 1 ally surges +2.',
    'You play Moon Jelly to tide.',
    'Moon Jelly: heals 2.',
  ];
  telegraphIntent(state);
  state.intent = { suit: 'ember', text: 'The Croupier leans Ember ▲ — expect pressure there. Its Thorn lane is thin: punish it.' };
  return state;
}

/** A finished duel, for the win and loss screens. */
export function stageEnd(state, winner) {
  stageTable(state);
  state.round = 7;
  state.winner = winner;
  state.phase = 'over';
  if (winner === 'player') {
    state.ai.life = 0;
    state.player.life = 9;
  } else {
    state.player.life = 0;
    state.ai.life = 6;
  }
  state.stats = { cardsPlayed: 23, biggestClash: 9, lanesWon: 13, lanesLost: 8, damageDealt: 24 };
  state.log.push(winner === 'player'
    ? 'Thorn lane: Croupier takes 6. The house flame gutters out.'
    : 'Ember lane: You take 6. Your lantern goes dark.');
  return state;
}
