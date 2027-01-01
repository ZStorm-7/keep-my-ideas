'use strict'
// Claude's plan limits are not in the chat logs. The small add-on in mod/ saves them to this file.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const file = () => path.join(os.homedir(), '.chatlight', 'claude-limits.json')

const NAMES = { five_hour: '5-hour', seven_day: 'Weekly' }

function claudeLimits(now, from = file()) {
  try {
    const saved = JSON.parse(fs.readFileSync(from, 'utf8'))
    return saved.limits
      .map(l => ({ tool: 'Claude', name: NAMES[l.kind] || String(l.kind).replace(/_/g, ' '), percent: Number(l.percentUsed) || 0, resetsAt: Date.parse(l.resetsAt || '') || 0 }))
      .filter(l => !l.resetsAt || l.resetsAt > now)
  } catch {
    return []
  }
}

/** When will this limit fill up at the recent pace? Returns milliseconds from now, or 0 if not before it resets. */
function fillsIn(history, limit, now) {
  const recent = history.filter(h => now - h.at <= 3_600_000 && h.resetsAt === limit.resetsAt)
  if (recent.length < 2) return 0
  const first = recent[0]
  const span = now - first.at
  const rise = limit.percent - first.percent
  if (span < 10 * 60_000 || rise <= 0) return 0
  const left = ((100 - limit.percent) / rise) * span
  return limit.resetsAt && now + left >= limit.resetsAt ? 0 : left
}

module.exports = { claudeLimits, fillsIn, file }
