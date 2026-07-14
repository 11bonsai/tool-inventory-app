# デプロイ前チェックリスト

このアプリを無料枠でクラウド確認するための順番です。0円を最優先する場合は、まず `FREE_ZERO_COST_PLAN.md` のルートを使ってください。
実際の画面操作手順は `FREE_DEPLOY_STEPS.md` にまとめています。

## 0. 完全無料優先の推奨

- DBは `Neon Free PostgreSQL` を第一候補にする
- Web公開は `Render Free Web Service` を第一候補にする
- Render Postgres Freeは30日制限があるため、DB用途では避ける
- 有料プラン、カード登録、支払い方法追加が出たら進めない

## 1. NeonまたはSupabaseで無料PostgreSQLを作る

0円を最優先する場合は、Neon Freeを先に試します。

Neon:

- Freeプランで作成する
- クレジットカード登録が出たら進めない
- 接続文字列 `DATABASE_URL` を控える
- `DB_SSL=true` にする

Supabase:

- Freeプランで作成する
- 既存プロジェクトが2つある場合、Free枠の上限に当たる可能性があります
- 接続文字列 `DATABASE_URL` を控える
- `DB_SSL=true` にする

この段階で有料プランへのアップグレード画面が出た場合は進めないでください。

## 2. ローカルでDB接続確認

`.env` に以下を入れます。

```env
DATABASE_URL=postgresql://...
DB_SSL=true
AUTO_MIGRATE=true
```

接続確認:

```bash
npm run db:check
```

テーブルがない場合:

```bash
npm run db:migrate
```

## 3. Renderで無料Web Serviceを作る

- FreeプランのWeb Serviceとして作成する
- Build Command: `npm install`
- Start Command: `npm start`
- Environment Variables に以下を入れる

```text
DATABASE_URL=Supabaseの接続文字列
DB_SSL=true
AUTO_MIGRATE=true
NODE_VERSION=20
```

有料Instance、Paid Plan、カード登録必須の画面が出た場合は進めないでください。

## 4. スマホ共有確認

- RenderのURLをスマホ2台または別ブラウザで開く
- 片方で `佐藤`、もう片方で `鈴木` を選ぶ
- 佐藤で工具を持ち出す
- 鈴木側にも同じ工具が持ち出し中で表示されることを確認する
- 管理者で全利用者の持ち出し中工具を確認する

## 5. 本番運用前に必要な判断

無料枠で動作確認できても、本番運用前には以下を決める必要があります。

- ログイン認証を追加するか
- 管理者パスワードを追加するか
- バックアップ頻度
- 無料枠のスリープや容量制限を許容できるか
- 有料化する場合の上限金額
