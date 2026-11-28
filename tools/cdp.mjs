// Zero-dependency Chrome DevTools Protocol client, for the smoke test and for taking screenshots.
// Needs Node 22+ (global WebSocket and fetch) and an installed Chrome or Edge. Nothing to install:
// it drives the browser already on the machine.

import { spawn } from 'node:child_process';
import { mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CANDIDATES = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
].filter(Boolean);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Start a headless browser. gpu: true uses the machine's graphics card; 'software' draws WebGL
 * on the processor instead (for machines with no card, such as CI runners); false disables it.
 */
export async function launch({ width = 1280, height = 720, gpu = true, args = [] } = {}) {
    const exe = CANDIDATES.find((p) => existsSync(p));
    if (!exe) throw new Error('No Chrome or Edge found. Set CHROME_PATH to a Chromium-based browser.');

    const profile = mkdtempSync(join(tmpdir(), 'nebula-brewery-chrome-'));
    const graphics = gpu === 'software' ? ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
        : gpu ? ['--ignore-gpu-blocklist'] : ['--disable-gpu'];
    const flags = [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${profile}`,
        `--window-size=${width},${height}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--hide-scrollbars',
        '--mute-audio',
        '--disable-extensions',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
        '--autoplay-policy=no-user-gesture-required',
        ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
        ...graphics,
        ...args,
        'about:blank',
    ];
    const proc = spawn(exe, flags, { stdio: ['ignore', 'ignore', 'ignore'] });

    const portFile = join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 300 && !existsSync(portFile); i++) await sleep(50);
    if (!existsSync(portFile)) {
        proc.kill();
        throw new Error('Chrome did not open a debugging port.');
    }
    let port, path;
    for (let i = 0; i < 40; i++) {
        try { [port, path] = readFileSync(portFile, 'utf8').trim().split('\n'); } catch { /* Chrome is still writing it */ }
        if (port && path) break;
        await sleep(50);
    }

    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise((res, rej) => {
        ws.addEventListener('open', res, { once: true });
        ws.addEventListener('error', () => rej(new Error('Could not connect to Chrome.')), { once: true });
    });

    let nextId = 1;
    const pending = new Map();
    const listeners = new Set();
    ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data);
        if (msg.id && pending.has(msg.id)) {
            const { res, rej } = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) rej(new Error(`${msg.error.message}${msg.error.data ? ' — ' + msg.error.data : ''}`));
            else res(msg.result);
        } else if (msg.method) {
            for (const fn of listeners) fn(msg);
        }
    });

    const send = (method, params = {}, sessionId) =>
        new Promise((res, rej) => {
            const id = nextId++;
            pending.set(id, { res, rej });
            ws.send(JSON.stringify({ id, method, params, sessionId }));
        });

    /** A new tab. All tabs share one profile, so they share localStorage, as a player's tabs do. */
    async function newPage({ w = width, h = height, scale = 1 } = {}) {
        const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
        const call = (method, params) => send(method, params, sessionId);
        const logs = [];
        const waiters = new Set();

        listeners.add((msg) => {
            if (msg.sessionId !== sessionId) return;
            if (msg.method === 'Runtime.consoleAPICalled') {
                const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
                logs.push({ type: msg.params.type, text });
            } else if (msg.method === 'Runtime.exceptionThrown') {
                const d = msg.params.exceptionDetails;
                logs.push({ type: 'exception', text: d.exception?.description || d.text });
            } else if (msg.method === 'Log.entryAdded') {
                const e = msg.params.entry;
                if (e.level === 'error' || e.level === 'warning') logs.push({ type: e.level, text: `${e.text} ${e.url || ''}` });
            }
            for (const w of waiters) if (w.method === msg.method) { waiters.delete(w); w.res(msg.params); }
        });

        const waitFor = (method, timeout = 30000) =>
            new Promise((res, rej) => {
                const w = { method, res };
                waiters.add(w);
                setTimeout(() => { if (waiters.delete(w)) rej(new Error(`Timed out waiting for ${method}`)); }, timeout);
            });

        await call('Page.enable');
        await call('Runtime.enable');
        await call('Log.enable');
        await call('Network.enable');
        await call('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false });

        return {
            logs,
            call,
            /** console errors, warnings and exceptions so far (not plain console.log) */
            problems: () => logs.filter((l) => l.type !== 'log' && l.type !== 'info' && l.type !== 'debug'),
            async goto(url) {
                const loaded = waitFor('Page.loadEventFired');
                await call('Page.navigate', { url });
                await loaded;
            },
            async eval(expression, { awaitPromise = true } = {}) {
                const r = await call('Runtime.evaluate', { expression, awaitPromise, returnByValue: true, userGesture: true });
                if (r.exceptionDetails) {
                    throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
                }
                return r.result.value;
            },
            /** wait until an expression is truthy in the page; resolves false if it never is */
            async until(expression, timeout = 15000) {
                for (const end = Date.now() + timeout; Date.now() < end; await sleep(80)) {
                    try { if (await this.eval(`!!(${expression})`)) return true; } catch { /* the page is between documents */ }
                }
                return false;
            },
            async screenshot({ format = 'jpeg', quality = 90 } = {}) {
                const params = { format, captureBeyondViewport: false };
                if (format !== 'png') params.quality = quality;
                const { data } = await call('Page.captureScreenshot', params);
                return Buffer.from(data, 'base64');
            },
            async mouse(type, x, y, { button = 'none', buttons = 0 } = {}) {
                await call('Input.dispatchMouseEvent', { type, x, y, button, buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
            },
            /** refuse to load URLs matching these patterns (for testing what happens when a file is missing) */
            async block(patterns) {
                await call('Network.setBlockedURLs', { urls: patterns });
            },
            async setSize(nw, nh, nscale = 1) {
                await call('Emulation.setDeviceMetricsOverride', { width: nw, height: nh, deviceScaleFactor: nscale, mobile: false });
            },
            async close() {
                await send('Target.closeTarget', { targetId }).catch(() => {});
            },
        };
    }

    async function close() {
        try { await send('Browser.close'); } catch { /* already gone */ }
        await sleep(300);
        try { proc.kill(); } catch { /* already gone */ }
        for (let i = 0; i < 10; i++) {
            try { rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(200); }
        }
    }

    return { newPage, close, send, exe };
}
