const { app, dialog, net } = require('electron')
const { autoUpdater } = require('electron-updater')
const { verify } = require('node:crypto')
const { existsSync, readFileSync } = require('node:fs')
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

function startUpdates() {
  if (!app.isPackaged) return
  const keyFile = path.join(__dirname, 'update-key.pem')
  if (!existsSync(keyFile)) return
  const publicKey = readFileSync(keyFile)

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

  let checking = false
  async function check() {
    if (checking) return
    checking = true
    try {
      const release = await fetchReleaseFile(
        `https://api.github.com/repos/${repository}/releases/latest`,
      )
      const { tag_name: tag } = await release.json()
      if (!/^v[1-9]\d{0,3}\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/.test(tag))
        return
      if (tag === `v${app.getVersion()}`) return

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
      if (!result?.isUpdateAvailable) return
      if (!isDeepStrictEqual(result.updateInfo, signedInfo))
        throw new Error('Update metadata changed')
      await autoUpdater.downloadUpdate()
    } catch (error) {
      console.error('Flow Reader update:', error)
    } finally {
      checking = false
    }
  }

  setTimeout(check, 5000)
  const laterChecks = setInterval(check, 6 * 60 * 60 * 1000)
}

module.exports = { startUpdates }
