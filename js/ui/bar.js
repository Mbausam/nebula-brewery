/**
 * Nebula Brewery — the bar
 * You are standing inside, looking out. Between you and the window: the counter, the bottles,
 * the taps the stardust lands in, and whoever has come in for a drink, seen from behind.
 * All of it is silhouette, lit only along the edges that face the star.
 */

import { getPatron } from '../data/patrons.js';

const DARK = '#05060b', RIM = 'rgba(255,196,128,0.42)';
const shape = (d, extra = '') => `<path d="${d}" fill="${DARK}" stroke="${RIM}" stroke-width="1" stroke-linejoin="round" ${extra}/>`;

/* ── things that stand on a bar ────────────────────────────────────── */

const TOP = 40;                 /* the counter's top edge, measured down from the top of the bar's box */
function bottle(x, h, w) {
    const y = TOP;
    return shape(`M${x - w / 2},${y} V${y - h * 0.52} Q${x - w / 2},${y - h * 0.7} ${x - w * 0.17},${y - h * 0.76} V${y - h} H${x + w * 0.17} V${y - h * 0.76} Q${x + w / 2},${y - h * 0.7} ${x + w / 2},${y - h * 0.52} V${y} Z`);
}
function tumbler(x, h, w) {
    return shape(`M${x - w / 2},${TOP - h} L${x - w * 0.4},${TOP} H${x + w * 0.4} L${x + w / 2},${TOP - h} Z`);
}
function coupe(x, h, w) {
    const y = TOP;
    return shape(`M${x - w / 2},${y - h} Q${x},${y - h * 0.42} ${x + w / 2},${y - h} Z`) + shape(`M${x},${y - h * 0.68} V${y - 1} M${x - w * 0.3},${y} H${x + w * 0.3}`, 'fill="none"');
}
function taps(x) {
    const y = TOP;
    let s = shape(`M${x - 7},${y} V${y - 26} H${x + 7} V${y} Z`);
    s += shape(`M${x - 40},${y - 34} Q${x - 40},${y - 26} ${x - 32},${y - 26} H${x + 32} Q${x + 40},${y - 26} ${x + 40},${y - 34} Q${x + 40},${y - 38} ${x + 34},${y - 38} H${x - 34} Q${x - 40},${y - 38} ${x - 40},${y - 34} Z`);
    for (const dx of [-26, 0, 26]) {
        s += shape(`M${x + dx - 3.500},${y - 38} L${x + dx - 2.500},${y - 56} Q${x + dx},${y - 60} ${x + dx + 2.500},${y - 56} L${x + dx + 3.500},${y - 38} Z`);
        s += shape(`M${x + dx},${y - 26} V${y - 19}`, 'fill="none"');
    }
    return s;
}

function wood(width) {
    const W = Math.max(200, Math.round(width)), H = 112, c = W / 2;
    const rnd = (i) => { const v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); };
    let things = '';
    /* a loose group of glassware at each end; the middle is kept clear for the view */
    [[0.03, 0.2], [0.8, 0.97]].forEach(([a, b], side) => {
        let x = W * a + 26;
        for (let i = 0; x < W * b - 10; i++) {
            const r = rnd(i + side * 40), r2 = rnd(i * 3 + 7 + side * 11);
            if (r < 0.42) things += bottle(x, 30 + r2 * 22, 11 + r2 * 4);
            else if (r < 0.7) things += tumbler(x, 12 + r2 * 5, 13);
            else things += coupe(x, 18 + r2 * 6, 15);
            x += 19 + r2 * 22;
        }
    });
    things += taps(c);
    return `<svg class="wood" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <defs>
        <linearGradient id="nb-edge" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stop-color="rgba(255,176,90,0.12)"/><stop offset="0.5" stop-color="rgba(255,206,140,0.85)"/><stop offset="1" stop-color="rgba(255,176,90,0.12)"/>
        </linearGradient>
        <linearGradient id="nb-body" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="#150e09"/><stop offset="0.25" stop-color="#0c0806"/><stop offset="1" stop-color="#050403"/>
        </linearGradient>
        <radialGradient id="nb-sheen" cx="0.5" cy="0" r="0.5">
          <stop offset="0" stop-color="rgba(255,190,110,0.22)"/><stop offset="1" stop-color="rgba(255,190,110,0)"/>
        </radialGradient>
      </defs>
      ${things}
      <rect x="0" y="${TOP}" width="${W}" height="${H - TOP}" fill="url(#nb-body)"/>
      <rect x="0" y="${TOP}" width="${W}" height="16" fill="url(#nb-sheen)"/>
      <rect x="0" y="${TOP - 1}" width="${W}" height="1.500" fill="url(#nb-edge)"/>
      <rect x="14" y="${H - 46}" width="${W - 28}" height="34" rx="7" fill="rgba(0,0,0,0.5)" stroke="rgba(255,214,150,0.13)"/>
    </svg>`;
}

/* ── the regulars, from behind ─────────────────────────────────────── */

const STOOL = shape('M53,134 Q75,127 97,134 Q75,141 53,134 Z') + shape('M72,139 H78 V172 H72 Z') + shape('M60,158 H90', 'fill="none"');
const glow = (color, blur = 5) => `style="filter:drop-shadow(0 0 ${blur}px ${color})"`;

const FIGURES = {
    cartographer: () => shape('M46,134 Q40,86 60,64 H90 Q110,86 104,134 Z')
        + shape('M45,56 Q75,46 105,56 Q75,64 45,56 Z') + shape('M58,54 Q60,29 75,28 Q90,29 92,54 Z')
        + `<path d="M97,72 L117,36" stroke="#f1d9a0" stroke-width="6" stroke-linecap="round" ${glow('rgba(241,217,160,0.6)')}/><circle cx="117" cy="36" r="3.200" fill="#fff4d6"/>`,
    comet: () => `<path d="M74,104 C98,74 124,58 148,16" fill="none" stroke="url(#nb-tail)" stroke-width="20" stroke-linecap="round" opacity="0.75"/>
        <path d="M74,104 C92,72 110,46 126,8" fill="none" stroke="rgba(190,240,255,0.5)" stroke-width="2"/>`
        + shape('M54,112 Q52,92 68,88 Q86,84 92,100 Q98,118 82,126 Q62,132 54,112 Z')
        + `<circle cx="66" cy="100" r="2" fill="#dff6ff"/><circle cx="80" cy="112" r="1.400" fill="#dff6ff"/>`,
    darkMatter: () => `<path d="M52,134 Q48,92 62,74 Q75,60 88,74 Q102,92 98,134" fill="none" stroke="rgba(170,130,255,0.34)" stroke-width="1.200" stroke-dasharray="3 5"/>
        <circle cx="75" cy="56" r="13" fill="none" stroke="rgba(170,130,255,0.34)" stroke-width="1.200" stroke-dasharray="3 5"/>
        <g transform="rotate(-14 110 84)" ${glow('rgba(155,107,255,0.8)', 7)}><path d="M102,72 L104,94 H116 L118,72 Z" fill="rgba(155,107,255,0.14)" stroke="#c9b0ff" stroke-width="1.200"/><path d="M103,82 H117" stroke="#c9b0ff" stroke-width="1"/></g>`,
    margaret: () => shape('M48,134 Q46,92 60,72 Q75,63 90,72 Q104,92 102,134 Z') + shape('M62,50 A13,13 0 1 1 88,50 A13,13 0 1 1 62,50 Z') + shape('M69,35 A6,6 0 1 1 81,35 A6,6 0 1 1 69,35 Z')
        + shape('M60,50 H56 M90,50 H94', 'fill="none"')
        + `<g ${glow('rgba(255,236,200,0.5)', 4)}><path d="M108,80 H122 V96 H108 Z M122,84 Q129,84 129,89 Q129,94 122,93" fill="${DARK}" stroke="#ffe7c2" stroke-width="1.100"/><path d="M112,74 q3,-4 0,-8 q-3,-4 0,-8 M118,74 q3,-4 0,-8" fill="none" stroke="rgba(255,236,200,0.5)" stroke-width="1"/></g>`,
    roguePlanet: () => shape('M45,100 A30,30 0 1 1 105,100 A30,30 0 1 1 45,100 Z')
        + `<path d="M48,90 Q75,98 102,88 M46,104 Q75,114 104,102 M54,118 Q75,124 96,116" fill="none" stroke="rgba(255,196,128,0.16)" stroke-width="1"/>
        <path d="M50,84 A30,30 0 0 1 84,72" fill="none" stroke="rgba(255,214,160,0.75)" stroke-width="1.400"/>`,
    binaryStars: () => shape('M46,134 Q48,104 58,96 Q68,104 72,134 Z') + shape('M80,134 Q84,108 94,100 Q104,108 106,134 Z')
        + `<circle cx="58" cy="82" r="13" fill="#eaf4ff" ${glow('rgba(160,205,255,0.95)', 12)}/><circle cx="94" cy="88" r="11" fill="#ffe9bd" ${glow('rgba(255,200,110,0.95)', 12)}/>`,
    messenger: () => shape('M62,84 H88 L94,96 L88,112 H62 L56,96 Z') + shape('M44,66 Q75,48 106,66 Q75,82 44,66 Z') + shape('M75,56 V44', 'fill="none"')
        + shape('M57,92 L8,48 M93,100 L134,118 M128,112 l10,5 l-3,7 l-10,-5 Z', 'fill="none"')
        + `<circle cx="75" cy="97" r="7.500" fill="#f5c04a" ${glow('rgba(245,192,74,0.9)', 8)}/><circle cx="75" cy="97" r="2" fill="${DARK}"/>`,
    nova: () => `<g ${glow('rgba(255,110,170,0.75)', 9)}><path d="M50,134 Q44,70 75,46 Q106,70 100,134 Q92,124 86,134 Q78,124 70,134 Q62,124 50,134 Z" fill="rgba(255,120,170,0.12)" stroke="#ff9cc4" stroke-width="1.300"/></g>
        <circle cx="75" cy="82" r="46" fill="none" stroke="rgba(255,150,190,0.35)" stroke-width="1" stroke-dasharray="14 9"/>
        <circle cx="75" cy="82" r="60" fill="none" stroke="rgba(255,150,190,0.18)" stroke-width="1" stroke-dasharray="5 12"/>`,
    student: () => shape('M55,134 Q55,102 63,86 H87 Q95,102 95,134 Z') + shape('M64,68 A11,11 0 1 1 86,68 A11,11 0 1 1 64,68 Z')
        + shape('M62,92 Q62,88 66,88 H84 Q88,88 88,92 V118 Q88,122 84,122 H66 Q62,122 62,118 Z') + shape('M68,88 V84 M82,88 V84', 'fill="none"')
        + `<rect x="104" y="86" width="18" height="11" rx="1.500" fill="#b9ffd0" ${glow('rgba(123,228,149,0.9)', 8)}/>`,
    signal: () => shape('M47,88 Q47,82 53,82 H97 Q103,82 103,88 V126 Q103,132 97,132 H53 Q47,132 47,126 Z') + shape('M92,82 L112,34', 'fill="none"')
        + shape('M55,104 A8,8 0 1 1 71,104 A8,8 0 1 1 55,104 Z') + shape('M78,96 H96 M78,104 H96 M78,112 H96', 'fill="none"')
        + `<g fill="none" stroke="#ff8a5c" stroke-width="1.300" stroke-linecap="round" ${glow('rgba(255,110,70,0.8)', 5)}><path d="M118,28 a8,8 0 0 1 0,12" opacity="0.95"/><path d="M124,22 a16,16 0 0 1 0,24" opacity="0.6"/><path d="M130,16 a24,24 0 0 1 0,36" opacity="0.3"/></g><circle cx="112" cy="34" r="2.200" fill="#ffb199"/>`,
};

function figure(id) {
    const draw = FIGURES[id] || FIGURES.student;
    return `<svg viewBox="0 0 150 172" aria-hidden="true">
      <defs><linearGradient id="nb-tail" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="rgba(160,230,255,0.9)"/><stop offset="1" stop-color="rgba(160,230,255,0)"/></linearGradient></defs>
      ${STOOL}${draw()}
    </svg>`;
}

export function createBar({ ticker, onPatron }) {
    const node = document.createElement('div');
    node.className = 'bar';
    const holder = document.createElement('div');
    const tag = document.createElement('div');
    tag.className = 'ticker-tag caps';
    tag.textContent = 'Cosmic news';
    const seat = document.createElement('div');
    seat.className = 'seat away';
    seat.setAttribute('role', 'button');
    seat.tabIndex = -1;
    seat.addEventListener('click', () => onPatron());
    node.append(holder, ticker.node, seat);
    let current = null;

    return {
        node,
        height: () => node.offsetHeight,
        layout(width) {
            node.style.width = Math.max(0, width) + 'px';
            holder.innerHTML = wood(width);
            ticker.node.style.left = '26px';
            ticker.node.style.right = '26px';
            ticker.resize();
            seat.style.left = Math.max(150, width * 0.2) + 'px';
        },
        setPatron(id) {
            current = id;
            if (!id) { seat.classList.add('away'); seat.tabIndex = -1; return; }
            const p = getPatron(id);
            seat.innerHTML = `${figure(id)}<div class="who">${p ? p.name : 'Someone'}</div>`;
            seat.setAttribute('aria-label', `Talk to ${p ? p.name : 'the patron'}`);
            seat.tabIndex = 0;
            requestAnimationFrame(() => seat.classList.remove('away'));
        },
        setWaiting(on) { seat.classList.toggle('waiting', on); },
    };
}
