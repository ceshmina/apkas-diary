## Context

動機は [proposal.md](proposal.md) の Why にある。ここでは、どの版に上げるか、どこまでを同じ版に揃えるか、どの順で適用し何をもって「変わっていない」と言うかを決める。

Node の版が現れる場所は4つある。

| 場所 | いまの値 | 決めているもの |
| --- | --- | --- |
| Terraform の `runtime`（2関数） | `nodejs22.x` | Lambda 上の Node。`function.jsonnet` は tfstate から読むだけ |
| `buildspec.yml` の `runtime-versions` | `nodejs: 22` | 公開ボタンから配るときのビルド |
| `.node-version` | `22` | 手元のビルド。lambroll で載せる配布物もここで作る |
| `engines`（ルートと写真変換） | `>=22.0.0` | 上の3つの下限の表明 |

`buildspec.yml` には「`.node-version` と揃える。ずれると手元と違う結果が出うる」とある。ボタンから配ったものと手元から配ったものが食い違わない、というのがこのリポジトリの公開手続きの前提である（`site-publishing`）。

Node に依存する部分のうち native binding を持つのは2つ。写真変換の sharp と、編集アプリケーションの Markdown プロセッサ（satteri）。どちらも Node-API で作られており、Node の版ごとに作り直す必要はない。

## Goals / Non-Goals

**Goals:**

- 4つの場所すべてが同じ版（26）を指すこと。
- 適用の前後で、同じデータから同じ配信物ができることを、目視ではなく突き合わせで示すこと。
- staging で確かめてから production に進むこと。

**Non-Goals:**

- 依存の版を動かすこと（proposal のスコープ外）。
- 手元の nvm などの既定の版を切り替えること。`.node-version` を読む道具に任せる。

## Decisions

### 決定1：移行先は Node 26（`nodejs26.x`）

Lambda のサポート終了は、24 が 2028-04-30、26 が 2029-04-30 である。24 にすると、今回の作業から1年半ほどで同じ予告がまた届く。26 は既に LTS の期間に入っており、公開手続きの CodeBuild イメージ（`amazonlinux-aarch64-standard:3.0`）も 26 を持っている。

**代替案：24 にする。** 採らない。24 を選ぶ理由は「より長く使われてきた」ことだが、このリポジトリの依存はどれも版の上限を置いておらず、26 で困る具体的な理由がない。困ったら staging で分かる。

### 決定2：Lambda だけでなく、4つの場所を一度に揃える

Lambda のランタイムだけを上げれば予告への対応としては足りる。しかしそうすると、lambroll で載せる配布物は Node 22 で作られ Node 26 で動くことになり、公開ボタンのビルドは Node 22 のまま残る。版が2つ混ざる状態を、意図せずに作ることになる。

`buildspec.yml` の「`.node-version` と揃える」は、この混在を防ぐための決まりである。Lambda の版もその並びに入れ、4つを1つの変更で動かす。

`engines` も `>=26.0.0` に上げる。下限を 22 のまま残すと、手元が 22 のままでも何も言われずにビルドでき、決定2で揃えた意味がなくなる。npm は `engines` を満たさないとき警告を出すだけなので、作業が止まることはない。

### 決定3：ランタイムの切り替えは Terraform、配布物の作り直しは lambroll、の順

`runtime` は Terraform が唯一の宣言元である。順序は次のとおり。

1. `terraform apply` でランタイムだけを `nodejs26.x` にする。コードは `ignore_changes` にあるので、いま載っている配布物のまま Node 26 で動き始める。
2. `npm run deploy:lambda` / `npm run deploy:editor` で、Node 26 で作り直した配布物を載せる。lambroll は tfstate から `nodejs26.x` を読むので、関数の設定は 1 と同じ値になる。
3. `terraform plan` が差分を出さないことを確かめる。

逆順（先に lambroll）は取れない。lambroll は tfstate の `runtime` を読むので、apply の前に走らせても `nodejs22.x` のまま載るだけである。

1 と 2 のあいだ、関数は Node 22 で作った配布物を Node 26 で動かしている。どちらの配布物も純粋な JavaScript と Node-API の binding でできており、版の違いで読み込めなくなるものはない。万一動かなくても、1 の時点で気づけば `runtime` を戻して apply すれば元に戻る。

### 決定4：「変わっていない」は生成物の突き合わせで示す

この変更は配信物を変えないはずのものなので、変えていないことを直接比べる。

- **サイト**: 同じ環境の同じデータから、Node 22 と Node 26 でそれぞれビルドし、`dist/` を突き合わせる。日別ページの整形は編集アプリケーションのプレビューと同じ `renderMarkdown()` を通るので、プレビューの整形が Node 26 で変わらないこともここで分かる。
- **写真の派生画像**: staging で既にある写真を1枚選び、アップロード用バケットの元写真を自分自身へコピーし直して変換を起こす。できた4サイズを、Node 22 のときに作られていたものと突き合わせる。目録への記録は `createdAt` を `if_not_exists` で包んであり、作り直しで投入日時が動くことはない。
- **編集アプリケーション**: 認証を通らなくても応答する `/login` と `/auth/login`（Google への転送。SSM から設定を読めていることも分かる）を確かめる。ログインの先は人が確かめる。
- **公開手続き**: staging で、このブランチを `--source-version` に指定して CodeBuild を起動し、Node 26 でビルドと配信が通ることを確かめる。マージの前に、ボタンと同じ経路を通せる。

### 決定5：production の公開手続きは、配信物が変わらないことを確かめてから起動する

production でも staging と同じく、このブランチを `--source-version` に指定して公開手続きを起動し、マージの前に Node 26 で通ることを確かめる。マージの後に確かめる形にすると、確かめた結果を記録する場所が PR の外になる。

公開は「いま公開状態にあるエントリをすべて配り直す」操作なので、まだ配っていない公開済みのエントリがあれば、それも一緒に表に出る。走らせる前に、手元から production を Node 26 でビルドし、配信中の S3 の中身と突き合わせる。差がなければ、公開を走らせても配信物は変わらない。差があれば、走らせずに持ち主に委ねる。

## Risks / Trade-offs

- [Node 26 で挙動の変わった API を、依存かこのリポジトリが使っている] → 決定4の突き合わせで差として現れる。staging で止まり、production には進まない。
- [lambroll のデプロイ後、`terraform plan` に差分が出る] → このリポジトリの既存の見張りがそのまま効く。`runtime` は ignore していないので、lambroll と Terraform の値がずれていれば plan に出る。
- [マージ前にボタンを押すと、公開は `main` の Node 22 のビルドで走る] → 問題にならない。生成物が同じであることは決定4で示してある。マージ後に Node 26 へ切り替わる。
- [手元に Node 26 が無い] → `.node-version` を読む道具（nvm など）で入れる。README の必要なツールの表に書く。

## Migration Plan

1. 手元を Node 26 にし、`npm run check` と staging のビルドの突き合わせ（Node 22 / 26）を行う。
2. staging: `terraform apply` → `deploy:lambda` / `deploy:editor` → `terraform plan` が無差分。写真の再変換、編集アプリケーションの応答、ブランチ指定の CodeBuild を確かめる。
3. production: 同じ順で適用し、写真の再変換と編集アプリケーションの応答を確かめる。決定5の手順で、ブランチ指定の公開手続きを確かめる。
4. change を archive し、マージする。

**戻し方**: `runtime` を `nodejs22.x` に戻して apply し、Node 22 で配布物を作り直して載せる。2027-08-31 までは 22 に戻せる。
