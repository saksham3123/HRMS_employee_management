const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("devicePairing", {
  readClipboardCode: () => ipcRenderer.invoke("activity:clipboard-code"),
  submit: (code) => ipcRenderer.invoke("activity:pair", code),
});
