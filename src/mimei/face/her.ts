import { Group, Vector3, type Texture, type WebGLRenderer } from 'three';
import { mood, type HeadData } from './head';
import { place, type Shade } from './light';
import { createSkin } from './skin';
import { createEyes, type EyeData } from './eye';
import { createLashes, type LashData } from './lash';
import { createHair, FULL, type Detail, type HairData } from './hair';

export interface Parts {
  d: HeadData;
  skin: Texture;
  relief: Texture;
  lid: Texture;
  lidMask: Texture;
  fold: Texture;
  lidWindow: number[];
  foldWindow: number[];
  eyes: EyeData;
  lash: LashData;
}
export interface HerOptions {
  shade: Shade;
  texture?: number;
  detail?: Detail;
  hair: HairData;
  fine: HairData;
}
export const picture = (t: Texture, srgb: boolean) => {
  t.flipY = false;
  t.colorSpace = srgb ? 'srgb' : '';
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
};
export function createHer(parts: Parts, o: HerOptions) {
  const { d } = parts,
    { shade } = o;
  mood.uBallL.value.fromArray(d.meta.ballL);
  mood.uBallR.value.fromArray(d.meta.ballR);
  const middle = new Vector3().fromArray(d.meta.ballL).add(new Vector3().fromArray(d.meta.ballR)).multiplyScalar(0.5);
  const corners = (['left', 'right'] as const).map((side, k) => {
    const [l, e] = parts.eyes.lids[side].open,
      az = k ? e[0] : e[1],
      at = (((az * 180) / Math.PI + 60) / 120) * 31,
      i = Math.round(k ? Math.ceil(at) + 1 : Math.floor(at) - 1),
      el = (l[i][0] + l[i][1]) / 2,
      r = 0.015;
    return new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el))
      .multiplyScalar(r)
      .add(new Vector3().fromArray(k ? d.meta.ballR : d.meta.ballL));
  });
  const skin = createSkin(d, {
      corners,
      size: o.texture ?? 1024,
      skin: parts.skin,
      relief: parts.relief,
      lid: parts.lid,
      lidMask: parts.lidMask,
      lidWindow: parts.lidWindow,
      fold: parts.fold,
      foldWindow: parts.foldWindow,
      shade,
    }),
    eyes = createEyes(parts.eyes, [d.meta.ballL, d.meta.ballR], shade),
    lash = createLashes(parts.lash, shade);
  const hair = createHair(o.hair, { shade, detail: o.detail ?? FULL }),
    fine = createHair(o.fine, { fine: true, shade, detail: o.detail ?? FULL });
  const inner = new Group(),
    group = new Group();
  inner.position.copy(middle).negate();
  inner.add(skin.mesh, eyes.group, lash.mesh, hair.mesh, fine.mesh);
  group.add(inner);
  const g = [new Vector3(0, 0, 1), new Vector3(0, 0, 1)],
    C = [new Vector3().fromArray(d.meta.ballL), new Vector3().fromArray(d.meta.ballR)],
    t = new Vector3(),
    v = new Vector3(),
    deg = Math.PI / 180;
  return {
    d,
    group,
    inner,
    skin,
    eyes,
    lash,
    hair,
    fine,
    middle,
    /** Look at a place of the world; `aside` degrees to her left and up are added. The line of sight does not run through the middle of the cornea: the eyes of the pictures sit 3.9 degrees outward and 12 degrees low. */
    look(at: Vector3, right = 0, up = 0, blink = 0, smile = 0) {
      inner.updateWorldMatrix(true, false);
      t.copy(at);
      inner.worldToLocal(t);
      for (const k of [0, 1] as const) {
        v.copy(t).sub(C[k]);
        const y = Math.atan2(v.x, v.z) + ((k ? -3.9 : 3.9) + right) * deg,
          p = Math.atan2(v.y, Math.hypot(v.x, v.z)) + (up - 12.3) * deg;
        g[k].set(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p));
      }
      mood.uBlink.value = blink;
      mood.uSmile.value = smile;
      eyes.set(g, blink, smile);
      eyes.group.visible = blink < 0.995;
    },
    /** Before every picture: where she is, how fine a pixel is, and the light in the skin (`fresh` false: as it was). */
    prepare(gl: WebGLRenderer, w: number, h: number, fresh = true) {
      inner.updateWorldMatrix(true, false);
      place(inner.matrixWorld);
      lash.uniforms.uPixel.value.set(w, h);
      hair.uniforms.uPixel.value.set(w, h);
      fine.uniforms.uPixel.value.set(w, h);
      if (fresh) skin.update(gl);
    },
  };
}
export type Her = ReturnType<typeof createHer>;
