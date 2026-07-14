# 無料デプロイ手順

課金を避けるため、以下の画面が出たら必ず止めてください。

- クレジットカード登録
- 有料プラン選択
- 支払い方法追加
- Spend limit解除
- Pro / Hobby / Launch / Scaleなど有料プランへの変更

## 1. Neon FreeでPostgreSQLを作る

1. Neonにログインします。
2. Freeプランを選びます。
3. Projectを作成します。
4. Connection stringをコピーします。
5. 接続文字列が `postgresql://...` で始まることを確認します。

Renderに設定する値:

```text
DATABASE_URL=Neonの接続文字列
DB_SSL=true
AUTO_MIGRATE=true
NODE_VERSION=20
```

## 2. GitHubへアップロードする

RenderはGitHubリポジトリからのデプロイが一番簡単です。

アップロードする対象は、この `tool-inventory-app` フォルダの中身です。

アップロードしないもの:

```text
node_modules
.env
```

`.gitignore` に除外設定済みです。

## 3. Render Free Web Serviceを作る

1. Renderで New Web Service を選びます。
2. GitHubリポジトリを選びます。
3. Instance Type は必ず `Free` を選びます。
4. Build Command:

```text
npm install
```

5. Start Command:

```text
npm start
```

6. Environment Variables:

```text
DATABASE_URL=Neonの接続文字列
DB_SSL=true
AUTO_MIGRATE=true
NODE_VERSION=20
```

## 4. 動作確認

RenderのURLを開きます。

```text
https://xxxxx.onrender.com
```

確認すること:

- 利用者選択が表示される
- 管理者を選べる
- 工具一覧が表示される
- 工具を持ち出せる
- 別スマホで同じURLを開くと持ち出し状況が共有される
- 材料在庫を使用・補充できる
- 管理者で集計とCSV出力ができる

## 5. 接続確認URL

以下を開くとDB接続状態を確認できます。

```text
https://xxxxx.onrender.com/api/health
```

成功例:

```json
{"ok":true,"database":"connected","ssl":true,"autoMigrate":true}
```

失敗する場合は、Renderの環境変数 `DATABASE_URL` と `DB_SSL=true` を確認してください。
