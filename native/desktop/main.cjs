const {
  app,
  BrowserWindow,
  ipcMain,
  net,
  protocol,
  shell,
} = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { startUpdates } = require('./desktop-updates.cjs')

const scheme = 'flow-reader'
const host = 'app'
const home = `${scheme}://${host}/`
const packagedReader = path.join(process.resourcesPath, 'reader')
const reader = app.isPackaged
  ? packagedReader
  : path.resolve(__dirname, '../../apps/reader/out')

protocol.registerSchemesAsPrivileged([
  {
    scheme,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
])

function isReader(url) {
  return url.protocol === `${scheme}:` && url.host === host
}

async function serveReader(request) {
  const url = new URL(request.url)
  if (!isReader(url)) return new Response(null, { status: 404 })
  let pathname
  try {
    pathname = decodeURIComponent(url.pathname)
  } catch {
    return new Response(null, { status: 400 })
  }

  if (pathname === '/') pathname = '/index.html'
  if (pathname === '/_' || pathname === '/_/') pathname = '/_.html'
  const asset = path.resolve(reader, `.${pathname}`)
  const relative = path.relative(reader, asset)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return new Response(null, { status: 404 })
  }
  if (!(await fs.stat(asset).catch(() => null))?.isFile()) {
    return new Response(null, { status: 404 })
  }
  return net.fetch(pathToFileURL(asset).href)
}

function openExternal(url) {
  if (
    url.protocol === 'https:' ||
    url.protocol === 'http:' ||
    url.protocol === 'mailto:'
  ) {
    void shell.openExternal(url.href).catch(console.error)
  }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1200,
    height: 850,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
      // Finish rendering PDF covers if the window is obscured during import.
      backgroundThrottling: false,
    },
  })

  window.webContents.on('will-navigate', (event, address) => {
    const url = new URL(address)
    if (isReader(url)) return
    event.preventDefault()
    openExternal(url)
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(new URL(url))
    return { action: 'deny' }
  })
  void window.loadURL(home)
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0]
    if (!window) return createWindow()
    if (window.isMinimized()) window.restore()
    window.focus()
  })
  app.whenReady().then(() => {
    protocol.handle(scheme, serveReader)
    const checkForUpdates = startUpdates()
    ipcMain.handle('flow:check-for-updates', (event) => {
      const frame = event.senderFrame
      if (
        !frame ||
        frame !== event.sender.mainFrame ||
        !URL.canParse(frame.url) ||
        !isReader(new URL(frame.url))
      ) {
        return { status: 'unavailable' }
      }
      return checkForUpdates()
    })
    createWindow()
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
