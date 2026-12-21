# PR プレビュー

[PR #17 を開く](https://hackathon-12.rumiporu.workers.dev/?pr=17)　・　[通常のサイト](https://hackathon-12.rumiporu.workers.dev/)

同じサイトのパスワードでログインします。PR 番号を付けない場合と、アップロードなど通常のリクエストは元の Worker が処理します。

## ほかの PR を公開する

管理者が内容を確認した単体 HTML を、PR ごとに 1 ファイル登録します。例として PR #42 なら次の手順です。

1. 資格情報を渡さずに対象の PR をビルドします。画像、SVG、書体、CSS と JavaScript を含む UTF-8 の HTML にまとめ、25 MiB 以下にします。外部のスクリプトや通信を必要とする構成は対象外です。
2. 信頼できる端末で、管理者が環境変数 `CLOUDFLARE_ACCOUNT_ID`、`PR_PREVIEWS_NAMESPACE_ID`、`CLOUDFLARE_API_TOKEN` を設定します。名前空間は `hackathon-12-pr-previews`、API トークンは対象アカウントの Workers KV の読み書きに限定します。トークンを PR や HTML に含めないでください。
3. レビュー済みの登録コマンドを `santa-network/` で実行します。Node.js 22 以降が必要です。

```sh
node cloudflare/register.mjs 42 ../reviewed-preview.html
```

4. 保存したデータを読み戻して SHA-256 を照合し、`https://hackathon-12.rumiporu.workers.dev/?pr=42` を表示します。再度同じ番号で登録すると、その番号だけが更新されます。KV が全地域に反映されるまで 60 秒ほどかかる場合があります。公開を止めるには対象の KV キー `pr:42` を削除します。

サンタのゲームは `node build.cjs ../Santa-Network.html` で配布用ファイルを作れます。登録するときは `node cloudflare/register.mjs 17 ../Santa-Network.html` を使います。

## 配信と認証

- `entry.mjs` は元のサイトの `worker.js` を参照します。既存のモジュールとそのバインディングはデプロイ時にそのまま引き継ぎ、追加の KV を `PR_PREVIEWS` としてバインドします。既存サイトのソースや秘密情報はこのディレクトリには含まれません。
- `previews.mjs` はルートへの GET と HEAD、およびログインの POST を処理します。有効な番号は 1〜9 桁の正の整数 1 個だけです。ログイン画面から同じ番号を維持し、認証済みのルートが HTML を返した場合に限り KV を読みます。登録のない番号は認証後に 404 を返します。
- プレビューと通常サイトは同じオリジンです。未確認の HTML や外部から届いた PR は自動配信しません。ゲームのセーブは PR 番号で区別しますが、同じオリジンで動くスクリプトに対するセキュリティ境界にはなりません。
- 配信の仕組みを更新するときは、対象 Worker の有効なバージョンと既存バインディングを確認します。元のサイトモジュールにこの 2 ファイルを加え、入口を `entry.mjs` に設定します。既存のデプロイに戻すときは Workers のデプロイ履歴から直前のバージョンを選びます。通常の PR の追加や更新で Worker の再デプロイは不要です。

## 検証

`node --test tests/cloudflare.test.cjs` で、番号の検証、通常サイトへの引き渡し、ログイン、登録済み・未登録の応答、登録時の照合を確認できます。テストはローカルで完結し、Cloudflare の資格情報は不要です。
