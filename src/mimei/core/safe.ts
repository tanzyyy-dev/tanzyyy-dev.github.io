/**
 * What GLSL ES 3.00 leaves undefined for some inputs, defined for all of them.
 * Shaders use these instead of `normalize`, of `atan` with two numbers, and of
 * `pow(x, 2.0)`, which is undefined for everything below zero. Part of `GLSL`; may be put in twice.
 */
export const SAFE = /* glsl */ `
#ifndef SAFE
#define SAFE
float sq(float x) { return x * x; }
vec2 unit(vec2 v) { return dot(v, v) > 0.0 ? normalize(v) : vec2(0.0, 1.0); }
vec3 unit(vec3 v) { return dot(v, v) > 0.0 ? normalize(v) : vec3(0.0, 1.0, 0.0); }
float angle(float y, float x) { vec2 v = vec2(x, y); return dot(v, v) > 0.0 ? atan(v.y, v.x) : 0.0; }
#endif
`;
