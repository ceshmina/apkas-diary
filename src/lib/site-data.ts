/**
 * 公開サイトの生成に使うデータ。
 *
 * **このモジュールが、公開サイトのビルドにおけるデータ入力のすべてである。**
 * 入力は2つある。日記のエントリと、写真の目録。
 *
 * エントリの入力は `listAllPublished()`（GSI1 の Query）だけに限る。GSI1 は下書きを
 * 載せない（sparse index）ため、ここから先に下書きは一切流れてこない。
 * 年別・月別・月日別といった切り口はすべて、この1回の取得結果をメモリ上で
 * まとめ直して作る。
 *
 * ベーステーブルを引く `listByYear` などをサイト生成から呼んではならない。
 * それらは下書きを含むため、公開状態でのフィルタが必要になり、
 * 「フィルタが存在しないから下書きが漏れない」という保証が失われる。
 *
 * 写真の目録は、撮影機材を出すために読む。使い道は、拡大表示の1行（`photoEquipment()`）と、
 * 機材別の集計（`equipmentArchives()`）の2つで、**目録を引くのは両方あわせて1度だけである。**
 * **入力が2つになっても、下書きが漏れうる経路は1本のままである。**
 *
 *   - エントリの取得は `listAllPublished()` の1本だけで、ここは1文字も変わっていない。
 *   - 写真は公開・下書きの区別を持たない。写真は日記に属するのであって、公開状態を
 *     持たない。
 *   - 目録を引く日付は、**公開済みエントリの本文に現れた写真のもの**だけである。下書きの
 *     本文はこの経路に入らないので、下書きにしか貼られていない写真の日付は引かれない。
 *     仮に引いたとしても、引き当ては本文の URL で行うので、公開ページに現れない写真の
 *     記録が生成物に出ることはない。
 *
 * 一覧に並べる縮小画像（`thumbnailsOf()`）は、**入力を増やさない**。受け取ったエントリの
 * 本文を整形して、そこに写真として出るものを拾うだけである。一覧に渡るエントリはどれも
 * `publishedEntries()` から切り出したものなので、下書きの本文に貼られた写真が一覧に
 * 現れることはない。目録も引かない。URL を組み立てるのに要るものは本文の URL だけで揃う。
 *
 * 機材別の集計も、入力を増やさない。**起点は公開済みエントリで、目録の側から始めない。**
 * 目録から始めると、本文に出ていない写真や下書きにだけ貼られた写真の機材が、ページや件数に
 * なってしまう。エントリから始めれば、そういう写真は集計に最初から現れない。
 *
 * 場所別の集計（`locationArchives()`）が読むのは、公開済みエントリに書かれた場所だけである。
 * 目録は引かず、写真の記録から場所を補うこともしない。
 */

import { monthDayOf, yearMonthOf, yearOf } from './date.js'
import { photoUrl, recentCount } from './env.js'
import { type Equipment, equipmentOf, equipmentPartsOf } from './equipment.js'
import { type LocationRegion, regionOf } from './location.js'
import { imageSourcesOf, renderMarkdown } from './markdown.js'
import { mapWithConcurrency } from './parallel.js'
import { photoDateOf, photoPathFromUrl, photoPathOf, photoUrlOfPath } from './photo.js'
import { slugOf } from './slug.js'
import { byDateAsc, byDateDesc, type Entry } from './store/entry.js'
import { listPhotosByDate } from './store/photo.js'
import { listAllPublished } from './store/queries.js'

let cached: Promise<Entry[]> | undefined

/**
 * 公開済みエントリの全件（日付の昇順）。
 *
 * Astro は getStaticPaths をルートごとに呼ぶため、取得結果を使い回す。
 */
export function publishedEntries(): Promise<Entry[]> {
  if (!cached) {
    cached = listAllPublished()
  }
  return cached
}

/**
 * 目録を引くとき、同時に走らせる本数。
 *
 * 写真のある日の数だけ往復が要る（数百本）。順に回すと1本あたりの待ちがそのまま総時間に
 * なり、全部並べると1回のビルドで数百の接続を一度に開くことになる。待ち時間だけを重ねる
 * ちょうどの幅にする。
 */
const PHOTO_CONCURRENCY = 8

/** 本文に現れる写真の URL。Markdown の `![](...)` も、本文に直接書かれた `<img src="...">` も拾う。 */
const PHOTO_URL_PATTERN = /https?:\/\/[^\s)"'<>]+/g

/** 目録から引いた、1枚の写真の撮影機材。 */
interface PhotoEquipment extends Equipment {
  /** 拡大表示に出す1行。 */
  label: string
}

let photoEquipmentByPath: Promise<Map<string, PhotoEquipment>> | undefined

/**
 * 配信パスから、その写真の撮影機材を引く表。機材の記録が無い写真は載らない。
 *
 * ビルド中に1度だけ作り、拡大表示と機材別の集計が同じものを見る（`publishedEntries()` と
 * 同じ流儀）。
 *
 * 引くのは**公開済みエントリの本文に写真が現れた日**だけである。全件の走査はしない。
 * `src/lib/store/queries.ts` が「走査は公開サイトの生成の経路には現れない」「写真が
 * 増えるほどサイトの生成が重くなる、という結び付きは生じない」と書いているとおりで、
 * **日付ごとに引けば、増えるのは写真のある日の数であって枚数ではない。** 1日に何枚
 * 貼っても往復は1回で済む。
 *
 * 日付を**エントリの日付ではなく URL から**取るのは、本文が別の日の写真を指せるため。
 * いまは投入も移行も「日記の日付に置く」規約で動いているので実際には一致するが、一致を
 * 前提にすると、**一致しなくなった日に機材が静かに出なくなる**。URL から取れば前提が要らない。
 *
 * 突き合わせに配信パスを使う理由は `photoPathFromUrl` のコメントを参照（URL から元写真の
 * キーは導けない）。**両側とも `photoPathOf` から前向きに組み立てる。**
 */
function equipmentByPath(): Promise<Map<string, PhotoEquipment>> {
  if (!photoEquipmentByPath) {
    photoEquipmentByPath = buildEquipmentByPath()
  }
  return photoEquipmentByPath
}

async function buildEquipmentByPath(): Promise<Map<string, PhotoEquipment>> {
  const base = photoUrl()
  const entries = await publishedEntries()

  const dates = new Set<string>()
  for (const entry of entries) {
    for (const url of entry.body.match(PHOTO_URL_PATTERN) ?? []) {
      const path = photoPathFromUrl(base, url)
      const date = path ? photoDateOf(path) : undefined
      if (date) dates.add(date)
    }
  }

  const found = new Map<string, PhotoEquipment>()
  const days = await mapWithConcurrency([...dates], PHOTO_CONCURRENCY, (date) =>
    listPhotosByDate(date),
  )

  for (const photos of days) {
    for (const photo of photos) {
      const label = equipmentOf(photo.exif)
      if (label) {
        found.set(photoPathOf(photo.sourceKey), { ...equipmentPartsOf(photo.exif), label })
      }
    }
  }
  return found
}

let photoLabel: Promise<(src: string) => string | undefined> | undefined

/**
 * 本文の `img` の `src` から、拡大表示に出す撮影機材の1行を引く関数。
 *
 * **Map ではなく関数を返す。** 整形（`src/lib/markdown.ts`）は本文の `src` しか持って
 * おらず、そこから何を鍵にして引くかは写真の URL の規約の話である。関数にしておけば、
 * 規約を知っているのはここと `src/lib/photo.ts` だけで済み、整形は「引ければ付ける」
 * だけを知っていればよい。
 *
 * **同じ関数を返し続ける。** 整形は渡された関数ごとに処理系を1つ作って使い回すので、
 * 呼ばれるたびに作り直すと、1,000を超える日別ページのそれぞれで処理系を作ることになる。
 */
export function photoEquipment(): Promise<(src: string) => string | undefined> {
  if (!photoLabel) {
    photoLabel = buildPhotoLabel()
  }
  return photoLabel
}

async function buildPhotoLabel(): Promise<(src: string) => string | undefined> {
  const base = photoUrl()
  const found = await equipmentByPath()

  return (src) => {
    const path = photoPathFromUrl(base, src)
    return path ? found.get(path)?.label : undefined
  }
}

const photoPaths = new Map<string, Promise<string[]>>()

/**
 * エントリの本文に写真として出るものの配信パス。本文に現れる順に並び、同じ写真は1度だけ
 * 現れる。写真のないエントリでは空の配列。
 *
 * **何が写真として出ているかを、ここで1度だけ決める。** 一覧の縮小画像と、機材別の集計が
 * 共にこれを読む。
 *
 * 拾うのは、日別ページと同じ整形を通した HTML の `img` である（`imageSourcesOf` の
 * コメント）。そのうち日記の写真の配信 URL だけを残し、配信パスで重複を除く。外部の
 * サイトの画像は `photoPathFromUrl` が `undefined` を返すので落ちる。
 *
 * 整形は機材の引き当てを渡さずに行う。一覧が要るのは `src` だけで、引き当てを渡すと
 * 目録を読み終えるまで待つことになる。
 *
 * **エントリの日付ごとに1度だけ作る。** トップ・年別・月別・月日ページ・機材別と場所別の
 * アーカイブは同じエントリを繰り返し載せるが、整形は1件につき1度で済む。1日1件なので、
 * 日付で一意に決まる。
 */
function photoPathsOf(entry: Entry): Promise<string[]> {
  let found = photoPaths.get(entry.date)
  if (!found) {
    found = buildPhotoPaths(entry.body)
    photoPaths.set(entry.date, found)
  }
  return found
}

async function buildPhotoPaths(body: string): Promise<string[]> {
  const base = photoUrl()
  const paths = new Set<string>()
  for (const src of imageSourcesOf(await renderMarkdown(body))) {
    const path = photoPathFromUrl(base, src)
    if (path) paths.add(path)
  }
  return [...paths]
}

function thumbnailUrlOf(path: string): string {
  return photoUrlOfPath(photoUrl(), 'thumbnail', path)
}

/** エントリの一覧に並べる縮小画像（`thumbnail`）の URL。並びは `photoPathsOf()` と同じ。 */
export async function thumbnailsOf(entry: Entry): Promise<string[]> {
  return (await photoPathsOf(entry)).map(thumbnailUrlOf)
}

/** 1つの名称（機材か場所）でまとめた日記。 */
export interface Archive {
  /** 見せる名称。最も多く記録された字面で、読み替えはしない。 */
  name: string
  /** URL の最後の段。名称だけから決まる（`slugOf()`）。 */
  slug: string
  /** アーカイブのページ。 */
  href: string
  /** 公開済みエントリ。新しい順。 */
  entries: Entry[]
}

/** 1つの機材（カメラかレンズ）と、それで撮った写真を本文に含む日記。 */
export interface EquipmentArchive extends Archive {
  /** エントリの日付ごとの、この機材で撮った写真の縮小画像の URL。本文に現れる順。 */
  thumbnails: Map<string, string[]>
}

/** 1件のエントリに現れる機材。それぞれ、本文に初めて現れる順。 */
export interface EntryEquipment {
  cameras: EquipmentArchive[]
  lenses: EquipmentArchive[]
}

export interface EquipmentArchives {
  /** 件数の多い順。同数なら名称の順。 */
  cameras: EquipmentArchive[]
  lenses: EquipmentArchive[]
  /** エントリの日付ごと。機材の記録を持つ写真のないエントリは載らない。 */
  byDate: Map<string, EntryEquipment>
}

let archives: Promise<EquipmentArchives> | undefined

/**
 * 機材別の集計。ビルド中に1度だけ作る。
 *
 * **アーカイブのページ・機材の一覧・日別ページの撮影機材が、すべてこの1つの結果を読む。**
 * 日別ページに機材が出るのは、その機材のアーカイブにそのエントリを足したときだけなので、
 * 行き先のない導線も、元のエントリのないアーカイブも作れない。2つの処理が同じ結論になる
 * ことを確かめるのではなく、結論を1つにしてある。
 */
export function equipmentArchives(): Promise<EquipmentArchives> {
  if (!archives) {
    archives = buildEquipmentArchives()
  }
  return archives
}

async function buildEquipmentArchives(): Promise<EquipmentArchives> {
  const equipmentOfPath = await equipmentByPath()
  const entries = [...(await publishedEntries())].sort(byDateDesc)
  const pathsOfEntries = await Promise.all(entries.map(photoPathsOf))

  const cameras = new ArchiveTally('/cameras', withThumbnails)
  const lenses = new ArchiveTally('/lenses', withThumbnails)
  const byDate = new Map<string, EntryEquipment>()

  for (const [i, entry] of entries.entries()) {
    const used = { cameras: new Set<EquipmentArchive>(), lenses: new Set<EquipmentArchive>() }

    for (const path of pathsOfEntries[i] ?? []) {
      const { camera, lens } = equipmentOfPath.get(path) ?? {}
      const cameraArchive = addPhoto(cameras, camera, entry, path)
      const lensArchive = addPhoto(lenses, lens, entry, path)
      if (cameraArchive) used.cameras.add(cameraArchive)
      if (lensArchive) used.lenses.add(lensArchive)
    }

    if (used.cameras.size > 0 || used.lenses.size > 0) {
      byDate.set(entry.date, { cameras: [...used.cameras], lenses: [...used.lenses] })
    }
  }

  return { cameras: cameras.finish(), lenses: lenses.finish(), byDate }
}

function withThumbnails(archive: Archive): EquipmentArchive {
  return { ...archive, thumbnails: new Map() }
}

/** 写真を1枚、それを撮った機材のアーカイブに足す。 */
function addPhoto(
  tally: ArchiveTally<EquipmentArchive>,
  name: string | undefined,
  entry: Entry,
  path: string,
): EquipmentArchive | undefined {
  const archive = tally.add(name, entry)
  if (!archive) return undefined

  const photos = archive.thumbnails.get(entry.date)
  if (photos) {
    photos.push(thumbnailUrlOf(path))
  } else {
    archive.thumbnails.set(entry.date, [thumbnailUrlOf(path)])
  }
  return archive
}

/** 場所ごとの日記。 */
export interface LocationArchives {
  /** すべての場所。件数の多い順。同数なら名称の順。 */
  all: Archive[]
  /** 区分ごとの場所。並びは `all` と同じ。 */
  byRegion: Record<LocationRegion, Archive[]>
  /** エントリの日付ごと。場所を持たないエントリは載らない。 */
  byDate: Map<string, Archive>
}

let locations: Promise<LocationArchives> | undefined

/**
 * 場所別の集計。ビルド中に1度だけ作る。
 *
 * 機材別の集計と同じく、**場所のページ・場所の一覧・日別ページの導線が、すべてこの1つの
 * 結果を読む。** 日別ページに導線が出るのは、その場所のアーカイブにそのエントリを足した
 * ときだけなので、行き先のない導線は作れない。
 *
 * **場所を書いていない日は、どこにも数えない。** 書いていないことと、どこかにいたことは
 * 違う。
 */
export function locationArchives(): Promise<LocationArchives> {
  if (!locations) {
    locations = buildLocationArchives()
  }
  return locations
}

async function buildLocationArchives(): Promise<LocationArchives> {
  const tally = new ArchiveTally('/locations', (archive) => archive)
  const byDate = new Map<string, Archive>()

  for (const entry of [...(await publishedEntries())].sort(byDateDesc)) {
    const archive = tally.add(entry.location, entry)
    if (archive) byDate.set(entry.date, archive)
  }

  const all = tally.finish()
  // 区分は、まとめたあとの見せる名称で決める。画面に出ている字面と食い違わせない。
  const inRegion = (region: LocationRegion) => all.filter(({ name }) => regionOf(name) === region)

  return {
    all,
    byRegion: {
      japan: inRegion('japan'),
      overseas: inRegion('overseas'),
      other: inRegion('other'),
    },
    byDate,
  }
}

/** 名称ごとにエントリを集める。エントリは新しい順に渡す。 */
class ArchiveTally<T extends Archive> {
  readonly #basePath: string
  readonly #create: (archive: Archive) => T
  readonly #archives = new Map<string, T>()
  /** slug ごとの、記録された字面とその数。 */
  readonly #spellings = new Map<string, Map<string, number>>()

  /** `create` は、空のアーカイブに、それぞれの集計が持つものを足す。 */
  constructor(basePath: string, create: (archive: Archive) => T) {
    this.#basePath = basePath
    this.#create = create
  }

  /**
   * 記録を1つ足す。同じエントリを続けて足しても、一覧には1度だけ載る。名称の記録が
   * 無いとき、名称と呼べないときは何もしない。
   */
  add(name: string | undefined, entry: Entry): T | undefined {
    const slug = name && slugOf(name)
    if (!name || !slug) return undefined

    let archive = this.#archives.get(slug)
    if (!archive) {
      archive = this.#create({ name, slug, href: `${this.#basePath}/${slug}`, entries: [] })
      this.#archives.set(slug, archive)
    }

    if (archive.entries.at(-1) !== entry) archive.entries.push(entry)

    const spellings = this.#spellings.get(slug) ?? new Map<string, number>()
    spellings.set(name, (spellings.get(name) ?? 0) + 1)
    this.#spellings.set(slug, spellings)

    return archive
  }

  /** 見せる名称を決め、一覧に出す順に並べて返す。同じ数のときの順も、ビルドごとに変えない。 */
  finish(): T[] {
    for (const [slug, archive] of this.#archives) {
      const [mostUsed] = [...(this.#spellings.get(slug) ?? [])].sort(
        ([a, countA], [b, countB]) => countB - countA || compareText(a, b),
      )
      if (mostUsed) archive.name = mostUsed[0]
    }

    return [...this.#archives.values()].sort(
      (a, b) => b.entries.length - a.entries.length || compareText(a.name, b.name),
    )
  }
}

/** 文字列の順。実行環境の言語によって変わらない比べ方にする。 */
function compareText(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

function groupBy(entries: Entry[], keyOf: (entry: Entry) => string): Map<string, Entry[]> {
  const grouped = new Map<string, Entry[]>()
  for (const entry of entries) {
    const key = keyOf(entry)
    const bucket = grouped.get(key)
    if (bucket) {
      bucket.push(entry)
    } else {
      grouped.set(key, [entry])
    }
  }
  return grouped
}

/** 年（`2026`）ごと。 */
export async function entriesByYear(): Promise<Map<string, Entry[]>> {
  return groupBy(await publishedEntries(), (entry) => yearOf(entry.date))
}

/** 年月（`2026-08`）ごと。 */
export async function entriesByYearMonth(): Promise<Map<string, Entry[]>> {
  return groupBy(await publishedEntries(), (entry) => yearMonthOf(entry.date))
}

/** 月日（`08-01`）ごと。「N年前の今日」に使う。 */
export async function entriesByMonthDay(): Promise<Map<string, Entry[]>> {
  return groupBy(await publishedEntries(), (entry) => monthDayOf(entry.date))
}

/** 日付（`2026-08-01`）で1件。1日1件なので一意に決まる。 */
export async function entryByDate(): Promise<Map<string, Entry>> {
  const map = new Map<string, Entry>()
  for (const entry of await publishedEntries()) {
    map.set(entry.date, entry)
  }
  return map
}

/** 隣接するエントリへの導線に出す最小限。本文は運ばない。 */
export interface EntryLink {
  date: string
  title: string
}

/** エントリと、その両隣の公開済みエントリ。 */
export interface EntryNeighbors {
  entry: Entry
  /** 1つ新しいエントリ。最新のエントリでは存在しない。 */
  newer?: EntryLink
  /** 1つ古いエントリ。最古のエントリでは存在しない。 */
  older?: EntryLink
}

/**
 * 公開済みエントリの全件を、両隣とともに返す。
 *
 * 隣接は暦上の前日・翌日ではなく、公開済みエントリの並びの上での隣とする。
 * 日記の書かれない日のほうが多いため、暦で解くと導線の大半がエントリの
 * 存在しない日付を指してしまう。月や年をまたいで隣接することがある。
 *
 * 下書きは `publishedEntries()` に最初から含まれないため、隣接の解決に
 * 下書きが関与することはない。除外のためのフィルタもここには存在しない。
 *
 * 隣には日付とタイトルだけを持たせる。日別ページは1000件を超え、その1件ずつに
 * 前後2件ぶんの本文を持たせる意味がない。手元になければ誤って描画することもない。
 */
export async function entriesWithNeighbors(): Promise<EntryNeighbors[]> {
  const entries = await publishedEntries()

  // `publishedEntries()` は日付の昇順。1つ後ろが新しく、1つ前が古い。
  return entries.map((entry, i) => ({
    entry,
    newer: toEntryLink(entries[i + 1]),
    older: toEntryLink(entries[i - 1]),
  }))
}

function toEntryLink(entry: Entry | undefined): EntryLink | undefined {
  if (!entry) return undefined
  return { date: entry.date, title: entry.title }
}

/** トップページ用。新しい順。 */
export async function recentEntries(): Promise<Entry[]> {
  const entries = [...(await publishedEntries())]
  return entries.sort(byDateDesc).slice(0, recentCount())
}

/** エントリが存在する年の一覧。新しい順。 */
export async function years(): Promise<string[]> {
  return [...(await entriesByYear()).keys()].sort().reverse()
}

export type { Entry }
export { byDateAsc, byDateDesc }
