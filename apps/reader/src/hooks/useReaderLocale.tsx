import { useRouter } from 'next/router'
import { createContext, useContext, useEffect, useState } from 'react'

import { localeNames } from '../../locales'

const defaultLocale = 'en-US'
const localeKey = 'flow-reader-language'
const supported = Object.keys(localeNames)
const NativeLocale = createContext({
  locale: defaultLocale,
  setLocale: (_locale: string) => {},
})

export const ReaderLocale: React.FC = ({ children }) => {
  const [locale, setLocale] = useState(defaultLocale)

  useEffect(() => {
    if (process.env.FLOW_NATIVE !== 'true') return
    const saved = localStorage.getItem(localeKey)
    const preferred = navigator.languages
      .map((language) =>
        supported.find(
          (choice) => choice.split('-')[0] === language.split('-')[0],
        ),
      )
      .find(Boolean)
    setLocale(
      saved && supported.includes(saved) ? saved : preferred ?? defaultLocale,
    )
  }, [])

  useEffect(() => {
    if (process.env.FLOW_NATIVE === 'true')
      document.documentElement.lang = locale
  }, [locale])

  return (
    <NativeLocale.Provider
      value={{
        locale,
        setLocale(next) {
          localStorage.setItem(localeKey, next)
          setLocale(next)
        },
      }}
    >
      {children}
    </NativeLocale.Provider>
  )
}

export function useReaderLocale() {
  const router = useRouter()
  const native = useContext(NativeLocale)
  if (process.env.FLOW_NATIVE === 'true')
    return { ...native, locales: supported }

  return {
    locale: router.locale ?? defaultLocale,
    locales: router.locales,
    setLocale(locale: string) {
      void router.push(router.asPath, undefined, { locale })
    },
  }
}
