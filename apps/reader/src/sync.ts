import JSZip from 'jszip'

import { saveBackup } from './backup'
import { getBookFile } from './cloud'
import { BookRecord, CoverRecord, db, DB, localDb } from './db'
import { fingerprintFile } from './file'
import {
  libraryWrite,
  readLocalBooks,
  recordChange,
  rememberFingerprint,
  storeBook,
} from './library'
import { bookMime } from './mime'

interface SerializedBooks {
  version: number
  dbVersion: number
  books: BookRecord[]
  missingFiles?: string[]
}

const dataFilename = 'data.json'

function bookFilePath(book: BookRecord) {
  return `book-files/${book.id}.${book.format ?? 'epub'}`
}

export async function pack() {
  const library = db
  if (!library) return
  const entries = await readLocalBooks(library)
  const zip = new JSZip()
  const books = entries.map(({ book }) => book)
  const covers = entries.map(({ book, cover }) => ({ id: book.id, cover }))
  const missingFiles: string[] = []
  zip.file('covers.json', JSON.stringify(covers))

  for (const entry of entries) {
    const file = entry.file ?? (await getBookFile(library, entry.book.id))
    if (file) zip.file(bookFilePath(entry.book), file)
    else missingFiles.push(entry.book.id)
  }
  zip.file(
    dataFilename,
    JSON.stringify({
      version: 3,
      dbVersion: library.verno,
      books,
      missingFiles,
    }),
  )

  const date = new Intl.DateTimeFormat('fr-CA').format().replaceAll('-', '')
  await saveBackup(
    await zip.generateAsync({ type: 'blob' }),
    `flow_backup_${date}.zip`,
  )
}

export async function unpack(file: File, library = db) {
  if (!library) return
  const zip = await JSZip.loadAsync(file)
  const booksJSON = zip.file(dataFilename)
  const coversJSON = zip.file('covers.json')
  if (!booksJSON || !coversJSON) throw new Error('Invalid Flow backup')

  const { version, books, missingFiles } = JSON.parse(
    await booksJSON.async('text'),
  ) as SerializedBooks
  const covers = JSON.parse(await coversJSON.async('text')) as CoverRecord[]
  const entries: { book: BookRecord; file?: File; cover: string | null }[] = []
  for (const book of books) {
    const path = version >= 2 ? bookFilePath(book) : `files/${book.name}`
    const entry = zip.file(path)
    if (!entry && (version < 3 || !missingFiles?.includes(book.id))) {
      throw new Error(`Missing file: ${book.name}`)
    }
    const data = await entry?.async('blob')
    const fingerprint = data ? await fingerprintFile(data) : book.fingerprint
    if (book.fingerprint && book.fingerprint !== fingerprint) {
      throw new Error(`Invalid original: ${book.name}`)
    }
    entries.push({
      book: { ...book, fingerprint },
      file: data
        ? new File([data], book.name, { type: bookMime(book.format) })
        : undefined,
      cover: covers.find((item) => item.id === book.id)?.cover ?? null,
    })
  }
  await libraryWrite(library, async () => {
    for (const { book, file, cover } of entries) {
      const matching = book.fingerprint
        ? await library.books
            .where('fingerprint')
            .equals(book.fingerprint)
            .first()
        : undefined
      const sameId = await library.books.get(book.id)
      if (
        sameId?.fingerprint &&
        book.fingerprint &&
        sameId.fingerprint !== book.fingerprint
      ) {
        throw new Error(`Different original: ${book.name}`)
      }
      const id = matching?.id ?? book.id
      const annotations = (book.annotations ?? []).map((annotation) => ({
        ...annotation,
        bookId: id,
      }))
      await storeBook(library, { ...book, id, annotations }, file, cover)
    }
  })
}

export async function copyLocalLibrary(library: DB) {
  if (!localDb || !library.owner) return
  const entries = await readLocalBooks(localDb)
  for (const entry of entries) {
    if (entry.file && !entry.book.fingerprint)
      entry.book.fingerprint = await fingerprintFile(entry.file)
  }
  const preferences = await localDb.records.toArray()
  for (const name of ['settings', 'literal-color-scheme']) {
    const key = `setting/${name}`
    if (preferences.some((entry) => entry.key === key)) continue
    const value = localStorage.getItem(name)
    if (value !== null) {
      try {
        preferences.push({
          key,
          bookId: '',
          value: JSON.parse(value),
          stamp: 0,
          mutation: '',
          pending: 0,
        })
      } catch {
        // A malformed old preference does not prevent copying books.
      }
    }
  }
  await libraryWrite(library, async () => {
    for (const { book, file, cover } of entries) {
      if (!file) continue
      const byFingerprint = book.fingerprint
        ? await library.books
            .where('fingerprint')
            .equals(book.fingerprint)
            .first()
        : undefined
      const matching = byFingerprint ?? (await library.books.get(book.id))
      if (
        matching &&
        (!matching.fingerprint || matching.fingerprint === book.fingerprint)
      ) {
        if (!(await library.files.get(matching.id))) {
          await library.files.put({ id: matching.id, file })
          if (cover) await library.covers.put({ id: matching.id, cover })
        }
        if (!matching.fingerprint && book.fingerprint) {
          await rememberFingerprint(library, matching.id, book.fingerprint)
        }
      } else if (!matching && !(await library.records.get(`book/${book.id}`))) {
        await storeBook(library, book, file, cover)
      }
    }
    for (const entry of preferences) {
      if (!(await library.records.get(entry.key))) {
        await recordChange(library, entry.key, '', entry.value)
      }
    }
  })
}
