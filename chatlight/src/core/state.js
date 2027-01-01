'use strict'
// Turns what the logs say into one plain state per chat, with the reason for it.
const { baseName } = require('./text')

const MIN = 60_000

const ASKS = new Set(['AskUserQuestion', 'ExitPlanMode', 'request_user_input', 'approval'])
/** A helper agent writes to its own log, so the chat stays silent while it works. That is not waiting for you. */
const HELPERS = new Set(['Agent', 'Task', 'Workflow'])
/** Looking again at the same thing is normal. Making the same change or command again and again is a loop. */
const LOOPS = /^(Bash|Edit|Write|NotebookEdit):/

/** state is one of: needs-you, stuck, working, done, idle. Logs cannot show a permission prompt, so a long silent step is "maybe". */
function stateOf(chat, now) {
  if (chat.fixed) return chat.fixed // a tool that says for itself how it is doing
  const quiet = now - chat.last
  const pending = [...chat.pending.values()]
  const ask = pending.find(p => ASKS.has(p.name))
  // An old error is history, not something to act on.
  if (chat.apiError) return quiet > 120 * MIN ? { state: 'idle', why: `Ended with an error: ${chat.apiError}` } : { state: 'stuck', why: chat.apiError }
  if (chat.interrupted) return { state: 'idle', why: 'You stopped it' }
  if (chat.ended) return quiet > 30 * MIN ? { state: 'idle', why: 'Finished a while ago' } : { state: 'done', why: 'Finished replying' }
  if (ask) return { state: 'needs-you', why: ask.name === 'ExitPlanMode' ? 'A plan is waiting for your OK' : ask.name === 'approval' ? `Needs your OK: ${ask.what}` : 'It asked you a question' }
  if (quiet > 30 * MIN) return { state: 'idle', why: 'No activity' }
  if (chat.failsInRow >= 3) return { state: 'stuck', why: `${chat.failsInRow} steps failed in a row` }
  if (pending.some(p => HELPERS.has(p.name))) return { state: 'working', why: 'A helper agent is working' }
  if (chat.repeat.times >= 4 && LOOPS.test(chat.repeat.key)) return { state: 'stuck', why: `Same step tried ${chat.repeat.times} times` }
  if (pending.length > 0 && quiet > 2 * MIN) return { state: 'needs-you', why: `May be waiting for permission: ${pending.at(-1).what}` }
  if (pending.length === 0 && quiet > 5 * MIN) return { state: 'stuck', why: `Silent for ${Math.round(quiet / MIN)} minutes` }
  return { state: 'working', why: pending.length > 0 ? pending.at(-1).what : 'Thinking' }
}

/** Put away by hand, for tools that cannot say a chat is over. It comes back with the next request. */
const isAway = (chat, away = {}) => Boolean(away[chat.id]) && away[chat.id].turn >= (chat.turnStart || 0)

const ORDER = { 'needs-you': 0, stuck: 1, working: 2, done: 3, idle: 4 }

const startOfDay = now => new Date(now).setHours(0, 0, 0, 0)

/** Files that two chats have both edited in the last hour: one may be overwriting the other. */
function clashes(chats, now) {
  const by = new Map()
  for (const c of chats) {
    for (const [file, time] of c.files || []) if (now - time < 60 * MIN) by.set(file, [...(by.get(file) || []), c])
  }
  return [...by].filter(([, who]) => who.length > 1).map(([file, who]) => ({ file: baseName(file), chats: who.map(c => c.title || c.asked || baseName(c.cwd)) }))
}

/** Tokens used in each hour of today, and by each project. */
function spending(chats, today) {
  const hours = Array(24).fill(0)
  const projects = new Map()
  for (const c of chats) {
    for (const u of c.usage.values()) {
      if (u.time < today) continue
      const used = u.input + u.output
      hours[new Date(u.time).getHours()] += used
      projects.set(c.project, (projects.get(c.project) || 0) + used)
    }
  }
  const byProject = [...projects].map(([project, tokens]) => ({ project, tokens })).sort((a, b) => b.tokens - a.tokens).slice(0, 6)
  return { hours, byProject }
}

/** The plain object the window draws. Nothing in it but what it shows. */
function view(chats, limits, now) {
  const today = startOfDay(now)
  const rows = chats.map(c => {
    let tokens = 0
    for (const u of c.usage.values()) if (u.time >= today) tokens += u.input + u.output
    const { state, why } = stateOf(c, now)
    return {
      id: c.id, turn: c.turnStart || 0, steps: (c.steps || []).slice(-24), source: c.source, tool: c.tool || '', resume: c.resume || '', thread: c.thread || '', entry: c.entry || '', title: c.title || c.asked || c.project, project: c.project, cwd: c.cwd, asked: c.asked,
      model: c.model, state, why, quietMs: Math.max(0, now - c.last), tookMs: c.turnStart ? Math.max(0, c.last - c.turnStart) : 0,
      files: [...(c.files || [])].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([file]) => baseName(file)),
      worked: c.worked, failed: c.failed, lastWorked: c.lastWorked, lastError: c.lastError, tokens, context: c.context,
    }
  })
  rows.sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.quietMs - b.quietMs)
  const count = s => rows.filter(r => r.state === s).length
  return {
    at: now,
    chats: rows,
    limits,
    counts: { needsYou: count('needs-you'), stuck: count('stuck'), working: count('working'), done: count('done') },
    tokensToday: rows.reduce((sum, r) => sum + r.tokens, 0),
    clashes: clashes(chats, now),
    ...spending(chats, today),
  }
}

module.exports = { stateOf, view, isAway }
