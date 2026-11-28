/**
 * Nebula Brewery — bootstrap
 * Makes sure this is the only tab playing, loads the save, opens the window onto space, builds
 * the room, starts the clocks.
 *
 *   state.js / engine.js / save.js   the game itself: numbers, rules, persistence
 *   gfx/, scenes/                    what you see out of the window (WebGL2)
 *   ui/                              the room you are standing in (DOM)
 */

import { state, replaceState } from './state.js';
import * as engine from './engine.js';
import { loadGame, saveGame, startAutoSave, newerSave, storedSave, loadReport, freeze } from './save.js';
import { claimTab } from './tab.js';
import { createRenderer, CAPTURE } from './gfx/renderer.js';
import { createHomeScene } from './scenes/home.js';
import { createPlaces } from './scenes/zones.js';
import { registerDeepScenes } from './scenes/deep.js';
import { createBlackHole } from './scenes/blackhole.js';
import { createUI } from './ui/app.js';
import { setSoundEnabled } from './audio.js';

const app = document.getElementById('app');

/**
 * Something to show in place of the game: a sentence or two and a button or two.
 * buttons: [label, extra class, action(note)] where note(text) writes a line under the buttons.
 */
function standIn(text, buttons) {
    app.innerHTML = `<div class="noscript standin"><div>
        <p>${text}</p>
        <p class="standin-do">${buttons.map(([label, cls], i) => `<button type="button" class="btn ${cls}" data-i="${i}">${label}</button>`).join(' ')}</p>
        <p class="note" role="status"></p>
    </div></div>`;
    const note = (t) => { const n = app.querySelector('.standin .note'); if (n) n.textContent = t; };
    app.querySelector('.standin').addEventListener('click', (e) => {
        const b = e.target.closest('[data-i]');
        if (b) buttons[+b.dataset.i][2](note);
    });
}

/* Safari clears a site's storage after a week of browsing without a visit, unless the page was added to the Home Screen */
function safariTab() {
    const ua = navigator.userAgent;
    const safari = /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/.test(ua);
    const installed = navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    return safari && !installed;
}

async function boot() {
    /* 1. only one tab plays */
    const claim = await claimTab({
        ask: () => new Promise((resolve) => {
            window.__nbBooted = 'waiting';              /* the page is fine: it is waiting for an answer */
            standIn('Nebula Brewery is already open in another tab. Two at once would overwrite each other\'s save.', [
                ['Play here', 'go', () => resolve(true)],
                ['Leave it there', '', () => resolve(false)],
            ]);
        }),
        onTaken: () => {
            saveGame();
            freeze();
            engine.stopGameLoop();
            standIn('The bar has moved to another tab. Nothing more is saved from this one.', [['Bring it back here', 'go', () => location.reload()]]);
        },
    });
    if (claim === 'left') {
        standIn('This tab is not playing. The game carries on in the other one.', [['Play here after all', '', () => location.reload()]]);
        return;
    }
    app.innerHTML = '';

    /* 2. the save */
    const saved = loadGame();
    if (newerSave()) {
        /* Written by a later release than this copy of the page (a stale cache, or a release rolled back).
           Do not play over it, and do not start anything that would save. */
        window.__nbBooted = 'waiting';
        standIn('Your save was written by a newer version of Nebula Brewery than the one this page just loaded. It has not been touched.', [
            ['Reload to update', 'go', () => location.reload()],
            ['Copy my save', '', (note) => {
                const data = storedSave();
                const done = () => note('Save copied. Keep it somewhere safe.');
                const fail = () => note('Could not copy it. Your save is still stored in this browser.');
                if (data && navigator.clipboard) navigator.clipboard.writeText(data).then(done, fail);
                else fail();
            }],
        ]);
        return;
    }
    if (saved) replaceState(saved);
    if (!state.secretFlags) state.secretFlags = {};
    if (!state.keepsakes) state.keepsakes = {};

    /* 3. the window onto space */
    const canvas = document.getElementById('space');
    const renderer = createRenderer(canvas);
    if (!renderer) {
        window.__nbBooted = 'waiting';
        app.innerHTML = '<p class="noscript">Nebula Brewery draws the universe with WebGL2, which this browser or device does not offer.</p>';
        return;
    }
    /* if the graphics card is taken away (a driver reset, a phone short of memory): save, and start again when it is back */
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); saveGame(); });
    canvas.addEventListener('webglcontextrestored', () => location.reload());
    setSoundEnabled(state.settings.sound !== false);
    const home = createHomeScene(renderer.gfx);
    const places = createPlaces(renderer.gfx);
    registerDeepScenes(places);
    places.register('core', createBlackHole);
    const ui = createUI({ renderer, home, places });
    renderer.go(home);

    /* 4. anything the player should be told about their save, then what happened while they were away */
    const report = loadReport(), told = [];
    if (report.recoveredFrom) told.push(`<p>The save in this browser could not be read, so the game went back to its backup from ${new Date(report.recoveredFrom.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. The unreadable save has been kept aside.</p>`);
    if (report.unreadable) told.push('<p>The save in this browser could not be read, and there was no backup to go back to. A new game has started. The unreadable save has been kept aside in case it can be repaired.</p>');
    if (report.audit) told.push(`<p>Cosmic Memory now counts Big Bangs: one for each, as the design always said. Earlier versions paid more the longer you waited, sometimes millions.</p>
        <div class="rows"><div>Yours was<b>${report.audit.before.toLocaleString()}</b></div><div class="good">It is now<b>${report.audit.after.toLocaleString()}</b></div></div>
        <p>The old figure is kept in the ledger.</p>`);
    if (told.length) ui.sheets.after(() => ui.sheets.notice({ caps: 'About your save', title: 'Something changed', body: told.join('') }));
    if (safariTab() && !state.settings.safariNoted) {
        state.settings.safariNoted = true;
        ui.sheets.after(() => ui.sheets.notice({
            caps: 'Worth knowing', title: 'Safari forgets',
            body: '<p>Safari clears what a website has stored if you go a week without visiting it. To keep your brewery, add this page to your Home Screen (Share, then Add to Home Screen), or keep a save file. Settings can make one at any time.</p>',
            button: 'Save a file now', action: () => ui.sheets.downloadSave(),
        }));
    }
    const welcomeBack = (earned) => { if (earned > 0) ui.sheets.after(() => ui.sheets.offline(earned)); };
    if (saved && saved.lastSaved) welcomeBack(engine.away((Date.now() - saved.lastSaved) / 1000));

    /* 5. one animation frame: the interface catches up with the numbers, then the universe is drawn */
    engine.startGameLoop((s) => {
        ui.update(s);
        if (!CAPTURE) {
            renderer.frame(performance.now());
            ui.chart.afterFrame(renderer.view.dt);          /* postcards are taken while the pixels are still there */
        }
    }, welcomeBack);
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
    window.__nbBooted = true;
    const failed = document.getElementById('nb-fail');
    if (failed) failed.remove();            /* an earlier hiccup turned out not to be fatal */
}

boot();
