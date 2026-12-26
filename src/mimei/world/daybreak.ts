import { clamp, ease, mix } from '../core/director';
import { shared } from '../core/shared';
import { SUN } from './light';

/** Sun height from below the horizon (0) to where it stays (1): for the stage, and for the bench on which its parts are tried. */
export function daybreak(engine: { exposure: number; contrast: number }, t: number) {
  shared.uDawn.value = clamp(t * 1.6);
  const h = mix(-3.2, SUN[2].height, t ** 1.25);
  const turn = mix(0, SUN[2].turn, t);
  const [e, a] = [(h * Math.PI) / 180, (turn * Math.PI) / 180];
  shared.uSunDir.value.set(-Math.sin(a) * Math.cos(e), Math.max(-0.05, Math.sin(e)), Math.cos(a) * Math.cos(e));
  // Blend the three baked suns by height.
  const [l, m, u] = SUN.map((s) => s.height);
  const up = clamp((h + 0.9) / 1.9);
  const hh = clamp(h, l, u);
  const low = hh < m ? 1 - (hh - l) / (m - l) : 0;
  const high = hh > m ? (hh - m) / (u - m) : 0;
  shared.uSunMix.value.set(low * up, (1 - low - high) * up, high * up);
  engine.exposure = mix(1.3, 0.74, ease(clamp(t * 1.9)));
  engine.contrast = mix(0.42, 0.2, clamp(t * 2));
}
