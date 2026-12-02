const path = require('path')
const fs = require('fs')

const pdfPackage = require.resolve('pdfjs-dist/package.json')
const pdfRoot = path.dirname(pdfPackage)
const pdfVersion = require(pdfPackage).version
const isNative = process.env.FLOW_NATIVE === 'true'
const readerBasePath = isNative ? '' : process.env.FLOW_READER_BASE_PATH || ''
const hostedWorker = '/_next/static/pwa/sw.js'
const useHostedWorker =
  !isNative && (Boolean(readerBasePath) || process.env.VERCEL === '1')

class PdfAssetsPlugin {
  apply(compiler) {
    const name = 'PdfAssetsPlugin'
    const { Compilation, sources } = compiler.webpack
    compiler.hooks.thisCompilation.tap(name, (compilation) => {
      compilation.hooks.processAssets.tap(
        { name, stage: Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
        () => {
          const files = ['build/pdf.min.mjs', 'build/pdf.worker.min.mjs']
          if (isNative) files.push(...files.map((file) => `legacy/${file}`))
          for (const directory of ['cmaps', 'standard_fonts']) {
            for (const file of fs.readdirSync(path.join(pdfRoot, directory))) {
              files.push(`${directory}/${file}`)
            }
          }
          for (const file of files) {
            compilation.emitAsset(
              `static/pdfjs/${pdfVersion}/${file}`,
              new sources.RawSource(fs.readFileSync(path.join(pdfRoot, file))),
              { minimized: file.endsWith('.min.mjs') },
            )
          }
        },
      )
    })
  }
}

const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
})
const { withSentryConfig } = require('@sentry/nextjs')
const withPWA = require('next-pwa')({
  dest: 'public',
  disable: isNative || process.env.NODE_ENV === 'development',
  ...(useHostedWorker && {
    inlineWorkboxRuntime: true,
    sw: hostedWorker,
    swDest: path.join(__dirname, '.next/static/pwa/sw.js'),
  }),
  runtimeCaching: [
    { urlPattern: /^https:\/\/[^/]+\.supabase\.co\//i, handler: 'NetworkOnly' },
    ...require('next-pwa/cache'),
  ],
})
const withTM = require('next-transpile-modules')([
  '@flow/internal',
  '@flow/epubjs',
  '@material/material-color-utilities',
])

const IS_DEV = process.env.NODE_ENV === 'development'
const IS_DOCKER = process.env.DOCKER

/**
 * @type {import('@sentry/nextjs').SentryWebpackPluginOptions}
 **/
const sentryWebpackPluginOptions = {
  // Additional config options for the Sentry Webpack plugin. Keep in mind that
  // the following options are set automatically, and overriding them is not
  // recommended:
  //   release, url, org, project, authToken, configFile, stripPrefix,
  //   urlPrefix, include, ignore

  silent: true, // Suppresses all logs
  // For all available options, see:
  // https://github.com/getsentry/sentry-webpack-plugin#options.
}

/**
 * @type {import('next').NextConfig}
 **/
const config = {
  env: {
    PDFJS_VERSION: pdfVersion,
    FLOW_NATIVE: String(isNative),
    FLOW_READER_BASE_PATH: readerBasePath,
    ...(isNative && {
      NEXT_PUBLIC_SENTRY_DSN: '',
      NEXT_PUBLIC_GTM_ID: '',
    }),
  },
  ...(readerBasePath && { basePath: readerBasePath }),
  ...(useHostedWorker && {
    async headers() {
      return [
        {
          source: hostedWorker,
          locale: false,
          headers: [
            { key: 'Service-Worker-Allowed', value: readerBasePath || '/' },
            { key: 'Cache-Control', value: 'no-cache' },
          ],
        },
      ]
    },
  }),
  ...(isNative && { distDir: '.next-native' }),
  pageExtensions: ['ts', 'tsx'],
  webpack(config, { isServer }) {
    if (!isServer) config.plugins.push(new PdfAssetsPlugin())
    return config
  },
  ...(!isNative && {
    i18n: {
      locales: ['en-US', 'zh-CN', 'ja-JP', 'de-DE'],
      defaultLocale: 'en-US',
    },
  }),
  ...(IS_DOCKER &&
    !isNative && {
      output: 'standalone',
      experimental: {
        outputFileTracingRoot: path.join(__dirname, '../../'),
      },
    }),
}

const base = withPWA(withTM(withBundleAnalyzer(config)))

const dev = base
const docker = base
const prod = withSentryConfig(
  base,
  // Make sure adding Sentry options is the last code to run before exporting, to
  // ensure that your source maps include changes from all other Webpack plugins
  sentryWebpackPluginOptions,
)

module.exports = IS_DEV ? dev : IS_DOCKER || isNative ? docker : prod
