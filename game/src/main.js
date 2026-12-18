// main.js — the controller: input, turn sequencing, overlays, and sound.
// The rules live in state.js, the Croupier in ai.js, the table in
// render.js; this file only conducts them. A turn runs player commits ->
// Croupier answers card by card -> the three lanes clash one at a time.

import { CARD_DEFS, LANES, SUITS, makeCard } from './cards.js';
import {
  DIFFICULTIES, burnCard, canPlay, newMatch, playCard, resolveClash, startRound,
} from './state.js';
import { chooseAiPlay, telegraphIntent } from './ai.js';
import { cardElement, el, floater, markHeroHit, renderAll } from './render.js';
import { isMuted, setMuted, sfx, startPad } from './audio.js';
import { stageEnd, stageTable } from './shots.js';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let difficulty = localStorage.getItem('lanternfall-difficulty') || 'croupier';
if (!DIFFICULTIES[difficulty]) difficulty = 'croupier';
let state;
let busy = false; // true while the Croupier plays or the lanes clash

const ui = {
  selected: -1,
  burnArmed: false,
  justPlayedUid: null,
  dealtUids: new Set(),
  clashLane: -1,
  targetableLanes: new Set(),
  onHandCard, onLane, onEndTurn,
};

function refreshTargets() {
  ui.targetableLanes = new Set();
  if (state.phase === 'player' && !state.winner && ui.selected >= 0 && !ui.burnArmed) {
    for (let lane = 0; lane < 3; lane++) {
      if (canPlay(state, 'player', ui.selected, lane)) ui.targetableLanes.add(lane);
    }
  }
}

function render() {
  refreshTargets();
  renderAll(state, ui);
}

function logEvents(events) {
  state.log.push(...events);
}

function clearTransientSoon() {
  setTimeout(() => {
    ui.justPlayedUid = null;
    ui.dealtUids = new Set();
    render();
  }, 700);
}

function newGame(seed = Math.floor(Math.random() * 1e9)) {
  state = newMatch({ seed, difficulty });
  telegraphIntent(state);
  ui.selected = -1;
  ui.burnArmed = false;
  ui.clashLane = -1;
  ui.dealtUids = new Set(state.player.hand.map((c) => c.uid));
  busy = false;
  render();
  clearTransientSoon();
}

function onHandCard(index) {
  if (busy || state.phase !== 'player' || state.winner) return;
  startPad();
  if (ui.burnArmed) {
    const burned = burnCard(state, 'player', index);
    ui.burnArmed = false;
    ui.selected = -1;
    if (burned) {
      state.log.push(`You burn ${burned.name} for +1 lantern.`);
      sfx.burn();
      floater('+1 ✦ lantern', 'hero-player', 'info');
    }
    render();
    return;
  }
  ui.selected = ui.selected === index ? -1 : index;
  sfx.select();
  render();
  if (ui.selected >= 0 && ui.targetableLanes.size === 0) {
    const card = state.player.hand[ui.selected];
    floater(card.cost > state.player.energy
      ? `Needs ${card.cost} lanterns — you have ${state.player.energy}`
      : 'Every lane is full for that card', 'hero-player', 'info');
  }
}

function onLane(laneIndex) {
  if (busy || state.phase !== 'player' || state.winner || ui.selected < 0) return;
  if (!canPlay(state, 'player', ui.selected, laneIndex)) return;
  startPad();
  const card = state.player.hand[ui.selected];
  ui.justPlayedUid = card.uid;
  const lifeBefore = { player: state.player.life, ai: state.ai.life };
  logEvents(playCard(state, 'player', ui.selected, laneIndex));
  ui.selected = -1;
  sfx.play();
  render();
  reportLifeChange(lifeBefore);
  clearTransientSoon();
  if (state.winner) finishMatch();
}

function reportLifeChange(before) {
  if (state.ai.life < before.ai) {
    floater(`−${before.ai - state.ai.life} ♥`, 'hero-ai');
    markHeroHit('ai');
    sfx.hurt();
  }
  if (state.player.life < before.player) {
    floater(`−${before.player - state.player.life} ♥`, 'hero-player');
    markHeroHit('player');
    sfx.hurt();
  }
  if (state.player.life > before.player) {
    floater(`+${state.player.life - before.player} ♥`, 'hero-player', 'good');
  }
}

async function onEndTurn() {
  if (busy || state.phase !== 'player' || state.winner) return;
  busy = true;
  ui.selected = -1;
  ui.burnArmed = false;
  state.phase = 'ai';
  state.log.push('You end your turn. The Croupier answers…');
  sfx.turn();
  render();
  await sleep(620);

  // The Croupier commits one card at a time so its reasoning is visible.
  for (let guard = 0; guard < 12 && !state.winner; guard++) {
    const play = chooseAiPlay(state);
    if (!play) break;
    const card = state.ai.hand[play.handIndex];
    ui.justPlayedUid = card.uid;
    const lifeBefore = { player: state.player.life, ai: state.ai.life };
    logEvents(playCard(state, 'ai', play.handIndex, play.lane));
    sfx.aiPlay();
    render();
    reportLifeChange(lifeBefore);
    await sleep(760);
  }
  ui.justPlayedUid = null;
  if (state.winner) { busy = false; finishMatch(); return; }

  // The clash: all three lanes resolve, shown one at a time.
  state.phase = 'clash';
  const lifeBefore = { player: state.player.life, ai: state.ai.life };
  const results = resolveClash(state);
  render();
  await sleep(420);
  for (const result of results) {
    ui.clashLane = result.lane;
    const laneName = SUITS[LANES[result.lane]].lane;
    if (result.damageTo) {
      sfx.clash(result.damageTo === 'ai');
      floater(`${laneName}: −${result.amount} ♥`,
        result.damageTo === 'ai' ? 'hero-ai' : 'hero-player',
        result.damageTo === 'ai' ? 'good' : '');
      markHeroHit(result.damageTo);
    } else {
      sfx.shield();
      floater(`${laneName}: tied`, 'hero-player', 'info');
    }
    render();
    await sleep(880);
  }
  ui.clashLane = -1;
  void lifeBefore;
  busy = false;

  if (state.winner) { finishMatch(); return; }
  startRound(state);
  telegraphIntent(state);
  ui.dealtUids = new Set(state.player.hand.map((c) => c.uid));
  sfx.deal();
  render();
  clearTransientSoon();
  floater(`Round ${state.round} — your move`, 'hero-player', 'info');
}

/* ---------------- overlays ---------------- */

const overlay = document.getElementById('overlay');

function openOverlay(panel) {
  const backdrop = el('div', 'overlay-backdrop');
  backdrop.append(panel);
  overlay.replaceChildren(backdrop);
  overlay.classList.add('open');
}

function closeOverlay() {
  overlay.classList.remove('open');
  overlay.replaceChildren();
}

function record() {
  try { return JSON.parse(localStorage.getItem('lanternfall-record')) ?? { wins: 0, losses: 0 }; }
  catch { return { wins: 0, losses: 0 }; }
}

function titleFan() {
  const fan = el('div', 'title-fan');
  const picks = ['Magma Colossus', 'Leviathan Pup', 'Thorn Matriarch', 'Mirror Moth', 'Ember Witch'];
  picks.forEach((name, i) => {
    const def = CARD_DEFS.find((d) => d.name === name);
    const node = cardElement(makeCard(def));
    node.style.setProperty('--tilt', `${(i - 2) * 7}deg`);
    node.style.setProperty('--lift', `${Math.abs(i - 2) * 9}px`);
    fan.append(node);
  });
  return fan;
}

function showTitle() {
  const panel = el('div', 'panel');
  panel.append(
    el('div', 'kicker', '✦ a card duel for one lantern-bearer ✦'),
    el('h1', '', 'LANTERNFALL'),
    el('h2', '', 'Split your hand across three lanes. Read the Croupier. Keep your light.'),
    titleFan(),
    el('p', '', 'Each round you and the Croupier commit cards to the Ember ▲, Tide ● and Thorn ◆ lanes. '
      + 'A card in its own suit’s lane burns +2 brighter. Then every lane clashes: the stronger side '
      + 'deals the difference to the other hero. Nine rounds — first flame out loses.'),
  );
  const row = el('div', 'difficulty-row');
  for (const [key, diff] of Object.entries(DIFFICULTIES)) {
    const button = el('button', key === difficulty ? 'chosen' : '', diff.label);
    button.type = 'button';
    button.addEventListener('click', () => {
      difficulty = key;
      localStorage.setItem('lanternfall-difficulty', key);
      sfx.select();
      showTitle();
    });
    row.append(button);
  }
  panel.append(row);
  const start = el('button', 'big-button', 'Light the lanterns — play');
  start.type = 'button';
  start.addEventListener('click', () => {
    startPad();
    sfx.win();
    closeOverlay();
    newGame();
  });
  panel.append(start);
  const rec = record();
  panel.append(el('div', 'record',
    `Your record against the house: ${rec.wins} won · ${rec.losses} lost. `
    + 'Keys: 1–8 select · Q W E commit · Enter clash · B burn · H help.'));
  openOverlay(panel);
}

function showHelp() {
  const panel = el('div', 'panel');
  panel.append(
    el('div', 'kicker', 'how to play'),
    el('h2', '', 'Three lanes, one flame each'),
  );
  const grid = el('div', 'help-grid');
  const lines = [
    ['▲ ● ◆ Suits & lanes', 'Ember, Tide and Thorn each own a lane. A card committed to its own suit’s lane gets +2 power (affinity). Star ★ cards fit anywhere.'],
    ['✦ Lanterns', 'Your energy. 3 on round one, one more each round up to 8. Unspent lanterns do not carry over.'],
    ['The clash', 'End your turn and the Croupier answers, then each lane compares power. The loser’s hero takes the difference, capped at 6 per lane. Committed cards burn away.'],
    ['♛ Reading the Croupier', 'Its lean is telegraphed every round — the suit it wants to contest. Meet it, bait it into overcommitting past the cap, or concede that lane and win the other two.'],
    ['Combos', 'Surge behind allies, Hex after the Croupier shows a lane, Echo your biggest body, Kindle into a finisher, Bloom to dig. Order matters.'],
    ['Burning', 'Once a round, burn a hand card for +1 lantern (B). Winning more lanes than the Croupier draws you a card.'],
    ['Winning', 'Reduce the Croupier to zero light, or be brighter after round nine. Shield (🛡) absorbs damage before life.'],
    ['Keys', '1–8 select a card · Q / W / E commit to a lane · Enter end turn · B burn · M sound · R restart.'],
  ];
  for (const [head, body] of lines) {
    const p = el('p');
    p.append(el('b', '', `${head}. `), document.createTextNode(body));
    grid.append(p);
  }
  panel.append(grid);
  const back = el('button', 'big-button', 'Back to the table');
  back.type = 'button';
  back.addEventListener('click', closeOverlay);
  panel.append(back);
  openOverlay(panel);
}

function finishMatch() {
  render();
  const won = state.winner === 'player';
  const drew = state.winner === 'draw';
  if (!shot) {
    const rec = record();
    if (won) rec.wins++; else if (!drew) rec.losses++;
    localStorage.setItem('lanternfall-record', JSON.stringify(rec));
  }
  if (won) sfx.win(); else sfx.lose();

  const panel = el('div', 'panel');
  if (won) {
    const lanterns = el('div', 'rising-lanterns');
    for (let i = 0; i < 16; i++) {
      const span = el('span', '', '✦');
      span.style.left = `${4 + i * 6}%`;
      span.style.animationDelay = `${(i % 8) * 0.42}s`;
      lanterns.append(span);
    }
    panel.append(lanterns);
  }
  panel.append(
    el('div', 'kicker', won ? '✦ the house flame gutters out ✦' : drew ? 'two flames, one breath' : 'the house keeps its light'),
    el('h1', '', won ? 'YOU WIN' : drew ? 'A DRAW' : 'YOU LOSE'),
    el('h2', '', won
      ? `The Croupier bows over a dark table. Your lantern still burns at ${Math.max(0, state.player.life)} light.`
      : drew
        ? 'Both lanterns gutter to the same ember. The Croupier calls it honours even.'
        : `Your lantern goes dark in round ${state.round}. The Croupier trims its wick and waits.`),
  );
  const stats = el('div', 'stats-row');
  const boxes = [
    [state.round, 'rounds'],
    [state.stats.cardsPlayed, 'cards played'],
    [`${state.stats.lanesWon}–${state.stats.lanesLost}`, 'lanes won–lost'],
    [state.stats.biggestClash, 'biggest clash'],
    [state.stats.damageDealt, 'damage dealt'],
  ];
  for (const [num, label] of boxes) {
    const box = el('div', 'stat-box');
    box.append(el('div', 'stat-num', String(num)), el('div', 'stat-label', label));
    stats.append(box);
  }
  panel.append(stats);
  const again = el('button', 'big-button', won ? 'Defend the flame — play again' : 'Relight and try again');
  again.type = 'button';
  again.addEventListener('click', () => { closeOverlay(); newGame(); });
  panel.append(again);
  const rec = record();
  panel.append(el('div', 'record', `Record against the house: ${rec.wins} won · ${rec.losses} lost · ${DIFFICULTIES[state.difficulty].label} difficulty.`));
  openOverlay(panel);
}

/* ---------------- input & boot ---------------- */

document.getElementById('btn-help').addEventListener('click', showHelp);
document.getElementById('btn-restart').addEventListener('click', () => { closeOverlay(); newGame(); });
document.getElementById('btn-mute').addEventListener('click', (event) => {
  const nowMuted = setMuted(!isMuted());
  event.currentTarget.firstChild.textContent = nowMuted ? 'Muted ' : 'Sound ';
});

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const key = event.key.toLowerCase();
  if (overlay.classList.contains('open')) {
    if (key === 'escape' || key === 'h') closeOverlay();
    if (key === 'enter') {
      const button = overlay.querySelector('.big-button');
      if (button) button.click();
    }
    return;
  }
  if (key >= '1' && key <= '8') onHandCard(Number(key) - 1);
  else if (key === 'q') onLane(0);
  else if (key === 'w') onLane(1);
  else if (key === 'e') onLane(2);
  else if (key === 'enter') onEndTurn();
  else if (key === 'b') {
    if (state.phase === 'player' && !state.player.burnedThisRound) {
      ui.burnArmed = !ui.burnArmed;
      ui.selected = -1;
      sfx.select();
      render();
    }
  } else if (key === 'h') showHelp();
  else if (key === 'm') document.getElementById('btn-mute').click();
  else if (key === 'r') newGame();
  else if (key === 'escape') { ui.selected = -1; ui.burnArmed = false; render(); }
});

// Boot: a staged board for screenshots, otherwise the title over a fresh table.
const seed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);
state = newMatch({ seed, difficulty });
telegraphIntent(state);
if (shot === 'table') {
  stageTable(state);
  ui.selected = 3; // Thorn Matriarch, mid-decision
  render();
} else if (shot === 'win' || shot === 'loss') {
  stageEnd(state, shot === 'win' ? 'player' : 'ai');
  render();
  finishMatch();
} else {
  stageTable(state); // a living table behind the title panel
  render();
  showTitle();
}
