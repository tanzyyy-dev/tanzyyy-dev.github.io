/** What tells one schnauzer from another, in metres of the giant. */
export interface Form {
  /** Where the feet stand: front left, front right, hind left, hind right (+x is the dog's left). */
  feet: [number, number][];
  /** Height of the middle of the trunk, and how far the chest and the hips are from there. */
  withers: number;
  trunk: [number, number];
  /** Where the neck grows out of the chest, and how long it is. */
  nape: [number, number];
  neck: number;
  /** The head is carved in smaller metres than the rest: a schnauzer's is long and heavy. */
  head: number;
  hinge: number;
  front: [number, number];
  hind: [number, number];
  /** Height of the hind heel above the ground. */
  hock: number;
  shoulder: [number, number, number];
  hip: [number, number, number];
  tail: [number, number];
  eye: [number, number, number, number];
  /** The poses are written for the giant; this is how far they go here, up and forwards. */
  tall: number;
  long: number;
  /** One piece of flesh and hair instead of stones. */
  alive: boolean;
}
export const GIANT: Form = {
  feet: [[1.08, 2.35], [-1.08, 2.35], [1.14, -2.6], [-1.14, -2.6]],
  withers: 4.75, trunk: [1.6, 1.7], nape: [1.02, 0.95], neck: 1.72, head: 1.3, hinge: -0.46,
  front: [1.75, 2.15], hind: [1.85, 1.8], hock: 1.55,
  shoulder: [1.0, -0.62, 0.78], hip: [0.92, -0.35, -0.45], tail: [0.92, -1.32], eye: [0.42, 0.62, 1.93, 0.17],
  tall: 1, long: 1, alive: false,
};
export const YOUNG: Form = {
  feet: [[0.82, 1.62], [-0.82, 1.62], [0.88, -1.92], [-0.88, -1.92]],
  withers: 3.85, trunk: [1.0, 1.05], nape: [0.72, 0.92], neck: 1.2, head: 1.3, hinge: -0.40,
  front: [1.38, 1.52], hind: [1.42, 1.36], hock: 1.22,
  shoulder: [0.80, -0.55, 0.72], hip: [0.72, -0.35, -0.42], tail: [0.85, -1.45], eye: [0.445, 0.62, 1.98, 0.20],
  tall: 0.92, long: 0.74, alive: true,
};
