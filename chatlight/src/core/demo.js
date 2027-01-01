'use strict'
// Made-up chats, so the strip can be shown and tried without any real ones.
let started = 0 // the made-up history stays put between looks

function demo(now) {
  started = started || now
  const chat = (id, source, project, title, state, why, extra = {}) => ({
    id, source, project, title, state, why, cwd: '', asked: title, model: source === 'claude' ? 'claude' : 'codex', tool: source === 'claude' ? 'Claude' : source === 'codex' ? 'Codex' : 'Gemini', resume: `${source} --resume ${id}`,
    quietMs: 20_000, tookMs: 240_000, turn: 1, steps: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], worked: 12, failed: 0, lastWorked: 'Read app.js', lastError: '', tokens: 42_000, context: 90_000, ...extra,
  })
  const chats = [
    chat('a', 'claude', 'shop-app', 'Fix the checkout button', 'needs-you', 'It asked you a question', { quietMs: 190_000 }),
    chat('b', 'claude', 'website', 'Deploy the new landing page', 'stuck', '3 steps failed in a row', { failed: 4, lastError: 'Bash: npm run deploy', steps: [1, 1, 1, 1, 1, 0, 1, 0, 0, 0] }),
    chat('c', 'claude', 'keep-my-ideas', 'Make the boxes better', 'working', 'Bash: Run the panel tests'),
    chat('d', 'codex', 'game', 'Add a second level', 'working', 'Thinking'),
    chat('f', 'gemini', 'docs', 'Rewrite the setup guide', 'working', 'Edit setup.md', { worked: 21 }),
    chat('g', 'claude', 'api', 'Add rate limits', 'done', 'Finished replying', { quietMs: 240_000, worked: 30 }),
    chat('h', 'codex', 'photos', 'Speed up the gallery', 'done', 'Finished replying', { quietMs: 420_000, worked: 17 }),
    chat('e', 'claude', 'notes', 'Sort the reading list', 'done', 'Finished replying', { quietMs: 600_000 }),
  ]
  return {
    at: now, chats, tokensToday: 210_000,
    clashes: [{ file: 'cart.ts', chats: ['Fix the checkout button', 'Deploy the new landing page'] }],
    hours: [0, 0, 0, 0, 0, 0, 0, 0, 4, 18, 30, 22, 9, 27, 41, 33, 19, 7, 0, 0, 0, 0, 0, 0].map(n => n * 1000),
    byProject: [{ project: 'shop-app', tokens: 92_000 }, { project: 'website', tokens: 61_000 }, { project: 'keep-my-ideas', tokens: 38_000 }, { project: 'game', tokens: 19_000 }],
    counts: { needsYou: 1, stuck: 1, working: 3, done: 3 },
    feed: [
      { at: started - 120_000, kind: 'needs-you', title: 'shop-app needs you', body: 'It asked you a question' },
      { at: started - 900_000, kind: 'done', title: 'notes finished', body: 'Sort the reading list' },
      { at: started - 2_400_000, kind: 'limit', title: 'Claude weekly limit', body: '80% used' },
    ],
    limits: [
      { tool: 'Claude', name: '5-hour', percent: 46, resetsAt: now + 7_500_000, fillsInMs: 0 },
      { tool: 'Claude', name: 'Weekly', percent: 83, resetsAt: now + 300_000_000, fillsInMs: 14_400_000 },
      { tool: 'Codex', name: 'Weekly', percent: 30, resetsAt: now + 450_000_000, fillsInMs: 0 },
    ],
  }
}

function demoWeek(now) {
  const tokens = [120, 340, 90, 410, 260, 30, 210].map(n => n * 1000)
  const days = tokens.map((t, i) => {
    const d = new Date(now)
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - 6 + i)
    return { at: d.getTime(), tokens: t, worked: t / 2500, failed: t / 40000, chats: 2 + (i % 4) }
  })
  return { days, tokens: 1_460_000, before: 1_230_000, chats: 17, worked: 584, failed: 36, top: 'shop-app', busiest: days[3].at }
}

module.exports = { demo, demoWeek }
