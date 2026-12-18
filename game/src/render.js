// render.js — turns match state into the table you see. Pure presentation:
// it reads state and builds DOM, never mutates the match. The controller in
// main.js owns input and sequencing, and re-renders after every change.

import { LANES, SUITS } from './cards.js';
import { MAX_ROUNDS, cardPower, lanePower } from './state.js';

const $ = (id) => document.getElementById(id);

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/**
 * One card face. `laneIndex` is where it sits (or null in hand) so the
 * printed power can show affinity and buffs honestly: the number on the
 * card is always the number it contributes.
 */
export function cardElement(card, { laneIndex = null, hotkey = null } = {}) {
  const suit = SUITS[card.suit];
  const node = el('article', 'card');
  node.dataset.suit = card.suit;
  node.dataset.uid = String(card.uid);
  node.setAttribute('aria-label',
    `${card.name}, ${suit.name}, costs ${card.cost}, power ${card.power}. ${card.text}`);

  node.append(el('div', 'cost', String(card.cost)));

  const band = el('div', 'suit-band');
  band.append(el('span', '', suit.name.toUpperCase()), el('span', 'suit-glyph', suit.glyph));
  node.append(band);

  const art = el('div', 'art');
  art.append(el('span', 'creature', card.glyph), el('span', 'art-suit', suit.glyph));
  node.append(art);

  node.append(el('div', 'name', card.name));

  const ability = el('div', 'ability');
  if (card.text) {
    const [label, rest] = card.text.split(': ');
    const b = el('b', '', `${label}: `);
    ability.append(b, document.createTextNode(rest ?? ''));
  } else {
    ability.textContent = 'No ability — honest muscle.';
  }
  node.append(ability);

  const foot = el('div', 'foot');
  foot.append(el('div', 'flavour', card.flavour));
  const shown = laneIndex == null ? card.power + card.buff : cardPower(card, laneIndex);
  const power = el('div', 'power', String(shown));
  if (card.buff > 0) power.classList.add('buffed');
  if (card.buff < 0) power.classList.add('hexed');
  power.title = 'Power in this lane';
  foot.append(power);
  node.append(foot);

  if (laneIndex != null && LANES[laneIndex] === card.suit) {
    node.append(el('div', 'affinity-tag', '▲ affinity +2'.replace('▲', suit.glyph)));
  }
  if (hotkey != null) node.append(el('div', 'hotkey', String(hotkey)));
  return node;
}

function heroElement(state, sideName) {
  const side = state[sideName];
  const foe = sideName === 'ai';
  const hero = el('div', `hero${foe ? ' foe' : ''}`);
  hero.id = foe ? 'hero-ai' : 'hero-player';
  hero.append(el('div', 'hero-face', foe ? '♛' : '✦'));
  const info = el('div');
  info.append(
    el('div', 'hero-name', foe ? 'The Croupier' : 'You, the Lantern-Bearer'),
    el('div', 'hero-title', foe ? 'keeper of the house flame' : 'nine rounds to keep your light'),
  );
  const lifeWrap = el('div', 'life-wrap');
  const lifeNum = el('span', `life-num${side.life <= 6 ? ' low' : ''}`, String(Math.max(0, side.life)));
  const bar = el('div', 'life-bar');
  const fill = el('div', 'life-fill');
  fill.style.width = `${Math.max(0, Math.min(100, (side.life / side.maxLife) * 100))}%`;
  bar.append(fill);
  lifeWrap.append(el('span', '', '♥'), lifeNum, bar);
  if (side.shield > 0) lifeWrap.append(el('span', 'shield-chip', `🛡 ${side.shield}`));
  info.append(lifeWrap);
  hero.append(info);

  const energy = el('div', 'energy');
  energy.title = 'Lanterns (energy)';
  for (let i = 0; i < side.maxEnergy; i++) {
    energy.append(el('span', `lantern${i < side.energy ? '' : ' spent'}`, '✦'));
  }
  energy.append(el('span', 'energy-label', `${side.energy}/${side.maxEnergy} lanterns`));
  hero.append(energy);
  return hero;
}

export function renderTopBar(state) {
  const pips = $('round-pips');
  pips.replaceChildren(el('span', 'pip-label', `ROUND ${Math.min(state.round, MAX_ROUNDS)} / ${MAX_ROUNDS}`));
  for (let r = 1; r <= MAX_ROUNDS; r++) {
    const pip = el('span', `pip${r < state.round ? ' done' : r === state.round ? ' now' : ''}`);
    pips.append(pip);
  }
}

export function renderHeroes(state, ui) {
  const foeRow = $('foe-row');
  foeRow.replaceChildren(heroElement(state, 'ai'));
  const foeHand = el('div', 'foe-hand');
  state.ai.hand.forEach((_, i) => {
    const back = el('div', 'back');
    back.style.setProperty('--tilt', `${(i - (state.ai.hand.length - 1) / 2) * 4}deg`);
    foeHand.append(back);
  });
  foeHand.append(el('span', 'foe-hand-count',
    `${state.ai.hand.length} cards in hand · ${state.ai.deck.length} in deck`));
  foeRow.append(foeHand);

  const playerRow = $('player-row');
  playerRow.replaceChildren(heroElement(state, 'player'));
  const hint = el('span', `burn-hint${ui.burnArmed ? ' armed' : ''}`,
    ui.burnArmed ? 'Choose a card to burn for +1 lantern (B to cancel)'
      : state.player.burnedThisRound ? 'Burn used this round'
        : 'Press B, then a card, to burn it for +1 lantern');
  playerRow.append(hint);
  if (state.phase === 'player' && !state.winner) {
    const end = el('button', '', 'End turn — clash! ⏎');
    end.id = 'btn-end';
    end.type = 'button';
    end.addEventListener('click', ui.onEndTurn);
    playerRow.append(end);
  } else {
    playerRow.append(el('div', 'turn-banner',
      state.winner ? 'The duel is decided.'
        : state.phase === 'ai' ? 'The Croupier is playing…'
          : 'The lanes clash!'));
  }
}

export function renderLanes(state, ui) {
  const wrap = $('lanes');
  wrap.replaceChildren();
  LANES.forEach((suitKey, laneIndex) => {
    const suit = SUITS[suitKey];
    const lane = el('section', 'lane');
    lane.dataset.suit = suitKey;
    lane.dataset.lane = String(laneIndex);
    if (ui.targetableLanes.has(laneIndex)) lane.classList.add('targetable');
    const clash = state.lastClash?.[laneIndex];
    if (ui.clashLane === laneIndex && clash && clash.damageTo) {
      lane.classList.add(clash.damageTo === 'ai' ? 'clash-win' : 'clash-lose');
    }
    lane.addEventListener('click', () => ui.onLane(laneIndex));

    const head = el('div', 'lane-head');
    head.append(
      el('span', '', suit.glyph),
      el('span', '', suit.lane),
      el('kbd', 'lane-key', 'QWE'[laneIndex]),
    );
    lane.append(head);

    const foeSide = el('div', 'lane-side');
    if (state.ai.lanes[laneIndex].length) {
      for (const card of state.ai.lanes[laneIndex]) {
        const node = cardElement(card, { laneIndex });
        if (card.uid === ui.justPlayedUid) node.classList.add('just-played');
        foeSide.append(node);
      }
    } else {
      foeSide.append(el('div', 'lane-empty', 'Croupier has committed nothing here'));
    }
    lane.append(foeSide);

    const p = lanePower(state.player, laneIndex);
    const a = lanePower(state.ai, laneIndex);
    const vs = el('div', 'lane-vs');
    const aiTotal = el('span', `total${a > p ? ' ahead' : a < p ? ' behind' : ''}`, String(a));
    const playerTotal = el('span', `total${p > a ? ' ahead' : p < a ? ' behind' : ''}`, String(p));
    vs.append(el('span', 'vs-word', 'foe'), aiTotal, el('span', 'vs-word', '— clash —'), playerTotal, el('span', 'vs-word', '✦ you'));
    lane.append(vs);

    const verdict = el('div', 'lane-verdict');
    if (clash && ui.clashLane >= laneIndex) {
      verdict.textContent = clash.damageTo === null
        ? 'Tied lane — no damage'
        : clash.damageTo === 'ai'
          ? `You win this lane: Croupier takes ${clash.amount}`
          : `Croupier wins this lane: you take ${clash.amount}`;
    } else if (p !== a) {
      const diff = Math.min(Math.abs(p - a), 6);
      verdict.textContent = p > a ? `Winning by ${p - a} → ${diff} damage` : `Losing by ${a - p} → ${diff} damage`;
    } else if (p > 0) {
      verdict.textContent = 'Dead even';
    }
    lane.append(verdict);

    const playerSide = el('div', 'lane-side');
    if (state.player.lanes[laneIndex].length) {
      for (const card of state.player.lanes[laneIndex]) {
        const node = cardElement(card, { laneIndex });
        if (card.uid === ui.justPlayedUid) node.classList.add('just-played');
        playerSide.append(node);
      }
    } else {
      playerSide.append(el('div', 'lane-empty',
        ui.targetableLanes.has(laneIndex) ? 'Click to commit the selected card here' : 'Your side of the lane is empty'));
    }
    lane.append(playerSide);
    wrap.append(lane);
  });
}

export function renderHand(state, ui) {
  const hand = $('hand');
  hand.replaceChildren();
  if (!state.player.hand.length) {
    hand.append(el('div', 'hand-empty', 'Your hand is empty — end the turn and draw next round.'));
    return;
  }
  state.player.hand.forEach((card, i) => {
    const node = cardElement(card, { hotkey: i + 1 });
    const mid = (state.player.hand.length - 1) / 2;
    node.style.setProperty('--tilt', `${(i - mid) * 2.4}deg`);
    node.style.setProperty('--lift', `${Math.abs(i - mid) * 3}px`);
    if (card.cost > state.player.energy) node.classList.add('unaffordable');
    if (i === ui.selected) node.classList.add('selected');
    if (ui.dealtUids.has(card.uid)) {
      node.classList.add('dealt');
      node.style.setProperty('--deal-delay', `${i * 0.07}s`);
    }
    node.addEventListener('click', () => ui.onHandCard(i));
    hand.append(node);
  });
}

export function renderRail(state) {
  const intent = $('intent-card');
  intent.replaceChildren(
    el('span', 'intent-label', '♛ The Croupier leans'),
    document.createTextNode(state.intent?.text ?? 'The Croupier is watching your hand…'),
  );
  const log = $('log');
  log.replaceChildren(...state.log.slice(-14).map((line) => el('li', '', line)));
  log.scrollTop = log.scrollHeight;
}

export function renderAll(state, ui) {
  renderTopBar(state);
  renderHeroes(state, ui);
  renderLanes(state, ui);
  renderHand(state, ui);
  renderRail(state);
  $('status').textContent =
    `Round ${state.round}. Your life ${state.player.life}, Croupier life ${state.ai.life}. ` +
    `Lanterns ${state.player.energy}. ${state.intent?.text ?? ''}`;
}

/** Floating feedback text over an element (damage, heals, ability calls). */
export function floater(text, anchorId, kind = '') {
  const anchor = document.getElementById(anchorId);
  const layer = $('floaters');
  const node = el('div', `floater ${kind}`, text);
  if (anchor) {
    const rect = anchor.getBoundingClientRect();
    node.style.left = `${rect.left + rect.width / 2}px`;
    node.style.top = `${rect.top + rect.height / 2}px`;
  } else {
    node.style.left = '50%';
    node.style.top = '40%';
  }
  layer.append(node);
  setTimeout(() => node.remove(), 1300);
}

export function markHeroHit(sideName) {
  const hero = document.getElementById(sideName === 'ai' ? 'hero-ai' : 'hero-player');
  if (!hero) return;
  hero.classList.remove('hit');
  void hero.offsetWidth; // restart the shake
  hero.classList.add('hit');
}
