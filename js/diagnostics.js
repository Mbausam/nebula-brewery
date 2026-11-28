/**
 * Nebula Brewery — diagnostics
 * The game sends nothing anywhere: no analytics, no error reports. When something goes wrong, the
 * only way a maintainer learns of it is a player pasting this text into an issue. So it says what
 * a maintainer needs and nothing that identifies the player.
 */

import { state } from './state.js';
import { VERSION } from './version.js';
import { SAVE_VERSION } from './save.js';

/** A few lines describing this browser, this graphics card and the shape of the game. */
export function diagnostics({ renderer } = {}) {
    const lines = [`Nebula Brewery ${VERSION} (save format ${SAVE_VERSION})`, `When: ${new Date().toISOString()}`, `Page: ${location.origin}${location.pathname}`, `Browser: ${navigator.userAgent}`];
    lines.push(`Window: ${window.innerWidth} x ${window.innerHeight} at ${window.devicePixelRatio || 1}x`);
    try {
        const gl = renderer && renderer.gfx && renderer.gfx.gl;
        if (gl) {
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            lines.push(`Graphics: ${ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)}`);
            const st = renderer.stats ? renderer.stats() : null;
            if (st) lines.push(`Frame: ${Math.round(st.fps || 0)} fps, ${(st.gpuMs || 0).toFixed(1)} ms on the graphics card, drawing at ${Math.round((st.scale || 1) * 100)}%`);
        } else lines.push('Graphics: no WebGL2 context');
    } catch (e) { lines.push('Graphics: could not be read'); }
    try {
        const s = state;
        const owned = Object.values(s.buildings || {}).reduce((a, b) => a + b, 0), visited = Object.values(s.zones || {}).filter((z) => z.visited).length;
        lines.push(`Game: about 1e${Math.floor(Math.log10(Math.max(1, s.totalEarned)))} stardust earned, ${owned} buildings, ${(s.upgrades || []).length} upgrades, ${(s.spacecraft || []).length} ships, ${visited} places, ${s.prestigeCount || 0} Big Bangs, ${Math.round((s.totalPlaytime || 0) / 3600)} h played`);
    } catch (e) { lines.push('Game: could not be read'); }
    const log = window.__nbLog || [];
    lines.push(log.length ? 'Errors:\n  ' + log.slice(-12).join('\n  ') : 'Errors: none recorded');
    return lines.join('\n');
}
