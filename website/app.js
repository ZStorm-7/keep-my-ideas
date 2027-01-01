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
