export const mapExtToMimes = {
  '.epub': ['application/epub+zip', 'application/epub'],
  '.pdf': ['application/pdf'],
  '.zip': [
    'application/zip',
    'application/zip-compressed',
    'application/x-zip-compressed',
  ],
}

export type BookFormat = 'epub' | 'pdf'

export function detectBookFormat(file: File): BookFormat | undefined {
  if (/\.pdf$/i.test(file.name)) return 'pdf'
  if (/\.epub$/i.test(file.name)) return 'epub'
  if (mapExtToMimes['.pdf'].includes(file.type)) return 'pdf'
  if (mapExtToMimes['.epub'].includes(file.type)) return 'epub'
}

export function bookMime(format: BookFormat = 'epub') {
  return mapExtToMimes[`.${format}`][0]!
}
