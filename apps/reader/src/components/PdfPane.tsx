import type { PDFPageProxy, TextLayer } from 'pdfjs-dist'
import {
  CSSProperties,
  useCallback,
  useLayoutEffect,
  useMemo,
  useEffect,
  useRef,
  useState,
} from 'react'
import { useSnapshot } from 'valtio'

import { AnnotationColor, colorMap } from '../annotation'
import { useCloudMessages } from '../cloudMessages'
import { MissingBookFileError } from '../file'
import { useSetAction, useTranslation } from '../hooks'
import type { BookTab } from '../models'
import {
  loadPdfJs,
  openPdf,
  pdfPage,
  pdfRects,
  PdfRect,
  pdfTarget,
} from '../pdf'
import { PdfReadingEngine, PdfLayout } from '../pdfReadingEngine'

import { Button } from './Button'

interface PdfPaneProps {
  tab: BookTab
}

export function PdfPane({ tab }: PdfPaneProps) {
  const t = useTranslation()
  const setAction = useSetAction()
  const messages = useCloudMessages()
  const [engine, setEngine] = useState<PdfReadingEngine>()
  const [fitPage, setFitPage] = useState(false)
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
    let reader: PdfReadingEngine | undefined
    setEngine(undefined)
    async function open() {
      const file = await tab.getFile()
      const task = await openPdf(file)
      dispose = () => void task.destroy().catch(console.error)
      if (closed) return dispose()
      const doc = await task.promise
      if (closed) return
      tab.pdfPageCount = doc.numPages
      const saved = pdfPage(tab.book.cfi) ?? 1
      tab.setPdfPage(Math.min(saved, doc.numPages), false)
      const opened = new PdfReadingEngine(doc)
      reader = opened
      tab.pdfSearch = (keyword) => opened.search(keyword)
      setEngine(opened)
      let loading: Promise<void> | undefined
      tab.loadPdfOutline = () => {
        loading ??= opened
          .outline()
          .catch(() => [])
          .then((items) => {
            if (!closed) tab.pdfOutline = items
          })
        return loading
      }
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
      tab.loadPdfOutline = undefined
      tab.pdfOutline = undefined
      tab.pdfSearch = undefined
      tab.pdfPageCount = 0
      reader?.close()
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

  if (!engine)
    return (
      <p className="p-4" role="status">
        {messages.opening}
      </p>
    )

  return (
    <section className="absolute inset-0 flex min-h-0 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-center gap-2 px-2 py-1">
        <Button compact onClick={() => setAction('toc')}>
          {t('toc.title')}
        </Button>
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
            tab.display(pdfTarget(input.valueAsNumber), false)
            input.value = String(tab.location?.start.displayed.page ?? page)
          }}
        >
          <input
            key={page}
            type="number"
            name="page"
            aria-label={t('pdf.page')}
            min={1}
            max={engine.document.numPages}
            defaultValue={page}
            className="border-outline/40 w-16 rounded border bg-transparent px-1 text-center"
            onBlur={(event) => {
              event.target.value = String(page)
            }}
          />{' '}
          / {engine.document.numPages}
        </form>
        <Button
          compact
          aria-label={t('pdf.next')}
          onClick={() => tab.next()}
          disabled={page >= engine.document.numPages}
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
        <Button compact title={t('pdf.reset_zoom')} onClick={() => setZoom(1)}>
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
        <select
          aria-label={t('pdf.page_fit')}
          className="rounded bg-transparent px-1 py-1 text-sm"
          value={fitPage ? 'page' : 'width'}
          onChange={(event) => {
            setZoom(1)
            setFitPage(event.target.value === 'page')
          }}
        >
          <option value="width">{t('pdf.fit_width')}</option>
          <option value="page">{t('pdf.fit_page')}</option>
        </select>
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
      <PdfScrollView
        engine={engine}
        fitPage={fitPage}
        page={page}
        zoom={zoom}
        tab={tab}
      />
    </section>
  )
}

interface Passage {
  target: string
  text: string
}

interface ScrollProps extends PdfPaneProps {
  engine: PdfReadingEngine
  fitPage: boolean
  page: number
  zoom: number
}

function pageAt(offsets: number[], y: number) {
  let low = 0
  let high = offsets.length - 2
  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (offsets[mid]! <= y) low = mid
    else high = mid - 1
  }
  return low + 1
}

function PdfScrollView({ tab, engine, page, fitPage, zoom }: ScrollProps) {
  const scroller = useRef<HTMLDivElement>(null)
  const [bounds, setBounds] = useState({ width: 0, height: 0 })
  const [top, setTop] = useState(0)
  const [ratios, setRatios] = useState<Record<number, number>>({})
  const [started, setStarted] = useState(false)
  const { pdfJump } = useSnapshot(tab)
  const initial = useRef(page)
  const layout = useMemo(
    () => ({ ...bounds, fitPage, zoom, density: window.devicePixelRatio || 1 }),
    [bounds, fitPage, zoom],
  )
  const offsets = useMemo(() => {
    const starts = [0]
    for (let p = 1; p <= engine.document.numPages; p++) {
      const ratio = ratios[p] ?? ratios[initial.current] ?? 1.414
      const height = Math.max(1, bounds.width - 20) * ratio
      starts.push(
        starts[p - 1]! +
          20 +
          zoom *
            (fitPage
              ? Math.min(Math.max(1, bounds.height - 20), height)
              : height),
      )
    }
    return starts
  }, [ratios, bounds, zoom, fitPage, engine])
  const previous = useRef<number[]>()
  const reportSize = useCallback((number: number, ratio: number) => {
    setRatios((old) =>
      old[number] === ratio ? old : { ...old, [number]: ratio },
    )
  }, [])
  const painted = useCallback(() => setStarted(true), [])
  useLayoutEffect(() => {
    const el = scroller.current!
    const measure = () =>
      setBounds((old) =>
        old.width === el.clientWidth && old.height === el.clientHeight
          ? old
          : { width: el.clientWidth, height: el.clientHeight },
      )
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const old = previous.current
  const target = pdfPage(pdfJump?.target)
  let visibleTop = top
  if (target || !old) visibleTop = offsets[(target ?? initial.current) - 1]!
  else if (old !== offsets) {
    const anchor = pageAt(old, top)
    const fraction =
      (top - old[anchor - 1]!) / (old[anchor]! - old[anchor - 1]!)
    visibleTop =
      offsets[anchor - 1]! +
      fraction * (offsets[anchor]! - offsets[anchor - 1]!)
  }
  useLayoutEffect(() => {
    if (!bounds.width) return
    const el = scroller.current!
    if (target || previous.current !== offsets) {
      el.scrollTop = visibleTop
      setTop(el.scrollTop)
    }
    previous.current = offsets
  }, [offsets, bounds.width, target, visibleTop])
  const total = offsets[offsets.length - 1]!
  const first = started
    ? pageAt(offsets, Math.max(0, visibleTop - bounds.height * 0.45))
    : initial.current
  const last = started
    ? pageAt(offsets, visibleTop + bounds.height * 1.45)
    : first
  return (
    <div
      ref={scroller}
      data-pdf-scroll
      className="bg-outline/10 relative min-h-0 flex-1 overflow-auto [overflow-anchor:none] [scrollbar-gutter:stable]"
      onScroll={(event) => {
        const el = event.currentTarget
        setTop(el.scrollTop)
        const p =
          el.scrollTop + el.clientHeight >= total - 1
            ? engine.document.numPages
            : pageAt(offsets, el.scrollTop + Math.min(30, el.clientHeight / 4))
        if (started && !tab.pdfJump && p !== tab.location?.start.displayed.page)
          tab.setPdfPage(p)
      }}
    >
      <div
        style={{
          height: total,
          minWidth: fitPage
            ? '100%'
            : Math.max(1, bounds.width - 20) * zoom + 20,
        }}
        className="relative"
      >
        {bounds.width > 0 &&
          Array.from({ length: last - first + 1 }, (_, index) => {
            const p = first + index
            return (
              <div
                key={p}
                data-pdf-page={p}
                className="absolute inset-x-0"
                style={{
                  top: offsets[p - 1],
                  height: offsets[p]! - offsets[p - 1]!,
                }}
              >
                <PdfPageView
                  tab={tab}
                  engine={engine}
                  layout={layout}
                  page={p}
                  reportSize={reportSize}
                  priority={p === page}
                  painted={painted}
                  scroller={scroller}
                />
              </div>
            )
          })}
      </div>
    </div>
  )
}

function PdfPageView({
  engine,
  layout,
  page,
  tab,
  scroller,
  reportSize,
  painted,
  priority,
}: PdfPaneProps & {
  engine: PdfReadingEngine
  layout: PdfLayout
  page: number
  scroller: React.RefObject<HTMLDivElement>
  reportSize: (page: number, ratio: number) => void
  priority: boolean
  painted: () => void
}) {
  const t = useTranslation()
  const { fileError, opening } = useCloudMessages()
  const { book, pdfJump } = useSnapshot(tab)
  const renderedPage = useRef<PDFPageProxy>()
  useEffect(
    () => () => {
      renderedPage.current?.cleanup()
    },
    [],
  )
  const priorityRef = useRef(priority)
  priorityRef.current = priority
  const paper = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const textLayer = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0, scale: 1 })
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
    const surface = canvas.current!
    const layer = textLayer.current!
    let cancelled = false
    let text: TextLayer | undefined
    const controller = new AbortController()
    setError(false)
    setSelection(undefined)
    async function draw() {
      const {
        canvas: image,
        viewport,
        source,
      } = await engine.show(page, layout, controller.signal)
      if (cancelled) return
      renderedPage.current = source
      surface.replaceChildren(image)
      layer.replaceChildren()
      layer.style.setProperty('--scale-factor', String(viewport.scale))
      setSize({
        width: viewport.width,
        height: viewport.height,
        scale: viewport.scale,
      })
      setReady(true)
      reportSize(page, viewport.height / viewport.width)
      painted()
      const { TextLayer } = await loadPdfJs()
      if (cancelled) return
      text = new TextLayer({
        textContentSource: source.streamTextContent(),
        container: layer,
        viewport,
      })
      await text.render()
    }
    const start = () =>
      draw().catch(() => {
        if (!cancelled) setError(true)
      })
    const timer = priorityRef.current ? undefined : window.setTimeout(start, 90)
    if (timer === undefined) void start()
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      controller.abort()
      text?.cancel()
    }
  }, [page, engine, layout, reportSize, painted])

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
      top:
        scroller.current!.scrollTop +
        paper.current!.getBoundingClientRect().top -
        scroller.current!.getBoundingClientRect().top -
        10 +
        Math.max(0, top * size.height - 20),
    })
    tab.pdfJump = undefined
  }, [page, pdfJump, ready, size.height, size.width, tab, scroller])

  const ratio = size.height / size.width || 1
  const width =
    layout.zoom *
    Math.min(
      Math.max(1, layout.width - 20),
      layout.fitPage ? Math.max(1, layout.height - 20) / ratio : Infinity,
    )
  const previewScale = size.width ? width / size.width : 1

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
          className="bg-surface absolute inset-x-0 top-0 z-10 flex flex-wrap items-center gap-2 p-2 shadow"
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
      <div>
        {(!ready || error) && (
          <p className="absolute px-3 py-1" role={error ? 'alert' : 'status'}>
            {error ? fileError : opening}
          </p>
        )}
        <div className="mx-auto w-fit p-[10px]">
          <div
            ref={paper}
            className="relative mx-auto bg-white shadow"
            style={{
              width,
              height: width * ratio,
              visibility: ready ? undefined : 'hidden',
            }}
          >
            <div ref={canvas} className="h-full w-full" />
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
              style={{
                transform: `scale(${previewScale})`,
                width: size.width,
                height: size.height,
              }}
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
