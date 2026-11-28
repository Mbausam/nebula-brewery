/**
 * Nebula Brewery — the news ticker
 * Runs along the front edge of the bar. Headlines are fed one at a time from a shuffled pool;
 * anything the game wants said right now (a milestone, a zone dispatch) jumps the queue and
 * shows up within a headline or two instead of waiting for the whole reel to come round.
 */

import { GENERAL_NEWS, PATRON_NEWS, PRESTIGE_NEWS } from '../data/news.js';
import { state } from '../state.js';

const SPEED = 44;      /* pixels per second: a comfortable reading pace */

export function createTicker() {
    const node = document.createElement('div');
    node.className = 'ticker';
    const run = document.createElement('div');
    run.className = 'ticker-run';
    node.appendChild(run);

    let pool = [], at = 0, urgent = [], offset = 0, total = 0, width = 0;

    function shuffle() {
        pool = [...GENERAL_NEWS, ...PATRON_NEWS, ...(state.prestigeCount > 0 ? PRESTIGE_NEWS : [])].map((h) => h.text);
        for (let i = pool.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [pool[i], pool[j]] = [pool[j], pool[i]];
        }
        at = 0;
    }
    function append() {
        const text = urgent.length ? urgent.shift() : pool[at++ % pool.length];
        const span = document.createElement('span');
        span.textContent = text + '   ';
        const sep = document.createElement('i');
        sep.textContent = '✦';
        span.appendChild(sep);
        run.appendChild(span);
        span.w = span.offsetWidth;
        total += span.w;
    }
    shuffle();

    return {
        node,
        push(headline) { if (headline) urgent.push(headline); },
        reshuffle: shuffle,
        resize() { width = node.clientWidth; },
        update(dt) {
            if (!width) width = node.clientWidth;
            if (!width) return;                              /* hidden on small screens */
            offset += SPEED * dt;
            let first = run.firstChild;
            while (first && offset >= first.w) {
                offset -= first.w;
                total -= first.w;
                first.remove();
                first = run.firstChild;
            }
            let guard = 0;
            while (total - offset < width + 600 && guard++ < 12) append();
            run.style.transform = `translate3d(${-offset.toFixed(1)}px,0,0)`;
        },
    };
}
