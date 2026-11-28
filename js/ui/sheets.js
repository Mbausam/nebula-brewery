/**
 * Nebula Brewery — sheets
 * The dialogs that slide over the room: the ledger (stats and achievements), settings,
 * the Big Bang, a patron talking, and the welcome back after time away.
 */

import { state } from '../state.js';
import * as E from '../engine.js';
import { formatNumber, formatRate, formatExact } from '../format.js';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { ZONES } from '../data/zones.js';
import { getPatron } from '../data/patrons.js';
import * as audio from '../audio.js';
import { exportSave, importSave, exportFile, importFile, wipeSave, saveGame, importProblem, listBackups, restoreBackup, backupNow } from '../save.js';
import { diagnostics } from '../diagnostics.js';
import { VERSION, ISSUES_URL } from '../version.js';
import { UI_ICONS } from './icons.js';

const BIG_BANG_FACTS = [
    'The Big Bang was not an explosion in space - it was an expansion of space itself. There was no center. Every point was the origin.',
    'In the first 3 minutes after the Big Bang, the universe formed all the hydrogen and helium that exists. Everything else was made later, inside stars.',
    'The cosmic microwave background radiation - the afterglow of the Big Bang - still fills the entire universe today.',
    "Before the Big Bang, there was no 'before.' Time itself began with the Big Bang.",
    'The observable universe contains approximately 2 trillion galaxies. Each was seeded by tiny quantum fluctuations in the first fraction of a second.',
];

/* what each kind of backup is, in the player's words */
const BACKUP_NAMES = {
    migration: 'Before the last update',
    bang: 'Before the last Big Bang',
    replaced: 'Before the last load, restore or fresh start',
    day: 'First visit that day',
};

function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
}
function clock(seconds) {
    const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60);
    return h > 0 ? `${h} h ${m} min` : `${m} min`;
}
function bonusText(b) {
    if (!b) return '';
    const pct = `+${Math.round(b.value * 100)}%`;
    return b.type === 'allProduction' ? `${pct} production` : b.type === 'clickValue' ? `${pct} per tap` : '';
}
const when = (ms) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export function createSheets({ app, renderer, home, toast, news, refresh, bigBang }) {
    let current = null;
    const waiting = [];             /* sheets that want to open once the one on screen is closed */

    function dismiss() {
        if (!current) return;
        const { veil, onClose } = current;
        current = null;
        veil.classList.remove('on');
        setTimeout(() => veil.remove(), 380);
        if (onClose) onClose();
    }
    function close() {
        dismiss();
        if (!current && waiting.length) waiting.shift()();
    }
    /** run fn now if no sheet is open, otherwise when the open one closes */
    function after(fn) {
        if (!current) fn();
        else waiting.push(fn);
    }
    function open({ caps, title, body, wide, cls, onClose, veilClass }) {
        dismiss();
        const veil = el('div', 'veil' + (veilClass ? ' ' + veilClass : ''));
        const sheet = el('div', 'sheet' + (wide ? ' wide' : '') + (cls ? ' ' + cls : ''),
            `<button type="button" class="x" aria-label="Close">${UI_ICONS.close}</button>
             <div class="sheet-head"><div class="caps">${caps}</div><h3>${title}</h3></div>
             <div class="sheet-body"></div>`);
        const bodyNode = sheet.querySelector('.sheet-body');
        if (typeof body === 'string') bodyNode.innerHTML = body;
        else if (body) bodyNode.appendChild(body);
        sheet.setAttribute('role', 'dialog');
        sheet.setAttribute('aria-label', title.replace(/<[^>]+>/g, ''));
        sheet.querySelector('.x').addEventListener('click', close);
        veil.addEventListener('pointerdown', (e) => { if (e.target === veil) close(); });
        veil.appendChild(sheet);
        app.appendChild(veil);
        requestAnimationFrame(() => requestAnimationFrame(() => veil.classList.add('on')));
        current = { veil, onClose };
        return { veil, sheet, body: bodyNode, foot() { const f = el('div', 'sheet-foot'); sheet.appendChild(f); return f; } };
    }
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && current) close(); });

    /* ── something the player should be told ──────────────── */
    function notice({ caps, title, body, button = 'Understood', action }) {
        const sheet = open({ caps, title, body });
        const foot = sheet.foot();
        if (action) {
            const no = el('button', 'btn', 'Not now');
            no.type = 'button';
            no.addEventListener('click', close);
            foot.appendChild(no);
        }
        const ok = el('button', 'btn go', button);
        ok.type = 'button';
        ok.addEventListener('click', () => { close(); if (action) action(); });
        foot.appendChild(ok);
    }

    /* ── the ledger ───────────────────────────────────────── */
    function ledger() {
        const s = state, visited = Object.values(s.zones).filter((z) => z.visited).length;
        const owned = Object.values(s.buildings).reduce((a, b) => a + b, 0);
        const rows = [
            ['Stardust in hand', formatNumber(s.stardust)],
            ['Brewed this universe', formatNumber(s.totalEarned)],
            ['Per second', formatRate(E.calculateProductionPerSecond())],
            ['Per tap', formatNumber(E.getClickValue())],
            ['Taps', formatExact(s.totalClicks)],
            ['Things built', formatExact(owned)],
            ['Places visited', `${visited} of ${ZONES.filter((z) => !z.secret || s.zones[z.id]?.unlocked).length}`],
            ['Cosmic Memory', `${s.cosmicMemory}  (×${E.getMemoryMultiplier().toFixed(1)})`],
            ['Big Bangs', String(s.prestigeCount)],
            ['Time behind the bar', clock(s.totalPlaytime)],
        ];
        /* kept for its own sake: the Cosmic Memory figure from before it was audited down to one per Big Bang */
        if (s.keepsakes?.memoryBeforeAudit) rows.splice(8, 0, ['Remembered before the audit', formatExact(s.keepsakes.memoryBeforeAudit)]);
        const got = new Set(s.achievements);
        const cards = ACHIEVEMENTS.map((a) => {
            const have = got.has(a.id), secret = a.hidden && !have;
            return `<div class="${have ? 'got' : ''}"><h5>${secret ? '???' : a.name}</h5><p>${secret ? 'Hidden. You will know it when it happens.' : a.flavorText}</p>${have && a.bonus ? `<small>${bonusText(a.bonus)}</small>` : ''}</div>`;
        }).join('');
        open({
            caps: `${s.achievements.length} of ${ACHIEVEMENTS.length} achievements`, title: 'The ledger', wide: true,
            body: `<div class="ledger"><div class="rows">${rows.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join('')}</div><div class="ach">${cards}</div></div>`,
        });
    }

    /* ── settings ─────────────────────────────────────────── */
    /** hand the player their save as a file; returns false if it could not be made */
    function downloadSave() {
        const text = exportFile();
        if (!text) return false;
        const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
        a.href = url;
        a.download = `nebula-brewery-save-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        return true;
    }
    function settings() {
        const s = state.settings;
        const backups = listBackups();
        const { body } = open({
            caps: 'House rules', title: 'Settings',
            body: `
              <label class="switch">Sound effects<input type="checkbox" data-k="sound" ${s.sound ? 'checked' : ''}><i></i></label>
              <label class="switch">Music<input type="checkbox" data-k="music" ${s.music ? 'checked' : ''}><i></i></label>
              <div class="caps part">Your save</div>
              <div class="stack">
                <button type="button" class="btn" data-a="file">Save to a file</button>
                <button type="button" class="btn" data-a="open">Load a file</button>
                <button type="button" class="btn" data-a="export">Copy as text</button>
                <button type="button" class="btn" data-a="import">Load from text</button>
              </div>
              <input type="file" accept=".json,.txt,application/json,text/plain" hidden>
              <textarea class="save" spellcheck="false" placeholder="A save appears here as text when you copy it, or paste one here to load it." aria-label="Save data"></textarea>
              <div class="caps part">Backups kept in this browser</div>
              <div class="backups">${backups.length ? backups.map((b) => `<div><span>${BACKUP_NAMES[b.kind] || b.kind}<small>${when(b.at)} · ${formatNumber(b.stardust)} stardust · ${b.bigBangs} Big Bang${b.bigBangs === 1 ? '' : 's'}</small></span><button type="button" class="btn" data-restore="${b.id}">Restore</button></div>`).join('') : '<p>None yet. One is made before every update and every Big Bang, and on the first visit of each day.</p>'}</div>
              <div class="stack"><button type="button" class="btn danger" data-a="wipe">Start over</button></div>
              <div class="note" role="status"></div>
              <div class="about">Nebula Brewery ${VERSION} · <button type="button" class="link" data-a="diag">Copy diagnostics</button> · <a href="${ISSUES_URL}" target="_blank" rel="noopener">Report a problem</a></div>`,
        });
        const note = body.querySelector('.note'), box = body.querySelector('textarea'), picker = body.querySelector('input[type="file"]');
        const say = (t) => { note.textContent = t; };
        const loaded = () => { say('Loaded. Reopening the bar…'); setTimeout(() => location.reload(), 600); };
        const refused = () => say(importProblem() === 'newer' ? 'That save comes from a newer version of Nebula Brewery. Reload the page to update, then load it again.' : 'That does not look like a Nebula Brewery save.');
        let armed = 0, armedFor = null;
        const twice = (key, button, warning) => {              /* things with no undo need asking twice */
            if (armedFor === key && Date.now() - armed < 5000) return true;
            armed = Date.now();
            armedFor = key;
            button.textContent = 'Really? Click again';
            say(warning);
            return false;
        };
        body.addEventListener('change', (e) => {
            if (e.target === picker) {
                const file = picker.files && picker.files[0];
                if (!file) return;
                file.text().then((text) => { if (importFile(text)) loaded(); else refused(); }, () => say('That file could not be read.'));
                return;
            }
            const k = e.target.dataset.k;
            if (!k) return;
            state.settings[k] = e.target.checked;
            if (k === 'sound') audio.setSoundEnabled(e.target.checked);
            else audio.setMusicEnabled(e.target.checked);
            saveGame();
        });
        body.addEventListener('click', (e) => {
            const restore = e.target.dataset.restore, a = e.target.dataset.a;
            if (restore) {
                if (!twice('restore:' + restore, e.target, 'This puts that backup in place of the game as it is now. The game as it is now becomes a backup itself.')) return;
                if (restoreBackup(restore)) { say('Restored. Reopening the bar…'); setTimeout(() => location.reload(), 600); }
                else say('That backup could not be restored.');
            } else if (a === 'file') {
                say(downloadSave() ? 'Saved to a file. It holds the whole game: keep it anywhere, load it on any device.' : 'Could not make a save file.');
            } else if (a === 'open') {
                picker.value = '';
                picker.click();
            } else if (a === 'export') {
                const data = exportSave();
                if (!data) { say('Could not make a save string.'); return; }
                box.value = data;
                box.select();
                const done = () => say('Save copied. Keep it somewhere safe.');
                if (navigator.clipboard) navigator.clipboard.writeText(data).then(done, () => say('Select the text above and copy it.'));
                else say('Select the text above and copy it.');
            } else if (a === 'import') {
                if (!box.value.trim()) { say('Paste a save string into the box first.'); box.focus(); return; }
                if (importSave(box.value)) loaded();
                else refused();
            } else if (a === 'wipe') {
                if (!twice('wipe', e.target, 'This starts a new game, Cosmic Memory included. The game as it is now is kept as a backup.')) return;
                wipeSave();
                location.reload();
            } else if (a === 'diag') {
                const text = diagnostics({ renderer });
                box.value = text;
                const done = () => say('Copied. Paste it into a report: it describes this browser and the game, and nothing about you.');
                if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, () => { box.select(); say('Select the text above and copy it.'); });
                else { box.select(); say('Select the text above and copy it.'); }
            }
        });
    }

    /* ── the Big Bang ─────────────────────────────────────── */
    function prestige() {
        const progress = E.getPrestigeProgress();
        if (!E.canPrestige()) {
            open({
                caps: 'Not yet', title: 'The Big Bang',
                body: `<p>When this universe has given you everything it has, you can collapse it and begin again, carrying Cosmic Memory with you. Each one makes every future universe 10% more productive.</p>
                       <div class="rows"><div>Brewed this universe<b>${formatNumber(state.totalEarned)}</b></div><div>Needed<b>${formatNumber(E.getPrestigeThreshold())}</b></div><div>Progress<b>${Math.floor(progress * 100)}%</b></div></div>`,
            });
            return;
        }
        const reward = E.getPrestigeReward();
        const sheet = open({
            caps: 'There is no undo', title: 'Collapse this universe?',
            body: `<p class="quote">${BIG_BANG_FACTS[Math.floor(Math.random() * BIG_BANG_FACTS.length)]}</p>
                   <div class="rows">
                     <div>Brewed this universe<b>${formatExact(state.totalEarned)}</b></div>
                     <div class="good">Cosmic Memory gained<b>+${reward}</b></div>
                     <div class="good">Next universe runs at<b>×${E.getMemoryMultiplier(state.cosmicMemory + reward).toFixed(1)}</b></div>
                     <div class="bad">Buildings, upgrades, ships, places<b>gone</b></div>
                     <div class="good">Achievements, patrons' gifts<b>kept</b></div>
                   </div>`,
        });
        const foot = sheet.foot();
        const keep = el('button', 'btn', 'Keep brewing'), go = el('button', 'btn bangb', 'Initiate Big Bang');
        keep.type = go.type = 'button';
        foot.append(keep, go);
        keep.addEventListener('click', close);
        go.addEventListener('click', () => {
            close();
            audio.playPrestigeSound();
            backupNow('bang');                      /* the universe as it was, in case the collapse was a mistake */
            bigBang(() => {
                const result = E.performPrestige();
                saveGame();
                refresh();
                return result;
            });
        });
    }

    /* ── a patron ─────────────────────────────────────────── */
    let talking = false;
    function patron() {
        const active = state.activePatron;
        if (!active) return;
        const p = getPatron(active.id);
        if (!p) return;
        active.dialogueTriggered = true;
        let text = p.firstEncounter;
        if ((state.stats.patronVisits?.[active.id] || 0) > 1) {
            for (let i = p.dialogue.length - 1; i >= 0; i--) {
                try { if (p.dialogue[i].cond(state)) { text = p.dialogue[i].text; break; } } catch (e) { /* a condition may look at something not built yet */ }
            }
        }
        talking = true;
        open({
            caps: 'At the bar', title: p.name, cls: 'talk', veilClass: 'clear',
            body: `<p>${p.description}</p><p class="order"><span class="caps">Orders</span><span>${p.drink}</span></p><p class="quote">${text.replace(/\\?\n/g, '<br>')}</p>`,      /* the data breaks lines with a backslash and a newline */
            onClose: () => { talking = false; },
        });
    }

    /* ── back after a while ───────────────────────────────── */
    function offline(amount) {
        if (!(amount > 0)) return;
        const sheet = open({
            caps: 'While you were away', title: 'The taps kept running',
            body: `<p>Nobody was behind the bar, so everything ran at half speed. It still came to</p>
                   <div class="rows"><div class="good">Stardust brewed<b>+${formatNumber(amount)} ✦</b></div></div>`,
        });
        const ok = el('button', 'btn go', 'Back to work');
        ok.type = 'button';
        ok.addEventListener('click', close);
        sheet.foot().appendChild(ok);
    }

    return { open, close, after, notice, ledger, settings, downloadSave, prestige, patron, offline, busy: () => !!current, closePatron() { if (talking) close(); } };
}
