'use strict'
// Finds the window a chat lives in and brings it forward. It only ever opens or focuses; it never types.
const { execFile } = require('node:child_process')
const path = require('node:path')
const { records } = require('./desktop')

const run = (file, args) => new Promise(resolve => execFile(file, args, { timeout: 4000, maxBuffer: 8e6 }, (error, out) => resolve(error ? '' : String(out))))

const desktopId = (chatId, root) => records(root)?.get(chatId)?.id || ''

/** `ps` output as rows, and the walk from a process up to the app whose window it is in. */
const processes = text => new Map(text.split('\n').map(l => /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(l)).filter(Boolean).map(m => [m[1], { pid: m[1], parent: m[2], tty: m[3], command: m[4] }]))
function appOf(all, pid) {
  for (let p = all.get(pid), steps = 0; p && steps < 30; p = all.get(p.parent), steps++) {
    const app = /^(\/.+?\.app)\/Contents\//.exec(p.command)
    if (app && !/\/claude\.app$/.test(app[1])) return app[1] // the command-line tool is wrapped in an app of its own
  }
  return ''
}

/** Picks the exact tab in the two terminals that can be asked. macOS checks with the person the first time. */
const TABS = {
  'Terminal.app': tty => `tell application "Terminal"\nrepeat with w in windows\nrepeat with t in tabs of w\nif tty of t is "${tty}" then\nset selected of t to true\nset index of w to 1\nend if\nend repeat\nend repeat\nend tell`,
  'iTerm.app': tty => `tell application "iTerm"\nrepeat with w in windows\nrepeat with t in tabs of w\nrepeat with s in sessions of t\nif tty of s is "${tty}" then\nselect w\nselect t\nselect s\nend if\nend repeat\nend repeat\nend repeat\nend tell`,
}

const NAMES = new Set(['claude', 'codex', 'gemini'])
async function inTerminal(chat) {
  if (process.platform === 'win32') return false
  const all = processes(await run('/bin/ps', ['-axo', 'pid=,ppid=,tty=,command=']))
  if (!NAMES.has(chat.source)) return false
  const name = chat.source
  const own = [...all.values()].filter(p => p.tty !== '??' && new RegExp(`(^|/)${name}( |$)`).test(p.command))
  own.sort((a, b) => b.command.includes(chat.id) - a.command.includes(chat.id))
  for (const p of own) {
    const cwd = (await run('/usr/sbin/lsof', ['-a', '-d', 'cwd', '-p', p.pid, '-Fn'])).split('\n').find(l => l.startsWith('n'))?.slice(1)
    const app = (cwd === chat.cwd || p.command.includes(chat.id)) && appOf(all, p.pid)
    if (!app) continue
    await run('/usr/bin/open', [app])
    const pick = TABS[path.basename(app)]
    if (pick && /^ttys\d+$/.test(p.tty)) await run('/usr/bin/osascript', ['-e', pick(`/dev/${p.tty}`)])
    return true
  }
  return false
}

/** Says how to reach a chat: a link to open, or null when only a terminal could have it. */
function linkTo(chat, idOf = desktopId) {
  if (chat.entry === 'codex-desktop') return chat.thread ? `codex://threads/${chat.thread}` : null
  if (/desktop/.test(chat.entry)) {
    const id = idOf(chat.id)
    return id ? `claude://code/continue?session=${id}` : null
  }
  if (/vscode/.test(chat.entry) && path.isAbsolute(chat.cwd || '')) return `vscode://file${encodeURI(chat.cwd.replace(/\\/g, '/').replace(/^(?!\/)/, '/'))}`
  return null
}

/** Resolves true when a window was brought forward. */
async function jump(chat, openLink) {
  const link = linkTo(chat)
  if (link) {
    try {
      await openLink(link)
      return true
    } catch {
      return false
    }
  }
  return inTerminal(chat)
}

module.exports = { jump, linkTo, desktopId, processes, appOf }
