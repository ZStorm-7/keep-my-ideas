'use strict'
// The side panel shows a chat's protected ideas, whichever AI tool the chat is in. It asks the same checker the panel in
// Claude uses, which the app carries with it. Only a press by the person restores or keeps anything.
const fs = require('node:fs')
const path = require('node:path')
const { execFile } = require('node:child_process')

const run = (file, args) => new Promise(resolve => execFile(file, args, { timeout: 15_000, maxBuffer: 4e6, env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONDONTWRITEBYTECODE: '1' } }, (error, out) => resolve(error ? null : String(out))))

/** Python 3 by whichever name this computer has it. Windows often has only `python` or `py`. */
let python = null
async function findPython(ask = run) {
  if (python) return python
  for (const name of ['python3', 'python', 'py']) {
    if (/^3/.test(((await ask(name, ['-c', 'import sys; print(sys.version_info[0])'])) || '').trim())) return (python = name)
  }
  return ''
}

const script = () => [process.resourcesPath && path.join(process.resourcesPath, 'kmi.py'), path.join(__dirname, '..', '..', '..', 'scripts', 'kmi.py')].find(file => file && fs.existsSync(file)) || ''
const safe = cwd => typeof cwd === 'string' && path.isAbsolute(cwd) && fs.existsSync(cwd)
const protects = cwd => safe(cwd) && fs.existsSync(path.join(cwd, '.keep-my-ideas'))

const call = async (cwd, args, ask = run) => {
  const name = await findPython(ask)
  return name && script() ? ask(name, [script(), '--project', cwd, ...args]) : null
}

/** What is protected in this folder and which ideas have changed. */
async function read(cwd, ask = run) {
  const empty = { protected: [], changes: [], python: true }
  if (!protects(cwd)) return empty
  if (!(await findPython(ask))) return { ...empty, python: false }
  try {
    const found = JSON.parse(await call(cwd, ['status', '--json'], ask))
    return { ...empty, protected: found.protected, changes: found.changes.slice(0, 10) }
  } catch {
    return empty
  }
}

/** `action` is restore or keep; the id must be one the checker gave. */
async function answer(cwd, action, id, ask = run) {
  if (!['restore', 'keep'].includes(action) || !/^[0-9a-f]{6,16}$/.test(String(id)) || !protects(cwd)) return false
  return (await call(cwd, [action, id], ask)) !== null
}

module.exports = { read, answer, findPython, protects }
