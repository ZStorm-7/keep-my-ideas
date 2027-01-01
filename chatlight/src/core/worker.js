'use strict'
// Reads the logs on a thread of its own, so that a long one never holds up the cursor or the drawing.
const { parentPort, workerData } = require('node:worker_threads')
const claude = require('./claude')
const codex = require('./codex')
const gemini = require('./gemini')
const others = require('./others')
const desktop = require('./desktop')
const { view, isAway } = require('./state')
const { claudeLimits, fillsIn } = require('./limits')
const { demo, demoWeek } = require('./demo')
const { week } = require('./week')

const memos = { claude: new Map(), codex: new Map(), gemini: new Map() }
const history = []

function look(now, away) {
  if (workerData.demo) return without(demo(now), away)
  const from = codex.scan(codex.root(), memos.codex, now)
  // Archived or deleted in the Claude app: gone from the garden too.
  const known = desktop.records()
  const own = claude.scan(claude.root(), memos.claude, now).filter(c => !desktop.gone(c, known, now))
  const all = [...own, ...from.chats, ...gemini.scan(gemini.root(), memos.gemini, now), ...others.scan(others.root(), now)]
  const out = view(all.filter(c => !isAway(c, away)), [...claudeLimits(now), ...from.limits], now)
  for (const l of out.limits) {
    const key = `${l.tool} ${l.name}`
    // A sample every 15 seconds is plenty for the pace estimate.
    if (!history.some(h => h.key === key && now - h.at < 15_000)) history.push({ key, at: now, percent: l.percent, resetsAt: l.resetsAt })
    l.fillsInMs = fillsIn(history.filter(h => h.key === key), l, now)
  }
  while (history.length > 0 && now - history[0].at > 3_600_000) history.shift()
  return out
}

const without = (v, away) => ({ ...v, chats: v.chats.filter(c => !isAway({ id: c.id, turnStart: c.turn }, away)) })

/** Two weeks of logs, read fresh and let go of again. */
const lately = now => (workerData.demo ? demoWeek(now) : week([...claude.scan(claude.root(), new Map(), now, 14 * 24), ...codex.scan(codex.root(), new Map(), now, 14 * 24).chats, ...gemini.scan(gemini.root(), new Map(), now, 14 * 24)], now))

parentPort.on('message', ({ id, job, away }) => {
  try {
    parentPort.postMessage({ id, job, value: job === 'week' ? lately(Date.now()) : look(Date.now(), away) })
  } catch (error) {
    parentPort.postMessage({ id, job, error: String(error && error.stack) })
  }
})
