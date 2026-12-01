import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback } from 'react'
import { atom } from 'recoil'

import { RenditionSpread } from '@flow/epubjs/types/rendition'

import { db } from './db'
import { recordChange } from './library'

export const navbarState = atom<boolean>({
  key: 'navbar',
  default: false,
})

export interface Settings extends TypographyConfiguration {
  theme?: ThemeConfiguration
  enableTextSelectionMenu?: boolean
}

export interface TypographyConfiguration {
  fontSize?: string
  fontWeight?: number
  fontFamily?: string
  lineHeight?: number
  spread?: RenditionSpread
  zoom?: number
}

interface ThemeConfiguration {
  source?: string
  background?: number
}

export const defaultSettings: Settings = {}

export function useSettings() {
  return usePreference('settings', defaultSettings)
}

export function usePreference<T>(name: string, fallback: T) {
  const library = db
  const key = `setting/${name}`
  const legacyValue = useCallback(() => {
    if (!library || library.owner) return fallback
    try {
      return (JSON.parse(localStorage.getItem(name) ?? 'null') as T) ?? fallback
    } catch {
      return fallback
    }
  }, [fallback, library, name])
  const preference = useLiveQuery(
    () => library?.records.get(key),
    [library, key],
  )
  const setPreference = useCallback(
    (next: T | ((before: T) => T)) => {
      if (!library) return
      library
        .transaction('rw', library.records, async () => {
          const current = await library.records.get(key)
          const previous = current ? (current.value as T) : legacyValue()
          const value =
            typeof next === 'function'
              ? (next as (before: T) => T)(previous)
              : next
          await recordChange(library, key, '', value)
        })
        .catch(console.error)
    },
    [library, key, legacyValue],
  )
  return [
    preference ? (preference.value as T) : legacyValue(),
    setPreference,
  ] as const
}
