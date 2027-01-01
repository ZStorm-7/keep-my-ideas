// Draws words and shapes as one picture, so that the panel can have its own type in every app, with nothing to install.
import { GLYPHS } from './glyphs'

/** serif for headings and numbers, sans for text, bold for what matters. */
export type Face = 'serif' | 'sans' | 'bold'
const KEY = { serif: 'y', sans: 's', bold: 'b' } as const
const EM = 400

export const C = {
  ground: '#f3f5e9',
  card: '#fffef8',
  ink: '#22301f',
  soft: '#4f5c49',
  line: '#d9dec9',
  green: '#35602f',
  dark: '#264a22',
  mint: '#cfe0bd',
  pink: '#f2d2c8',
  butter: '#f6e6b0',
  sky: '#cddfe2',
  peach: '#f4d9b8',
  lime: '#dfe8ae',
  stone: '#e2e6d3',
  sage: '#b9c8a3',
  clay: '#b4643a',
  warn: '#8a3b12',
}

const known = (face: Face, text: string): boolean => [...text].every(c => GLYPHS[KEY[face]][c] !== undefined)
/** Letters the fonts do not have (other scripts, emoji) are set in the system's own font, at about this width. */
const guess = (c: string): number => ((c.codePointAt(0) ?? 0) > 0x2e80 ? 1.05 : 0.56)

export const measure = (face: Face, size: number, text: string): number =>
  [...text].reduce((sum, c) => sum + (GLYPHS[KEY[face]][c] ? (GLYPHS[KEY[face]][c]![0] / EM) * size : guess(c) * size), 0)

const cut = (face: Face, size: number, text: string, width: number): string => {
  if (measure(face, size, text) <= width) return text
  let out = [...text]
  while (out.length > 1 && measure(face, size, `${out.join('').trimEnd()}…`) > width) out = out.slice(0, -1)

  return `${out.join('').trimEnd()}…`
}

/** Breaks text into lines that fit. What is over the last line ends in an ellipsis. */
export const wrap = (face: Face, size: number, text: string, width: number, most = 99): string[] => {
  const lines: string[] = []
  let line = ''
  const words = text.trim().split(/\s+/)
  for (let i = 0; i < words.length; i++) {
    const next = line === '' ? words[i]! : `${line} ${words[i]}`
    if (line !== '' && measure(face, size, next) > width) {
      if (lines.length === most - 1) return [...lines, cut(face, size, [line, ...words.slice(i)].join(' '), width)]
      lines.push(line)
      line = words[i]!
    } else line = next
  }

  return [...lines, cut(face, size, line, width)]
}

const plain = (text: string): string => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const n = (v: number): string => `${Math.round(v * 10) / 10}`

/** Every motion the pictures use. A picture that changes is drawn afresh, so what moves once must be what just changed;
 *  the rest only breathes. */
const MOTION = `.m{transform-box:fill-box;transform-origin:center}
.grow{transform-origin:0 50%;animation:grow .8s cubic-bezier(.2,.9,.25,1) both}.pop{animation:pop .6s cubic-bezier(.2,1.7,.4,1) both}.slide{animation:slide .45s cubic-bezier(.2,.9,.25,1) both}
.line{stroke-dasharray:1;animation:line .6s .15s ease-out both}.shake{animation:shake .5s ease-in-out both}.sway{transform-origin:50% 100%;animation:sway 5s ease-in-out infinite}.late{animation-delay:-1.9s}.later{animation-delay:-3.4s}
.hang{transform-origin:50% 0;animation:sway 4.4s ease-in-out infinite}
.wave{transform-origin:0 50%;animation:wave 2.6s ease-in-out infinite}.spin{animation:spin 26s linear infinite}.slow{animation-duration:120s}.pulse{animation:pulse 2s ease-in-out infinite}.ring{animation:ring 2s ease-out infinite}
.march{animation:march 1.5s linear infinite}.drift{animation:drift 46s ease-in-out infinite alternate}.fly{animation:fly 17s ease-in-out infinite}.flap{animation:flap .3s ease-in-out infinite alternate}.hum{animation:hum 14s linear infinite}
@keyframes grow{from{transform:scaleX(.8)}}@keyframes pop{from{transform:scale(.2)}}@keyframes slide{from{transform:translateX(12px);opacity:.2}}@keyframes line{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}@keyframes shake{25%{transform:translateX(-3px)}50%{transform:translateX(3px)}75%{transform:translateX(-2px)}}
@keyframes sway{50%{transform:rotate(3.5deg)}}@keyframes wave{50%{transform:skewY(-7deg) scaleX(.94)}}@keyframes spin{to{transform:rotate(360deg)}}@keyframes pulse{50%{opacity:.4}}@keyframes ring{from{transform:scale(1);opacity:.7}to{transform:scale(1.9);opacity:0}}@keyframes march{to{stroke-dashoffset:-9.1}}@keyframes drift{to{transform:translateX(46px)}}
@keyframes fly{0%{transform:translate(0,0)}20%{transform:translate(60px,-22px) rotate(12deg)}45%{transform:translate(130px,10px) rotate(-8deg)}70%{transform:translate(70px,-30px) rotate(10deg)}100%{transform:translate(0,0)}}@keyframes flap{to{transform:scaleX(.3)}}@keyframes hum{0%{transform:translate(0,0)}25%{transform:translate(25%,-9px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`

export class Sheet {
  private used = new Map<string, string>()
  private parts: string[] = []
  constructor(readonly width: number) {}

  add(markup: string): this {
    this.parts.push(markup)

    return this
  }

  box(x: number, y: number, w: number, h: number, fill: string, r = 18, more = ''): this {
    return this.add(`<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${Math.min(r, w / 2, h / 2)}" fill="${fill}"${more}/>`)
  }

  /** One line of words; `y` is the line they stand on. */
  text(words: string, x: number, y: number, { face = 'sans', size = 14, fill = C.ink, align = 'left', fit }: { face?: Face; size?: number; fill?: string; align?: 'left' | 'right' | 'center'; fit?: number } = {}): this {
    const said = fit === undefined ? words : cut(face, size, words, fit)
    if (said === '') return this
    const long = measure(face, size, said)
    const from = align === 'right' ? x - long : align === 'center' ? x - long / 2 : x
    if (!known(face, said)) {
      return this.add(`<text x="${n(from)}" y="${n(y)}" font-family="${face === 'serif' ? 'Georgia,serif' : 'system-ui,sans-serif'}" font-size="${size}"${face === 'sans' ? '' : ' font-weight="700"'} fill="${fill}" textLength="${n(long)}" lengthAdjust="spacingAndGlyphs">${plain(said)}</text>`)
    }
    let at = 0
    const letters = [...said].map(c => {
      const [wide, shape] = GLYPHS[KEY[face]][c]!
      const id = `${KEY[face]}${c.codePointAt(0)}`
      if (shape !== '') this.used.set(id, shape)
      const here = at
      at += wide

      return shape === '' ? '' : `<use href="#${id}" x="${here}"/>`
    })

    return this.add(`<g fill="${fill}" transform="translate(${n(from)} ${n(y)}) scale(${Math.round((size / EM) * 1e5) / 1e5})">${letters.join('')}</g>`)
  }

  /** Lines of words, and the height they took. */
  lines(words: string, x: number, y: number, width: number, { face = 'sans', size = 14, fill = C.ink, most = 99, lead = 1.35 }: { face?: Face; size?: number; fill?: string; most?: number; lead?: number } = {}): number {
    const all = wrap(face, size, words, width, most)
    all.forEach((line, i) => this.text(line, x, y + i * size * lead, { face, size, fill }))

    return all.length * size * lead
  }

  done(height: number): string {
    const letters = [...this.used].map(([id, shape]) => `<path id="${id}" d="${shape}"/>`).join('')

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(this.width)}" height="${n(height)}" viewBox="0 0 ${n(this.width)} ${n(height)}" preserveAspectRatio="none">${this.parts.some(p => p.includes('class="m ')) ? `<style>${MOTION}</style>` : ''}<defs>${letters}</defs>${this.parts.join('')}</svg>`
  }
}
