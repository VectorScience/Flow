import { createContext, useContext, useEffect, useState } from 'react'

import {
  authStorageKey,
  cloud,
  cloudProject,
  startCloudSync,
  SyncStatus,
} from '../cloud'
import { DB, selectLibrary } from '../db'
import { reader } from '../models'

interface Account {
  id: string
  email?: string
}

interface CloudState {
  account: Account | null
  status: SyncStatus
  retry: () => void
}

const offlineAccountKey = `${authStorageKey}:offline-account`

const CloudContext = createContext<CloudState>({
  account: null,
  status: 'pending',
  retry: () => {},
})

function rememberedAccount(): Account | null {
  if (!localStorage.getItem(authStorageKey)) return null
  try {
    const account = JSON.parse(
      localStorage.getItem(offlineAccountKey) ?? 'null',
    )
    return typeof account?.id === 'string' ? account : null
  } catch {
    return null
  }
}

export function CloudLibrary({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<CloudState | null>(null)

  useEffect(() => {
    const client = cloud
    if (!client) return
    let library: DB | null = null
    let sync: ReturnType<typeof startCloudSync> | undefined
    let ready = false

    function reconnect() {
      if (client && !sync && library?.owner)
        client.auth.getSession().catch(console.error)
    }

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      const account = session
        ? { id: session.user.id, email: session.user.email }
        : event === 'INITIAL_SESSION'
        ? rememberedAccount()
        : null

      if (session && account)
        localStorage.setItem(offlineAccountKey, JSON.stringify(account))
      if (event === 'SIGNED_OUT') localStorage.removeItem(offlineAccountKey)
      if (!ready || library?.owner !== account?.id) {
        sync?.stop()
        sync = undefined
        if (ready) reader.clear()
        library = selectLibrary(cloudProject, account?.id)
      } else if (sync || !session) {
        return
      }
      ready = true
      const owner = account?.id
      if (session && library?.owner) {
        sync = startCloudSync(library, (status) => {
          setState((current) =>
            current?.account?.id === owner ? { ...current!, status } : current,
          )
        })
      }
      setState({
        account,
        status: account && !session ? 'offline' : 'pending',
        retry: sync?.retry ?? reconnect,
      })
    })
    window.addEventListener('online', reconnect)
    window.addEventListener('focus', reconnect)
    return () => {
      window.removeEventListener('online', reconnect)
      window.removeEventListener('focus', reconnect)
      subscription.unsubscribe()
      sync?.stop()
    }
  }, [])

  if (!cloud) return <>{children}</>
  if (!state) return null
  return (
    <CloudContext.Provider key={state.account?.id ?? 'local'} value={state}>
      {children}
    </CloudContext.Provider>
  )
}

export function useCloud() {
  return useContext(CloudContext)
}
