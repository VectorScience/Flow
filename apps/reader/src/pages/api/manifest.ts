import type { NextApiRequest, NextApiResponse } from 'next'

import manifest from '../../../public/manifest.json'

export default function handler(
  _request: NextApiRequest,
  response: NextApiResponse,
) {
  const basePath = process.env.FLOW_READER_BASE_PATH || ''
  const home = basePath || '/'

  response.setHeader('Content-Type', 'application/manifest+json')
  response.send({
    ...manifest,
    start_url: home,
    scope: home,
    icons: manifest.icons.map((icon) => ({
      ...icon,
      src: `${basePath}${icon.src}`,
    })),
    file_handlers: manifest.file_handlers.map((handler) => ({
      ...handler,
      action: home,
    })),
  })
}
