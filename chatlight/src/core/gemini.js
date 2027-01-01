'use strict'
// Gemini CLI keeps one log per chat under ~/.gemini/tmp/<project>/chats. A message is written again, whole, whenever it changes.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { short, baseName } = require('./text')
const { readNew } = require('./tail')
const { blank, describe } = require('./claude')

const root = (env = process.env) => path.join(env.GEMINI_CLI_HOME || os.homedir(), '.gemini', 'tmp')

const textOf = content => (typeof content === 'string' ? content : Array.isArray(content) ? content.map(c => (typeof c === 'string' ? c : c?.text || '')).join('') : content?.text || '')

function apply(log, line) {
  if (line.$rewindTo) {
    const ids = [...log.messages.keys()]
    const from = ids.indexOf(line.$rewindTo)
    for (const id of from < 0 ? ids : ids.slice(from)) log.messages.delete(id)
  } else if (line.$set) {
    if (Array.isArray(line.$set.messages)) log.messages = new Map(line.$set.messages.filter(m => m?.id).map(m => [m.id, m]))
    if (line.$set.summary) log.title = short(line.$set.summary, 60)
  } else if (line.id && line.type) {
    log.messages.set(line.id, line)
  } else if (line.sessionId) {
    log.id = line.sessionId
    log.child = line.kind === 'subagent'
    if (Array.isArray(line.messages)) log.messages = new Map(line.messages.filter(m => m?.id).map(m => [m.id, m])) // the older format, one object
  }
  return log
}

/** What the messages come to. Worked out afresh, as any of them may have changed. */
function chatOf(log) {
  const s = blank()
  s.title = log.title || ''
  for (const m of log.messages.values()) {
    const time = Date.parse(m.timestamp || '') || 0
    s.last = Math.max(s.last, time)
    if (m.type === 'user') {
      const text = textOf(m.displayContent ?? m.content).trim()
      if (text) Object.assign(s, { asked: short(text), ended: false, apiError: '', turnStart: time, failsInRow: 0 })
    } else if (m.type === 'error') {
      Object.assign(s, { apiError: short(textOf(m.content) || 'The request failed', 80), ended: true })
    } else if (m.type === 'gemini') {
      s.apiError = ''
      if (m.model) s.model = m.model
      if (m.tokens) {
        s.usage.set(m.id, { time, input: Math.max(0, (m.tokens.input || 0) - (m.tokens.cached || 0)), output: (m.tokens.output || 0) + (m.tokens.thoughts || 0) })
        s.context = m.tokens.input || 0
      }
      const calls = m.toolCalls || []
      for (const call of calls) {
        const what = describe(call.displayName || call.name, call.args)
        if (!/^(success|error|cancelled)$/.test(call.status)) {
          s.pending.set(call.id, { name: call.status === 'awaiting_approval' ? 'ExitPlanMode' : call.name, what, time })
          continue
        }
        if (call.status === 'cancelled') continue
        const ok = call.status === 'success'
        s[ok ? 'worked' : 'failed'] += 1
        s.failsInRow = ok ? 0 : s.failsInRow + 1
        s[ok ? 'lastWorked' : 'lastError'] = what
        s.steps = [...s.steps, ok ? 1 : 0].slice(-24)
        const day = new Date(time).setHours(0, 0, 0, 0)
        const tally = s.days.get(day) || { worked: 0, failed: 0 }
        tally[ok ? 'worked' : 'failed'] += 1
        s.days.set(day, tally)
        const file = call.args?.file_path || call.args?.absolute_path
        if (ok && file && /write|replace|edit/i.test(call.name)) s.files.set(file, time)
      }
      s.ended = calls.length === 0 && textOf(m.content).trim() !== ''
    }
  }
  return s
}

function scan(dir, memos, now, hours = 24) {
  const chats = []
  let projects = []
  try {
    projects = fs.readdirSync(dir, { withFileTypes: true }).filter(p => p.isDirectory())
  } catch {
    return chats
  }
  const seen = new Set()
  for (const project of projects) {
    const folder = path.join(dir, project.name, 'chats')
    let files = []
    let cwd = ''
    try {
      files = fs.readdirSync(folder).filter(f => /^session-.*\.jsonl?$/.test(f))
      cwd = fs.readFileSync(path.join(dir, project.name, '.project_root'), 'utf8').trim()
    } catch {
      // No chats yet, or an older version that did not note the folder.
    }
    for (const name of files) {
      const file = path.join(folder, name)
      try {
        if (now - fs.statSync(file).mtimeMs > hours * 3_600_000) continue
        const old = name.endsWith('.json')
        const memo = (!old && memos.get(file)) || { offset: 0, rest: '', data: null }
        const fresh = { id: name.replace(/\.jsonl?$/, ''), title: '', child: false, messages: new Map() }
        let mtimeMs = fs.statSync(file).mtimeMs
        if (old) memo.data = apply(fresh, JSON.parse(fs.readFileSync(file, 'utf8')))
        else {
          const read = readNew(file, memo)
          mtimeMs = read.mtimeMs
          memo.data = read.lines.reduce(apply, memo.data || fresh)
        }
        memos.set(file, memo)
        seen.add(file)
        const s = chatOf(memo.data)
        if (memo.data.child || !s.asked) continue
        chats.push({ ...s, id: memo.data.id, source: 'gemini', tool: 'Gemini', resume: `gemini --resume ${memo.data.id}`, cwd, project: cwd ? baseName(cwd) : 'Gemini', last: Math.max(s.last, mtimeMs) })
      } catch {
        // One unreadable chat must not hide the others.
      }
    }
  }
  for (const file of memos.keys()) if (!seen.has(file)) memos.delete(file)
  return chats
}

module.exports = { root, scan, apply, chatOf }
