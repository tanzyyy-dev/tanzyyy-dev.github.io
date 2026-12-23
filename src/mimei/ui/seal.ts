import { AXES, KOTO, MOE, NAGARE, TOKI, axisAngle, onAxis } from '../world/plan';
import { mulberry } from '../world/kit';
import type { Lang } from './text';

const FONT = "'Mimei Mincho', 'Hiragino Mincho ProN', 'Yu Mincho', serif";
const [W, H] = [1200, 1700];
const RED = '#c23a26';
const INK = '#1a1816';
const DIGITS = '〇一二三四五六七八九';

export interface SealContent {
  lang: Lang;
  title: string;
  poem: string[];
  points: number[];
  date: Date;
  record: string;
  /** Somebody small has walked over the sheet before the ink was dry. */
  paw?: boolean;
}

const layer = () => {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return { c, g: c.getContext('2d')! };
};

/** Worn places: ink and seal paste never cover the paper completely. */
function wear(g: CanvasRenderingContext2D, seed: number, amount: number) {
  const r = mulberry(seed);
  g.save();
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000 * amount; i++) {
    g.globalAlpha = 0.2 + r() * 0.6;
    const s = r() ** 5 * 5 + 0.5;
    g.beginPath();
    g.ellipse(r() * W, r() * H, s * (0.6 + r()), s * 0.6, r() * 3, 0, 7);
    g.fill();
  }
  g.restore();
}

function paper(g: CanvasRenderingContext2D) {
  const r = mulberry(88);
  g.fillStyle = '#f4efe4';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) {
    const [x, y, s] = [r() * W, r() * H, 60 + r() * 260];
    const m = g.createRadialGradient(x, y, 0, x, y, s);
    m.addColorStop(0, r() < 0.5 ? 'rgb(255 253 246 / 0.10)' : 'rgb(196 182 150 / 0.05)');
    m.addColorStop(1, 'rgb(255 255 255 / 0)');
    g.fillStyle = m;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  // Long fibres.
  g.lineWidth = 1;
  for (let i = 0; i < 420; i++) {
    let [x, y] = [r() * W, r() * H];
    let a = r() * 6.3;
    g.strokeStyle = r() < 0.6 ? 'rgb(150 132 96 / 0.13)' : 'rgb(255 255 255 / 0.5)';
    g.beginPath();
    g.moveTo(x, y);
    for (let q = 0; q < 6 + r() * 12; q++) {
      a += (r() - 0.5) * 0.7;
      x += Math.cos(a) * 9;
      y += Math.sin(a) * 9;
      g.lineTo(x, y);
    }
    g.stroke();
  }
}

/** The plan as a seal, with the visitor's own way cut into it. */
function plan(g: CanvasRenderingContext2D, cx: number, cy: number, radius: number, points: number[]) {
  const k = radius / 122;
  g.save();
  g.translate(cx, cy);
  g.scale(k, k);
  g.strokeStyle = g.fillStyle = RED;
  g.lineJoin = g.lineCap = 'round';
  const circle = (x: number, z: number, r: number, w: number) => {
    g.lineWidth = w;
    g.beginPath();
    g.arc(x, z, r, 0, 7);
    g.stroke();
  };
  circle(0, 0, 119, 4.6);
  circle(0, 0, 111.5, 1);
  circle(0, 0, 28, 1.8);
  circle(0, 0, 13, 1.2);
  const place = [103, 62, 64, 0, NAGARE.z, KOTO.z, MOE.z];
  for (let a = 0; a < AXES; a++) {
    const [x0, z0] = onAxis(a, 0, 28.6);
    const [x1, z1] = onAxis(a, 0, a === 3 ? TOKI.end : a ? place[a] - 12 : 97);
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(x0, z0);
    g.lineTo(x1, z1);
    g.stroke();
    // Megaliths between the axes.
    const b = axisAngle(a + 0.5);
    g.beginPath();
    g.moveTo(Math.sin(b - 0.085) * 35, Math.cos(b - 0.085) * 35);
    g.lineTo(Math.sin(b) * 21.5, Math.cos(b) * 21.5);
    g.lineTo(Math.sin(b + 0.085) * 35, Math.cos(b + 0.085) * 35);
    g.closePath();
    g.fill();
  }
  const [p1, p2, p4, p5, p6] = [1, 2, 4, 5, 6].map((a) => onAxis(a, 0, place[a]));
  circle(p1[0], p1[1], 9.4, 2.6);
  circle(p1[0], p1[1], 3.2, 1.2);
  const square = (p: number[], a: number, s: number) => {
    g.save();
    g.translate(p[0], p[1]);
    g.rotate(-axisAngle(a));
    g.lineWidth = 2.6;
    g.strokeRect(-s, -s, s * 2, s * 2);
    g.restore();
  };
  square(p2, 2, 10.5);
  for (let i = 0; i < 13; i++) {
    const z = 45 + i * 5;
    const w = 7 - i * 0.4;
    const [ax, az] = onAxis(3, -w, z);
    const [bx, bz] = onAxis(3, w, z);
    g.lineWidth = 1.3;
    g.beginPath();
    g.moveTo(ax, az);
    g.lineTo(bx, bz);
    g.stroke();
  }
  circle(p4[0], p4[1], 15.6, 2.6);
  for (const r of KOTO.radii) circle(p5[0], p5[1], r, 1.1);
  square(p6, 6, 11.4);
  circle(p6[0], p6[1], 4.4, 1.4);
  circle(0, 103, 5.6, 2.4);

  // The path is cleared of paste first, then drawn into the gap.
  const way = () => {
    g.beginPath();
    for (let i = 0; i < points.length; i += 3) {
      const jump = i === 0 || Math.hypot(points[i] - points[i - 3], points[i + 1] - points[i - 2]) > 7;
      if (jump) g.moveTo(points[i], points[i + 1]);
      else g.lineTo(points[i], points[i + 1]);
    }
    g.stroke();
  };
  g.globalCompositeOperation = 'destination-out';
  g.lineWidth = 2.4;
  way();
  g.globalCompositeOperation = 'source-over';
  g.lineWidth = 0.95;
  way();
  g.restore();
}

function column(g: CanvasRenderingContext2D, line: string, x: number, y: number, size: number, step = 1.12) {
  g.font = `${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  [...line].forEach((ch, i) => g.fillText(ch, x, y + (i + 0.5) * size * step));
}

/** One print of a small dog's paw. */
function paw(g: CanvasRenderingContext2D, x: number, y: number, size: number, turn: number) {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(size, size);
  g.beginPath();
  const blot = (cx: number, cy: number, rx: number, ry: number, tilt = 0) => {
    g.moveTo(cx, cy);
    g.ellipse(cx, cy, rx, ry, tilt, 0, 7);
  };
  // The pad: three lobes below, one above.
  blot(0, 0.20, 0.36, 0.30);
  blot(-0.27, 0.42, 0.22, 0.19, 0.5);
  blot(0.27, 0.42, 0.22, 0.19, -0.5);
  for (const side of [-1, 1]) {
    blot(side * 0.24, -0.52, 0.16, 0.25, side * 0.10);
    blot(side * 0.62, -0.16, 0.15, 0.23, side * 0.42);
  }
  g.fill();
  g.restore();
}

/** Numerals the way they are written in columns: 二十二, 二〇二六. */
const year = (n: number) => [...String(n)].map((d) => DIGITS[Number(d)]).join('');
const small = (n: number) => `${n > 19 ? DIGITS[Math.floor(n / 10)] : ''}${n > 9 ? '十' : ''}${n % 10 ? DIGITS[n % 10] : ''}`;

/** Paint the sheet and return it as an object URL. */
export async function drawSeal(o: SealContent): Promise<string | null> {
  await document.fonts?.load(`100px 'Mimei Mincho'`, o.title).catch(() => {});
  const page = layer();
  const red = layer();
  const ink = layer();
  paper(page.g);
  const ja = o.lang === 'ja';
  const cx = ja ? 694 : W / 2;
  const cy = ja ? 690 : 640;
  plan(red.g, cx, cy, ja ? 384 : 420, o.points);

  // The house seal: a square cut in the negative.
  const [sx, sy, ss] = ja ? [122, 1400, 132] : [W / 2 - 56, 1448, 112];
  red.g.fillStyle = RED;
  red.g.beginPath();
  red.g.roundRect(sx, sy, ss, ss, 9);
  red.g.fill();
  red.g.globalCompositeOperation = 'destination-out';
  red.g.lineWidth = 3;
  red.g.strokeRect(sx + 9, sy + 9, ss - 18, ss - 18);
  column(red.g, '未明', sx + ss / 2, sy + 11, (ss - 22) / 2.06, 1.03);
  red.g.globalCompositeOperation = 'source-over';
  wear(red.g, 5, 1);

  const g = ink.g;
  g.fillStyle = INK;
  if (ja) {
    column(g, o.title, cx, 300, 366, 1.06);
    const d = o.date;
    column(g, `${year(d.getFullYear())}年${small(d.getMonth() + 1)}月${small(d.getDate())}日`, W - 78, 210, 44, 1.22);
    if (o.poem.length === 5) {
      const [a, b] = [o.poem.slice(0, 3).join(''), o.poem.slice(3).join('')];
      column(g, a, 242, 210, 50, 1.2);
      column(g, b, 140, 400, 50, 1.2);
    }
  } else {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `250px ${FONT}`;
    g.fillText(o.title, cx, cy + 8);
    g.font = `38px ${FONT}`;
    g.fillText(o.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }), W / 2, 130);
    o.poem.forEach((line, i) => g.fillText(line, W / 2, 1140 + i * 58));
  }
  g.font = `30px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.globalAlpha = 0.82;
  g.fillText(o.record, W / 2, H - 84);
  g.globalAlpha = 1;
  if (o.paw) {
    g.globalAlpha = 0.86;
    paw(g, W - 176, H - 246, 72, 0.32);
    g.globalAlpha = 1;
  }
  wear(g, 9, 0.5);

  page.g.globalCompositeOperation = 'multiply';
  page.g.globalAlpha = 0.93;
  page.g.drawImage(red.c, 0, 0);
  page.g.globalAlpha = 0.95;
  page.g.drawImage(ink.c, 0, 0);
  const blob = await new Promise<Blob | null>((ok) => page.c.toBlob(ok, 'image/png'));
  return blob ? URL.createObjectURL(blob) : null;
}
