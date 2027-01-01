'use strict'
// The side panel's place on the screen. Plain logic, so it can be tested.
const WIDTHS = { narrow: 300, wide: 400 }
const TAB = { width: 34, height: 128 }

/** Against the right edge of the usable screen: the whole height when open, a small tab half way down when folded. */
function place(area, { folded, wide }) {
  const width = folded ? TAB.width : Math.min(wide ? WIDTHS.wide : WIDTHS.narrow, area.width)
  const height = folded ? Math.min(TAB.height, area.height) : area.height
  return { x: area.x + area.width - width, y: area.y + (folded ? Math.round((area.height - height) / 2) : 0), width, height }
}

module.exports = { place, WIDTHS, TAB }
