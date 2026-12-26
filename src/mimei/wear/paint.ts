/**
 * Make-up, drawn on the skin picture of the face when it is shown and not into
 * the file. Everything is measured in 1024ths of that picture; `m` is folded
 * over the middle of the face, so that x is the way from there to the side.
 */
export const PAINT = /* glsl */ `
  /* What lies on all of the skin: its colour; how well it covers, how much it shines. */
  uniform vec3 uTone; uniform vec2 uVeil;
  uniform vec3 uMix[3];   /* colours the visitor has mixed for lips, eyes and cheeks */
  uniform ivec4 uPaint;   /* lips, eyes, cheeks, mark: the order of LOOKS, 0 is bare */
  /* Everything small and dark that is not a brow, an eye, a nostril or a mouth goes under the powder. broad is the skin without anything small. */
  void powder(vec2 uv, inout vec3 skin, vec3 broad) {
    vec2 p = uv * 1024.0, m = vec2(abs(p.x - 511.5), p.y);
    float keep = max(max(1.0 - length((m - vec2(98.0, 283.0)) / vec2(84.0, 42.0)), 1.0 - length((m - vec2(98.0, 345.0)) / vec2(56.0, 42.0))),
      max(1.0 - length((m - vec2(0.0, 592.0)) / vec2(84.0, 38.0)), 1.0 - length((m - vec2(0.0, 505.0)) / vec2(58.0, 34.0))));
    float on = uVeil.x * (1.0 - smoothstep(-0.12, 0.10, keep)) * smoothstep(0.085, 0.15, dot(broad, vec3(0.3, 0.59, 0.11)));
    skin = mix(skin, mix(max(skin, broad), broad, 0.45), on);
    skin *= mix(vec3(1.0), uTone, smoothstep(0.035, 0.12, dot(skin, vec3(0.3, 0.59, 0.11))));
  }
  uniform vec4 uBrow[2];  /* from, to, begins, peaks; ends, at, half, kind: see BROWS */
  uniform vec4 uBrowInk;  /* its colour, and whether anything is done at all */
  /* The skin next to a brow, as it would be without one. */
  vec3 beside(vec2 q, float lod) {
    vec3 c = textureLod(uSkin, q / 1024.0, lod).rgb;
    c = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.80) * vec3(1.0, 1.0, 1.04);
    return c * uTone;
  }
  /* Single hairs, all lying one way: a from the beginning of the brow, b down from its middle. */
  float strands(float a, float b, float lean) {
    float s = (a * sin(lean) + b * cos(lean)) / 2.3, l = a * cos(lean) - b * sin(lean), most = 0.0;
    for (int i = 0; i < 2; i++) {
      float k = s + 0.5 * float(i), id = floor(k) + 57.0 * float(i), v = l / 17.0 + hash12(vec2(id, 3.0)), n = fract(v);
      float bent = fract(k) - 0.5 + 0.22 * (n - 0.5);
      most = max(most, (1.0 - smoothstep(0.10, 0.42, abs(bent) + 0.22 * n)) * smoothstep(0.0, 0.12, n) * (0.55 + 0.45 * hash12(vec2(id, floor(v)))));
    }
    return most;
  }
  /* px: how many of its 1024ths a pixel covers. It is measured outside: differences between pixels exist only where all of them pass. */
  void brows(vec2 uv, float px, inout vec3 skin) {
    if (uBrowInk.w <= 0.0) return;
    vec2 p = uv * 1024.0, m = vec2(abs(p.x - 511.5), p.y);
    if (m.x > 190.0 || m.y < 200.0 || m.y > 318.0) return;
    float hand = p.x < 511.5 ? -1.0 : 1.0;
    /* Her own brow is whatever is darker here than the skin above and below it. */
    float low = m.x < 70.0 ? mix(314.0, 294.0, smoothstep(44.0, 70.0, m.x)) : mix(294.0, 287.0, smoothstep(70.0, 105.0, m.x));
    vec3 plain = mix(beside(vec2(511.5 + hand * m.x, 238.0), 3.0), beside(vec2(511.5 + hand * m.x, low), 2.0), smoothstep(244.0, low, m.y));
    float here = smoothstep(24.0, 32.0, m.x) * (1.0 - smoothstep(172.0, 184.0, m.x)) * smoothstep(240.0, 247.0, m.y) * (1.0 - smoothstep(low - 5.0, low + 1.0, m.y));
    float dark = 1.0 - dot(textureLod(uSkin, uv, 0.0).rgb * uTone, vec3(0.3, 0.59, 0.11)) / max(dot(plain, vec3(0.3, 0.59, 0.11)), 1e-3);
    if (uBrow[1].w < 0.5) {
      skin = mix(skin, mix(plain, uBrowInk.rgb * (1.30 - 0.55 * dark), clamp(1.08 * dark, 0.0, 0.95)), here * smoothstep(0.03, 0.14, dark));
      return;
    }
    skin = mix(skin, plain, here * smoothstep(-0.02, 0.07, dark));
    float a = m.x - uBrow[0].x, t = a / max(uBrow[0].y - uBrow[0].x, 1.0), half_ = max(uBrow[1].z, 0.1), at = clamp(uBrow[1].y, 0.01, 0.99);
    if (uBrow[1].w > 1.5) {
      /* High on the forehead, dabbed on with a finger. */
      vec2 q = vec2((t - 0.5) * 2.0, (m.y - mix(uBrow[0].z, uBrow[1].x, t)) / half_);
      skin = mix(skin, uBrowInk.rgb, 0.80 * (1.0 - smoothstep(0.35, 1.15, length(q))));
      return;
    }
    if (t < -0.05 || t > 1.05) return;
    float mid = t < at ? mix(uBrow[0].z, uBrow[0].w, sin(1.5708 * clamp(t / at, 0.0, 1.0))) : mix(uBrow[0].w, uBrow[1].x, pow(max(t - at, 0.0) / (1.0 - at), 1.7));
    float b = m.y - mid, thick = half_ * mix(0.80, 1.0, smoothstep(0.0, 0.22, t)) * mix(1.0, 0.22, smoothstep(0.42, 1.0, t));
    float off = abs(b) / thick;
    float inner = 1.0 - smoothstep(0.14, 0.42, t), outer = smoothstep(0.45, 0.80, t);
    /* Upwards at the nose, then along the brow; those from above and from below meet at its end. */
    float upper = 1.0 - smoothstep(-0.5, 0.5, b / thick);
    float hairs = mix(mix(strands(a, b, 0.52), strands(a, b, 0.16), upper), strands(a, b, 1.02), inner);
    hairs = mix(hairs, mix(strands(a, b, 0.10), strands(a, b, -0.30), upper), outer);
    hairs = mix(hairs, 0.42, smoothstep(0.9, 2.4, px));
    float body = (1.0 - smoothstep(0.50, 1.30, off)) * smoothstep(-0.03, 0.20, t) * (1.0 - smoothstep(0.90, 1.03, t));
    float loose_ = (1.0 - smoothstep(0.9, 1.75, off)) * smoothstep(-0.05, 0.08, t) * (1.0 - smoothstep(0.92, 1.05, t));
    skin = mix(skin, uBrowInk.rgb, clamp(body * (0.40 + 0.46 * hairs) + 0.30 * loose_ * hairs, 0.0, 0.92));
  }
  float inkEdge(float d, float px) { return (1.0 - smoothstep(-px, px, d)); }
  float petal(vec2 q, float n, float turn) { float a = angle(q.x, -q.y) + turn, k = 6.2831853 / n; return abs(mod(a + 0.5 * k, k) - 0.5 * k); }
  /* e: from the middle of the eye, outwards and down; the result is how far outside the lids. */
  float outsideLids(vec2 e) { return (length(e / vec2(32.0, 27.0)) - 1.0) * 28.0; }
  /* The edge of the upper lid is not where the picture ends: above the pupil it is folded in. */
  float lashes(vec2 e) { return 3.0 * smoothstep(-30.0, -6.0, e.x) * (1.0 - smoothstep(24.0, 36.0, e.x)); }
  /* Nobody has painted the lids of a closed eye: they get the colour of the skin around them, and lashes. */
  void lids(vec2 uv, float shut, inout vec3 skin) {
    float s = smoothstep(0.35, 0.95, shut);
    if (s <= 0.0) return;
    vec2 e = vec2(abs(uv.x * 1024.0 - 511.5) - 98.0, uv.y * 1024.0 - 345.0);
    float d = outsideLids(e), above = 1.0 - smoothstep(-6.0, 2.0, e.y);
    skin = mix(skin, vec3(0.47, 0.292, 0.222), 0.75 * s * above * (1.0 - smoothstep(13.0, 22.0, d)));
    skin = mix(skin, vec3(0.030, 0.018, 0.016), 0.85 * s * (1.0 - smoothstep(-2.0, 8.0, e.y)) * (1.0 - smoothstep(-0.3, 0.9, d - lashes(e) - 0.5)));
  }
  /* skin: what lies under it. sheen: how much it shines. metal: how much of it is gold leaf. */
  void paint(vec2 uv, float wide, float grain, inout vec3 skin, out float sheen, out float metal, vec3 N, vec3 V) {
    sheen = metal = 0.0;
    if (uPaint == ivec4(0)) return;
    vec2 p = uv * 1024.0, m = vec2(abs(p.x - 511.5), p.y);
    float px = wide * 0.8 + 0.6;
    float lum = dot(skin, vec3(0.3, 0.59, 0.11));

    if (uPaint.z > 0) {
      vec2 apple = (m - vec2(150.0, 440.0)) / vec2(74.0, 56.0);
      float soft = exp(-dot(apple, apple) * 1.5);
      if (uPaint.z == 6) {
        /* The visitor's own colour, breathed on: it keeps the light and shade of the cheek. */
        skin = mix(skin, uMix[2] * (0.45 + 1.7 * lum), 0.50 * soft);
      } else if (uPaint.z == 4) {
        /* High under the eyes, as after a cup of wine. */
        vec2 q = (m - vec2(118.0, 408.0)) / vec2(70.0, 27.0);
        skin = mix(skin, skin * vec3(1.07, 0.56, 0.57), 0.78 * exp(-dot(q, q) * 1.3));
      } else if (uPaint.z == 5) {
        /* Mother-of-pearl where light falls first: cheekbones, bridge and tip of the nose, over the lip. */
        vec2 q = (m - vec2(172.0, 398.0 )) / vec2(62.0, 22.0); q = vec2(q.x + 0.35 * q.y, q.y);
        float lit = max(exp(-dot(q, q) * 1.4), exp(-sq(m.x / 13.0)) * smoothstep(330.0, 370.0, m.y) * (1.0 - smoothstep(470.0, 500.0, m.y)) * 0.8);
        skin = mix(skin, skin * vec3(1.16, 1.12, 1.14), lit * 0.8); sheen += lit * 1.1;
        skin = mix(skin, skin * vec3(1.05, 0.74, 0.72), 0.45 * soft);
      } else
      if (uPaint.z == 1) skin = mix(skin, skin * vec3(1.06, 0.62, 0.62), 0.75 * soft);
      else if (uPaint.z == 2) {
        /* Evening light: from cheek to cheek, over the bridge of the nose. */
        float band = exp(-sq((m.y - 428.0 - m.x * 0.05) / 40.0)) * (1.0 - smoothstep(120.0, 235.0, m.x));
        skin = mix(skin, skin * vec3(1.05, 0.66, 0.50), 0.72 * band);
      } else {
        float here = exp(-sq((m.y - 425.0) / 44.0)) * (1.0 - smoothstep(90.0, 215.0, m.x));
        vec2 q = p / 13.0, id = floor(q);
        vec2 r = hash22(id + 3.0);
        float dot_ = inkEdge((length(fract(q) - 0.25 - 0.5 * r) - 0.05 - 0.09 * r.x) * 13.0, px + 0.8) * step(hash12(id + 11.0), 0.62 * here);
        skin = mix(skin, skin * vec3(0.72, 0.50, 0.38), dot_ * 0.75);
        skin = mix(skin, skin * vec3(1.04, 0.76, 0.68), 0.45 * soft);
      }
    }

    if (uPaint.y > 0) {
      vec2 e = m - vec2(98.0, 345.0);
      float d = outsideLids(e);
      float above = 1.0 - smoothstep(-12.0, 6.0, e.y), out_ = smoothstep(-34.0, 34.0, e.x);
      float lid = above * smoothstep(-9.0, -2.0, d) * (1.0 - smoothstep(7.0, 25.0, d));
      /* The line of the lashes, and the way it goes on beyond the corner of the eye. */
      vec2 w = e - vec2(30.0, -7.0);
      vec2 dir = unit(vec2(1.0, -0.46));
      float along = dot(w, dir), across = dot(w, vec2(-dir.y, dir.x));
      float wing = inkEdge(abs(across + 0.0035 * along * along) - (uPaint.y == 4 ? 5.0 : 3.0) * (1.0 - along / 27.0), px) * step(-9.0, along) * step(along, 27.0);
      float line = max(inkEdge(d - lashes(e) - mix(0.6, uPaint.y == 4 ? 5.5 : 3.2, out_), px) * (1.0 - smoothstep(-4.0, 3.0, e.y)), wing);
      if (uPaint.y == 1) {
        skin = mix(skin, vec3(0.30, 0.19, 0.42) * (0.55 + 1.1 * lum), lid * (0.42 + 0.30 * out_));
        skin = mix(skin, vec3(0.035, 0.022, 0.045), line * 0.60 * (1.0 - 0.6 * wing));
        sheen += lid * 0.35;
      } else if (uPaint.y == 2) {
        /* Vermilion, laid on at the outer corner and drawn out. */
        vec2 q = e - vec2(35.0, -9.0);
        float a = dot(q, dir), b = dot(q, vec2(-dir.y, dir.x));
        float flick = smoothstep(-22.0, 2.0, a) * (1.0 - smoothstep(8.0, 38.0, a)) * exp(-sq(b / max(10.0 * (1.0 - 0.018 * a), 0.1))) * smoothstep(-6.0, 0.0, d);
        float under = smoothstep(4.0, 22.0, e.x) * step(0.0, e.y) * (1.0 - smoothstep(1.0, 8.0, abs(d - 2.0))) * 0.6;
        skin = mix(skin, vec3(0.50, 0.040, 0.022) * (0.6 + 0.9 * lum), clamp(max(flick, under) * 0.90, 0.0, 1.0));
        skin = mix(skin, vec3(0.040, 0.012, 0.010), line * 0.70 * (1.0 - 0.4 * wing));
      } else if (uPaint.y == 8) {
        skin = mix(skin, uMix[1] * (0.55 + 1.1 * lum), lid * (0.50 + 0.28 * out_));
        skin = mix(skin, mix(vec3(0.014, 0.010, 0.011), uMix[1], 0.08), line * 0.72 * (1.0 - 0.5 * wing));
        sheen += lid * 0.4;
      } else if (uPaint.y == 3) {
        float dust = lid * (0.55 + 0.45 * smoothstep(0.35, 0.65, grain));
        skin = mix(skin, vec3(0.58, 0.36, 0.13), dust * 0.72);
        metal = dust * 0.85;
        skin = mix(skin, vec3(0.045, 0.026, 0.014), line * 0.75 * (1.0 - 0.5 * wing));
      } else if (uPaint.y == 5) {
        /* Blossom: a breath of pink all round, and light in the inner corner. */
        float round_ = smoothstep(-8.0, 0.0, d) * (1.0 - smoothstep(4.0, 24.0, d));
        skin = mix(skin, vec3(0.62, 0.27, 0.27) * (0.5 + 1.2 * lum), round_ * mix(0.34, 0.62, above));
        float inner = exp(-dot(e - vec2(-38.0, 6.0), e - vec2(-38.0, 6.0)) / 60.0);
        skin = mix(skin, vec3(0.70, 0.50, 0.46), inner * 0.5); sheen += (lid + inner) * 0.6;
        skin = mix(skin, vec3(0.060, 0.026, 0.024), line * 0.55 * (1.0 - 0.7 * wing));
      } else if (uPaint.y == 6) {
        /* Smoke: darkest at the lashes, and no edge anywhere. */
        float round_ = smoothstep(-9.0, -1.0, d) * (1.0 - smoothstep(0.0, mix(15.0, 30.0, above), d));
        skin = mix(skin, vec3(0.075, 0.058, 0.060), round_ * mix(0.42, 0.78, above) * (0.75 + 0.25 * out_));
        skin = mix(skin, vec3(0.012, 0.009, 0.010), line * 0.80 * (1.0 - 0.6 * wing));
      } else if (uPaint.y == 7) {
        skin = mix(skin, vec3(0.17, 0.36, 0.33) * (0.6 + 1.1 * lum), lid * (0.40 + 0.32 * out_));
        skin = mix(skin, vec3(0.05, 0.13, 0.13), smoothstep(4.0, 20.0, e.x) * step(0.0, e.y) * (1.0 - smoothstep(1.0, 7.0, abs(d - 2.0))) * 0.55);
        sheen += lid * 0.7;
        skin = mix(skin, vec3(0.020, 0.026, 0.028), line * 0.70 * (1.0 - 0.4 * wing));
      } else {
        skin = mix(skin, vec3(0.16, 0.11, 0.10), lid * 0.30 * (1.0 - smoothstep(2.0, 20.0, d)));
        skin = mix(skin, vec3(0.010, 0.008, 0.009), line * 0.95);
        skin = mix(skin, vec3(0.020, 0.014, 0.014), 0.6 * smoothstep(-2.0, 24.0, e.x) * step(0.0, e.y) * inkEdge(abs(d - 0.5) - 1.2, px));
      }
    }

    if (uPaint.x > 0) {
      float t = clamp(m.x / 67.0, 0.0, 1.0);
      float top = 591.0 - 24.5 * pow(sat(1.0 - pow(t, 1.9)), 0.80) + 4.5 * exp(-m.x * m.x / 50.0), low = 592.0 + 23.0 * pow(sat(1.0 - pow(t, 2.4)), 0.75);
      float lips = (1.0 - smoothstep(-px - 0.6, px + 1.2, max(top - m.y, m.y - low))) * (1.0 - smoothstep(60.0, 68.0, m.x));
      /* Creases stay, and so does the shade between the lips. */
      float deep = clamp(lum / 0.17, 0.12, 1.55);
      vec3 rouge = uPaint.x == 8 ? uMix[0] : uPaint.x == 1 ? vec3(0.50, 0.150, 0.155) : uPaint.x == 2 ? vec3(0.40, 0.020, 0.022) : uPaint.x == 3 ? vec3(0.135, 0.016, 0.050) : uPaint.x == 4 ? vec3(0.27, 0.022, 0.026) : uPaint.x == 5 ? vec3(0.56, 0.150, 0.085) : uPaint.x == 6 ? vec3(0.33, 0.105, 0.120) : vec3(0.43, 0.215, 0.160);
      /* Safflower red laid on thickly shines green, like a jewel beetle. */
      if (uPaint.x == 4) rouge = mix(rouge, vec3(0.085, 0.165, 0.055), (0.25 + 0.65 * smoothstep(596.0, 603.0, m.y)) * smoothstep(0.35, 0.95, sat(dot(N, V))) * (0.6 + 0.4 * grain));
      skin = mix(skin, rouge * deep, lips * (uPaint.x == 1 ? 0.62 : uPaint.x > 4 ? 0.78 : 0.88));
      sheen += lips * (uPaint.x == 1 ? 0.9 : uPaint.x == 4 ? 1.3 : 0.7);
    }

    if (uPaint.w > 0) {
      float ink = 0.0; vec3 hue = vec3(0.52, 0.045, 0.025);
      if (uPaint.w == 1) {
        /* A blossom between the brows. */
        vec2 q = (p - vec2(511.5, 220.0)) / vec2(1.45, 1.6);
        float r = length(q), a = petal(q, 5.0, 0.0);
        float edge = 17.0 * (0.62 + 0.38 * cos(a * 2.5)) - 3.0 * (1.0 - smoothstep(0.0, 0.12, a));
        ink = inkEdge(r - edge, px) * (1.0 - inkEdge(r - 3.4, px)) * (1.0 - 0.75 * inkEdge(abs(abs(a) - 0.628) * r - 0.9, px));
        float seed = inkEdge(r - 2.0, px);
        ink = max(ink, seed);
      } else if (uPaint.w == 2) {
        vec2 q = (p - vec2(511.5, 218.0)) / vec2(1.4, 1.6);
        ink = inkEdge(max(length(q) - 15.0, 13.4 - length(q - vec2(0.0, -6.6))), px);
        hue = vec3(0.60, 0.40, 0.16); metal = max(metal, ink);
      } else if (uPaint.w == 3) {
        /* The ring of this museum with its seven stones. */
        vec2 q = (p - vec2(511.5, 218.0)) / vec2(1.45, 1.6);
        float r = length(q), a = petal(q, 7.0, 0.0);
        ink = max(inkEdge(max(abs(r - 13.0) - 2.8, a * r - 4.1), px), inkEdge(r - 2.8, px));
        hue = vec3(0.92, 0.90, 0.86);
      } else if (uPaint.w == 4) {
        /* Three stars under one eye. */
        for (int i = 0; i < 3; i++) {
          vec2 c = i == 0 ? vec2(668.0, 388.0) : i == 1 ? vec2(696.0, 410.0) : vec2(655.0, 420.0);
          float big = i == 0 ? 17.0 : i == 1 ? 11.0 : 9.0;
          vec2 q = abs(p - c) / big;
          ink = max(ink, inkEdge((pow(q.x + 1e-3, 0.66) + pow(q.y + 1e-3, 0.66) - 1.0) * big * 0.8, px));
        }
        hue = vec3(0.60, 0.33, 0.055); metal = max(metal, ink * 0.55);
      } else if (uPaint.w == 6) {
        /* A mole of one's own choosing, under the left eye. */
        ink = inkEdge(length((p - vec2(646.0, 399.0)) / vec2(1.0, 0.94)) - 4.6, px + 0.7) * 0.9;
        hue = vec3(0.070, 0.034, 0.024);
      } else {
        /* Two waves that run out from the eyes. */
        vec2 q = (m - vec2(142.0, 366.0)) / 1.45;
        for (int i = 0; i < 2; i++) {
          float k = float(i), x = q.x - 5.0 * k, y = q.y - 12.0 * k + 0.16 * x - 3.6 * sin(x * 0.27);
          ink = max(ink, inkEdge(abs(y) - 1.9 * smoothstep(-2.0, 9.0, x) * (1.0 - smoothstep(26.0, 50.0 - 9.0 * k, x)), px) * step(0.0, x) * step(x, 50.0));
        }
        hue = vec3(0.030, 0.085, 0.240);
      }
      skin = mix(skin, hue * (0.86 + 0.28 * grain), ink * 0.94);
    }
  }
`;
