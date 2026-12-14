const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mindApi', {
  openJson: () => ipcRenderer.invoke('dialog:openJson'),
  saveJson: (options) => ipcRenderer.invoke('dialog:saveJson', options),
  writeText: (options) => ipcRenderer.invoke('file:writeText', options),
  copyText: (text) => ipcRenderer.invoke('clipboard:writeText', { text }),
  exportSvg: (options) => ipcRenderer.invoke('dialog:exportSvg', options),
  pickLinkFile: () => ipcRenderer.invoke('dialog:pickLinkFile'),
  openLink: (target) => ipcRenderer.invoke('link:open', { target }),
  openPath: (target) => ipcRenderer.invoke('shell:openPath', { path: target }),
  pickImageDir: () => ipcRenderer.invoke('image:pickDir'),
  setImageDir: (imageDir) => ipcRenderer.invoke('image:setDir', { imageDir }),
  saveImage: (options) => ipcRenderer.invoke('image:save', options),
  readMarkdown: (target) => ipcRenderer.invoke('md:read', { target }),
  writeMarkdown: (target, content, expectedMtime) => ipcRenderer.invoke('md:write', { target, content, expectedMtime }),
  vaultGet: () => ipcRenderer.invoke('vault:get'),
  vaultPick: () => ipcRenderer.invoke('vault:pick'),
  vaultSetLastFile: (filePath) => ipcRenderer.invoke('vault:setLastFile', { filePath }),
  vaultTree: () => ipcRenderer.invoke('vault:tree'),
  vaultSetHiddenDirs: (hiddenDirs) => ipcRenderer.invoke('vault:setHiddenDirs', { hiddenDirs }),
  vaultStat: (filePath) => ipcRenderer.invoke('vault:stat', { filePath }),
  vaultRead: (filePath) => ipcRenderer.invoke('vault:read', { filePath }),
  vaultWrite: (filePath, content) => ipcRenderer.invoke('vault:write', { filePath, content }),
  vaultMove: (sourcePath, targetDir) => ipcRenderer.invoke('vault:move', { sourcePath, targetDir }),
  vaultCreate: (parentPath, name, type) => ipcRenderer.invoke('vault:create', { parentPath, name, type }),
  vaultRename: (filePath, name) => ipcRenderer.invoke('vault:rename', { path: filePath, name }),
  vaultDelete: (filePath) => ipcRenderer.invoke('vault:delete', { path: filePath }),
  linkPickDir: () => ipcRenderer.invoke('link:pickDir'),
  linkListDocs: (docDir) => ipcRenderer.invoke('link:listDocs', { docDir }),
  linkCreateDoc: (docDir, name) => ipcRenderer.invoke('link:createDoc', { docDir, name }),
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  toggleMaximizeWindow: () => ipcRenderer.invoke('window:toggleMaximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  onMenuAction: (handler) => {
    const listener = (_event, action) => handler(action);
    ipcRenderer.on('menu:action', listener);
    return () => ipcRenderer.removeListener('menu:action', listener);
  },
  onVaultChanged: (handler) => {
    const listener = (_event, info) => handler(info);
    ipcRenderer.on('vault:changed', listener);
    return () => ipcRenderer.removeListener('vault:changed', listener);
  }
});
