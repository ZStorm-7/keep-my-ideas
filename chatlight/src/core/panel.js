'use strict'
// Chatlight brings the panel in Claude with it: it adds the Keep My Ideas plugin with Claude Code's own command.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFile } = require('node:child_process')

const NAME = 'sprigwatch@sprigwatch'
const OLD = 'keep-my-ideas@keep-my-ideas' // what the plugin was called before
const STEPS = [['plugin', 'marketplace', 'add', 'ZStorm-7/sprigwatch'], ['plugin', 'marketplace', 'update', 'sprigwatch'], ['plugin', 'install', NAME]]
const RETIRE = [['plugin', 'uninstall', OLD], ['plugin', 'marketplace', 'remove', 'keep-my-ideas']]

const list = dir => {
  try {
    return fs.readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).reverse()
  } catch {
    return []
  }
}
const isFile = file => {
  try {
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

/** Claude Code's command: on the PATH, in its usual places, or the copy inside the Claude desktop app. */
function findClaude(home = os.homedir(), env = process.env, platform = process.platform) {
  const win = platform === 'win32'
  const names = win ? ['claude.exe', 'claude.cmd'] : ['claude']
  const dirs = [
    ...(env.PATH || '').split(path.delimiter).filter(Boolean),
    path.join(home, '.local', 'bin'),
    ...(win ? [path.join(home, 'AppData', 'Roaming', 'npm')] : ['/opt/homebrew/bin', '/usr/local/bin']),
  ]
  const support = win ? path.join(home, 'AppData', 'Roaming', 'Claude') : path.join(home, 'Library', 'Application Support', 'Claude')
  const inside = ['claude-code-fixed', 'claude-code'].flatMap(folder =>
    list(path.join(support, folder)).map(version => path.join(support, folder, version, ...(win ? ['claude.exe'] : ['claude.app', 'Contents', 'MacOS', 'claude']))))
  return [...dirs.flatMap(dir => names.map(name => path.join(dir, name))), ...inside].find(isFile) || ''
}

function installed(home = os.homedir(), name = NAME) {
  try {
    return name in JSON.parse(fs.readFileSync(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), 'utf8')).plugins
  } catch {
    return false
  }
}

const run = (claude, args) => new Promise(resolve => {
  // An app opened from the Dock has a short PATH, and adding a marketplace needs git.
  const env = { ...process.env, PATH: [process.env.PATH, '/usr/local/bin', '/opt/homebrew/bin'].filter(Boolean).join(path.delimiter) }
  execFile(claude, args, { env, timeout: 180_000, shell: /\.cmd$/i.test(claude) }, error => resolve(!error))
})

/** Only the install decides: the marketplace may already be there. */
async function install(claude, step = run) {
  let ok = false
  for (const args of STEPS) ok = await step(claude, args)
  // Only once the new one is there, so that a failure never leaves you with neither.
  if (ok) for (const args of RETIRE) await step(claude, args)
  return ok
}

module.exports = { findClaude, installed, install, NAME, OLD, STEPS, RETIRE }
