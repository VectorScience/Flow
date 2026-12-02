import { useState } from 'react'

import { cloud } from '@flow/reader/cloud'
import { useCloudMessages } from '@flow/reader/cloudMessages'
import { db, localDb } from '@flow/reader/db'
import { ColorScheme, useColorScheme, useTranslation } from '@flow/reader/hooks'
import { useReaderLocale } from '@flow/reader/hooks/useReaderLocale'
import { useSettings } from '@flow/reader/state'
import { copyLocalLibrary } from '@flow/reader/sync'

import { localeNames } from '../../../locales'
import { Button } from '../Button'
import { useCloud } from '../CloudLibrary'
import { Checkbox, Select } from '../Form'
import { NativeRegistration } from '../NativeRegistration'
import { Page } from '../Page'

export const Settings: React.FC = () => {
  const { scheme, setScheme } = useColorScheme()
  const { locale, locales, setLocale } = useReaderLocale()
  const [settings, setSettings] = useSettings()
  const t = useTranslation('settings')
  const { account } = useCloud()

  return (
    <Page headline={t('title')}>
      <div className="space-y-6">
        <Item title={t('language')}>
          <Select value={locale} onChange={(e) => setLocale(e.target.value)}>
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
        <DesktopUpdates />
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

type UpdateResult =
  | { status: 'current' | 'downloaded' | 'manual'; version: string }
  | { status: 'error' | 'unavailable' }

function DesktopUpdates() {
  const messages = useCloudMessages()
  const [result, setResult] = useState<UpdateResult | 'checking'>()
  const updater =
    typeof window === 'undefined'
      ? undefined
      : (
          window as Window & {
            flowUpdater?: { check: () => Promise<UpdateResult> }
          }
        ).flowUpdater
  if (!updater) return null

  const labels = {
    current: messages.updateCurrent,
    downloaded: messages.updateDownloaded,
    manual: messages.updateManual,
    error: messages.updateError,
    unavailable: messages.updateUnavailable,
  }
  const notice =
    result === 'checking'
      ? messages.checkingUpdates
      : result && 'version' in result
      ? labels[result.status].replace('{version}', result.version)
      : result && labels[result.status]

  return (
    <Item title={messages.updateTitle}>
      <div className="space-y-2">
        <Button
          type="button"
          variant="secondary"
          disabled={result === 'checking'}
          onClick={async () => {
            setResult('checking')
            try {
              setResult(await updater.check())
            } catch {
              setResult({ status: 'error' })
            }
          }}
        >
          {messages.checkUpdates}
        </Button>
        <p role="status">{notice}</p>
        {result && result !== 'checking' && result.status === 'manual' && (
          <a
            className="text-primary underline"
            href="https://github.com/VectorScience/Flow/releases/latest"
            target="_blank"
            rel="noopener noreferrer"
          >
            {messages.viewRelease}
          </a>
        )}
      </div>
    </Item>
  )
}

const Synchronization: React.FC = () => {
  const { account, status, retry } = useCloud()
  const messages = useCloudMessages()
  const t = useTranslation('settings.synchronization')
  const isNative = process.env.FLOW_NATIVE === 'true'
  const [passwordLogin, setPasswordLogin] = useState(isNative)
  const [registering, setRegistering] = useState(false)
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
          {!isNative && account.email && (
            <form
              className="space-y-2"
              onSubmit={(event) => {
                event.preventDefault()
                const form = event.currentTarget
                const password = String(new FormData(form).get('password'))
                run(async () => {
                  const { error } = await cloud!.auth.updateUser({ password })
                  if (error) throw error
                  form.reset()
                  setNotice(messages.passwordSaved)
                })
              }}
            >
              <input
                type="email"
                name="email"
                autoComplete="username"
                value={account.email}
                readOnly
                hidden
              />
              <label className="block">
                {messages.appPassword}
                <input
                  className="border-outline block w-full rounded border bg-transparent px-2 py-1"
                  type="password"
                  name="password"
                  autoComplete="new-password"
                  required
                />
              </label>
              <Button type="submit" variant="secondary" disabled={busy}>
                {messages.savePassword}
              </Button>
            </form>
          )}
        </div>
      ) : isNative && registering ? (
        <NativeRegistration
          auth={cloud.auth}
          onBack={() => setRegistering(false)}
        />
      ) : (
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            const form = event.currentTarget
            const fields = new FormData(form)
            const email = String(fields.get('email')).trim()
            run(async () => {
              if (passwordLogin) {
                const password = String(fields.get('password'))
                const { error } = await cloud!.auth.signInWithPassword({
                  email,
                  password,
                })
                if (error) {
                  setNotice(messages.passwordError)
                  return
                }
                form.reset()
                return
              }
              const { error } = await cloud!.auth.signInWithOtp({
                email,
                options: {
                  emailRedirectTo:
                    process.env.NEXT_PUBLIC_AUTH_REDIRECT_URL ||
                    window.location.origin +
                      (process.env.FLOW_READER_BASE_PATH || '/'),
                },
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
              name="email"
              autoComplete={passwordLogin ? 'username' : 'email'}
              spellCheck={false}
              required
            />
          </label>
          {passwordLogin && (
            <label className="block">
              {messages.password}
              <input
                className="border-outline block w-full rounded border bg-transparent px-2 py-1"
                type="password"
                name="password"
                autoComplete="current-password"
                required
              />
            </label>
          )}
          <Button type="submit" disabled={busy}>
            {passwordLogin ? messages.passwordSignIn : messages.signIn}
          </Button>
          {isNative ? (
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setNotice('')
                  setRegistering(true)
                }}
              >
                {messages.createAccount}
              </Button>
              <p>{messages.passwordHelp}</p>
            </>
          ) : (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => {
                setNotice('')
                setPasswordLogin(!passwordLogin)
              }}
            >
              {passwordLogin ? messages.signIn : messages.usePassword}
            </Button>
          )}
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
