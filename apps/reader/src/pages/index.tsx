import { useBoolean } from '@literal-ui/hooks'
import clsx from 'clsx'
import { useLiveQuery } from 'dexie-react-hooks'
import Head from 'next/head'
import { useRouter } from 'next/router'
import React, { useEffect, useState } from 'react'
import {
  MdCheckBox,
  MdCheckBoxOutlineBlank,
  MdOutlineFileDownload,
  MdOutlineShare,
} from 'react-icons/md'
import { useSet } from 'react-use'

import { useCloudMessages } from '../cloudMessages'
import { ReaderGridView, Button, TextField, DropZone } from '../components'
import { useCloud } from '../components/CloudLibrary'
import { BookRecord, CoverRecord, db } from '../db'
import { fetchBook, handleFiles, keepLocalOriginal } from '../file'
import {
  useDisablePinchZooming,
  useLibrary,
  useMobile,
  useTranslation,
} from '../hooks'
import { getCloudBookFile, removeBooks, setFileSync } from '../library'
import { reader, useReaderSnapshot } from '../models'
import { preparePdfReader } from '../pdf'
import { lock } from '../styles'
import { pack } from '../sync'
import { copy } from '../utils'

const placeholder = `data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect fill="gray" fill-opacity="0" width="1" height="1"/></svg>`

const SOURCE = 'src'

export default function Index() {
  const { focusedTab } = useReaderSnapshot()
  const router = useRouter()
  const src = new URL(window.location.href).searchParams.get(SOURCE)
  const [loading, setLoading] = useState(!!src)

  useDisablePinchZooming()

  useEffect(() => {
    let src = router.query[SOURCE]
    if (!src) return
    if (!Array.isArray(src)) src = [src]

    Promise.all(
      src.map((s) =>
        fetchBook(s).then((b) => {
          reader.addTab(b)
        }),
      ),
    ).finally(() => setLoading(false))
  }, [router.query])

  useEffect(() => {
    if ('launchQueue' in window && 'LaunchParams' in window) {
      window.launchQueue.setConsumer((params) => {
        console.log('launchQueue', params)
        if (params.files.length) {
          Promise.all(params.files.map((f) => f.getFile()))
            .then((files) => handleFiles(files))
            .then((books) => books.forEach((b) => reader.addTab(b)))
        }
      })
    }
  }, [])

  useEffect(() => {
    router.beforePopState(({ url }) => {
      if (url === '/') {
        reader.clear()
      }
      return true
    })
  }, [router])

  return (
    <>
      <Head>
        {/* https://github.com/microsoft/vscode/blob/36fdf6b697cba431beb6e391b5a8c5f3606975a1/src/vs/code/browser/workbench/workbench.html#L16 */}
        {/* Disable pinch zooming */}
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1.0, maximum-scale=1.0, minimum-scale=1.0, user-scalable=no"
        />
        <title>{focusedTab?.title ?? 'Flow'}</title>
      </Head>
      <ReaderGridView />
      {loading || <Library />}
    </>
  )
}

const Library: React.FC = () => {
  const books = useLibrary()
  const covers = useLiveQuery(() => db?.covers.toArray() ?? [])
  const t = useTranslation('home')

  const [select, toggleSelect] = useBoolean(false)
  const [selectedBookIds, { add, has, toggle, reset }] = useSet<string>()

  const { groups } = useReaderSnapshot()
  const hasPdf = !groups.length && books?.some((book) => book.format === 'pdf')
  useEffect(() => {
    if (hasPdf) preparePdfReader()
  }, [hasPdf])
  const messages = useCloudMessages()
  const { account, status } = useCloud()
  const [error, setError] = useState('')
  const [savingFiles, setSavingFiles] = useState(false)
  const localFiles = useLiveQuery(
    () => db?.files.toCollection().primaryKeys() ?? [],
  )
  const cloudFiles = useLiveQuery(async () => {
    const library = db
    if (!library?.owner || !books) return new Map<string, boolean>()
    return library.transaction('r', library.records, async () => {
      const originals = new Map<string, boolean>()
      for (const book of books) {
        if (await getCloudBookFile(library, book.id)) {
          const change = await library.records.get(`file/${book.id}`)
          originals.set(book.id, Boolean(change?.pending))
        }
      }
      return originals
    })
  }, [account?.id, books])

  useEffect(() => {
    if (!select) reset()
  }, [reset, select])

  if (groups.length) return null
  if (!books) return null

  const allSelected = selectedBookIds.size === books.length
  const localIds = new Set(localFiles)
  const uploadIds = [...selectedBookIds].filter(
    (id) => localIds.has(id) && !cloudFiles?.has(id),
  )
  const removeCloudIds = [...selectedBookIds].filter((id) =>
    cloudFiles?.has(id),
  )

  async function changeFileSync(ids: string[], enabled: boolean) {
    const library = db
    if (!library?.owner) return
    setError('')
    setSavingFiles(true)
    try {
      if (!enabled) {
        for (const id of ids) await keepLocalOriginal(library, id)
      }
      await setFileSync(library, ids, enabled)
      toggleSelect()
    } catch {
      setError(messages.libraryError)
    } finally {
      setSavingFiles(false)
    }
  }

  return (
    <DropZone
      className="scroll-parent h-full p-4"
      onDrop={(e) => {
        const bookId = e.dataTransfer.getData('text/plain')
        const book = books.find((b) => b.id === bookId)
        if (book) reader.addTab(book)

        handleFiles(e.dataTransfer.files).catch(() =>
          setError(messages.libraryError),
        )
      }}
    >
      <div className="mb-4 space-y-2.5">
        {account && status !== 'synced' && (
          <p className="text-on-surface-variant text-sm" role="status">
            {messages[status]}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div>
          <TextField
            name={SOURCE}
            placeholder="https://example.com/book.pdf"
            type="url"
            hideLabel
            actions={[
              {
                title: t('share'),
                Icon: MdOutlineShare,
                onClick(el) {
                  if (el?.reportValidity()) {
                    const home = process.env.FLOW_READER_BASE_PATH || '/'
                    copy(`${window.location.origin}${home}?${SOURCE}=${el.value}`)
                  }
                },
              },
              {
                title: t('download'),
                Icon: MdOutlineFileDownload,
                onClick(el) {
                  if (el?.reportValidity())
                    fetchBook(el.value).catch(() =>
                      setError(messages.libraryError),
                    )
                },
              },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap gap-2">
            {books.length ? (
              <Button variant="secondary" onClick={toggleSelect}>
                {t(select ? 'cancel' : 'select')}
              </Button>
            ) : (
              <Button
                variant="secondary"
                disabled={!books}
                onClick={() => {
                  fetchBook(
                    'https://epubtest.org/books/Fundamental-Accessibility-Tests-Basic-Functionality-v1.0.0.epub',
                  )
                }}
              >
                {t('download_sample_book')}
              </Button>
            )}
            {select &&
              (allSelected ? (
                <Button variant="secondary" onClick={reset}>
                  {t('deselect_all')}
                </Button>
              ) : (
                <Button
                  variant="secondary"
                  onClick={() => books.forEach((b) => add(b.id))}
                >
                  {t('select_all')}
                </Button>
              ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {select ? (
              <>
                {account && (
                  <>
                    <Button
                      variant="secondary"
                      disabled={savingFiles || !cloudFiles || !uploadIds.length}
                      onClick={() => changeFileSync(uploadIds, true)}
                    >
                      {messages.uploadOriginal}
                    </Button>
                    {removeCloudIds.length > 0 && (
                      <Button
                        variant="secondary"
                        disabled={savingFiles}
                        onClick={() => changeFileSync(removeCloudIds, false)}
                      >
                        {messages.keepOriginalLocal}
                      </Button>
                    )}
                  </>
                )}
                <Button
                  disabled={savingFiles || !selectedBookIds.size}
                  onClick={() => {
                    const library = db
                    if (!library) return
                    removeBooks(library, [...selectedBookIds])
                      .then(() => toggleSelect())
                      .catch(() => setError(messages.libraryError))
                  }}
                >
                  {t('delete')}
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="secondary"
                  disabled={!books.length}
                  onClick={() =>
                    pack().catch(() => setError(messages.libraryError))
                  }
                >
                  {t('export')}
                </Button>
                <Button className="relative">
                  <input
                    type="file"
                    accept=".epub,.pdf,.zip,application/epub+zip,application/epub,application/pdf,application/zip"
                    className="absolute inset-0 cursor-pointer opacity-0"
                    onChange={(e) => {
                      const files = e.target.files
                      if (files)
                        handleFiles(files).catch((error) => {
                          console.error(error)
                          setError(messages.libraryError)
                        })
                    }}
                    multiple
                  />
                  {t('import')}
                </Button>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="scroll h-full">
        <ul
          className="grid"
          style={{
            gridTemplateColumns: `repeat(auto-fill, minmax(calc(80px + 3vw), 1fr))`,
            columnGap: lock(16, 32),
            rowGap: lock(24, 40),
          }}
        >
          {books.map((book) => (
            <Book
              key={book.id}
              book={book}
              covers={covers}
              select={select}
              selected={has(book.id)}
              toggle={toggle}
              fileStatus={
                account && localFiles && cloudFiles
                  ? cloudFiles.get(book.id)
                    ? messages.originalPending
                    : cloudFiles.has(book.id)
                    ? messages.originalInCloud
                    : localIds.has(book.id)
                    ? messages.originalLocal
                    : messages.originalNeeded
                  : undefined
              }
            />
          ))}
        </ul>
      </div>
    </DropZone>
  )
}

interface BookProps {
  book: BookRecord
  covers?: CoverRecord[]
  select?: boolean
  selected?: boolean
  fileStatus?: string
  toggle: (id: string) => void
}
const Book: React.FC<BookProps> = ({
  book,
  covers,
  select,
  selected,
  fileStatus,
  toggle,
}) => {
  const router = useRouter()
  const mobile = useMobile()

  const cover = covers?.find((c) => c.id === book.id)?.cover

  const Icon = selected ? MdCheckBox : MdCheckBoxOutlineBlank

  return (
    <div className="relative flex flex-col">
      <div
        role="button"
        className="border-inverse-on-surface relative border"
        onClick={async () => {
          if (select) {
            toggle(book.id)
          } else {
            if (book.format === 'pdf') preparePdfReader()
            if (mobile) await router.push('/_')
            reader.addTab(book)
          }
        }}
      >
        {book.percentage !== undefined && (
          <div className="typescale-body-large absolute right-0 bg-gray-500/60 px-2 text-gray-100">
            {(book.percentage * 100).toFixed()}%
          </div>
        )}
        <img
          src={cover ?? placeholder}
          alt="Cover"
          className="mx-auto aspect-[9/12] object-cover"
          draggable={false}
        />
        {select && (
          <div className="absolute bottom-1 right-1">
            <Icon
              size={24}
              className={clsx(
                '-m-1',
                selected ? 'text-tertiary' : 'text-outline',
              )}
            />
          </div>
        )}
      </div>

      <div
        className="line-clamp-2 text-on-surface-variant typescale-body-small lg:typescale-body-medium mt-2 w-full"
        title={book.name}
      >
        {book.name}
      </div>
      {fileStatus && (
        <span className="text-on-surface-variant text-xs">{fileStatus}</span>
      )}
    </div>
  )
}
