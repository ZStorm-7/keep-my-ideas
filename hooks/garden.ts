// The panel's garden: each protected file is a potted plant, and a file with a
// change waiting turns amber and droops. Motion is CSS inside the picture, and
// every part rests in its finished place when motion is turned off.

export type Plant = { name: string; changed: boolean }

const DEEP = '#1f4d33'
const LEAF = '#3f7d55'
const SAGE = '#9dbb93'
const MINT = '#cfe0c4'
const AMBER = '#c98a2b'

const escape = (text: string): string =>
  text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)

const n = (value: number): string => value.toFixed(1)

/** One pointed leaf with a midrib, growing from x,y at the given angle. */
const leaf = (x: number, y: number, angle: number, long: number, fill: string, opacity = 1): string => {
  const w = long * 0.3

  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(angle)})" opacity="${opacity}"><path d="M0 0C${n(long * 0.25)} ${n(-w)} ${n(long * 0.75)} ${n(-w)} ${n(long)} 0C${n(long * 0.75)} ${n(w)} ${n(long * 0.25)} ${n(w)} 0 0Z" fill="${fill}"/><path d="M1 0H${n(long * 0.82)}" stroke="#eef4e8" stroke-width="0.7" opacity="0.7"/></g>`
}

/** A tall stem with leaves in pairs, for the two sides of the picture. */
const frond = (x: number, base: number, lean: number, tall: number, fill: string, opacity: number, delay: number): string => {
  const tipX = x + lean
  const tipY = base - tall
  const pairs = [0.22, 0.44, 0.66, 0.85].map((t, i) => {
    const px = x + lean * t * t
    const py = base - tall * t
    const long = 30 - i * 4

    return leaf(px, py, -150 + lean * 0.3, long, fill) + leaf(px, py, -30 + lean * 0.3, long, fill)
  })

  return `<g class="sway" style="transform-origin:${x}px ${base}px;animation-delay:-${delay}s" opacity="${opacity}"><path d="M${x} ${base}Q${x} ${n(base - tall * 0.6)} ${n(tipX)} ${n(tipY)}" fill="none" stroke="${fill}" stroke-width="1.6"/>${pairs.join('')}${leaf(tipX, tipY, -90 + lean * 0.6, 18, fill)}</g>`
}

const pot = (plant: Plant, x: number, i: number): string => {
  const green = plant.changed ? AMBER : LEAF
  const dark = plant.changed ? '#9a6316' : DEEP
  // a healthy plant stands up; one with a change waiting hangs its leaves
  const crown = plant.changed
    ? leaf(x, 150, 150, 19, green) + leaf(x, 146, 25, 19, green) + leaf(x + 1, 143, 70, 14, dark)
    : leaf(x, 152, -155, 19, green) + leaf(x, 148, -25, 19, green) + leaf(x, 143, -112, 18, dark) + leaf(x, 143, -62, 18, green)
  const label = plant.name.length > 11 ? `${plant.name.slice(0, 10)}…` : plant.name

  return `<g class="grow" style="transform-origin:${x}px 172px;animation-delay:${n(0.15 + i * 0.12)}s"><g class="${plant.changed ? 'shake' : 'sway'}" style="transform-origin:${x}px 162px;animation-delay:-${i * 1.3}s"><path d="M${x} 162V142" stroke="${dark}" stroke-width="1.6"/>${crown}</g><path d="M${x - 14} 162h28l-4 17a3 3 0 0 1-3 2h-14a3 3 0 0 1-3-2z" fill="#c98f6b"/><rect x="${x - 16}" y="159" width="32" height="5" rx="2.5" fill="#b77b57"/></g><text x="${x}" y="196" text-anchor="middle" class="ui" font-size="10.5" font-weight="600" fill="${plant.changed ? '#7a4706' : '#24362a'}">${escape(label)}</text>`
}

const butterfly = `<g class="fly"><g transform="translate(62 128)"><g class="wing"><path d="M0 0C-4 -11 -15 -11 -13 -3C-12 2 -5 2 0 0C-6 2 -10 9 -5 10C-2 10 0 5 0 0Z" fill="#e8a54b"/><path d="M0 0C4 -11 15 -11 13 -3C12 2 5 2 0 0C6 2 10 9 5 10C2 10 0 5 0 0Z" fill="#f0bb6a"/></g><path d="M0 -4V7" stroke="#4a3418" stroke-width="1.4" stroke-linecap="round"/></g></g>`

export const gardenSvg = (plants: Plant[]): string => {
  const shown = [...plants].sort((a, b) => Number(b.changed) - Number(a.changed)).slice(0, 4)
  const extra = plants.length - shown.length
  const step = 78
  const first = 180 - ((shown.length - 1) * step) / 2
  const pots = shown.length
    ? shown.map((plant, i) => pot(plant, first + i * step, i)).join('')
    : `<g class="grow" style="transform-origin:180px 172px"><path d="M180 162v-9" stroke="${LEAF}" stroke-width="1.6"/>${leaf(180, 154, -150, 11, SAGE)}${leaf(180, 154, -30, 11, SAGE)}<path d="M166 162h28l-4 17a3 3 0 0 1-3 2h-14a3 3 0 0 1-3-2z" fill="#c98f6b"/></g><text x="180" y="196" text-anchor="middle" class="ui" font-size="10" fill="#4c5f51">nothing planted yet</text>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="720" height="416" viewBox="0 0 360 208">
<style>
.serif{font-family:'Iowan Old Style','Palatino Linotype',Palatino,Georgia,serif}
.ui{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
.sway{animation:sway 7s ease-in-out infinite alternate}
.grow{animation:grow .9s cubic-bezier(.2,1.4,.4,1) both}
.rise{animation:rise .7s cubic-bezier(.16,1,.3,1) both}
.shake{animation:shake 3.2s ease-in-out infinite}
.fly{animation:fly 14s ease-in-out infinite alternate}
.wing{animation:flap .5s ease-in-out infinite alternate}
.fall{animation:fall 11s linear infinite}
@keyframes rise{from{transform:translateY(12px);opacity:0}to{transform:translateY(0);opacity:1}}
@keyframes shake{0%,82%,100%{transform:rotate(0)}86%{transform:rotate(-6deg)}90%{transform:rotate(5deg)}95%{transform:rotate(-3deg)}}
@keyframes fly{0%{transform:translate(0,0)}35%{transform:translate(54px,-22px)}70%{transform:translate(182px,8px)}100%{transform:translate(236px,-18px)}}
@keyframes flap{from{transform:scaleX(1)}to{transform:scaleX(.25)}}
@keyframes fall{0%{transform:translate(0,-20px) rotate(0);opacity:0}12%{opacity:.8}85%{opacity:.6}100%{transform:translate(-34px,170px) rotate(260deg);opacity:0}}
.halo{animation:breathe 9s ease-in-out infinite alternate;transform-origin:180px 70px}
.mote{animation:drift 8s ease-in-out infinite alternate}
@keyframes sway{from{transform:rotate(-2.2deg)}to{transform:rotate(2.2deg)}}
@keyframes grow{from{transform:scale(.55)}to{transform:scale(1)}}
@keyframes breathe{from{transform:scale(.94);opacity:.75}to{transform:scale(1.06);opacity:1}}
@keyframes drift{from{transform:translateY(5px);opacity:.25}to{transform:translateY(-7px);opacity:.9}}
@media (prefers-reduced-motion:reduce){.sway,.grow,.halo,.mote,.rise,.shake,.fly,.wing,.fall{animation:none}.fall,.fly{display:none}}
</style>
<defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e4eedc"/><stop offset="1" stop-color="#f6f8ee"/></linearGradient><radialGradient id="glow"><stop offset="0" stop-color="#fffef2"/><stop offset=".55" stop-color="#fdfbe4" stop-opacity=".8"/><stop offset="1" stop-color="#fdfbe4" stop-opacity="0"/></radialGradient></defs>
<rect width="360" height="208" rx="18" fill="url(#sky)"/>
<circle class="halo" cx="180" cy="70" r="112" fill="url(#glow)"/>
<circle cx="180" cy="72" r="78" fill="none" stroke="#ffffff" stroke-width="1" opacity=".8"/>
${frond(20, 208, 20, 150, MINT, 1, 2)}${frond(34, 208, -6, 104, SAGE, 0.85, 4)}${frond(340, 208, -20, 158, MINT, 1, 5)}${frond(326, 208, 8, 98, SAGE, 0.85, 1)}
<g fill="${SAGE}"><circle class="mote" cx="76" cy="44" r="2"/><circle class="mote" style="animation-delay:-3s" cx="286" cy="62" r="2.4"/><circle class="mote" style="animation-delay:-5s" cx="254" cy="28" r="1.6"/><circle class="mote" style="animation-delay:-6s" cx="112" cy="112" r="1.6"/></g>
<text x="180" y="34" text-anchor="middle" class="ui rise" font-size="10.5" font-weight="600" letter-spacing="2" fill="#34463a">YOUR IDEA GARDEN</text>
<g class="rise" style="animation-delay:.1s"><text x="180" y="70" text-anchor="middle" class="serif" font-size="31" font-weight="700" fill="#0f2317">Your ideas,</text></g>
<g class="rise" style="animation-delay:.25s"><text x="180" y="104" text-anchor="middle" class="serif" font-size="31" font-weight="700" fill="${DEEP}">still yours.</text></g>
<path d="M58 182H302" stroke="#b9cbae" stroke-width="1" stroke-linecap="round"/>
${pots}
<g class="fall" style="transform-origin:262px 40px">${leaf(262, 40, 30, 11, SAGE)}</g>
${shown.some(plant => plant.changed) ? '' : butterfly}
${extra > 0 ? `<text x="180" y="207" text-anchor="middle" class="ui" font-size="10" fill="#4c5f51">+${extra}</text>` : ''}
</svg>`
}

/** A quiet vine to close the panel. */
export const vineSvg = (): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="52" viewBox="0 0 320 26"><path d="M40 13C80 3 120 23 160 13S240 3 280 13" fill="none" stroke="${SAGE}" stroke-width="1.2" stroke-linecap="round" stroke-dasharray="260" style="animation:draw 1.6s ease-out both"/><style>@keyframes draw{from{stroke-dashoffset:260}to{stroke-dashoffset:0}}@media (prefers-reduced-motion:reduce){path{animation:none!important}}</style>${[66, 104, 142, 178, 216, 254]
    .map((x, i) => leaf(x, i % 2 ? 16 : 10, i % 2 ? 40 : -40, 13, i % 3 ? SAGE : LEAF, 0.85))
    .join('')}</svg>`

/** The mark beside the review heading: a tick that draws itself, or a leaf that pulses until answered. */
export const badgeSvg = (needs: boolean): string => {
  const mark = needs
    ? `<circle class="ring" cx="22" cy="22" r="15" fill="none" stroke="${AMBER}" stroke-width="2"/><circle cx="22" cy="22" r="15" fill="#fbeac8"/>${leaf(13, 31, -45, 25, AMBER)}`
    : `<circle class="pop" cx="22" cy="22" r="18" fill="#dcebd0"/><path class="tick" d="M13 23l6 6 12-13" fill="none" stroke="${DEEP}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="30"/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44"><style>.ring{transform-origin:22px 22px;animation:ring 1.8s ease-out infinite}.pop{transform-origin:22px 22px;animation:pop .4s cubic-bezier(.2,1.6,.4,1) both}.tick{animation:tick .5s .25s ease-out both}@keyframes ring{from{transform:scale(1);opacity:.9}to{transform:scale(1.45);opacity:0}}@keyframes pop{from{transform:scale(.3)}to{transform:scale(1)}}@keyframes tick{from{stroke-dashoffset:30}to{stroke-dashoffset:0}}@media (prefers-reduced-motion:reduce){.ring,.pop,.tick{animation:none}}</style>${mark}</svg>`
}

const plain = (text: string): string => text.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

/** This chat as one vine: a leaf for each recent step, and a tip that shows how it is doing. Grows from left to right. */
export const chatSvg = ({ project, marks, mood }: { project: string; marks: string; mood: string }): string => {
  const steps = marks.slice(-24).split('').filter(Boolean)
  const at = (i: number) => ({ x: 34 + i * 17.5, y: 70 + Math.sin(i / 2.2) * 9 })
  const end = at(steps.length)
  const stem = Array.from({ length: steps.length + 1 }, (_, i) => `${i === 0 ? 'M' : 'L'}${at(i).x.toFixed(1)} ${at(i).y.toFixed(1)}`).join(' ')
  const leaf = (mark: string, i: number): string => {
    const { x, y } = at(i)
    const up = i % 2 === 0 ? -1 : 1
    const color = mark === 'x' ? '#a9683c' : mark === '-' ? '#a9b8a6' : i % 3 === 0 ? '#5fa97a' : '#3f8a5c'

    return `<path class="leaf" style="animation-delay:${(i * 0.03).toFixed(2)}s" fill="${color}" d="M${x.toFixed(1)} ${y.toFixed(1)}q${6} ${up * 17} 17 ${up * 16}q-1 ${up * -15} -17 ${up * -16}z"/>`
  }
  const tip =
    mood === 'needs'
      ? '<circle class="glow" r="17" fill="#f1b54a" opacity=".3"/><path fill="#eaa632" d="M0-12C11-8 11 7 0 12C-11 7-11-8 0-12z"/>'
      : mood === 'stuck'
        ? '<path fill="#a9683c" d="M0 0q-4 16 7 22q7-14-7-22zM0 0q14 4 20 16q-15 1-20-16z"/>'
        : mood === 'ready'
          ? `${[0, 72, 144, 216, 288].map(a => `<ellipse cy="-9" rx="6" ry="9" fill="#f3a9c2" transform="rotate(${a})"/>`).join('')}<circle r="5" fill="#eaa632"/>`
          : '<path fill="none" stroke="#3f8a5c" stroke-width="3" stroke-linecap="round" d="M0 0q16-2 15 9q-3 9-10 4"/><path class="bud" fill="#5fa97a" d="M0 0q-2-16 9-19q5 13-9 19z"/>'

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 112" width="500"><style>.leaf{animation:in .5s cubic-bezier(.2,1.6,.4,1) both;transform-box:fill-box;transform-origin:center}.tip{animation:sway 4s ease-in-out infinite;transform-box:fill-box;transform-origin:left center}.glow{animation:glow 2s ease-in-out infinite;transform-box:fill-box;transform-origin:center}@keyframes in{from{opacity:.2;transform:scale(.3)}}@keyframes sway{50%{transform:rotate(7deg)}}@keyframes glow{50%{opacity:.1;transform:scale(1.35)}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#dcefdb"/><stop offset="1" stop-color="#f7fbf1"/></linearGradient></defs><rect width="500" height="112" rx="16" fill="url(#g)"/><path d="M0 92Q120 74 250 88T500 82V96Q500 112 484 112H16Q0 112 0 96z" fill="#c9e2c0"/><text x="20" y="27" font-family="system-ui,sans-serif" font-size="15" font-weight="650" fill="#173a26">${plain(project.slice(0, 44))}</text><path d="${stem}" fill="none" stroke="#3f8a5c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${steps.map(leaf).join('')}<g transform="translate(${end.x.toFixed(1)} ${end.y.toFixed(1)})"><g class="tip">${tip}</g></g></svg>`
}
