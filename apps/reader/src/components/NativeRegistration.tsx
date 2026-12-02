import type { SupabaseClient } from '@supabase/supabase-js'
import { useState } from 'react'

import { useCloudMessages } from '../cloudMessages'

import { Button } from './Button'

const field =
  'border-outline block w-full rounded border bg-transparent px-2 py-1'

interface NativeRegistrationProps {
  auth: SupabaseClient['auth']
  onBack: () => void
}

export function NativeRegistration({ auth, onBack }: NativeRegistrationProps) {
  const messages = useCloudMessages()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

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
    <div className="space-y-2">
      <form
        key={email ? 'verify' : 'register'}
        className="space-y-2"
        method="post"
        onSubmit={(event) => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          if (email) {
            const token = String(fields.get('code')).trim()
            return run(async () => {
              const { error } = await auth.verifyOtp({
                email,
                token,
                type: 'email',
              })
              if (error?.code === 'otp_expired') {
                setNotice(messages.emailCodeInvalid)
              } else if (error) {
                throw error
              }
            })
          }

          const address = String(fields.get('email')).trim()
          const password = String(fields.get('password'))
          return run(async () => {
            const { data, error } = await auth.signUp({
              email: address,
              password,
              options: { data: { flow_app_registration: true } },
            })
            if (error?.code === 'weak_password') {
              setNotice(messages.weakPassword)
              return
            }
            if (error) throw error
            if (!data.session) setEmail(address)
          })
        }}
      >
        {email ? (
          <>
            <p>{messages.emailCodeSent.replace('{email}', email)}</p>
            <label className="block">
              {messages.emailCode}
              <input
                className={field}
                type="text"
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]+"
                enterKeyHint="done"
                required
              />
            </label>
          </>
        ) : (
          <>
            <label className="block">
              {messages.email}
              <input
                className={field}
                type="email"
                name="email"
                autoComplete="username"
                spellCheck={false}
                required
              />
            </label>
            <label className="block">
              {messages.password}
              <input
                className={field}
                type="password"
                name="password"
                autoComplete="new-password"
                required
              />
            </label>
          </>
        )}
        <Button type="submit" disabled={busy}>
          {email ? messages.verifyEmail : messages.createAccount}
        </Button>
        {email && (
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const { error } = await auth.resend({ type: 'signup', email })
                if (error) throw error
                setNotice(messages.emailCodeResent)
              })
            }
          >
            {messages.resendEmailCode}
          </Button>
        )}
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={onBack}
        >
          {messages.backToSignIn}
        </Button>
      </form>
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}
