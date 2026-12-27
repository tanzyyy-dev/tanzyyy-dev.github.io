import type { Looks, Trait } from '../beast/looks';
import type { Looks as MyLooks, Measure, Pad, Part, Trait as MyTrait } from '../wear/me';
import type { Mixer } from './ui';

export type Lang = 'ja' | 'en';

/** Once round with the dog. */
export interface RaceText {
  call: string;
  /** What one does there, for the sign over its lantern. */
  kind: string;
  work: WorkText;
  run: string;
  again: string;
  back: string;
  mouse: string;
  touch1: string;
  go: string;
  done: (time: string) => string;
  first: string;
  better: string;
  behind: (time: string) => string;
  place: string;
  best: (seconds: number) => string;
}

/** The room in which the dog is groomed and dressed. */
export interface DressText {
  call: string;
  /** What one does there, for the sign over its lantern. */
  kind: string;
  work: WorkText;
  dog: string;
  /** The visitor's own turn. */
  me: string;
  mine: string;
  twirl: string;
  /** The panel for the face, the way back from it, and what can be done there. */
  face: string;
  clothes: string;
  deck: string;
  undeck: string;
  shut: string;
  bare: string;
  first: string;
  /** Mixing a colour: three sliders, the colour itself, and the way back to the ready ones. */
  mixer: Mixer;
  /** The panel for the shape of the face, and the way back to the first one. */
  form: string;
  formless: string;
  /** Only the part that is being changed goes back, and how parts are chosen. */
  partless: string;
  shaping: string;
  my: { parts: Record<Part, string>; pads: Record<Pad, string>; measures: Record<Measure, string>; traits: Record<MyTrait, string>; kinds: { [K in MyTrait]: Record<MyLooks[K], string> } };
  back: string;
  done: string;
  trick: string;
  any: string;
  born: string;
  mouse: string;
  touch1: string;
  traits: Record<Trait, string>;
  kinds: { [K in Trait]: Record<Looks[K], string> };
  place: string;
  /** Its line in the plan. */
  now: (looks: Looks) => string;
  worn: (mine: MyLooks) => string;
}

/** One night of lanterns round the plaza. */
export interface ParadeText {
  call: string;
  /** What one does there, for the sign over its lantern. */
  kind: string;
  work: WorkText;
  move: string;
  touch1: string;
  watch: string;
  back: string;
  over: string;
  place: string;
  seen: (n: number) => string;
}

/** The meadow on which the dog runs as it likes. */
export interface RompText {
  call: string;
  /** What one does there, for the sign over its lantern. */
  kind: string;
  work: WorkText;
  mouse: string;
  touch1: string;
  watch: string;
  walk: string;
  toss: string;
  /** Kneeling down before the dog, what one can ask of it, and getting up again. */
  near: string;
  rise: string;
  mouse2: string;
  touch2: string;
  asks: Record<'paw' | 'paws' | 'sit' | 'lie' | 'spin' | 'speak' | 'howl', string>;
  good: string;
  back: string;
  place: string;
  seen: (n: number) => string;
}

/** Letters that have been spilled, and the poem they belong to. */
export interface WordsText {
  call: string;
  /** What one does there, for the sign over its lantern. */
  kind: string;
  work: WorkText;
  start: string;
  again: string;
  retry: string;
  back: string;
  mouse: string;
  touch1: string;
  /** The five lines of a poem, called out as they begin, each with something to know. */
  lines: [name: string, tip: string][];
  full: string;
  done: (n: number) => string;
  lost: (n: number) => string;
  first: string;
  better: string;
  behind: (n: number) => string;
  place: string;
  most: (n: number) => string;
}

/** The tree that grows while it is climbed. */
export interface ClimbText {
  call: string;
  /** What one does there, for the sign over its lantern. */
  kind: string;
  work: WorkText;
  start: string;
  again: string;
  back: string;
  keys: string;
  touch1: string;
  /** The six turns round the trunk, called out as they grow, each with something to know. */
  turns: [name: string, tip: string][];
  dew: (n: number) => string;
  done: (seconds: number, dew: number, all: number) => string;
  first: string;
  better: string;
  fuller: string;
  more: string;
  behind: (seconds: number) => string;
  place: string;
  best: (seconds: number, dew: number) => string;
}

/** The ring of stones in which the music lies. */
export interface SongText {
  call: string;
  /** What one does there, for the sign over its lantern. */
  kind: string;
  work: WorkText;
  /** In the order of the stones. */
  songs: WorkText[];
  play: string;
  stop: string;
  take: string;
  usual: string;
  taken: string;
  given: string;
  rest: string;
  move: string;
  back: string;
  place: string;
  heard: (n: number) => string;
}

export interface WorkText {
  title: string;
  /** Materials, as on a museum label. */
  media: string;
  how: string;
  returned: string;
}

/** What was asleep on the islet. */
/** The small dog dreams of having been large. */
export interface DreamText {
  sign: string;
  /** On the islet, for whoever comes near with the dog. */
  call: string;
  open: string;
  begins: string;
  work: WorkText;
  /** The beast has eaten the stars; a knot has given some of them back, and so many are still closed. */
  eaten: string;
  star: (left: number) => string;
  lost: string;
  waits: string;
  close: string;
  shape: string;
  done: (seconds: number, blows: number) => string;
  first: string;
  better: string;
  fewer: string;
  behind: (seconds: number) => string;
  place: string;
  best: (seconds: number, blows: number) => string;
}
export interface HuntText {
  sign: string;
  eyes: string;
  open: string;
  again: string;
  work: WorkText;
  eaten: string;
  mouse: string;
  touch: string;
  tired: string;
  /** The word that sets it off, and what to do about it. */
  tricks: Record<'paw' | 'paws' | 'fetch' | 'speak' | 'shake' | 'spin' | 'howl' | 'leap' | 'stay', [word: string, tip: string]>;
  bark: string;
  lost: string;
  waits: string;
  retry: string;
  close: string;
  sit: string;
  good: string;
  hungry: string;
  shown: string;
}

export interface Text {
  title: string;
  description: string;
  /** The lines under the title; they follow what has woken so far. */
  opening: (awake: number[], done: boolean) => string[];
  preparing: string;
  start: string;
  resume: string;
  afresh: string;
  sound: string;
  back: string;
  menu: string;
  close: string;
  plan: string;
  planNote: string;
  go: string;
  /** The button at a lantern on the plaza. */
  into: (place: string) => string;
  here: string;
  awake: string;
  asleep: string;
  settings: string;
  volume: string;
  quality: string;
  qualities: { auto: string; high: string; low: string };
  calm: string;
  other: string;
  restart: string;
  restartAsk: string;
  about: string;
  aboutText: string[];
  moving: string;
  moveMouse: string;
  moveTouch: string;
  /** Said once, after the first steps. */
  moreMouse: string;
  moreTouch: string;
  jump: string;
  touchKey: string;
  skip: string;
  works: Record<number, WorkText>;
  centre: WorkText;
  allAwake: string;
  toTable: string;
  finale: string;
  morning: string;
  figures: (n: number) => string;
  keepWalking: string;
  poemAgain: string;
  record: (steps: number, metres: number, minutes: number) => string;
  seal: string;
  sealNote: string;
  save: string;
  dog: string;
  hunt: HuntText;
  dream: DreamText;
  deep: DeepText;
  race: RaceText;
  song: SongText;
  dress: DressText;
  parade: ParadeText;
  romp: RompText;
  words: WordsText;
  climb: ClimbText;
  stele: string[];
  unsupported: string;
  /** Loading failed, or the device took the graphics away. */
  stopped: string;
  lost: string;
  reopen: string;
  /** What is offered when the graphics have failed, and the record of what happened. */
  aid: {
    fell: string; none: string; quit: string;
    light: string; still: string; walk: string; again: string; over: string;
    report: string; reportNote: string; copy: string; copied: string;
    ending: string; endings: { auto: string; gentle: string; still: string };
    /** The trial of a device that may not bear everything. */
    rest: string; trial: string; trialNote: string; trying: (item: string, n: number, of: number) => string; items: Record<string, string>; passed: string; partly: string; enter: string;
  };
  noScript: string;
  tanka: string[][];
}

/** Under the pool in the middle. */
export interface DeepText {
  call: string;
  jump: string;
  work: WorkText;
  halls: WorkText[];
  whale: WorkText;
  left: (n: number) => string;
  heard: string;
  up: string;
  ride: string;
  letGo: string;
  /** Its line in the plan. */
  place: string;
  met: (n: number) => string;
}

/** Minutes only when there are any. */
const spell = (t: number, en = false) => {
  const s = Math.round(t * 10) / 10;
  const m = Math.floor(s / 60);
  const rest = (s % 60).toFixed(1);
  return en ? `${m ? `${m} min ` : ''}${rest} s` : `${m ? `${m}分` : ''}${rest}秒`;
};

const ja: Text = {
  title: '未明',
  description: '夜明け前にだけ開いている美術館。歩いて、触れて、聴いて、世界にひとつずつ性質を取り戻していく、ブラウザの中の空間作品。',
  opening: (awake, done) => [
    done ? 'ここでは、もう夜が明けている。' : awake.length ? 'ここは、目を覚ましかけている。' : 'ここでは、まだ何も始まっていない。',
    `${awake.includes(1) ? '音は響き' : '音は響かず'}、${awake.includes(4) ? '水は流れ' : '水は揺れず'}、`,
    awake.includes(2) ? '色は光の中で目を開けた。' : '色は白の中に眠っている。',
    done ? 'あなたが触れたから。' : awake.length ? 'あなたが触れたところから。' : 'あなたが触れるまで。',
  ],
  preparing: '準備しています',
  start: '歩きはじめる',
  resume: 'つづきを歩く',
  afresh: 'はじめから歩く',
  sound: '音が鳴ります。ヘッドホンがおすすめです。',
  back: 'ポートフォリオへ戻る',
  menu: '見取り図',
  close: '閉じる',
  plan: '見取り図',
  planNote: '場所を選ぶと、その入口まで移動します。',
  go: '入口へ移動',
  into: (place) => `「${place}」へ行く`,
  here: '現在地',
  awake: '目覚めている',
  asleep: '眠っている',
  settings: '設定',
  volume: '音量',
  quality: '画質',
  qualities: { auto: '自動', high: '高い', low: '軽い' },
  calm: '画面の動きを控えめにする',
  other: 'English',
  restart: 'はじめから歩き直す',
  restartAsk: 'ここまでの足跡を消して、最初の岸辺に戻りますか。',
  about: 'この場所について',
  aboutText: [
    '「未明」は、このブラウザの中だけにある美術館です。作品も建物も光も音楽も、この場所のために作りました。',
    '歩いた道と目覚めた作品は、この端末にだけ保存されます。',
  ],
  moving: '歩きかた',
  moveMouse: 'W A S D か矢印キーで歩く。ドラッグで上下左右を見回す。床をクリックすると、そこまで歩く。',
  moveTouch: '左下をなぞって歩く。ほかの場所をなぞって見回す。床に触れると、そこまで歩く。',
  moreMouse: 'Shift を押しながら歩くと走る。スペースキーで跳ぶ。',
  moreTouch: '左下の輪の外まで引くと走る。右下の丸を押すと跳ぶ。',
  jump: '跳ぶ',
  touchKey: '作品にはそのまま触れられます。マウスの代わりに、E キーか Enter キーを押しつづけても触れられます。',
  skip: '画面に触れると先へ進みます',
  works: {
    1: { title: '砂は聴いている', media: '石の板、砂、触れた音', how: '向こうに浮かぶ形になるように、板に触れつづける。中心から離れるほど形は細かく、向きが変われば模様も変わる。', returned: '響きが戻った。' },
    2: { title: '白をほどく', media: '六つのガラス、ひとすじの光', how: 'ガラスの柱をつまんで回す。白い光がほどけて、床と壁に広がる。', returned: '色が戻った。' },
    3: { title: '一歩ぶんの時間', media: '三十七の振り子、あなたの歩み', how: '歩けば時間が進み、引き返せば時間も戻る。いちばん奥まで歩く。', returned: '時間が戻った。' },
    4: { title: '眠る海を踏む', media: '浅い水、夜光虫、足', how: '水に入って歩く。水面をなぞっても、光は目を覚ます。', returned: '流れが戻った。' },
    5: { title: '三十一文字の庭', media: '石の門、五つの句、声', how: '外の輪から内へ、門をひとつずつ選んでくぐる。くぐった門の句が、一首の歌になる。', returned: '言葉が戻った。' },
    6: { title: '灯を追う木', media: '種、土、あなたの灯', how: '灯を動かすと、木はその方へ枝を伸ばす。まわりを歩くと、奥にも伸ばせる。', returned: 'いのちが戻った。' },
  },
  centre: { title: 'あなた', media: 'ここまで歩いた道', how: '線はあなたの足跡。高さは時間。なぞると、その時のあなたが見える。', returned: '' },
  allAwake: '環には、まだひとつぶんの隙間がある。',
  toTable: '中央の石の卓へ。',
  finale: '最後のひとつは、あなた。',
  morning: 'おはよう',
  figures: (n) => (n > 0 ? `砂が形になった。あと${n}つ。` : ''),
  keepWalking: '時間は、あなたが歩いた分だけ進む。',
  poemAgain: '外へ出て別の門をくぐると、別の歌になる。',
  record: (s, m, t) => `${s.toLocaleString('ja-JP')}歩、${m.toLocaleString('ja-JP')}メートル、${t}分。`,
  seal: '朱印を受け取る',
  sealNote: 'あなたの足跡と歌を押した、一枚の朱印です。画像として保存できます。',
  save: '画像を保存',
  dog: 'よく眠っている。',
  hunt: {
    sign: '封',
    eyes: '目が、開いている。',
    open: '封を解く',
    again: 'もう一度あそぶ',
    work: { title: '朝を食べる犬', media: '黒い石、呑まれた朝日、空腹', how: '光る結び目に灯を投げて、六つともほどく。', returned: '' },
    eaten: '朝が、食べられた。',
    mouse: 'クリックか E キーで灯を投げる。押しつづけてもよい。Shift で走り、スペースキーで跳ぶ。',
    touch: '右側に触れると灯を投げる。左下の輪の外まで引くと走り、右下の丸で跳ぶ。',
    tired: '息が切れている。灯を投げるなら、いま。',
    tricks: {
      paw: ['お手', '影から離れ、来る波を跳び越える。'],
      paws: ['おかわり', '波は、二つ来る。'],
      fetch: ['とってこい', '走ってくる道から出る。'],
      speak: ['ほえろ', '声が落ちてくる所に立たない。'],
      shake: ['ぶるぶる', '光る輪のない所へ。'],
      spin: ['まわれ', '走って離れる。'],
      howl: ['うたって', '波が届くたびに跳ぶ。'],
      leap: ['とんで', '影が止まったら、走って離れ、波を跳ぶ。'],
      stay: ['まて', '白い輪の中にいる。輪が歩いたら、いっしょに。'],
    },
    bark: 'ワン！',
    lost: '灯が、消えた。',
    waits: '魔物は、待っている。',
    retry: 'もう一度',
    close: '封を戻す',
    sit: 'おすわり',
    good: 'よし',
    hungry: 'お腹が、空いていただけだった。',
    shown: '知っている芸を、ぜんぶ見せてくれた。',
  },
  dream: {
    sign: '夢',
    call: '空いた台座が、まだ温かい。',
    open: '夢に入る',
    begins: '犬が、大きかったころの夢を見る。',
    work: { title: '星を食べる夢', media: '黒い石、呑まれた星、三つの灯', how: '芸は、つづけて来る。息が切れたら、結び目へ灯を。', returned: '' },
    eaten: '夢の空に、星がない。',
    star: (n) => `星が、空へ帰っていく。あと${n}つ。`,
    lost: '灯が消えて、犬が寝返りをうった。',
    waits: '夢は、まだ続いている。',
    close: '目を覚ます',
    shape: '犬のかたちに、星がならんだ。',
    done: (t, n) => `夢の長さは、${spell(t)}。${n ? `灯は、${n}度消えた。` : '灯は、一度も消えなかった。'}`,
    first: '犬が、まだ少し眠そうにしている。',
    better: 'いままでで、いちばん短い夢だった。',
    fewer: 'いままでで、いちばん灯を守れた。',
    behind: (t) => `いちばん短い夢より、${spell(t)}長かった。`,
    place: '星を食べる夢',
    best: (t, n) => `最短 ${spell(t)}・消えた灯 ${n}`,
  },
  deep: {
    call: '池の底で、まだ夜が光っている。',
    jump: '中央の水へ、跳び込む。',
    work: { title: '夜の沈むところ', media: '水、古い柱、小さな光', how: '朝が来ると、夜はここへ降りてくる。灯の並ぶ先に、三つの間がある。跳びつづけると、泳いで昇れる。', returned: '' },
    halls: [
      { title: '海月の返事', media: '海月、ふれた手、音', how: '海月に触れると、灯って鳴る。五つに触れると、みんなが応える。', returned: '海月が、応えた。' },
      { title: 'ひとつの群れ', media: '銀の魚、静けさ', how: '歩けば、道をあける。立ち止まって待つと、あなたのまわりへ集まってくる。', returned: '群れが、あなたを覚えた。' },
      { title: '光の草原', media: 'うみえら、砂、ゆっくりした足', how: 'ゆっくり歩いたところから、灯っていく。走ると、砂へ隠れてしまう。', returned: '草原が、灯った。' },
    ],
    whale: { title: '夜をまとう鯨', media: 'あなたの足跡、七つの星', how: '体の星は、あなたが美術館を歩いた道。低く来たときに泳いで近づくと、背に乗れる。', returned: '' },
    left: (n) => `あと${n}つの間が、待っている。`,
    heard: '遠くで、大きなものが聴いていた。',
    up: '水の上へ戻る',
    ride: '背に乗る',
    letGo: '跳ぶと、背を離れる。',
    place: '夜の沈むところ',
    met: (n) => `出会い ${n}／4`,
  },
  race: {
    call: '時の灯籠が、まだ夜を覚えている。',
    kind: '犬と走るレース',
    work: { title: '夜明けまでの一周', media: '十二の門、犬、海の上の夜', how: '犬を走らせて、十二の門をくぐる。ひとつくぐるたびに、朝が近づく。', returned: '' },
    run: '走る',
    again: 'もう一度走る',
    back: '美術館へ戻る',
    mouse: '左右のキーでよけて、スペースキーで跳ぶ。下のキーで、ゆっくり走る。',
    touch1: '左の指で左右によけて、右の指で跳ぶ。',
    go: 'はしれ',
    done: (t) => `${t}秒で、夜が明けた。`,
    first: '次は、今の走りが光になって、一緒に走る。',
    better: 'いちばん早い朝になった。',
    behind: (t) => `いちばん早い朝まで、あと${t}秒。`,
    place: '夜明けまでの一周',
    best: (s) => `最速 ${s.toFixed(1)}秒`,
  },
  song: {
    call: '響きの灯籠が、聴いた音を覚えている。',
    kind: '音楽を聴く',
    work: { title: '曲の眠る環', media: '十三の石、海、あなたの聴いた音', how: '石のそばで耳を寄せると、眠っていた曲が目を覚ます。', returned: '' },
    songs: [
      { title: '六つの夜', media: '六つの作品が、ひとつずつ返した音', how: '足もとの六つの灯をくぐると、その音が抜けたり、戻ったりする。', returned: '' },
      { title: '夜の明けるまで', media: '環が閉じて、朝が来るまで', how: '', returned: '' },
      { title: '朝', media: 'だれもいない広場', how: '', returned: '' },
      { title: '小さな足音', media: '犬がついて来た日', how: '', returned: '' },
      { title: '石の太鼓', media: '目を覚ました、大きなもの', how: '', returned: '' },
      { title: '石の踊り', media: 'お腹を空かせた、大きなもの', how: '', returned: '' },
      { title: '夜の沈むところ', media: '池の底、海月と鯨', how: '', returned: '' },
      { title: '夜明けまでの一周', media: '十二の門、走る犬', how: '', returned: '' },
      { title: '灯の行列', media: '海から来て、空へ帰る灯', how: '', returned: '' },
      { title: '散らし書き', media: '墨の海、ほどけていく文字', how: '', returned: '' },
      { title: '天つ梢', media: '伸びる木、先を行く犬', how: '', returned: '' },
      { title: '星を食べる夢', media: '太鼓、走る弦、眠る犬', how: '', returned: '' },
      { title: '朝の原っぱ', media: '草、風、放たれた犬', how: '', returned: '' },
    ],
    play: '耳を寄せる',
    stop: '眠らせる',
    take: '美術館の朝にも流す',
    usual: 'いつもの朝に戻す',
    taken: '美術館の朝に、この曲が流れる。',
    given: '美術館は、いつもの朝に戻る。',
    rest: '海を眺めて聴く',
    move: '動くと、ここへ戻る。曲は次々に替わっていく。',
    back: '美術館へ戻る',
    place: '曲の眠る環',
    heard: (n) => `聴いた曲 ${n}／12`,
  },
  dress: {
    call: '彩の灯籠に、布の色が映っている。',
    kind: '着替えと化粧、犬の身支度',
    work: { title: '水鏡の支度部屋', media: '立っている水、七枚の布、朝の風', how: '石の台のそばで、自分と犬の身支度ができる。選んだ姿は、どこへ行ってもそのまま。', returned: '' },
    dog: '犬の身支度',
    me: '自分の身支度',
    mine: '自分の身支度',
    twirl: 'まわる',
    face: '化粧',
    clothes: '服と髪',
    deck: '眼鏡と飾り',
    undeck: 'すべて外す',
    shut: '目を閉じる',
    bare: '素顔',
    first: 'もとの姿',
    mixer: { hue: '色合い', depth: '鮮やかさ', light: '明るさ', pick: '色を選ぶ', back: '色見本' },
    form: '顔立ち',
    formless: 'もとの顔立ち',
    partless: 'ここだけ戻す',
    shaping: '顔に触れると、その部分を変えられる。',
    my: {
      parts: { outline: '輪郭', brow: '眉', eye: '目', nose: '鼻', mouth: '口' },
      pads: { whole: '全体', cheek: '頬', jaw: 'えら', chin: 'あご', place: '位置', size: '大きさ' },
      measures: {
        wide: '幅', long: '長さ', cheek: 'ふくらみ', cheekY: '高さ', jaw: '張り', jawY: '高さ', point: '幅', chin: '長さ',
        browX: '間隔', browY: '高さ', browLong: '長さ', browThick: '太さ', browArch: '山', browTilt: '傾き',
        eyeX: '間隔', eyeY: '高さ', eyeWide: '横幅', eyeOpen: '縦幅', eyeSize: '全体の大きさ', eyeTilt: '傾き',
        noseX: '左右', noseLong: '高さ', noseWide: '横幅', noseTall: '縦幅', noseZ: '鼻の高さ', bridge: '鼻筋', noseUp: '鼻先の向き',
        mouthX: '左右', mouthY: '高さ', mouthWide: '横幅', lips: '厚み', lipTop: '上唇と下唇', corner: '口角', mouthZ: '前後',
      },
      traits: { wear: '服', dye: '服の色', hair: '髪型', tint: '髪の色', base: '肌', lips: '紅', eyes: '目元', brows: '眉', lashes: 'まつ毛', cheeks: '頬', mark: '文様', mood: '表情', lens: '瞳', specs: '眼鏡', rim: '枠の色', glass: 'レンズの色', ring: '耳飾り', pin: '髪飾り', gem: '飾りの色' },
      kinds: {
        wear: { cloak: 'いつもの外套', down: 'フードを下ろす', robe: '長衣', haori: '羽織と袴', dress: 'ドレス' },
        dye: { night: '夜', indigo: '藍', madder: '茜', turmeric: '鬱金', pine: '松葉', wisteria: '藤', ink: '墨', plain: '生成り', mixed: '色を作る' },
        hair: { own: '長い髪', bob: 'ボブ', short: '短い髪', up: '結い髪', braid: '三つ編み', fringe: '前髪ロング', wisp: '薄い前髪', swept: '流し前髪', wave: '波打つ髪', tail: 'ひとつ結び' },
        tint: { black: '黒', chestnut: '栗色', flax: '亜麻色', ash: '灰', indigo: '藍', mixed: '色を作る' },
        base: { bare: '素肌', even: '整え肌', dewy: '艶肌', porcelain: '白磁', petal: '桜肌', honey: '蜂蜜', amber: '琥珀', umber: '栗皮', mixed: '色を作る' },
        lips: { bare: 'なし', cherry: '桜', red: '紅', grape: '葡萄', beetle: '玉虫', coral: '珊瑚', rose: '薔薇', nude: '肌色', mixed: '色を作る' },
        eyes: { bare: 'なし', wisteria: '藤', vermilion: '朱', gold: '金', ink: '墨', petal: '花びら', smoke: '煙', celadon: '青磁', mixed: '色を作る' },
        brows: { own: '自然', straight: '平行', arch: '弓なり', thick: '太め', thin: '細め', droop: '下がり', sharp: '上がり', court: '麿眉' },
        lashes: { own: '自然', long: '長め', full: '濃いめ', cat: '目尻長め', tuft: '束', doll: '人形', snow: '雪' },
        cheeks: { bare: 'なし', peach: '桃', evening: '夕映え', freckles: 'そばかす', tipsy: 'ほろ酔い', glow: '真珠', mixed: '色を作る' },
        mark: { none: 'なし', blossom: '花', moon: '月', ring: '環', stars: '星', waves: '波', mole: '泣きぼくろ' },
        mood: { calm: '自然', smile: '微笑み', laugh: '笑顔', wink: '片目', wonder: '驚き', wistful: '憂い', sulk: 'すねる', drowsy: 'まどろみ' },
        lens: { own: '裸眼', large: '黒目がち', hazel: 'はしばみ', chestnut: '栗', mist: '霧', moss: '苔', water: '水', violet: '菫', gold: '金', dawn: '未明', mixed: '色を作る' },
        specs: { none: 'なし', round: '丸眼鏡', large: '大きな丸', square: '四角', half: '半縁', cat: '猫の目', drop: '飛行士', single: '片眼鏡' },
        rim: { gold: '金', silver: '銀', black: '黒', shell: 'べっ甲', red: '赤', ivory: '象牙', mixed: '色を作る' },
        glass: { clear: '透明', smoke: '黒', umber: '茶', rose: '薔薇', sea: '海', dusk: '宵', mixed: '色を作る' },
        ring: { none: 'なし', pearl: '真珠', stone: '石', hoop: '輪', drop: '雫', moon: '三日月', bell: '鈴', tassel: '房' },
        pin: { none: 'なし', blossom: '花', stars: '星', comb: '櫛', ribbon: 'リボン', band: 'カチューシャ' },
        gem: { pearl: '真珠', gold: '金', silver: '銀', coral: '珊瑚', jade: '翡翠', lapis: '瑠璃', mixed: '色を作る' },
      },
    },
    back: '美術館へ戻る',
    done: 'できあがり',
    trick: '芸を見る',
    any: 'おまかせ',
    born: 'もとの姿',
    mouse: 'ドラッグか左右のキーで、まわりを見る。',
    touch1: 'なぞると、まわりを見られる。',
    traits: { ears: '耳', cut: '毛の形', coat: '毛の色', wear: '服', dye: '服の色' },
    kinds: {
      ears: { fold: '折れ耳', prick: '立ち耳', drop: '垂れ耳' },
      cut: { plain: 'いつもの', show: '晴れ姿', teddy: 'まんまる', summer: '夏刈り', long: '伸びほうだい' },
      coat: { pepper: '胡椒と塩', black: '黒', silver: '黒と銀', white: '白' },
      wear: { none: 'なし', scarf: '首巻き', cape: '外套', hanten: '半纏', rain: '雨合羽' },
      dye: { indigo: '藍', madder: '茜', turmeric: '鬱金', pine: '松葉', wisteria: '藤', ink: '墨', plain: '生成り', mixed: '色を作る' },
    },
    place: '水鏡の支度部屋',
    now: (l) => `${ja.dress.kinds.cut[l.cut]}・${l.wear === 'none' ? ja.dress.kinds.ears[l.ears] : ja.dress.kinds.wear[l.wear]}`,
    worn: (m) => `${m.wear === 'down' ? '外套' : ja.dress.my.kinds.wear[m.wear]}・${ja.dress.my.kinds.hair[m.hair]}`,
  },
  parade: {
    call: '流れの灯籠に、小さな灯が集まっている。',
    kind: '夜のパレードを見る',
    work: { title: '灯の行列', media: '和紙、竹、海から来た灯', how: 'ひと晩だけ、美術館に夜が帰ってくる。', returned: '' },
    move: '動くと、行列のそばを歩ける。',
    touch1: '小さな灯に近づくと、空へ放せる。',
    watch: '眺める',
    back: '朝へ戻る',
    over: '灯は空へ帰り、朝になった。',
    place: '灯の行列',
    seen: (n) => `見送った夜 ${n}`,
  },
  romp: {
    call: '七つめの灯籠から、草の匂いがする。',
    kind: 'ドッグランで犬を眺める',
    work: { title: '朝の原っぱ', media: '草、風、砂、放たれた犬', how: '犬を放して、気ままに遊ぶところを眺める。', returned: '' },
    mouse: 'ドラッグで見まわす。草の上をクリックすると光の玉を投げ、犬をクリックすると呼べる。',
    touch1: 'なぞって見まわす。草に触れると光の玉を投げ、犬に触れると呼べる。',
    watch: '眺める',
    walk: '歩く',
    toss: '光を投げる',
    near: 'ふれあう',
    rise: '立つ',
    mouse2: '犬をドラッグすると撫でられる。ほかの所をドラッグすると見まわす。',
    touch2: '犬をなぞると撫でられる。ほかの所をなぞると見まわす。',
    asks: { paw: 'お手', paws: 'おかわり', sit: 'おすわり', lie: 'ふせ', spin: 'まわれ', speak: 'ほえろ', howl: 'うたって' },
    good: 'いい子。',
    back: '美術館へ戻る',
    place: '朝の原っぱ',
    seen: (n) => `犬を放した朝 ${n}`,
  },
  words: {
    call: '言の灯籠から、文字がこぼれている。',
    kind: '文字の群れとたたかう',
    work: { title: '散らし書き', media: 'こぼれた文字、墨、三十一の音', how: '灯を投げて、散らばった文字をほどく。五つの句がそろうと、一首の歌になる。', returned: '' },
    start: '歌をほどく',
    again: 'もう一首',
    retry: 'もう一度',
    back: '美術館へ戻る',
    mouse: '押したままで、灯を投げつづける。スペースキーで跳び、Shiftキーで走る。',
    touch1: '左の指で歩き、右の指で画面を押さえて灯を投げる。',
    lines: [
      ['初句', '赤く光った文字は、跳びかかってくる。'],
      ['二句', '赤い道が見えたら、よけるか、跳び越える。'],
      ['三句', '大きな文字を崩すと、まわりもほどける。'],
      ['四句', '囲まれたら、跳んで散らす。'],
      ['結句', '夜が明けるまで、あと少し。'],
    ],
    full: '三十一の文字がそろった。跳ぶと、歌が広がる。',
    done: (n) => `${n}の文字がほどけて、一首になった。`,
    lost: (n) => `歌は途中で散った。ほどいた文字は、${n}。`,
    first: '石に残ったのは、あなたがほどいた歌。',
    better: 'いままでで、いちばん多くほどいた。',
    behind: (n) => `いちばん多い歌まで、あと${n}文字。`,
    place: '散らし書き',
    most: (n) => `最多 ${n}文字`,
  },
  climb: {
    call: '萌の灯籠に、小さな芽が出ている。',
    kind: '木登りに挑む',
    work: { title: '天つ梢', media: '伸びる木、露、朝', how: '登るほどに、木が伸びる。先を行く犬を追って、いちばん上まで。', returned: '' },
    start: '木に登る',
    again: 'もう一度登る',
    back: '美術館へ戻る',
    keys: 'スペースキーで跳ぶ。木は右へ、右へと巻いて伸びる。Shiftキーで走る。',
    touch1: '左の指で歩き、右下の丸で跳ぶ。木は右へ、右へと巻いて伸びる。',
    turns: [
      ['枝', '足もとの光の輪が、降りるところ。'],
      ['葉', '葉は長く支えてくれない。震えたら、次へ。'],
      ['綿毛', '近づいてくるのを待って、跳ぶ。'],
      ['蕾', '蕾は、高く跳ね上げてくれる。'],
      ['風', '遠い枝へは、風が吹いたら跳ぶ。'],
      ['梢', 'これまでのすべてで、空の近くへ。'],
    ],
    dew: (n) => `露 ${n}`,
    done: (t, n, all) => `いちばん上まで、${spell(t)}。集めた露は、${all}のうち${n}。`,
    first: '露を吸ったぶんだけ、花がひらいた。',
    better: 'いままでで、いちばん早い。',
    fuller: 'いままでで、いちばん多く咲いた。',
    more: '露をもっと集めると、花はもっと咲く。',
    behind: (t) => `いちばん早い朝まで、あと${spell(t)}。`,
    place: '天つ梢',
    best: (t, n) => `最速 ${spell(t)}・露 ${n}`,
  },
  stele: ['夜明け前だけ', 'ここは', '開いている'],
  unsupported: 'この場所を開くには WebGL 2 に対応したブラウザが必要です。',
  stopped: '読み込みが途中で止まりました。',
  lost: '画面が途切れました。ここまでの足跡は残っています。',
  reopen: '開き直す',
  aid: {
    fell: '前に開いたとき、画面が途切れました。ここまでの足跡は残っています。',
    none: '今は、この場所を立体で表示できません。ここまでの足跡は残っています。',
    quit: '画面の乱れが残っているときは、ブラウザを一度終了してから開いてください。',
    light: '軽い表示で開く', still: '終幕を絵で見る', walk: '朝を歩く', again: 'もう一度開く', over: '夜が明けました。',
    report: '動作の記録', reportNote: '不具合を調べるための記録です。この端末の中だけに残ります。', copy: 'コピーする', copied: 'コピーしました',
    ending: '終幕の見せ方', endings: { auto: '自動', gentle: '立体', still: '絵' },
    rest: '続きを歩く前に、ブラウザを一度終了してください。',
    trial: 'この端末で試す', trialNote: 'この端末では、顔、鳥、服、手を、試験に通るまで立体で描きません。試すと、ブラウザ全体の表示が乱れることがあります。始める前に、ほかのページで入力中のものを保存してください。',
    trying: (item, n, of) => `${item}を描いています(${n}/${of})`,
    items: { birds: '鳥', face: '顔', looks: '服と髪', body: '手とひざ', skin: '肌', hair: '髪', eyes: '目', lashes: 'まつげ', mouth: '口', hood: '頭巾' },
    passed: 'すべて描けました。次からは立体で見られます。', partly: '描けないものがありました。それは、これからも立体では描きません。', enter: '美術館を開く',
  },
  noScript: 'この場所を歩くには JavaScript を有効にしてください。',
  tanka: [
    ['水底に', '暁に', '掌に', '石の上に', '遠空に', '眠る間に', '眼裏に'],
    ['千年待ちし', '誰か忘れし', '風の置きたる', 'いまだ名のなき', '降りつもりたる', 'かすかに揺れる', '生まれるまえの'],
    ['星あかり', '砂の音', '歌ひとつ', '波の跡', '鳥の影', '夢の骨', '時の種'],
    ['踏めばこぼれて', '触れればひらき', '歩めば遠く', '振り向くたびに', 'わたしのなかで', 'だれも知らずに', '息をするたび'],
    ['夜がほどける', 'いま明けてゆく', '海へ還りぬ', '光にかわる', 'わが名を呼べり', 'しずかに満ちる', 'また灯りだす'],
  ],
};

const en: Text = {
  title: 'Mimei',
  description: 'A museum that is open only before dawn. Walk, touch and listen, and give the world back its properties one at a time: a spatial work inside your browser.',
  opening: (awake, done) => [
    done ? 'Here the night is over.' : awake.length ? 'This place is beginning to wake.' : 'Nothing here has begun yet.',
    `Sound ${awake.includes(1) ? 'echoes' : 'does not echo'}, water ${awake.includes(4) ? 'flows' : 'does not stir'},`,
    awake.includes(2) ? 'colour has opened its eyes.' : 'colour is asleep inside white.',
    done ? 'Because you touched it.' : awake.length ? 'Wherever you have touched it.' : 'Until you touch it.',
  ],
  preparing: 'Preparing',
  start: 'Start walking',
  resume: 'Continue your walk',
  afresh: 'Begin again',
  sound: 'This place has sound. Headphones are recommended.',
  back: 'Back to the portfolio',
  menu: 'Plan',
  close: 'Close',
  plan: 'Plan',
  planNote: 'Choose a place to be taken to its entrance.',
  go: 'Go to the entrance',
  into: (place) => `Go to “${place}”`,
  here: 'You are here',
  awake: 'Awake',
  asleep: 'Asleep',
  settings: 'Settings',
  volume: 'Volume',
  quality: 'Picture quality',
  qualities: { auto: 'Automatic', high: 'High', low: 'Light' },
  calm: 'Keep camera movement gentle',
  other: '日本語',
  restart: 'Start over from the shore',
  restartAsk: 'Erase the path you have walked and return to the first shore?',
  about: 'About this place',
  aboutText: [
    'Mimei (“before daybreak”) is a museum that exists only in this browser. Its works, buildings, light and music were all made for this place.',
    'The path you walk and the works you wake are stored on this device only.',
  ],
  moving: 'Getting around',
  moveMouse: 'Walk with W A S D or the arrow keys. Drag to look around, up and down. Click the ground to walk there.',
  moveTouch: 'Slide in the lower left to walk. Slide anywhere else to look around. Tap the ground to walk there.',
  moreMouse: 'Hold Shift while walking to run. Press the space bar to jump.',
  moreTouch: 'Pull beyond the ring in the lower left to run. Press the circle in the lower right to jump.',
  jump: 'Jump',
  touchKey: 'Touch the works directly with the mouse, or hold the E key or Enter instead.',
  skip: 'Touch the screen to move on',
  works: {
    1: { title: 'The Sand Is Listening', media: 'Stone plate, sand, the sound of touch', how: 'Keep touching the plate until the sand takes the shape that floats beyond it. Farther from the centre the shape grows finer; another direction gives another pattern.', returned: 'Echo has returned.' },
    2: { title: 'Unravelling White', media: 'Six pieces of glass, one ray of light', how: 'Take hold of a glass pillar and turn it. White light comes undone across the floor and walls.', returned: 'Colour has returned.' },
    3: { title: 'The Length of One Step', media: 'Thirty-seven pendulums, your walking', how: 'Walk and time moves on. Turn back and so does time. Walk to the far end.', returned: 'Time has returned.' },
    4: { title: 'Walking on a Sleeping Sea', media: 'Shallow water, sea sparkle, feet', how: 'Step into the water and walk. Stroking the surface wakes the light too.', returned: 'Flow has returned.' },
    5: { title: 'The Garden of Thirty-One Sounds', media: 'Stone gates, five phrases, a voice', how: 'From the outer ring to the inner, choose one gate at a time. The phrases of the gates you pass become a poem.', returned: 'Words have returned.' },
    6: { title: 'The Tree That Follows the Light', media: 'Seed, soil, your light', how: 'Move your light and the tree grows toward it. Walk around it to reach the far side.', returned: 'Life has returned.' },
  },
  centre: { title: 'You', media: 'The path walked so far', how: 'The line is your path. Its height is time. Slide along it to see yourself at that moment.', returned: '' },
  allAwake: 'There is still one gap in the ring.',
  toTable: 'Go to the stone table at the centre.',
  finale: 'The last one is you.',
  morning: 'Good morning',
  figures: (n) => (n > 0 ? `The sand has taken shape. ${n} more to go.` : ''),
  keepWalking: 'Time moves exactly as far as you walk.',
  poemAgain: 'Go back out and take other gates for another poem.',
  record: (s, m, t) => `${s.toLocaleString('en')} steps, ${m.toLocaleString('en')} metres, ${t} ${t === 1 ? 'minute' : 'minutes'}.`,
  seal: 'Receive your seal',
  sealNote: 'A temple-style seal made from your path and your poem. You can keep it as a picture.',
  save: 'Save the picture',
  dog: 'Fast asleep.',
  hunt: {
    sign: 'SEALED',
    eyes: 'Its eyes are open.',
    open: 'Break the seal',
    again: 'Play again',
    work: { title: 'The Dog That Ate the Morning', media: 'Black stone, a swallowed sun, hunger', how: 'Throw light at the glowing knots. Undo all six.', returned: '' },
    eaten: 'The morning has been eaten.',
    mouse: 'Click or press E to throw your light, and hold to keep throwing. Shift runs, the space bar jumps.',
    touch: 'Touch the right side to throw your light. Pull beyond the ring in the lower left to run, and press the circle in the lower right to jump.',
    tired: 'It is out of breath. Throw your light now.',
    tricks: {
      paw: ['Shake hands', 'Step out of its shadow, then jump the wave.'],
      paws: ['Other paw', 'Two waves are coming.'],
      fetch: ['Fetch', 'Get off the track it will run along.'],
      speak: ['Speak', 'Do not stand where its voice comes down.'],
      shake: ['Shake it off', 'Go where there are no glowing rings.'],
      spin: ['Spin', 'Run away from it.'],
      howl: ['Sing', 'Jump whenever a wave reaches you.'],
      leap: ['Up', 'Run when its shadow stops, then jump.'],
      stay: ['Stay', 'Keep inside the white ring. If it walks, walk with it.'],
    },
    bark: 'WOOF',
    lost: 'Your light has gone out.',
    waits: 'The beast is waiting.',
    retry: 'Once more',
    close: 'Put the seal back',
    sit: 'Sit',
    good: 'Good dog',
    hungry: 'It was only hungry.',
    shown: 'It showed you every trick it knew.',
  },
  dream: {
    sign: 'DREAM',
    call: 'The empty plinth is still warm.',
    open: 'Enter the dream',
    begins: 'The dog dreams of the time when it was large.',
    work: { title: 'A Dream of Eating Stars', media: 'Black stone, swallowed stars, three flames', how: 'Its tricks come one after another. When it is out of breath, throw your light at the knot.', returned: '' },
    eaten: 'There are no stars in this dream.',
    star: (n) => `Stars are going home. ${n} more ${n === 1 ? 'knot' : 'knots'}.`,
    lost: 'Your light went out, and the dog turned over in its sleep.',
    waits: 'The dream goes on.',
    close: 'Wake up',
    shape: 'The stars have settled in the shape of a dog.',
    done: (t, n) => `The dream lasted ${spell(t, true)}. ${n ? `You lost a flame ${n === 1 ? 'once' : `${n} times`}.` : 'You never lost a flame.'}`,
    first: 'The dog is still a little sleepy.',
    better: 'It was the shortest dream so far.',
    fewer: 'You have never guarded your light better.',
    behind: (t) => `${spell(t, true)} longer than your shortest dream.`,
    place: 'A Dream of Eating Stars',
    best: (t, n) => `best ${spell(t, true)}, flames lost ${n}`,
  },
  deep: {
    call: 'At the bottom of the pool, night is still shining.',
    jump: 'Jump into the water in the middle.',
    work: { title: 'Where the Night Goes Down', media: 'Water, old columns, small lights', how: 'When morning comes, the night sinks down here. Rows of lights lead to three halls. Keep jumping to swim upwards.', returned: '' },
    halls: [
      { title: 'The Jellyfish Answer', media: 'Jellyfish, a hand, sound', how: 'Touch a jellyfish and it lights up and rings. Touch five, and all of them answer.', returned: 'The jellyfish have answered.' },
      { title: 'One Shoal', media: 'Silver fish, stillness', how: 'Walk, and they make way. Stop and wait, and they gather around you.', returned: 'The shoal will remember you.' },
      { title: 'Meadow of Light', media: 'Sea pens, sand, slow steps', how: 'They light up wherever you walk slowly. Run, and they hide in the sand.', returned: 'The meadow is alight.' },
    ],
    whale: { title: 'The Whale That Wears the Night', media: 'Your footsteps, seven stars', how: 'The stars on its body are the way you walked through the museum. Swim up to it when it comes low, and you can ride on its back.', returned: '' },
    left: (n) => (n === 1 ? 'One more hall is waiting.' : `${n} more halls are waiting.`),
    heard: 'Far away, something large was listening.',
    up: 'Back to the surface',
    ride: 'Ride on its back',
    letGo: 'Jump to let go.',
    place: 'Where the Night Goes Down',
    met: (n) => `met ${n} of 4`,
  },
  race: {
    call: 'The lantern of time still remembers the night.',
    kind: 'A race with the dog',
    work: { title: 'Once Round Until Daybreak', media: 'Twelve gates, a dog, night on the sea', how: 'Lead the dog through twelve gates. With every gate, morning comes closer.', returned: '' },
    run: 'Run',
    again: 'Run again',
    back: 'Back to the museum',
    mouse: 'Left and right to swerve, space to jump. Down to slow a little.',
    touch1: 'Left finger to swerve, right finger to jump.',
    go: 'Run!',
    done: (t) => `Daybreak in ${t} seconds.`,
    first: 'Next time, this run comes along as a light.',
    better: 'Your quickest morning so far.',
    behind: (t) => `${t} seconds behind your quickest morning.`,
    place: 'Once Round Until Daybreak',
    best: (s) => `best ${s.toFixed(1)} s`,
  },
  song: {
    call: 'The lantern of sound remembers what you have heard.',
    kind: 'Listen to the music',
    work: { title: 'Where the Music Sleeps', media: 'Thirteen stones, the sea, what you have heard', how: 'Put your ear to a stone, and the piece asleep in it wakes up.', returned: '' },
    songs: [
      { title: 'Six Nights', media: 'The sounds six works gave back', how: 'Walk through the six small lights to take a sound away or bring it back.', returned: '' },
      { title: 'Until Daybreak', media: 'From the closing of the ring to the morning', how: '', returned: '' },
      { title: 'Morning', media: 'A plaza with nobody there', how: '', returned: '' },
      { title: 'Small Footsteps', media: 'The day the dog came along', how: '', returned: '' },
      { title: 'Drums of Stone', media: 'Something large, awake', how: '', returned: '' },
      { title: 'Dance of Stone', media: 'Something large, and hungry', how: '', returned: '' },
      { title: 'Where the Night Goes Down', media: 'The bottom of the pool, jellyfish and a whale', how: '', returned: '' },
      { title: 'Once Round Until Daybreak', media: 'Twelve gates, a dog running', how: '', returned: '' },
      { title: 'Procession of Lights', media: 'Lights from the sea, on their way to the sky', how: '', returned: '' },
      { title: 'Scattered Writing', media: 'A sea of ink, letters coming undone', how: '', returned: '' },
      { title: 'The Topmost Bough', media: 'A growing tree, a dog ahead', how: '', returned: '' },
      { title: 'A Dream of Eating Stars', media: 'Drums, running strings, a sleeping dog', how: '', returned: '' },
      { title: 'Morning Meadow', media: 'Grass, wind, a dog let loose', how: '', returned: '' },
    ],
    play: 'Listen',
    stop: 'Let it sleep',
    take: 'Play it in the museum too',
    usual: 'Back to the usual morning',
    taken: 'This piece will sound in the morning of the museum.',
    given: 'The museum has its usual morning again.',
    rest: 'Watch the sea and listen',
    move: 'Move to come back. One piece follows another.',
    back: 'Back to the museum',
    place: 'Where the Music Sleeps',
    heard: (n) => `heard ${n} of 12`,
  },
  dress: {
    call: 'The lantern of colours shimmers like dyed cloth.',
    kind: 'Clothes, make-up and the dog',
    work: { title: 'Room of the Standing Water', media: 'Water that stands, seven cloths, morning wind', how: 'Beside the low stone you and the dog can both be dressed. The new looks stay wherever you go.', returned: '' },
    dog: 'Dress the dog',
    me: 'Dress yourself',
    mine: 'Dress yourself',
    twirl: 'Twirl',
    face: 'Face',
    clothes: 'Clothes',
    deck: 'Glasses and jewellery',
    undeck: 'Take all off',
    shut: 'Close eyes',
    bare: 'Bare face',
    first: 'As I came',
    mixer: { hue: 'Hue', depth: 'Depth', light: 'Light', pick: 'Pick a colour', back: 'Swatches' },
    form: 'Features',
    formless: 'My own face',
    partless: 'Reset part',
    shaping: 'Touch a part of the face to change it.',
    my: {
      parts: { outline: 'Outline', brow: 'Brows', eye: 'Eyes', nose: 'Nose', mouth: 'Mouth' },
      pads: { whole: 'Whole', cheek: 'Cheeks', jaw: 'Jaw', chin: 'Chin', place: 'Place', size: 'Size' },
      measures: {
        wide: 'Width', long: 'Length', cheek: 'Fullness', cheekY: 'Height', jaw: 'Breadth', jawY: 'Height', point: 'Width', chin: 'Length',
        browX: 'Spacing', browY: 'Height', browLong: 'Length', browThick: 'Weight', browArch: 'Arch', browTilt: 'Slant',
        eyeX: 'Spacing', eyeY: 'Height', eyeWide: 'Width', eyeOpen: 'Opening', eyeSize: 'Overall size', eyeTilt: 'Slant',
        noseX: 'Sideways', noseLong: 'Height', noseWide: 'Width', noseTall: 'Tallness', noseZ: 'Projection', bridge: 'Bridge', noseUp: 'Tip',
        mouthX: 'Sideways', mouthY: 'Height', mouthWide: 'Width', lips: 'Fullness', lipTop: 'Upper or lower', corner: 'Corners', mouthZ: 'Projection',
      },
      traits: { wear: 'Clothes', dye: 'Dye', hair: 'Hair', tint: 'Hair colour', base: 'Skin', lips: 'Lips', eyes: 'Eyes', brows: 'Brows', lashes: 'Lashes', cheeks: 'Cheeks', mark: 'Mark', mood: 'Look', lens: 'Lenses', specs: 'Glasses', rim: 'Frame', glass: 'Tint', ring: 'Earrings', pin: 'In the hair', gem: 'Colour of ornaments' },
      kinds: {
        wear: { cloak: 'The old cloak', down: 'Hood down', robe: 'Long robe', haori: 'Haori and hakama', dress: 'Dress' },
        dye: { night: 'Night', indigo: 'Indigo', madder: 'Madder', turmeric: 'Turmeric', pine: 'Pine', wisteria: 'Wisteria', ink: 'Ink', plain: 'Undyed', mixed: 'Mix my own' },
        hair: { own: 'Long', bob: 'Bob', short: 'Short', up: 'Put up', braid: 'Braid', fringe: 'Long, full fringe', wisp: 'Long, light fringe', swept: 'Long, swept fringe', wave: 'Waves', tail: 'Ponytail' },
        tint: { black: 'Black', chestnut: 'Chestnut', flax: 'Flaxen', ash: 'Ash', indigo: 'Indigo', mixed: 'Mix my own' },
        base: { bare: 'Bare', even: 'Even', dewy: 'Dewy', porcelain: 'Porcelain', petal: 'Petal', honey: 'Honey', amber: 'Amber', umber: 'Umber', mixed: 'Mix my own' },
        lips: { bare: 'Bare', cherry: 'Cherry', red: 'Red', grape: 'Grape', beetle: 'Jewel beetle', coral: 'Coral', rose: 'Rose', nude: 'Nude', mixed: 'Mix my own' },
        eyes: { bare: 'Bare', wisteria: 'Wisteria', vermilion: 'Vermilion', gold: 'Gold', ink: 'Ink', petal: 'Petal', smoke: 'Smoke', celadon: 'Celadon', mixed: 'Mix my own' },
        brows: { own: 'Natural', straight: 'Straight', arch: 'Arched', thick: 'Bold', thin: 'Slender', droop: 'Drooping', sharp: 'Rising', court: 'Court dabs' },
        lashes: { own: 'Natural', long: 'Long', full: 'Full', cat: 'Long corners', tuft: 'Tufts', doll: 'Doll', snow: 'Snow' },
        cheeks: { bare: 'Bare', peach: 'Peach', evening: 'Evening', freckles: 'Freckles', tipsy: 'Tipsy', glow: 'Pearl', mixed: 'Mix my own' },
        mark: { none: 'None', blossom: 'Blossom', moon: 'Moon', ring: 'Ring', stars: 'Stars', waves: 'Waves', mole: 'Beauty mark' },
        mood: { calm: 'Natural', smile: 'Smile', laugh: 'Beam', wink: 'Wink', wonder: 'Wonder', wistful: 'Wistful', sulk: 'Sulk', drowsy: 'Drowsy' },
        lens: { own: 'None', large: 'Larger, dark', hazel: 'Hazel', chestnut: 'Chestnut', mist: 'Mist', moss: 'Moss', water: 'Water', violet: 'Violet', gold: 'Gold', dawn: 'Daybreak', mixed: 'Mix my own' },
        specs: { none: 'None', round: 'Round', large: 'Large round', square: 'Square', half: 'Half rim', cat: 'Cat-eye', drop: 'Aviator', single: 'Monocle' },
        rim: { gold: 'Gold', silver: 'Silver', black: 'Black', shell: 'Tortoiseshell', red: 'Red', ivory: 'Ivory', mixed: 'Mix my own' },
        glass: { clear: 'Clear', smoke: 'Smoke', umber: 'Brown', rose: 'Rose', sea: 'Sea', dusk: 'Dusk', mixed: 'Mix my own' },
        ring: { none: 'None', pearl: 'Pearl', stone: 'Stone', hoop: 'Hoop', drop: 'Drop', moon: 'Crescent', bell: 'Bell', tassel: 'Tassel' },
        pin: { none: 'None', blossom: 'Blossom', stars: 'Stars', comb: 'Comb', ribbon: 'Ribbon', band: 'Band' },
        gem: { pearl: 'Pearl', gold: 'Gold', silver: 'Silver', coral: 'Coral', jade: 'Jade', lapis: 'Lapis', mixed: 'Mix my own' },
      },
    },
    back: 'Back to the museum',
    done: 'All done',
    trick: 'See a trick',
    any: 'Surprise me',
    born: 'As it was',
    mouse: 'Drag, or use the left and right keys, to look around.',
    touch1: 'Draw a finger across to look around.',
    traits: { ears: 'Ears', cut: 'Cut', coat: 'Coat', wear: 'Clothes', dye: 'Dye' },
    kinds: {
      ears: { fold: 'Folded', prick: 'Standing', drop: 'Hanging' },
      cut: { plain: 'As ever', show: 'Sunday best', teddy: 'All round', summer: 'Summer clip', long: 'Overgrown' },
      coat: { pepper: 'Salt and pepper', black: 'Black', silver: 'Black and silver', white: 'White' },
      wear: { none: 'Nothing', scarf: 'Neckerchief', cape: 'Cape', hanten: 'Hanten', rain: 'Raincoat' },
      dye: { indigo: 'Indigo', madder: 'Madder', turmeric: 'Turmeric', pine: 'Pine', wisteria: 'Wisteria', ink: 'Ink', plain: 'Undyed', mixed: 'Mix my own' },
    },
    place: 'Room of the Standing Water',
    now: (l) => `${en.dress.kinds.cut[l.cut]}, ${(l.wear === 'none' ? en.dress.kinds.ears[l.ears] : en.dress.kinds.wear[l.wear]).toLowerCase()}`,
    worn: (m) => `${en.dress.my.kinds.wear[m.wear]}, ${en.dress.my.kinds.hair[m.hair].toLowerCase()}`,
  },
  parade: {
    call: 'Small lights are gathering at the lantern of the current.',
    kind: 'Watch the night parade',
    work: { title: 'Procession of Lights', media: 'Paper, bamboo, lights from the sea', how: 'For one round, night comes back to the museum.', returned: '' },
    move: 'Move to walk beside the procession.',
    touch1: 'Come close to a small light to let it rise.',
    watch: 'Watch',
    back: 'Back to the morning',
    over: 'The lights have gone home, and it is morning.',
    place: 'Procession of Lights',
    seen: (n) => (n === 1 ? 'seen once' : `seen ${n} times`),
  },
  romp: {
    call: 'The seventh lantern smells of grass.',
    kind: 'Dog run: watch your dog play',
    work: { title: 'Morning Meadow', media: 'Grass, wind, sand, a dog let loose', how: 'Let the dog off and watch it play as it likes.', returned: '' },
    mouse: 'Drag to look around. Click the grass to throw a ball of light, click the dog to call it.',
    touch1: 'Slide to look around. Touch the grass to throw a ball of light, touch the dog to call it.',
    watch: 'Watch',
    walk: 'Walk',
    toss: 'Throw light',
    near: 'Pet your dog',
    rise: 'Stand up',
    mouse2: 'Drag over the dog to stroke it. Drag anywhere else to look around.',
    touch2: 'Slide over the dog to stroke it. Slide anywhere else to look around.',
    asks: { paw: 'Paw', paws: 'Other paw', sit: 'Sit', lie: 'Down', spin: 'Spin', speak: 'Speak', howl: 'Sing' },
    good: 'Good dog.',
    back: 'Go back',
    place: 'Morning Meadow',
    seen: (n) => (n === 1 ? 'one morning' : `${n} mornings`),
  },
  words: {
    call: 'Letters are spilling from the lantern of words.',
    kind: 'Fight the swarming letters',
    work: { title: 'Scattered Writing', media: 'Spilled letters, ink, thirty-one sounds', how: 'Throw light at the scattered letters to undo them. When five lines are whole, they are a poem.', returned: '' },
    start: 'Undo a poem',
    again: 'One more poem',
    retry: 'Try again',
    back: 'Back to the museum',
    mouse: 'Hold the button down to keep throwing light. Space to jump, Shift to run.',
    touch1: 'Walk with the left finger, keep the right one on the screen to throw light.',
    lines: [
      ['First line', 'A letter that glows red is about to leap.'],
      ['Second line', 'Leave a red path, or jump over what comes.'],
      ['Third line', 'Break a large letter, and those around it come undone.'],
      ['Fourth line', 'Surrounded? Jump, and they scatter.'],
      ['Last line', 'Not long until daybreak.'],
    ],
    full: 'Thirty-one letters are with you. Jump, and they become a song.',
    done: (n) => `${n} letters undone, and one poem whole.`,
    lost: (n) => `The poem fell apart. ${n} letters undone.`,
    first: 'What stays on the stones is the poem you undid.',
    better: 'More than ever before.',
    behind: (n) => (n === 1 ? 'One letter short of your best.' : `${n} letters short of your best.`),
    place: 'Scattered Writing',
    most: (n) => (n === 1 ? 'best 1 letter' : `best ${n} letters`),
  },
  climb: {
    call: 'A small shoot has come up in the lantern of growing.',
    kind: 'Climb the great tree',
    work: { title: 'The Topmost Bough', media: 'A growing tree, dew, morning', how: 'The higher you climb, the higher it grows. Follow the dog to the very top.', returned: '' },
    start: 'Climb the tree',
    again: 'Climb again',
    back: 'Back to the museum',
    keys: 'Space to jump. The tree winds to the right, always to the right. Shift to run.',
    touch1: 'Walk with the left finger, jump with the round button. The tree winds to the right.',
    turns: [
      ['Branch', 'The ring of light marks where you land.'],
      ['Leaf', 'A leaf does not carry you for long. When it trembles, go on.'],
      ['Down', 'Wait until it drifts your way, then jump.'],
      ['Bud', 'A bud throws you high up.'],
      ['Wind', 'For a far branch, jump when the wind blows.'],
      ['Treetop', 'All of it once more, close to the sky.'],
    ],
    dew: (n) => `Dew ${n}`,
    done: (t, n, all) => `The top, in ${spell(t, true)}. You gathered ${n} of ${all} drops of dew.`,
    first: 'It blossomed as much as the dew allowed.',
    better: 'Faster than ever before.',
    fuller: 'Fuller than it has ever blossomed.',
    more: 'With more dew, it will blossom more.',
    behind: (t) => `${spell(t, true)} behind your fastest morning.`,
    place: 'The Topmost Bough',
    best: (t, n) => `best ${spell(t, true)}, dew ${n}`,
  },
  stele: ['Open only', 'before', 'daybreak'],
  unsupported: 'This place needs a browser that supports WebGL 2.',
  stopped: 'Loading stopped halfway.',
  lost: 'The picture was interrupted. The path you have walked is safe.',
  reopen: 'Open it again',
  aid: {
    fell: 'The picture was interrupted last time. The path you have walked is safe.',
    none: 'This place cannot be shown in three dimensions right now. The path you have walked is safe.',
    quit: 'If pictures still look broken, quit the browser once and then open this page again.',
    light: 'Open in light quality', still: 'See the finale in pictures', walk: 'Walk in the morning', again: 'Open it again', over: 'The night has ended.',
    report: 'Technical record', reportNote: 'A record for finding faults. It stays on this device.', copy: 'Copy', copied: 'Copied',
    ending: 'How the finale is shown', endings: { auto: 'Automatic', gentle: 'Moving', still: 'Pictures' },
    rest: 'Please quit the browser once before you walk on.',
    trial: 'Test this device', trialNote: 'On this device the face, birds, clothes and hands are not drawn in three dimensions before a test has been passed. The test may disturb the pictures of the whole browser. Save whatever you are writing in other pages before you begin.',
    trying: (item, n, of) => `Drawing ${item} (${n}/${of})`,
    items: { birds: 'the birds', face: 'the face', looks: 'clothes and hair', body: 'hands and knees', skin: 'the skin', hair: 'the hair', eyes: 'the eyes', lashes: 'the lashes', mouth: 'the mouth', hood: 'the hood' },
    passed: 'Everything was drawn. From now on you will see it in three dimensions.', partly: 'Something could not be drawn. It will not be shown in three dimensions here.', enter: 'Open the museum',
  },
  noScript: 'Please enable JavaScript to walk through this place.',
  tanka: [
    ['On the seafloor,', 'At the break of night,', 'In an open palm,', 'Upon the stone,', 'In the distant sky,', 'While all things sleep,', 'Behind closed eyes,'],
    ['waiting a thousand years,', 'forgotten by someone,', 'set down by the wind,', 'still without a name,', 'fallen, heaped, and still,', 'trembling, barely,', 'from before its birth,'],
    ['starlight.', 'the sound of sand.', 'a single song.', 'the trace of a wave.', 'the shadow of a bird.', 'the bones of a dream.', 'a seed of time.'],
    ['One step, and it spills;', 'One touch, and it opens;', 'The nearer I walk, the farther;', 'Each time I turn around,', 'Somewhere inside me', 'With no one to know,', 'With every breath'],
    ['the night comes undone.', 'now it is dawning.', 'it goes home to the sea.', 'it turns into light.', 'it calls me by my name.', 'it quietly fills.', 'it kindles again.'],
  ],
};

export const text: Record<Lang, Text> = { ja, en };

/** Pieces of a line that should not be broken inside: Japanese turns the line after its commas and stops. */
export const clauses = (line: string) => (/[、。]/.test(line) ? line.match(/[^、。]+[、。」]*/g)! : [line]);
