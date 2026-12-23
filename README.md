# tanzyyy-dev project catalog

Astro + TypeScript で制作した、日英対応の作品紹介サイトです。

- 日本語: https://tanzyyy-dev.github.io/
- English: https://tanzyyy-dev.github.io/en/

## ローカル開発

Node.js 22.12 以上と npm が必要です。

```bash
git clone https://github.com/tanzyyy-dev/tanzyyy-dev.github.io.git
cd tanzyyy-dev.github.io
npm ci
npm run dev
```

開発サーバーの表示する URL（通常は http://localhost:4321/ ）を開きます。

## ビルドとプレビュー

```bash
npm run build
npm run preview
```

静的ファイルは `dist/` に生成されます。GitHub Pages へのデプロイは 6時間ごと、手動実行時、対象ファイルの main 更新時に `.github/workflows/deploy.yml` で実行されます。

## コンテンツとページ構成

- 作品の情報源は各公開作品の `portfolio.json` と正式リリースです。表示用データは `src/data/catalog.ts` で読み込みます。
- 作品の型定義: `src/data/types.ts`
- オフライン用初期データ: `src/data/projects/{games,tools,contents}/index.ts`
- 統合した作品一覧・件数・URL: `src/data/projects/index.ts`
- 日英の表示文言: `src/data/content.ts`
- サイト共通レイアウトと SEO メタデータ: `src/layouts/Base.astro`
- 作品の一覧・詳細: `src/components/`
- スタイル: `src/styles/global.css`

`/` と `/en/` が各言語のトップページです。`/projects/` と `/en/projects/` にも作品一覧があります。


## デジタル美術館「未明」

`/mimei/`（英語版は `/en/mimei/`）は、トップページの最下部から入れる、歩いて体験する WebGL 作品です。サイト本体とは独立したページで、作品紹介のデータ、共通レイアウト、広告、アクセス解析を使いません。

- 世界と作品のコード: `src/mimei/`（描画は three.js）
- 焼き込んだ光、音、書体、顔のデータ、入口の画像: `public/mimei/`（出典とライセンスは `public/mimei/CREDITS.txt`）
- 入口: `src/components/MuseumEntrance.astro`
- 動作には WebGL 2 が必要です。歩いた記録はブラウザの `localStorage` にだけ保存されます。

建物の形や灯りを変えたときは、光を焼き直します。

```bash
npm run mimei:bake            # 本番用。数分かかります
npm run mimei:bake -- draft   # 確認用
```

保守の決まりは [美術館のSkill](.agents/skills/mimei-museum/SKILL.md) にあります。

## 作品データの追加と検証

[共通Skill](.agents/skills/portfolio-publish/SKILL.md) と [運用手順](manual/portfolio-sync.md) を参照してください。初回だけ Deploy Astro の bootstrap が必要です。

```bash
npm run check:work -- /path/to/work/portfolio.json
npm test
node --test tests/deployment.test.mjs
npx tsc --noEmit
npm run validate:projects
npm run build
```
