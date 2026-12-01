import { saveAs } from 'file-saver'

type AndroidBackup = {
  postMessage(message: string): void
  onmessage: ((event: MessageEvent<string>) => void) | null
}

let saving = false

export async function saveBackup(blob: Blob, name: string) {
  const backup = (window as Window & { flowBackup?: AndroidBackup }).flowBackup
  if (process.env.FLOW_NATIVE !== 'true' || !backup) {
    saveAs(blob, name)
    return
  }
  if (saving) return

  saving = true
  try {
    if ((await send(backup, `start:${name}`)) === 'cancel') return

    const chunkSize = 192 * 1024
    for (let offset = 0; offset < blob.size; offset += chunkSize) {
      const chunk = blob.slice(offset, offset + chunkSize)
      const bytes = new Uint8Array(await chunk.arrayBuffer())
      let data = ''
      for (const byte of bytes) data += String.fromCharCode(byte)
      await send(backup, `data:${btoa(data)}`)
    }
    await send(backup, 'finish')
  } finally {
    backup.onmessage = null
    saving = false
  }
}

function send(backup: AndroidBackup, message: string) {
  return new Promise<string>((resolve, reject) => {
    backup.onmessage = ({ data }) => {
      if (data === 'ok' || data === 'cancel') resolve(data)
      else reject(new Error('Unable to save the backup'))
    }
    backup.postMessage(message)
  })
}
