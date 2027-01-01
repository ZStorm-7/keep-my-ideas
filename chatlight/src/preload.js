'use strict'
const { contextBridge, ipcRenderer } = require('electron')

const on = name => fn => {
  ipcRenderer.on(name, (_, value) => fn(value))
}
contextBridge.exposeInMainWorld('chatlight', {
  act: (name, value) => ipcRenderer.send('act', name, value),
  onState: on('state'),
  onMode: on('mode'),
  onShape: on('shape'),
  onEarcon: on('earcon'),
  onWeek: on('week'),
  onPage: on('page'),
  onJumped: on('jumped'),
  onXp: on('xp'),
  onSeeded: on('seeded'),
  onIdeas: on('ideas'),
})
