'use strict'
// When the strip comes out and when it goes. Plain logic, so it can be tested.
const EDGE = 2 // "the top" means the top edge itself; two pixels allow for scaled screens
const DWELL = 140 // sliding along the edge into the spot counts once the cursor settles there
const GRACE = { bar: 120, panel: 220 } // a shaky hand on the border must not make it flicker
const PAD = 6

const inside = (p, r, pad = 0) => p.x >= r.x - pad && p.x < r.x + r.width + pad && p.y >= r.y - pad && p.y < r.y + r.height + pad

/** Is the cursor touching the top edge, in the middle stretch where the strip hangs? */
const atEdge = (p, bounds, width) => Math.abs(p.x - (bounds.x + bounds.width / 2)) <= width / 2 && p.y >= bounds.y && p.y <= bounds.y + EDGE

/** `memo` carries what was seen last time. Returns 'show', 'hide' or ''. */
function step(memo, { now, pointer, bounds, width, strip, mode, held }) {
  const rising = memo.lastY !== undefined && pointer.y < memo.lastY
  memo.lastY = pointer.y
  if (mode === 'tucked') {
    if (!atEdge(pointer, bounds, width)) {
      memo.armed = true // it has to arrive: a cursor left resting there does not reopen a strip you closed
      memo.edgeAt = 0
      return ''
    }
    if (!memo.armed) return ''
    memo.edgeAt = memo.edgeAt || now
    if (!rising && now - memo.edgeAt < DWELL) return ''
    Object.assign(memo, { leftAt: 0, edgeAt: 0 })
    return 'show'
  }
  memo.armed = false
  const on = inside(pointer, strip, PAD)
  if (on) memo.peekUntil = 0 // you came to it, so from here leaving closes it
  if (on || held || now < (memo.peekUntil || 0)) {
    memo.leftAt = 0
    return ''
  }
  memo.leftAt = memo.leftAt || now
  if (now - memo.leftAt < GRACE[mode]) return ''
  memo.armed = true // it left by itself, so a quick flick back works at once
  return 'hide'
}

module.exports = { step, atEdge, inside, EDGE, DWELL, GRACE }
