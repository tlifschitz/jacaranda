import type { WindParams } from '../sim/wind';

/**
 * El campo de viento de sim/wind.ts, en GLSL. Es la misma expresión, término
 * por término: así las ramas se doblan con la misma ráfaga que empuja a las
 * flores. Si se cambia allá, se cambia acá.
 */
export const windGlsl = /* glsl */ `
uniform highp float uTime;
uniform vec4 uWind; // rumbo, desvío, brisa, ráfaga
uniform float uTurbulence;

highp float windHeading(highp float t) {
  return uWind.x + uWind.y * (0.65 * sin(0.013 * t) + 0.35 * sin(0.031 * t + 2.0));
}
float windSquall(highp float t) {
  float q = sin(0.0071 * t + 0.9) * sin(0.0113 * t + 2.3);
  return smoothstep(0.82, 0.98, q);
}
float windGust(vec2 p, highp float t) {
  highp float h = windHeading(t);
  vec2 dir = vec2(cos(h), sin(h));
  highp float along = dot(p, dir);
  highp float across = -p.x * dir.y + p.y * dir.x;
  float a = sin(0.11 * t - 0.03 * along);
  float b = sin(0.047 * t - 0.02 * along + 1.7);
  float c = sin(0.023 * t + 0.6);
  float e = 0.5 + 0.5 * (0.5 * a + 0.3 * b + 0.2 * c);
  float front = 0.5 + 0.5 * sin(0.9 * t - 0.3 * along + 0.8 * sin(0.12 * across + 0.2 * t));
  float flutter = 0.5 + 0.5 * sin(2.3 * t - 0.7 * along + 1.1 * across);
  return e * e * e * (0.45 + 0.4 * front + 0.15 * flutter) + windSquall(t) * (0.6 + 0.6 * front);
}
vec3 windAt(vec3 p, highp float t) {
  highp float h = windHeading(t);
  float g = windGust(p.xz, t);
  float shear = 0.35 + 0.65 * min(1.0, p.y / 4.0);
  float speed = (uWind.z + uWind.w * g) * shear;
  float k = uTurbulence * (0.3 + 0.7 * g) * shear;
  float tx = sin(1.3 * p.x + 0.7 * p.z + 0.9 * t) + sin(0.6 * p.y - 1.1 * p.z + 1.7 * t + 2.0);
  float ty = sin(0.9 * p.x - 1.2 * p.y + 1.3 * t + 4.1) + sin(1.4 * p.z + 0.5 * p.x - 0.8 * t);
  float tz = sin(1.1 * p.z - 0.8 * p.x + 1.1 * t + 1.3) + sin(0.7 * p.y + 1.5 * p.x - 1.9 * t + 0.4);
  return vec3(cos(h) * speed + 0.5 * k * tx, 0.25 * k * ty, sin(h) * speed + 0.5 * k * tz);
}

/** Cuánto se aparta de su lugar un punto de rama con flexibilidad flex. */
vec3 sway(vec3 p, float flex) {
  vec3 w = windAt(p, uTime);
  float s = length(w);
  vec3 d = w * flex * 0.1;
  // La rama cargada cede hacia abajo cuando el viento la empuja.
  d.y -= s * flex * flex * 0.025;
  // Temblor fino de las ramitas, más vivo en ráfaga.
  float ph = 1.3 * p.x + 1.7 * p.z + p.y;
  d += flex * flex * 0.012 * (0.1 + s) *
    vec3(sin(1.7 * uTime + ph), sin(1.3 * uTime + 1.3 * ph), sin(2.1 * uTime + 0.7 * ph));
  return d;
}`;

export function windUniforms(w: WindParams, time: { value: number }) {
  return {
    uTime: time,
    uWind: { value: [w.heading, w.veer, w.base, w.gust] },
    uTurbulence: { value: w.turbulence },
  };
}
