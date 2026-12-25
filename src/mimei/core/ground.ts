import type { Collider, Floor } from '../world/kit';

/** Uneven ground without edges, as far as `r` from the middle. */
export interface Field {
  kind: 'field';
  r: number;
  at(x: number, z: number): number;
  /** Where water stands on it. */
  wet?(x: number, z: number): boolean;
}
export type Under = Floor | Field;

/** Where one can stand, and what is in the way. */
export class Ground {
  constructor(private floors: Under[], private colliders: Collider[]) {}

  /** Add a floor for a while; returns what takes it away again. */
  lay(f: Floor) {
    this.floors = [...this.floors, f];
    return () => {
      this.floors = this.floors.filter((g) => g !== f);
    };
  }

  /** Another world with other floors and walls; returns what brings this one back. */
  swap(floors: Under[], colliders: Collider[]) {
    const was = [this.floors, this.colliders] as const;
    [this.floors, this.colliders] = [floors, colliders];
    return () => {
      [this.floors, this.colliders] = was;
    };
  }

  /** Highest floor at (x, z) reachable from height y, or null over open water. */
  height(x: number, z: number, y: number, up = 0.5, down = 1.1): { y: number; wet: boolean } | null {
    let best: { y: number; wet: boolean } | null = null;
    for (const f of this.floors) {
      let h: number;
      if (f.kind === 'field') {
        if (Math.hypot(x, z) > f.r) continue;
        h = f.at(x, z);
        if (h > y + up || h < y - down) continue;
        if (!best || h > best.y) best = { y: h, wet: !!f.wet?.(x, z) };
        continue;
      }
      const dx = x - f.x;
      const dz = z - f.z;
      if (f.kind === 'disc') {
        const d = Math.hypot(dx, dz);
        if (d < f.r0 || d > f.r1) continue;
        h = f.y;
      } else {
        const lx = dx * f.c - dz * f.s;
        const lz = dx * f.s + dz * f.c;
        if (Math.abs(lx) > f.hx || Math.abs(lz) > f.hz) continue;
        h = f.y0 + (f.y1 - f.y0) * ((lz / f.hz) * 0.5 + 0.5);
      }
      if (h > y + up || h < y - down) continue;
      if (!best || h > best.y) best = { y: h, wet: !!f.wet };
    }
    return best;
  }

  /** Push a standing body of radius r out of walls. Returns the corrected spot. */
  resolve(x: number, z: number, y: number, r: number): [number, number] {
    for (let pass = 0; pass < 2; pass++) {
      for (const c of this.colliders) {
        if (c.y1 < y + 0.55 || c.y0 > y + 1.6) continue;
        const dx = x - c.x;
        const dz = z - c.z;
        if (c.kind === 'cyl') {
          const d = Math.hypot(dx, dz);
          const min = c.r + r;
          if (d < min && d > 1e-5) {
            x = c.x + (dx / d) * min;
            z = c.z + (dz / d) * min;
          }
        } else if (c.kind === 'box') {
          const lx = dx * c.c - dz * c.s;
          const lz = dx * c.s + dz * c.c;
          const px = c.hx + r - Math.abs(lx);
          const pz = c.hz + r - Math.abs(lz);
          if (px <= 0 || pz <= 0) continue;
          // Rounded corners let one slip past door posts.
          const ox = Math.abs(lx) - c.hx;
          const oz = Math.abs(lz) - c.hz;
          let nx = lx;
          let nz = lz;
          if (ox > 0 && oz > 0) {
            const d = Math.hypot(ox, oz);
            if (d >= r) continue;
            nx = Math.sign(lx) * (c.hx + (ox / d) * r);
            nz = Math.sign(lz) * (c.hz + (oz / d) * r);
          } else if (px < pz) nx = Math.sign(lx) * (c.hx + r);
          else nz = Math.sign(lz) * (c.hz + r);
          x = c.x + nx * c.c + nz * c.s;
          z = c.z - nx * c.s + nz * c.c;
        } else {
          const d = Math.hypot(dx, dz);
          if (d < c.r0 - r || d > c.r1 + r || d < 1e-5) continue;
          const mid = (c.a0 + c.a1) / 2;
          const half = (c.a1 - c.a0) / 2;
          let a = Math.atan2(dx, dz) - mid;
          a = Math.atan2(Math.sin(a), Math.cos(a));
          if (half < Math.PI && Math.abs(a) > half) {
            // Beside the end of the arc: treat the end as a rounded post.
            const e = mid + Math.sign(a) * half;
            const q = Math.min(c.r1, Math.max(c.r0, d));
            const ex = c.x + Math.sin(e) * q;
            const ez = c.z + Math.cos(e) * q;
            const gx = x - ex;
            const gz = z - ez;
            const g = Math.hypot(gx, gz);
            if (g < r && g > 1e-5) {
              x = ex + (gx / g) * r;
              z = ez + (gz / g) * r;
            }
            continue;
          }
          const to = d < (c.r0 + c.r1) / 2 ? c.r0 - r : c.r1 + r;
          x = c.x + (dx / d) * to;
          z = c.z + (dz / d) * to;
        }
      }
    }
    return [x, z];
  }

  /** Whether a point (with margin m) is inside something solid. */
  solid(x: number, y: number, z: number, m: number) {
    for (const c of this.colliders) {
      if (y < c.y0 - m || y > c.y1 + m) continue;
      const dx = x - c.x;
      const dz = z - c.z;
      if (c.kind === 'cyl') {
        if (Math.hypot(dx, dz) < c.r + m) return true;
      } else if (c.kind === 'box') {
        if (Math.abs(dx * c.c - dz * c.s) < c.hx + m && Math.abs(dx * c.s + dz * c.c) < c.hz + m) return true;
      } else {
        const d = Math.hypot(dx, dz);
        if (d < c.r0 - m || d > c.r1 + m) continue;
        const mid = (c.a0 + c.a1) / 2;
        const a = Math.atan2(dx, dz) - mid;
        if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < (c.a1 - c.a0) / 2) return true;
      }
    }
    return false;
  }
}
