'use strict'
// How often to look: as often as is useful while something happens, rarely when nothing does.
const LIVE = 1000
const IDLE = 10_000
const GAP = 300 // never more often than this, however fast the logs are written
const SETTLE = 60_000

const isIdle = (counts, now, changedAt) => counts.working === 0 && now - changedAt > SETTLE

/** Milliseconds until the next look. `changed` means a log was just written. */
function wait({ counts, now, changedAt, lookedAt, changed }) {
  const soon = Math.max(0, GAP - (now - lookedAt))
  if (changed) return soon
  return Math.max(soon, isIdle(counts, now, changedAt) ? IDLE : LIVE)
}

module.exports = { wait, isIdle, LIVE, IDLE, GAP }
