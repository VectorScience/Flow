const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('flowUpdater', {
  check: () => ipcRenderer.invoke('flow:check-for-updates'),
})
