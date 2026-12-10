import type { Content } from '../../types';

export const melodiorama: Content = {
  slug: 'melodiorama',
  title: 'Melodiorama',
  category: 'contents',
  categoryLabel: { ja: 'インタラクティブWebアート', en: 'Interactive web art' },
  genre: { ja: 'Webアート・音楽映像', en: 'Web art / Musical animation' },
  homeFeature: 'new-release',
  availabilityStatus: 'active',
  devices: ['pc', 'tablet', 'smartphone'],
  summary: {
    ja: 'Music in motion. — 音楽が、動く彫刻になる。\n\n鉄球が奏でる螺旋のカリヨン、月夜の湖に広がる光の波紋、ろうそくで回るクリスマスピラミッド、光の妖精が奏でるグラスハープ。クラシックの名曲と独創的な演奏装置が一体となったWebアート作品。画面に触れるだけで、音と映像の世界が動き出します。訪れるたびにランダムで作品が選ばれ、お気に入りの作品はURLを保存していつでも鑑賞できます。',
    en: 'Music in motion. — Music becomes a moving sculpture.\n\nA spiral carillon played by falling steel balls, ripples of light on a moonlit lake, a candle-powered Christmas pyramid, and a glass harp played by luminous fairies. Melodiorama brings classical music and imaginative instruments together in a browser-based artwork. Touch the screen to set the world of sound and motion in motion. A work is selected at random when you visit without a work ID, and you can save its URL to return to it anytime.'
  },
  media: [{
    type: 'image',
    src: '/images/contents/melodiorama-demo.gif',
    alt: {
      ja: '螺旋のカリヨン、月夜の湖、ろうそくのピラミッド、グラスハープの4作品をつないだ演奏デモ',
      en: 'Animated demo of four works: Spiral Carillon, Lantern Lake, Candle Pyramid and Glass Reverie'
    }
  }],
  url: 'https://tanzyyy-dev.github.io/melodiorama/',
  repositoryUrl: 'https://github.com/tanzyyy-dev/melodiorama',
  releasedAt: '2026-12-10',
  updatedAt: '2026-12-10',
  version: '1.0.0',
  updateNotes: [
    { ja: 'Ver 1.0.0リリース（4作品収録）', en: 'Ver 1.0.0 released with four works' }
  ],
  notes: [
    { ja: 'Three.jsによるリアルタイム3D描画とWeb Audio APIによる音響合成。音楽のタイムラインに合わせて演奏装置が動きます。', en: 'Real-time 3D rendering with Three.js and sound synthesis with the Web Audio API. The instruments move in sync with the musical timeline.' },
    { ja: '外部の録音や映像素材を使用せず、ブラウザ内で音と映像を生成する静的Webアート作品。', en: 'A static web artwork that generates sound and visuals in the browser without external recordings or visual assets.' }
  ]
};
