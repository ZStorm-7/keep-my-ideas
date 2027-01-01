'use strict'
// Draws what the main process sends. Everything is kept and patched in place, never rebuilt, so that
// scrolling, hovering, focus and motion are left alone. Text goes in with textContent only, never as HTML.
const $ = id => document.getElementById(id)
const { vine, sound } = window
const api = window.chatlight || { act() {}, onXp() {}, onSeeded() {}, onState() {}, onMode() {}, onShape() {}, onEarcon() {}, onWeek() {}, onPage() {}, onJumped() {} }
const WORDS = { 'needs-you': 'Needs you', stuck: 'Stuck', working: 'Working', done: 'Done', idle: 'Idle' }
const TABS = [['now', 'Garden', 'leaf'], ['light', 'Sunlight', 'sun'], ['journal', 'Journal', 'book']]
const THEMES = ['light', 'dark', 'system']
const EASE = 'cubic-bezier(.2, .9, .25, 1)'
const still = matchMedia('(prefers-reduced-motion: reduce)')

let state = null
let mode = 'tucked'
let tab = 'now'
let showIdle = false
let seen = 0 // newest journal entry already looked at

// ---------- small tools ----------
const el = (tag, props = {}, ...children) => {
  const { data, ...rest } = props
  const node = Object.assign(document.createElement(tag), rest)
  if (data) Object.assign(node.dataset, data)
  node.append(...children.flat().filter(Boolean))
  return node
}
const ICONS = {
  leaf: 'M5 19 C5 9 11 5 20 4 C20 14 15 19 8 18 M5 20 C7 14 11 11 15 9',
  sun: 'M12 8 a4 4 0 1 0 .01 0 M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.4 1.4 M17.6 17.6L19 19 M19 5l-1.4 1.4 M6.4 17.6L5 19',
  book: 'M4 5 q4 -2 8 1 q4 -3 8 -1 v13 q-4 -2 -8 1 q-4 -3 -8 -1z M12 6v13',
  sound: 'M4 10v4h3l5 4V6l-5 4z M15.5 9 q2 3 0 6 M18 6.5 q4 5.5 0 11',
  mute: 'M4 10v4h3l5 4V6l-5 4z M16 10l4 4 M20 10l-4 4',
  dark: 'M19 14.5 A8 8 0 1 1 9.5 5 A6.5 6.5 0 0 0 19 14.5z',
  light: 'M12 8 a4 4 0 1 0 .01 0 M12 3v1.5 M12 19.5V21 M3 12h1.5 M19.5 12H21 M5.6 5.6l1 1 M17.4 17.4l1 1 M18.4 5.6l-1 1 M6.6 17.4l-1 1',
  system: 'M4 5h16v11H4z M9 20h6 M12 16v4',
  eye: 'M2.5 12 q9.5 -13 19 0 q-9.5 13 -19 0z M12 9.5 a2.5 2.5 0 1 0 .01 0',
  hidden: 'M2.5 12 q9.5 -13 19 0 q-9.5 13 -19 0z M4 20L20 4',
  bell: 'M6 17 V11 a6 6 0 0 1 12 0 v6z M4 17h16 M10 20h4',
  quiet: 'M6 17 V11 a6 6 0 0 1 12 0 v6z M4 17h16 M4 4l16 17',
  lock: 'M12 3 v9 M8 7h8 M9 12h6l1.5 4h-9z M12 16v5',
  close: 'M6 6l12 12 M18 6L6 18',
  note: 'M6 3h9l4 4v14H6z M9 11h7 M9 15h7',
  drop: 'M12 3 q7 8 6 12 a6 6 0 0 1 -12 0 q-1 -4 6 -12z',
  flower: 'M12 12 m-2.2 0 a2.2 2.2 0 1 0 4.4 0 a2.2 2.2 0 1 0 -4.4 0 M12 9.8 q-4 -6 0 -7 q4 1 0 7 M14.2 12 q6 -4 7 0 q-1 4 -7 0 M12 14.2 q4 6 0 7 q-4 -1 0 -7 M9.8 12 q-6 4 -7 0 q1 -4 7 0',
  star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
  side: 'M4 5h16v14H4z M14.5 5v14',
  folder: 'M3 6h6l2 2.5h10V19H3z',
  terminal: 'M4 5h16v14H4z M7.5 9.5l3 2.5-3 2.5 M12.5 15h4',
  down: 'M6 9l6 6 6-6',
  go: 'M8 16L17 7 M9.5 7H17v7.5',
  warn: 'M12 4l9 16H3z M12 10v4.5 M12 17v.5',
}
const icon = name => vine.draw('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, vine.draw('path', { d: ICONS[name] }))
const count = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`)
const span = ms => {
  const m = Math.round(ms / 60000)
  return ms < 60000 ? `${Math.max(0, Math.floor(ms / 1000))}s` : m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
}
const level = p => (p >= 95 ? 'full' : p >= 80 ? 'high' : '')
const sameDay = (a, b) => new Date(a).toDateString() === new Date(b).toDateString()
const play = (node, frames, ms, easing = EASE, more = {}) => (still.matches || !node ? null : node.animate(frames, { duration: ms, easing, ...more }))

/** Changes text only if it differs; with `roll`, the new words rise into place. */
function say(node, text, roll) {
  if (node.textContent === text) return
  const first = node.textContent === ''
  node.textContent = text
  if (roll && !first) play(node, [{ opacity: 0, transform: 'translateY(7px)' }, { opacity: 1, transform: 'none' }], 300)
}

/** Counts a number up or down to its new value. */
const numbers = new WeakMap()
function roll(node, to, format) {
  const from = numbers.get(node)
  if (from === to) return
  numbers.set(node, to)
  if (from === undefined || still.matches || mode !== 'panel') {
    node.textContent = format(to)
    return
  }
  const began = performance.now()
  const frame = now => {
    if (numbers.get(node) !== to) return // a newer value took over
    const t = Math.min(1, (now - began) / 600)
    node.textContent = format(from + (to - from) * (1 - (1 - t) ** 3))
    if (t < 1) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

/** Puts exactly these nodes in the box, in this order, touching only what is out of place. */
function arrange(box, nodes) {
  for (const old of [...box.children]) if (!nodes.includes(old)) old.remove()
  nodes.forEach((node, i) => { if (box.children[i] !== node) box.insertBefore(node, box.children[i] || null) })
}

/** One kept node for each item: made once, patched after that. */
const kept = new Map()
function keep(key, make) {
  if (!kept.has(key)) kept.set(key, make())
  return kept.get(key)
}

/** Puts a class on for one motion, starting it over if it is still on. */
const worn = new WeakMap()
function wear(node, name, ms) {
  if (!node) return
  clearTimeout(worn.get(node)?.[name])
  node.classList.remove(name)
  void node.getBoundingClientRect()
  node.classList.add(name)
  worn.set(node, { ...worn.get(node), [name]: setTimeout(() => node.classList.remove(name), ms) })
}

/** A few leaves fly off whatever was pressed. */
function scatter(host, many = 6) {
  if (still.matches || !host) return
  for (let i = 0; i < many; i++) {
    const seed = el('i', { className: 'seed' })
    host.append(seed)
    const turn = (Math.PI * 2 * i) / many + 0.4
    const far = 26 + (i % 3) * 9
    seed.animate([{ transform: 'scale(.3)', opacity: 1 }, { transform: `translate(${Math.cos(turn) * far}px, ${Math.sin(turn) * far * 0.7 - 8}px) rotate(${i * 70}deg)`, opacity: 1, offset: 0.55 }, { transform: `translate(${Math.cos(turn) * far * 1.25}px, ${Math.sin(turn) * far * 0.7 + 16}px) rotate(${i * 130}deg)`, opacity: 0 }], { duration: 700 + i * 30, easing: 'cubic-bezier(.2, .7, .4, 1)' }).finished.then(() => seed.remove(), () => seed.remove())
  }
}

// ---------- the top bar ----------
let pointed = null // the vine under the cursor names itself in the wings

function headline(s) {
  const urgent = s.chats.filter(c => c.state === 'needs-you' || c.state === 'stuck')
  if (urgent.length > 1) return { text: `${urgent.length} chats need you`, tone: urgent[0].state }
  if (urgent.length === 1) return { text: `${urgent[0].project} ${urgent[0].state === 'stuck' ? 'is stuck' : 'needs you'}`, tone: urgent[0].state }
  if (s.counts.working) return { text: `${s.counts.working} growing`, tone: 'working' }
  return { text: s.chats.length ? 'All quiet' : 'Nothing planted yet', tone: 'idle' }
}

/** The fullest limit is the one that will stop you first: its remainder is the daylight you have left. */
const tightest = s => [...s.limits].sort((a, b) => b.percent - a.percent)[0]
const periodOf = l => (l.name === 'Weekly' ? 'this week' : l.name === '5-hour' ? 'this 5-hour period' : 'this period')
const usedOf = l => Math.max(0, Math.min(100, Math.round(l.percent)))

function wings() {
  const head = headline(state)
  const limit = tightest(state)
  const [pulse, line] = $('say').children
  pulse.className = `pulse ${pointed ? pointed.state : head.tone}`
  line.classList.toggle('secret', Boolean(pointed))
  say(line, pointed ? pointed.title : head.text, true)
  const aside = $('aside')
  aside.className = pointed ? `naming ${pointed.state}` : limit ? level(limit.percent) : 'unknown'
  const words = aside.querySelector('.line')
  words.classList.toggle('secret', Boolean(pointed))
  say(words, pointed ? pointed.why : limit ? `${usedOf(limit)}% used` : '', true)
  say($('basket'), !pointed && (state.standing?.xp || state.standing?.seeds) ? `${state.standing.seeds ? `✦${state.standing.seeds} ` : ''}Lv ${state.standing.level}` : '', true)
  if (limit) {
    const turn = Math.PI * (usedOf(limit) / 100) // rises on the left, sets on the right
    $('sundial').querySelector('circle').style.transform = `translate(${15 - 12 * Math.cos(turn)}px, ${16 - 12 * Math.sin(turn)}px)`
  }
}

/** Brushing a vine swings it the way the cursor was going and plays that chat's note. */
function brush(chat, plant, speed) {
  pointed = chat
  wings()
  if (!plant || mode === 'tucked') return
  sound.play('brush', chat.id)
  const push = Math.max(7, Math.min(20, Math.abs(speed) * 1.6)) * (speed < 0 ? 1 : -1)
  play(plant.firstChild, [0, push, -push * 0.55, push * 0.3, -push * 0.14, 0].map(a => ({ transform: `rotate(${a}deg)` })), 1100, 'ease-in-out', { composite: 'add' })
}

/** Drops over a wilted plant, or petals from a picked one. */
function sprinkle(host, kind, many) {
  if (still.matches) return
  for (let i = 0; i < many; i++) {
    const bit = el('i', { className: kind })
    host.append(bit)
    const side = (i - (many - 1) / 2) * 9
    const path = kind === 'drop'
      ? [{ transform: `translate(${side}px, -12px) scale(.4)`, opacity: 0 }, { opacity: 1, offset: 0.25 }, { transform: `translate(${side}px, 30px)`, opacity: 0 }]
      : [{ transform: 'translate(0, 0) scale(.5)', opacity: 1 }, { transform: `translate(${side * 2.4}px, ${-14 - (i % 3) * 9}px) rotate(${side * 9}deg)`, opacity: 1, offset: 0.4 }, { transform: `translate(${side * 3.2}px, 26px) rotate(${side * 20}deg)`, opacity: 0 }]
    bit.animate(path, { duration: kind === 'drop' ? 620 : 950, delay: kind === 'drop' ? i * 110 : 0, easing: kind === 'drop' ? 'ease-in' : 'ease-out', fill: 'both' }).finished.then(() => bit.remove(), () => bit.remove())
  }
}

let lastPicked = ''

/** The garden's own mechanic, from the vine or from a card. */
function tend(chat, how, host) {
  if (how === 'water') {
    sound.play('water')
    sprinkle(host, 'drop', 4)
    api.act('water', chat.id)
    toast('Nudge copied. Paste it into the chat.')
    return
  }
  sound.play('pick')
  lastPicked = chat.id
  sprinkle(host, 'petal', 7)
  const plant = [...$('vine').children].find(n => n.dataset.chat === chat.id)
  play(plant?.firstChild, [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-34px) scale(1.3) rotate(30deg)', opacity: 0 }], 420, 'cubic-bezier(.3, 0, .2, 1)', { fill: 'forwards' })
  play($('basket'), [{ transform: 'scale(1)' }, { transform: 'scale(1.5)' }, { transform: 'scale(1)' }], 460, EASE, { delay: 320 })
  setTimeout(() => api.act('pick', chat.id), still.matches ? 0 : 380)
}

/** Brings the chat's own window forward. The answer comes back through onJumped. */
let wanted = ''
function jumpTo(id) {
  wanted = id
  sound.play('open')
  api.act('jump', id)
}

// ---------- chat cards ----------
/** Recent steps as a sideways vine: a leaf up for each that worked, a brown one down for each that failed. */
function drawSteps(svg, steps = []) {
  const key = steps.join('')
  if (svg.dataset.key === key) return
  const grew = svg.dataset.key !== undefined
  svg.dataset.key = key
  const width = 10 * 24 + 8
  svg.replaceChildren(vine.draw('path', { class: 'stem', d: `M2 10 Q 32 6 64 10 T 126 10 T 188 10 T ${width - 2} 10` }),
    ...steps.map((ok, i) => vine.draw('path', { class: `leaf ${ok ? 'ok' : 'dry'}${grew && i === steps.length - 1 ? ' new' : ''}`, d: ok ? `M${6 + i * 10} 10 q0 -8 9 -8 q0 8 -9 8z` : `M${6 + i * 10} 10 q0 8 9 8 q0 -8 -9 -8z` })))
  svg.setAttribute('aria-label', `${steps.filter(Boolean).length} of the last ${steps.length} steps worked`)
}

const tool = (name, act, tip, label) => el('button', { type: 'button', className: label ? 'action' : 'round', ariaLabel: tip, data: { act, tip: label ? '' : tip } }, icon(name), label && el('span', { textContent: label }))

function makeCard(id) {
  const part = {
    pot: el('div', { className: 'pot' }), title: el('strong', { className: 'secret' }), why: el('p', { className: 'why secret' }),
    meta: el('p', { className: 'meta' }), word: el('span', { className: 'word' }), time: el('time'),
    steps: vine.draw('svg', { class: 'steps', viewBox: '0 0 248 20', role: 'img' }),
    error: el('p', { className: 'error secret' }), memory: el('p', { className: 'memory' }),
    main: el('button', { type: 'button', className: 'action main' }),
    go: tool('go', 'jump', 'Go to the chat'), pin: tool('star', 'pin', 'Keep at the top'), mute: tool('bell', 'mute', 'Mute alerts'), folder: tool('folder', 'folder', 'Open the folder'), resume: tool('terminal', 'copy-resume', 'Copy the resume command'), away: tool('close', 'away', 'Remove from the garden'),
  }
  const card = el('article', { className: 'chat', tabIndex: 0 },
    part.pot,
    el('div', { className: 'body' },
      el('div', { className: 'top' }, part.title, el('span', { className: 'chip' }, part.word, part.time)),
      part.why, part.error, part.steps, part.meta, part.memory),
    el('div', { className: 'drawer' }, el('div', { className: 'actions' }, part.main, el('span', { className: 'gap' }), part.go, part.pin, part.mute, part.folder, part.resume, part.away)))
  const cell = el('li', { className: 'cell', data: { chat: id } }, card)
  for (const b of card.querySelectorAll('[data-act]')) b.dataset.value = id
  // The light on a card follows the cursor.
  card.addEventListener('pointermove', e => {
    const box = card.getBoundingClientRect()
    card.style.setProperty('--x', `${e.clientX - box.left}px`)
    card.style.setProperty('--y', `${e.clientY - box.top}px`)
  })
  part.main.addEventListener('click', e => {
    e.stopPropagation()
    scatter(part.main, 5)
    const how = part.main.dataset.tend
    if (how) tend(cell.chat, how, part.pot)
    else jumpTo(id)
  })
  part.title.addEventListener('click', () => jumpTo(id))
  return Object.assign(cell, { bits: part, card }) // not "part": elements already have one
}

const isPicked = c => (state.settings.picked[c.id]?.turn ?? -1) >= c.turn
const MAIN = { stuck: ['drop', 'Water it', 'water'], done: ['flower', 'Pick the flower', 'pick'], other: ['go', 'Go to the chat', ''] }

function patchCard(cell, c, big) {
  const { bits: part, card } = cell
  if (cell.chat?.state !== c.state) {
    part.pot.replaceChildren(vine.glyph(c.state === 'idle' ? 'working' : c.state, vine.kindOf(c.id)))
    if (cell.chat) wear(part.pot, 'arrive', 900)
    if (cell.chat && c.state === 'done') scatter(part.pot, 8)
    if (cell.chat) play(card, [{ boxShadow: '0 0 0 0 var(--tone)' }, { boxShadow: '0 0 0 10px transparent' }], 900, 'ease-out')
  }
  cell.chat = c
  const pinned = state.settings.pinned.includes(c.id)
  const muted = state.settings.muted.includes(c.id)
  card.className = `chat ${c.state}${big ? ' big' : ''}${pinned ? ' pinned' : ''}`
  say(part.title, c.title)
  say(part.why, c.why, true)
  say(part.word, WORDS[c.state], true)
  part.time.dataset.since = state.at - c.quietMs
  say(part.time, span(c.quietMs))
  say(part.meta, `${c.project}  ·  ${c.tool || 'Claude'}  ·  ${c.worked} worked, ${c.failed} failed${big ? `  ·  ${count(c.tokens)} tokens today` : ''}`)
  drawSteps(part.steps, c.steps)
  part.steps.toggleAttribute('hidden', !c.steps?.length)
  part.error.hidden = !(big && c.lastError)
  say(part.error, `Last failure: ${c.lastError}`)
  part.memory.hidden = !(c.context > 150000)
  say(part.memory, `Carrying ${count(c.context)} tokens of memory. A fresh chat may work better.`)
  const [name, label, how] = MAIN[c.state === 'done' && isPicked(c) ? 'other' : c.state] || MAIN.other
  if (part.main.dataset.is !== label) {
    part.main.dataset.is = label
    part.main.dataset.tend = how
    part.main.replaceChildren(icon(name), el('span', { textContent: label }))
  }
  part.pin.setAttribute('aria-pressed', pinned)
  part.mute.setAttribute('aria-pressed', muted)
  part.mute.dataset.tip = muted ? 'Unmute alerts' : 'Mute alerts'
  part.pin.dataset.tip = pinned ? 'Unpin' : 'Keep at the top'
  part.folder.hidden = !c.cwd
  part.resume.hidden = !c.resume
  part.go.hidden = how === '' // the main button already does it
}

// ---------- the three pages ----------
function section(key, title) {
  return keep(`section ${key}`, () => {
    const number = el('b')
    const list = el('ul', { className: `cards ${key}` })
    const head = key === 'idle'
      ? el('button', { type: 'button', className: 'heading', ariaExpanded: 'false' }, el('span', { textContent: title }), number, icon('down'))
      : el('h2', { className: 'heading' }, el('span', { textContent: title }), number)
    if (key === 'idle') head.addEventListener('click', () => {
      showIdle = !showIdle
      sound.play(showIdle ? 'on' : 'off')
      drawNow()
    })
    return Object.assign(el('section', { className: `group ${key}` }, head, list), { number, list, head })
  })
}

/** Each page ends in a strip of wild flowers, as the panel in a chat does. */
const wildflowers = page => keep(`wildflowers ${page}`, () => {
  const row = vine.draw('svg', { class: 'wildflowers', viewBox: '0 0 700 62', preserveAspectRatio: 'xMidYMax meet', 'aria-hidden': 'true' })
  const leaf = (x, y, turn, long, wide) => vine.draw('path', { class: 'leaf ok', transform: `translate(${x} ${y}) rotate(${turn})`, d: `M0 0Q${long / 2} ${-wide} ${long} 0Q${long / 2} ${wide} 0 0z` })
  for (let i = 0; i < 20; i++) {
    const x = 18 + i * 35
    const tall = 32 + ((i * 7) % 16)
    const kind = vine.NAMES[(i * 3 + page.length) % vine.NAMES.length]
    const pairs = i % 3 === 1 ? 4 : 2
    row.append(vine.draw('path', { class: 'grass', d: `M${x + 17} 62q-1-8-6-14M${x + 17} 62q0-11 2-18M${x + 17} 62q1-7 6-12` }),
      vine.draw('g', { class: `wave sp-${kind}` }, vine.draw('path', { class: 'stem', d: `M${x} 62Q${x - 2} ${62 - tall / 2} ${x} ${62 - tall}` }),
        ...Array.from({ length: pairs }, (_, n) => [leaf(x, 52 - n * 8, -36, 11, 3.4), leaf(x, 50 - n * 8, 216, 11, 3.4)]).flat(),
        vine.draw('g', { transform: `translate(${x} ${62 - tall}) scale(.85)` }, vine.bloom(kind))))
  }
  return row
})

const cards = new Map()

function drawNow() {
  const search = $('search').value.trim().toLowerCase()
  const pin = c => (state.settings.pinned.includes(c.id) ? 1 : 0)
  const shown = state.chats.filter(c => `${c.title} ${c.project}`.toLowerCase().includes(search)).sort((a, b) => pin(b) - pin(a))
  const of = (...states) => shown.filter(c => states.includes(c.state))
  const plan = [['urgent', 'Needs attention', of('needs-you', 'stuck')], ['working', 'Growing', of('working')], ['done', 'In bloom', of('done')], ['idle', 'Resting', of('idle')]]

  const box = $('now')
  const before = mode === 'panel' && tab === 'now' ? new Map([...box.querySelectorAll('.cell')].map(n => [n, n.getBoundingClientRect().top])) : new Map()
  const signature = [...box.querySelectorAll('.cell, .group, .warning')]

  const sections = []
  const warnings = []
  for (const x of state.clashes || []) {
    const warning = keep(`clash ${x.file}`, () => el('div', { className: 'warning' }, icon('warn'), el('div', {}, el('strong', { textContent: `Two chats edited ${x.file}` }), el('p', { className: 'secret' }))))
    say(warning.querySelector('p'), x.chats.join('  and  '))
    warnings.push(warning)
  }
  for (const [key, title, list] of plan) {
    if (list.length === 0) continue
    const part = section(key, title)
    roll(part.number, list.length, n => `${Math.round(n)}`)
    const open = key !== 'idle' || showIdle || search !== ''
    if (key === 'idle') part.head.ariaExpanded = String(open)
    arrange(part.list, (open ? list : []).map(c => {
      if (!cards.has(c.id)) cards.set(c.id, makeCard(c.id))
      const cell = cards.get(c.id)
      patchCard(cell, c, key === 'urgent')
      return cell
    }))
    sections.push(part)
    if (key === 'urgent') sections.push(...warnings.splice(0))
  }
  sections.unshift(...warnings) // nothing urgent: the warning leads
  if (state.panel) {
    const offer = keep('panel offer', () => el('div', { className: 'tile offer' }, el('div', { className: 'heading' }, el('span', { textContent: 'The panel in Claude' })), el('p', { className: 'hint' }),
      el('button', { type: 'button', className: 'action', onclick: () => api.act('install-panel') })))
    say(offer.querySelector('p'), state.panel === 'installing' ? 'Adding it now. This takes a moment.' : state.panel === 'failed' ? 'That did not work. Check your internet connection and try again.' : 'Each Claude Code chat can have its own panel beside it.')
    const button = offer.querySelector('button')
    button.disabled = state.panel === 'installing'
    say(button, state.panel === 'installing' ? 'Adding…' : 'Install the Claude panel')
    sections.unshift(offer)
  }
  if (shown.length === 0) {
    const empty = keep('empty', () => el('div', { className: 'empty' }, vine.glyph('working'), el('strong'), el('p')))
    say(empty.querySelector('strong'), search ? 'No chats match' : 'Nothing planted yet')
    say(empty.querySelector('p'), search ? 'Try another word.' : 'Start a chat in Claude Code, Codex or Gemini CLI and it will sprout here.')
    sections.push(empty)
  }
  arrange(box, [...sections, wildflowers('now')])
  for (const id of cards.keys()) if (!state.chats.some(c => c.id === id)) cards.delete(id)

  // A card that moved glides from where it was; a new one sprouts. Only when something really changed place.
  const now = [...box.querySelectorAll('.cell, .group, .warning')]
  if (before.size === 0 || (now.length === signature.length && now.every((n, i) => n === signature[i]))) return
  for (const cell of box.querySelectorAll('.cell')) {
    const was = before.get(cell)
    if (was === undefined) {
      play(cell.card, [{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], 420, 'cubic-bezier(.2, 1.4, .4, 1)')
      continue
    }
    const moved = was - cell.getBoundingClientRect().top
    if (Math.abs(moved) > 2) play(cell.card, [{ transform: `translateY(${moved}px)` }, { transform: 'none' }], 460)
  }
}

/** One big arc for each limit: the sun crosses the sky as you use it up. */
function makeArc() {
  const sun = vine.draw('g', { class: 'orb' }, vine.draw('g', { transform: 'translate(16 80)' }, ...Array.from({ length: 8 }, (_, i) => vine.draw('ellipse', { class: 'petal', cy: -7.5, rx: 3.4, ry: 5.6, transform: `rotate(${i * 45})` })), vine.draw('circle', { class: 'heart', r: 4.4 })))
  const svg = vine.draw('svg', { viewBox: '0 0 160 92', 'aria-hidden': 'true' },
    vine.draw('path', { class: 'track', d: 'M16 80 A64 64 0 0 1 144 80' }), vine.draw('path', { class: 'fill', pathLength: 100, d: 'M16 80 A64 64 0 0 1 144 80' }),
    vine.draw('path', { class: 'ground', d: 'M4 82 H156' }), sun)
  const number = el('b')
  const name = el('strong')
  const note = el('small')
  return Object.assign(el('div', { className: 'tile arc' }, svg, el('div', { className: 'reading' }, number, el('span', { textContent: 'used' })), name, note), { svg, sun, number, name, note })
}

function drawLight() {
  const page = $('page-light')
  const arcs = state.limits.map(l => {
    const tile = keep(`arc ${l.tool} ${l.name}`, makeArc)
    const used = usedOf(l)
    tile.className = `tile arc ${level(l.percent)}`
    roll(tile.number, used, n => `${Math.round(n)}%`)
    say(tile.name, `${l.tool}, ${l.name.toLowerCase()}`)
    say(tile.note, l.fillsInMs ? `Used up in about ${span(l.fillsInMs)}` : l.resetsAt ? `Starts over in ${span(l.resetsAt - state.at)}` : '')
    tile.svg.querySelector('.fill').style.strokeDasharray = `${used} 100`
    tile.sun.style.transform = `rotate(${(used / 100) * 180}deg)`
    return tile
  })
  const grid = keep('arcs', () => el('div', { className: 'arcs' }))
  arrange(grid, arcs.length ? arcs : [keep('no limits', () => el('p', { className: 'empty', textContent: 'No plan limits yet. They appear after your next reply in Claude Code or Codex.' }))])

  const field = keep('field', () => {
    const svg = vine.draw('svg', { class: 'field', viewBox: '0 0 720 120', role: 'img', 'aria-label': 'Tokens used in each hour of today' })
    const reading = el('span', { className: 'reading' })
    for (let i = 0; i < 24; i++) {
      const place = i
      const tuft = vine.draw('g', { class: 'tuft', transform: `translate(${15 + i * 30} 104)` }, vine.draw('rect', { class: 'touch', x: -15, y: -104, width: 30, height: 120 }),
        vine.draw('g', { class: 'blades' }, vine.draw('path', { class: 'blade', d: 'M0 0 Q-3 -50 -9 -88 Q3 -55 4 0z' }), vine.draw('path', { class: 'blade back', d: 'M0 0 Q4 -44 10 -70 Q-1 -48 -4 0z' }), vine.draw('path', { class: 'blade mid', d: 'M-3 0 Q-1 -60 1 -100 Q5 -55 4 0z' })))
      tuft.style.setProperty('--i', place)
      tuft.addEventListener('mouseenter', () => say(reading, `${i % 12 || 12}${i < 12 ? 'am' : 'pm'}  ·  ${count(tuft.tokens || 0)} tokens`))
      svg.append(tuft)
    }
    svg.append(vine.draw('path', { class: 'ground', d: 'M0 106 Q 180 100 360 106 T 720 105' }), ...['12am', '6am', '12pm', '6pm'].map((t, i) => {
      const label = vine.draw('text', { x: 15 + i * 180, y: 119 })
      label.textContent = t
      return label
    }))
    const total = el('b')
    svg.addEventListener('mouseleave', () => say(reading, 'tokens today'))
    return Object.assign(el('div', { className: 'tile' }, el('div', { className: 'heading' }, el('span', { textContent: 'Today’s meadow' }), el('span', { className: 'total' }, total, reading)), svg), { svg, total, reading })
  })
  const peak = Math.max(1, ...state.hours)
  const hour = new Date(state.at).getHours()
  field.querySelectorAll('.tuft').forEach((tuft, i) => {
    tuft.tokens = state.hours[i]
    tuft.classList.toggle('bare', !state.hours[i])
    tuft.classList.toggle('current', i === hour)
    tuft.querySelector('.blades').style.transform = `scaleY(${state.hours[i] ? Math.max(0.1, state.hours[i] / peak) : 0.04})`
  })
  roll(field.total, state.tokensToday, count)
  if (!field.reading.textContent) field.reading.textContent = 'tokens today'

  const rows = keep('rows', () => el('div', { className: 'tile' }, el('div', { className: 'heading' }, el('span', { textContent: 'Who drinks the most' })), el('div', { className: 'rows' })))
  const top = Math.max(1, ...state.byProject.map(p => p.tokens))
  arrange(rows.lastChild, state.byProject.map(p => {
    const row = keep(`row ${p.project}`, () => el('div', { className: 'row' }, el('span', { textContent: p.project }), el('div', { className: 'track' }, el('i')), el('b')))
    row.querySelector('i').style.transform = `scaleX(${p.tokens / top})`
    roll(row.lastChild, p.tokens, count)
    return row
  }))
  arrange(page, [grid, field, ...(state.byProject.length ? [rows] : []), wildflowers('light')])
}

const KINDS = { 'needs-you': 'needs-you', stuck: 'stuck', done: 'done', limit: 'limit' }
/** Going to seed cannot be undone, so it takes a second press within a few seconds. */
let sowing = null
function sow(e) {
  const button = e.currentTarget
  if (sowing) {
    clearTimeout(sowing)
    sowing = null
    return api.act('go-to-seed')
  }
  sound.play('tap')
  button.textContent = 'Press again to scatter your seeds'
  sowing = setTimeout(() => {
    sowing = null
    button.textContent = 'Go to seed'
  }, 5000)
}

/** Your rank, the day's goals and which projects earned the most this week. */
function drawRank() {
  const tile = keep('rank', () =>
    el('div', { className: 'tile rank' },
      el('div', { className: 'heading' }, el('span', { textContent: 'Your garden rank' }), el('b')),
      el('p', { className: 'title' }, el('strong'), el('span')),
      el('progress', { max: 1, value: 0 }),
      el('p', { className: 'hint next' }),
      el('div', { className: 'seeding' }, el('p', { className: 'hint' }), el('button', { type: 'button', className: 'action', onclick: sow })),
      el('h3', { textContent: 'Today’s goals' }), el('ul', { className: 'goals' }),
      el('h3', { textContent: 'Top projects this week' }), el('ol', { className: 'ranking' }),
      el('p', { className: 'hint none', textContent: 'Finished chats bloom. Harvest one from the vine or its card to earn XP.' })))
  const t = state.standing
  if (!t) return tile
  roll(tile.querySelector('.heading b'), t.xp, n => `${Math.round(n)} XP`)
  say(tile.querySelector('.title strong'), `Level ${t.level} · ${t.rank}${t.seeds ? ` · Generation ${t.seeds + 1}` : ''}`, true)
  say(tile.querySelector('.title span'), [t.boost ? `+${t.boost}% XP` : '', t.streak > 1 ? `${t.streak} day streak` : ''].filter(Boolean).join(' · '))
  const bar = tile.querySelector('progress')
  bar.max = t.need
  bar.value = t.into
  const seeding = tile.querySelector('.seeding')
  const button = seeding.querySelector('button')
  button.hidden = !t.canSeed
  if (!sowing) say(button, 'Go to seed')
  say(seeding.querySelector('p'), t.canSeed ? `Your garden is ready to go to seed: back to level 1, and ${Math.min(100, t.boost + 10)}% more XP from every harvest, for good.` : `At level ${t.seedAt} your garden can go to seed: a fresh start at level 1 that earns 10% more, for good.`)
  say(tile.querySelector('.next'), `${t.need - t.into} XP to level ${t.level + 1}${t.next ? `. ${t.next.rank} at level ${t.next.level}.` : '.'}`)
  arrange(tile.querySelector('.goals'), t.goals.map(g => {
    const row = keep(`goal ${g.name}`, () => el('li', {}, el('i'), el('span', { textContent: g.name }), el('small', { textContent: `+${g.xp}` })))
    row.classList.toggle('met', g.done)
    return row
  }))
  arrange(tile.querySelector('.ranking'), t.ranking.map(r => {
    const row = keep(`ranked ${r.project}`, () => el('li', {}, el('span', { textContent: r.project }), el('small')))
    say(row.lastChild, `${r.xp} XP`)
    return row
  }))
  tile.querySelector('.none').hidden = t.ranking.length > 0
  return tile
}

function drawJournal() {
  const page = $('page-journal')
  const diary = keep('diary', () => el('div', { className: 'tile' }, el('div', { className: 'heading' }, el('span', { textContent: 'While you were away' })), el('ol', { className: 'diary' }), el('p', { className: 'hint', textContent: 'Nothing has changed since Chatlight started.' })))
  const feed = state.feed || []
  diary.querySelector('.hint').hidden = feed.length > 0
  arrange(diary.querySelector('.diary'), feed.map(f => {
    const entry = keep(`entry ${f.at} ${f.title}`, () => el('li', { className: KINDS[f.kind] || '' }, el('i'), el('strong', { textContent: f.title }), el('p', { className: 'secret', textContent: f.body }), el('small')))
    say(entry.lastChild, `${span(state.at - f.at)} ago`)
    return entry
  }))
  arrange(page, [drawRank(), ...(report ? [drawWeek()] : []), diary, wildflowers('journal')])
}

/** Seven stems, one for each day: as tall as the day was busy, in flower if something was picked. */
let report = null
function drawWeek() {
  const tile = keep('week', () => {
    const copy = tool('note', 'copy-week', 'Copy this report')
    copy.addEventListener('click', () => {
      sound.play('copy')
      api.act('copy-week')
      toast('Your week is copied. It names projects, not chats.')
    })
    return el('div', { className: 'tile week' }, el('div', { className: 'heading' }, el('span', { textContent: 'This week’s garden' }), copy), el('p', { className: 'story' }), el('ol', { className: 'bed' }), el('dl', { className: 'facts' }))
  })
  const w = report
  const picked = state.settings.herbarium
  const change = w.before ? Math.round(((w.tokens - w.before) / w.before) * 100) : null
  const weekday = (at, weekday) => new Date(at).toLocaleDateString(undefined, { weekday })
  say(tile.querySelector('.story'), !w.chats ? 'Nothing grew in the last seven days.' : `${w.busiest ? `${weekday(w.busiest, 'long')} was your busiest day` : 'A quiet week'}${w.top ? `, and ${w.top} drank the most` : ''}.`)
  const peak = Math.max(1, ...w.days.map(d => d.tokens))
  arrange(tile.querySelector('.bed'), w.days.map((d, i) => {
    const day = keep(`day ${i}`, () => {
      const plant = vine.draw('svg', { viewBox: '0 0 60 96', 'aria-hidden': 'true' })
      return Object.assign(el('li', {}, plant, el('b'), el('small')), { plant })
    })
    const flowers = picked.filter(f => sameDay(f.at, d.at)).length
    const tall = d.tokens ? Math.round(14 + 56 * (d.tokens / peak)) : 0
    const key = `${tall} ${flowers}`
    if (day.dataset.key !== key) {
      day.dataset.key = key
      const top = 90 - tall
      day.plant.replaceChildren(vine.draw('path', { class: 'soil', d: 'M8 92 Q30 86 52 92' }), ...(tall ? [vine.draw('g', { class: 'grown' },
        vine.draw('path', { class: 'stem', d: `M30 90 Q ${i % 2 ? 26 : 34} ${90 - tall / 2} 30 ${top}` }),
        ...Array.from({ length: Math.floor(tall / 15) }, (_, n) => vine.draw('path', { class: 'leaf ok', d: `M30 ${84 - n * 14} q ${n % 2 ? 12 : -12} -1 ${n % 2 ? 13 : -13} -9 q ${n % 2 ? -12 : 12} 0 ${n % 2 ? -13 : 13} 9z` })),
        flowers ? vine.draw('g', { transform: `translate(30 ${top})` }, ...[0, 72, 144, 216, 288].map(a => vine.draw('ellipse', { class: 'petal', cy: -5.5, rx: 3.8, ry: 5.6, transform: `rotate(${a})` })), vine.draw('circle', { class: 'heart', r: 3.2 })) : vine.draw('path', { class: 'leaf ok', d: `M30 ${top + 2} q -6 -6 0 -13 q 6 7 0 13z` }))] : []))
    }
    day.classList.toggle('current', i === 6)
    day.title = `${d.chats} chats, ${d.worked} steps worked, ${d.failed} failed${flowers ? `, ${flowers} picked` : ''}`
    roll(day.querySelector('b'), d.tokens, n => (n ? count(n) : '–'))
    say(day.querySelector('small'), i === 6 ? 'Today' : weekday(d.at, 'short'))
    return day
  }))
  const steps = w.worked + w.failed
  const facts = [['Chats', `${w.chats}`], ['Steps that worked', steps ? `${Math.round((w.worked / steps) * 100)}%` : '–'], ['Tokens', count(w.tokens)], ['Against the week before', change === null ? '–' : `${change > 0 ? '+' : ''}${change}%`]]
  arrange(tile.querySelector('.facts'), facts.map(([name, value]) => {
    const fact = keep(`fact ${name}`, () => el('div', {}, el('dt', { textContent: name }), el('dd')))
    say(fact.lastChild, value, true)
    return fact
  }))
  return tile
}

// ---------- the scene ----------
const flowerAt = i => ({ x: 120 + ((i * 97) % 580), y: 166 + ((i * 5) % 6) })

function drawScene(urgent) {
  const limit = tightest(state)
  const used = limit ? usedOf(limit) : 30
  document.documentElement.dataset.sky = used < 50 ? 'noon' : used < 80 ? 'gold' : used < 95 ? 'dusk' : 'night'
  // High in the sky at first, behind the hills once it is all used.
  $('sun').style.transform = `translate(${470 + used * 1.7}px, ${36 + used * 0.95}px)`
  const hour = new Date(state.at).getHours()
  say($('hello'), hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening')
  say($('mood'), urgent.length ? `${urgent.length} ${urgent.length === 1 ? 'chat needs' : 'chats need'} you` : state.counts.working ? 'Everything is growing' : 'The garden is resting', true)
  say($('light'), !limit ? `${count(state.tokensToday)} tokens today` : `${used}% of ${periodOf(limit)}’s limit used${limit.fillsInMs ? `, all of it in about ${span(limit.fillsInMs)}` : ''}`)
  // Along the trail, a flag for each chat that is not resting: press one to go to its card.
  const walk = $('scene').querySelector('.trail')
  const long = walk.getTotalLength()
  const out = state.chats.filter(c => c.state !== 'idle').slice(0, 8)
  arrange($('flags'), out.map((c, i) => {
    const flag = keep(`flag ${c.id}`, () => {
      const node = vine.draw('g', { class: 'flag', role: 'button', tabindex: 0 }, vine.draw('path', { class: 'pole', d: 'M0 0V-27' }), vine.draw('path', { class: 'cloth', d: 'M0 -27H21L16.5 -19L21 -11H0z' }), vine.draw('text', { x: 8.5, y: -15.2, 'text-anchor': 'middle' }))
      const go = () => {
        sound.play('brush', c.id)
        showChat(c.id)
      }
      node.addEventListener('click', go)
      node.addEventListener('keydown', e => e.key === 'Enter' && go())
      node.addEventListener('mouseenter', () => { pointed = state.chats.find(x => x.id === c.id) || null; wings() })
      node.addEventListener('mouseleave', () => { pointed = null; wings() })
      return node
    })
    const at = walk.getPointAtLength(long * (out.length === 1 ? 0.5 : 0.05 + (0.88 * i) / (out.length - 1)))
    flag.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`
    flag.setAttribute('class', `flag ${c.state}`)
    flag.setAttribute('aria-label', `${c.project}: ${c.why}`)
    say(flag.lastChild, { 'needs-you': '!', stuck: 'x', working: '...', done: 'ok' }[c.state] || '')
    return flag
  }))
  // Every flower picked today is planted in the meadow.
  const today = state.settings.herbarium.filter(f => sameDay(f.at, state.at)).slice(0, 16).reverse()
  arrange($('meadow'), today.map((f, i) => keep(`meadow ${f.id} ${f.at}`, () => {
    const at = flowerAt(i)
    return vine.draw('g', { transform: `translate(${at.x} ${at.y})` }, vine.draw('g', { class: 'bloomer' }, vine.draw('path', { class: 'stem', d: 'M0 0 q-2 -8 0 -15' }), vine.draw('g', { transform: 'translate(0 -17) scale(.8)' }, vine.bloom(vine.kindOf(f.id)))))
  })))
}
$('rays').append(...Array.from({ length: 24 }, (_, i) => vine.draw('path', { class: 'ray', transform: `rotate(${i * 15})`, d: `M27 0h${i % 2 ? 4 : 8}` })))
$('stars').append(...Array.from({ length: 26 }, (_, i) => vine.draw('circle', { cx: (i * 137) % 728, cy: 8 + ((i * 53) % 84), r: i % 4 ? 0.9 : 1.5, class: `star s${i % 3}` })))

// ---------- drawing everything ----------
const TOOLS = [
  ['dock', 'side', () => api.act('toggle', 'dock')],
  ['sfx', 'sound', () => api.act('toggle', 'sfx')],
  ['theme', 'dark', () => api.act('theme', THEMES[(THEMES.indexOf(state.settings.theme) + 1) % 3])],
  ['privacy', 'eye', () => api.act('toggle', 'privacy')],
  ['snooze', 'bell', () => api.act('snooze')],
  ['summary', 'note', () => { api.act('copy-summary'); toast('Summary of today copied.') }],
  ['keep', 'lock', () => api.act('keep-open')],
  ['dismiss', 'close', () => api.act('dismiss')],
]
function setTool(id, name, tip, pressed) {
  const b = $(`tool-${id}`)
  b.dataset.tip = tip
  b.ariaLabel = tip
  if (pressed !== undefined) b.setAttribute('aria-pressed', pressed)
  if (b.dataset.icon === name) return
  const first = !b.dataset.icon
  b.dataset.icon = name
  b.replaceChildren(icon(name))
  if (!first) play(b.firstChild, [{ transform: 'rotate(-50deg) scale(.5)', opacity: 0 }, { transform: 'none', opacity: 1 }], 380, 'cubic-bezier(.2, 1.6, .4, 1)')
}

/** The small plant under the notch while the strip is away. Each time the cursor leaves, the next chat's plant takes its turn. */
let turn = ''
function drawBud(next) {
  const s = state.settings
  const quiet = s.snoozeUntil > state.at
  const all = s.bud && !quiet ? vine.hanging(state.chats, s.picked).filter(c => !s.muted.includes(c.id)) : []
  const waits = all.filter(c => c.state === 'needs-you' || c.state === 'stuck')
  // Something new that waits for you goes to the front at once.
  const news = waits.find(c => !called.has(`${c.id} ${c.state}`))
  called = new Set(waits.map(c => `${c.id} ${c.state}`))
  const at = all.findIndex(c => c.id === turn)
  const chat = news && !next ? news : all[(next ? at + 1 : Math.max(at, 0)) % (all.length || 1)]
  const bud = $('bud')
  const key = chat ? `${chat.id} ${chat.state} ${chat.worked} ${chat.failed}` : ''
  turn = chat?.id || ''
  bud.classList.toggle('on', Boolean(chat))
  bud.classList.toggle('call', waits.length > 0)
  if (bud.dataset.is === key) return
  const other = bud.dataset.is?.split(' ')[0] !== turn
  bud.dataset.is = key
  if (!chat) return
  const plant = vine.small(chat, vine.kindOf(chat.id, all.map(c => c.id)))
  bud.replaceChildren(plant, el('i'))
  if (other) play(plant, [{ transform: 'translateY(-34px) scaleY(.3)' }, { transform: 'none' }], 700, 'cubic-bezier(.2, 1.4, .4, 1)', { delay: mode === 'tucked' ? 260 : 0, fill: 'backwards' })
}
let called = new Set()

let ready = false
let first = true
function draw() {
  if (!state?.chats) return
  const s = state.settings
  document.body.classList.toggle('private', s.privacy)
  document.documentElement.dataset.theme = s.theme
  sound.on = s.sfx
  if (pointed) pointed = state.chats.find(c => c.id === pointed.id) || null
  wings()
  const urgent = state.chats.filter(c => c.state === 'needs-you' || c.state === 'stuck')
  document.body.classList.toggle('calm', urgent.length === 0)
  document.body.classList.toggle('busy', state.counts.working > 0)
  vine.render($('vine'), vine.hanging(state.chats, s.picked), (chat, plant, speed) => (chat ? brush(chat, plant, speed) : ((pointed = null), wings())))

  drawBud()

  // The rest is only drawn while it can be seen, apart from once at the start so that the first opening is ready.
  if (mode !== 'panel' && ready) return
  ready = true
  setTool('dock', 'side', s.dock ? 'Side panel is on' : 'Show the side panel', Boolean(s.dock))
  setTool('sfx', s.sfx ? 'sound' : 'mute', s.sfx ? 'Garden sounds are on' : 'Garden sounds are off', s.sfx)
  setTool('theme', s.theme, `Theme: ${s.theme}`)
  setTool('privacy', s.privacy ? 'hidden' : 'eye', s.privacy ? 'Chat text is hidden' : 'Hide chat text', s.privacy)
  const quiet = s.snoozeUntil > state.at
  setTool('snooze', quiet ? 'quiet' : 'bell', quiet ? `Quiet for ${span(s.snoozeUntil - state.at)} more` : 'Quiet for one hour', quiet)
  setTool('summary', 'note', 'Copy a summary of today')
  setTool('keep', 'lock', state.keepOpen ? 'Staying open' : 'Keep open', Boolean(state.keepOpen))
  setTool('dismiss', 'close', 'Close')

  if (tab === 'journal') seen = state.feed?.[0]?.at || 0
  const unread = (state.feed || []).filter(f => f.at > seen).length
  const badge = $('tabs').querySelector('[data-tab="journal"] b')
  say(badge, unread ? `${unread}` : '', true)

  movePill()
  drawScene(urgent)
  if (tab === 'now' || first) drawNow()
  if (tab === 'light' || first) drawLight()
  if (tab === 'journal' || first) drawJournal()
  first = false
  measure()
}

// ---------- tabs, scrolling, tips, messages ----------
const pageOf = name => $(`page-${name}`)

/** The pill stretches towards the tab you chose, then settles on it. */
function movePill() {
  const b = $('tabs').querySelector('[aria-selected="true"]')
  const pill = $('pill')
  if (!b) return
  const to = { left: b.offsetLeft, width: b.offsetWidth }
  const from = pill.at || to
  pill.at = to
  pill.style.width = `${to.width}px`
  pill.style.transform = `translateX(${to.left}px)`
  if (from.left === to.left || mode !== 'panel') return
  const reach = { left: Math.min(from.left, to.left), width: Math.max(from.left + from.width, to.left + to.width) - Math.min(from.left, to.left) }
  play(pill, [from, reach, to].map(p => ({ width: `${p.width}px`, transform: `translateX(${p.left}px)` })), 420, 'cubic-bezier(.3, 0, .15, 1)')
}

function pick(next, quiet) {
  if (next === tab) return pageOf(tab).scrollTo({ top: 0, behavior: 'smooth' })
  const way = TABS.findIndex(t => t[0] === next) > TABS.findIndex(t => t[0] === tab) ? 1 : -1
  const old = pageOf(tab)
  tab = next
  if (!quiet) sound.play('tap')
  for (const [id] of TABS) pageOf(id).classList.toggle('on', id === tab)
  for (const b of $('tabs').querySelectorAll('button')) b.setAttribute('aria-selected', b.dataset.tab === tab)
  play(old, [{ opacity: 1, transform: 'none', visibility: 'visible' }, { opacity: 0, transform: `translateX(${-24 * way}px)`, visibility: 'visible' }], 160, 'ease-in')
  play(pageOf(tab), [{ opacity: 0, transform: `translateX(${34 * way}px)` }, { opacity: 1, transform: 'none' }], 380)
  document.body.classList.toggle('finding', tab === 'now')
  wear(pageOf(tab), 'turned-to', 1700)
  if (tab === 'journal') api.act('week')
  draw() // first: it may take the number off a tab, which changes its width
}

/** The ladybird only climbs when there is somewhere to climb. */
function measure() {
  const page = pageOf(tab)
  $('pages').classList.toggle('short', page.scrollHeight <= page.clientHeight + 4)
  edges(page)
}
function edges(page) {
  const top = page.scrollTop
  const room = page.scrollHeight - page.clientHeight
  $('pages').classList.toggle('above', top > 6)
  $('pages').classList.toggle('below', top < room - 6)
  document.body.classList.toggle('scrolled', top > 24)
}
let resting
for (const [id] of TABS) {
  pageOf(id).addEventListener('scroll', () => {
    edges(pageOf(id))
    $('ladybird').classList.add('walking')
    clearTimeout(resting)
    resting = setTimeout(() => $('ladybird').classList.remove('walking'), 180)
  }, { passive: true })
}

let fading
function toast(text, undo) {
  const [words, back] = $('toast').children
  words.textContent = text
  back.hidden = !undo
  back.onclick = () => {
    sound.play('off')
    undo()
    $('toast').classList.remove('on')
  }
  $('toast').classList.remove('on')
  void $('toast').offsetWidth // start the motion over for a second message
  $('toast').classList.add('on')
  clearTimeout(fading)
  fading = setTimeout(() => $('toast').classList.remove('on'), undo ? 4200 : 2200)
}

let tipping
function showTip(target) {
  clearTimeout(tipping)
  const text = target?.dataset.tip
  if (!text) return $('tip').classList.remove('on')
  tipping = setTimeout(() => {
    if (!target.isConnected) return
    const tip = $('tip')
    tip.textContent = target.dataset.tip
    const panel = $('panel').getBoundingClientRect()
    const box = target.getBoundingClientRect()
    const x = Math.max(8, Math.min(panel.width - tip.offsetWidth - 8, box.left - panel.left + box.width / 2 - tip.offsetWidth / 2))
    const under = box.bottom - panel.top + 8
    tip.style.translate = `${x}px ${under + tip.offsetHeight > panel.height - 8 ? box.top - panel.top - tip.offsetHeight - 8 : under}px`
    tip.classList.add('on')
  }, $('tip').classList.contains('on') ? 0 : 320)
}

// ---------- opening, closing and input ----------
/** One message, one state: the page never guesses whether it is open. */
function setMode(next) {
  if (document.body.classList.contains('warming')) document.body.classList.remove('warming', 'opening')
  if (next === mode) return
  const was = mode
  mode = next
  document.documentElement.dataset.mode = mode
  $('say').setAttribute('aria-expanded', mode === 'panel')
  $('panel').inert = mode !== 'panel'
  if (mode === 'panel') {
    sound.play('open')
    draw()
    if (tab === 'journal') api.act('week')
    // The cards come up one after another, once for each opening.
    document.body.classList.add('opening')
    setTimeout(() => document.body.classList.remove('opening'), 900)
    wear(pageOf(tab), 'turned-to', 1700)
    movePill()
    measure()
  } else if (was === 'panel' && mode === 'bar') sound.play('close')
  else if (was === 'tucked') sound.play('out')
  if (was === 'tucked') wear($('garden'), 'dropping', 1200)
  if (mode === 'tucked') {
    pointed = null
    $('toast').classList.remove('on')
    document.activeElement?.blur()
    if (state) {
      wings()
      drawBud(was !== 'tucked') // the cursor has left: another chat's turn
    }
  }
  showTip(null)
}

$('tabs').append(...TABS.map(([id, label, name]) => el('button', { type: 'button', role: 'tab', ariaSelected: String(id === tab), data: { tab: id } }, icon(name), el('span', { textContent: label }), el('b'))))
$('tabs').addEventListener('click', e => {
  const b = e.target.closest('button')
  if (b) pick(b.dataset.tab)
})
$('tools').append(...TOOLS.map(([id, , run]) => {
  const b = el('button', { type: 'button', className: 'round', id: `tool-${id}` })
  b.addEventListener('click', () => {
    // Turning the sounds on is the one time the sound comes after the change.
    if (id === 'sfx' && !state.settings.sfx) sound.on = true
    if (id === 'summary') sound.play('copy')
    else if (id !== 'dismiss') sound.play(b.getAttribute('aria-pressed') === 'true' ? 'off' : 'on')
    run()
  })
  return b
}))
document.body.classList.add('finding')

$('search').addEventListener('input', () => { if (state) { drawNow(); measure() } })
$('search').addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !$('search').value) return
  e.stopPropagation() // the first Escape clears the search, the next one closes
  $('search').value = ''
  drawNow()
})

/** The vines lean away from the cursor as it passes, the near ones more than the far ones. */
let leaning = 0
$('garden').addEventListener('pointermove', e => {
  if (still.matches || leaning) return
  leaning = requestAnimationFrame(() => {
    leaning = 0
    for (const plant of $('vine').children) {
      const from = plant.offsetLeft + $('vine').getBoundingClientRect().left + plant.offsetWidth / 2 - e.clientX
      const push = Math.max(0, 1 - Math.abs(from) / 150) * 13
      plant.style.setProperty('--lean', (Math.abs(from) < 8 ? 0 : from > 0 ? -push : push).toFixed(1))
    }
  })
})
$('garden').addEventListener('pointerleave', () => { for (const plant of $('vine').children) plant.style.setProperty('--lean', 0) })

$('bar').addEventListener('click', e => {
  const plant = e.target.closest('.plant')
  if (!plant) {
    if (e.target.closest('#aside') && !(mode === 'panel' && tab === 'light')) {
      pick('light', true)
      if (mode !== 'panel') api.act('expand', true)
      return
    }
    return api.act('expand', mode !== 'panel')
  }
  if (plant.dataset.tend) return tend(plant.chat, plant.dataset.tend, plant)
  if (plant.chat.state === 'needs-you') return jumpTo(plant.chat.id)
  showChat(plant.dataset.chat)
})

/** Opens the panel at one chat's card. */
function showChat(id) {
  if (tab !== 'now') pick('now', true)
  $('search').value = ''
  drawNow()
  api.act('expand', true)
  const cell = cards.get(id)
  setTimeout(() => {
    cell?.scrollIntoView({ block: 'center', behavior: still.matches ? 'auto' : 'smooth' })
    play(cell?.card, [{ outlineColor: 'var(--tone)', outlineOffset: '0px' }, { outlineColor: 'transparent', outlineOffset: '12px' }], 900, 'ease-out', { delay: 260 })
  }, 120)
}

$('now').addEventListener('click', e => {
  const b = e.target.closest('[data-act]')
  if (!b) return
  const act = b.dataset.act
  if (act === 'jump') return jumpTo(b.dataset.value)
  if (act === 'away') {
    const id = b.dataset.value
    sound.play('off')
    play(cards.get(id)?.card, [{ opacity: 1 }, { opacity: 0, transform: 'scale(.9)' }], 200, 'ease-in', { fill: 'forwards' })?.finished.then(a => setTimeout(() => a.cancel(), 1500))
    api.act('away', id)
    return toast('Removed. It comes back if you ask it something new.', () => api.act('back', id))
  }
  if (act.startsWith('copy')) {
    sound.play('copy')
    toast('Resume command copied. Paste it in a terminal.')
  } else sound.play(b.getAttribute('aria-pressed') === 'true' ? 'off' : 'on')
  play(b.firstChild, [{ transform: 'scale(1)' }, { transform: 'scale(1.4) rotate(-12deg)' }, { transform: 'none' }], 380)
  api.act(act, b.dataset.value)
})
$('panel').addEventListener('pointerover', e => showTip(e.target.closest('[data-tip]')))
$('panel').addEventListener('pointerleave', () => showTip(null))
$('panel').addEventListener('focusin', e => e.target.matches(':focus-visible') && showTip(e.target.closest('[data-tip]')))

document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const typing = e.target === $('search')
  if (!typing && ['1', '2', '3'].includes(e.key)) pick(TABS[e.key - 1][0])
  if (!typing && e.key === '/') {
    e.preventDefault()
    if (tab !== 'now') pick('now')
    $('search').focus()
  }
  if (e.key === 'Escape') api.act('expand', false)
})

setInterval(() => {
  if (mode !== 'panel') return
  for (const node of document.querySelectorAll('[data-since]')) say(node, span(Date.now() - node.dataset.since))
}, 1000)

api.onState(next => { state = next; draw() })
api.onMode(setMode)
api.onEarcon(kind => sound.play(kind))
api.onWeek(week => { report = week; if (state) { drawJournal(); measure() } })
api.onPage(name => { if (state && name !== tab) pick(name, true) })
/** What a harvest earned, with a way back. A new level gets a cheer. */
api.onSeeded(({ seeds, boost }) => {
  sound.play('done')
  scatter($('basket'), 16)
  toast(`Your garden went to seed. Generation ${seeds + 1} is sprouting, with ${boost}% more XP.`)
})
api.onXp(({ gain, goals, level, rank, levelUp }) => {
  const id = lastPicked
  if (levelUp) {
    sound.play('done')
    scatter($('basket'), 12)
  }
  toast(`+${gain} XP${goals.length ? `, goal met: ${goals.join(' and ')}` : ''}${levelUp ? `. Level ${level}, ${rank}!` : ''}`, () => api.act('unpick', id))
})
api.onJumped(({ found, copied, archived }) => {
  if (found) return
  if (mode !== 'panel') showChat(wanted)
  toast(archived ? 'That chat is archived. Unarchive it in Claude to open it.' : copied ? 'I couldn’t find its window, so I copied the resume command.' : 'I couldn’t find its window.')
})
// The graphics card needs a moment the first time it draws each kind of line. So everything is drawn once right after
// starting, too faint to see, and the first opening is as smooth as the next.
setTimeout(() => {
  if (mode !== 'tucked' || !state) return
  document.body.classList.add('warming', 'opening')
  for (const [id] of TABS) wear(pageOf(id), 'turned-to', 1200)
  wear($('garden'), 'dropping', 1200)
  const page = pageOf('now')
  setTimeout(() => { page.scrollTop = 400 }, 500)
  setTimeout(() => {
    page.scrollTop = 0
    document.body.classList.remove('warming', 'opening')
  }, 1300)
}, 900)
// Once things are calm after starting, get the sound ready.
setTimeout(() => requestIdleCallback(() => sound.on && sound.warm()), 1200)
api.onShape(({ band, notch, bar, width, height }) => {
  // A tall menu bar means a notch in the middle, which the wings go around.
  const root = document.documentElement.style
  root.setProperty('--band', `${band}px`)
  root.setProperty('--notch', `${notch || 20}px`)
  root.setProperty('--hole', `${notch}px`)
  root.setProperty('--bar', `${bar}px`)
  root.setProperty('--width', `${width}px`)
  root.setProperty('--height', `${height}px`)
})
$('panel').inert = true
