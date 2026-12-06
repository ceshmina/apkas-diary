## 1. 上げる前の控え

- [ ] 1.1 両アカウントの Lambda が4つとも `nodejs22.x` であること、コード管理の外にある関数が無いことを `aws lambda list-functions` で確かめる
- [ ] 1.2 Node 22 で `npm ci` と `npm --prefix lambda/photo-resize install` を行い、`npm run check` の結果を控える
- [ ] 1.3 Node 22 で `npm run build -- staging` を行い、`dist/` を控える（design 決定4）
- [ ] 1.4 staging の写真を1枚選び、配信用バケットにある4サイズの派生画像を控える（design 決定4）

## 2. 版を上げる

- [ ] 2.1 `terraform/modules/photos/main.tf` と `terraform/modules/editor/main.tf` の `runtime` を `nodejs26.x` にする
- [ ] 2.2 `buildspec.yml` の `runtime-versions` を `nodejs: 26` にする
- [ ] 2.3 `.node-version` を `26` にし、`package.json` と `lambda/photo-resize/package.json` の `engines` を `>=26.0.0` にする（design 決定2）
- [ ] 2.4 `terraform/modules/publish/variables.tf` の `build_image` の説明と、README の必要なツールの表を直す
- [ ] 2.5 版が 22 のまま残っている箇所が無いことを、リポジトリを横断して確かめる

## 3. 手元で確かめる

- [ ] 3.1 Node 26 で依存を入れ直し、`npm run check` が 1.2 と同じ結果になることを確かめる
- [ ] 3.2 Node 26 で `npm run build -- staging` を行い、`dist/` が 1.3 と一致することを確かめる

## 4. staging

- [ ] 4.1 `terraform plan` で、変わるのが2関数の `runtime` だけであることを確かめてから `terraform apply` する
- [ ] 4.2 `npm run deploy:lambda -- staging` と `npm run deploy:editor -- staging` を行い、`terraform plan` が差分を出さないことを確かめる（design 決定3）
- [ ] 4.3 1.4 の写真の元写真をアップロード用バケットで自分自身へコピーし直して変換を起こし、4サイズが 1.4 と一致すること、目録の `createdAt` が動いていないことを確かめる
- [ ] 4.4 編集アプリケーションの `/login` が応答し、`/auth/login` が Google へ転送することを確かめる
- [ ] 4.5 このブランチを `--source-version` に指定して公開手続きを起動し、Node 26 でビルドと配信が通ることを確かめる

## 5. production

- [ ] 5.1 `terraform plan` で、変わるのが2関数の `runtime` だけであることを確かめてから `terraform apply` する
- [ ] 5.2 `npm run deploy:lambda -- production` と `npm run deploy:editor -- production` を行い、`terraform plan` が差分を出さないことを確かめる
- [ ] 5.3 production の写真を1枚選び、4.3 と同じ手順で再変換し、派生画像が変わらないことを確かめる
- [ ] 5.4 編集アプリケーションの `/login` と `/auth/login` を 4.4 と同じく確かめる
- [ ] 5.5 手元から Node 26 で `npm run build -- production` を行い、配信中の S3 の中身と突き合わせる（design 決定5）
- [ ] 5.6 5.5 で差が無ければ、このブランチを `--source-version` に指定して production の公開手続きを起動し、Node 26 でビルドと配信が通ることを確かめる。差があれば起動せず、持ち主に委ねる
- [ ] 5.7 両アカウントの Lambda が4つとも `nodejs26.x` になったことを確かめる
