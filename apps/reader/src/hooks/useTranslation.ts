import { useCallback } from 'react'

import locales from '../../locales'

import { useReaderLocale } from './useReaderLocale'

export function useTranslation(scope?: string) {
  const { locale } = useReaderLocale()

  return useCallback(
    (key: string) => {
      // @ts-ignore
      return locales[locale][scope ? `${scope}.${key}` : key] as string
    },
    [locale, scope],
  )
}
