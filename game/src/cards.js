// cards.js — the Lanternfall card pool: three suits, their colours and shapes,
// every card definition, and how a shuffled deck is built from the pool.
//
// A card is a creature you commit to one of three lanes. Its printed power is
// what it brings to that lane's clash; a card played into the lane of its own
// suit burns brighter (+2 power, the affinity bonus in state.js). Abilities
// fire the moment the card lands, so the order you play a hand matters:
// Surge after allies are down, Hex after the Croupier shows a lane, Kindle
// before the expensive finisher.

export const SUITS = {
  ember: { name: 'Ember', glyph: '▲', color: '#ff7a3c', deep: '#7a2c10', lane: 'Ember Lane' },
  tide:  { name: 'Tide',  glyph: '●', color: '#3cc8ff', deep: '#0d4a66', lane: 'Tide Lane' },
  thorn: { name: 'Thorn', glyph: '◆', color: '#7ee06a', deep: '#245c1c', lane: 'Thorn Lane' },
  star:  { name: 'Star',  glyph: '★', color: '#ffd94d', deep: '#7a5c08', lane: 'Any Lane' },
};

// The three lanes, left to right. Each lane belongs to one suit.
export const LANES = ['ember', 'tide', 'thorn'];

export const ABILITIES = {
  none:   { label: '',        text: '' },
  spark:  { label: 'Spark',   text: 'Spark: deal 2 to the enemy hero.' },
  ward:   { label: 'Ward',    text: 'Ward: gain 3 shield.' },
  bloom:  { label: 'Bloom',   text: 'Bloom: draw a card.' },
  surge:  { label: 'Surge',   text: 'Surge: other allies here get +2.' },
  drain:  { label: 'Drain',   text: 'Drain: heal your hero for 2.' },
  hex:    { label: 'Hex',     text: 'Hex: strongest enemy here gets −3.' },
  kindle: { label: 'Kindle',  text: 'Kindle: gain 2 lanterns now.' },
  echo:   { label: 'Echo',    text: 'Echo: copy your strongest ally here.' },
};

// [name, suit, cost, power, ability, glyph, copies in deck, flavour]
const POOL = [
  // Ember — aggression: spark damage and raw power.
  ['Cinder Imp',      'ember', 1, 2, 'none',   '♨', 3, 'It laughs in the grate.'],
  ['Ash Hound',       'ember', 2, 3, 'spark',  '♞', 2, 'It fetches burning sticks.'],
  ['Coalback Brute',  'ember', 3, 5, 'none',   '♜', 2, 'Slow. Then all at once.'],
  ['Pyre Dancer',     'ember', 2, 2, 'surge',  '♝', 2, 'Every step fans the rest.'],
  ['Magma Colossus',  'ember', 5, 8, 'spark',  '♟', 1, 'The mountain stands up.'],
  ['Ember Witch',     'ember', 3, 3, 'hex',    '♛', 2, 'She unthreads your luck.'],
  // Tide — control: draw, ward, and turning the clash aside.
  ['Puddle Sprite',   'tide', 1, 2, 'bloom',  '♨', 3, 'Small pond, big opinions.'],
  ['Mist Cartographer','tide',2, 2, 'bloom',  '♞', 2, 'Maps what the fog hides.'],
  ['Tidewall Keeper', 'tide', 3, 4, 'ward',   '♜', 2, 'The harbour holds.'],
  ['Moon Jelly',      'tide', 2, 3, 'drain',  '♝', 2, 'It glows with borrowed light.'],
  ['Leviathan Pup',   'tide', 4, 6, 'ward',   '♟', 2, 'It will outgrow the bay.'],
  ['Storm Herald',    'tide', 4, 5, 'hex',    '♛', 1, 'Thunder, itemised.'],
  // Thorn — growth: surge, drain, and stubborn bodies.
  ['Briar Cub',       'thorn', 1, 2, 'none',   '♨', 3, 'All teeth, no plan.'],
  ['Mossback Elk',    'thorn', 3, 4, 'drain',  '♞', 2, 'A forest that walks.'],
  ['Thorn Matriarch', 'thorn', 4, 5, 'surge',  '♜', 2, 'The hedge obeys her.'],
  ['Spore Shaman',    'thorn', 2, 2, 'bloom',  '♝', 2, 'Breathes in, deals out.'],
  ['Old Rootfather',  'thorn', 5, 7, 'ward',   '♟', 1, 'Older than the road.'],
  ['Nightshade Twin', 'thorn', 3, 4, 'hex',    '♛', 2, 'One smiles. One aims.'],
  // Star — wild tools that fit any lane and any plan.
  ['Lantern Keeper',  'star', 2, 2, 'kindle', '✦', 2, 'Keeps every flame fed.'],
  ['Mirror Moth',     'star', 3, 1, 'echo',   '✧', 2, 'It wears your best face.'],
  ['Wandering Comet', 'star', 4, 6, 'spark',  '✦', 1, 'Arrives loudly, leaves early.'],
];

export const CARD_DEFS = POOL.map(([name, suit, cost, power, ability, glyph, copies, flavour], i) => ({
  id: i, name, suit, cost, power, ability, glyph, copies, flavour,
  text: ABILITIES[ability].text,
}));

let nextUid = 1;

/** One physical card instance in a hand, deck, or lane. */
export function makeCard(def) {
  return {
    uid: nextUid++,
    defId: def.id,
    name: def.name,
    suit: def.suit,
    cost: def.cost,
    power: def.power,
    ability: def.ability,
    glyph: def.glyph,
    flavour: def.flavour,
    text: def.text,
    buff: 0, // permanent power change from Surge / Hex / Echo
  };
}

/** A fresh 42-card deck, shuffled with the match's seeded rng. */
export function buildDeck(rng) {
  const deck = [];
  for (const def of CARD_DEFS) {
    for (let i = 0; i < def.copies; i++) deck.push(makeCard(def));
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
