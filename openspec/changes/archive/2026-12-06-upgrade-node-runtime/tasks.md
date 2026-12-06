## 1. 上げる前の控え

- [x] 1.1 両アカウントの Lambda が4つとも `nodejs22.x` であること、コード管理の外にある関数が無いことを `aws lambda list-functions` で確かめる
  - ap-northeast-1 に `apkas-diary-{editor,photo-resize}-{staging,production}` の4つだけ。us-east-1 には1つも無い。
- [x] 1.2 Node 22 で `npm ci` と `npm --prefix lambda/photo-resize install` を行い、`npm run check` の結果を控える
  - Node 22.23.2。`astro check` は2回とも 66 ファイルで 0 errors / 0 warnings / 0 hints、Biome は 74 ファイルで指摘なし、Lambda の `tsc --noEmit` も通る。
- [x] 1.3 Node 22 で `npm run build -- staging` を行い、`dist/` を控える（design 決定4）
  - 409 ページ、`dist/` は 772 ファイル。本文の書き出し（25 件）も控えた。
- [x] 1.4 staging の写真を1枚選び、配信用バケットにある4サイズの派生画像を控える（design 決定4）
  - `2024/09/29/20240929-114950.jpg`（20MB の実写）。派生画像は 2026-08-14 に作られたもので、6,084 / 156,552 / 679,652 / 2,728,024 バイト。目録の `createdAt` は `2026-08-14T04:51:34.111Z`。
  - 載っている配布物の sharp は 0.35.3 で、lockfile と同じ。

## 2. 版を上げる

- [x] 2.1 `terraform/modules/photos/main.tf` と `terraform/modules/editor/main.tf` の `runtime` を `nodejs26.x` にする
- [x] 2.2 `buildspec.yml` の `runtime-versions` を `nodejs: 26` にする
- [x] 2.3 `.node-version` を `26` にし、`package.json` と `lambda/photo-resize/package.json` の `engines` を `>=26.0.0` にする（design 決定2）
  - 2つの lockfile のルートにある `engines` の写しも、Node 26 の `npm install --package-lock-only` で揃えた。変わったのはその1行ずつで、依存の版は動いていない。
- [x] 2.4 `terraform/modules/publish/variables.tf` の `build_image` の説明と、README の必要なツールの表を直す
- [x] 2.5 版が 22 のまま残っている箇所が無いことを、リポジトリを横断して確かめる
  - `nodejs22` / `Node 22` / `>=22` などで横断し、残っているのは lockfile の中の依存自身の `engines`（astro の `>=22.12.0` など）と、archive 済みの change の記録だけ。

- [x] 2.6 両環境の `versions.tf` で AWS プロバイダの制約を `~> 6.75` に上げ、lockfile を 6.75.0 にする（design 決定3a）
  - 4.1 の plan で、6.57.1 が `nodejs26.x` を runtime の検証で拒んだことから足したタスク。
  - lockfile は linux / darwin の amd64・arm64 のハッシュを持たせた。`init -upgrade` が一緒に上げた archive（2.8.0 → 2.8.1）は元に戻してある。

## 3. 手元で確かめる

- [x] 3.1 Node 26 で依存を入れ直し、`npm run check` が 1.2 と同じ結果になることを確かめる
  - Node 26.14.0（npm 11.21.3）。結果は 1.2 と同じ。
  - この npm は `npm ci` のたびに、esbuild の postinstall が `allowScripts` で承認されていないと警告する。警告だけで、postinstall は走っている（`node_modules/esbuild/bin/esbuild` が x86-64 の実行ファイルに置き換わっている）。
- [x] 3.2 Node 26 で `npm run build -- staging` を行い、`dist/` が 1.3 と一致することを確かめる
  - 409 ページ。`dist/` の 772 ファイルと本文の書き出し 25 件が、1.3 と1バイトも違わない。ビルドの出力に Node の非推奨の警告は無い。

## 4. staging

- [x] 4.1 `terraform plan` で、変わるのが2関数の `runtime` だけであることを確かめてから `terraform apply` する
  - 最初の plan は、プロバイダ 6.57.1 が `nodejs26.x` を拒んで失敗した（2.6）。6.75.0 にしたあとの plan は `0 to add, 2 to change, 0 to destroy` で、変わるのは2関数の `runtime` だけ。
- [x] 4.2 適用の後に `terraform plan` が差分を出さないことを確かめる。配布物は作り直さない（design 決定3）
  - `No changes`。2関数の `CodeSha256` は適用の前に取り寄せた配布物のものと同じで、コードは触れられていない。
- [x] 4.3 1.4 の写真の元写真をアップロード用バケットで自分自身へコピーし直して変換を起こし、4サイズが 1.4 と一致すること、目録の `createdAt` が動いていないことを確かめる
  - ログに `INIT_START Runtime Version: nodejs:26.mainline.v97`。コピーから約9秒で4サイズが作り直され、4つとも 1.4 と1バイトも違わない。
  - 目録で変わったのは `renderedAt` と `updatedAt` だけ。`createdAt` は `2026-08-14T04:51:34.111Z` のまま。`exif` はマップの並びが違って見えるだけで、値は同じ。
  - アップロード用バケットはバージョニングされているので、コピーの前の元写真も旧版として残っている。
- [x] 4.4 編集アプリケーションの `/login` が応答し、`/auth/login` が Google へ転送することを確かめる
  - `/login` が 200、`/auth/login` が `accounts.google.com` への 302（`redirect_uri` は `admin.dev.apkas.net/auth/callback`）、`/` が `/login` への 302、`/_astro/` の CSS が 200。ログに `nodejs:26.mainline.v97` での起動。
- [x] 4.5 このブランチを `--source-version` に指定して公開手続きを起動し、Node 26 でビルドと配信が通ることを確かめる
  - `nodejs` の `26` が選ばれ、`v26.13.0` で 409 ページを作って配信まで通った（31 秒）。
  - 配信後の S3 の 772 オブジェクトは、キーの集合も ETag（MD5）も手元の Node 26 のビルドと一致する。手元のビルドは 3.2 で Node 22 のものと一致しているので、ボタンから配っても Node 22 のときと同じサイトが出る。
  - CodeBuild の npm も esbuild の postinstall について 3.1 と同じ警告を出す。

## 5. production

- [x] 5.1 `terraform plan` で、変わるのが2関数の `runtime` だけであることを確かめてから `terraform apply` する
  - `0 to add, 2 to change, 0 to destroy`。変わるのは2関数の `runtime` だけ。
- [x] 5.2 適用の後に `terraform plan` が差分を出さないことを確かめる
  - `No changes`。2関数の `CodeSha256` は適用の前と同じ。
- [x] 5.3 production の写真を1枚選び、4.3 と同じ手順で再変換し、派生画像が変わらないことを確かめる
  - `2026/10/12/20261012-1R300494.jpg`。いま載っている配布物で 2026-10-12 に変換されたもの。元写真の `ContentType` は `binary/octet-stream` だったので、コピーでもその値を保った。
  - `nodejs:26.mainline.v97` で作り直された4サイズ（6,186 / 73,114 / 251,328 / 794,842 バイト）は、4つとも元と1バイトも違わない。目録で変わったのは `renderedAt` と `updatedAt` だけで、`createdAt` は `2026-10-12T12:48:30.860Z` のまま。
- [x] 5.4 編集アプリケーションの `/login` と `/auth/login` を 4.4 と同じく確かめる
  - `/login` が 200、`/auth/login` が `accounts.google.com` への 302（`redirect_uri` は `admin.apkas.net/auth/callback`）、`/` が `/login` への 302、CSS が 200。ログに `nodejs:26.mainline.v97` での起動。
- [x] 5.5 手元から Node 26 で `npm run build -- production` を行い、配信中の S3 の中身と突き合わせる（design 決定5）
  - 1,577 ページ、本文の書き出し 1,159 件。`dist/` の 1,940 ファイルは、配信中の S3 の 1,940 オブジェクトとキーの集合も ETag（MD5）も一致する。公開手続きを走らせても配信物は変わらない。
  - Lambda の適用（5.1）より先に行った。読むだけで、production の何も変えない。
- [x] 5.6 5.5 で差が無ければ、このブランチを `--source-version` に指定して production の公開手続きを起動し、Node 26 でビルドと配信が通ることを確かめる。差があれば起動せず、持ち主に委ねる
  - 起動の直前にもう一度ビルドして突き合わせ、差が無いことを確かめた。
  - `nodejs` の `26` が選ばれ、`v26.13.0` で 1,577 ページのビルドまで通った。**配信の段は、production への反映に求める確認（`DIARY_DEPLOY_CONFIRMED`）が無いので止まった。** 同期の前に止まっており、配信物には触れていない。
  - 確認を付けて起動し直すことはしていない。その確認は人が公開を決めるためのもので、編集アプリケーションでは確認の画面を経たときにだけ付く。
  - 配信の段は aws CLI の `s3 sync` と CloudFront の無効化で、Node の版によらない。Node 26 のビルドから配信までの通しは 4.5 の staging で確かめてある。production で初めて通しになるのは、マージ後に公開ボタンを押したとき。
- [x] 5.7 両アカウントの Lambda が4つとも `nodejs26.x` になったことを確かめる
