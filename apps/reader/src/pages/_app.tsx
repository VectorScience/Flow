import './styles.css'
import 'react-photo-view/dist/react-photo-view.css'

import { LiteralProvider } from '@literal-ui/core'
import { ErrorBoundary } from '@sentry/nextjs'
import type { AppProps } from 'next/app'
import { RecoilRoot } from 'recoil'

import { Layout, Theme } from '../components'
import { CloudLibrary } from '../components/CloudLibrary'
import { ReaderLocale } from '../hooks/useReaderLocale'

export default function MyApp({ Component, pageProps }: AppProps) {
  return (
    <ErrorBoundary fallback={<Fallback />}>
      <LiteralProvider>
        <ReaderLocale>
          <CloudLibrary>
            <RecoilRoot>
              <Theme />
              <Layout>
                <Component {...pageProps} />
              </Layout>
            </RecoilRoot>
          </CloudLibrary>
        </ReaderLocale>
      </LiteralProvider>
    </ErrorBoundary>
  )
}

const Fallback: React.FC = () => {
  return <div>Something went wrong.</div>
}
