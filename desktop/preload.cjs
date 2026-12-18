'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('quoteStudio', {
  exportPdf: (details, pdf) => ipcRenderer.invoke('quote-studio:export-pdf', details, pdf),
  googleDriveAuth: {
    getAccessToken: (clientId, options) => ipcRenderer.invoke('quote-studio:drive-access-token', clientId, options),
    getSavedClientId: () => ipcRenderer.invoke('quote-studio:saved-drive-client-id'),
    saveClientId: (clientId) => ipcRenderer.invoke('quote-studio:save-drive-client-id', clientId)
  }
});
