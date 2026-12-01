import ePub from '@flow/epubjs'

import { getBookFile } from './cloud'
import { BookRecord, DB, db } from './db'
import { libraryWrite, rememberFingerprint, storeBook } from './library'
import { mapExtToMimes } from './mime'
import { unpack } from './sync'

export async function fileToEpub(file: File) {
  return ePub(await file.arrayBuffer())
}

export class MissingBookFileError extends Error {}

export async function keepLocalOriginal(library: DB, id: string) {
  const file = await getBookFile(library, id)
  const book = await library.books.get(id)
  if (!book || !file) throw new MissingBookFileError()
  if (!book.fingerprint) {
    const fingerprint = await fingerprintFile(file)
    await libraryWrite(library, () =>
      rememberFingerprint(library, id, fingerprint),
    )
  }
}

export async function fingerprintFile(data: Blob | ArrayBuffer) {
  const bytes = data instanceof ArrayBuffer ? data : await data.arrayBuffer()
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
}

export async function attachBookFile(
  library: DB,
  book: BookRecord,
  file: File,
  fingerprint = '',
) {
  fingerprint ||= await fingerprintFile(file)
  const current = await library.books.get(book.id)
  if (!current) throw new Error('This book was removed')
  const oldFile = !current.fingerprint && (await getBookFile(library, book.id))
  const expected =
    current.fingerprint ||
    (oldFile ? await fingerprintFile(oldFile) : undefined)
  if (expected !== fingerprint)
    throw new Error('This EPUB is a different edition')

  const epub = await fileToEpub(file)
  try {
    const url = await epub.coverUrl()
    const cover = url ? await toDataUrl(url) : null
    await libraryWrite(library, async () => {
      const latest = await library.books.get(book.id)
      if (
        !latest ||
        (latest.fingerprint && latest.fingerprint !== fingerprint)
      ) {
        throw new Error('This book changed while attaching the EPUB')
      }
      await library.files.put({ id: book.id, file })
      if (cover) await library.covers.put({ id: book.id, cover })
      await rememberFingerprint(library, book.id, fingerprint)
    })
  } finally {
    epub.destroy()
  }
}

export async function handleFiles(files: Iterable<File>) {
  const library = db
  const books: BookRecord[] = []
  for (const file of files) {
    if (
      /\.zip$/i.test(file.name) ||
      (!/\.epub$/i.test(file.name) && mapExtToMimes['.zip'].includes(file.type))
    ) {
      await unpack(file, library)
      continue
    }
    if (
      !mapExtToMimes['.epub'].includes(file.type) &&
      !/\.epub$/i.test(file.name)
    ) {
      console.error(`Unsupported file type: ${file.type}`)
      continue
    }
    books.push(await addBook(file, library))
  }
  return books
}

export async function addBook(file: File, library = db) {
  const data = await file.arrayBuffer()
  const fingerprint = await fingerprintFile(data)
  if (library) {
    const existing = await library.books
      .where('fingerprint')
      .equals(fingerprint)
      .first()
    if (existing) {
      if (!(await library.files.get(existing.id))) {
        await attachBookFile(library, existing, file, fingerprint)
      }
      return existing
    }
    const legacy = await library.books
      .where('name')
      .equals(file.name)
      .filter((book) => !book.fingerprint && book.size === file.size)
      .toArray()
    for (const book of legacy) {
      const saved = await library.files.get(book.id)
      if (saved && (await fingerprintFile(saved.file)) === fingerprint) {
        await libraryWrite(library, () =>
          rememberFingerprint(library, book.id, fingerprint),
        )
        return book
      }
    }
  }
  const epub = ePub(data)
  try {
    const metadata = await epub.loaded.metadata
    const book: BookRecord = {
      id: fingerprint,
      fingerprint,
      name: file.name || `${metadata.title}.epub`,
      size: file.size,
      metadata,
      createdAt: Date.now(),
      definitions: [],
      annotations: [],
    }
    const url = await epub.coverUrl()
    const cover = url ? await toDataUrl(url) : null
    if (library) {
      return libraryWrite(library, async () => {
        const concurrent = await library.books.get(fingerprint)
        if (concurrent) {
          if (!(await library.files.get(fingerprint))) {
            await library.files.put({ id: fingerprint, file })
            if (cover) await library.covers.put({ id: fingerprint, cover })
          }
          return concurrent
        }
        await storeBook(library, book, file, cover)
        return book
      })
    }
    return book
  } finally {
    epub.destroy()
  }
}

export function readBlob(fn: (reader: FileReader) => void) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(reader.result as string))
    reader.addEventListener('error', () => reject(reader.error))
    fn(reader)
  })
}

async function toDataUrl(url: string) {
  const res = await fetch(url)
  const buffer = await res.blob()
  return readBlob((r) => r.readAsDataURL(buffer))
}

export async function fetchBook(url: string) {
  const library = db
  const filename = decodeURIComponent(/\/([^/]*\.epub)$/i.exec(url)?.[1] ?? '')
  const existing = await library?.books.where('name').equals(filename).first()
  if (existing && (await library?.files.get(existing.id))) return existing
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Unable to download book (HTTP ${res.status})`)
  return addBook(new File([await res.blob()], filename), library)
}
