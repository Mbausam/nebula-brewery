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
import { exportSave, importSave, wipeSave, saveGame, importProblem } from '../save.js';
import { UI_ICONS } from './icons.js';

const BIG_BANG_FACTS = [
    'The Big Bang was not an explosion in space - it was an expansion of space itself. There was no center. Every point was the origin.',
    'In the first 3 minutes after the Big Bang, the universe formed all the hydrogen and helium that exists. Everything else was made later, inside stars.',
    'The cosmic microwave background radiation - the afterglow of the Big Bang - still fills the entire universe today.',
    "Before the Big Bang, there was no 'before.' Time itself began with the Big Bang.",
    'The observable universe contains approximately 2 trillion galaxies. Each was seeded by tiny quantum fluctuations in the first fraction of a second.',
];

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

export function createSheets({ app, renderer, home, toast, news, refresh, bigBang }) {
    let current = null;

    function close() {
        if (!current) return;
        const { veil, onClose } = current;
        current = null;
        veil.classList.remove('on');
        setTimeout(() => veil.remove(), 380);
        if (onClose) onClose();
    }
    function open({ caps, title, body, wide, cls, onClose, veilClass }) {
        close();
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
            ['Cosmic Memory', `${s.cosmicMemory}  (×${(1 + s.cosmicMemory * 0.1).toFixed(1)})`],
            ['Big Bangs', String(s.prestigeCount)],
            ['Time behind the bar', clock(s.totalPlaytime)],
        ];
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
    function settings() {
        const s = state.settings;
        const { body } = open({
            caps: 'House rules', title: 'Settings',
            body: `
              <label class="switch">Sound effects<input type="checkbox" data-k="sound" ${s.sound ? 'checked' : ''}><i></i></label>
              <label class="switch">Music<input type="checkbox" data-k="music" ${s.music ? 'checked' : ''}><i></i></label>
              <div class="stack">
                <button type="button" class="btn" data-a="export">Copy save</button>
                <button type="button" class="btn" data-a="import">Load a save</button>
                <button type="button" class="btn danger" data-a="wipe">Start over</button>
              </div>
              <textarea class="save" spellcheck="false" placeholder="A save string appears here when you copy, or paste one here to load it." aria-label="Save data"></textarea>
              <div class="note"></div>`,
        });
        const note = body.querySelector('.note'), box = body.querySelector('textarea');
        let armed = 0;
        body.addEventListener('change', (e) => {
            const k = e.target.dataset.k;
            if (!k) return;
            state.settings[k] = e.target.checked;
            if (k === 'sound') audio.setSoundEnabled(e.target.checked);
            else audio.setMusicEnabled(e.target.checked);
            saveGame();
        });
        body.addEventListener('click', (e) => {
            const a = e.target.dataset.a;
            if (a === 'export') {
                const data = exportSave();
                if (!data) { note.textContent = 'Could not make a save string.'; return; }
                box.value = data;
                box.select();
                const done = () => { note.textContent = 'Save copied. Keep it somewhere safe.'; };
                if (navigator.clipboard) navigator.clipboard.writeText(data).then(done, () => { note.textContent = 'Select the text above and copy it.'; });
                else note.textContent = 'Select the text above and copy it.';
            } else if (a === 'import') {
                if (!box.value.trim()) { note.textContent = 'Paste a save string into the box first.'; box.focus(); return; }
                if (importSave(box.value)) { note.textContent = 'Loaded. Reopening the bar…'; setTimeout(() => location.reload(), 600); }
                else note.textContent = importProblem() === 'newer' ? 'That save comes from a newer version of Nebula Brewery. Reload the page to update, then load it again.' : 'That does not look like a Nebula Brewery save.';
            } else if (a === 'wipe') {
                if (Date.now() - armed < 5000) { wipeSave(); location.reload(); return; }
                armed = Date.now();
                e.target.textContent = 'Really? Click again';
                note.textContent = 'This erases everything, Cosmic Memory included. There is no undo.';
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
                     <div class="good">Next universe runs at<b>×${(1 + (state.cosmicMemory + reward) * 0.1).toFixed(1)}</b></div>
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

    return { open, close, ledger, settings, prestige, patron, offline, busy: () => !!current, closePatron() { if (talking) close(); } };
}
