// The smoke test: the whole game in a real browser, driven from outside. It serves the project,
// opens it in headless Chrome, and walks through what must never break: starting, every place,
// a Big Bang, saves old and new, a second tab, a file that fails to load, coming back after time away.
//
//   node tools/smoke.mjs               on this machine's graphics card
//   node tools/smoke.mjs --software    drawing on the processor (a machine with no card, such as CI)
//   node tools/smoke.mjs --shots out   also keep a few screenshots in ./out
//
// Exits 1 if any check fails. Needs Chrome or Edge installed; see tools/cdp.mjs.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { launch, sleep } from './cdp.mjs';
import { serve, ROOT } from './serve.mjs';

const software = process.argv.includes('--software');
const shotsAt = process.argv.indexOf('--shots');
const SHOTS = shotsAt > 0 ? resolve(process.argv[shotsAt + 1] || 'shots') : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const site = await serve(0);
const URL = site.url + 'index.html';
const browser = await launch({ width: 1366, height: 768, gpu: software ? 'software' : true });
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '   ' + detail : '')); };
const shot = async (page, name) => { if (SHOTS) writeFileSync(resolve(SHOTS, name + '.jpg'), await page.screenshot({ quality: 85 })); };

const KEY = 'nebula-brewery-save';
const ready = (page) => page.until('window.__nb && window.__nb.ready', 20000);
/* a page saves as it is left; stop this one doing so, so that a save planted for the next page survives */
const holdSaves = (page) => page.eval(`(() => { const set = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === '${KEY}') return; return set.call(this, k, v); }; })()`);
const plant = async (page, text) => { await page.eval(`localStorage.setItem('${KEY}', ${JSON.stringify(text)})`); await holdSaves(page); };
const text = (page, selector) => page.eval(`(document.querySelector(${JSON.stringify(selector)}) || {}).textContent || ''`);

try {
    const page = await browser.newPage();

    /* 1. a first visit */
    await page.goto(URL);
    await page.eval('localStorage.clear()');
    await holdSaves(page);
    await page.goto(URL);
    check('a first visit starts the game', await ready(page) && (await page.eval('window.__nbBooted')) === true);
    check('the page can draw (WebGL2)', await page.eval(`!!window.__nb.renderer.gfx.gl && window.__nb.renderer.gfx.gl.getParameter(window.__nb.renderer.gfx.gl.VERSION).includes('WebGL 2')`));

    /* 2. every place, once, counting the textures alive */
    await page.eval(`(() => {
        const gl = window.__nb.renderer.gfx.gl; window.__tex = 0;
        const make = gl.createTexture.bind(gl), drop = gl.deleteTexture.bind(gl);
        gl.createTexture = () => { window.__tex++; return make(); };
        gl.deleteTexture = (t) => { if (t) window.__tex--; return drop(t); };
    })()`);
    const ids = JSON.parse(await page.eval(`import('./js/data/zones.js').then((z) => JSON.stringify(z.ZONES.map((x) => x.id)))`));
    const textures = [];
    let glErrors = 0, stuck = 0;
    for (const id of ids) {
        await page.eval(`(() => { const nb = window.__nb; nb.show(${JSON.stringify(id)}); window.__from = null; })()`);
        /* wait until that scene is the one on screen and has been drawn a few times */
        const drawn = await page.until(`(() => { const nb = window.__nb, r = nb.renderer; if (r.scene !== nb.places.get(${JSON.stringify(id)})) return false; if (window.__from === null) window.__from = r.view.frame; return r.view.frame - window.__from >= 4; })()`, software ? 60000 : 15000);
        if (!drawn) stuck++;
        textures.push(await page.eval('window.__tex'));
        if (await page.eval('window.__nb.renderer.gfx.gl.getError()')) glErrors++;
    }
    await shot(page, 'last-place');
    check(`all ${ids.length} places are drawn`, stuck === 0 && glErrors === 0, `never drawn: ${stuck}, WebGL errors: ${glErrors}`);
    check('maps of places left behind are released', Math.max(...textures) <= textures[1] + 6, 'textures alive after each place: ' + textures.join(' '));
    await page.eval('window.__nb.show()');
    await page.until('window.__nb.renderer.scene === window.__nb.home');
    await sleep(600);

    /* 3. a Big Bang */
    await page.eval(`(() => { const s = window.__nb.state(); s.totalEarned = 4e12; s.stardust = 1e9; s.buildings.observatory = 30; window.__nb.ui.sheets.prestige(); })()`);
    await page.until(`document.querySelector('.btn.bangb')`);
    const offered = await text(page, '.sheet .rows .good b');
    await page.eval(`document.querySelector('.btn.bangb').click()`);
    await page.until('window.__nb.state().prestigeCount === 1 && !window.__nb.home.busy', software ? 90000 : 30000);
    const after = JSON.parse(await page.eval(`(() => { const s = window.__nb.state(); return JSON.stringify({ memory: s.cosmicMemory, bangs: s.prestigeCount, observatories: s.buildings.observatory }); })()`));
    check('a Big Bang pays one Cosmic Memory', offered === '+1' && after.memory === 1 && after.bangs === 1 && after.observatories === 0, `offered "${offered}", then ${JSON.stringify(after)}`);
    const backups = JSON.parse(await page.eval(`import('./js/save.js').then((m) => JSON.stringify(m.listBackups().map((b) => [b.kind, b.bigBangs, b.stardust])))`));
    check('the universe before it is kept as a backup', backups.some(([kind, bangs, dust]) => kind === 'bang' && bangs === 0 && dust >= 1e9), JSON.stringify(backups));

    /* 4. the settings sheet, with its backups */
    await page.eval('window.__nb.ui.sheets.settings()');
    await page.until(`document.querySelector('.backups')`);
    await sleep(500);
    await shot(page, 'settings');
    check('settings list the backup and offer a save file', (await text(page, '.backups')).includes('Before the last Big Bang') && (await text(page, '.sheet .stack')).includes('Save to a file'));
    const diag = await page.eval(`import('./js/diagnostics.js').then((m) => m.diagnostics({ renderer: window.__nb.renderer }))`);
    check('diagnostics describe the game and the graphics card, and nothing else', /^Nebula Brewery \d+\.\d+\.\d+/.test(diag) && /Graphics: \S/.test(diag) && /Errors: none recorded/.test(diag), diag.split('\n')[0]);
    await page.eval('window.__nb.ui.sheets.close()');

    /* 5. saves are stamped, and every save in tests/fixtures still loads */
    const version = JSON.parse(await page.eval(`import('./js/save.js').then((m) => { m.saveGame(); return JSON.stringify([JSON.parse(localStorage.getItem('${KEY}')).version, m.SAVE_VERSION]); })`));
    check('saves carry the format version', version[0] === version[1], `version ${version[0]}`);
    for (const file of readdirSync(resolve(ROOT, 'tests/fixtures')).filter((f) => f.endsWith('.json'))) {
        const fixture = readFileSync(resolve(ROOT, 'tests/fixtures', file), 'utf8'), was = JSON.parse(fixture);
        await page.eval('localStorage.clear()');
        await plant(page, fixture);
        await page.goto(URL);
        const ok = await ready(page);
        await sleep(400);
        const now = ok ? JSON.parse(await page.eval(`(() => { const s = window.__nb.state(); return JSON.stringify({ clicks: s.totalClicks, memory: s.cosmicMemory, bangs: s.prestigeCount, sheet: (document.querySelector('.sheet h3') || {}).textContent || '' }); })()`)) : {};
        const audited = (was.cosmicMemory || 0) > (was.prestigeCount || 0);
        check(`a save from ${file.replace('.json', '')} loads`, ok && now.clicks === was.totalClicks && now.memory === Math.min(was.cosmicMemory, was.prestigeCount) && (!audited || now.sheet === 'Something changed'), JSON.stringify(now));
        if (audited) await shot(page, 'audit-notice');
    }

    /* 6. coming back after two hours away */
    await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('${KEY}')); s.buildings.observatory = 500; s.lastSaved = Date.now() - 2 * 3600 * 1000; localStorage.clear(); localStorage.setItem('${KEY}', JSON.stringify(s)); })()`);
    await holdSaves(page);
    await page.goto(URL);
    await ready(page);
    check('time away is paid, and said', await page.until(`[...document.querySelectorAll('.sheet h3')].some((h) => h.textContent === 'The taps kept running')`, 8000));

    /* 7. a save from a newer release is left alone */
    await page.eval(`(() => { const s = JSON.parse(localStorage.getItem('${KEY}')); s.version = 99; s.marker = 'do-not-touch'; localStorage.setItem('${KEY}', JSON.stringify(s)); })()`);
    await holdSaves(page);
    await page.goto(URL);
    await page.until(`document.querySelector('.standin')`, 8000);
    check('a newer save: the game does not start over it', (await text(page, '.standin')).includes('newer version') && !(await page.eval('!!window.__nb')));
    await shot(page, 'newer-save');
    await page.goto('about:blank');
    await page.goto(URL);
    await sleep(800);
    const kept = JSON.parse(await page.eval(`localStorage.getItem('${KEY}')`));
    check('a newer save: untouched after the page is left', kept.version === 99 && kept.marker === 'do-not-touch');
    await page.eval('localStorage.clear()');
    await page.goto(URL);
    await ready(page);

    /* a laptop that slept for two hours with the tab open is paid like a closed tab, not in full */
    await page.eval(`(() => { const s = window.__nb.state(); s.buildings.observatory = 1000; window.__dust = s.stardust; const real = Date.now.bind(Date); Date.now = () => real() + 2 * 3600 * 1000; })()`);
    const slept = await page.until(`[...document.querySelectorAll('.sheet h3')].some((h) => h.textContent === 'The taps kept running')`, 8000);
    const paid = await page.eval('window.__nb.state().stardust - window.__dust');
    check('a machine that slept is paid as time away', slept && paid > 300000 && paid < 420000, `${Math.round(paid)} for two hours at 100 a second`);
    await page.eval('window.__nb.ui.sheets.close()');

    const before = page.problems().length;

    /* 8. a second tab */
    const other = await browser.newPage();
    await other.goto(URL);
    await other.until(`document.querySelector('.standin')`, 8000);
    check('a second tab asks before playing', (await text(other, '.standin')).includes('already open in another tab') && !(await other.eval('!!window.__nb')));
    await shot(other, 'second-tab');
    await page.eval(`window.__nb.state().stardust = 4321`);
    await other.eval(`document.querySelector('.standin [data-i="0"]').click()`);
    const took = await ready(other);
    const moved = await page.until(`(document.querySelector('.standin') || {}).textContent && document.querySelector('.standin').textContent.includes('moved to another tab')`, 8000);
    check('"Play here" moves the game to the second tab', took && moved && (await other.eval('window.__nb.state().stardust')) >= 4321, 'the first tab saved before letting go');
    check('the first tab stops saving', (await page.eval(`import('./js/save.js').then((m) => m.saveGame())`)) === false);
    await page.close();

    /* 9. a file that does not arrive */
    await other.eval('localStorage.clear()');
    await holdSaves(other);
    await other.block(['*/js/engine.js']);
    await other.goto(URL);
    const said = await other.until(`document.getElementById('nb-fail')`, 12000);
    check('a file that fails to load is explained, not a black page', said && (await text(other, '#nb-fail')).includes('could not start') && (await text(other, '#nb-fail')).includes('Reload'));
    await shot(other, 'could-not-start');
    await other.block([]);
    await other.goto(URL);
    check('and a reload recovers', await ready(other));

    /* 10. Safari is told, once, that it forgets sites it has not seen for a week */
    await other.call('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15' });
    await other.eval('localStorage.clear()');
    await holdSaves(other);
    await other.goto(URL);
    await ready(other);
    check('Safari gets the note about its week-long memory', await other.until(`[...document.querySelectorAll('.sheet h3')].some((h) => h.textContent === 'Safari forgets')`, 8000) && (await other.eval('window.__nb.state().settings.safariNoted')) === true);
    await shot(other, 'safari-note');

    const errors = [...page.problems().slice(0, before), ...other.problems().filter((l) => !/engine\.js|ERR_BLOCKED_BY_CLIENT|Failed to load resource/.test(l.text))];
    check('no errors in the console along the way', errors.length === 0, errors.slice(0, 5).map((l) => l.type + ': ' + l.text.slice(0, 240)).join(' | '));
} catch (e) {
    failed++;
    console.log('FAIL  the smoke test itself stopped: ' + (e.stack || e));
} finally {
    await browser.close();
    await site.close();
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll checks passed');
process.exit(failed ? 1 : 0);
