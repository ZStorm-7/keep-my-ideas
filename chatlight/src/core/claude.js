'use strict'
// Claude Code keeps one log per chat under ~/.claude/projects. Read-only, no sign-in tokens.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { short, baseName } = require('./text')
const { readNew } = require('./tail')

const root = (env = process.env) => path.join(env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects')

const blank = () => ({
  title: '', cwd: '', asked: '', model: '', last: 0, ended: false, interrupted: false, apiError: '',
  pending: new Map(), failsInRow: 0, lastError: '', lastWorked: '', worked: 0, failed: 0,
  repeat: { key: '', times: 0 }, usage: new Map(), context: 0, turnStart: 0, files: new Map(), steps: [], days: new Map(), entry: '',
})

const describe = (name, input = {}) => {
  // Connector tools are named like mcp__server__do_thing: say it in words.
  const mcp = /^mcp__(.+?)__(.+)$/.exec(name)
  if (mcp) {
    const server = /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(mcp[1]) ? 'Connector' : mcp[1].replace(/[_-]+/g, ' ')
    return `${server}: ${mcp[2].replace(/[_-]+/g, ' ')}`
  }
  const file = input.file_path || input.notebook_path
  if (file) return `${name} ${baseName(file)}`
  const said = input.description || input.command || input.pattern || input.query || ''
  return said ? short(`${name}: ${said}`, 70) : name
}

const textOf = content =>
  typeof content === 'string' ? content : (content || []).filter(c => c.type === 'text').map(c => c.text).join(' ')

/** Applies one log line to what is known about a chat. */
function apply(s, line) {
  if (line.type === 'custom-title') s.title = short(line.customTitle, 60)
  if (line.isSidechain || line.isMeta) return s
  if (line.cwd) s.cwd = line.cwd
  if (line.entrypoint) s.entry = line.entrypoint
  const time = Date.parse(line.timestamp || '') || 0
  const message = line.message
  if (!message || (line.type !== 'user' && line.type !== 'assistant')) return s
  s.last = Math.max(s.last, time)

  if (line.type === 'assistant') {
    if (line.isApiErrorMessage) {
      s.apiError = short(textOf(message.content) || 'The request failed', 80)
      s.ended = true
      return s
    }
    s.apiError = ''
    if (message.model && message.model !== '<synthetic>') s.model = message.model
    if (message.usage) {
      // One reply is written as several lines that repeat its counts: keep one per message.
      const u = message.usage
      s.usage.set(message.id || line.requestId || line.uuid, { time, input: u.input_tokens || 0, output: u.output_tokens || 0 })
      s.context = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0)
    }
    for (const part of Array.isArray(message.content) ? message.content : []) {
      if (part.type !== 'tool_use') continue
      if (/^(Edit|Write|NotebookEdit)$/.test(part.name)) {
        const edited = part.input?.file_path || part.input?.notebook_path
        if (edited) s.files.set(edited, time)
      }
      s.pending.set(part.id, { name: part.name, what: describe(part.name, part.input), time })
      const key = `${part.name}:${JSON.stringify(part.input || {})}`.slice(0, 400)
      s.repeat = key === s.repeat.key ? { key, times: s.repeat.times + 1 } : { key, times: 1 }
    }
    s.ended = message.stop_reason === 'end_turn' || message.stop_reason === 'stop_sequence'
    return s
  }

  const parts = Array.isArray(message.content) ? message.content : []
  const results = parts.filter(p => p.type === 'tool_result')
  if (results.length > 0) {
    for (const r of results) {
      const call = s.pending.get(r.tool_use_id)
      s.pending.delete(r.tool_use_id)
      s.steps.push(r.is_error ? 0 : 1)
      const day = new Date(time).setHours(0, 0, 0, 0)
      const tally = s.days.get(day) || { worked: 0, failed: 0 }
      tally[r.is_error ? 'failed' : 'worked'] += 1
      s.days.set(day, tally)
      if (s.steps.length > 24) s.steps.shift()
      const what = call ? call.what : 'A step'
      if (r.is_error) {
        s.failed += 1
        s.failsInRow += 1
        s.lastError = what
      } else {
        s.worked += 1
        s.failsInRow = 0
        s.lastWorked = what
      }
    }
    s.ended = false
    return s
  }
  const text = textOf(message.content).trim()
  if (text.startsWith('[Request interrupted')) {
    Object.assign(s, { interrupted: true, ended: true })
    s.pending.clear()
    return s
  }
  // Lines that start with a tag are notices from the app, not the person.
  if (text === '' || text.startsWith('<') || line.isCompactSummary) return s
  s.pending.clear()
  Object.assign(s, { asked: short(text), ended: false, interrupted: false, apiError: '', turnStart: time, failsInRow: 0 })
  s.repeat = { key: '', times: 0 }
  return s
}

/** Every chat written to in the last `hours`. `memos` carries progress between calls. */
function scan(dir, memos, now, hours = 24) {
  const chats = []
  let folders = []
  try {
    folders = fs.readdirSync(dir, { withFileTypes: true }).filter(f => f.isDirectory())
  } catch {
    return chats
  }
  const seen = new Set()
  for (const folder of folders) {
    let files = []
    try {
      files = fs.readdirSync(path.join(dir, folder.name)).filter(f => f.endsWith('.jsonl'))
    } catch {
      continue
    }
    for (const name of files) {
      const file = path.join(dir, folder.name, name)
      try {
        if (now - fs.statSync(file).mtimeMs > hours * 3_600_000) continue
        const memo = memos.get(file) || { offset: 0, rest: '', data: null }
        const { lines, mtimeMs } = readNew(file, memo)
        memo.data = lines.reduce(apply, memo.data || blank())
        memos.set(file, memo)
        seen.add(file)
        const s = memo.data
        if (!s.asked && !s.title && s.usage.size === 0) continue
        chats.push({ ...s, id: name.slice(0, -6), source: 'claude', tool: 'Claude', resume: `claude --resume ${name.slice(0, -6)}`, project: baseName(s.cwd), last: Math.max(s.last, mtimeMs) })
      } catch {
        // One unreadable chat must not hide the others.
      }
    }
  }
  for (const file of memos.keys()) if (!seen.has(file)) memos.delete(file)
  return chats
}

module.exports = { root, scan, apply, blank, describe }
