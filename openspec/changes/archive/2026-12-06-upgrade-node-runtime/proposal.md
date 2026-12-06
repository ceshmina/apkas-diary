## Why

Lambda の Node.js 22 ランタイム（`nodejs22.x`）が 2027-05-30 にサポートを終える。AWS からはその予告が届いており、このリポジトリの関数は4つともこれに載っている（写真変換と編集アプリケーション × staging / production）。終了後も関数は動き続けるが、ランタイムへのセキュリティ更新が止まり、2027-08-31 からは関数を更新できなくなる。**更新できない関数は lambroll でデプロイできない**ので、その日を過ぎると画面の修正も写真変換の修正も配れなくなる。

Node.js 22 そのものも 2027-04-30 に upstream のサポートを終える。手元とビルド（`.node-version` と CodeBuild の `runtime-versions`）も同じ時期に古くなる。

## What Changes

**Node.js の版を、Lambda・CodeBuild・手元のすべてで 22 から 26 に上げる。**

- Lambda の2関数のランタイムを `nodejs22.x` から `nodejs26.x` にする。宣言しているのは Terraform だけで、`function.jsonnet` は tfstate から読むので、直すのは Terraform の2か所で足りる。
- 公開手続きの `buildspec.yml` の `runtime-versions` を `nodejs: 26` にする。
- `.node-version` を `26` にし、`package.json` と `lambda/photo-resize/package.json` の `engines` を `>=26.0.0` にする。
- 版に触れている記録（README の必要なツール、公開手続きのイメージの説明）を直す。

移行先を 24 ではなく 26 にするのは、24 が 2028-04-30 に Lambda のサポートを終えるためである。1年あまりで同じ作業をもう一度することになる。26 は 2029-04-30 まで使える。

### スコープ外

- **依存の更新。** astro・vite・sharp・AWS SDK は、いずれも Node の版に上限を置いていない。版を上げるために依存を動かす必要はなく、混ぜると何で挙動が変わったのかが読めなくなる。
- **Lambda Web Adapter のレイヤーの版。** Node の版とは独立している。
- **CodeBuild のイメージ。** いまの `amazonlinux-aarch64-standard:3.0` が Node 26 を持っている。
- **CloudFront Functions（`cloudfront-js-2.0`）。** Lambda のランタイムとは別物で、今回の予告の対象ではない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

なし。spec は Node の版に触れておらず、この変更で利用者から見える挙動も変わらない。実行基盤の版を、サポートの続く版に差し替えるだけである。

したがって `.openspec.yaml` に `skip_specs: true` を置く。

## Impact

**Lambda**

- `terraform/modules/photos/main.tf`: `aws_lambda_function.resize` の `runtime`。
- `terraform/modules/editor/main.tf`: `aws_lambda_function.editor` の `runtime`。
- 適用はランタイムの設定だけを変え、コードには触れない（`filename` / `source_code_hash` は `ignore_changes` にある）。載っている配布物を作り直さずに Node 26 で動かす。作り直すと依存の版まで動くためで、理由は design 決定3。

**Terraform**

- `terraform/envs/{staging,production}/versions.tf` と `.terraform.lock.hcl`: AWS プロバイダを 6.57.1 から 6.75.0 へ。6.57.1 は `nodejs26.x` を受け付けない（design 決定3a）。

**公開手続き**

- `buildspec.yml`: `runtime-versions`。CodeBuild は GitHub の `main` から取るので、ボタンから配るものが Node 26 になるのはマージの後である。
- `terraform/modules/publish/variables.tf`: `build_image` の説明文。インフラは変わらない。

**手元**

- `.node-version`、`package.json` と `lambda/photo-resize/package.json` の `engines`。
- `README.md`: 必要なツールの表。

**配信物**

- 変わらない。同じデータからは Node 22 と同じサイトと派生画像ができることを、生成物の突き合わせで確かめる。
