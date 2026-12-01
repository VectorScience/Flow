import { v4 as uuidv4 } from 'uuid'

import ePub from '@flow/epubjs'

import { BookRecord, db } from './db'
import { storeBook } from './library'
import { mapExtToMimes } from './mime'
import { unpack } from './sync'

export async function fileToEpub(file: File) {
  return ePub(await file.arrayBuffer())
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
    const existing = await library?.books
      .where('name')
      .equals(file.name)
      .first()
    books.push(existing ?? (await addBook(file, library)))
  }
  return books
}

export async function addBook(file: File, library = db) {
  const epub = await fileToEpub(file)
  try {
    const metadata = await epub.loaded.metadata
    const book: BookRecord = {
      id: uuidv4(),
      name: file.name || `${metadata.title}.epub`,
      size: file.size,
      metadata,
      createdAt: Date.now(),
      definitions: [],
      annotations: [],
    }
    const url = await epub.coverUrl()
    const cover = url ? await toDataUrl(url) : null
    if (library) await storeBook(library, book, file, cover)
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
  if (existing) return existing
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Unable to download book (HTTP ${res.status})`)
  return addBook(new File([await res.blob()], filename), library)
}
