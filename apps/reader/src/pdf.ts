import type { PDFDocumentProxy, PDFWorker } from 'pdfjs-dist'

declare const __webpack_public_path__: string

const pdfBuild =
  process.env.FLOW_NATIVE === 'true' && !('withResolvers' in Promise)
    ? 'legacy/build'
    : 'build'

export type PdfRect = [left: number, top: number, width: number, height: number]

export function pdfTarget(page: number, rects: PdfRect[] = []) {
  return `pdf:${page}${rects.length ? `:${JSON.stringify(rects)}` : ''}`
}

export function pdfPage(target?: string) {
  const match = /^pdf:([1-9]\d*)(?=:|$)/.exec(target ?? '')
  if (match) return Number(match[1])
}

export function pdfRects(target: string): PdfRect[] {
  const geometry = /^pdf:[1-9]\d*:(.+)$/.exec(target)?.[1]
  if (!geometry) return []
  try {
    const rects: unknown = JSON.parse(geometry)
    return Array.isArray(rects)
      ? rects.filter(
          (rect): rect is PdfRect =>
            Array.isArray(rect) &&
            rect.length === 4 &&
            rect.every((n) => typeof n === 'number' && n >= 0 && n <= 1),
        )
      : []
  } catch {
    return []
  }
}

function pdfAssets() {
  return new URL(
    `${__webpack_public_path__}static/pdfjs/${process.env.PDFJS_VERSION}/`,
    window.location.href,
  )
}

export function loadPdfJs(): Promise<typeof import('pdfjs-dist')> {
  const url = new URL(`${pdfBuild}/pdf.min.mjs`, pdfAssets()).href
  // PDF.js is already bundled. Load it as a browser module to preserve its runtime.
  return import(/* webpackIgnore: true */ url)
}

async function configuredPdfJs() {
  const pdfjs = await loadPdfJs()
  const assets = pdfAssets()
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    `${pdfBuild}/pdf.worker.min.mjs`,
    assets,
  ).href
  return pdfjs
}

let standby: Promise<PDFWorker | undefined> | undefined

export function preparePdfReader() {
  if (standby) return
  const pending = configuredPdfJs()
    .then(async (pdfjs) => {
      const worker = new pdfjs.PDFWorker()
      try {
        await worker.promise
        return worker
      } catch {
        worker.destroy()
      }
    })
    .catch(() => undefined)
  standby = pending
  window.setTimeout(() => {
    if (standby === pending) {
      standby = undefined
      void pending.then((worker) => worker?.destroy())
    }
  }, 30_000)
}

export async function openPdf(data: ArrayBuffer | Blob) {
  const pdfjs = await configuredPdfJs()
  const assets = pdfAssets()
  const options = {
    cMapUrl: new URL('cmaps/', assets).href,
    standardFontDataUrl: new URL('standard_fonts/', assets).href,
    isEvalSupported: false,
  }
  const chunkSize = 256 * 1024
  let fail: (reason: unknown) => void = () => {}
  const failed = new Promise<never>((_, reject) => {
    fail = reject
  })
  async function source() {
    if (!(data instanceof Blob) || data.size <= chunkSize) {
      return { data: data instanceof Blob ? await data.arrayBuffer() : data }
    }
    const range = new pdfjs.PDFDataRangeTransport(
      data.size,
      new Uint8Array(await data.slice(0, chunkSize).arrayBuffer()),
      true,
    )
    let active = true
    range.abort = () => {
      active = false
    }
    range.requestDataRange = (begin, end) => {
      data
        .slice(begin, end)
        .arrayBuffer()
        .then((bytes) => {
          if (active) range.onDataRange(begin, new Uint8Array(bytes))
        })
        .catch((error) => {
          if (active) fail(error)
        })
    }
    return {
      range,
      rangeChunkSize: chunkSize,
      disableAutoFetch: true,
      disableStream: true,
    }
  }
  const input = await source()
  const pending = data instanceof Blob ? standby : undefined
  if (pending) standby = undefined
  const worker = await pending
  const task = pdfjs.getDocument({
    ...options,
    worker,
    ...input,
  })
  let disposal: Promise<void> | undefined
  const destroy = () =>
    (disposal ??= task.destroy().finally(() => worker?.destroy()))
  failed.catch(destroy).catch(() => {})
  return {
    promise: Promise.race([task.promise, failed]),
    destroy,
  }
}

export async function describePdf(data: ArrayBuffer) {
  const task = await openPdf(data)
  try {
    const pdf = await task.promise
    const metadata = await readPdfMetadata(pdf)
    let cover = null
    try {
      const page = await pdf.getPage(1)
      const natural = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({
        scale: 260 / Math.max(natural.width, natural.height),
      })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const canvasContext = canvas.getContext('2d')
      if (canvasContext) {
        await page.render({ canvasContext, viewport }).promise
        cover = canvas.toDataURL('image/jpeg', 0.8)
      }
    } catch {
      // A missing thumbnail does not prevent opening the document.
    }
    return { metadata, cover }
  } finally {
    await task.destroy()
  }
}

async function readPdfMetadata(pdf: PDFDocumentProxy) {
  const { info } = await pdf.getMetadata().catch(() => ({ info: {} }))
  const { Title, Author, Subject } = info as Record<string, unknown>
  return {
    title: typeof Title === 'string' ? Title.trim() : undefined,
    creator: typeof Author === 'string' ? Author.trim() : undefined,
    description: typeof Subject === 'string' ? Subject.trim() : undefined,
  }
}
