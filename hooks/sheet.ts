// The panel's pictures: solid pastel blocks and cream cards, a serif for headings, hand-drawn words, and plants in ink.
import { C, Sheet, measure, wrap } from './ink'

export type Picture = { source: string; width: number; height: number; alt: string }
const PAD = 18
const f = (v: number): string => `${Math.round(v * 10) / 10}`
const done = (s: Sheet, height: number, alt: string): Picture => ({ source: s.done(height), width: s.width, height: Math.round(height), alt })

// ---------- plants, drawn with a pen ----------
const leaf = (x: number, y: number, turn: number, long: number, wide: number, fill: string): string =>
  `<path transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)})" d="M0 0Q${f(long * 0.5)} ${f(-wide)} ${f(long)} 0Q${f(long * 0.5)} ${f(wide)} 0 0zM0 0H${f(long * 0.8)}" fill="${fill}" stroke="${C.dark}" stroke-width="1" stroke-linejoin="round"/>`

const sprig = (x: number, y: number, tall: number, lean = 0, fill = '#a9c48c'): string => {
  const pairs = Math.max(2, Math.round(tall / 13))
  const at = (t: number) => ({ x: x + lean * t * t, y: y - tall * t })

  return `<path d="M${f(x)} ${f(y)}Q${f(x)} ${f(y - tall * 0.5)} ${f(x + lean)} ${f(y - tall)}" fill="none" stroke="${C.dark}" stroke-width="1.3" stroke-linecap="round"/>${Array.from({ length: pairs }, (_, i) => {
    const p = at(0.24 + (0.7 * i) / pairs)
    const long = 13 * (1 - (0.45 * i) / pairs)

    return leaf(p.x, p.y, -38, long, 4, fill) + leaf(p.x, p.y, 218, long, 4, fill)
  }).join('')}${leaf(at(1).x, at(1).y, -90, 9, 3.4, fill)}`
}

const fern = (x: number, y: number, tall: number, lean = 0): string => {
  const rows = Math.round(tall / 5)

  return `<path d="M${f(x)} ${f(y)}Q${f(x)} ${f(y - tall * 0.5)} ${f(x + lean)} ${f(y - tall)}" fill="none" stroke="${C.dark}" stroke-width="1.3"/>${Array.from({ length: rows }, (_, i) => {
    const t = 0.2 + (0.8 * i) / rows
    const long = 13 * Math.sin(Math.PI * (0.2 + 0.76 * t))

    return leaf(x + lean * t * t, y - tall * t, -28, long, 2.2, '#5f8a55') + leaf(x + lean * t * t, y - tall * t, 208, long, 2.2, '#5f8a55')
  }).join('')}`
}

const daisy = (x: number, y: number, tall: number, lean = 0, size = 9, petal = '#fffef8'): string => {
  const top = { x: x + lean, y: y - tall }

  return `<path d="M${f(x)} ${f(y)}Q${f(x)} ${f(y - tall * 0.5)} ${f(top.x)} ${f(top.y)}" fill="none" stroke="${C.dark}" stroke-width="1.3"/>${leaf(x + lean * 0.15, y - tall * 0.38, -32, 12, 3.6, '#a9c48c')}${leaf(x + lean * 0.3, y - tall * 0.55, 212, 10, 3.2, '#a9c48c')}${Array.from({ length: 11 }, (_, i) => leaf(top.x, top.y, (360 / 11) * i, size, 2.4, petal)).join('')}<circle cx="${f(top.x)}" cy="${f(top.y)}" r="${f(size * 0.32)}" fill="#eebc52" stroke="${C.dark}" stroke-width="1.1"/>`
}

const grass = (x: number, y: number): string => `<path d="M${f(x)} ${f(y)}q-1-9-6-15M${f(x)} ${f(y)}q0-12 2-20M${f(x)} ${f(y)}q1-8 7-13" fill="none" stroke="${C.dark}" stroke-width="1.1" stroke-linecap="round"/>`

/** A strip of wild flowers to end on. */
/** How far in from the panel's sides its page begins; the hedge grows across that line. */
const EDGE = 9

/** The ground at the foot of the panel, the last thing on it: it rounds off the page. */
export const meadow = (width: number, words: string, edged = false): Picture => {
  const s = new Sheet(width)
  const kinds = [(x: number) => daisy(x, 66, 46, 3), (x: number) => sprig(x, 66, 50, -3), (x: number) => fern(x, 66, 42, 2), (x: number) => daisy(x, 66, 34, -4, 7, '#f6e6b0'), (x: number) => sprig(x, 66, 38, 4, '#c5d6a6')]
  const many = Math.floor((width - 20) / 34)
  if (edged) s.add(`<path d="M${EDGE} 0H${f(width - EDGE)}V70H${EDGE}z" fill="${C.ground}"/>`)
  for (let i = 0; i < many; i++) s.add(`<g class="m sway ${['', 'late', 'later'][i % 3]}">${kinds[i % kinds.length]!(24 + i * 34)}</g>${grass(41 + i * 34, 66)}`)
  s.add(butterfly(width * 0.35, 20, '#f3a9c2') + (width > 500 ? butterfly(width * 0.72, 26, '#f6e6b0') : ''))
  s.add(`<path d="M0 72Q${f(width * 0.25)} 60 ${f(width * 0.5)} 66T${f(width)} 66V82Q${f(width)} 108 ${f(width - 28)} 108H28Q0 108 0 82z" fill="#d3dec1"/>`)
  s.text(words, width / 2, 92, { size: 12.5, fill: C.dark, align: 'center', fit: width - 40 })

  return done(s, 108, words)
}

/** The top of the panel: a branch across it with leaves hanging down, so it grows out of the app instead of sitting in a box. */
export const canopy = (width: number): Picture => {
  const s = new Sheet(width)
  const at = (x: number) => 13 + Math.sin(x / 47) * 3
  s.add(`<path d="M${EDGE} 46V34Q${EDGE} 12 34 12H${f(width - 34)}Q${f(width - EDGE)} 12 ${f(width - EDGE)} 34V46z" fill="${C.ground}"/>`)
  s.add(`<path d="${Array.from({ length: Math.floor((width - 8) / 12) + 1 }, (_, i) => `${i ? 'L' : 'M'}${4 + i * 12} ${f(at(4 + i * 12))}`).join('')}" fill="none" stroke="${C.dark}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`)
  for (let x = 10, i = 0; x < width - 8; x += 15, i++) {
    s.add(leaf(x, at(x), -50 - (i % 3) * 14, 13, 4.4, i % 2 ? '#86b46c' : '#5f8a55'))
    s.add(leaf(x + 6, at(x + 6), 70 + (i % 4) * 14, 15 + (i % 3) * 2, 4.8, i % 3 ? '#a5cb86' : '#6f9d5c'))
    if (i % 5 === 2) s.add(`<g transform="translate(${x} ${f(at(x))})"><g class="m hang ${['', 'late', 'later'][i % 3]}"><path d="M0 0q3 9 0 17" fill="none" stroke="${C.dark}" stroke-width="1.3"/>${leaf(1, 8, 30, 9, 3.4, '#a5cb86')}${leaf(1, 11, 150, 9, 3.4, '#86b46c')}${Array.from({ length: 8 }, (_, k) => leaf(0, 21, k * 45, 6, 2.2, i % 2 ? '#f3c7d3' : '#fffef8')).join('')}<circle cx="0" cy="21" r="2.2" fill="#eebc52" stroke="${C.dark}" stroke-width=".9"/></g></g>`)
  }

  return done(s, 46, '')
}

/** One side of the panel, a climbing hedge. It is a little longer than the panel, which cuts it where it ends. A
 *  picture may be 4096 high at most; at that length a second one on top of it meets it unseen. */
export const LONG = 17 * 240
const PART = 17 * 30
const grown: { [side: string]: Picture } = {}
export const hedge = (side: 'left' | 'right', wanted: number): Picture => {
  const long = Math.min(LONG, Math.ceil(wanted / PART) * PART)
  const kept = grown[side + long]
  if (kept) return kept
  const s = new Sheet(20)
  const shades = ['#5f8a55', '#86b46c', '#a5cb86']
  const leaves = ['', '', '']
  let stem = 'M10 0'
  let petals = ''
  let hearts = ''
  for (let y = 0, i = side === 'left' ? 0 : 1; y < long; y += 17, i++) {
    stem += `q${i % 2 ? -4 : 4} 8.5 0 17`
    const out = i % 2 ? 1 : -1
    leaves[i % 3] += `M10 ${y + 12}q${out} -11 ${out * 9.4} -13q${out} 11 ${out * -9.4} 13zM10 ${y + 15}q${out * -1} 1 ${out * -8} -2q${out * 3} 7 ${out * 8} 2z`
    if (i % 9 === 4) {
      for (let k = 0; k < 5; k++) petals += `M10 ${y + 4}m${f(Math.cos(k * 1.257) * 4.2 - 2.7)} ${f(Math.sin(k * 1.257) * 4.2)}a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0 -5.4 0z`
      hearts += `M7.8 ${y + 4}a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0z`
    }
  }
  const pen = `stroke="${C.dark}" stroke-width="1" stroke-linejoin="round"`
  s.add(`<path d="${stem}" fill="none" stroke="${C.dark}" stroke-width="2"/>${leaves.map((d, i) => `<path d="${d}" fill="${shades[i]}" ${pen}/>`).join('')}<path d="${petals}" fill="${side === 'left' ? '#fffef8' : '#f3c7d3'}" ${pen}/><path d="${hearts}" fill="#eebc52" ${pen}/>`)

  return (grown[side + long] = done(s, long, ''))
}

/** What can stand behind the whole window: leaves in the dark, or on paper in the app's light look. */
let scene = ''
export const garden = (): string => {
  if (scene !== '') return scene
  const plants = Array.from({ length: 21 }, (_, n) => {
    const x = n * 80 + ((n * 37) % 30)
    const way = (y: number) => x + Math.sin(y / 90 + n) * 16
    const long = 1000 - ((n * 53) % 7) * 70
    const fill = ['#4d7a45', '#6f9d5c', '#8db873'][n % 3]!
    const rungs = Array.from({ length: Math.floor(long / 44) }, (_, i) => i * 44 + 20)

    return `<path d="M${f(way(0))} 0${rungs.map(y => `L${f(way(y))} ${y}`).join('')}" fill="none" stroke="#35602f" stroke-width="3"/>${rungs.map((y, i) => leaf(way(y), y, i % 2 ? 35 : 145, 38, 11, fill)).join('')}`
  }).join('')
  scene = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice"><style>.g{fill:#1b2b19}@media (prefers-color-scheme:light){.g{fill:#dfe8cf}}</style><rect class="g" width="1600" height="1000"/>${plants}</svg>`

  return scene
}

// ---------- shared pieces ----------
/** A smooth bar with a round end. Nothing in it is made of blocks. */
const butterfly = (x: number, y: number, color: string): string =>
  `<g transform="translate(${f(x)} ${f(y)})"><g class="m fly"><g class="m flap"><path d="M0 0C-10-10-12 4-1 2C-8 7-2 10 0 3zM0 0C10-10 12 4 1 2C8 7 2 10 0 3z" fill="${color}" stroke="${C.dark}" stroke-width="1"/></g></g></g>`

const bar = (s: Sheet, x: number, y: number, w: number, share: number, fill = C.green, track = C.stone, h = 10): void => {
  s.box(x, y, w, h, track, h / 2)
  if (share > 0) s.box(x, y, Math.max(h, w * Math.min(1, share)), h, fill, h / 2, ' class="m grow"')
}

const pill = (s: Sheet, words: string, x: number, y: number, fill: string, ink = C.ink, size = 12.5): number => {
  const w = measure('bold', size, words) + 20
  s.box(x, y, w, 24, fill, 12).text(words, x + 10, y + 16.5, { face: 'bold', size, fill: ink })

  return w
}

/** A heading, with a quiet note across from it. */
const heading = (s: Sheet, title: string, note: string, y: number, ink = C.ink): void => {
  const room = s.width - 2 * PAD
  s.text(title, PAD, y, { face: 'serif', size: 20, fill: ink })
  const left = room - measure('serif', 20, title) - 16
  if (note !== '' && left > 30) s.text(note, s.width - PAD, y - 1, { size: 13, fill: ink === C.ink ? C.soft : ink, align: 'right', fit: left })
}

/** Cards are measured first, then the ground is laid under them. */
const card = (width: number, fill: string, alt: string, body: (s: Sheet) => number): Picture => {
  const height = body(new Sheet(width))
  const s = new Sheet(width)
  s.box(0, 0, width, height, fill)
  body(s)

  return done(s, height, alt)
}

// ---------- the sections ----------
export type Flag = { number: number; state: string }

/** The chat as a walk over the hills: one numbered flag for each request, the last one being where you are. */
export const hero = (width: number, { title, first, about, mood, word, flags }: { title: string; first: string; about: string; mood: string; word: string; flags: Flag[] }): Picture => {
  const room = width - 2 * PAD
  const size = width > 560 ? 32 : 25
  const head = wrap('serif', size, title, room, 3)
  const start = first === '' ? [] : wrap('sans', 13.5, `Started with: ${first}`, room, 2)
  const land = PAD + 24 + 14 + head.length * size * 1.18 + start.length * 19 + 24
  const height = land + 118
  const s = new Sheet(width)
  s.add(`<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#bfd6d2"/><stop offset=".55" stop-color="#dde4bf"/><stop offset="1" stop-color="#f3e9bd"/></linearGradient><clipPath id="c"><rect width="${width}" height="${f(height)}" rx="22"/></clipPath></defs><g clip-path="url(#c)"><rect width="${width}" height="${f(height)}" fill="url(#sky)"/>`)
  const sun = { x: width * 0.78, y: land + 30 }
  s.add(`<g fill="${C.card}" opacity=".6"><g class="m drift"><path transform="translate(${f(width * 0.46)} ${f(PAD + 8)})" d="M0 14q2-10 13-9q5-10 17-5q12-3 14 8q10 1 9 9q0 5-8 5H6q-9-1-6-8z"/></g><g class="m drift later"><path transform="translate(${f(width * 0.12)} ${f(land - 14)}) scale(.7)" d="M0 14q2-10 13-9q5-10 17-5q12-3 14 8q10 1 9 9q0 5-8 5H6q-9-1-6-8z"/></g></g>`)
  s.add(`<g><circle cx="${f(sun.x)}" cy="${f(sun.y)}" r="40" fill="#f8eeb4" opacity=".7"/><circle cx="${f(sun.x)}" cy="${f(sun.y)}" r="25" fill="#f7e08f"/><g class="m spin slow">${Array.from({ length: 24 }, (_, i) => `<path transform="translate(${f(sun.x)} ${f(sun.y)}) rotate(${i * 15})" d="M46 0h${i % 2 ? 6 : 10}" stroke="#e3cb74" stroke-width="2" stroke-linecap="round"/>`).join('')}</g></g>`)
  const hill = (up: number, a: number, b: number, fill: string): string => `<path d="M0 ${f(land + up + a)}C${f(width * 0.22)} ${f(land + up - b)} ${f(width * 0.38)} ${f(land + up - b)} ${f(width * 0.58)} ${f(land + up + a * 0.7)}S${f(width * 0.86)} ${f(land + up + a * 1.1)} ${width} ${f(land + up - b * 0.5)}V${f(height)}H0z" fill="${fill}"/>`
  s.add(hill(26, 18, 18, '#b9c997') + hill(50, 14, 10, '#a3b67f') + hill(76, 10, 4, '#8aa369'))
  // The trail, and a flag wherever something was asked.
  const walk = (t: number) => ({ x: 26 + (width - 92) * t, y: height - 20 - t * 46 - Math.sin(t * Math.PI * 2.2) * 9 })
  s.add(`<path d="${Array.from({ length: 41 }, (_, i) => `${i ? 'L' : 'M'}${f(walk(i / 40).x)} ${f(walk(i / 40).y)}`).join('')}" fill="none" stroke="${C.card}" stroke-width="4" stroke-linecap="round" stroke-dasharray=".1 9"${mood === 'working' ? ' class="m march"' : ''}/>`)
  const shown = flags.slice(-6)
  shown.forEach((flag, i) => {
    const p = walk(shown.length === 1 ? 0.55 : 0.06 + (0.9 * i) / (shown.length - 1))
    const last = i === shown.length - 1
    const tall = last ? 34 : 25
    const w = measure('bold', 12, `${flag.number}`) + 18
    const fill = last ? C.green : flag.state === 'failed' ? C.pink : C.card
    s.add(`<path d="M${f(p.x)} ${f(p.y)}v${-tall}" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/><g class="m wave ${last ? '' : i % 2 ? 'late' : 'later'}"><path d="M${f(p.x)} ${f(p.y - tall)}h${f(w)}l-5 8.5l5 8.5h${f(-w)}z" fill="${fill}" stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round"/>`)
    s.text(`${flag.number}`, p.x + 6, p.y - tall + 12.8, { face: 'bold', size: 12, fill: last ? C.butter : C.ink }).add('</g>')
  })
  s.add(`<g class="m sway">${daisy(width - 26, height + 2, 62, -5)}</g><g class="m sway late">${sprig(width - 50, height + 2, 38, 4)}</g><g class="m sway later">${fern(12, height + 2, 34, 3)}</g>${butterfly(width * 0.3, land + 6, '#f3a9c2')}</g>`)
  const tone = mood === 'needs' ? C.butter : mood === 'stuck' ? C.pink : C.card
  const wide = measure('bold', 12.5, word) + 36
  s.box(PAD, PAD, wide, 26, tone, 13).add(`<circle${mood === 'working' ? ' class="m pulse"' : ''} cx="${PAD + 14}" cy="${PAD + 13}" r="4.5" fill="${mood === 'stuck' ? C.warn : mood === 'needs' ? '#c98a12' : mood === 'working' ? C.green : '#7d9a9f'}"/>`)
  s.text(word, PAD + 25, PAD + 17.5, { face: 'bold', size: 12.5 })
  s.text(about, width - PAD, PAD + 17.5, { size: 12.5, fill: C.soft, align: 'right', fit: room - wide - 14 })
  const y = PAD + 24 + 14 + size * 0.95
  head.forEach((line, i) => s.text(line, PAD, y + i * size * 1.18, { face: 'serif', size }))
  start.forEach((line, i) => s.text(line, PAD, y + (head.length - 1) * size * 1.18 + 25 + i * 19, { size: 13.5, fill: C.soft }))

  return done(s, height, `${word}. ${title}. ${first === '' ? '' : `Started with: ${first}. `}${about}`)
}

/** Recent steps as one vine: a green leaf worked, a rust one failed. */
const vine = (s: Sheet, marks: string, x: number, y: number, width: number): void => {
  const steps = [...marks.slice(-24)]
  const gap = width / 24
  const at = (i: number) => ({ x: x + i * gap, y: y + Math.sin(i / 3.1) * 6 })
  const end = Math.max(steps.length, 1)
  const path = (to: number): string => Array.from({ length: to * 4 + 1 }, (_, i) => `${i ? 'L' : 'M'}${f(at(i / 4).x)} ${f(at(i / 4).y)}`).join('')
  s.add(`<path d="${path(24)}" fill="none" stroke="${C.dark}" stroke-opacity=".16" stroke-width="2" stroke-linecap="round" stroke-dasharray=".1 7"/><path d="${path(end)}" fill="none" stroke="${C.dark}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`)
  steps.forEach((mark, i) => s.add(`${i === steps.length - 1 ? '<g class="m pop">' : ''}${leaf(at(i + 0.5).x, at(i + 0.5).y, i % 2 ? 48 : -48, Math.min(22, gap * 1.1 + 4), 6.6, mark === 'x' ? '#e07b45' : mark === '-' ? C.stone : i % 3 ? '#a5cb86' : '#86b46c')}${i === steps.length - 1 ? '</g>' : ''}`))
  s.add(`<circle class="m ring" cx="${f(at(end).x)}" cy="${f(at(end).y)}" r="4" fill="#eebc52"/><circle cx="${f(at(end).x)}" cy="${f(at(end).y)}" r="4" fill="#eebc52" stroke="${C.dark}" stroke-width="1.4"/>`)
}

export const now = (width: number, { busy, step, marks, note, kinds }: { busy: boolean; step: string; marks: string; note: string; kinds: [string, number][] }): Picture =>
  card(width, C.butter, `${busy ? 'Right now' : 'So far'}: ${step}. ${note}. ${kinds.map(([k, v]) => `${k} ${v}`).join(', ')}`, s => {
    const room = width - 2 * PAD
    heading(s, busy ? 'Right now' : 'So far', note, 34)
    let y = 60
    s.add('<g class="m slide">')
    y += s.lines(step, PAD, y, room, { face: 'bold', size: 14.5, most: 2 })
    s.add('</g>')
    if (marks !== '') {
      vine(s, marks, PAD + 2, y + 16, room - 8)
      y += 46
    }
    if (kinds.length > 0) {
      const across = Math.min(kinds.length, width > 520 ? 6 : 3)
      const tones = [C.card, '#fdf6dc', C.card, '#fdf6dc', C.card, '#fdf6dc']
      kinds.forEach(([label, many], i) => {
        // A last row that is not full is stretched, so that no gap is left.
        const row = Math.floor(i / across)
        const inRow = Math.min(across, kinds.length - row * across)
        const w = (room - (inRow - 1) * 8) / inRow
        const x = PAD + (i % across) * (w + 8)
        const top = y + Math.floor(i / across) * 62
        s.box(x, top, w, 54, tones[i % 6]!, 14)
        s.text(`${many}`, x + 12, top + 26, { face: 'bold', size: 20 }).text(label, x + 12, top + 43, { size: 12, fill: C.soft, fit: w - 18 })
      })
      y += Math.ceil(kinds.length / across) * 62 - 8
    }

    return y + PAD
  })

export const plan = (width: number, goals: { text: string; status: string }[], finished: number): Picture =>
  card(width, C.card, `The plan: ${finished} of ${goals.length} done. ${goals.map(g => `${g.text}, ${g.status.replace('_', ' ')}`).join('. ')}`, s => {
    heading(s, 'The plan', `${finished} of ${goals.length} done`, 34)
    const room = width - 2 * PAD
    const share = finished / Math.max(1, goals.length)
    bar(s, PAD, 50, room, share, C.green, C.mint, 12)
    const tip = PAD + Math.max(8, room * share)
    s.add('<g class="m spin">' + Array.from({ length: 7 }, (_, i) => `<ellipse transform="translate(${f(tip)} 56) rotate(${f((360 / 7) * i)})" cx="7" rx="5" ry="3.2" fill="${C.card}" stroke="${C.dark}" stroke-width="1.1"/>`).join('') + `<circle cx="${f(tip)}" cy="56" r="4" fill="#eebc52" stroke="${C.dark}" stroke-width="1.1"/></g>`)
    let y = 92
    const list = goals.slice(-9)
    list.forEach((g, i) => {
      const is = g.status === 'completed' ? 'done' : g.status === 'in_progress' ? 'now' : 'next'
      const lines = wrap(is === 'now' ? 'bold' : 'sans', 14, g.text, room - 34 - (is === 'now' ? 46 : 0), 2)
      const tall = Math.max(30, lines.length * 19 + 11)
      if (i < list.length - 1) s.add(`<path d="M${PAD + 10} ${y + 8}v${tall - 16}" stroke="${is === 'done' ? C.sage : C.line}" stroke-width="2.5" stroke-linecap="round"${is === 'done' ? '' : ' stroke-dasharray=".1 6"'}/>`)
      const newest = is === 'done' && list[i + 1]?.status !== 'completed'
      if (is === 'now') s.add(`<circle class="m ring" cx="${PAD + 10}" cy="${y - 5}" r="10" fill="none" stroke="#c98a12" stroke-width="2"/>`)
      s.add(`<circle${newest ? ' class="m pop"' : ''} cx="${PAD + 10}" cy="${y - 5}" r="10" fill="${is === 'done' ? C.green : is === 'now' ? C.butter : C.card}" stroke="${is === 'done' ? C.green : is === 'now' ? '#c98a12' : C.sage}" stroke-width="2"/>${is === 'done' ? `<path${newest ? ' class="m line" pathLength="1"' : ''} d="M${PAD + 5.4} ${y - 4.6}l3.4 3.4l6-7" fill="none" stroke="${C.card}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>` : is === 'now' ? `<circle class="m pulse" cx="${PAD + 10}" cy="${y - 5}" r="3.6" fill="#c98a12"/>` : ''}`)
      lines.forEach((line, k) => s.text(line, PAD + 32, y + k * 19, { face: is === 'now' ? 'bold' : 'sans', size: 14, fill: is === 'done' ? C.soft : C.ink }))
      if (is === 'now') pill(s, 'Now', width - PAD - measure('bold', 12.5, 'Now') - 20, y - 17, C.butter)
      y += tall
    })

    return y - 30 + PAD + 12
  })

export const troubles = (width: number, list: { text: string; times: number }[], note: string): Picture =>
  card(width, C.pink, `What went wrong: ${list.map(t => t.text).join('. ')}`, s => {
    heading(s, 'What went wrong', note, 34)
    let y = 60
    for (const t of list.slice(-4)) {
      s.add(`<path class="m shake" d="M${PAD + 2} ${y - 9}l8 8m0-8l-8 8" stroke="${C.warn}" stroke-width="2.4" stroke-linecap="round"/>`)
      const more = t.times > 1 ? `${t.times} times` : ''
      y += s.lines(t.text, PAD + 22, y, width - 2 * PAD - 22 - (more ? 62 : 0), { size: 14, most: 2 }) + 6
      if (more) s.text(more, width - PAD, y - 25, { size: 12.5, fill: C.warn, align: 'right' })
    }

    return y - 8
  })

export type Ask = { number: number; text: string; note: string; state: string }

export const asks = (width: number, list: Ask[], note: string): Picture =>
  card(width, C.card, `What you asked: ${list.map(a => `${a.number}. ${a.text}. ${a.note}`).join(' ')}`, s => {
    heading(s, 'What you asked', note, 34)
    const room = width - 2 * PAD
    const words: Record<string, [string, string]> = { working: ['Working', C.mint], done: ['Done', C.sky], failed: ['Failed', C.pink], stopped: ['Stopped', C.stone] }
    let y = 66
    list.forEach((a, i) => {
      const [word, tone] = words[a.state] ?? words.done!
      const w = measure('bold', 12, word) + 20
      if (i > 0) {
        s.add(`<path d="M${PAD} ${y - 25}H${width - PAD}" stroke="${C.line}" stroke-width="1.2"/>`)
      }
      s.add(`<path${a.state === 'working' ? ' class="m wave"' : ''} d="M${PAD} ${y + 7}v-23h20l-4.5 7.5l4.5 7.5h-20" fill="${a.state === 'working' ? C.green : a.state === 'failed' ? C.pink : C.butter}" stroke="${C.ink}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>`)
      s.text(`${a.number}`, PAD + 7.6, y - 4, { face: 'bold', size: 11, fill: a.state === 'working' ? C.butter : C.ink, align: 'center' })
      pill(s, word, width - PAD - w, y - 17, tone, C.ink, 12)
      y += s.lines(a.text, PAD + 32, y, room - 42 - w, { face: 'bold', size: 14.5, most: 3 })
      if (a.note !== '') y += s.lines(a.note, PAD + 32, y, room - 32, { size: 13, fill: C.soft, most: 2 })
      y += 24
    })

    return y - 24 + 4
  })

export const files = (width: number, list: { name: string; added: number; removed: number }[], note: string): Picture =>
  card(width, C.card, `Files it changed: ${list.map(x => `${x.name}, ${x.added} added, ${x.removed} removed`).join('. ')}`, s => {
    heading(s, 'Files it changed', note, 34)
    const most = Math.max(1, ...list.map(x => x.added + x.removed))
    const room = width - 2 * PAD
    let y = 64
    list.forEach((x, i) => {
      if (i > 0) s.add(`<path d="M${PAD} ${y - 21}H${width - PAD}" stroke="${C.line}" stroke-width="1.2"/>`)
      const minus = `−${x.removed}`.replace('−', '-')
      const wm = measure('bold', 13, minus)
      const wp = measure('bold', 13, `+${x.added}`)
      s.text(x.name, PAD, y, { face: 'bold', size: 14, fit: room - 76 })
      s.text(minus, width - PAD, y, { face: 'bold', size: 13, fill: C.clay, align: 'right' }).text(`+${x.added}`, width - PAD - wm - 9, y, { face: 'bold', size: 13, fill: C.green, align: 'right' })
      void wp
      // One smooth line: how much was added, then how much was taken out.
      const long = room * ((x.added + x.removed) / most)
      const plus = (long * x.added) / Math.max(1, x.added + x.removed)
      s.box(PAD, y + 9, room, 6, C.stone, 3)
      if (x.removed > 0) s.box(PAD, y + 9, Math.max(6, long), 6, '#dfa27d', 3, i === 0 ? ' class="m grow"' : '')
      if (x.added > 0) s.box(PAD, y + 9, Math.max(6, plus), 6, '#7fa868', 3, i === 0 ? ' class="m grow"' : '')
      y += 46
    })

    return y - 20
  })

export const limits = (width: number, rows: { name: string; percent: number; note: string }[], tiles: [string, string][]): Picture =>
  card(width, C.sky, `Memory and limits: ${rows.map(r => `${r.name} ${Math.round(r.percent)}% used`).join(', ')}. ${tiles.map(t => t.join(' ')).join(', ')}`, s => {
    heading(s, 'Memory and limits', '', 34)
    const room = width - 2 * PAD
    let y = 64
    if (rows.length === 0) y += s.lines('Plan limits show after the next reply.', PAD, y, room, { size: 13.5, fill: C.soft }) + 4
    for (const r of rows) {
      const said = `${Math.round(r.percent)}% used`
      const ink = r.percent >= 95 ? C.warn : C.ink
      s.text(r.name, PAD, y, { face: 'bold', size: 14 }).text(said, width - PAD, y, { face: 'bold', size: 14, fill: ink, align: 'right' })
      bar(s, PAD, y + 9, room, r.percent / 100, r.percent >= 95 ? C.warn : r.percent >= 80 ? '#d39a2c' : C.green, '#fffef8', 10)
      y += 36
      if (r.note !== '') {
        s.text(r.note, PAD, y, { size: 12.5, fill: C.soft, fit: room })
        y += 14
      }
      y += 14
    }
    if (tiles.length > 0) {
      const w = (room - (tiles.length - 1) * 8) / tiles.length
      tiles.forEach(([value, label], i) => {
        s.box(PAD + i * (w + 8), y - 14, w, 58, '#e4eff0', 14)
        s.text(value, PAD + i * (w + 8) + 12, y + 12, { face: 'bold', size: 20, fit: w - 18 }).text(label, PAD + i * (w + 8) + 12, y + 31, { size: 12, fill: C.soft, fit: w - 18 })
      })
      y += 46
    }

    return y + 12
  })

export const people = (width: number, title: string, rows: { name: string; text: string; word: string; tone: string }[], fill: string, note: string): Picture =>
  card(width, fill, `${title}: ${rows.map(r => `${r.name}, ${r.word}, ${r.text}`).join('. ')}`, s => {
    heading(s, title, note, 34)
    const room = width - 2 * PAD
    let y = 64
    for (const r of rows) {
      const w = measure('bold', 12, r.word) + 20
      pill(s, r.word, width - PAD - w, y - 17, r.tone, C.ink, 12)
      s.text(r.name, PAD, y, { face: 'bold', size: 14.5, fit: room - w - 10 })
      y += 19
      if (r.text !== '') y += s.lines(r.text, PAD, y, room, { size: 13, fill: C.soft, most: 2 })
      y += 15
    }

    return y - 8
  })

/** The protected ideas: one pot each, drooping while its file has a change waiting. */
export const ideas = (width: number, pots: { name: string; changed: boolean }[], title: string, text: string, needs: boolean): Picture => {
  const fill = needs ? C.butter : C.mint

  return card(width, fill, `${title}. ${text}`, s => {
    const shown = pots.slice(0, 3)
    const side = shown.length === 0 ? 0 : shown.length * 46 + 6
    const room = width - 2 * PAD - side - (side ? 10 : 0)
    let y = 36
    y += s.lines(title, PAD, y, room, { face: 'serif', size: 20, most: 2, lead: 1.2 }) - 2
    y += s.lines(text, PAD, y, room, { size: 13.5, fill: C.soft, most: 4 })
    const tall = Math.max(y + 2, side ? 104 : 0)
    shown.forEach((p, i) => {
      const x = width - PAD - side + 26 + i * 46
      const b = tall - 16
      s.add(`<g class="m sway ${['', 'late', 'later'][i]}">${p.changed ? `<g transform="rotate(16 ${x} ${b - 24})">${sprig(x, b - 22, 32, 12, '#d9a06f')}</g>` : i % 2 ? daisy(x, b - 22, 40, 2, 8) : sprig(x, b - 22, 42, i ? -3 : 3)}</g>`)
      s.add(`<path d="M${x - 14} ${b - 24}h28l-4 24h-20z" fill="#d39a73" stroke="${C.dark}" stroke-width="1.3" stroke-linejoin="round"/><rect x="${x - 16}" y="${b - 29}" width="32" height="8" rx="3" fill="#dfae8a" stroke="${C.dark}" stroke-width="1.3"/>`)
    })

    return tall
  })
}

/** Words on a button: filled, outlined, or the chosen one of a row. */
export const button = (words: string, look: 'filled' | 'outline' | 'chosen' | 'quiet'): Picture => {
  const size = 13
  const width = Math.round(measure('bold', size, words) + (look === 'quiet' || look === 'chosen' ? 22 : 30))
  const s = new Sheet(width)
  if (look === 'filled') s.box(0, 0, width, 32, C.green, 11)
  if (look === 'outline') s.add(`<rect x="1" y="1" width="${width - 2}" height="30" rx="10" fill="${C.card}" stroke="${C.green}" stroke-width="1.8"/>`)
  if (look === 'chosen') s.box(0, 1, width, 30, C.card, 10)
  s.text(words, width / 2, 20.8, { face: 'bold', size, fill: look === 'filled' ? C.card : look === 'quiet' ? C.soft : C.dark, align: 'center' })

  return done(s, 32, words)
}

/** The way back: one slim bar that fills its box, solid green so it stands out on a dark chat and on a light one. The dot
 *  says how the chat is doing, and breathes so the eye finds it. A vine runs from the words to each end. */
export const flag = (wanted: number, word: string, mood: string): Picture => {
  const words = 'Open panel'
  const width = Math.max(150, Math.min(1400, Math.round(wanted)))
  const s = new Sheet(width)
  const dot = mood === 'stuck' ? '#f0a48f' : mood === 'needs' ? '#f5cf6b' : '#bfe09a'
  const long = measure('bold', 13.5, words)
  const from = (width - long - 18) / 2
  s.add(`<rect x=".8" y=".8" width="${width - 1.6}" height="28.4" rx="10" fill="${C.green}" stroke="#a5cb86" stroke-width="1.6"/>`)
  for (const way of [-1, 1]) {
    const start = way < 0 ? from - 16 : width - from + 16
    const room = (way < 0 ? start : width - start) - 14
    if (room < 24) continue
    const at = (d: number) => ({ x: start + way * d, y: 15 + Math.sin(d / 13) * 2.4 })
    const points = Array.from({ length: Math.floor(room / 6) + 1 }, (_, n) => at(n * 6))
    s.add(`<path d="${points.map((q, n) => `${n ? 'L' : 'M'}${f(q.x)} ${f(q.y)}`).join('')}" fill="none" stroke="#a5cb86" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`)
    for (let d = 8, n = 0; d < room - 4; d += 15, n++) s.add(leaf(at(d).x, at(d).y, (way < 0 ? 180 : 0) + (n % 2 ? 42 : -42), 10, 3.4, n % 2 ? '#86b46c' : '#cfe0bd'))
  }
  s.add(`<circle class="m ring" cx="${f(from + 5)}" cy="15" r="4.2" fill="${dot}"/><circle cx="${f(from + 5)}" cy="15" r="4.2" fill="${dot}"/>`)
  s.text(words, from + 18, 19.7, { face: 'bold', size: 13.5, fill: C.card })

  return done(s, 30, `Open the panel. ${word}`)
}

/** The small card: what a glance needs. */
export const glanceFill = (mood: string): string => (mood === 'needs' ? C.butter : mood === 'stuck' ? C.pink : mood === 'working' ? C.mint : C.card)

/** Three lines and no more: how it is going, what was asked, what it is doing. */
export const glance = (width: number, { title, word, mood, step, share }: { title: string; word: string; mood: string; step: string; share: [number, number] | null }): Picture =>
  card(width, glanceFill(mood), `${word}. ${title}. ${step}`, s => {
    const left = 46
    const room = width - left - 14
    s.add(`<g class="m ${mood === 'working' ? 'spin' : 'sway'}">${Array.from({ length: 10 }, (_, i) => leaf(23, 26, i * 36, 12, 3, '#fffef8')).join('')}<circle cx="23" cy="26" r="4" fill="#eebc52" stroke="${C.dark}" stroke-width="1.1"/></g>`)
    s.text(share ? `${word}, ${share[0]} of ${share[1]} done` : word, left, 20, { size: 11.5, fill: C.soft, fit: room })
    s.lines(title, left, 38, room, { face: 'bold', size: 14, most: 1 })
    if (step !== '') s.lines(step, left, 55, room, { size: 12, fill: C.soft, most: 1 })
    if (share) bar(s, left, 63, room, share[0] / Math.max(1, share[1]), C.green, C.card, 5)

    return share ? 74 : 64
  })
