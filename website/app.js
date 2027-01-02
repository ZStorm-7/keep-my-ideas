'use strict'
// Both pages share this file, so each part first checks that its piece is there.
const demo = document.getElementById('demo')
const status = document.getElementById('status')
const tidy = document.getElementById('tidy')
const restore = document.getElementById('restore')

function show(changed, words) {
  for (const span of demo.querySelectorAll('[data-a]')) span.textContent = changed ? span.dataset.b : span.dataset.a
  demo.classList.toggle('changed', changed)
  demo.classList.toggle('restored', !changed)
  status.textContent = words
  tidy.disabled = changed
  restore.disabled = !changed
}
tidy?.addEventListener('click', () => {
  show(true, '3 ideas changed: Monday became Friday, and Ads and Offline mode swapped places. You did not ask for that.')
  restore.focus()
})
restore?.addEventListener('click', () => {
  show(false, 'Your file is back, exactly as you wrote it.')
  tidy.focus()
})

for (const button of document.querySelectorAll('[data-copy]')) {
  const words = button.textContent
  button.addEventListener('click', async () => {
    const source = document.getElementById(button.dataset.copy)
    try {
      await navigator.clipboard.writeText(source.textContent)
      button.textContent = 'Copied'
    } catch {
      getSelection().selectAllChildren(source)
      button.textContent = 'Selected, now copy it'
    }
    setTimeout(() => (button.textContent = words), 2000)
  })
}

if (document.getElementById('stage')) {
// ---------- the strip that shows what it does, one state at a time ----------
const stage = document.getElementById('stage')
const scenes = [...stage.querySelectorAll('.scene article')]
const picks = [...stage.querySelectorAll('.dots button:not(.pause)')]
const pause = document.getElementById('pause')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
let at = 0
let held = false

function turn(to) {
  at = (to + scenes.length) % scenes.length
  scenes.forEach((scene, i) => scene.classList.toggle('on', i === at))
  picks.forEach((pick, i) => pick.setAttribute('aria-pressed', i === at))
  document.getElementById('say').textContent = scenes[at].dataset.say
}
picks.forEach((pick, i) => pick.addEventListener('click', () => {
  turn(i)
  hold(true)
}))
function hold(on) {
  held = on
  pause.setAttribute('aria-pressed', on)
  pause.textContent = on ? 'Play' : 'Pause'
}
pause.addEventListener('click', () => hold(!held))
setInterval(() => {
  if (!held && !calm.matches && !stage.matches(':hover, :focus-within')) turn(at + 1)
}, 6000)
}

// ---------- command groups ----------
const tabs = [...document.querySelectorAll('[role="tab"]')]
function choose(tab) {
  for (const one of tabs) {
    const on = one === tab
    one.setAttribute('aria-selected', on)
    one.tabIndex = on ? 0 : -1
    document.getElementById(one.getAttribute('aria-controls')).classList.toggle('on', on)
  }
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => choose(tab))
  tab.addEventListener('keydown', e => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = tabs[(i + step + tabs.length) % tabs.length]
    choose(next)
    next.focus()
  })
})
if (tabs.length) choose(tabs.find(t => t.id === `tab-${location.hash.slice(1)}`) || tabs[0])

// ---------- cards come up as they are reached ----------
if ('IntersectionObserver' in window) {
  const watch = new IntersectionObserver(found => {
    for (const one of found) {
      if (!one.isIntersecting) continue
      one.target.classList.add('seen')
      watch.unobserve(one.target)
    }
  })
  document.documentElement.classList.add('js')
  document.querySelectorAll('.cards article').forEach(node => {
    node.classList.add('reveal')
    watch.observe(node)
  })
}

// ---------- light and dark ----------
const mode = document.getElementById('mode')
const system = matchMedia('(prefers-color-scheme: dark)')
const dark = () => (document.documentElement.dataset.theme || (system.matches ? 'dark' : 'light')) === 'dark'
function label() {
  mode.textContent = dark() ? 'Light' : 'Dark'
  mode.setAttribute('aria-label', `Switch to ${dark() ? 'light' : 'dark'} mode`)
  mode.removeAttribute('aria-pressed')
}
mode.addEventListener('click', () => {
  document.documentElement.dataset.theme = dark() ? 'light' : 'dark'
  try {
    localStorage.setItem('theme', document.documentElement.dataset.theme)
  } catch {
    // The choice then lasts until the page is closed.
  }
  label()
})
system.addEventListener('change', label)
label()

// ---------- the command for the computer you are on ----------
const command = document.getElementById('os-cmd')
if (command) {
  const platform = navigator.userAgentData?.platform || navigator.platform || ''
  let windows = /win/i.test(platform)
  const show = () => {
    command.textContent = windows ? command.dataset.win : command.dataset.mac
    document.getElementById('os-name').textContent = windows ? 'Windows (beta), in PowerShell' : 'Mac, in Terminal'
    document.getElementById('os-swap').textContent = windows ? 'On a Mac?' : 'On Windows?'
  }
  document.getElementById('os-swap').addEventListener('click', () => {
    windows = !windows
    show()
  })
  show()
}

// ---------- the recording plays only while you can see it, and never if you asked for less motion ----------
const film = document.getElementById('film')
if (film && 'IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  new IntersectionObserver(([seen]) => (seen.isIntersecting ? film.play().catch(() => {}) : film.pause()), { threshold: 0.5 }).observe(film)
}
