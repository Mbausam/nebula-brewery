// Two mistakes in shader code that most graphics cards forgive and some do not. GLSL leaves both
// undefined, so a scene can look right on the machine it was written on and wrong, or black, on
// another. The game's shaders live in template strings inside js/scenes and js/gfx; this reads them
// as text.
//
//   smoothstep(a, b, x) with a > b      write 1.0 - smoothstep(b, a, x) instead
//   pow(x, 2.0) where x may be negative  write sq(x) instead (it is defined in GLSL.HEAD)

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../js', import.meta.url));

function sources(dir = ROOT) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
        const path = dir + '/' + f.name;
        return f.isDirectory() ? sources(path) : /\.js$/.test(f.name) ? [path] : [];
    });
}
/** the arguments of the call whose opening bracket is at `open` */
function args(src, open) {
    const out = [];
    let depth = 0, start = open + 1;
    for (let i = open; i < src.length; i++) {
        const c = src[i];
        if (c === '(') depth++;
        else if (c === ')') { if (--depth === 0) { out.push(src.slice(start, i)); return out; } }
        else if (c === ',' && depth === 1) { out.push(src.slice(start, i)); start = i + 1; }
    }
    return out;
}
const number = (s) => (/^\s*-?\d*\.?\d+\s*$/.test(s) ? parseFloat(s) : null);
/** "name" or "name * 1.5" as [name, 1.5], so that smoothstep(r, r * 0.5, x) can be judged too */
const scaled = (s) => { const m = /^\s*([A-Za-z_][\w.]*)\s*(?:\*\s*(-?\d*\.?\d+))?\s*$/.exec(s); return m ? [m[1], m[2] === undefined ? 1 : parseFloat(m[2])] : null; };

test('no smoothstep has its edges the wrong way round', () => {
    const found = [];
    for (const file of sources()) {
        const src = readFileSync(file, 'utf8');
        for (const m of src.matchAll(/\bsmoothstep\(/g)) {
            const a = args(src, m.index + m[0].length - 1);
            if (a.length !== 3) continue;
            const lo = number(a[0]), hi = number(a[1]), slo = scaled(a[0]), shi = scaled(a[1]);
            const reversed = lo !== null && hi !== null ? lo > hi : slo && shi && slo[0] === shi[0] && slo[1] > shi[1];
            if (reversed) found.push(`${file.slice(ROOT.length + 1)}:${src.slice(0, m.index).split('\n').length}  smoothstep(${a.join(',')})`);
        }
    }
    assert.deepEqual(found, [], 'write 1.0 - smoothstep(low, high, x) instead');
});

test('no pow() squares something that may be negative', () => {
    const found = [];
    for (const file of sources()) {
        const src = readFileSync(file, 'utf8');
        for (const m of src.matchAll(/(?<![.\w])pow\(/g)) {
            const a = args(src, m.index + m[0].length - 1);
            if (a.length === 2 && /^\s*2\.0\s*$/.test(a[1]) && /-/.test(a[0])) found.push(`${file.slice(ROOT.length + 1)}:${src.slice(0, m.index).split('\n').length}  pow(${a[0].trim()}, 2.0)`);
        }
    }
    assert.deepEqual(found, [], 'use sq(x) instead');
});
