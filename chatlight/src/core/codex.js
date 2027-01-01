'use strict'
// Codex keeps one log per chat under ~/.codex/sessions. Same rules: local, read-only.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { short, baseName } = require('./text')
const { readNew } = require('./tail')
const { blank, describe } = require('./claude')

const root = (env = process.env) => path.join(env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions')

const asks = (s, text, time) => {
  const said = String(text || '').trim()
  if (said) Object.assign(s, { asked: short(said), ended: false, interrupted: false, apiError: '', turnStart: time, failsInRow: 0 })
}

const parse = text => {
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}

/** What a step is, in words: the command it runs, or the tool it uses. */
const stepOf = p => {
  const args = typeof p.arguments === 'string' ? parse(p.arguments) : p.arguments || {}
  const command = args.command ?? args.cmd ?? p.action?.command
  const line = Array.isArray(command) ? command.filter(part => !/^(\/bin\/)?(bash|zsh|sh)$|^-l?c$/.test(part)).join(' ') : command
  return line ? describe('Command', { command: line }) : describe(p.name || 'A step', args)
}

/** Commands say how they ended in the first lines of their output. */
const failed = output => {
  const text = typeof output === 'string' ? output : Array.isArray(output) ? output.map(o => o?.text || '').join(' ') : output?.content || ''
  if (output && output.success === false) return true
  const code = /"exit_code":\s*(-?\d+)|exit(?:ed with)? code:?\s*(-?\d+)/i.exec(String(text).slice(0, 4000))
  return Boolean(code) && Number(code[1] ?? code[2]) !== 0
}

/** Two generations of log: the older names your message `user_message`, the newer a completed item of type UserMessage. */
function apply(s, line) {
  const p = line.payload || {}
  const time = Date.parse(line.timestamp || '') || 0
  s.last = Math.max(s.last, time)
  if (line.type === 'session_meta') {
    if (p.cwd) s.cwd = p.cwd
    s.thread = p.id || s.thread
    s.child = Boolean(p.parent_thread_id || p.source?.subagent || p.source?.internal) // a helper, or Codex's own housekeeping
    s.entry = /vscode/i.test(p.originator || p.source || '') ? 'codex-vscode' : /desktop/i.test(p.originator || '') ? 'codex-desktop' : 'codex-cli'
  }
  if (line.type === 'turn_context' && p.model) s.model = String(p.model)
  if (p.type === 'user_message') asks(s, p.message, time)
  if (p.type === 'item_completed' && p.item?.type === 'UserMessage') asks(s, (p.item.content || []).map(c => c.text || '').join(' '), time)
  if (p.type === 'item_completed' && p.item?.type === 'FileChange' && p.item.status !== 'failed') for (const file of Object.keys(p.item.changes || {})) s.files.set(file, time)
  if (p.type === 'patch_apply_end' && p.success) for (const file of Object.keys(p.changes || {})) s.files.set(file, time)
  if (/^(task|turn)_started$/.test(p.type)) Object.assign(s, { ended: false, interrupted: false, apiError: '', turnStart: s.turnStart || time })
  if (/^(task|turn)_complete$/.test(p.type)) {
    s.ended = true
    s.apiError = p.error ? short(p.error.message || 'The request failed', 80) : '' // it also "completes" when it runs into a limit
    s.pending.clear()
  }
  if (p.type === 'turn_aborted') {
    Object.assign(s, { ended: true, interrupted: true })
    s.pending.clear()
  }
  if (line.type === 'response_item' && /^(function_call|custom_tool_call|local_shell_call)$/.test(p.type) && p.call_id) s.pending.set(p.call_id, { name: p.name || 'shell', what: stepOf(p), time })
  if (line.type === 'response_item' && /^(function_call|custom_tool_call)_output$/.test(p.type)) {
    const what = s.pending.get(p.call_id)?.what || 'A step'
    s.pending.delete(p.call_id)
    const bad = failed(p.output)
    s[bad ? 'failed' : 'worked'] += 1
    s.failsInRow = bad ? s.failsInRow + 1 : 0
    s[bad ? 'lastError' : 'lastWorked'] = what
    s.steps = [...s.steps, bad ? 0 : 1].slice(-24)
    const day = new Date(time).setHours(0, 0, 0, 0)
    const tally = s.days.get(day) || { worked: 0, failed: 0 }
    tally[bad ? 'failed' : 'worked'] += 1
    s.days.set(day, tally)
  }
  if (p.type === 'token_count') {
    const used = p.info && p.info.last_token_usage
    if (used) {
      s.usage.set(`${time}`, { time, input: Math.max(0, (used.input_tokens || 0) - (used.cached_input_tokens || 0)), output: used.output_tokens || 0 })
      s.context = used.input_tokens || s.context
    }
    if (p.rate_limits) s.limits = { time, ...p.rate_limits }
  }
  return s
}

function walk(dir, out = []) {
  let entries = []
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) walk(full, out)
    else if (e.name.startsWith('rollout-') && e.name.endsWith('.jsonl')) out.push(full)
  }
  return out
}

const kindOf = minutes => (minutes === 300 ? '5-hour' : minutes === 10080 ? 'Weekly' : 'Current')

function scan(dir, memos, now, hours = 24) {
  const chats = []
  let newest = null
  for (const file of walk(dir)) {
    try {
      if (now - fs.statSync(file).mtimeMs > hours * 3_600_000) continue
      const memo = memos.get(file) || { offset: 0, rest: '', data: null }
      const { lines, mtimeMs } = readNew(file, memo)
      memo.data = lines.reduce(apply, memo.data || blank())
      memos.set(file, memo)
      const s = memo.data
      if (s.limits && (!newest || s.limits.time > newest.time)) newest = s.limits
      if (s.child || (!s.asked && s.usage.size === 0)) continue
      const thread = /^[\w-]{8,64}$/.test(s.thread || '') ? s.thread : ''
      chats.push({ ...s, id: path.basename(file, '.jsonl'), source: 'codex', tool: 'Codex', thread, resume: `codex resume${thread ? ` ${thread}` : ''}`, project: baseName(s.cwd), last: Math.max(s.last, mtimeMs) })
    } catch {
      // One unreadable chat must not hide the others.
    }
  }
  const limits = [newest && newest.primary, newest && newest.secondary]
    .filter(w => w && (!w.resets_at || w.resets_at * 1000 > now))
    .map(w => ({ tool: 'Codex', name: kindOf(w.window_minutes), percent: w.used_percent || 0, resetsAt: w.resets_at ? w.resets_at * 1000 : 0 }))
  return { chats, limits }
}

module.exports = { root, scan, apply }
