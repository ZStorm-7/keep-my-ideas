'use strict'
// The week in the garden: the last seven days, and how they compare with the seven before.
const DAY = 86_400_000

const dayOf = time => new Date(time).setHours(0, 0, 0, 0)
/** Counting by calendar day, so a clock change cannot shift anything. */
const daysBack = (now, n) => {
  const d = new Date(dayOf(now))
  d.setDate(d.getDate() - n)
  return d.getTime()
}

function week(chats, now) {
  const starts = Array.from({ length: 14 }, (_, i) => daysBack(now, 13 - i))
  const days = starts.map(at => ({ at, tokens: 0, worked: 0, failed: 0, chats: new Set(), projects: new Map() }))
  const find = time => days[starts.indexOf(dayOf(time))]
  for (const c of chats) {
    for (const u of c.usage.values()) {
      const day = find(u.time)
      if (!day) continue
      day.tokens += u.input + u.output
      day.chats.add(c.id)
      day.projects.set(c.project, (day.projects.get(c.project) || 0) + u.input + u.output)
    }
    for (const [at, n] of c.days || []) {
      const day = days[starts.indexOf(at)]
      if (!day) continue
      day.worked += n.worked
      day.failed += n.failed
    }
  }
  const sum = (list, key) => list.reduce((total, d) => total + d[key], 0)
  const now7 = days.slice(7)
  const old7 = days.slice(0, 7)
  const projects = new Map()
  for (const d of now7) for (const [name, n] of d.projects) projects.set(name, (projects.get(name) || 0) + n)
  const top = [...projects].sort((a, b) => b[1] - a[1])[0]
  const busiest = [...now7].sort((a, b) => b.tokens - a.tokens)[0]
  const worked = sum(now7, 'worked')
  const failed = sum(now7, 'failed')
  return {
    days: now7.map(d => ({ at: d.at, tokens: d.tokens, worked: d.worked, failed: d.failed, chats: d.chats.size })),
    tokens: sum(now7, 'tokens'),
    before: sum(old7, 'tokens'),
    chats: new Set(now7.flatMap(d => [...d.chats])).size,
    worked,
    failed,
    top: top ? top[0] : '',
    busiest: busiest.tokens ? busiest.at : 0,
  }
}

const short = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${n}`)
const change = w => (w.before ? Math.round(((w.tokens - w.before) / w.before) * 100) : null)

/** The report as plain text, for a note or a message. Projects only, never what was said. */
function report(w, picked = 0) {
  const c = change(w)
  return [
    'My week in the garden',
    `- ${w.chats} chats, ${picked} finished and picked`,
    `- ${w.worked} steps worked, ${w.failed} failed`,
    `- ${short(w.tokens)} tokens${c === null ? '' : `, ${Math.abs(c)}% ${c < 0 ? 'less' : 'more'} than the week before`}`,
    w.busiest ? `- Busiest day: ${new Date(w.busiest).toLocaleDateString(undefined, { weekday: 'long' })}` : '',
    w.top ? `- Most used on: ${w.top}` : '',
  ].filter(Boolean).join('\n')
}

module.exports = { week, report, change, dayOf, DAY }
