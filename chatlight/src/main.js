'use strict'
const { app, BrowserWindow, Tray, Menu, Notification, clipboard, globalShortcut, ipcMain, nativeImage, powerMonitor, screen, shell, systemPreferences } = require('electron')
const { Worker } = require('node:worker_threads')
const fs = require('node:fs')
const path = require('node:path')
const claude = require('./core/claude')
const codex = require('./core/codex')
const gemini = require('./core/gemini')
const desktop = require('./core/desktop')
const { file: limitsFile } = require('./core/limits')
const pace = require('./core/pace')
const { alerts, summary } = require('./core/alerts')
const { jump } = require('./core/jump')
const { report, dayOf } = require('./core/week')
const autohide = require('./core/autohide')
const dock = require('./core/dock')
const column = require('./core/column')
const xp = require('./core/xp')
const claudePanel = require('./core/panel')
const ideas = require('./core/ideas')

const DEMO = process.argv.includes('--demo')
const BAR = { width: 660, height: 74 } // the vines, below the menu bar band the strip covers
const PANEL = { width: 760, height: 600 }
const MARGIN = 24 // room for the shadow and the bounce
const THEMES = ['light', 'dark', 'system']

let win, tray, last
let side // the panel docked at the edge, when it is wanted
const feed = [] // what changed since the strip started, newest first
const defaults = { notify: true, sound: true, sfx: true, privacy: false, pinned: [], muted: [], snoozeUntil: 0, autoStart: false, autoHide: true, peek: false, bud: true, weekNote: 0, theme: 'light', look: 0, picked: {}, herbarium: [], panelOffered: false, xp: null, seeds: 0, away: {}, dock: false, dockFolded: false, dockWide: false, closeColumn: false }
let settings = { ...defaults }
let firstStart = false

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')
const load = () => {
  try {
    settings = { ...defaults, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) }
  } catch {
    // First start of the installed app: it is there from then on, in Claude or out of it. The tray menu turns that off.
    if (!app.isPackaged || DEMO) return
    settings.autoStart = true
    app.setLoginItemSettings({ openAtLogin: true })
    firstStart = true
    save()
  }
}
const save = () => {
  try {
    fs.writeFileSync(`${settingsFile()}.part`, JSON.stringify(settings, null, 2))
    fs.renameSync(`${settingsFile()}.part`, settingsFile())
  } catch (error) {
    console.error(error) // the choice still holds until the app closes
  }
}

/** All log reading happens on another thread; here we only ask and wait. */
let reader
const asked = new Map()
let asks = 0
function ask(job) {
  if (!reader) {
    reader = new Worker(path.join(__dirname, 'core', 'worker.js'), { workerData: { demo: DEMO } })
    reader.on('message', ({ id, value, error }) => {
      const waiting = asked.get(id)
      asked.delete(id)
      if (error) waiting?.reject(new Error(error))
      else waiting?.resolve(value)
    })
    const own = reader
    const lost = error => {
      if (reader !== own) return
      reader = null // the next look starts a new one
      for (const waiting of asked.values()) waiting.reject(error instanceof Error ? error : new Error('The reader stopped'))
      asked.clear()
    }
    reader.on('error', lost)
    reader.on('exit', lost)
  }
  return new Promise((resolve, reject) => {
    const id = ++asks
    const mine = reader
    const late = setTimeout(() => asked.has(id) && mine.terminate(), 30_000) // it never answers again: start a new one
    const then = done => value => {
      clearTimeout(late)
      done(value)
    }
    asked.set(id, { resolve: then(resolve), reject: then(reject) })
    reader.postMessage({ id, job, away: settings.away })
  })
}

let timer
let due = 0
let lookedAt = 0
let changedAt = Date.now()
const watching = new Map()

function schedule(ms) {
  clearTimeout(timer)
  due = Date.now() + ms
  timer = setTimeout(tick, ms)
}

/** A log was written: look right away, unless a sooner look is already booked. */
function changed() {
  changedAt = Date.now()
  const ms = pace.wait({ counts: last?.counts || { working: 0 }, now: changedAt, changedAt, lookedAt, changed: true })
  if (changedAt + ms < due) schedule(ms)
}

/** Folders may not exist yet, so this is tried again on each look until it works. */
function watch() {
  for (const folder of [claude.root(), codex.root(), gemini.root(), path.dirname(limitsFile()), desktop.root()]) {
    if (watching.has(folder) || !fs.existsSync(folder)) continue
    try {
      const watcher = fs.watch(folder, { recursive: true }, changed)
      watcher.on('error', () => watching.delete(folder))
      watching.set(folder, watcher)
    } catch {
      // Without a watcher the regular look still runs.
    }
  }
}

/** The panel in Claude asks here for its empty column to be closed. */
let asking
function watchAsks() {
  if (asking || DEMO || process.platform !== 'darwin' || !settings.closeColumn) return
  try {
    fs.mkdirSync(column.folder(), { recursive: true })
    asking = fs.watch(column.folder(), () => {
      // A moment for the app to take the panel away first.
      if (column.take(column.folder(), Date.now()) && settings.closeColumn) setTimeout(column.press, 500)
    })
    asking.on('error', () => (asking = null))
  } catch {
    // Without it, the person closes the column themselves.
  }
}

// ---------- the panel in Claude ----------
let panelState = '' // 'missing', 'installing', 'failed', or '' when there is nothing to offer
const checkPanel = () => {
  if (DEMO || panelState === 'installing') return
  const missing = !claudePanel.installed() && Boolean(claudePanel.findClaude())
  panelState = !missing ? '' : panelState === 'failed' ? 'failed' : 'missing'
}

async function addPanel(moving) {
  const claude = claudePanel.findClaude()
  if (!claude || panelState === 'installing' || (!moving && claudePanel.installed())) return
  panelState = 'installing'
  changed()
  const ok = (await claudePanel.install(claude)) && claudePanel.installed()
  panelState = ok ? '' : 'failed'
  if (Notification.isSupported()) {
    const body = ok ? 'Quit Claude and open it again to see it. To remove it: claude plugin uninstall sprigwatch' : 'Open the strip to try again.'
    new Notification({ title: ok ? 'Chatlight added its panel to Claude Code' : 'The Claude panel was not added', body }).show()
  }
  changed()
}

/** The side panel asks about one chat's folder. The folder comes from our own list of chats, never from the window. */
async function tellIdeas(id) {
  const chat = last?.chats.find(c => c.id === id)
  if (!chat) return
  sendSide('ideas', { id, ...(DEMO ? { protected: ['PLAN.md'], python: true, changes: [{ id: 'abc123', file: 'PLAN.md', before: '- Launch on Monday', after: '- Launch on Friday' }] } : await ideas.read(chat.cwd)) })
}

async function answerIdea({ chat: id, action, change } = {}) {
  const chat = last?.chats.find(c => c.id === id)
  if (!chat || DEMO) return
  await ideas.answer(chat.cwd, action, change)
  await tellIdeas(id)
}

/** On the first start, if you use a tool that has no panel of its own, Chatlight's side panel comes out for it. */
function usesOtherTools() {
  return [codex.root(), gemini.root(), path.join(require('node:os').homedir(), '.chatlight', 'chats')].some(dir => {
    try {
      return fs.readdirSync(dir).length > 0
    } catch {
      return false
    }
  })
}

/** Downloading Chatlight gets the panel too: once, on the first start of the installed app. */
function offerPanel() {
  checkPanel()
  if (!app.isPackaged || DEMO || settings.panelOffered) return
  settings.panelOffered = true
  if (usesOtherTools()) settings.dock = true
  save()
  docked()
  if (panelState === 'missing') void addPanel()
}

/** Someone who had the panel under its old name gets it under the new one. */
function movePanel() {
  if (app.isPackaged && !DEMO && claudePanel.installed(undefined, claudePanel.OLD)) void addPanel(true)
}

let busy = false
async function tick() {
  if (!win || win.isDestroyed()) return
  if (busy) return schedule(300)
  busy = true
  clearTimeout(timer)
  if (!DEMO) watch()
  lookedAt = Date.now()
  if (panelState) checkPanel() // it may have been added some other way
  try {
    await look()
  } catch (error) {
    console.error(error) // one bad look must not be the last
  } finally {
    busy = false
  }
  if (win.isDestroyed()) return
  schedule(pace.wait({ counts: last?.counts || { working: 0 }, now: Date.now(), changedAt, lookedAt, changed: false }))
}

async function look() {
  const now = Date.now()
  let next
  try {
    next = await ask('look')
  } catch (error) {
    console.error(error)
    return
  }
  if (win.isDestroyed()) return
  const changed = alerts(last, next)
  feed.unshift(...changed.map(a => ({ at: now, kind: a.kind, title: a.title, body: a.body })))
  feed.length = Math.min(feed.length, 40)
  if (!DEMO) next.feed = feed
  if (settings.notify && now >= settings.snoozeUntil && Notification.isSupported()) {
    const news = changed.filter(a => !settings.muted.includes(a.id)).slice(0, 3)
    // The garden's own sound stands in for the system one, so you never hear both.
    if (news.length > 0 && settings.sound && settings.sfx) send('earcon', news[0].kind)
    if (news.length > 0 && settings.peek) show('bar', 4000) // off unless asked for
    for (const a of news) {
      const body = settings.privacy && a.kind !== 'limit' ? 'Open the strip to see why' : a.body
      const note = new Notification({ title: a.title, body, silent: !settings.sound || settings.sfx })
      note.on('click', () => {
        show('panel', Infinity)
      })
      note.show()
    }
  }
  last = next
  greetTheWeek(now)
  send('state', { ...next, settings, keepOpen, standing: xp.standing(settings, now), panel: panelState })
  tellSide()
  tray?.setToolTip(`Chatlight: ${next.counts.needsYou} need you, ${next.counts.stuck} stuck, ${next.counts.working} working`)
}

let weekly = { at: 0, value: null }
/** The week's report, read again at most every ten minutes. */
async function tellWeek() {
  if (Date.now() - weekly.at > 600_000) {
    weekly.at = Date.now()
    try {
      weekly.value = await ask('week')
    } catch (error) {
      weekly.at = 0
      console.error(error)
      return
    }
  }
  if (weekly.value) send('week', weekly.value)
}

/** On Monday from nine, once: the week is ready to look back on. */
function greetTheWeek(now) {
  const d = new Date(now)
  if (DEMO || !settings.notify || now < settings.snoozeUntil || d.getDay() !== 1 || d.getHours() < 9 || settings.weekNote === dayOf(now) || !Notification.isSupported()) return
  settings.weekNote = dayOf(now)
  save()
  const note = new Notification({ title: 'Your week in the garden', body: 'See what grew in the last seven days.', silent: true })
  note.on('click', () => {
    send('page', 'journal')
    show('panel', Infinity)
  })
  note.show()
}

/** The strip is always in exactly one of these, and only setMode changes it: tucked, bar or panel. */
let mode = 'tucked'
let off = false // hidden by the person, from the tray
let keepOpen = false
let clickable = null
let home // the screen the strip hangs on
const memo = {}

const send = (name, value) => {
  if (win && !win.isDestroyed()) win.webContents.send(name, value)
}

const sendSide = (name, value) => {
  if (side && !side.isDestroyed()) side.webContents.send(name, value)
}
const tellSide = () => last && sendSide('state', { ...last, settings })

/** Makes the side panel match the settings: gone, folded to its tab, or open. */
function docked() {
  if (!settings.dock) {
    if (side && !side.isDestroyed()) side.destroy()
    side = null
    return
  }
  const area = (home ? screen.getAllDisplays().find(d => d.id === home.id) : null)?.workArea || screen.getPrimaryDisplay().workArea
  const bounds = dock.place(area, { folded: settings.dockFolded, wide: settings.dockWide })
  if (side && !side.isDestroyed()) return side.setBounds(bounds)
  side = new BrowserWindow({
    ...bounds, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, hasShadow: false, show: false, ...(process.platform === 'darwin' ? { type: 'panel' } : {}), acceptFirstMouse: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
  })
  side.setAlwaysOnTop(true, 'floating')
  side.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  side.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  side.webContents.on('will-navigate', e => e.preventDefault())
  side.webContents.on('did-finish-load', tellSide)
  side.webContents.on('render-process-gone', () => setTimeout(() => side && !side.isDestroyed() && side.webContents.reload(), 500))
  side.once('ready-to-show', () => side.showInactive())
  side.loadFile(path.join(__dirname, 'ui', 'side.html'))
}

/** Full size from the start, and never resized: a window that changes size in the middle of a motion tears. */
function place(display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())) {
  const { bounds, workArea } = display
  const inset = Math.max(0, workArea.y - bounds.y) // the menu bar, and on a notched Mac the notch
  const band = Math.max(inset, 30)
  const width = Math.min(PANEL.width, workArea.width - 2 * MARGIN)
  const height = Math.min(band + BAR.height + PANEL.height, inset + workArea.height - MARGIN)
  home = { id: display.id, bounds, band, width, height }
  win.setBounds({ x: Math.round(bounds.x + (bounds.width - width) / 2) - MARGIN, y: bounds.y, width: width + 2 * MARGIN, height: height + MARGIN })
  send('shape', { band, notch: process.platform === 'darwin' && inset >= 30 ? 200 : 0, bar: Math.min(BAR.width, width), width, height })
}

/** The part of the window that is drawn right now. Everything else lets clicks through. */
function strip() {
  const { bounds, band, width, height } = home
  const w = mode === 'panel' ? width : Math.min(BAR.width, width)
  const h = mode === 'panel' ? height : mode === 'bar' ? band + BAR.height : 0
  return { x: bounds.x + (bounds.width - w) / 2, y: bounds.y, width: w, height: h }
}

function setMode(next) {
  if (mode === next) return
  mode = next
  Object.assign(memo, { leftAt: 0, edgeAt: 0 })
  send('mode', mode)
  if (mode === 'tucked' && win.isFocused()) win.blur()
}

/** `peek` keeps it out that long without the cursor, for the times it was not the cursor that asked. */
function show(to = 'bar', peek = 0) {
  if (off) return
  if (peek) memo.peekUntil = Date.now() + peek
  if (to === 'panel' || mode === 'tucked') setMode(to) // an alert must not fold an open panel
}

let looking
function watchPointer() {
  if (!win || win.isDestroyed()) return
  let next = 200
  try {
    next = followPointer()
  } catch (error) {
    console.error(error) // a screen that is just being unplugged, for one. The strip must still open afterwards.
  }
  looking = setTimeout(watchPointer, next)
}

function followPointer() {
  const pointer = screen.getCursorScreenPoint()
  const here = screen.getDisplayNearestPoint(pointer)
  // While out of sight it follows the cursor to another screen, so that it is ready there.
  if (mode === 'tucked' && here.id !== home.id) place(here)
  if (!off) {
    const todo = autohide.step(memo, {
      now: Date.now(), pointer, bounds: home.bounds, width: BAR.width, strip: strip(), mode, held: keepOpen || !settings.autoHide,
    })
    if (todo === 'show' || (mode === 'tucked' && !settings.autoHide)) show('bar')
    if (todo === 'hide') setMode('tucked')
  }
  const touch = mode !== 'tucked' && autohide.inside(pointer, strip())
  if (touch !== clickable) {
    clickable = touch
    win.setIgnoreMouseEvents(!touch) // and hear nothing of the cursor while it is elsewhere
  }
  // Look closely near the top, where a moment matters, and lazily elsewhere.
  const near = mode !== 'tucked' || pointer.y - here.bounds.y < 260
  return near ? 16 : 60
}

function showOrHide() {
  off = !off
  if (off) setMode('tucked')
  else show('bar', 4000)
}

function menu() {
  const toggle = (label, key) => ({ label, type: 'checkbox', checked: settings[key], click: () => act('toggle', key) })
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show or hide the strip', click: showOrHide },
    toggle('Tuck away when the cursor leaves', 'autoHide'),
    toggle('Show a plant under the notch', 'bud'),
    toggle('Side panel', 'dock'),
    { label: 'Add the panel to Claude Code', click: () => act('install-panel') },
    ...(process.platform === 'darwin' ? [toggle('Close Claude’s empty column after Hide', 'closeColumn')] : []),
    toggle('Peek when a chat needs me', 'peek'),
    { type: 'separator' },
    toggle('Notifications', 'notify'),
    toggle('Alert sounds', 'sound'),
    toggle('Garden sounds', 'sfx'),
    toggle('Hide chat text (for screen sharing)', 'privacy'),
    toggle('Start when I sign in', 'autoStart'),
    { label: 'Theme', submenu: THEMES.map(t => ({ label: t[0].toUpperCase() + t.slice(1), type: 'radio', checked: settings.theme === t, click: () => act('theme', t) })) },
    { label: 'Quiet for one hour', click: () => act('snooze') },
    { label: 'Copy summary', click: () => act('copy-summary') },
    { type: 'separator' },
    { label: 'Quit Chatlight', role: 'quit' },
  ]))
}

const flip = (list, id) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])

/** Everything the window or the menu may ask for. Ids are looked up here, never trusted as paths. */
function act(name, value) {
  const chat = last?.chats.find(c => c.id === value)
  if (name === 'expand') {
    memo.peekUntil = 0 // opened from the keyboard and folded again: nothing holds it any more
    if (!value && keepOpen) {
      keepOpen = false // folding it by hand ends "Keep open", or the bar would never go
      send('state', { ...last, settings, keepOpen, standing: xp.standing(settings, Date.now()), panel: panelState })
    }
    return setMode(value ? 'panel' : 'bar')
  }
  if (name === 'week') return void tellWeek()
  if (name === 'install-panel') return void addPanel()
  if (name === 'ideas') return void tellIdeas(value)
  if (name === 'idea') return void answerIdea(value)
  if (name === 'jump') {
    if (!chat) return
    // Claude answers a link to an archived chat with its main screen, so say what is going on instead.
    if (chat.source === 'claude' && desktop.records()?.get(chat.id)?.archived) {
      send('jumped', { found: false, archived: true })
      sendSide('jumped', { found: false, archived: true })
      return void tick()
    }
    jump(chat, link => shell.openExternal(link)).then(found => {
      if (!found && chat.resume) clipboard.writeText(chat.resume)
      send('jumped', { found, copied: !found && Boolean(chat.resume) })
      sendSide('jumped', { found, copied: !found && Boolean(chat.resume) })
      if (found && settings.autoHide && !keepOpen) setMode('tucked')
    })
    return
  }
  if (name === 'copy-week' && weekly.value) clipboard.writeText(report(weekly.value, settings.herbarium.filter(f => f.at >= weekly.value.days[0].at).length))
  if (name === 'keep-open') keepOpen = !keepOpen
  if (name === 'dismiss') {
    // Closing also ends "Keep open". With tucking turned off, only the panel folds.
    keepOpen = false
    send('state', { ...last, settings, keepOpen, standing: xp.standing(settings, Date.now()), panel: panelState })
    return setMode(settings.autoHide ? 'tucked' : 'bar')
  }
  if (name === 'toggle' && ['notify', 'sound', 'sfx', 'privacy', 'autoStart', 'autoHide', 'peek', 'bud', 'dock', 'dockFolded', 'dockWide', 'closeColumn'].includes(value)) {
    settings[value] = !settings[value]
    if (value === 'autoStart') app.setLoginItemSettings({ openAtLogin: settings.autoStart })
    if (value === 'dock') settings.dockFolded = false
    if (value.startsWith('dock')) docked()
    // Pressing a key in another app needs the person's permission, asked for the moment they turn this on.
    if (value === 'closeColumn' && settings.closeColumn) {
      systemPreferences.isTrustedAccessibilityClient(true)
      watchAsks()
    }
  }
  // A second press ends the quiet hour early.
  if (name === 'snooze') settings.snoozeUntil = settings.snoozeUntil > Date.now() ? 0 : Date.now() + 3_600_000
  if (name === 'pin' && chat) settings.pinned = flip(settings.pinned, chat.id)
  if (name === 'mute' && chat) settings.muted = flip(settings.muted, chat.id)
  if (name === 'folder' && chat?.cwd && fs.existsSync(chat.cwd) && fs.statSync(chat.cwd).isDirectory()) shell.openPath(chat.cwd)
  if (name === 'copy-resume' && chat?.resume) clipboard.writeText(chat.resume)
  // Watering a wilted chat puts a nudge on the clipboard, ready to paste.
  if (name === 'water' && chat) name = 'copy-nudge'
  if (name === 'copy-nudge' && chat) {
    clipboard.writeText(`You seem stuck: ${chat.why}.${chat.lastError ? ` The last failure was: ${chat.lastError}.` : ''} Stop, say what is going wrong, and try a different approach.`)
  }
  if (name === 'theme' && THEMES.includes(value)) settings.theme = value
  // Picking a finished chat's flower clears it from the vine until it does something new.
  if (name === 'pick' && chat?.state === 'done') {
    settings.picked[chat.id] = { turn: chat.turn, at: Date.now() }
    send('xp', xp.harvest(settings, chat, Date.now()))
  }
  if (name === 'away' && chat) {
    settings.away[chat.id] = { turn: chat.turn || 0, at: Date.now() }
    changed()
  }
  if (name === 'back' && settings.away[value]) {
    delete settings.away[value]
    changed()
  }
  if (name === 'unpick' && settings.picked[value]) {
    delete settings.picked[value]
    xp.undo(settings, value)
  }
  if (name === 'go-to-seed' && xp.goToSeed(settings)) send('seeded', { seeds: settings.seeds, boost: Math.round((xp.boost(settings.seeds) - 1) * 100) })
  if (name === 'copy-summary' && last) clipboard.writeText(settings.privacy ? 'Hide chat text is on.' : summary(last))
  save()
  if (tray) menu()
  send('state', { ...last, settings, keepOpen, standing: xp.standing(settings, Date.now()), panel: panelState })
  tellSide()
}

app.whenReady().then(() => {
  if (!app.requestSingleInstanceLock()) return app.quit()
  load()
  xp.carryOver(settings)
  for (const [id, one] of Object.entries(settings.away)) if (Date.now() - one.at > 15 * 86_400_000) delete settings.away[id]
  // Old picks are of no use after two days.
  for (const [id, pick] of Object.entries(settings.picked)) if (Date.now() - pick.at > 2 * 86_400_000) delete settings.picked[id]
  // The new look is the panel's, which is light. Everyone starts there once; the theme button goes back to dark.
  if (settings.look < 2) {
    settings.theme = 'light'
    settings.look = 2
    save()
  }
  app.on('second-instance', () => show('bar', 4000))
  app.dock?.hide()
  win = new BrowserWindow({
    width: PANEL.width, height: PANEL.height, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false,
    fullscreenable: false, alwaysOnTop: true, enableLargerThanScreen: true, skipTaskbar: true, hasShadow: false, show: false,
    // A panel takes clicks without pulling you out of the app you are in, and its first click counts.
    ...(process.platform === 'darwin' ? { type: 'panel' } : {}), acceptFirstMouse: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false,
      backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required',
    },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  win.setIgnoreMouseEvents(true)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', e => e.preventDefault())
  // Also after a reload: the page starts blank and has to be told everything again.
  win.webContents.on('did-finish-load', () => {
    place()
    send('mode', mode)
    tick()
    clearTimeout(looking)
    watchPointer()
  })
  win.webContents.on('render-process-gone', () => setTimeout(() => !win.isDestroyed() && win.webContents.reload(), 500))
  win.loadFile(path.join(__dirname, 'ui', 'index.html'))
  // The window stays on screen, empty and letting clicks through. A hidden app is put to sleep by macOS and misses the cursor.
  win.once('ready-to-show', () => {
    win.showInactive()
    if (firstStart) setTimeout(() => show('bar', 6000), 1500) // say hello once, so you know where it lives
  })
  const settle = () => {
    if (win.isDestroyed()) return
    place()
    docked()
  }
  for (const change of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(change, settle)
  powerMonitor.on('resume', () => {
    settle()
    tick()
  })
  docked()
  watchAsks()
  offerPanel()
  movePanel()
  tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'ui', process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png')))
  menu()
  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    off = false
    if (mode === 'panel') return setMode('tucked')
    show('panel', Infinity)
    win.focus()
  })
  globalShortcut.register('CommandOrControl+Alt+Space', () => {
    // Open it, or fold it to its tab if it is already open.
    if (settings.dock && !settings.dockFolded) return act('toggle', 'dockFolded')
    act('toggle', settings.dock ? 'dockFolded' : 'dock')
  })
  ipcMain.on('act', (event, name, value) => {
    if (event.sender === win.webContents || (side && !side.isDestroyed() && event.sender === side.webContents)) act(name, value)
  })
})

app.on('will-quit', () => {
  clearTimeout(timer)
  clearTimeout(looking)
  reader?.terminate()
  for (const watcher of watching.values()) watcher.close()
  globalShortcut.unregisterAll()
})
app.on('window-all-closed', () => app.quit())
