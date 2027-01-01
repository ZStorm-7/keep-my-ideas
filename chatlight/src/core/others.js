'use strict'
// Any other AI tool can be in the garden: it keeps a small JSON file for each chat in ~/.chatlight/chats. See OTHER-TOOLS.md.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { short, baseName } = require('./text')
const { blank } = require('./claude')

const root = () => path.join(os.homedir(), '.chatlight', 'chats')
const STATES = new Set(['working', 'needs-you', 'stuck', 'done'])
const WHY = { working: 'Working', 'needs-you': 'It is waiting for you', stuck: 'It ran into a problem', done: 'Finished replying' }
const number = n => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0)

function scan(dir, now, hours = 24) {
  let files = []
  try {
    files = fs.readdirSync(dir).filter(f => f.endsWith('.json'))
  } catch {
    return []
  }
  const chats = []
  for (const name of files.slice(0, 200)) {
    try {
      const file = path.join(dir, name)
      const { mtimeMs, size } = fs.statSync(file)
      if (size > 64_000 || now - mtimeMs > hours * 3_600_000) continue
      const c = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!STATES.has(c.state)) continue
      const tool = short(c.tool || 'Other', 24)
      const cwd = typeof c.cwd === 'string' ? c.cwd : ''
      const s = blank()
      // Silent for long enough, a chat that said it was working has most likely been closed.
      const quiet = now - mtimeMs
      const fixed = (c.state === 'working' || c.state === 'done') && quiet > 30 * 60_000 ? { state: 'idle', why: 'No activity' } : { state: c.state, why: short(c.why || WHY[c.state], 80) }
      chats.push({
        ...s, id: `other-${name.slice(0, -5)}`, source: 'other', tool, resume: '', cwd, project: c.project ? short(c.project, 40) : cwd ? baseName(cwd) : tool,
        title: short(c.title || '', 60), asked: short(c.asked || c.title || ''), worked: number(c.worked), failed: number(c.failed), lastError: short(c.lastError || '', 70),
        steps: Array.isArray(c.steps) ? c.steps.slice(-24).map(x => (x ? 1 : 0)) : [], usage: number(c.tokensToday) ? new Map([['all', { time: now, input: number(c.tokensToday), output: 0 }]]) : s.usage,
        turnStart: number(c.startedAt), last: mtimeMs, fixed,
      })
    } catch {
      // Half written, or not for us.
    }
  }
  return chats
}

module.exports = { root, scan }
