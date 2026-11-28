# ✦ NEBULA BREWERY ✦

**A space idle clicker game.** Click a star. Build a brewery. Explore the universe. Accidentally learn astrophysics.

[![Netlify Status](https://img.shields.io/badge/play-now-F59E0B?style=for-the-badge)](https://mbausam.github.io/nebula-brewery)
[![License](https://img.shields.io/badge/license-MIT-7C3AED)](./LICENSE)
[![Made with](https://img.shields.io/badge/made%20with-vanilla%20JS-06B6D4)]()

---

## 🍺 What is this?

Nebula Brewery is an idle clicker in the spirit of Cookie Clicker and Universal Paperclips — but set in space, with a deliberately hidden secret mission: **you're going to learn real astrophysics whether you like it or not.**

Every fact is real. Every joke is earned. Every upgrade makes you want the next one immediately. The game should feel like you wandered into a bar at the edge of the universe, ordered a drink, and woke up understanding what a pulsar is.

---

## 🌌 What's new in v2: the universe is real now

v1 was a clicker *about* space. v2 puts you in it. The numbers, the rules and every word of the writing are the same game; everything you look at has been rebuilt.

- **A window, not a web page.** One full-screen WebGL2 canvas shows your star and the nebula it lights. The interface is the bar you are standing in: a neon sign, the menu, the counter with its news ticker, and whoever is sitting at it.
- **Everything you buy is out there.** Star cursors orbit and dart in to tap. Observatories sweep scan beams. Distilleries trail purple plumes. Pulsars spin, wormholes trade traffic, a Dyson swarm fills in panel by panel. Black hole taps and dark matter bend the starlight behind them, and multiverse taps tear the sky open onto somebody else's.
- **A star chart at true scale.** Every place sits at its real distance on a logarithmic ruler, 408 km to 46.5 billion light-years: each step to the right is ten times further.
- **You actually go there.** Each destination is drawn live. Earth, the Moon, Mars, Jupiter, Saturn and its rings, Pluto, the asteroid belt, a comet in the Oort Cloud with both of its tails, Proxima Centauri mid-flare, all seven TRAPPIST-1 worlds, Sagittarius A* (a real Schwarzschild black hole: every pixel follows a solved light path), Andromeda, and the deep field at the edge of what can be seen. The discovery text types itself out; the true facts arrive one at a time; a postcard of your first look is pinned to the chart.
- **The four missing zones from the design document are in:** the Galactic Core, Andromeda, the Observable Universe Edge, and one more that is not on the chart.
- **A Big Bang worth pressing the button for.** The button wakes up as you approach (dim at 50%, pulsing at 75%, glowing at 90%). Press it and everything you built spirals into the star, the screen goes white, then black, and a new star lights.
- **Things that were written but never switched on, now work:** four regulars who could never walk in, three hidden achievements with no trigger, and six exploration achievements from the design document.
- **Phones, keyboards, and people who get motion sick.** The menu becomes a drawer on small screens, Space or Enter taps the star, `M` opens the chart, and `prefers-reduced-motion` is respected.

Runs at 60 fps on a 2017 laptop with integrated graphics. If a frame runs long, the renderer quietly lowers its own resolution rather than stutter.

---

## ✨ Features

- **Click a nebula star** — collect stardust, the game's single currency
- **11 buildings** — from humble Observatories to Multiverse Taps that drain parallel universes (they don't know, probably)
- **8 spacecraft tiers** — StarHopper to The Absurdity, each unlocking new exploration zones
- **20 places to visit** — Earth Orbit to the Observable Universe Edge, each a live scene, each with real NASA/ESA astronomical facts wrapped in absurdist commentary
- **60+ upgrades** — click upgrades, building upgrades, global production boosts, and space tech
- **40+ achievements** — production milestones, exploration discoveries, and hidden secrets
- **Big Bang Reset** — the prestige mechanic. Collapse your operation and restart with permanent Cosmic Memory multipliers
- **10 unique patrons** — cosmic characters who visit your brewery bar with evolving dialogue trees
- **News ticker** — scrolling headlines blending real space facts with absurdity ("Pluto sends strongly-worded letter to IAU regarding 'planet' reclassification")
- **Procedural audio** — Web Audio API sounds, no external files
- **Offline production** — earn 50% stardust while away, capped at 8 hours
- **Save/load** — kept in your browser, with a save file you can download and carry to any device, automatic backups (before every update, before every Big Bang, once a day), and export/import as text
- **Zero dependencies** — no frameworks, no build step, nothing to install. Just vanilla JS, HTML, CSS and GLSL.

---

## 🚀 Quick Start

```bash
# Clone the repo
git clone https://github.com/Mbausam/nebula-brewery.git

# Start any static server (ES modules need HTTP, not file://)
cd nebula-brewery
node tools/serve.mjs          # or: python -m http.server 8080

# Open http://localhost:8080
```

That's it. No `npm install`. No build step. Open the browser and click the star. `tools/serve.mjs` also prints your address on the local network, which is the easy way to try it on a phone.

Needs a browser with WebGL2 (every current one). On localhost, or with `?dev` on the address, a `__nb` handle is available in the console: `__nb.show('galacticCore')` jumps to any place by its zone id, `__nb.show()` comes home.

### Checking your changes

Everything here runs on Node 22 or later with nothing installed. `package.json` exists only to name these commands; it has no dependencies.

```bash
node --test               # the rules of the game, the data, saves from every old version, the shaders
node tools/sim.mjs        # plays the real engine with a simulated player and prints when each milestone arrives
node tools/smoke.mjs      # opens the game in headless Chrome: every place, a Big Bang, old saves, a second tab
```

If you add content, `node --test` is the one to run: it knows that every id must exist, every unlock condition must be reachable, and every effect must be one the engine applies. Each of those rules is there because the game once shipped without it.

---

## 🧠 The Educational Contract

> Every real fact must be presented with absurd commentary that makes it MORE memorable, not less. The humor is the delivery mechanism for the education.

Nebula Brewery has a hidden second purpose: it's a space education platform in disguise. Players will encounter real astronomical facts dressed as game flavor text, learn about actual spacecraft and cosmic phenomena through zone discovery, and absorb the true scale of the universe through escalating numbers. If you walk away knowing one real thing about space that you didn't know before — that's a win. If you learn ten, that's a triumph. If you go look something up, that's everything.

v2 extends the contract to the pictures. The comet has two tails because comets do (gas blown straight back by the solar wind, dust lagging along the orbit). The TRAPPIST-1 planets circle at their real period ratios. Jupiter's bands shear past each other. The black hole's upper arc is the far side of its own disk, seen over the top.

---

## 🎨 Design Philosophy

| Element | Approach |
|---|---|
| Visual | Space bar at the edge of the universe — warm, worn, alive with color, deep-space darkness always present |
| Writing | Absurdist humor + genuine love of space. The Oort Cloud can make you feel something and also be funny. Both are true. |
| Audio | Procedural Web Audio API — cosmic chimes, deep purchase thunks, ambient drone that deepens as you progress |
| Pacing | Fast early stages, deliberately slow late stages — never boring. Each purchase should make you want the next one immediately. |

---

## 📁 Project Structure

```
nebula-brewery/
├── index.html              # One canvas, one empty div
├── css/
│   └── main.css            # The room: sign, tally, menu, bar, sheets, star chart
├── js/
│   ├── main.js             # Bootstrap — one tab only, loads save, opens the window, starts the loop
│   ├── engine.js           # The rules: tick(dt, now, rng), production, purchases, prestige, time away
│   ├── state.js            # Event-driven state with pub/sub
│   ├── save.js             # localStorage persistence, versions and migrations, backups, save files
│   ├── tab.js              # Settles which browser tab plays when two are open
│   ├── diagnostics.js      # The text a player can copy into a bug report (nothing is ever sent)
│   ├── version.js          # The release number
│   ├── format.js           # Large number formatting (K, M, B, T... Googol)
│   ├── audio.js            # Web Audio API procedural sound system
│   ├── data/
│   │   ├── buildings.js    # 11 buildings with full flavor text
│   │   ├── upgrades.js     # Click, building, global, and space tech upgrades
│   │   ├── spacecraft.js   # 8 spacecraft tiers
│   │   ├── zones.js        # Every zone, with real space facts
│   │   ├── achievements.js # Achievements, hidden ones included
│   │   ├── news.js         # 110 ticker headlines (more are written in docs/ and on their way in)
│   │   └── patrons.js      # 10 patrons with dialogue trees
│   ├── gfx/                # What draws the universe
│   │   ├── gl.js           # Small WebGL2 toolkit: programs, render targets, bloom, GLSL blocks
│   │   └── renderer.js     # Frame loop, scene changes, resolution governor
│   ├── scenes/             # What is out of the window
│   │   ├── home.js         # Your star, its nebula, and the Big Bang
│   │   ├── structures.js   # Everything you have built, in one instanced draw
│   │   ├── planet.js       # Every world: baked surface maps, air, rings, moons, suns
│   │   ├── places.js       # Where each zone really is, and how its scene is staged
│   │   ├── zones.js        # Builds the scene for a zone
│   │   ├── blackhole.js    # Sagittarius A*: light paths from a precomputed geodesic table
│   │   ├── deep.js         # The comet, Andromeda, the deep field, and the Void
│   │   └── sky.js          # Stars
│   └── ui/                 # The room you are standing in
│       ├── app.js          # Tally, shop, tapping the star, layout
│       ├── chart.js        # Star chart, travel, arrivals, postcards
│       ├── sheets.js       # Ledger, settings, Big Bang, patrons, welcome back
│       ├── bar.js          # The counter, and who is sitting at it
│       ├── ticker.js       # The news
│       └── icons.js        # Line icons
├── assets/
│   ├── favicon.svg
│   └── fonts/              # Fraunces, Tilt Neon, Space Mono (SIL Open Font License, included)
├── tests/                  # node --test: data, engine, saves, shaders, the project's own files
│   └── fixtures/           # A save from every version of the save format, loaded by every release
├── tools/
│   ├── serve.mjs           # A static server, for playing locally or on a phone over Wi-Fi
│   ├── sim.mjs             # The pacing simulator: the real engine, a simulated player
│   ├── smoke.mjs           # The whole game in headless Chrome
│   └── cdp.mjs             # The zero-dependency browser driver the smoke test uses
├── package.json            # Names the commands above. No dependencies.
└── docs/
    ├── NEBULA_BREWERY_GDD_v1.0.txt        # Full Game Design Document
    └── NEBULA_BREWERY_Expansion_Vol1.txt  # Expansion content supplement
```

The split is strict: `engine.js`, `state.js`, `save.js` and `data/` never touch the page, `scenes/` never read the game state (the interface tells them what to show), and `ui/` decides nothing (every number comes from the engine). The engine reads no clock of its own: the browser, the tests and the simulator each hand it the time. Saves from every earlier version load, and `tests/fixtures` holds one of each to prove it.

---

## 🗺️ Roadmap

### v1.0
- [x] Core idle loop — click, buildings, upgrades, prestige
- [x] 11 buildings with full flavor text
- [x] 8 spacecraft + exploration zones
- [x] News ticker, patrons, achievements
- [x] Save/load with offline production

### v2.0 (current)
- [x] The universe, rendered live (WebGL2)
- [x] Zone discovery cinematics: every place is a scene you travel to
- [x] Star chart at true logarithmic scale, with postcards
- [x] Galactic Core, Andromeda, Observable Universe Edge, Zone ∞
- [x] Big Bang cinematic
- [x] Mobile layout and touch
- [x] Statistics (the ledger)
- [x] Accessibility: reduced motion, keyboard

### Next
- [ ] PWA support (installable, offline mode)
- [ ] Golden record playable (actual Voyager audio)
- [ ] Return visit dialogue for all zones
- [ ] Hidden upgrades from GDD section 9.2
- [ ] High contrast mode, screen reader pass
- [ ] Tier 11 building (unlocked post-prestige)
- [ ] Seasonal events tied to real astronomical phenomena
- [ ] Educator Mode — all facts with citations and deeper reading links

---

## 🏗️ Tech Stack

| Layer | Tech |
|---|---|
| Language | JavaScript (ES6+ modules) |
| UI | Vanilla JS + CSS Custom Properties |
| Graphics | WebGL2, hand-written GLSL, no libraries |
| State | Plain JS object + pub/sub |
| Audio | Web Audio API (procedural) |
| Storage | localStorage |
| Hosting | GitHub Pages (free, static) |

---

## 📖 Inspiration

- **Cookie Clicker** — the idle loop, the news ticker, the secrets
- **Universal Paperclips** — escalating absurdity, philosophical undertones
- **Kittens Game** — deep systems, long-term progression
- **Carl Sagan's Pale Blue Dot** — the philosophical heart of why space matters
- **NASA APOD** — daily dose of real wonder

---

## 📄 License

MIT — brew freely.

Fonts are under the SIL Open Font License; their licence texts sit beside them in `assets/fonts/`.

---

*"The universe is 13.8 billion years old. It started with a single, incomprehensible explosion of everything from nothing. You're about to do something similar. But smaller. On purpose."*
