/**
 * Nebula Brewery — bootstrap
 * Loads the save, opens the window onto space, builds the room, starts the clocks.
 *
 *   state.js / engine.js / save.js   the game itself: numbers, rules, persistence
 *   gfx/, scenes/                    what you see out of the window (WebGL2)
 *   ui/                              the room you are standing in (DOM)
 */

import { state, replaceState } from './state.js';
import * as engine from './engine.js';
import { loadGame, saveGame, startAutoSave, calculateOfflineProduction, newerSave, storedSave } from './save.js';
import { createRenderer, CAPTURE } from './gfx/renderer.js';
import { createHomeScene } from './scenes/home.js';
import { createPlaces } from './scenes/zones.js';
import { registerDeepScenes } from './scenes/deep.js';
import { createBlackHole } from './scenes/blackhole.js';
import { createUI } from './ui/app.js';
import { setSoundEnabled } from './audio.js';

(function boot() {
    const saved = loadGame();
    if (newerSave()) {
        /* The save was written by a later release than this copy of the page (a stale cache, or a release
           rolled back). Do not play over it, and do not start anything that would save. */
        const app = document.getElementById('app');
        app.innerHTML = `<div class="noscript"><div style="max-width: 46ch">
            <p>Your save was written by a newer version of Nebula Brewery than the one this page just loaded. It has not been touched.</p>
            <p style="margin-top: 22px"><button type="button" class="btn go" data-a="reload">Reload to update</button> <button type="button" class="btn" data-a="copy">Copy my save</button></p>
            <p class="note" role="status"></p>
        </div></div>`;
        app.addEventListener('click', (e) => {
            const a = e.target.dataset.a, note = app.querySelector('.note');
            if (a === 'reload') location.reload();
            else if (a === 'copy') {
                const data = storedSave();
                const done = () => { note.textContent = 'Save copied. Keep it somewhere safe.'; };
                const fail = () => { note.textContent = 'Could not copy it. Your save is still stored in this browser.'; };
                if (data && navigator.clipboard) navigator.clipboard.writeText(data).then(done, fail);
                else fail();
            }
        });
        return;
    }
    if (saved) replaceState(saved);
    if (!state.secretFlags) state.secretFlags = {};
    /* v1 handed the Void to anyone who bought The Absurdity. Now it has to be found. */
    if (state.zones.theVoid && !state.secretFlags.voidFound) delete state.zones.theVoid;

    const renderer = createRenderer(document.getElementById('space'));
    if (!renderer) {
        document.getElementById('app').innerHTML = '<p class="noscript">Nebula Brewery draws the universe with WebGL2, which this browser or device does not offer.</p>';
        return;
    }
    /* if the graphics card is taken away (a driver reset, a phone short of memory): save, and start again when it is back */
    const canvas = document.getElementById('space');
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); saveGame(); });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    setSoundEnabled(state.settings.sound !== false);
    const home = createHomeScene(renderer.gfx);
    const places = createPlaces(renderer.gfx);
    registerDeepScenes(places);
    places.register('core', createBlackHole);
    const ui = createUI({ renderer, home, places });
    renderer.go(home);

    if (saved && saved.lastSaved) {
        if (Date.now() - saved.lastSaved >= 8 * 3600e3) (state.secretFlags ||= {}).idleFor8Hours = true;     /* "Waiting on the Universe" */
        const earned = calculateOfflineProduction(saved.lastSaved, engine.calculateProductionPerSecond());
        if (earned > 0) {
            state.stardust += earned;
            state.totalEarned += earned;
            ui.sheets.offline(earned);
        }
    }

    /* one animation frame: the interface catches up with the numbers, then the universe is drawn */
    engine.startGameLoop((s) => {
        ui.update(s);
        if (!CAPTURE) {
            renderer.frame(performance.now());
            ui.chart.afterFrame(renderer.view.dt);          /* postcards are taken while the pixels are still there */
        }
    });
    startAutoSave();

    /* a handle for the capture tools and for poking at things from the console: local runs only, or add ?dev */
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || /[?&]dev\b/.test(location.search)) {
        window.__nb = {
            state: () => state, engine, renderer, home, places, ui,
            show(id) { renderer.go(id ? places.get(id) : home); },
            step(dt = 1 / 60, n = 1) { for (let i = 0; i < n; i++) { ui.update(state); renderer.frame(performance.now(), dt); } return renderer.view.frame; },
            ready: true,
        };
    }
})();
