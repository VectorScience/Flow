const { app, dialog, net } = require('electron')
const { autoUpdater } = require('electron-updater')
const { verify } = require('node:crypto')
const { existsSync, readFileSync, rmSync } = require('node:fs')
const path = require('node:path')
const { isDeepStrictEqual } = require('node:util')
const { load } = require('js-yaml')
const repository = 'VectorScience/Flow'

async function fetchReleaseFile(url) {
  const response = await net.fetch(url, { signal: AbortSignal.timeout(20000) })
  if (!response.ok)
    throw new Error(`Release file request failed with HTTP ${response.status}`)
  return response
}

function refreshWindowsBlockmap() {
  if (process.platform !== 'win32') return
  try {
    const config = load(
      readFileSync(path.join(process.resourcesPath, 'app-update.yml'), 'utf8'),
    )
    const cache = config?.updaterCacheDirName
    if (typeof cache !== 'string' || !/^[a-z0-9_-]+$/i.test(cache)) return
    const localData =
      process.env.LOCALAPPDATA ||
      path.join(app.getPath('home'), 'AppData', 'Local')
    // The installer and its cached block map can be left over from different updates.
    // With no cached map, electron-updater requests the map for the installed version.
    rmSync(path.join(localData, cache, 'current.blockmap'), { force: true })
  } catch (error) {
    console.warn('Could not refresh the Windows update index:', error)
  }
}

function startUpdates() {
  if (!app.isPackaged) return async () => ({ status: 'unavailable' })
  const keyFile = path.join(__dirname, 'update-key.pem')
  const publicKey = existsSync(keyFile) ? readFileSync(keyFile) : null

  autoUpdater.autoDownload = false
  autoUpdater.allowDowngrade = false
  autoUpdater.on('error', (error) =>
    console.error('Flow Reader update:', error),
  )
  autoUpdater.once('update-downloaded', () => {
    clearInterval(laterChecks)
    const chinese = app.getLocale().startsWith('zh')
    void dialog
      .showMessageBox({
        type: 'info',
        message: chinese
          ? 'Flow Reader 更新已下载'
          : 'A Flow Reader update is ready',
        detail: chinese
          ? '可以现在重启，也可以在退出时安装。'
          : 'Restart now or install the update when you quit.',
        buttons: chinese
          ? ['稍后', '重启并更新']
          : ['Later', 'Restart and update'],
        defaultId: 0,
        cancelId: 0,
      })
      .then(({ response }) => {
        if (response === 1) autoUpdater.quitAndInstall()
      })
      .catch(console.error)
  })

  let inFlight
  let downloaded

  async function check() {
    try {
      const release = await fetchReleaseFile(
        `https://api.github.com/repos/${repository}/releases/latest`,
      )
      const { tag_name: tag } = await release.json()
      if (!/^v[1-9]\d{0,3}\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.test(tag))
        throw new Error('Invalid latest release version')
      const version = tag.slice(1)
      const current = app.getVersion().split('.').map(Number)
      const latest = version.split('.').map(Number)
      const difference = latest.findIndex(
        (part, index) => part !== current[index],
      )
      if (difference === -1 || latest[difference] < current[difference])
        return { status: 'current', version: app.getVersion() }
      if (!publicKey) return { status: 'manual', version }

      const url = `https://github.com/${repository}/releases/download/${tag}/`
      const name =
        process.platform === 'darwin' ? 'latest-mac.yml' : 'latest.yml'
      const [manifestFile, signatureFile] = await Promise.all([
        fetchReleaseFile(url + name),
        fetchReleaseFile(url + name + '.sig'),
      ])
      const manifest = Buffer.from(await manifestFile.arrayBuffer())
      const signature = Buffer.from(await signatureFile.text(), 'base64')
      if (!verify(null, manifest, publicKey, signature))
        throw new Error('Invalid update signature')

      const signedInfo = load(manifest.toString('utf8'))
      if (`v${signedInfo.version}` !== tag)
        throw new Error('Update version does not match its tag')
      // GitHub's release CDN can reject requests that combine multiple ranges.
      autoUpdater.setFeedURL({
        provider: 'generic',
        url,
        useMultipleRangeRequest: false,
      })
      const result = await autoUpdater.checkForUpdates()
      if (
        !result?.isUpdateAvailable ||
        !isDeepStrictEqual(result.updateInfo, signedInfo)
      )
        throw new Error('Update metadata changed')
      refreshWindowsBlockmap()
      await autoUpdater.downloadUpdate()
      downloaded = { status: 'downloaded', version }
      return downloaded
    } catch (error) {
      console.error('Flow Reader update:', error)
      return { status: 'error' }
    }
  }

  function requestCheck() {
    if (downloaded) return Promise.resolve(downloaded)
    inFlight ??= check().finally(() => {
      inFlight = undefined
    })
    return inFlight
  }

  let laterChecks
  if (publicKey) {
    setTimeout(requestCheck, 5000)
    laterChecks = setInterval(requestCheck, 6 * 60 * 60 * 1000)
  }
  return requestCheck
}

module.exports = { startUpdates }
