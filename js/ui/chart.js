/**
 * Nebula Brewery — the star chart, and arriving somewhere
 *
 * The chart is a ruler: every place sits at its real distance, on a logarithmic scale that
 * runs from low Earth orbit to the edge of the observable universe (21 powers of ten).
 * Going somewhere swaps the view out of the window for that place, drawn live, while the
 * author's words arrive the way a discovery should: one line at a time.
 *
 * The first time you reach a place, a postcard of it is kept. Unvisited places stay blank.
 */

import { state } from '../state.js';
import * as E from '../engine.js';
import { formatNumber } from '../format.js';
import { getZone, getZonesSorted } from '../data/zones.js';
import { SPACECRAFT } from '../data/spacecraft.js';
import { ZONE_DISPATCHES } from '../data/news.js';
import { describe } from '../effects.js';
import { PLACES, decades, RULER } from '../scenes/places.js';
import * as audio from '../audio.js';
import { UI_ICONS } from './icons.js';

const PX_PER_DECADE = 176, LEFT = 150, RIGHT = 260;
const CARDS_KEY = 'nebula-brewery-postcards';

function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    return e;
}

/* where a zone sits on the ruler. The seven TRAPPIST worlds share one true distance, so they are
   strung out after their star (that stretch of the ruler is not to scale, and says so). */
function rulerPos(zone) {
    const m = /^trappist1([b-h])$/.exec(zone.id);
    if (m) return decades('trappist1') + 0.3 * (m[1].charCodeAt(0) - 96);
    return decades(zone.id);
}

/* what is still needed before you can go */
function requirement(zone) {
    if (/^trappist1[b-h]$/.test(zone.id)) return 'Needs the Multi-Planet Network (an upgrade that appears after TRAPPIST-1).';
    const craft = SPACECRAFT.find((c) => c.zones.includes(zone.id));
    if (!craft) return 'Nobody knows how to get here.';
    if (!state.spacecraft.includes(craft.id)) return `Out of range. The ${craft.name} can make it.`;
    const before = craft.zones[craft.zones.indexOf(zone.id) - 1], prev = before && getZone(before);
    if (prev && !state.zones[prev.id]?.visited) return `Go to ${prev.name} first.`;
    return 'Keep brewing. The route opens when the operation is big enough to supply it.';
}

/** What an ingredient does, in words written from what the engine applies. The Void keeps its own. */
const says = (ingredient, known) => (known && ingredient.revealed) || describe('ingredient', ingredient) || ingredient.description;

export function createChart({ app, renderer, home, places, sheets, toast, news, layout }) {
    let open = false, selected = null, away = null, cards = {};
    try { cards = JSON.parse(localStorage.getItem(CARDS_KEY) || '{}'); } catch (e) { cards = {}; }

    const zones = getZonesSorted().filter((z) => PLACES[z.id]);
    const shown = () => zones.filter((z) => !z.secret || state.zones[z.id]?.unlocked);     /* Zone ∞ is not on the chart until it is */
    const lo = Math.min(...zones.map(rulerPos)) - 0.4, hi = Math.max(...zones.map(rulerPos));
    const xOf = (dec) => LEFT + (dec - lo) * PX_PER_DECADE;
    const width = xOf(hi) + RIGHT;

    /* ── the chart ────────────────────────────────────────── */
    const root = el('div', 'chart', `
      <header class="chart-head">
        <div><div class="caps">Every place at its real distance · each step right is ten times further</div><h2>Star chart</h2></div>
        <button type="button" class="x" aria-label="Close the star chart">${UI_ICONS.close}</button>
      </header>
      <div class="chart-scroll"><div class="chart-track" style="width:${Math.round(width)}px"></div></div>
      <footer class="chart-card"></footer>`);
    root.hidden = true;
    const scroll = root.querySelector('.chart-scroll'), track = root.querySelector('.chart-track'), card = root.querySelector('.chart-card');
    root.querySelector('.x').addEventListener('click', () => api.close());

    /* the ruler */
    track.appendChild(el('div', 'ruler'));
    const reach = el('div', 'reach');
    track.appendChild(reach);
    for (const [dec, label] of RULER) {
        if (dec < lo || dec > hi + 0.5) continue;
        const t = el('div', 'tick', `<i></i><span>${label}</span>`);
        t.style.left = xOf(dec) + 'px';
        track.appendChild(t);
    }
    const here = el('div', 'here', `<i></i><span>The bar</span>`);
    here.style.left = LEFT - 90 + 'px';
    track.appendChild(here);
    const gap = el('div', 'tick loose', `<span>one system · not to scale</span>`);
    gap.style.left = xOf(decades('trappist1') + 1.2) + 'px';
    track.appendChild(gap);

    /* the stations, staggered into lanes so neighbours never collide */
    const lanes = [-1, 1, -2, 2], lastX = { '-1': -1e9, 1: -1e9, '-2': -1e9, 2: -1e9 }, nodes = {};
    zones.forEach((z, i) => {
        const x = xOf(rulerPos(z));
        const lane = lanes.find((l) => x - lastX[l] > 128) || lanes[i % 2];
        lastX[lane] = x;
        const b = el('button', 'stop', `<i class="stem"></i><span class="disc"></span><span class="stop-name">${z.name.replace(/\s*\(.*\)/, '')}</span><span class="stop-far"></span>`);
        b.type = 'button';
        b.style.left = x + 'px';
        b.dataset.lane = lane;
        b.addEventListener('click', () => select(z.id));
        track.appendChild(b);
        nodes[z.id] = b;
    });

    /* drag to pan, wheel to pan */
    let drag = null;
    scroll.addEventListener('pointerdown', (e) => { if (!e.target.closest('.stop')) drag = { x: e.clientX, left: scroll.scrollLeft }; });
    window.addEventListener('pointermove', (e) => { if (drag) scroll.scrollLeft = drag.left - (e.clientX - drag.x); });
    window.addEventListener('pointerup', () => { drag = null; });
    scroll.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { scroll.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });

    const statusOf = (id) => (!state.zones[id]?.unlocked ? 'locked' : state.zones[id].visited ? 'visited' : 'ready');

    function refresh() {
        let furthest = lo;
        for (const z of zones) {
            const b = nodes[z.id], st = statusOf(z.id);
            b.hidden = !!z.secret && st === 'locked';
            b.className = 'stop ' + st + (selected === z.id ? ' on' : '');
            const disc = b.querySelector('.disc');
            if (st === 'visited' && cards[z.id]) { disc.style.backgroundImage = `url(${cards[z.id]})`; disc.innerHTML = ''; }
            else { disc.style.backgroundImage = ''; disc.innerHTML = st === 'locked' ? UI_ICONS.lock : st === 'ready' ? '<b>new</b>' : ''; }
            b.querySelector('.stop-far').textContent = st === 'locked' ? '' : PLACES[z.id].far;
            if (st !== 'locked') furthest = Math.max(furthest, rulerPos(z));
        }
        reach.style.width = Math.max(0, xOf(furthest) - (LEFT - 90)) + 'px';
        reach.style.left = LEFT - 90 + 'px';
        if (open) showCard();
    }

    function showCard() {
        const z = selected && getZone(selected);
        if (!z) {
            const visited = zones.filter((q) => statusOf(q.id) === 'visited').length, ready = zones.filter((q) => statusOf(q.id) === 'ready').length;
            card.innerHTML = `<div class="card-text"><div class="caps">${visited} of ${shown().length} places visited</div>
              <p>${ready ? `<b>${ready}</b> ${ready > 1 ? 'places are' : 'place is'} within reach and waiting.` : 'Nothing new in range. Ships go further; so does a bigger brewery.'} Drag the chart, or pick a place.</p></div>`;
            return;
        }
        const st = statusOf(z.id), p = PLACES[z.id];
        const head = `<div class="caps">${p.far}${p.light ? ' · ' + p.light : ''}</div><h3>${z.name}</h3>`;
        if (st === 'locked') card.innerHTML = `<div class="card-text">${head}<p>${requirement(z)}</p></div>`;
        else if (st === 'ready') card.innerHTML = `<div class="card-text">${head}<p>Nobody from the brewery has been here yet. Whatever is there, you get to bring some of it home.</p></div><button type="button" class="btn go" data-go>Set a course</button>`;
        else card.innerHTML = `<div class="card-text">${head}<p>${z.discoveryText}</p><p class="won"><b>${z.ingredient.name}</b> · ${says(z.ingredient, true)}</p></div><button type="button" class="btn" data-go>Go back there</button>`;
        const go = card.querySelector('[data-go]');
        if (go) go.addEventListener('click', () => travel(z.id));
    }

    function select(id) {
        selected = id;
        refresh();
        const b = nodes[id];
        if (b) scroll.scrollTo({ left: b.offsetLeft - scroll.clientWidth / 2, behavior: 'smooth' });
    }

    /* ── being somewhere ──────────────────────────────────── */
    const arrival = el('div', 'arrival', `
      <button type="button" class="btn back">${UI_ICONS.back}<span>Back to the bar</span></button>
      <div class="arrival-tally mono"></div>
      <div class="arrival-text">
        <div class="caps arrival-far"></div>
        <h2></h2>
        <p class="arrival-story"></p>
        <div class="arrival-facts"></div>
        <div class="arrival-won"></div>
      </div>`);
    arrival.hidden = true;
    const A = {
        far: arrival.querySelector('.arrival-far'), name: arrival.querySelector('h2'), story: arrival.querySelector('.arrival-story'),
        facts: arrival.querySelector('.arrival-facts'), won: arrival.querySelector('.arrival-won'), tally: arrival.querySelector('.arrival-tally'),
    };
    arrival.querySelector('.back').addEventListener('click', () => comeHome());
    let typing = null;

    /* The Void Essence (design document, 9.4) changes no number. Instead the stars come back, the
       interface gets out of the way for thirty seconds, and one line is said. */
    const VOID_LINE = 'You found it. The thing between things. The space between spaces. It was always here. You just needed to look.';
    const whisper = el('p', 'whisper');
    arrival.appendChild(whisper);
    let essence = null, essenceWait = -1, dawn = -1, awayFirst = false;
    function startEssence() {
        const scene = away && places.get(away);
        if (!scene || !scene.reveal) return;
        essence = { t: 0, shown: 0 };
        scene.reveal(20);
        arrival.classList.add('still');
        whisper.textContent = '';
    }
    function endEssence() {
        if (!essence) return;
        essence = null;
        arrival.classList.remove('still');
        arrival.classList.add('woke');
        whisper.classList.remove('on');
        const z = away && getZone(away);
        if (z && z.ingredient.revealed) A.won.lastElementChild.textContent = z.ingredient.revealed;
    }

    function reveal(zone, first) {
        const p = PLACES[zone.id];
        A.far.textContent = `${p.far}${p.light ? ' · ' + p.light : ''}`;
        A.name.textContent = zone.name;
        A.facts.innerHTML = zone.realFacts.map((f, i) => `<div class="fact"><span class="caps">True · ${i + 1} of ${zone.realFacts.length}</span><p>${f.text}</p></div>`).join('');
        A.won.innerHTML = `<span class="caps">${first ? 'Brought home' : 'On the shelf'}</span><b>${zone.ingredient.name}</b><span>${says(zone.ingredient, !first)}</span>`;
        const facts = [...A.facts.children];
        if (!first) {
            A.story.textContent = zone.discoveryText;
            facts.forEach((f) => f.classList.add('in'));
            A.won.classList.add('in');
            typing = null;
            return;
        }
        /* the story types itself out; then the facts arrive one by one; a click hurries things along */
        A.story.textContent = '';
        A.won.classList.remove('in');
        typing = { text: zone.discoveryText, at: 0, clock: -1.1, facts, next: 0, wait: 0.9 };
    }
    arrival.addEventListener('click', (e) => {
        if (!typing || e.target.closest('.back')) return;
        if (typing.at < typing.text.length) typing.at = typing.text.length;
        else typing.wait = 0;
    });

    let snapClock = -1;
    function travel(id) {
        const zone = getZone(id);
        if (!zone || statusOf(id) === 'locked') return;
        const first = E.visitZone(id);
        if (first) {
            audio.playZoneDiscoverySound();
            if (ZONE_DISPATCHES[id]) news(ZONE_DISPATCHES[id]);
        }
        api.close(true);
        away = id;
        awayFirst = !!first;
        essenceWait = -1;
        dawn = !first && zone.secret ? 7 : -1;           /* on later visits the stars come back by themselves, if you wait */
        arrival.classList.remove('still', 'woke');
        app.classList.add('away');
        renderer.go(places.get(id), () => {
            renderer.setStage({});
            arrival.hidden = false;
            reveal(zone, first);
            requestAnimationFrame(() => arrival.classList.add('on'));
            snapClock = cards[id] ? -1 : 1.6;            /* keep a postcard of the first look */
        });
    }
    function comeHome() {
        if (!away) return;
        endEssence();
        arrival.classList.remove('on');
        const was = away, wasFirst = awayFirst;
        away = null;
        typing = null;
        essenceWait = dawn = -1;
        renderer.go(home, () => {
            arrival.hidden = true;
            app.classList.remove('away');
            layout();
            refresh();
            const z = getZone(was);
            if (z) toast('Back at the bar', z.ingredient.name, says(z.ingredient, true));
            if (z && z.secret && wasFirst) news(VOID_LINE);
        });
    }

    /* a small picture of the view, kept for the chart */
    function snapshot(id) {
        try {
            const c = document.createElement('canvas');
            c.width = 160;
            c.height = 160;
            const g = c.getContext('2d'), src = renderer.gfx.canvas, side = Math.min(src.width, src.height);
            g.drawImage(src, (src.width - side) * 0.62, (src.height - side) / 2, side, side, 0, 0, 160, 160);
            cards[id] = c.toDataURL('image/jpeg', 0.72);
            localStorage.setItem(CARDS_KEY, JSON.stringify(cards));
        } catch (e) { /* a full or blocked localStorage only costs us the picture */ }
    }

    window.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        if (essence) endEssence();
        else if (away && !sheets.busy()) comeHome();
        else if (open) api.close();
    });

    app.append(root, arrival);

    const api = {
        isOpen: () => open || !!away,
        open() {
            if (open || away) return;
            open = true;
            root.hidden = false;
            app.classList.add('charting');
            const next = zones.find((z) => statusOf(z.id) === 'ready');
            selected = next ? next.id : null;
            refresh();
            requestAnimationFrame(() => {
                root.classList.add('on');
                const focus = nodes[selected || (zones.filter((z) => statusOf(z.id) === 'visited').pop() || zones[0]).id];
                scroll.scrollLeft = focus.offsetLeft - scroll.clientWidth / 2;
            });
        },
        close(fast) {
            if (!open) return;
            open = false;
            root.classList.remove('on');
            app.classList.remove('charting');
            setTimeout(() => { if (!open) root.hidden = true; }, fast ? 0 : 420);
        },
        refresh,
        travel,
        /** called by the interface after it has drawn a frame */
        update(dt) {
            if (!away) return;
            A.tally.textContent = `${formatNumber(state.stardust)} ✦`;
            if (dawn > 0 && (dawn -= dt) <= 0) { const sc = places.get(away); if (sc.reveal) sc.reveal(26); }
            if (essenceWait > 0 && (essenceWait -= dt) <= 0) startEssence();
            if (essence) {
                const e = essence;
                e.t += dt;
                const n = Math.floor(Math.max(0, Math.min(VOID_LINE.length, (e.t - 8) * 11)));
                if (n !== e.shown) { e.shown = n; whisper.textContent = VOID_LINE.slice(0, n); }
                whisper.classList.toggle('on', e.t > 7 && e.t < 26.5);
                if (e.t >= 30) endEssence();
            }
            if (!typing) return;
            const t = typing;
            t.clock += dt;
            if (t.at < t.text.length) {
                if (t.clock > 0) { t.at = Math.min(t.text.length, t.at + Math.max(1, Math.round(dt * 46))); A.story.textContent = t.text.slice(0, t.at); }
            } else {
                if (A.story.textContent.length !== t.text.length) A.story.textContent = t.text;
                if ((t.wait -= dt) <= 0) {
                    const box = A.story.parentNode;
                    if (t.next < t.facts.length) { t.facts[t.next++].classList.add('in'); t.wait = 1.5; }
                    else { A.won.classList.add('in'); typing = null; if (awayFirst && getZone(away)?.secret) essenceWait = 3.2; }
                    box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
                }
            }
        },
        /** called right after the canvas has been drawn, while its pixels can still be read */
        afterFrame(dt) {
            if (away && snapClock > 0 && (snapClock -= dt) <= 0 && renderer.scene === places.get(away)) snapshot(away);
        },
    };
    refresh();
    return api;
}
