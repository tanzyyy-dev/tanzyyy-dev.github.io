/**
 * What the program promises its shaders: the proof in `domain.ts` rests on these
 * numbers, and the browser audit compares them with everything that really arrives.
 * A name stands for all uniforms, samplers or attributes called so. Whatever is not
 * here may be any number at all. Prefer a guard in the shader to a line here.
 */
import type { Bounds } from './domain';

const unit: [number, number] = [0, 1];
export const BOUNDS: Bounds = {
  uniforms: {
    uResolution: [16, 16384],
    uPixel: [16, 16384],
    uPoints: [4, 256],
    uReach: [0.01, 100],
    uPaneSize: [0.05, 10],
    /* size, slant, length; in the finale a matrix of that name */
    uEye: [[0.2, 5], [-2, 2], [0.2, 5]],
    uBlink: [-0.5, 1.01],
  },
  samplers: {
    uNoise: unit,
  },
  attributes: {},
};
