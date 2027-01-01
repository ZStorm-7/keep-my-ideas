// The leafy window: garden colours for the whole app, and vines down its two edges.
import type { ThemeSetArgs } from 'claude-code'

import { makeColors } from './make-colors.js'

const { theme } = makeColors({
  label: 'Leafy garden',
  roles: { accent: '#4f8a45', danger: '#b0492c', success: '#3f7d38', warning: '#9a6a10', pro: '#6d5a94' },
  light: {
    gray: {
      anchors: { 'surface-0': '#eef2e2', 'surface-1': '#f6f8ec', 'surface-2': '#fdfdf6', 'text-primary': '#1c2a19', 'text-secondary': '#3f4c3b', 'text-muted': '#55624f' },
    },
  },
  dark: {
    gray: {
      anchors: { 'surface-0': '#151f18', 'surface-1': '#1b271e', 'surface-2': '#223026', 'surface-3': '#2a392e', 'text-primary': '#f3f1df', 'text-secondary': '#cbd3bd', 'text-muted': '#aab69e' },
    },
  },
})

export const LEAFY: ThemeSetArgs = { colors: theme, backdrop: { scene: 'garden', glass: false } }
export const LEAVING: ThemeSetArgs = { colors: theme, backdrop: { scene: 'garden-leaving', glass: false } }
/** How long the leaves take to fall, before the look is taken off. */
export const FALL_MS = 1500

/** Every colour behind the words, kept close to the page's own so that text over a leaf stays as easy to read. */
export const SHADES = {
  light: { page: '#eef2e2', stem: '#d0e0bc', one: '#cfdfb9', two: '#d8e5c6', bloom: '#eeddca', heart: '#ecd99c' },
  dark: { page: '#151f18', stem: '#30462f', one: '#283d28', two: '#233522', bloom: '#3a312f', heart: '#3b3620' },
}

const tone = (of: (typeof SHADES)['light']) =>
  `.page{fill:${of.page}}.stem{stroke:${of.stem};fill:none;stroke-width:2.4;stroke-linecap:round}.one{fill:${of.one}}.two{fill:${of.two}}.bloom{fill:${of.bloom}}.heart{fill:${of.heart}}`

const n = (v: number) => Math.round(v * 10) / 10

/** One vine from the top edge: a stem that winds, leaves to both sides, and a flower here and there. */
const vine = (x: number, long: number, turn: number): string => {
  const at = (y: number) => n(x + Math.sin(y / 55 + turn) * 6)
  let stem = `M${at(0)} 0`
  let parts = ''
  for (let y = 12; y <= long; y += 12) stem += `L${at(y)} ${y}`
  for (let y = 16, i = turn; y < long; y += 22, i++) {
    const out = i % 2 ? 1 : -1
    parts += `<path class="${i % 3 ? 'one' : 'two'}" d="M${at(y)} ${y}q${out * 4} -10 ${out * 17} -7q${out * -3} 12 ${out * -17} 7z"/>`
    if (i % 7 === 3) parts += `<g transform="translate(${at(y + 10)} ${y + 10})">${[0, 72, 144, 216, 288].map(a => `<ellipse class="bloom" cy="-4.5" rx="2.6" ry="4.2" transform="rotate(${a})"/>`).join('')}<circle class="heart" r="2.4"/></g>`
  }
  return `<path class="stem" d="${stem}"/>${parts}`
}

/** A side of the window. It keeps to the edge and is as narrow as the window is short, so it never reaches the words. */
const side = (left: boolean): string => {
  const vines = [vine(5, 1000, 0), vine(22, 620, 2), vine(38, 270, 4)]
  const falling = [0, 1, 2, 3, 4].map(i => `<path class="drop one" style="animation-delay:${i * 90}ms" d="M${12 + i * 7} ${90 + i * 150}q5 -11 19 -7q-4 13 -19 7z"/>`).join('')
  const body = `${vines.map((v, i) => `<g class="v" style="animation-delay:${i * 180}ms"><g class="s" style="animation-delay:-${i * 2}s">${v}</g></g>`).join('')}${falling}`
  return `<svg width="100%" height="100%" viewBox="0 0 64 1000" preserveAspectRatio="${left ? 'xMinYMin' : 'xMaxYMin'} meet">${left ? body : `<g transform="matrix(-1 0 0 1 64 0)">${body}</g>`}</svg>`
}

const ARRIVE = '.v{animation:down 1.8s cubic-bezier(.2,.8,.3,1) backwards}.s{transform-origin:32px 0;animation:sway 7s ease-in-out infinite alternate}.drop{opacity:0}@keyframes down{from{transform:translateY(-1040px)}}@keyframes sway{from{transform:rotate(-.5deg)}to{transform:rotate(.5deg)}}'
const LEAVE = '.v{animation:up 1.4s cubic-bezier(.5,0,.8,.4) forwards}.drop{animation:fall 1.4s ease-in both}@keyframes up{to{transform:translateY(-1040px);opacity:.2}}@keyframes fall{from{opacity:1}to{transform:translate(18px,300px);opacity:0}}'

const drawn = new Map<boolean, string>()
export const backdrop = (leaving: boolean): string => {
  const kept = drawn.get(leaving)
  if (kept) return kept
  const made = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%"><style>${tone(SHADES.dark)}@media (prefers-color-scheme:light){${tone(SHADES.light)}}${leaving ? LEAVE : ARRIVE}</style><rect class="page" width="100%" height="100%"/>${side(true)}${side(false)}</svg>`
  drawn.set(leaving, made)
  return made
}
