# 持ち出し工具・材料在庫管理アプリ

5人程度が個人スマートフォンから同じURLにアクセスし、同じPostgreSQLデータを共有して使うためのWebアプリです。

今回の実装範囲は第1段階、第2段階、第3段階、第4段階です。

- クラウド公開しやすい Node.js + Express + PostgreSQL 構成
- 利用者選択、前回選択した利用者のブラウザ保存、現在の利用者表示
- 工具一覧、検索、状態別絞り込み、持ち出し可能のみ/持ち出し中のみ表示
- 工具の登録・編集・削除
- 個別持ち出し、一括持ち出し、持ち出し直後の取り消し
- 自分の持ち出し中工具の優先表示
- 個別返却、一括返却、管理者による全利用者分の返却
- 長時間持ち出し中の注意表示
- よく使う工具・最近使った工具の上部表示
- 持ち出し履歴の検索
- 材料一覧、検索、在庫不足のみ表示
- 材料の登録・編集・削除
- `-1` ボタンによる使用数量の選択、使用確定、リセット
- 在庫補充
- 在庫数のマイナス防止
- 在庫不足のお知らせ
- 材料在庫変更履歴、履歴からの取り消し
- 月間持ち出し回数
- 月間持ち出し工具率
- よく使われている工具ランキング
- 使われていない工具一覧
- 持ち出し者ごとの持ち出し回数
- 管理者向けCSV出力

集計とCSV出力まで実装済みです。CSVは管理者だけが出力できます。

## 無料クラウド候補

以下は 2026-07-11 時点で公式料金ページを確認した内容です。無料枠は変更されることがあるため、デプロイ前に各サービスの料金ページを再確認してください。

「何としてでも無料」を優先するなら、まず `Neon Free PostgreSQL + Render Free Web Service` を試してください。Neon Freeは公式にクレジットカード不要と案内されており、PostgreSQLとしてそのまま使えます。

0円優先の具体的な手順は `FREE_ZERO_COST_PLAN.md` と `FREE_DEPLOY_STEPS.md` にまとめています。

最初に試すなら、以下の組み合わせが始めやすいです。

| 候補 | 使い方 | 良い点 | 注意点 |
| --- | --- | --- | --- |
| Neon + Render | NeonをPostgreSQL、RenderをWebアプリ公開に使う | Neon Freeはカード不要で始めやすく、PostgreSQL接続文字列をそのまま使えます | 無料DBは非アクティブ時にスリープし、容量は0.5GB/プロジェクトです |
| Supabase + Render | SupabaseをPostgreSQL、RenderをWebアプリ公開に使う | DBが作りやすく、スマホ共有の確認がしやすい | Supabase FreeはDB 500MB、2 active projects、1週間非アクティブで停止。Render Freeも使用量制限があります |
| Supabase + Railway | SupabaseをPostgreSQL、RailwayをWebアプリ公開に使う | Node.jsを動かしやすく、試作に向いています | Railwayは無料Trialのクレジット条件があるため、完全無料の継続運用前提では注意が必要です |
| Render PostgreSQL + Render Web | Renderだけでまとめる | 管理画面が1つで済みます | Render Freeは探索・個人プロジェクト向けで、Web/DBとも使用量制限があります |

このREADMEでは、0円優先の `Neon PostgreSQL + Render Web Service` と、代替の `Supabase PostgreSQL + Render Web Service` を説明します。

参考:

- Neon Free: クレジットカード不要、100 projects、100 CU-hours monthly per project、0.5GB storage per project、非アクティブ5分でスリープ
- Supabase Free: 500MB database、5GB egress、1GB file storage、2 active projects、1週間非アクティブで停止
- Render Free: Web services と Render Postgres を無料で作成可能。Free web service は 512MB RAM / 0.1 CPU、帯域は無料枠に制限あり
- Railway Free/Trial: Free plan はTrial中とTrial後で上限が変わり、Trialは一度限りの $5 credits / 30日

## 必要なソフト

ローカルPCで動かす場合は以下を入れてください。

- Node.js 20以上
- npm
- PostgreSQLデータベース。無料で試すなら Supabase のプロジェクト

Node.jsは公式サイトからLTS版をインストールします。

https://nodejs.org/

## 初期データ

初回起動時に `AUTO_MIGRATE=true` の場合、自動でテーブル作成とサンプルデータ登録を行います。

初期利用者:

- 管理者: `管理者`
- 一般利用者: `佐藤`, `鈴木`, `田中`, `高橋`

サンプル工具:

- インパクトドライバー
- 丸ノコ
- レーザー墨出し器
- ハンマードリル
- 脚立 6尺
- トルクレンチ

サンプル材料:

- ビス 4x25
- コーキング材 クリア
- 養生テープ
- 替刃 L型

ログインパスワードはありません。今回は要件どおり、端末認識や本格認証ではなく「利用者名を選択する方式」です。外部公開するため、実運用前には認証機能の追加をおすすめします。

## ローカル起動方法

外部DBを作る前に画面と操作だけ確認したい場合は、デモモードを使えます。

```bash
npm run demo
```

Windowsでは `start-demo.bat` をダブルクリックしても起動できます。

開くURL:

```text
http://localhost:3000
```

デモモードは無料で触れる確認用です。データはメモリ保存なので、サーバーを止めると初期状態に戻ります。詳しくは `DEMO_MODE.md` を見てください。

1. このフォルダで依存パッケージをインストールします。

```bash
npm install
```

2. `.env.example` を `.env` にコピーします。

```bash
cp .env.example .env
```

Windows PowerShellの場合:

```powershell
Copy-Item .env.example .env
```

3. `.env` の `DATABASE_URL` を自分のPostgreSQL接続文字列に変更します。

```env
DATABASE_URL=postgresql://postgres:password@db.example.supabase.co:5432/postgres
DB_SSL=true
AUTO_MIGRATE=true
```

4. アプリを起動します。

```bash
npm start
```

5. ブラウザで開きます。

```text
http://localhost:3000
```

DB接続だけ先に確認したい場合:

```bash
npm run db:check
```

公開後の疎通確認:

```bash
APP_URL=https://xxxxx.onrender.com npm run smoke
```

Windows PowerShellの場合:

```powershell
$env:APP_URL="https://xxxxx.onrender.com"; npm run smoke
```

テーブルを手動作成したい場合:

```bash
npm run db:migrate
```

構文チェック:

```bash
npm run check
```

スマホから同じローカルPCへアクセスする場合は、PCとスマホが同じWi-Fiにいる時だけ、以下のようにPCのIPアドレスで確認できます。

```text
http://192.168.1.10:3000
```

ただし今回の本命はクラウド公開です。現場のスマホで共有する場合は Render などに公開したURLを使ってください。

## NeonでPostgreSQLを用意する

0円を最優先する場合はこちらを先に試してください。

1. Neonで無料アカウントを作成します。
2. Freeプランでプロジェクトを作成します。
3. 接続文字列 `postgresql://...` をコピーします。
4. `.env` またはクラウドの環境変数 `DATABASE_URL` に設定します。
5. `DB_SSL=true` にします。

有料プラン、カード登録、支払い方法追加が出た場合は進めないでください。

## SupabaseでPostgreSQLを用意する

1. Supabaseで無料プロジェクトを作成します。
2. Project Settings から Database connection string を開きます。
3. `postgresql://...` の接続文字列をコピーします。
4. パスワード部分を自分のDBパスワードに置き換えます。
5. `.env` またはクラウドの環境変数 `DATABASE_URL` に設定します。
6. SupabaseはSSL接続が必要なことが多いため、`DB_SSL=true` にします。

## Renderへ無料デプロイする手順

1. GitHubなどにこのフォルダの中身をアップロードします。
2. Renderで New Web Service を作成します。
3. リポジトリを選びます。
4. 設定は以下にします。

```text
Runtime: Node
Build Command: npm install
Start Command: npm start
```

5. Environment に以下を設定します。

```text
DATABASE_URL=SupabaseのPostgreSQL接続文字列
DB_SSL=true
AUTO_MIGRATE=true
NODE_VERSION=20
```

6. Deploy を実行します。
7. Renderが発行したURLをスマホで開きます。

スマホからアクセスするURL例:

```text
https://tool-inventory-app.onrender.com
```

## 動作確認手順

1. アプリを開きます。
2. 利用者選択画面で `佐藤` を選びます。
3. 画面上部に `現在の利用者：佐藤` と出ることを確認します。
4. 持ち出し画面で工具を1つ選び、持ち出し登録します。
5. トップ画面に自分が持ち出し中の工具が表示されることを確認します。
6. 別のスマホまたは別ブラウザで同じURLを開き、`鈴木` を選びます。
7. 佐藤が持ち出した工具が「持ち出し中」として共有表示されることを確認します。
8. 返却画面から返却します。
9. `管理者` を選び、管理者タブで全利用者の持ち出し状況を確認します。
10. 材料タブで `-1` を押し、今回使用数が増えることを確認します。
11. `使用を確定` を押し、現在庫が減ることを確認します。
12. `在庫補充` を押し、補充数量が現在庫に追加されることを確認します。
13. 材料履歴タブで、使用・補充・取り消し履歴を確認します。
14. 管理者で `集計` タブを開き、対象月の月間集計を確認します。
15. 管理者で `CSV` タブを開き、各CSVをダウンロードします。

## 無料枠の制限と注意点

- 無料枠はサービス側の都合で内容が変わることがあります。
- Renderの無料Web Serviceは一定時間アクセスがないとスリープする場合があります。
- スリープ後の初回アクセスは起動に時間がかかることがあります。
- Supabase無料枠にはDB容量、接続数、API利用量などの制限があります。
- 無料枠は本番運用に向かない可能性があります。
- 外部公開URLは誰でもアクセスできるため、今回の利用者選択方式だけでは強い認証にはなりません。
- 本格運用ではログイン、管理者パスワード、バックアップ自動化、操作監査の追加をおすすめします。

## データベースの設定方法

通常は `AUTO_MIGRATE=true` のまま初回起動すれば、`db/schema.sql` が自動適用されます。

手動で作成したい場合は、PostgreSQLクライアントで以下を実行してください。

```bash
psql "$DATABASE_URL" -f db/schema.sql
```

初回起動後、意図しない自動変更を避けたい場合は以下に変更できます。

```env
AUTO_MIGRATE=false
```

## データのバックアップ方法

Supabaseの場合:

1. Supabase管理画面の Backups または Database 機能を確認します。
2. 無料枠で自動バックアップが使えない場合は、定期的に `pg_dump` を実行します。

例:

```bash
pg_dump "$DATABASE_URL" > backup.sql
```

復元例:

```bash
psql "$DATABASE_URL" < backup.sql
```

## エラーが出た時の基本対処

| エラー | 確認すること |
| --- | --- |
| `DATABASE_URL is not set` | `.env` またはクラウド環境変数に `DATABASE_URL` があるか |
| DB接続エラー | 接続文字列、パスワード、Supabaseのプロジェクト停止状態、SSL設定 |
| テーブルが無い | `npm run db:migrate` を実行するか、`AUTO_MIGRATE=true` で再起動 |
| 画面が真っ白 | ブラウザの再読み込み、Renderの起動待ち、サーバーログ |
| 管理者操作ができない | 現在の利用者が `管理者` になっているか |
| 持ち出しできない | 工具が使用可能か、すでに誰かが持ち出していないか |
| 削除できない | 持ち出し中の工具や利用者は削除できません |

## 次に追加しやすい機能

- 本格ログイン認証
- 写真アップロード
- 自動バックアップ
