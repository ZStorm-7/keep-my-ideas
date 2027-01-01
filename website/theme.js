'use strict'
// Runs before the page is drawn, so a chosen look never flashes the other one first.
try {
  const chosen = localStorage.getItem('theme')
  if (chosen === 'light' || chosen === 'dark') document.documentElement.dataset.theme = chosen
} catch {
  // No storage: the page follows the system.
}
