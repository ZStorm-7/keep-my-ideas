'use strict'
// Decides what is worth interrupting someone for: only changes, each once.
function alerts(before, now) {
  if (!before) return [] // the first look is not news
  const was = new Map(before.chats.map(c => [c.id, c]))
  const out = []
  for (const c of now.chats) {
    const old = was.get(c.id)
    if (!old || old.state === c.state) continue
    if (c.state === 'needs-you') out.push({ kind: 'needs-you', title: `${c.project} needs you`, body: c.why, id: c.id })
    if (c.state === 'stuck') out.push({ kind: 'stuck', title: `${c.project} is stuck`, body: c.why, id: c.id })
    if (c.state === 'done' && old.state === 'working' && c.tookMs > 120_000) out.push({ kind: 'done', title: `${c.project} finished`, body: c.title, id: c.id })
  }
  const previous = new Map(before.limits.map(l => [`${l.tool} ${l.name}`, l.percent]))
  for (const l of now.limits) {
    const old = previous.get(`${l.tool} ${l.name}`)
    const crossed = [95, 80].find(mark => old !== undefined && old < mark && l.percent >= mark)
    if (crossed) out.push({ kind: 'limit', title: `${l.tool} ${l.name.toLowerCase()} limit`, body: `${Math.round(l.percent)}% used` })
  }
  return out
}

/** A short plain-text summary of the day, for a standup or a note. */
function summary(view) {
  const lines = view.chats.map(c => `- ${c.project}: ${c.title} (${c.why}; ${c.worked} steps worked, ${c.failed} failed)`)
  return [`Chats in the last day: ${view.chats.length}`, ...lines].join('\n')
}

module.exports = { alerts, summary }
