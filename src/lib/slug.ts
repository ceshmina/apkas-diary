/**
 * 名称から、アーカイブの URL の最後の段（slug）を作る。機材別（`/cameras/<機材>`・
 * `/lenses/<機材>`）と場所別（`/locations/<場所>`）が共有する。
 *
 *   FE 24-70mm F2.8 GM II  ->  fe-24-70mm-f2-8-gm-ii
 *   LUMIX G 25/F1.7        ->  lumix-g-25-f1-7
 *   Osaka, Japan           ->  osaka-japan
 *
 * **`.` を残してはならない。残したページは、生成されていても開けない。** CloudFront
 * Function（`terraform/modules/delivery/functions/rewrite-index.js`）が、最後の段に `.` を
 * 含むパスをファイルとみなし、`/index.html` を補わないためである。`astro preview` はこの
 * 関数を通らないので、手元では気づけない。`/` は段が分かれ、空白は符号化が要る。
 *
 * **slug は URL であると同時に、同じ機材・同じ場所かどうかを決める鍵でもある**
 * （`site-data.ts` の集計）。大文字小文字・空白・記号だけが違う名称は同じ slug になり、
 * 1つにまとまる。名称の側でまとめてから変換すると、そういう2つが別のもののまま同じ URL を
 * 奪い合う。
 *
 * **規則を変えると、機材と場所の公開済みの URL がどちらも切れる。**
 *
 * 字も数字も含まない名称からは作れない。`undefined` を返し、呼び出し側はアーカイブを
 * 作らない。
 */
export function slugOf(name: string): string | undefined {
  const slug = name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
  return slug || undefined
}
