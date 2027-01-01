'use strict'
// The top bar's garden: one vine hangs from the notch for every chat that is doing something.
// It grows with each step, browns with each failure, and its tip shows how the chat is doing.
;(() => {
  const NS = 'http://www.w3.org/2000/svg'
  const MOST = 9
  const WIDTH = 60

  /** What to draw for a chat. Plain numbers, so it can be tested without a window. */
  function shape(chat) {
    const steps = (chat.steps || []).slice(-4) // more than four clump together
    const length = 20 + Math.min(14, Math.round(Math.sqrt(chat.worked || 0) * 2))
    const tip = chat.state === 'needs-you' ? 'bud' : chat.state === 'stuck' ? 'wilt' : chat.state === 'done' ? 'flower' : 'sprout'
    return { length, tip, leaves: steps.map((ok, i) => ({ y: 2 + (length - 5) * (i / Math.max(1, steps.length - 1)) * 0.85, side: i % 2 ? 1 : -1, ok: Boolean(ok) })) }
  }

  /** Which chats hang from the vine: urgent first, idle and picked ones left off. */
  const hanging = (chats, picked = {}) =>
    chats.filter(c => c.state !== 'idle' && !(c.state === 'done' && picked[c.id] && picked[c.id].turn >= c.turn)).slice(0, MOST)

  const draw = (tag, attrs, ...children) => {
    const node = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    node.append(...children)
    return node
  }

  const p = (cls, d, more = {}) => draw('path', { class: cls, d, ...more })
  const o = (cls, cx, cy, r, ry = r, more = {}) => draw('ellipse', { class: cls, cx, cy, rx: r, ry, ...more })
  const around = (n, make) => Array.from({ length: n }, (_, i) => make((360 / n) * i))

  /** Ten plants. `leaf` draws one step's leaf at the stem, on one side; `bloom` the flower, hanging around (0, 0). Colours are in ui.css. */
  const KINDS = {
    ivy: { leaf: (c, y, d) => [p(c, `M0 ${y} q ${d * 8} -5 ${d * 9} 3 q ${d * -6} 4 ${d * -9} -3z`)], bloom: () => [...around(5, t => o('b1', 0, -5.2, 3.6, 5.4, { transform: `rotate(${t})` })), o('b2', 0, 0, 3)] },
    fern: { leaf: (c, y) => [-1, 1].flatMap(d => [0, 3].map(n => p(c, `M0 ${y + n} q ${d * 7} -2 ${d * (12 - n)} 4 q ${d * -6} 0 ${d * (n - 12)} -4z`))), bloom: () => [p('line1', 'M0 -4 q9 0 9 7 q0 7 -7 7 q-6 0 -6 -5 q0 -4 4 -4 q3 0 3 3'), o('b2', 0, 3, 1.6)] },
    pearls: { leaf: (c, y, d) => [o(c, d * 3.4, y, 3.4), o(c, d * -2.6, y + 4, 2.6)], bloom: () => [...around(8, t => o('b1', 0, -5.5, 1.5, 3.6, { transform: `rotate(${t})` })), o('b2', 0, 0, 2.6)] },
    wisteria: { leaf: (c, y, d) => [p(c, `M0 ${y} q ${d * 5} -5 ${d * 12} -1 q ${d * -5} 5 ${d * -12} 1z`), p(c, `M0 ${y} q ${d * -4} 0 ${d * -8} 5 q ${d * 6} 1 ${d * 8} -5z`)], bloom: () => [[-5, -4, 3.6], [5, -4, 3.6], [0, -3, 3.8], [-3.5, 2, 3.2], [3.5, 2, 3.2], [0, 6, 2.8], [0, 11, 2]].map(([x, y, r], i) => o(i % 2 ? 'b2' : 'b1', x, y, r)) },
    lantern: { leaf: (c, y, d) => [p(c, `M0 ${y} q ${d * 3} -7 ${d * 9} -4 q ${d * 2} 5 ${d * -1} 9 q ${d * -6} 0 ${d * -8} -5z`)], bloom: () => [p('b1', 'M0 -6 C9 -5 9 5 0 11 C-9 5 -9 -5 0 -6z'), p('line2', 'M0 -6 V11 M0 -6 C-5 -2 -5 5 0 11 M0 -6 C5 -2 5 5 0 11')] },
    monstera: { leaf: (c, y, d) => [p(c, `M0 ${y} q ${d * 2} -9 ${d * 13} -6 l ${d * -4} 4 l ${d * 5} 1 l ${d * -5} 3 l ${d * 3} 3 q ${d * -9} 1 ${d * -12} -5z`)], bloom: () => [p('b1', 'M0 -7 C10 -6 10 6 1 11 C-7 7 -9 -3 0 -7z'), o('b2', 0.5, 1, 1.8, 5)] },
    willow: { leaf: (c, y, d) => [p(c, `M0 ${y} q ${d * 7} 1 ${d * 9} 12 q ${d * -7} -2 ${d * -9} -12z`), p(c, `M0 ${y + 2} q ${d * -5} 2 ${d * -6} 10 q ${d * 5} -2 ${d * 6} -10z`)], bloom: () => [-5, 0, 5].map((x, i) => o(i === 1 ? 'b1' : 'b2', x, i === 1 ? 4 : 1, 2.2, 7)) },
    fuchsia: { leaf: (c, y, d) => [o(c, d * 5.5, y, 5.5, 2.8, { transform: `rotate(${d * 24} ${d * 5.5} ${y})` })], bloom: () => [p('b1', 'M0 -6 q-10 1 -11 8 q7 -1 11 -4 q4 3 11 4 q-1 -7 -11 -8z'), p('b2', 'M-5 -1 q-1 9 5 10 q6 -1 5 -10 q-5 3 -10 0z'), p('line1', 'M-1.5 9 v5 M1.5 9 v4')] },
    daisy: { leaf: (c, y, d) => [o(c, d * 5, y, 4.6, 4)], bloom: () => [...around(11, t => o('b1', 0, -6.4, 1.9, 4.6, { transform: `rotate(${t})` })), o('b2', 0, 0, 3.8)] },
    bluebell: { leaf: (c, y, d) => [p(c, `M0 ${y} q ${d * 4} -8 ${d * 11} -9 q ${d * -1} 8 ${d * -11} 9z`)], bloom: () => [p('b1', 'M-5 -5 q5 -3 10 0 q0 7 3 12 l-4 -2 l-4 3 l-4 -3 l-4 2 q3 -5 3 -12z'), o('b2', 0, 9.5, 1.4)] },
  }
  const NAMES = Object.keys(KINDS)

  const given = new Map()
  /** A chat keeps its plant for good: it follows from the chat's id. Only if that one is already hanging does it take the next free. */
  function kindOf(id, hanging = []) {
    if (given.has(id)) return given.get(id)
    let sum = 7
    for (const c of String(id)) sum = (sum * 33 + c.charCodeAt(0)) >>> 0
    const taken = new Set(hanging.filter(other => other !== id && given.has(other)).map(other => given.get(other)))
    let at = sum % NAMES.length
    for (let i = 0; i < NAMES.length && taken.has(NAMES[at]); i++) at = (at + 1) % NAMES.length
    given.set(id, NAMES[at])
    return NAMES[at]
  }

  /** The tip says how the chat is doing. Only the flower differs by plant, so that "needs you" and "stuck" always look the same. */
  const tipOf = (tip, kind) =>
    tip === 'bud' ? [o('halo', 0, 6, 9), p('petal bud', 'M0 0 C7 3 7 11 0 13 C-7 11 -7 3 0 0z'), p('sepal', 'M0 0 q-6 2 -5 8 M0 0 q6 2 5 8')]
      : tip === 'wilt' ? [p('leaf dry', 'M0 0 q-10 2 -8 12 q9 -2 8 -12z'), p('leaf dry', 'M0 0 q9 4 5 13 q-8 -4 -5 -13z')]
        : tip === 'flower' ? KINDS[kind].bloom()
          : [p('curl', 'M0 0 q7 3 3 8 q-4 3 -5 -1'), ...KINDS[kind].leaf('leaf ok', 1, -1)]

  /** The parts of one plant, hung from (0, 0). */
  function grow(chat, kind) {
    const { length, tip, leaves } = shape(chat)
    const bend = tip === 'wilt' ? 9 : 3
    const end = tip === 'wilt' ? { x: 6, y: length - 3 } : { x: 0, y: length }
    return [
      draw('path', { class: 'stem', pathLength: 1, d: `M0 0 C ${-bend} ${length * 0.35} ${bend} ${length * 0.65} ${end.x} ${end.y}` }),
      ...leaves.flatMap(l => KINDS[kind].leaf(`leaf ${l.ok ? 'ok' : 'dry'}`, l.y, l.side)),
      draw('g', { class: `tip ${tip}`, transform: `translate(${end.x} ${end.y + (tip === 'flower' ? 5 : 0)})` }, draw('g', { class: 'open' }, ...tipOf(tip, kind))),
    ]
  }

  /** The tip alone, as the picture on a chat's card. */
  const glyph = (state, kind = 'ivy') => {
    const tip = shape({ state }).tip
    const at = { bud: [20, 9], wilt: [20, 11], flower: [20, 19], sprout: [22, 12] }[tip]
    return draw('svg', { viewBox: '0 0 40 40', class: `glyph ${tip} sp-${kind}`, 'aria-hidden': 'true' },
      ...(tip === 'flower' ? [] : [draw('path', { class: 'stem', d: `M20 2 Q 17 6 ${at[0]} ${at[1]}` })]),
      draw('g', { transform: `translate(${at[0]} ${at[1]}) scale(1.5)` }, draw('g', { class: 'open' }, ...tipOf(tip, kind))))
  }

  /** A whole small plant, for under the notch. */
  const small = (chat, kind) => draw('svg', { viewBox: '-20 0 40 52', class: `hanger sp-${kind} ${chat.state}`, 'aria-hidden': 'true' }, ...grow(chat, kind))
  const bloom = kind => draw('g', { class: `sp-${kind}` }, ...KINDS[kind].bloom())

  const HINTS = { bud: 'Click to go to the chat', wilt: 'Click to water it: copies a nudge', flower: 'Click to pick it', sprout: 'Growing. Click to open' }
  const ACTS = { wilt: 'water', flower: 'pick' }
  const flash = (node, name, ms) => {
    node.classList.add(name)
    setTimeout(() => node.classList.remove(name), ms)
  }

  /** Brings the vine in line with the chats. A plant keeps its place and its sway; only what changed is redrawn. */
  function render(box, chats, onPoint) {
    const old = new Map([...box.children].map(n => [n.dataset.chat, n]))
    for (const chat of chats) {
      const { length, tip, leaves } = shape(chat)
      const kind = kindOf(chat.id, chats.map(c => c.id))
      const key = JSON.stringify([length, tip, leaves.map(l => l.ok)])
      let node = old.get(chat.id)
      if (!node) {
        node = document.createElement('button')
        node.type = 'button'
        node.className = 'plant'
        node.dataset.chat = chat.id
        node.append(draw('svg', { viewBox: `${-WIDTH / 2} 0 ${WIDTH} 50`, width: WIDTH * 1.28, height: 64, 'aria-hidden': 'true', class: `swing sway${box.children.length % 3} sp-${kind}` }))
        node.addEventListener('mouseenter', e => onPoint(node.chat, node, e.movementX || 0))
        node.addEventListener('mouseleave', () => onPoint(null))
        node.addEventListener('focus', () => node.matches(':focus-visible') && onPoint(node.chat, node, 0))
        node.addEventListener('blur', () => onPoint(null))
        flash(node, 'fresh', 1600)
        box.append(node)
      }
      if (node.dataset.key !== key) {
        if (node.chat && node.chat.state !== chat.state) flash(node, 'turned', 900)
        node.dataset.key = key
        node.firstChild.replaceChildren(...grow(chat, kind))
      }
      node.chat = chat
      for (const name of ['needs-you', 'stuck', 'working', 'done']) node.classList.toggle(name, name === chat.state)
      node.setAttribute('aria-label', `${chat.project}: ${chat.why}. ${HINTS[tip]}`)
      if (ACTS[tip]) node.dataset.tend = ACTS[tip]
      else delete node.dataset.tend
    }
    for (const [id, node] of old) {
      if (chats.some(c => c.id === id)) continue
      node.remove()
      if (node.matches?.(':hover, :focus')) onPoint(null) // it cannot say goodbye itself any more
    }
  }

  const api = { shape, hanging, render, glyph, draw, small, bloom, kindOf, NAMES }
  if (typeof module !== 'undefined') module.exports = api
  else window.vine = api
})()
