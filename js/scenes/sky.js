/**
 * Nebula Brewery — a field of stars
 * Three layers of points on a pixel grid, hashed, with a spread of colour temperatures.
 * Baked once into a texture wherever a scene needs a sky.
 */

import { GLSL } from '../gfx/gl.js';

export const SKY_FRAG = GLSL.HEAD + GLSL.HASH + `
in vec2 vUv; out vec4 o;
void main() {
  vec2 px = gl_FragCoord.xy;
  vec3 c = vec3(0.0);
  for (int L = 0; L < 3; L++) {
    float cell = L == 0 ? 7.0 : (L == 1 ? 17.0 : 46.0);
    vec2 g = px / cell + float(L) * 37.0, id = floor(g), f = g - id;
    vec3 h = hash23(id);
    float there = step(L == 0 ? 0.5 : (L == 1 ? 0.55 : 0.7), h.z);
    vec2 d = (f - (0.15 + 0.7 * h.xy)) * cell;
    float mag = pow(hash21(id + 113.0), L == 2 ? 2.5 : 5.0);
    float rad = L == 0 ? 0.6 : (L == 1 ? 0.85 : 1.3);
    float s = exp(-dot(d, d) / (rad * rad)) * (0.2 + 2.6 * mag) * (L == 0 ? 0.3 : (L == 1 ? 0.65 : 1.7));
    c += mix(vec3(1.0, 0.76, 0.56), vec3(0.62, 0.78, 1.0), hash21(id + 291.0)) * s * there;
  }
  o = vec4(c, 1.0);
}`;
