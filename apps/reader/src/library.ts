import { v4 as uuid, v5 as stableUuid } from 'uuid'

import type { Annotation } from './annotation'
import { BookRecord, CoverRecord, DB, FileRecord, SyncRecord } from './db'

export interface BookDetails {
  book: Omit<
    BookRecord,
    'annotations' | 'definitions' | 'cfi' | 'percentage' | 'configuration'
  >
  cover: string | null
  asset: string
}

export function libraryWrite<T>(library: DB, write: () => Promise<T>) {
  return library.transaction(
    'rw',
    [library.books, library.covers, library.files, library.records],
    write,
  )
}

export async function recordChange(
  library: DB,
  key: string,
  bookId: string,
  value: unknown,
  removedAsset?: string,
) {
  const previous = await library.records.get(key)
  const json = JSON.stringify(value ?? null)
  if (previous && JSON.stringify(previous.value) === json) return

  await library.records.put({
    key,
    bookId,
    value: JSON.parse(json),
    stamp: Math.max(Date.now(), (previous?.stamp ?? 0) + 1),
    mutation: uuid(),
    pending: library.owner ? 1 : 0,
    removedAsset,
  })
}

export async function storeBook(
  library: DB,
  book: BookRecord,
  file: File,
  cover: string | null,
) {
  const {
    annotations = [],
    definitions = [],
    cfi,
    percentage,
    configuration,
    ...details
  } = book
  const id = book.id
  const asset = uuid()
  await libraryWrite(library, async () => {
    const previous = await library.books.get(id)
    const previousDetails = await library.records.get(`book/${id}`)
    await library.files.put({ id, file, asset })
    await library.covers.put({ id, cover })
    await library.books.put({ ...book, annotations, definitions })
    if (!library.owner) return

    await recordChange(
      library,
      `book/${id}`,
      id,
      { book: details, cover, asset },
      (previousDetails?.value as BookDetails | null)?.asset,
    )
    await recordChange(library, `progress/${id}`, id, {
      cfi,
      percentage,
      updatedAt: book.updatedAt,
    })
    await recordChange(
      library,
      `configuration/${id}`,
      id,
      configuration ?? null,
    )
    await recordList(
      library,
      id,
      'annotation',
      previous?.annotations ?? [],
      annotations,
      (item) => item.id,
    )
    await recordList(
      library,
      id,
      'definition',
      previous?.definitions ?? [],
      definitions,
      (item) => item,
    )
  })
}

export async function removeBooks(library: DB, ids: string[]) {
  await libraryWrite(library, async () => {
    for (const id of ids) {
      if (library.owner) {
        const current = await library.records.get(`book/${id}`)
        const details = current?.value as BookDetails | null | undefined
        await recordChange(library, `book/${id}`, id, null, details?.asset)
        const related = await library.records
          .where('bookId')
          .equals(id)
          .toArray()
        for (const item of related) {
          if (item.key !== `book/${id}`)
            await recordChange(library, item.key, id, null)
        }
      }
    }
    await library.books.bulkDelete(ids)
    await library.files.bulkDelete(ids)
    await library.covers.bulkDelete(ids)
  })
}

function listChanges<T>(
  before: readonly T[],
  after: readonly T[],
  identify: (item: T) => string,
) {
  const previous = new Map(before.map((item) => [identify(item), item]))
  const next = new Map(after.map((item) => [identify(item), item]))
  const changes = new Map<string, T | null>()
  next.forEach((item, id) => {
    if (JSON.stringify(item) !== JSON.stringify(previous.get(id)))
      changes.set(id, item)
  })
  previous.forEach((_, id) => {
    if (!next.has(id)) changes.set(id, null)
  })
  return changes
}

async function recordList<T>(
  library: DB,
  id: string,
  kind: 'annotation' | 'definition',
  before: readonly T[],
  after: readonly T[],
  identify: (item: T) => string,
  current: readonly T[] = before,
) {
  const result = new Map(current.map((item) => [identify(item), item]))
  for (const [key, value] of listChanges(before, after, identify)) {
    const recordId =
      kind === 'definition' ? stableUuid(key, stableUuid.URL) : key
    if (library.owner)
      await recordChange(library, `${kind}/${id}/${recordId}`, id, value)
    if (value === null) result.delete(key)
    else result.set(key, value)
  }
  return [...result.values()]
}

export async function updateBook(
  library: DB,
  previous: BookRecord,
  changes: Partial<BookRecord>,
) {
  const id = previous.id
  await libraryWrite(library, async () => {
    const current = await library.books.get(id)
    if (!current) return

    if (changes.annotations) {
      changes.annotations = await recordList(
        library,
        id,
        'annotation',
        previous.annotations,
        changes.annotations,
        (item) => item.id,
        current.annotations,
      )
    }
    if (changes.definitions) {
      changes.definitions = await recordList(
        library,
        id,
        'definition',
        previous.definitions,
        changes.definitions,
        (item) => item,
        current.definitions,
      )
    }
    if (library.owner && ('cfi' in changes || 'percentage' in changes)) {
      await recordChange(library, `progress/${id}`, id, {
        cfi: changes.cfi ?? current.cfi,
        percentage: changes.percentage ?? current.percentage,
        updatedAt: changes.updatedAt,
      })
    }
    if (library.owner && 'configuration' in changes) {
      await recordChange(
        library,
        `configuration/${id}`,
        id,
        changes.configuration ?? null,
      )
    }
    await library.books.update(id, changes)
  })
}

export function compareRecords(a: SyncRecord, b: SyncRecord) {
  return (
    a.stamp - b.stamp ||
    (a.mutation > b.mutation ? 1 : a.mutation === b.mutation ? 0 : -1)
  )
}

export async function mergeRemoteRecords(library: DB, remote: SyncRecord[]) {
  await libraryWrite(library, async () => {
    const books = new Set<string>()
    for (const incoming of remote) {
      const current = await library.records.get(incoming.key)
      if (
        current &&
        (current.pending || compareRecords(current, incoming) >= 0)
      )
        continue
      await library.records.put(incoming)
      if (incoming.bookId) books.add(incoming.bookId)
    }
    for (const id of books) await materializeBook(library, id)
  })
}

export async function materializeBook(library: DB, id: string) {
  const records = await library.records.where('bookId').equals(id).toArray()
  const details = records.find((item) => item.key === `book/${id}`)?.value as
    | BookDetails
    | null
    | undefined
  if (!details) {
    await library.books.delete(id)
    await library.covers.delete(id)
    await library.files.delete(id)
    return
  }

  const progress = records.find((item) => item.key.startsWith('progress/'))
    ?.value as Partial<BookRecord> | undefined
  const configuration = records.find((item) =>
    item.key.startsWith('configuration/'),
  )?.value as BookRecord['configuration'] | null
  const values = <T>(kind: string) =>
    records
      .filter((item) => item.key.startsWith(kind + '/') && item.value !== null)
      .map((item) => item.value as T)
  const annotations = values<Annotation>('annotation').sort(
    (a, b) => a.createAt - b.createAt,
  )

  await library.books.put({
    ...details.book,
    ...progress,
    annotations,
    definitions: values<string>('definition'),
    configuration: configuration ?? undefined,
  })
  await library.covers.put({ id, cover: details.cover })
  const file = await library.files.get(id)
  if (file && file.asset !== details.asset) await library.files.delete(id)
}

export function readLocalBooks(library: DB) {
  return library.transaction(
    'r',
    [library.books, library.files, library.covers],
    async () => {
      const books = await library.books.toArray()
      const files = new Map<string, FileRecord>(
        (await library.files.toArray()).map((item) => [item.id, item]),
      )
      const covers = new Map<string, CoverRecord>(
        (await library.covers.toArray()).map((item) => [item.id, item]),
      )
      return books.map((book) => ({
        book,
        file: files.get(book.id)?.file,
        cover: covers.get(book.id)?.cover ?? null,
      }))
    },
  )
}

export function savePreference(library: DB, name: string, value: unknown) {
  return library.transaction('rw', library.records, () =>
    recordChange(library, `setting/${name}`, '', value),
  )
}
