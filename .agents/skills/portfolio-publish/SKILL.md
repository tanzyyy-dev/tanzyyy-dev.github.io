---
name: portfolio-publish
description: Register, update, release or unlist a tanzyyy-dev public work through its root portfolio.json. Use when preparing a new work or publishing a version.
---

# 作品公開とポートフォリオ連携

共通仕様は https://github.com/tanzyyy-dev/tanzyyy-dev.github.io の既定ブランチで管理する。
参照するのは `schemas/portfolio.schema.json`、`templates/{games,tools,contents}.json`、`manual/portfolio-sync.md`。
各作品にこの手順やスキーマを複製しない。作品にはルートの `portfolio.json` と利用許諾済みの素材を置く。

1. 作品の AGENTS.md と既存の portfolio.json を読む。所有者と公開範囲、掲載意思を確認する。未公開・掲載未承認なら `{"published":false}` に留める。秘密、個人情報、未公開URL、署名付きURLを入れない。
2. 新規なら該当テンプレートの例をすべて実データに置換する。公開日、料金、対応端末、認証、公開URLを推測しない。slug は全カテゴリで一意の固定値。移行済みの slug、category、日英の説明、注意、画像、履歴は意図した変更以外保持する。
3. 新規画像は作品内の相対パス（例 `public/portfolio/demo.gif`）と日英 alt を記載する。GIF、PNG、JPEG、WebP を各12 MiB以内、6枚まで。画像なしは空配列。移行元の /images/ は既存参照専用。権利と実在を確認する。
4. 正式公開は `release.source` を github とし、SemVer タグで GitHub Release を作成する。Draft と Pre-release は対象外。本文は次の見出しと箇条書きで、日英同順・同数・一行一変更とする。対象見出しに公開用の平文以外を書かない。

   ```markdown
   ## 日本語
   - 読み込み時間を短縮しました。

   ## English
   - Reduced loading time.
   ```

5. Releases を使わない場合は manual を選び、正式更新時に version・updatedAt（日本時間）・notes（日英ペア配列）をまとめて更新する。開発用の package.json やコミット日から公開版を推定しない。説明修正だけでバージョンを上げない。
6. 共通リポジトリで `npm ci` 後、`npm run check:work -- /path/to/work/portfolio.json` で確認する。差分、公開対象、未確認事項を提示する。コミット・PR・正式Release公開はそれぞれユーザーの許可範囲内で行い、マージやRelease公開を勝手に行わない。
7. 既定ブランチへの反映後、次回同期または Deploy Astro の手動実行後に日英の一覧と詳細を確認する。停止はファイルを `{"published":false}` に置換する。公開履歴に残った秘密を消す手段にはならない。
