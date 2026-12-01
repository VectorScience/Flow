import { saveAs } from 'file-saver'
import JSZip from 'jszip'

import { getBookFile } from './cloud'
import { BookRecord, CoverRecord, db, DB, localDb } from './db'
import {
  libraryWrite,
  readLocalBooks,
  recordChange,
  storeBook,
} from './library'

interface SerializedBooks {
  version: number
  dbVersion: number
  books: BookRecord[]
}

const dataFilename = 'data.json'

export async function pack() {
  const library = db
  if (!library) return
  const entries = await readLocalBooks(library)
  const zip = new JSZip()
  const books = entries.map(({ book }) => book)
  const covers = entries.map(({ book, cover }) => ({ id: book.id, cover }))
  zip.file(
    dataFilename,
    JSON.stringify({ version: 2, dbVersion: library.verno, books }),
  )
  zip.file('covers.json', JSON.stringify(covers))

  for (const entry of entries) {
    const file = entry.file ?? (await getBookFile(library, entry.book.id))
    if (!file) throw new Error(`Missing file: ${entry.book.name}`)
    zip.file(`book-files/${entry.book.id}.epub`, file)
  }

  const date = new Intl.DateTimeFormat('fr-CA').format().replaceAll('-', '')
  saveAs(await zip.generateAsync({ type: 'blob' }), `flow_backup_${date}.zip`)
}

export async function unpack(file: File, library = db) {
  if (!library) return
  const zip = await JSZip.loadAsync(file)
  const booksJSON = zip.file(dataFilename)
  const coversJSON = zip.file('covers.json')
  if (!booksJSON || !coversJSON) throw new Error('Invalid Flow backup')

  const { version, books } = JSON.parse(
    await booksJSON.async('text'),
  ) as SerializedBooks
  const covers = JSON.parse(await coversJSON.async('text')) as CoverRecord[]
  const entries = await Promise.all(
    books.map(async (book) => {
      const path =
        version >= 2 ? `book-files/${book.id}.epub` : `files/${book.name}`
      const entry = zip.file(path)
      if (!entry) throw new Error(`Missing file: ${book.name}`)
      const data = await entry.async('blob')
      return {
        book,
        file: new File([data], book.name, { type: 'application/epub+zip' }),
        cover: covers.find((item) => item.id === book.id)?.cover ?? null,
      }
    }),
  )
  await libraryWrite(library, async () => {
    for (const entry of entries)
      await storeBook(library, entry.book, entry.file, entry.cover)
  })
}

export async function copyLocalLibrary(library: DB) {
  if (!localDb || !library.owner) return
  const entries = await readLocalBooks(localDb)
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
      if (file && !(await library.records.get(`book/${book.id}`))) {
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
