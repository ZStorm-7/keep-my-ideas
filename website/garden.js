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

  /** Six stages: a seed in the soil up to a tree. */
  for (const host of document.querySelectorAll('[data-grow]')) {
    const n = Number(host.dataset.grow)
    const svg = shape('svg', { viewBox: '0 0 100 120' }, shape('path', { class: 'soil', d: 'M8 108Q50 96 92 108' }))
    const grown = shape('g', { class: 'grown' })
    if (n === 0) grown.append(shape('ellipse', { class: 'heart', cx: 50, cy: 100, rx: 9, ry: 6 }))
    else {
      const tall = 14 + n * 15
      grown.append(shape('path', { class: n === 5 ? 'trunk' : 'stem', d: `M50 104Q46 ${104 - tall / 2} 50 ${104 - tall}` }))
      for (let i = 0; i < Math.min(n + 1, 5); i++) grown.append(leaf(50, 98 - i * (tall / 6), i % 2 ? -34 : -146, 16 + n * 2))
      if (n === 3) grown.append(daisy(50, 104 - tall, 12))
      if (n >= 4) for (let i = 0; i < (n === 5 ? 34 : 16); i++) grown.append(leaf(50 + rnd(-24, 24), 104 - tall + rnd(-14, 18), rnd(0, 360), 15, i % 3 ? 'leaf' : 'leaf pale'))
      if (n === 5) grown.append(daisy(30, 104 - tall + 6, 6), daisy(68, 104 - tall - 4, 6))
    }
    svg.append(grown)
    host.append(svg)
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
