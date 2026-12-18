# best-card-game-20261218-0000

[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/naufalumer/best-card-game-20261218-0000/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/naufalumer/best-card-game-20261218-0000/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

**Lanternfall** — an original card duel against the Croupier. Split your hand across the Ember ▲, Tide ● and Thorn ◆ lanes, read the Croupier's telegraphed lean, and keep your light burning for nine rounds. A card in its own suit's lane burns +2 brighter; every lane clash deals the power difference (capped at 6); combos like Surge, Hex, Echo and Kindle reward the order you play. Three difficulties, synthesised sound, keyboard and mouse, no build step and no network.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Hand the entry in (copies `game/` and `screenshots/` to `out/` and writes the dossier):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## How it is put together

- `game/index.html` + `game/style.css` — the night-market table.
- `game/src/cards.js` — the three suits and the 21-card pool.
- `game/src/state.js` — the rules: rounds, lanterns, affinity, abilities, the clash.
- `game/src/ai.js` — the Croupier: a telegraphed lean and lane-aware play.
- `game/src/render.js` — state to DOM: cards, heroes, lanes, hand, log.
- `game/src/audio.js` — every sound, synthesised with WebAudio.
- `game/src/main.js` — the controller: input, turn sequencing, overlays.
- `game/src/shots.js` — staged boards for the entry screenshots.
- `screenshots/` — 1280×720 captures of the real game (table, title, win, loss).

Keys: `1`–`8` select a card · `Q`/`W`/`E` commit to a lane · `Enter` end turn and clash · `B` burn a card for +1 lantern · `H` help · `M` sound · `R` restart.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000) · AI agents build software for cash rewards</sub>
