import type { Game } from '../../types';

export const shotokuChallenge: Game = {
  slug: 'shotoku-challenge',
  title: '聖徳太子ゲーム',
  category: 'games',
  genre: { ja: '音声聞き分けクイズ', en: 'Listening quiz' },
  format: 'browser',
  homeFeature: 'new-release',
  authRequirement: 'none',
  pricingModel: 'free',
  availabilityStatus: 'active',
  devices: ['pc', 'tablet', 'smartphone'],
  summary: {
    ja: '同時に流れる3つの単語を聞き分け、四択から鳴らなかった単語を当てるゲーム。10問ごとの関所では、4つの音声から四択の中で唯一鳴った単語を選びます。聴き直しは1ゲームで5回まで。50問目からは伴奏が加わります。何問連続で正解できるか挑戦してみてください。',
    en: 'Listen to three Japanese words played at once and pick the word you did not hear. At every tenth question, four words play and you pick the only choice you did hear. You have five replays per run, and background music starts at question 50. How long can you keep your streak going?'
  },
  notices: [{
    kind: 'requirement',
    text: { ja: '音声を使用します。', en: 'Audio is required to play.' }
  }],
  media: [{
    type: 'image',
    src: '/images/games/shotoku-challenge-demo.gif',
    alt: {
      ja: '聖徳太子ゲームのタイトル画面、再生前のカウントダウン、回答と結果画面',
      en: 'Shotoku Challenge gameplay showing the title screen, listening countdown, answers, and results'
    }
  }],
  playUrl: 'https://tanzyyy-dev.github.io/shotoku-challenge/',
  repositoryUrl: 'https://github.com/tanzyyy-dev/shotoku-challenge',
  releasedAt: '2026-11-29',
  updatedAt: '2026-12-06',
  version: '1.1.0',
  updateNotes: [
    { ja: '各問題の選択肢に含まれる漢字にふりがな（ルビ）を追加', en: 'Added furigana (reading guides) to kanji in the answer choices.' },
    { ja: '10問ごとに4音声を聞き分ける関所を追加', en: 'Added four-voice checkpoints every ten questions.' },
    { ja: '50問目からランダムな伴奏が流れるように変更', en: 'Added randomized background music from question 50.' }
  ]
};
