'use strict'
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
tidy.addEventListener('click', () => {
  show(true, '3 ideas changed: Monday became Friday, and Ads and Offline mode swapped places. You did not ask for that.')
  restore.focus()
})
restore.addEventListener('click', () => {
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
}, 3200)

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
choose(tabs[0])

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
  document.querySelectorAll('.cards article, section h2, .shot, .window').forEach(node => {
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
