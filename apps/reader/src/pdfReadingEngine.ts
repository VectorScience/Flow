import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'

import type { IMatch, INavItem } from './models'
import { pdfTarget } from './pdf'

export interface PdfLayout {
  width: number
  height: number
  zoom: number
  fitPage: boolean
  density: number
}

async function paint(
  pdf: PDFDocumentProxy,
  page: number,
  layout: PdfLayout,
  signal: AbortSignal,
) {
  const source = await pdf.getPage(page)
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError')
  const base = source.getViewport({ scale: 1 })
  const widthScale = Math.max(1, layout.width - 20) / base.width
  const scale =
    layout.zoom *
    (layout.fitPage
      ? Math.min(widthScale, Math.max(1, layout.height - 20) / base.height)
      : widthScale)
  const viewport = source.getViewport({ scale })
  const density = Math.min(
    layout.density,
    4096 / Math.max(viewport.width, viewport.height),
    Math.sqrt(4_000_000 / (viewport.width * viewport.height)),
  )
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width * density)
  canvas.height = Math.ceil(viewport.height * density)
  canvas.className = 'block h-full w-full'
  canvas.setAttribute('aria-hidden', 'true')
  const task: RenderTask = source.render({
    canvasContext: canvas.getContext('2d')!,
    viewport,
    transform: [density, 0, 0, density, 0, 0],
  })
  const cancel = () => task.cancel()
  signal.addEventListener('abort', cancel)
  try {
    await task.promise
    return { canvas, viewport, source }
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export class PdfReadingEngine {
  private texts = new Map<number, string>()
  private searchId = 0
  private closed = false

  constructor(readonly document: PDFDocumentProxy) {}

  show(page: number, layout: PdfLayout, signal: AbortSignal) {
    return paint(this.document, page, layout, signal)
  }

  async outline(): Promise<INavItem[]> {
    const pdf = this.document
    const roots = await pdf.getOutline()
    const convert = async (
      nodes: NonNullable<typeof roots>,
      prefix: string,
    ): Promise<INavItem[]> => {
      const result: INavItem[] = []
      for (const [index, node] of nodes.entries()) {
        if (this.closed) return []
        const id = prefix + '.' + index
        let page: number | undefined
        try {
          const dest =
            typeof node.dest === 'string'
              ? await pdf.getDestination(node.dest)
              : node.dest
          if (Array.isArray(dest) && dest[0] != null) {
            const n =
              typeof dest[0] === 'number'
                ? dest[0]
                : await pdf.getPageIndex(dest[0])
            if (Number.isInteger(n) && n >= 0 && n < pdf.numPages) page = n + 1
          }
        } catch {
          /* Keep children of an invalid destination. */
        }
        const subitems = await convert(node.items, id)
        if (page || subitems.length)
          result.push({
            id,
            label: node.title.replace(/\0/g, '').trim(),
            href: page ? pdfTarget(page) : '',
            subitems,
          })
      }
      return result
    }
    return convert(roots ?? [], 'pdf')
  }

  async search(keyword: string) {
    const id = ++this.searchId
    const term = keyword.trim().toLowerCase()
    const results: IMatch[] = []
    if (!term) return results
    for (let page = 1; page <= this.document.numPages; page++) {
      let content = this.texts.get(page)
      if (content === undefined) {
        try {
          const source = await this.document.getPage(page)
          const text = await source.getTextContent()
          content = text.items
            .map((item) =>
              'str' in item ? item.str + (item.hasEOL ? ' ' : '') : '',
            )
            .join('')
        } catch (error) {
          if (id !== this.searchId) return []
          throw error
        }
        if (id !== this.searchId) return []
        this.texts.set(page, content)
      }
      const lower = content.toLowerCase()
      const matches: IMatch[] = []
      for (
        let at = lower.indexOf(term);
        at !== -1;
        at = lower.indexOf(term, at + term.length)
      ) {
        matches.push({
          id: page + ':' + at,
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

  close() {
    this.closed = true
    this.searchId++
    this.texts.clear()
  }
}
