'use strict'
// The Claude app leaves its side column open after a plugin closes a panel, and a plugin cannot close it. The app's own
// shortcut can (Cmd + \), so when the person asks for it Chatlight presses that once, right after the panel's Hide.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFile } = require('node:child_process')

const folder = () => path.join(os.homedir(), '.chatlight', 'ask')
const FRESH_MS = 4000

// Only into the Claude app, and only while it is the one in front.
const SCRIPT = ['tell application "System Events"', 'if name of first application process whose frontmost is true is "Claude" then keystroke "\\\\" using command down', 'end tell']

/** A request counts once, and only just after it was made: an old one must never press anything. */
function take(dir, now) {
  const file = path.join(dir, 'close-column')
  try {
    const fresh = now - fs.statSync(file).mtimeMs < FRESH_MS
    fs.rmSync(file, { force: true })
    return fresh
  } catch {
    return false
  }
}

const press = () => new Promise(resolve => execFile('/usr/bin/osascript', SCRIPT.flatMap(line => ['-e', line]), { timeout: 5000 }, error => resolve(!error)))

module.exports = { folder, take, press, SCRIPT, FRESH_MS }
