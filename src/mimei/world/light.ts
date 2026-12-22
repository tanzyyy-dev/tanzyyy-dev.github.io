/** Shared by the baker and the renderer: how the baked light is encoded. */

/** Irradiance that maps to 1.0, per channel (a.rgb, then b.rgb). */
export const LIGHT_RANGE = [2.2, 6, 6, 1.1, 1.1, 1.1] as const;

/** Sun positions in degrees, from the first limb to where the morning stays. */
export const SUN = [
  { height: 1.2, turn: 0 },
  { height: 3.4, turn: 1.2 },
  { height: 7.4, turn: 3.2 },
] as const;
