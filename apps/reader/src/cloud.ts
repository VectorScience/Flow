import { createClient } from '@supabase/supabase-js'
import { liveQuery } from 'dexie'
import { Upload } from 'tus-js-client'

import { DB, SyncRecord } from './db'
import {
  BookDetails,
  libraryWrite,
  materializeBook,
  mergeRemoteRecords,
} from './library'

export const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(
  /\/$/,
  '',
)
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
export const cloudProject = projectUrl
  ? new URL(projectUrl).hostname.split('.')[0]!
  : ''
export const authStorageKey = `flow-auth:${cloudProject}`
export const cloud =
  projectUrl && publishableKey
    ? createClient(projectUrl, publishableKey, {
        auth: { storageKey: authStorageKey },
      })
    : null

const bucket = 'flow-library'
const recordsTable = 'flow_library_records'
const pageSize = 100

interface CloudRecord {
  record_key: string
  book_id: string
  value: unknown
  stamp: number
  mutation: string
}

function fromCloud(row: CloudRecord): SyncRecord {
  return {
    key: row.record_key,
    bookId: row.book_id,
    value: row.value,
    stamp: row.stamp,
    mutation: row.mutation,
    pending: 0,
  }
}

function objectPath(library: DB, book: string, asset: string) {
  return `${library.owner}/${book}/${asset}`
}

async function uploadFile(
  library: DB,
  book: string,
  asset: string,
  file: File,
) {
  if (!cloud || !projectUrl || !publishableKey)
    throw new Error('Cloud sync is unavailable')
  const { data, error } = await cloud.auth.getSession()
  if (error) throw error
  if (data.session?.user.id !== library.owner)
    throw new Error('Cloud account changed')
  const storageHost = projectUrl.replace('.supabase.co', '.storage.supabase.co')
  const path = objectPath(library, book, asset)
  await new Promise<void>((resolve, reject) => {
    const upload = new Upload(file, {
      endpoint: `${storageHost}/storage/v1/upload/resumable`,
      headers: {
        apikey: publishableKey,
        authorization: `Bearer ${data.session!.access_token}`,
        'x-upsert': 'true',
      },
      metadata: {
        bucketName: bucket,
        objectName: path,
        contentType: 'application/epub+zip',
      },
      fingerprint: async () => `flow:${cloudProject}:${path}`,
      chunkSize: 6 * 1024 * 1024,
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      retryDelays: [0, 1000, 3000, 5000],
      onError: reject,
      onSuccess: () => resolve(),
    })
    upload
      .findPreviousUploads()
      .then((previous) => {
        if (previous[0]) upload.resumeFromPreviousUpload(previous[0])
        upload.start()
      })
      .catch(reject)
  })
}

export async function getBookFile(library: DB, id: string) {
  const local = await library.files.get(id)
  if (local || !cloud || !library.owner) return local?.file
  const details = (await library.records.get(`book/${id}`))?.value as
    | BookDetails
    | null
    | undefined
  if (!details) return

  const { data, error } = await cloud.storage
    .from(bucket)
    .download(objectPath(library, id, details.asset))
  if (error) throw error
  const file = new File([data], details.book.name, {
    type: 'application/epub+zip',
  })
  return libraryWrite(library, async () => {
    const current = (await library.records.get(`book/${id}`))?.value as
      | BookDetails
      | null
      | undefined
    if (current?.asset !== details.asset) return
    await library.files.put({ id, file, asset: details.asset })
    return file
  })
}

async function pushRecord(library: DB, item: SyncRecord) {
  if (!cloud || !library.owner) return
  const isBook = item.key.startsWith('book/')
  const details = isBook ? (item.value as BookDetails | null) : null
  if (details) {
    const file = await library.files.get(item.bookId)
    if (file?.asset !== details.asset) {
      const latest = await library.records.get(item.key)
      if (latest?.mutation !== item.mutation) return
      throw new Error('Book file is unavailable')
    }
    await uploadFile(library, item.bookId, details.asset, file.file)
  }

  const { data, error } = await cloud
    .rpc('flow_write_library_record', {
      owner_id: library.owner,
      item_key: item.key,
      item_book_id: item.bookId,
      item_value: item.value,
      item_stamp: item.stamp,
      item_mutation: item.mutation,
    })
    .single()
  if (error) throw error
  const remote = fromCloud(data as CloudRecord)

  const won = remote.mutation === item.mutation
  const unusedAsset = won ? item.removedAsset : details?.asset
  if (unusedAsset) {
    const savedAsset = (remote.value as BookDetails | null)?.asset
    if (unusedAsset !== savedAsset) {
      const { error } = await cloud.storage
        .from(bucket)
        .remove([objectPath(library, item.bookId, unusedAsset)])
      if (error) throw error
    }
  }

  await libraryWrite(library, async () => {
    const current = await library.records.get(item.key)
    if (current?.mutation !== item.mutation) return
    await library.records.put(remote)
    if (!won && remote.bookId) await materializeBook(library, remote.bookId)
  })
}

async function pullRecords(library: DB, stopped: () => boolean) {
  if (!cloud || !library.owner) return
  let cursor: string | undefined
  while (!stopped()) {
    let request = cloud
      .from(recordsTable)
      .select('record_key,book_id,value,stamp,mutation')
      .eq('user_id', library.owner)
      .order('record_key')
      .limit(pageSize)
    if (cursor !== undefined) request = request.gt('record_key', cursor)
    const { data, error } = await request
    if (error) throw error
    if (stopped()) return
    await mergeRemoteRecords(library, data.map(fromCloud))
    if (data.length < pageSize) return
    cursor = data[data.length - 1]!.record_key
  }
}

export type SyncStatus = 'pending' | 'syncing' | 'synced' | 'offline' | 'error'

export function startCloudSync(
  library: DB,
  setStatus: (status: SyncStatus) => void,
) {
  let stopped = false
  let running = false
  let timer: number | undefined
  let retryAt = 0
  let needsPull = true

  function schedule(delay = 350) {
    if (stopped || running) return
    window.clearTimeout(timer)
    timer = window.setTimeout(sync, Math.max(delay, retryAt - Date.now()))
  }

  async function sync() {
    if (stopped || running) return
    if (!navigator.onLine) {
      setStatus('offline')
      return
    }
    running = true
    setStatus('syncing')
    try {
      const pending = await library.records.where('pending').equals(1).toArray()
      let error: unknown
      for (const item of pending) {
        if (stopped) return
        try {
          await pushRecord(library, item)
        } catch (cause) {
          error = cause
        }
      }
      if (needsPull) {
        needsPull = false
        try {
          await pullRecords(library, () => stopped)
        } catch (cause) {
          needsPull = true
          throw cause
        }
      }
      if (error) throw error
      if (!stopped) {
        retryAt = 0
        setStatus(
          (await library.records.where('pending').equals(1).count())
            ? 'pending'
            : 'synced',
        )
      }
    } catch {
      retryAt = Date.now() + 15000
      if (!stopped) setStatus(navigator.onLine ? 'error' : 'offline')
    } finally {
      running = false
      if (!stopped && !retryAt) {
        const pending = await library.records
          .where('pending')
          .equals(1)
          .count()
          .catch(() => 0)
        if (pending || needsPull) schedule()
      } else {
        schedule(15000)
      }
    }
  }

  function wake() {
    retryAt = 0
    needsPull = true
    schedule()
  }

  const channel = cloud
    ?.channel(`flow-library:${library.owner}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: recordsTable,
        filter: `user_id=eq.${library.owner}`,
      },
      (event) => {
        if (stopped || event.eventType === 'DELETE') return
        const row = event.new as Partial<CloudRecord>
        if (
          typeof row.record_key !== 'string' ||
          typeof row.book_id !== 'string' ||
          typeof row.stamp !== 'number' ||
          typeof row.mutation !== 'string' ||
          !('value' in row)
        ) {
          wake()
          return
        }
        mergeRemoteRecords(library, [fromCloud(row as CloudRecord)]).catch(wake)
      },
    )
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') wake()
    })
  const refresh = window.setInterval(wake, 60000)
  const subscription = liveQuery(() =>
    library.records.where('pending').equals(1).toArray(),
  ).subscribe({
    next: (pending) => {
      if (pending.length) schedule()
    },
    error: () => setStatus('error'),
  })
  window.addEventListener('online', wake)
  window.addEventListener('offline', wake)
  window.addEventListener('focus', wake)
  schedule(0)
  return {
    retry: wake,
    stop() {
      stopped = true
      if (channel) cloud?.removeChannel(channel)
      subscription.unsubscribe()
      window.clearTimeout(timer)
      window.clearInterval(refresh)
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', wake)
      window.removeEventListener('focus', wake)
    },
  }
}
