# Christmas

Node.js 22 以降で `pnpm install --frozen-lockfile`、`pnpm dev` を実行します。`/` で配送マップ、`/santa-network/` で[サンタの配送ネットワーク](santa-network/README.md)を遊べます。どちらもゲームだけならログインは不要です。

## ネットワーク実習

両画面の **メニュー → ネットワーク実習** から、[hackathon-12-backend](https://github.com/youtubedream/hackathon-12-backend) に現在の配線を送れます。

1. 「Googleでログイン」を選び、許可された学園アカウント（`@nnn.ed.jp`）でログインします。別タブにプレイヤーIDが表示されたらゲームに戻ります。
2. 「この配線で実習を作成」を押します。1アカウントにつき実習は1つで、両画面で共有します。地図を編集したらもう一度メニューを開き、「実習をこの配線に変更」で置き換えます。自動送信はありません。
3. 「状態を更新」でサーバー上の構成と反映状況を確認します。「準備完了」は実習環境の状態を示します。配達数や通信ログは引き続きゲーム内のシミュレーションです。

変更時には取得済みの `resourceVersion` を送信します。競合や通信エラーが出たら「状態を更新」で結果を確認できます。実習の削除はサーバー上の配送記録と通信記録も消去します。ログアウトやゲームのリセットでは実習は消えません。

## 接続設定

ブラウザは同じオリジンの `/api/auth/*` と `/api/lab` 以下を呼び出します。バックエンドのセッションCookieにはHTTPSが必要です。

1. バックエンドの **main** を使い、[認証と実習環境の手順](https://github.com/youtubedream/hackathon-12-backend#ローカルで確認する) に従ってGoogle OAuth、`LAB_NAMESPACE`、コントローラーと専用クラスタを準備します。認証情報はバックエンドだけに設定します。
2. Honoを起動します。Viteの開発サーバーとプレビューは標準で `/api` を `http://127.0.0.1:3000` に転送します。接続先や公開ホストを変える場合は、フロントの `.env.local` に次のように設定してViteを再起動します。

   ```dotenv
   LAB_API_TARGET=http://127.0.0.1:3000
   LAB_PUBLIC_ORIGIN=https://lab.example.com
   ```

3. 上記の例では、HTTPSのリバースプロキシやトンネルからViteへ転送し、`https://lab.example.com` でゲームを開きます。`LAB_PUBLIC_ORIGIN` はViteで受け付けるホストの指定です。バックエンドの `AUTH_ORIGIN` をこの公開オリジンに合わせ、Googleに `https://lab.example.com/api/auth/google/callback` を登録します。

本番では `pnpm build` で生成した `dist/` を配信し、同じHTTPSホストの `/api/*` をHonoへ転送します。パス、`Origin`、Cookie、リダイレクトを保持してください。静的ファイルの配信だけでは実習APIには接続できません。

`pnpm test` では実習APIのリクエスト形式、配線の変換、ゲームの動作をローカルで確認できます。
