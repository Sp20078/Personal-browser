'use strict';

const { contextBridge, ipcRenderer } = require('electron');

// Small bridge for the in-page right-click menu that the main process draws inside tab pages.
contextBridge.exposeInMainWorld('orbitTabMenu', {
  choose: (index) => ipcRenderer.send('orbit:tab-menu-choose', Number(index)),
  close: () => ipcRenderer.send('orbit:tab-menu-close')
});
