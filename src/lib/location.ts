/**
 * エントリに書かれた場所の読み方。場所の一覧（`/locations`）を日本と海外に分けるために使う。
 *
 * **場所を解釈するのはここだけである。** エントリは場所を1つの文字列のまま持ち、都市や国と
 * いった構造を仮定しない（`store/entry.ts` の `location`）。書ける値を制限することも、保存
 * した値を書き換えることもしない。だから、どんな値が来てもここで答えが出るようにしておく。
 */

import { slugOf } from './slug.js'

/** 場所の区分。`other` は国の分からないもの。 */
export type LocationRegion = 'japan' | 'overseas' | 'other'

/** 日本を指す書き方。`slugOf()` を通した形で持つ。 */
const JAPAN: readonly string[] = ['japan', '日本']

/**
 * 最後のカンマより後ろを国とみなし、日本か海外かを決める。
 *
 *   Osaka, Japan          ->  japan
 *   Seoul, South Korea    ->  overseas
 *   Osaka                 ->  other
 *
 * **国の分からない値を海外に入れない。** `Osaka` とだけ書いた日を海外に並べると、事実と違う
 * ことを公開することになる。
 *
 * 国名の一覧は持たない。書いてあって日本でなければ海外である。大文字小文字・空白・記号の
 * 違いは、1つのページにまとめるときと同じ規則（`slugOf()`）で無視する。
 */
export function regionOf(location: string): LocationRegion {
  const comma = location.lastIndexOf(',')
  const country = comma === -1 ? undefined : slugOf(location.slice(comma + 1))

  if (!country) return 'other'
  return JAPAN.includes(country) ? 'japan' : 'overseas'
}
