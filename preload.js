const { contextBridge, ipcRenderer } = require("electron");

// Minimal, explicit bridge. The renderer never touches Node directly.
contextBridge.exposeInMainWorld("rtAPI", {
  policyLoad: () => ipcRenderer.invoke("rt:policyLoad"),
  policySave: (policy) => ipcRenderer.invoke("rt:policySave", policy),
  policyDir: () => ipcRenderer.invoke("rt:policyDir"),
  identity: () => ipcRenderer.invoke("rt:identity"),
  listDir: (sub) => ipcRenderer.invoke("rt:listDir", sub),
  readJson: (sub, name) => ipcRenderer.invoke("rt:readJson", sub, name),
  writeJson: (sub, name, obj) => ipcRenderer.invoke("rt:writeJson", sub, name, obj),
  deleteFile: (sub, name) => ipcRenderer.invoke("rt:deleteFile", sub, name),
  checkAccess: (args) => ipcRenderer.invoke("rt:checkAccess", args),
  endSession: (id) => ipcRenderer.invoke("rt:endSession", id),
  captureScreen: () => ipcRenderer.invoke("rt:captureScreen"),
  injectInput: (args) => ipcRenderer.invoke("rt:injectInput", args)
});
