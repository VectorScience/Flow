import type { PDFDocumentProxy } from 'pdfjs-dist'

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

export async function openPdf(data: ArrayBuffer) {
  const pdfjs = await loadPdfJs()
  const assets = pdfAssets()
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    `${pdfBuild}/pdf.worker.min.mjs`,
    assets,
  ).href
  return pdfjs.getDocument({
    data,
    cMapUrl: new URL('cmaps/', assets).href,
    standardFontDataUrl: new URL('standard_fonts/', assets).href,
    isEvalSupported: false,
  })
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
