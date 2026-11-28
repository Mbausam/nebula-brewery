/**
 * Nebula Brewery — the interface
 * Builds the room you stand in (sign, tally, menu, bar) on top of the canvas, and keeps it in
 * step with the game. Nothing here decides anything: every number comes from engine.js.
 *
 * DOM is created once and then patched: each row remembers what it last showed, so a frame
 * where nothing changed touches nothing.
 */

import { state } from '../state.js';
import * as E from '../engine.js';
import { formatNumber, formatRate } from '../format.js';
import { BUILDINGS, BUILDING_ORDER, getBuilding, getBuildingFlavorText } from '../data/buildings.js';
import { BUILDING_UPGRADES, SPACE_TECH_UPGRADES, CLICK_UPGRADES, getAllUpgrades } from '../data/upgrades.js';
import { SPACECRAFT } from '../data/spacecraft.js';
import { ZONES } from '../data/zones.js';
import * as audio from '../audio.js';
import { BUILDING_ICONS, UPGRADE_ICONS, UI_ICONS } from './icons.js';
import { createTicker } from './ticker.js';
import { createBar } from './bar.js';
import { createSheets } from './sheets.js';
import { createChart } from './chart.js';

export function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
}
/** set text only when it changed */
function put(node, text) {
    if (node.__t !== text) { node.__t = text; node.textContent = text; }
}
function flag(node, cls, on) {
    const key = '__c_' + cls;
    if (node[key] !== on) { node[key] = on; node.classList.toggle(cls, on); }
}

export function createUI({ renderer, home, places }) {
    const app = document.getElementById('app');
    const canvas = document.getElementById('space');
    if (!state.secretFlags) state.secretFlags = {};          /* saves from before there were secrets */
    const mobile = () => window.innerWidth <= 900;

    /* ── sign, tally, dock ────────────────────────────────── */
    const sign = el('div', 'sign', `
      <div class="sign-a">Ne<span class="flick">b</span>ula</div>
      <div class="sign-b">Brewery</div>
      <div class="sign-c">Open since the Big Bang</div>`);
    const tally = el('div', 'tally', `
      <div class="tally-n">0</div>
      <div class="tally-l">stardust</div>
      <div class="tally-r">+0 per second</div>
      <div class="tally-c"></div>`);
    const tallyN = tally.querySelector('.tally-n'), tallyR = tally.querySelector('.tally-r'), tallyC = tally.querySelector('.tally-c');

    const dock = el('div', 'dock');
    const dockBtn = (key, icon, label) => {
        const b = el('button', 'dock-' + key, `${icon}<span class="tip">${label}</span>`);
        b.type = 'button';
        b.setAttribute('aria-label', label);
        dock.appendChild(b);
        return b;
    };
    const btnChart = dockBtn('chart', UI_ICONS.chart, 'Star chart');
    const btnLedger = dockBtn('ledger', UI_ICONS.ledger, 'Ledger');
    const btnSettings = dockBtn('settings', UI_ICONS.settings, 'Settings');
    const btnBang = dockBtn('bang', UI_ICONS.bang, 'Big Bang');
    btnBang.hidden = true;
    const chartDot = el('i', 'dot');

    /* ── the menu ─────────────────────────────────────────── */
    const menu = el('aside', 'menu', `
      <div class="menu-head">
        <div class="menu-title"><h2>The menu</h2><span class="caps">what will it be</span></div>
        <div class="tabs" role="tablist">
          <button type="button" class="on" data-tab="brew" role="tab">Brewery</button>
          <button type="button" data-tab="up" role="tab">Upgrades<b class="badge" hidden></b></button>
          <button type="button" data-tab="fleet" role="tab">Fleet</button>
        </div>
      </div>
      <div class="qty"><span class="caps">Buy</span>
        <button type="button" class="on" data-q="1">×1</button><button type="button" data-q="10">×10</button><button type="button" data-q="100">×100</button><button type="button" data-q="-1">Max</button>
      </div>
      <div class="list" data-list="brew"></div>
      <div class="list" data-list="up" hidden></div>
      <div class="list" data-list="fleet" hidden></div>`);
    const lists = { brew: menu.querySelector('[data-list="brew"]'), up: menu.querySelector('[data-list="up"]'), fleet: menu.querySelector('[data-list="fleet"]') };
    const qtyBox = menu.querySelector('.qty'), upBadge = menu.querySelector('.badge');
    let tab = 'brew', qty = 1;

    menu.querySelector('.tabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-tab]');
        if (!b) return;
        tab = b.dataset.tab;
        menu.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
        for (const k in lists) lists[k].hidden = k !== tab;
        qtyBox.style.display = tab === 'brew' ? '' : 'none';
        shopClock = 0;
    });
    qtyBox.addEventListener('click', (e) => {
        const b = e.target.closest('[data-q]');
        if (!b) return;
        qty = +b.dataset.q;
        qtyBox.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('on', x === b));
        shopClock = 0;
    });

    const toasts = el('div', 'toasts');
    app.append(sign, tally, dock, toasts, menu);

    const ticker = createTicker();
    const bar = createBar({ ticker, onPatron: () => sheets.patron() });
    app.append(bar.node);

    /* the Big Bang: the room goes dark, the scene plays the collapse, the game resets in the white */
    function bigBang(perform) {
        if (renderer.scene !== home || home.busy) return;
        app.classList.add('banging');
        const note = el('div', 'rebirth', '');
        app.appendChild(note);
        home.bigBang({
            onPeak() {
                const result = perform();
                ticker.reshuffle();
                home.setWorld({ buildings: state.buildings, clickTier: 0, spacecraft: 0, pps: 0, prestige: state.prestigeCount, bang: 0 });
                shopClock = 0;
                if (result) note.innerHTML = `<div class="caps">Universe ${result.prestigeCount + 1}</div><h2>Cosmic Memory ${result.cosmicMemory}</h2><p>Everything is gone. You remember more than you should.</p>`;
                setTimeout(() => note.classList.add('on'), 500);
                setTimeout(() => note.classList.remove('on'), 2500);
            },
            onDone() {
                app.classList.remove('banging');
                note.remove();
                layout();
            },
        });
    }
    const sheets = createSheets({ app, renderer, home, toast, news: (h) => ticker.push(h), bigBang, refresh: () => { shopClock = 0; chart.refresh(); } });
    const chart = createChart({ app, renderer, home, places, sheets, toast, news: (h) => ticker.push(h), layout: () => layout() });
    btnChart.addEventListener('click', () => chart.open());
    btnLedger.addEventListener('click', () => sheets.ledger());
    btnSettings.addEventListener('click', () => sheets.settings());
    btnBang.addEventListener('click', () => sheets.prestige());

    /* ── rows ─────────────────────────────────────────────── */
    const itemHTML = (icon) => `
      <span class="item-ico">${icon}</span>
      <span class="item-name"></span>
      <span class="item-own"></span>
      <span class="item-sub"><span class="item-cost"></span><span class="item-rate"></span></span>
      <span class="item-more"></span>
      <span class="item-toggle" role="button" aria-label="Details">${UI_ICONS.down}</span>`;
    function makeRow(list, icon) {
        const row = el('button', 'item', itemHTML(icon));
        row.type = 'button';
        row.q = { name: row.querySelector('.item-name'), own: row.querySelector('.item-own'), cost: row.querySelector('.item-cost'), rate: row.querySelector('.item-rate'), more: row.querySelector('.item-more') };
        list.appendChild(row);
        return row;
    }
    function nope(row) {
        row.classList.remove('shake');
        void row.offsetWidth;
        row.classList.add('shake');
        audio.playCantAffordSound();
    }
    function cheer(row) {
        row.classList.remove('bought');
        void row.offsetWidth;
        row.classList.add('bought');
    }
    function setAfford(row, have, cost) {
        const v = cost > 0 ? Math.min(1, have / cost) : 1, s = (Math.round(v * 200) / 200).toString();
        if (row.__a !== s) { row.__a = s; row.style.setProperty('--afford', s); }
    }

    /* buildings */
    const brewRows = {};
    function brewRow(id) {
        if (brewRows[id]) return brewRows[id];
        const row = (brewRows[id] = makeRow(lists.brew, BUILDING_ICONS[id] || UI_ICONS.star));
        row.addEventListener('click', (e) => {
            if (e.target.closest('.item-toggle')) { row.classList.toggle('open'); shopClock = 0; return; }
            if (e.target.closest('[data-sell]')) { E.sellBuilding(id); shopClock = 0; return; }
            if (row.locked) return;
            const n = qty === -1 ? E.getMaxAffordable(id) : qty;
            if (n > 0 && E.canAffordBuilding(id, n) && E.purchaseBuilding(id, n)) {
                audio.playPurchaseSound();
                cheer(row);
                home.tap(0.35);
                shopClock = 0;
            } else nope(row);
        });
        return row;
    }
    function rates() {
        const out = {};
        let total = 0;
        for (const b of BUILDINGS) {
            let r = b.baseProduction * (state.buildings[b.id] || 0);
            for (const u of BUILDING_UPGRADES) if (u.buildingId === b.id && state.upgrades.includes(u.id)) r *= u.multiplier;
            for (const t of SPACE_TECH_UPGRADES) if (t.effect.type === 'buildingMultiplier' && t.effect.buildingId === b.id && state.upgrades.includes(t.id)) r *= t.effect.value;
            out[b.id] = r;
            total += r;
        }
        return { out, total };
    }
    function updateBrew(pps) {
        const { out, total } = rates(), open = E.getUnlockedBuildings(), live = new Set(open.map((x) => x.id));
        /* after a Big Bang the later rows go back to being unknown */
        for (const id in brewRows) { const gone = !live.has(id), row = brewRows[id]; if (row.__gone !== gone) { row.__gone = gone; row.hidden = gone; } }
        for (const { id, status } of open) {
            const row = brewRow(id), b = getBuilding(id), n = state.buildings[id] || 0, locked = status === 'silhouette';
            row.locked = locked;
            flag(row, 'locked', locked);
            if (row.__lock !== locked) {                     /* the next building stays a mystery until you can buy it */
                row.__lock = locked;
                row.querySelector('.item-ico').innerHTML = locked ? UI_ICONS.lock : BUILDING_ICONS[id] || UI_ICONS.star;
            }
            if (locked) {
                put(row.q.name, '???');
                put(row.q.own, '');
                put(row.q.cost, 'Buy the one above to see what comes next');
                put(row.q.rate, '');
                continue;
            }
            const want = qty === -1 ? Math.max(1, E.getMaxAffordable(id)) : qty;
            const cost = E.getBulkBuyCost(id, n, want), can = state.stardust >= cost;
            flag(row, 'can', can);
            flag(row, 'cant', !can);
            flag(row, 'has', n > 0);
            setAfford(row, state.stardust, cost);
            put(row.q.name, b.name);
            put(row.q.own, n ? String(n) : '');
            put(row.q.cost, `${want > 1 ? want + ' for ' : ''}${formatNumber(cost)} ✦`);
            const share = total > 0 ? out[id] / total : 0, each = n > 0 ? (pps * share) / n : b.baseProduction;
            put(row.q.rate, b.isAutoclicker ? `taps ${(n * 0.1).toFixed(1)}×/sec` : n > 0 ? `+${formatRate(each)}/sec each · ${Math.round(share * 100)}%` : `+${formatRate(b.baseProduction)}/sec`);
            if (row.classList.contains('open')) {
                const key = n + '|' + E.getSellPrice(id);
                if (row.__m !== key) {
                    row.__m = key;
                    row.q.more.innerHTML = `
                      <div class="item-desc">${b.description}</div>
                      ${n > 0 ? `<div class="item-flavor">${getBuildingFlavorText(id, n)}</div>
                      <div class="item-row"><span class="chip" data-sell role="button">Sell one · +${formatNumber(E.getSellPrice(id))} ✦</span></div>` : ''}`;
                }
            }
        }
    }

    /* upgrades */
    const upRows = {};
    function effectText(u) {
        if (u.clickValue) return `Each tap is worth ${formatNumber(u.clickValue)} ✦`;
        if (u.multiplier) return `${getBuilding(u.buildingId)?.name || 'Building'} output ×${u.multiplier}`;
        const e = u.effect || {};
        switch (e.type) {
            case 'allProduction': return `All production ×${e.value}`;
            case 'passiveProduction': return `All production +${Math.round((e.value - 1) * 100)}%`;
            case 'passiveClick': return 'Star cursors tap faster';
            case 'unlockTrappistPlanets': return 'Opens all seven TRAPPIST-1 planets';
            case 'revealUpgrade': return 'Reveals the final answer';
            case 'explorationSpeed': return `Exploration +${Math.round((e.value - 1) * 100)}%`;
            case 'spacecraftDiscount': return `Spacecraft cost −${Math.round((1 - e.value) * 100)}%`;
            case 'allZoneBonus': return `Everything you brought home from a zone ×${e.value}`;
            case 'buildingMultiplier': return `${getBuilding(e.buildingId)?.name || 'Building'} output ×${e.value}`;
            case 'unlockZones': return 'Opens the way further out';
            default: return '';
        }
    }
    const upIcon = (u) => (u.buildingId ? BUILDING_ICONS[u.buildingId] : u.clickValue ? UPGRADE_ICONS.click : u.id.startsWith('tech_') ? UPGRADE_ICONS.tech : UPGRADE_ICONS.global);
    const empty = el('div', 'empty', 'Nothing new on the shelf yet. Keep building.');
    function updateUp() {
        const discount = E.getUpgradeCostDiscount();
        const open = getAllUpgrades().filter((u) => E.isUpgradeUnlocked(u.id)).sort((a, b) => a.cost - b.cost);
        const seen = new Set();
        let affordable = 0;
        for (const u of open) {
            seen.add(u.id);
            let row = upRows[u.id];
            if (!row) {
                row = upRows[u.id] = makeRow(lists.up, upIcon(u));
                row.classList.add('open');
                row.querySelector('.item-toggle').remove();
                put(row.q.name, u.name);
                row.q.more.innerHTML = `<div class="item-desc">${u.flavorText}</div>`;
                row.addEventListener('click', () => {
                    if (E.canAffordUpgrade(u.id) && E.purchaseUpgrade(u.id)) {
                        if (getAllUpgrades().every((x) => state.upgrades.includes(x.id))) state.secretFlags.allUpgradesOneRun = true;    /* "Completionist" */
                        audio.playUpgradeSound();
                        home.tap(0.6);
                        shopClock = 0;
                        chart.refresh();
                    } else nope(row);
                });
            }
            const cost = Math.floor(u.cost * discount), can = state.stardust >= cost;
            if (can) affordable++;
            flag(row, 'can', can);
            flag(row, 'cant', !can);
            setAfford(row, state.stardust, cost);
            put(row.q.cost, `${formatNumber(cost)} ✦`);
            if (!row.__fx) { row.__fx = 1; row.q.rate.className = 'item-rate item-effect'; put(row.q.rate, effectText(u)); }
        }
        for (const id in upRows) if (!seen.has(id)) { upRows[id].remove(); delete upRows[id]; }
        if (open.length === 0) { if (!empty.parentNode) lists.up.appendChild(empty); } else if (empty.parentNode) empty.remove();
        /* keep the cheapest at the top without rebuilding anything */
        open.forEach((u, i) => { if (lists.up.children[i] !== upRows[u.id]) lists.up.insertBefore(upRows[u.id], lists.up.children[i] || null); });
        upBadge.hidden = affordable === 0;
        put(upBadge, String(affordable));
    }

    /* the fleet */
    const fleetRows = {};
    function updateFleet() {
        const discount = E.getSpacecraftCostDiscount();
        SPACECRAFT.forEach((c, i) => {
            let row = fleetRows[c.id];
            if (!row) {
                row = fleetRows[c.id] = makeRow(lists.fleet, UI_ICONS.ship);
                put(row.q.name, c.name);
                row.q.rate.className = 'item-rate item-effect';
                put(row.q.rate, c.range);
                row.q.more.innerHTML = `<div class="item-desc">${c.flavorText}</div><div class="item-meta">${c.specialAbility} · after ${c.realInspiration}</div>`;
                row.addEventListener('click', (e) => {
                    if (e.target.closest('.item-toggle')) { row.classList.toggle('open'); return; }
                    if (state.spacecraft.includes(c.id)) return;
                    if (E.canAffordSpacecraft(c.id) && E.purchaseSpacecraft(c.id)) {
                        audio.playUpgradeSound();
                        cheer(row);
                        home.tap(0.8);
                        shopClock = 0;
                        chart.refresh();
                        toast('New ship', c.name, `The star chart just got bigger: ${c.range}.`);
                    } else nope(row);
                });
            }
            const owned = state.spacecraft.includes(c.id), cost = Math.floor(c.cost * discount), can = !owned && state.stardust >= cost;
            flag(row, 'done', owned);
            flag(row, 'can', can);
            flag(row, 'cant', !owned && !can);
            setAfford(row, owned ? 0 : state.stardust, cost);
            put(row.q.cost, owned ? 'In service' : `${formatNumber(cost)} ✦`);
            put(row.q.own, owned ? '✓' : '');
            flag(row, 'has', owned);
        });
    }

    /* ── toasts ───────────────────────────────────────────── */
    function toast(kind, title, text) {
        const t = el('div', 'toast', `<div class="caps">${kind}</div><h4>${title}</h4><p>${text}</p>`);
        toasts.appendChild(t);
        const all = toasts.children;
        if (all.length > 3) all[0].remove();
        setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 420); }, 7000);
    }

    /* ── tapping the star ─────────────────────────────────── */
    let woke = false, lastTap = performance.now(), lastSound = 0, pops = 0;
    function clickTier() {
        for (let i = CLICK_UPGRADES.length - 1; i >= 0; i--) if (state.upgrades.includes(CLICK_UPGRADES[i].id)) return i + 1;
        return 0;
    }
    const recent = [];                                      /* when the last few taps happened */
    /* Zone ∞ (design document, 9.1). Reach the edge of the universe, carry five Cosmic Memories, leave the star
       alone for thirteen minutes and eight seconds (13.8 billion years), then tap it 42 times without a pause. */
    let ritual = 0;
    function door(now) {
        const quiet = (now - lastTap) / 1000;
        if (state.secretFlags.voidFound || !state.zones.universeEdge?.visited || state.cosmicMemory < 5) return;
        if (quiet >= 788 && quiet < 848) ritual = 1;        /* thirteen minutes and eight seconds of leaving it alone */
        else if (ritual > 0 && quiet < 0.7) ritual++;
        else ritual = 0;
        if (ritual >= 42) {
            ritual = 0;
            state.secretFlags.voidFound = true;                 /* found once, it stays found in every later universe */
            E.checkZoneDiscoveries();
            chart.refresh();
            toast('∞', 'Something opened', 'It was not on the chart a moment ago.');
        }
    }
    function tap(clientX, clientY) {
        if (!woke) { woke = true; audio.initAudio(); if (state.settings.music) audio.startAmbientMusic(); }
        const now = performance.now();
        if (now - lastTap < 33) return;                     /* thirty a second is plenty */
        door(now);
        lastTap = now;
        recent.push(now);
        while (now - recent[0] > 5000) recent.shift();
        if (recent.length > 100) state.secretFlags.rapidClicker = true;       /* "The Bot Question": over twenty a second for five seconds */
        const value = E.handleClick(), tier = clickTier();
        if (now - lastSound > 90) { lastSound = now; audio.playClickSound(tier); }
        const r = canvas.getBoundingClientRect();
        home.tap(1);
        home.spark((clientX - r.left) / r.width, 1 - (clientY - r.top) / r.height, Math.min(1, 0.25 + tier * 0.09));
        if (state.totalClicks % 1000 === 0) { home.jubilee(); home.spark((clientX - r.left) / r.width, 1 - (clientY - r.top) / r.height, 3); }
        if (pops < 14) {
            pops++;
            const p = el('div', 'pop', `+${formatNumber(value)}`);
            p.style.left = clientX + 'px';
            p.style.top = clientY - 14 + 'px';
            p.style.setProperty('--dx', Math.round((Math.random() - 0.5) * 70) + 'px');
            p.addEventListener('animationend', () => { p.remove(); pops--; });
            app.appendChild(p);
        }
    }
    const overStar = (e) => {
        if (renderer.scene !== home) return false;
        const r = canvas.getBoundingClientRect();
        return home.hitsStar((e.clientX - r.left) / r.width, 1 - (e.clientY - r.top) / r.height, renderer.view);
    };
    canvas.addEventListener('pointerdown', (e) => { if (overStar(e)) tap(e.clientX, e.clientY); });
    canvas.addEventListener('pointermove', (e) => canvas.classList.toggle('on-star', overStar(e)));
    window.addEventListener('keydown', (e) => {
        if (e.repeat || e.metaKey || e.ctrlKey || sheets.busy() || chart.isOpen()) return;
        if (e.code === 'Space' || e.code === 'Enter') {
            if (e.target && /BUTTON|INPUT|TEXTAREA/.test(e.target.tagName)) return;
            e.preventDefault();
            const r = canvas.getBoundingClientRect(), v = renderer.view;
            tap(r.left + home.star.u * r.width, r.top + (1 - home.star.v) * r.height);
        } else if (e.key === 'm' || e.key === 'M') chart.open();
    });

    /* ── layout ───────────────────────────────────────────── */
    function layout() {
        const w = window.innerWidth, h = window.innerHeight;
        const right = mobile() ? 0 : menu.offsetWidth, bottom = mobile() ? menu.offsetHeight : bar.height();
        renderer.setStage({ right, bottom, top: 0, left: 0 });
        tally.style.left = (w - right) / 2 + 'px';
        toasts.style.right = right + 18 + 'px';
        bar.layout(w - right);
    }
    window.addEventListener('resize', layout);
    layout();
    requestAnimationFrame(layout);

    /* ── the frame ────────────────────────────────────────── */
    let shopClock = 0, worldClock = 0, last = performance.now(), hadPatron = null;
    function update(s) {
        const now = performance.now(), dt = Math.min((now - last) / 1000, 0.1);
        last = now;
        const pps = E.calculateProductionPerSecond();

        put(tallyN, formatNumber(s.stardust));
        const progress = E.getPrestigeProgress();
        flag(tallyN, 'rich', progress >= 0.9);

        if ((shopClock -= dt) <= 0) {
            shopClock = 0.1;
            const cursors = s.buildings.starCursor || 0, click = E.getClickValue();
            put(tallyR, `+${formatRate(pps)} per second`);
            put(tallyC, `tap +${formatNumber(click)}${cursors ? ` · ${cursors} cursor${cursors > 1 ? 's' : ''} tapping` : ''}`);
            if (tab === 'brew') updateBrew(pps);
            else if (tab === 'up') updateUp();
            else updateFleet();
            if (tab !== 'up') {                                   /* the badge should stay honest on other tabs */
                const d = E.getUpgradeCostDiscount();
                let n = 0;
                for (const u of getAllUpgrades()) if (E.isUpgradeUnlocked(u.id) && s.stardust >= Math.floor(u.cost * d)) n++;
                upBadge.hidden = n === 0;
                put(upBadge, String(n));
            }
            /* the Big Bang button: there but dim at half way, pulsing at three quarters, glowing at nine tenths, alive when it is time */
            btnBang.hidden = progress < 0.5;
            flag(btnBang, 'warm', progress >= 0.75);
            flag(btnBang, 'hot', progress >= 0.9);
            flag(btnBang, 'ready', progress >= 1);
            /* somewhere new to go? */
            const waiting = ZONES.some((z) => s.zones[z.id]?.unlocked && !s.zones[z.id]?.visited);
            if (waiting && !chartDot.parentNode) btnChart.appendChild(chartDot);
            else if (!waiting && chartDot.parentNode) chartDot.remove();
        }

        if ((worldClock -= dt) <= 0) {
            worldClock = 0.25;
            home.setWorld({ buildings: s.buildings, clickTier: clickTier(), spacecraft: s.spacecraft.length, pps, prestige: s.prestigeCount, bang: progress });
        }

        if (now - lastTap > 8 * 3600e3) s.secretFlags.idleFor8Hours = true;      /* "Waiting on the Universe" */
        for (const a of E.popNewAchievements()) { toast('Achievement', a.name, a.flavorText); audio.playAchievementSound(); }
        for (const headline of E.popPendingNews()) ticker.push(headline);

        const patron = s.activePatron ? s.activePatron.id : null;
        if (patron !== hadPatron) { hadPatron = patron; bar.setPatron(patron); if (!patron) sheets.closePatron(); }
        if (patron) bar.setWaiting(!s.activePatron.dialogueTriggered);

        ticker.update(dt);
        chart.update(dt);
    }

    return { update, toast, layout, sheets, chart, news: (h) => ticker.push(h) };
}
