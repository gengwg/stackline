'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('stackline', {
  navigate(action) {
    ipcRenderer.send('stackline:navigate', action);
  },
  onState(callback) {
    if (typeof callback !== 'function') return () => {};

    const listener = (event, state) => callback(state);
    ipcRenderer.on('stackline:navigation-state', listener);
    return () => ipcRenderer.removeListener('stackline:navigation-state', listener);
  },
});
