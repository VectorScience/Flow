import { useRouter } from 'next/router'
import { useState } from 'react'

import { cloud } from '@flow/reader/cloud'
import { useCloudMessages } from '@flow/reader/cloudMessages'
import { db, localDb } from '@flow/reader/db'
import { ColorScheme, useColorScheme, useTranslation } from '@flow/reader/hooks'
import { useSettings } from '@flow/reader/state'
import { copyLocalLibrary } from '@flow/reader/sync'

import { localeNames } from '../../../locales'
import { Button } from '../Button'
import { useCloud } from '../CloudLibrary'
import { Checkbox, Select } from '../Form'
import { Page } from '../Page'

export const Settings: React.FC = () => {
  const { scheme, setScheme } = useColorScheme()
  const { asPath, push, locale, locales } = useRouter()
  const [settings, setSettings] = useSettings()
  const t = useTranslation('settings')
  const { account } = useCloud()

  return (
    <Page headline={t('title')}>
      <div className="space-y-6">
        <Item title={t('language')}>
          <Select
            value={locale}
            onChange={(e) => {
              push(asPath, undefined, { locale: e.target.value })
            }}
          >
            {locales?.map((loc) => (
              <option key={loc} value={loc}>
                {localeNames[loc] || loc}
              </option>
            ))}
          </Select>
        </Item>
        <Item title={t('color_scheme')}>
          <Select
            value={scheme}
            onChange={(e) => {
              setScheme(e.target.value as ColorScheme)
            }}
          >
            <option value="system">{t('color_scheme.system')}</option>
            <option value="light">{t('color_scheme.light')}</option>
            <option value="dark">{t('color_scheme.dark')}</option>
          </Select>
        </Item>
        <Item title={t('text_selection_menu')}>
          <Checkbox
            name={t('text_selection_menu.enable')}
            checked={settings.enableTextSelectionMenu}
            onChange={(e) => {
              setSettings({
                ...settings,
                enableTextSelectionMenu: e.target.checked,
              })
            }}
          />
        </Item>
        <Synchronization />
        {!account && (
          <Item title={t('cache')}>
            <Button
              variant="secondary"
              onClick={() => {
                localStorage.removeItem('settings')
                localStorage.removeItem('literal-color-scheme')
                localDb
                  ?.delete()
                  .then(() => window.location.reload())
                  .catch(console.error)
              }}
            >
              {t('cache.clear')}
            </Button>
          </Item>
        )}
      </div>
    </Page>
  )
}

const Synchronization: React.FC = () => {
  const { account, status, retry } = useCloud()
  const messages = useCloudMessages()
  const t = useTranslation('settings.synchronization')
  const [email, setEmail] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setNotice('')
    try {
      await action()
    } catch {
      setNotice(messages.actionError)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Item title={t('title')}>
      {!cloud ? (
        <p>{messages.unavailable}</p>
      ) : account ? (
        <div className="space-y-3">
          <p>{account.email}</p>
          <p role="status">{messages[status]}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={busy || status === 'syncing'}
              onClick={retry}
            >
              {messages.retry}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const { error } = await cloud!.auth.signOut({
                    scope: 'local',
                  })
                  if (error) throw error
                })
              }
            >
              {messages.signOut}
            </Button>
          </div>
          <Button
            variant="secondary"
            disabled={busy || status !== 'synced'}
            onClick={() =>
              run(async () => {
                const library = db
                if (!library || library.owner !== account.id) return
                await copyLocalLibrary(library)
                setNotice(messages.copied)
              })
            }
          >
            {messages.copyLocal}
          </Button>
        </div>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            run(async () => {
              const { error } = await cloud!.auth.signInWithOtp({
                email: email.trim(),
                options: { emailRedirectTo: window.location.origin + '/' },
              })
              if (error) throw error
              setNotice(messages.sent)
            })
          }}
        >
          <label className="block">
            {messages.email}
            <input
              className="border-outline block w-full rounded border bg-transparent px-2 py-1"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy}>
            {messages.signIn}
          </Button>
        </form>
      )}
      {notice && (
        <p role="status" className="mt-2">
          {notice}
        </p>
      )}
    </Item>
  )
}

interface PartProps {
  title: string
}
const Item: React.FC<PartProps> = ({ title, children }) => {
  return (
    <div>
      <h3 className="typescale-title-small text-on-surface-variant">{title}</h3>
      <div className="mt-2">{children}</div>
    </div>
  )
}

Settings.displayName = 'settings'
