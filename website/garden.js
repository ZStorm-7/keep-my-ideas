'use strict'
// The drawings: plants, a few night specks, and a line that tracks how far you have read.
;(() => {
  const NS = 'http://www.w3.org/2000/svg'
  const shape = (tag, attrs, ...kids) => {
    const node = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    node.append(...kids)
    return node
  }
  // The same page every visit: a small counter stands in for chance.
  let seed = 7
  const rnd = (a, b) => a + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (b - a)

  const leaf = (x, y, turn, long, cls = 'leaf') => shape('path', { class: cls, transform: `translate(${x} ${y}) rotate(${turn})`, d: `M0 0Q${long / 2} ${-long / 3.4} ${long} 0Q${long / 2} ${long / 3.4} 0 0zM0 0H${long * 0.8}` })
  const daisy = (x, y, r) => shape('g', { class: 'daisy', transform: `translate(${x} ${y})` }, ...Array.from({ length: 10 }, (_, i) => shape('ellipse', { class: 'petal', cy: -r, rx: r * 0.34, ry: r * 0.8, transform: `rotate(${i * 36})` })), shape('circle', { class: 'heart', r: r * 0.45 }))

  /** One stalk from the ground up, with leaves to both sides and, sometimes, a flower on top. */
  function stalk(x, base, tall, lean, flower) {
    const top = { x: x + lean, y: base - tall }
    const parts = [shape('path', { class: 'stem', d: `M${x} ${base}Q${x} ${base - tall / 2} ${top.x} ${top.y}` })]
    for (let t = 0.18, i = 0; t < 0.92; t += 0.11, i++) {
      const px = x + lean * t * t
      const py = base - tall * t
      parts.push(leaf(px, py, i % 2 ? -36 : -144, 34 * (1 - t / 2)))
      parts.push(leaf(px, py + 6, i % 2 ? -150 : -30, 26 * (1 - t / 2), 'leaf pale'))
    }
    if (flower) parts.push(daisy(top.x, top.y, 13))
    const sway = shape('g', { class: 'sway' }, ...parts)
    return sway
  }

  for (const host of document.querySelectorAll('[data-plants]')) {
    const svg = shape('svg', { viewBox: '0 0 220 520' }, stalk(40, 520, 430, 24, false), stalk(72, 520, 300, 40, true), stalk(22, 520, 250, -6, true), stalk(118, 520, 170, 26, false), stalk(160, 520, 110, 14, true))
    host.append(svg)
  }

  for (const host of document.querySelectorAll('[data-bed]')) {
    const svg = shape('svg', { viewBox: '0 0 1440 120', preserveAspectRatio: 'xMidYMax slice' })
    for (let x = 20, i = 0; x < 1440; x += rnd(28, 52), i++) svg.append(stalk(x, 120, rnd(40, 100), rnd(-12, 12), i % 4 === 1))
    host.append(svg)
  }

  /** Six stages, from a seed in the soil to an old oak. Drawn in a 100 by 120 box with the ground at 104. */
  const path = (cls, d) => shape('path', { class: cls, d })
  const dot = (cls, cx, cy, r) => shape('circle', { class: cls, cx, cy, r })
  const acorn = (x, y) => shape('g', { transform: `translate(${x} ${y})` }, shape('ellipse', { class: 'heart', cy: 2.6, rx: 2.4, ry: 3.2 }), path('cap', 'M-3 1.4Q0 -2.6 3 1.4ZM0 -1.2v-1.8'))
  /** A crown of leaves: soft clumps behind, single leaves over them. */
  function crown(cx, cy, r, leaves) {
    const clumps = [[0, -0.45, 0.72, 'back'], [-0.72, 0.05, 0.62, 'back'], [0.72, 0.05, 0.62, 'back'], [-0.34, 0.28, 0.66, 'mid'], [0.36, 0.26, 0.66, 'mid'], [0, -0.1, 0.72, 'front']]
    const parts = clumps.map(([x, y, size, tone]) => dot(`clump ${tone}`, cx + x * r, cy + y * r, size * r))
    for (let i = 0; i < leaves; i++) {
      const turn = i * 2.39996 // spreads them evenly, never in rows
      const far = Math.sqrt((i + 0.5) / leaves) * r * 1.08
      parts.push(leaf(cx + Math.cos(turn) * far, cy + Math.sin(turn) * far * 0.78, (turn * 180) / Math.PI, r * 0.3, i % 3 ? 'leaf' : 'leaf pale'))
    }
    return parts
  }
  const stages = [
    // Seed: a mound of earth, the seed, and the first white root
    () => [path('earth', 'M28 104Q50 88 72 104Z'), path('root', 'M50 100q-2 6-7 9M50 101q3 5 2 10'), shape('ellipse', { class: 'heart', cx: 50, cy: 96, rx: 8, ry: 5.5, transform: 'rotate(-18 50 96)' }), path('stem', 'M53 92q3-6 8-6')],
    // Sprout: two round first leaves
    () => [path('stem', 'M50 104Q47 90 50 76'), leaf(50, 77, -158, 21), leaf(50, 77, -22, 21, 'leaf pale'), path('root', 'M50 104q-3 5-8 7M50 104q4 4 7 8')],
    // Sapling: a young stem with leaves up both sides
    () => [path('stem', 'M50 104Q45 76 51 48'), leaf(48, 90, -155, 22), leaf(48, 80, -26, 22, 'leaf pale'), leaf(48, 69, -150, 20, 'leaf pale'), leaf(49, 60, -30, 19), leaf(51, 49, -118, 16), leaf(51, 49, -58, 16)],
    // Bloom: one open flower and two buds
    () => [path('stem', 'M50 104Q46 72 50 36M49 82Q36 74 33 60M49 70Q63 64 68 50'), leaf(49, 94, -162, 26), leaf(49, 94, -18, 26, 'leaf pale'), leaf(42, 74, -120, 14, 'leaf pale'), leaf(59, 65, -40, 14), dot('heart', 33, 57, 4.5), path('leaf', 'M28 59q5 8 10 0q-5 3-10 0Z'), dot('heart', 68, 47, 4.5), path('leaf', 'M63 49q5 8 10 0q-5 3-10 0Z'), daisy(50, 30, 12)],
    // Grove: three trees together, with grass and blossom at their feet
    () => [path('trunk thin', 'M24 104Q22 88 25 70M76 104Q79 88 75 72'), ...crown(23, 63, 16, 14), ...crown(77, 66, 15, 13), path('trunk', 'M50 104Q47 82 50 56M49 78L38 66M50 70L61 60'), ...crown(50, 41, 23, 28), daisy(42, 34, 4), daisy(62, 45, 4), daisy(21, 58, 3.2), daisy(80, 63, 3.2), path('stem thin', 'M9 104q0-7-3-10M12 104q1-8 4-11M36 104q-1-6-4-8M64 104q1-7 4-9M89 104q-1-8-4-11M92 104q1-6 3-8'), daisy(36, 101, 3), daisy(65, 102, 3)],
    // Old Oak: a broad trunk, roots, heavy limbs, a wide crown, acorns
    () => [path('bark', 'M40 106C45 98 46 88 45 78C44 70 38 65 29 61L31 57C39 59 44 62 47 66C47 58 45 52 40 46L44 43C49 48 51 52 52 58C54 51 58 46 64 43L67 47C60 52 56 59 55 68C59 63 65 60 73 59L73 63C64 66 57 71 56 80C55 90 57 99 63 106C57 103 54 103 51 107C48 103 45 103 40 106Z'), path('root', 'M43 104q-9 1-15 6M60 104q9 1 14 6M50 106v6'), path('grain', 'M49 100q-1-12 1-22M53 96q-1-8 0-14'), ...crown(27, 49, 19, 17), ...crown(73, 48, 19, 17), ...crown(50, 30, 27, 38), acorn(31, 64), acorn(69, 62), acorn(52, 52), acorn(17, 55), acorn(83, 54), daisy(40, 22, 3.6), daisy(63, 31, 3.6), daisy(26, 44, 3), daisy(75, 43, 3), path('stem thin', 'M18 106q0-6-3-9M22 106q1-7 4-9M80 106q-1-6-4-9M84 106q1-6 3-8')],
  ]
  for (const host of document.querySelectorAll('[data-grow]')) {
    const grown = shape('g', { class: 'grown' }, ...stages[Number(host.dataset.grow)]())
    host.append(shape('svg', { viewBox: '0 0 100 120' }, path('soil', 'M6 108Q50 98 94 108'), grown))
  }

  for (const host of document.querySelectorAll('[data-specks]')) {
    for (let i = 0; i < Math.round(Number(host.dataset.specks) / 3); i++) {
      const dot = document.createElement('i')
      dot.style.cssText = `left:${rnd(0, 100)}%;top:${rnd(0, 82)}%;--size:${rnd(3, 7)}px;--time:${rnd(6, 13)}s;--wait:${-rnd(0, 12)}s`
      host.append(dot)
    }
  }

  // ---------- where you are on the page ----------
  const bar = document.querySelector('.progress i')
  const links = [...document.querySelectorAll('nav a[href^="#"]')]
  const sections = [...document.querySelectorAll('section[id]')]
  let booked = false
  function moved() {
    booked = false
    const room = document.documentElement.scrollHeight - innerHeight
    bar.style.transform = `scaleX(${room > 0 ? scrollY / room : 0})`
    let here = ''
    for (const section of sections) if (section.getBoundingClientRect().top < innerHeight / 3) here = section.id
    for (const link of links) link.classList.toggle('here', link.hash === `#${here}`)
  }
  addEventListener('scroll', () => {
    if (!booked) booked = requestAnimationFrame(moved)
  }, { passive: true })
  moved()

  // The plants of the growth story appear when reached.
  const row = document.querySelector('.growth')
  if (row && 'IntersectionObserver' in window) {
    const seen = new IntersectionObserver(found => {
      if (!found.some(one => one.isIntersecting)) return
      row.classList.add('drawn')
      seen.disconnect()
    })
    seen.observe(row)
  } else row?.classList.add('drawn')
})()
