# 0円で作るための方針

このアプリはPostgreSQLに接続できれば動きます。無料で作ることを最優先する場合は、以下の順で試してください。
実際の画面操作は `FREE_DEPLOY_STEPS.md` も併せて見てください。

## 最優先ルート

```text
DB: Neon Free PostgreSQL
Web: Render Free Web Service
```

理由:

- Neon FreeはPostgreSQLで、公式に「no credit card required」と案内されています。
- Render Free Web ServiceはNode.jsアプリを無料枠で公開できます。
- Renderの無料PostgreSQLは30日制限があるため、DBはNeonまたはSupabaseの無料PostgreSQLを使う方が安全です。

## 絶対に止める場面

以下が出たら、その場で進めないでください。

- クレジットカード登録が必須
- 有料プランへのアップグレード
- Pro / Hobby / Launch / Scale など有料プラン選択
- Spend limit を外す操作
- 課金確認、請求先登録、支払い方法追加
- 無料枠を超えた利用量の警告

## NeonでDBを作る時の選択

- Plan: Free
- Database: PostgreSQL
- Region: 近い場所を選ぶ。迷ったら Singapore / Tokyo / Asia 系
- Connection string: `DATABASE_URL` として使う

`.env` またはクラウド環境変数:

```env
DATABASE_URL=postgresql://...
DB_SSL=true
AUTO_MIGRATE=true
```

## RenderでWebアプリを作る時の選択

- Service type: Web Service
- Instance type: Free
- Build Command: `npm install`
- Start Command: `npm start`
- Environment Variables:

```text
DATABASE_URL=NeonまたはSupabaseのPostgreSQL接続文字列
DB_SSL=true
AUTO_MIGRATE=true
NODE_VERSION=20
```

## 無料維持の注意

- Neon Freeは非アクティブ時にDBがスリープします。
- Render Freeもスリープや帯域制限があります。
- 初回アクセスや久しぶりのアクセスは起動が遅くなることがあります。
- 無料枠は本番保証が弱いので、現場で本格運用する前にバックアップ方法を決めてください。

## 0円で確認するゴール

1. Neon FreeでPostgreSQLを作る
2. `DATABASE_URL` を取得する
3. Render Free Web Serviceへデプロイする
4. スマホ2台で同じURLを開く
5. 別々の利用者を選び、工具持ち出し・材料使用が共有されることを確認する

このゴールまでなら、無料枠の範囲で試せます。途中で支払い登録が出たら止めてください。
