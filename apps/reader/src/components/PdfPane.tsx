import type { PDFDocumentProxy } from 'pdfjs-dist'
import { CSSProperties, useEffect, useRef, useState } from 'react'
import { useSnapshot } from 'valtio'

import { AnnotationColor, colorMap } from '../annotation'
import { useCloudMessages } from '../cloudMessages'
import { MissingBookFileError } from '../file'
import { useTranslation } from '../hooks'
import type { BookTab, IMatch } from '../models'
import {
  loadPdfJs,
  openPdf,
  pdfPage,
  pdfRects,
  PdfRect,
  pdfTarget,
} from '../pdf'

import { Button } from './Button'

interface PdfPaneProps {
  tab: BookTab
}

export function PdfPane({ tab }: PdfPaneProps) {
  const t = useTranslation()
  const messages = useCloudMessages()
  const [pdf, setPdf] = useState<PDFDocumentProxy>()
  const [attempt, retry] = useState(0)
  const [error, setError] = useState<
    'missingOriginal' | 'wrongOriginal' | 'fileError'
  >()
  const { location, locationToReturn } = useSnapshot(tab)
  const page = location?.start.displayed.page ?? 1
  const [zoom, setZoom] = useState(1)

  useEffect(() => tab.watchLibrary(), [tab])
  useEffect(() => {
    let closed = false
    let dispose: (() => void) | undefined
    setError(undefined)
    setPdf(undefined)
    async function open() {
      const file = await tab.getFile()
      const task = await openPdf(await file.arrayBuffer())
      dispose = () => void task.destroy().catch(console.error)
      if (closed) return dispose()
      const doc = await task.promise
      if (closed) return
      tab.pdfPageCount = doc.numPages
      const saved = pdfPage(tab.book.cfi) ?? 1
      tab.setPdfPage(Math.min(saved, doc.numPages), false)
      tab.pdfSearch = (keyword) => searchPdf(doc, keyword)
      setPdf(doc)
    }
    open().catch((cause) => {
      if (!closed) {
        setError(
          cause instanceof MissingBookFileError
            ? 'missingOriginal'
            : 'fileError',
        )
      }
    })
    return () => {
      closed = true
      tab.pdfSearch = undefined
      tab.pdfPageCount = 0
      dispose?.()
    }
  }, [attempt, tab])

  if (error) {
    return (
      <div className="space-y-2 p-4" role="alert">
        <p>{messages[error]}</p>
        <label className="inline-flex min-h-[48px] cursor-pointer items-center px-2 underline focus-within:ring-2">
          {messages.chooseOriginal}
          <input
            type="file"
            accept=".pdf,application/pdf"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file)
                tab
                  .attachFile(file)
                  .then(() => retry(attempt + 1))
                  .catch(() => setError('wrongOriginal'))
            }}
          />
        </label>
        {error !== 'wrongOriginal' && (
          <Button onClick={() => retry(attempt + 1)}>
            {messages.tryAgain}
          </Button>
        )}
      </div>
    )
  }

  if (!pdf)
    return (
      <p className="p-4" role="status">
        {messages.opening}
      </p>
    )

  return (
    <section className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-center gap-2 px-2 py-1">
        <Button
          compact
          aria-label={t('pdf.previous')}
          onClick={() => tab.prev()}
          disabled={page <= 1}
        >
          ‹
        </Button>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            const input = event.currentTarget.elements.namedItem(
              'page',
            ) as HTMLInputElement
            tab.setPdfPage(input.valueAsNumber)
            input.value = String(tab.location?.start.displayed.page ?? page)
          }}
        >
          <input
            key={page}
            type="number"
            name="page"
            aria-label={t('pdf.page')}
            min={1}
            max={pdf.numPages}
            defaultValue={page}
            className="border-outline/40 w-16 rounded border bg-transparent px-1 text-center"
            onBlur={(event) => {
              event.target.value = String(page)
            }}
          />{' '}
          / {pdf.numPages}
        </form>
        <Button
          compact
          aria-label={t('pdf.next')}
          onClick={() => tab.next()}
          disabled={page >= pdf.numPages}
        >
          ›
        </Button>
        <Button
          compact
          aria-label={t('pdf.zoom_out')}
          onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}
          disabled={zoom <= 0.5}
        >
          −
        </Button>
        <Button compact title={t('pdf.fit_width')} onClick={() => setZoom(1)}>
          {Math.round(zoom * 100)}%
        </Button>
        <Button
          compact
          aria-label={t('pdf.zoom_in')}
          onClick={() => setZoom(Math.min(3, zoom + 0.25))}
          disabled={zoom >= 3}
        >
          +
        </Button>
        {locationToReturn && (
          <Button
            compact
            onClick={() => {
              tab.hidePrevLocation()
              tab.display(locationToReturn.start.cfi, false)
            }}
          >
            {t('pdf.return')} {locationToReturn.start.displayed.page}
          </Button>
        )}
      </div>
      <PdfPageView key={page} pdf={pdf} page={page} zoom={zoom} tab={tab} />
    </section>
  )
}

interface Passage {
  target: string
  text: string
}

function PdfPageView({
  pdf,
  page,
  zoom,
  tab,
}: PdfPaneProps & {
  pdf: PDFDocumentProxy
  page: number
  zoom: number
}) {
  const t = useTranslation()
  const { fileError, opening } = useCloudMessages()
  const { book, pdfJump } = useSnapshot(tab)
  const scroller = useRef<HTMLDivElement>(null)
  const paper = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const textLayer = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0, scale: 1 })
  const [width, setWidth] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState(false)
  const [selection, setSelection] = useState<Passage>()
  const [editor, setEditor] = useState<Passage>()
  const [notes, setNotes] = useState('')
  const [color, setColor] = useState<AnnotationColor>('yellow')
  const annotations = book.annotations.filter(
    (item) => pdfPage(item.cfi) === page,
  )

  useEffect(() => {
    const element = scroller.current!
    const observer = new ResizeObserver(() => {
      if (element.clientWidth) setWidth(element.clientWidth)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!width) return
    const layer = textLayer.current!
    const surface = canvas.current!
    let cancelled = false
    let cancelRender: (() => void) | undefined
    setReady(false)
    setError(false)
    setSelection(undefined)
    async function draw() {
      const [source, { TextLayer }] = await Promise.all([
        pdf.getPage(page),
        loadPdfJs(),
      ])
      if (cancelled) return
      const base = source.getViewport({ scale: 1 })
      const scale = (Math.max(1, width - 20) * zoom) / base.width
      const viewport = source.getViewport({ scale })
      setSize({ width: viewport.width, height: viewport.height, scale })
      layer.style.setProperty('--scale-factor', String(scale))
      layer.replaceChildren()

      const density = Math.min(
        window.devicePixelRatio || 1,
        2,
        4096 / Math.max(viewport.width, viewport.height),
      )
      surface.width = Math.ceil(viewport.width * density)
      surface.height = Math.ceil(viewport.height * density)
      const canvasContext = surface.getContext('2d')!
      const drawing = source.render({
        canvasContext,
        viewport,
        transform: [density, 0, 0, density, 0, 0],
      })
      const text = new TextLayer({
        textContentSource: source.streamTextContent(),
        container: layer,
        viewport,
      })
      cancelRender = () => {
        drawing.cancel()
        text.cancel()
      }
      await Promise.all([drawing.promise, text.render()])
      if (!cancelled) setReady(true)
    }
    draw().catch(() => {
      if (!cancelled) setError(true)
    })
    return () => {
      cancelled = true
      cancelRender?.()
    }
  }, [page, pdf, width, zoom])

  useEffect(() => {
    function readSelection() {
      const current = document.getSelection()
      const layer = textLayer.current
      const text = current?.toString().trim()
      if (
        !ready ||
        !text ||
        !current?.rangeCount ||
        !layer?.contains(current.anchorNode) ||
        !layer.contains(current.focusNode)
      ) {
        setSelection(undefined)
        return
      }
      const bounds = paper.current!.getBoundingClientRect()
      const rects = Array.from(current.getRangeAt(0).getClientRects())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map(
          (rect): PdfRect => [
            normalize((rect.left - bounds.left) / bounds.width),
            normalize((rect.top - bounds.top) / bounds.height),
            normalize(rect.width / bounds.width),
            normalize(rect.height / bounds.height),
          ],
        )
      setSelection(
        rects.length ? { text, target: pdfTarget(page, rects) } : undefined,
      )
    }
    document.addEventListener('selectionchange', readSelection)
    return () => document.removeEventListener('selectionchange', readSelection)
  }, [page, ready])

  useEffect(() => {
    if (!ready || !pdfJump || pdfPage(pdfJump.target) !== page) return
    const [left = 0, top = 0] = pdfRects(pdfJump.target)[0] ?? []
    scroller.current!.scrollTo({
      left: Math.max(0, left * size.width - 20),
      top: Math.max(0, top * size.height - 20),
    })
    tab.pdfJump = undefined
  }, [page, pdfJump, ready, size.height, size.width, tab])

  function edit(passage: Passage) {
    const saved = book.annotations.find((item) => item.cfi === passage.target)
    setNotes(saved?.notes ?? '')
    setColor(saved?.color ?? 'yellow')
    setEditor(passage)
    document.getSelection()?.removeAllRanges()
  }

  function editHighlight(event: React.MouseEvent<HTMLDivElement>) {
    if (document.getSelection()?.toString()) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = (event.clientX - bounds.left) / bounds.width
    const y = (event.clientY - bounds.top) / bounds.height
    const annotation = annotations.find((item) =>
      pdfRects(item.cfi).some(
        ([left, top, width, height]) =>
          x >= left && x <= left + width && y >= top && y <= top + height,
      ),
    )
    if (annotation) edit({ target: annotation.cfi, text: annotation.text })
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {editor ? (
        <form
          className="flex flex-wrap items-center gap-2 p-2"
          onSubmit={(event) => {
            event.preventDefault()
            tab.putAnnotation(
              'highlight',
              editor.target,
              color,
              editor.text,
              notes.trim() || undefined,
            )
            setEditor(undefined)
          }}
        >
          <textarea
            className="min-w-32 border-outline/40 flex-1 rounded border bg-transparent p-1"
            rows={2}
            aria-label={t('pdf.note')}
            placeholder={t('pdf.note')}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
          />
          {(Object.keys(colorMap) as AnnotationColor[]).map((option) => (
            <button
              key={option}
              type="button"
              className="aria-pressed:ring-2 h-7 w-7 rounded-full border border-current"
              style={{ background: colorMap[option] }}
              aria-label={t(`pdf.color.${option}`)}
              aria-pressed={option === color}
              onClick={() => setColor(option)}
            />
          ))}
          <Button compact type="submit">
            {t('pdf.save')}
          </Button>
          {annotations.some((item) => item.cfi === editor.target) && (
            <Button
              compact
              type="button"
              onClick={() => {
                tab.removeAnnotation(editor.target)
                setEditor(undefined)
              }}
            >
              {t('menu.delete')}
            </Button>
          )}
          <Button
            compact
            type="button"
            variant="secondary"
            onClick={() => setEditor(undefined)}
          >
            {t('home.cancel')}
          </Button>
        </form>
      ) : (
        selection && (
          <div className="pointer-events-none absolute top-2 right-4 z-10">
            <Button
              compact
              className="pointer-events-auto shadow"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => edit(selection)}
            >
              {t('menu.annotate')}
            </Button>
          </div>
        )
      )}
      <div
        className="bg-outline/10 min-h-0 flex-1 overflow-auto"
        ref={scroller}
      >
        {!ready && (
          <p className="px-3 py-1" role={error ? 'alert' : 'status'}>
            {error ? fileError : opening}
          </p>
        )}
        <div className="box-content w-fit min-w-[calc(100%-20px)] p-[10px]">
          <div
            ref={paper}
            className="relative mx-auto bg-white shadow"
            style={{
              width: size.width,
              height: size.height,
              visibility: ready ? undefined : 'hidden',
            }}
          >
            <canvas
              ref={canvas}
              className="block h-full w-full"
              aria-hidden="true"
            />
            {annotations.map((item) =>
              pdfRects(item.cfi).map((rect, index) => {
                const style = {
                  ...rectStyle(rect),
                  background: colorMap[item.color],
                }
                return index ? (
                  <span
                    key={`${item.id}-${index}`}
                    className="absolute"
                    style={style}
                    aria-hidden="true"
                  />
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    className="absolute"
                    style={style}
                    title={item.notes || item.text}
                    aria-label={`${t('menu.annotate')} ${item.text}`}
                    onClick={() => edit({ target: item.cfi, text: item.text })}
                  />
                )
              }),
            )}
            <div
              ref={textLayer}
              className="pdf-text-layer"
              onClick={editHighlight}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

function normalize(value: number) {
  return Math.round(Math.min(1, Math.max(0, value)) * 100000) / 100000
}

function rectStyle([left, top, width, height]: PdfRect): CSSProperties {
  return {
    left: `${left * 100}%`,
    top: `${top * 100}%`,
    width: `${width * 100}%`,
    height: `${height * 100}%`,
  }
}

async function searchPdf(pdf: PDFDocumentProxy, keyword: string) {
  const term = keyword.trim().toLowerCase()
  const results: IMatch[] = []
  if (!term) return results
  for (let page = 1; page <= pdf.numPages; page++) {
    const text = await pdf
      .getPage(page)
      .then((source) => source.getTextContent())
    const content = text.items
      .map((item) => ('str' in item ? item.str + (item.hasEOL ? ' ' : '') : ''))
      .join('')
    const lower = content.toLowerCase()
    const matches: IMatch[] = []
    for (
      let at = lower.indexOf(term);
      at !== -1;
      at = lower.indexOf(term, at + term.length)
    ) {
      matches.push({
        id: `${page}:${at}`,
        cfi: pdfTarget(page),
        excerpt: content.slice(Math.max(0, at - 28), at + term.length + 28),
      })
    }
    if (matches.length)
      results.push({
        id: pdfTarget(page),
        excerpt: String(page),
        subitems: matches,
        expanded: true,
      })
  }
  return results
}
