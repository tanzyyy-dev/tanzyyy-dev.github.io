# 作品の登録と同期運用

## 作品を追加する

1. [共通Skill](../.agents/skills/portfolio-publish/SKILL.md) を参照します。別の作品でCodexを使う場合は、次の一文を開発時の指示やその作品の AGENTS.md に追加できます。GitHub上のSkillは別リポジトリで自動検出されません。

   > 新規作品の公開・更新時は https://github.com/tanzyyy-dev/tanzyyy-dev.github.io/blob/main/.agents/skills/portfolio-publish/SKILL.md を読み、portfolio.json を確認してください。

2. [テンプレート](../templates/) の該当カテゴリを作品ルートの portfolio.json にコピーし、全例示値を置換します。[JSON Schema](../schemas/portfolio.schema.json) が入力仕様です。掲載前は `{"published":false}` のみで保存します。掲載時はテンプレートの全項目を戻し、公開を確認して true にします。
3. 作品の既定ブランチへ反映します。tanzyyy-dev 所有の公開・非Fork・非アーカイブの作品が対象です。GitHub方式は正式Releaseも必要です。初回公開日、更新日は日本時間です。既存 slug とカテゴリは固定です。
4. GitHub Releases を使わないときは release を次の形にします。

```json
{
  "source": "manual",
  "version": "1.1.0",
  "updatedAt": "2026-01-10",
  "notes": [{"ja":"音量調整を追加しました。","en":"Added volume controls."}]
}
```

GitHub方式への切り替えは同等以上の正式版を公開してから行います。最新の正式版を /releases/latest から取得します。日英の箇条書きが揃わない場合は汎用の案内と詳細リンクを表示します。過去の記録は portfolio-data のGit履歴から参照できます。サイト側では最新の変更点を最大3件表示します。

## 初回セットアップと定常運用

- GitHub Pages のソースを GitHub Actions に設定し、Actions が portfolio-data に書き込めることを確認します。追加のPATは不要です。
- 導入時のみ main の Actions → Deploy Astro → Run workflow で bootstrap をオンにします。データブランチ未作成時の通常実行は誤った再初期化を防ぐため停止します。既存ブランチは初期化されません。**障害復旧に bootstrap を使わないでください。**
- 以後は UTC 00、06、12、18時の17分（日本時間 03、09、15、21時の17分）に実行します。急ぐ場合は bootstrap をオフにして手動実行します。作品側から別リポジトリを操作する認証情報は不要です。長期間コミットがない公開リポジトリでは定期実行が無効になっていないか確認してください。
- 新着と更新は公開日・更新日の日本時間0時から14日間です。端末時計でページ読込・再表示・毎分判定するのでデータ差分がなくても期限が切れます。おすすめは期限なしです。バージョン据え置きの更新日は通知を延長しません。
- Qiitaは tanzyto40 の公開記事3件の原題、日付、リンクを表示します。記事本文は保存しません。

## データと障害対応

同期処理は scripts/catalog.mjs と scripts/sync.ts、表示との境界は src/data/catalog.ts です。portfolio-data の state.json が全件の状態、media/ が取得画像です。src/data/generated.json と public/synced/ はビルド用でコミットしません。日英URL、件数、Newsは同じ一覧から生成します。画面の改修時にAPIを呼び出す必要はありません。

- 警告が出たら Actions のログで該当作品を確認し、JSON、画像、正式版、API制限を修正して再実行します。API障害中は直近の公開内容が残るため停止は即時保証されません。
- 公開一覧からの消失、明示停止、移行済みファイルの削除で掲載を解除します。未移行作品だけはファイルがなくても維持します。組織外の ai-distance は個別に公開確認します。再掲載には有効な同意ファイルが必要です。
- 同期済みの作品一覧が空でも移行元を読み直しません。データブランチ破損時は最新の検証済みデータを復元し、停止済み作品の混入がないことを確認します。古い内容をそのまま公開しないでください。
- ビルド失敗時は公開中のサイトを維持します。Pages公開失敗時は pending が残り次回再試行します。公開ブランチの過去の履歴は消えません。秘密が混入した場合は即座に失効させ、履歴と配信物の両方を確認します。

## ローカル検証

Node.js 22.12 以上で npm ci、npm test、npx tsc --noEmit、npm run build を実行します。初回のローカル試験は npm run sync -- --init、以降は npm run sync です。本番の状態から確認するには新しいチェックアウトで次を実行します。

```sh
git fetch origin portfolio-data
git worktree add --detach .portfolio FETCH_HEAD
npm run sync
npm run build
```

未同期のローカルビルドは初期8作品の確認用です。本番への手動アップロードには使いません。
