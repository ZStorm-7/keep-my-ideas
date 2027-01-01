import { expect, mock, test } from 'claude-code/testing'

import { holder, EMPTY, describe, goalsFrom, grouped, redact, short, storyFrom, wordDiff } from '../hooks/panel'
import { measure, wrap } from '../hooks/ink'
import * as sheet from '../hooks/sheet'
import { backdrop, SHADES } from '../hooks/look'

const PANE = {
  plugin: 'keep-my-ideas',
  component: 'Pane',
  requestId: 'skill-receipt',
  props: {
    title: 'Keep My Ideas',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const USED = { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

/** Stands in for the engine and for kmi.py. */
function engine(on: any, past: object[] = [], held = '', over: { app?: (argv: string[]) => number } = {}) {
  const state = {
    clock: null as any,
    ran: [] as string[][],
    toasts: [] as string[],
    opened: 0,
    closed: 0,
    seats: [] as string[],
    ids: [] as string[],
    changes: [{ id: 'abc123', file: 'ideas.md', before: '- Monday videos', after: '- Friday videos' }] as object[],
  }
  state.clock = mock.clock(on)
  on('command.register', () => ({ value: { command: 'ideas-panel' } }))
  on('ui.open', (_: unknown, e: any) => {
    state.opened++
    state.seats.push(e.placement ?? 'side')
    state.ids.push(e.id)
    return { value: held ? { isPlaced: false, reason: held } : { isPlaced: true } }
  })
  on('ui.close', () => {
    state.closed++
    return { value: undefined }
  })
  on('ui.toast', (_: unknown, e: any) => {
    state.toasts.push(String(e.text))
    return { value: undefined }
  })
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.measure', (_: unknown, e: any) => ({ changed: e.changed }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: {}, rateLimits: [{ kind: 'seven_day', percentUsed: 93 }], cost: { usd: 0.08 } },
  }))
  on('session.messages', () => ({
    value: [
      {
        role: 'assistant',
        text: '',
        toolUses: [
          { tool_use_id: 't1', tool: 'TaskCreate', input: {}, result: { task: { id: '1', subject: 'Fix the live site' } } },
          { tool_use_id: 't2', tool: 'TaskUpdate', input: { taskId: '1', status: 'completed' } },
        ],
      },
    ],
  }))
  on('agent.list', () => ({
    value: [
      { id: 'a1', type: 'Explore', description: 'read notes', label: 'reading ideas.md', status: 'running', taskStatus: 'running', startTime: 0, tokenCount: 2000, model: 'model-b' },
      { id: 'a2', type: 'Test', description: 'run tests', label: 'run tests', status: 'idle', taskStatus: 'failed', startTime: 0, tokenCount: 10, model: 'model-b' },
    ],
  }))
  on('process.run', (_: unknown, e: any) => {
    const argv: string[] = [...e.argv]
    state.ran.push(argv)
    if (over.app && argv[0] === 'sh') return { value: { exitCode: over.app(argv), stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    if (argv.includes('history')) {
      return { value: { exitCode: 0, stdout: JSON.stringify(past), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (argv.some(a => a.endsWith('codex.py'))) {
      const made = { sessions: 1, models: { 'model-x': { input: 1400, output: 10, cacheRead: 100, cacheWrite: 0 } }, limits: [] }
      return { value: { exitCode: 0, stdout: JSON.stringify(made), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (argv.some(a => a.endsWith('shot.py'))) {
      const made = argv.includes('take') ? { path: `/work/${argv.at(-1)}.png` } : { page: '/work/compare.html', same: false }
      return { value: { exitCode: 0, stdout: JSON.stringify(made), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    if (argv.includes('restore') || argv.includes('keep')) state.changes = []
    const stdout = JSON.stringify({ protected: ['ideas.md'], changes: state.changes })
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('skill.prompt', (_: unknown, e: any) => ({ text: e.text }))
  on('tool.call', (_: unknown, e: any) =>
    e.command === 'keep abc'
      ? { result: {}, isError: true, text: "The user doesn't want to proceed with this tool use. The tool use was rejected." }
      : e.command === 'npm test'
        ? { result: {}, isError: true }
        : { result: {} },
  )
  on('turn.complete', (_: unknown, e: any) => ({ text: e.answer }))

  return state
}

const turn = (extra: object) => ({ answer: '', durationMs: 1, isAborted: false, reason: 'answer' as const, ...extra })

/** Unfolds everything that is not about ideas. */
const unfold = async ($: any) => {
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  if ((await text(ui)) && (await ui.find({ type: 'Button', text: /▸ More|Show more/ }))) await ui.press({ key: 'details' })
  await ui.unmount()
}

/** Everything the panel says: its words, and what its pictures say to someone who cannot see them. */
const text = async (ui: any) => {
  const words = (await ui.findAll({ type: 'Text' })).map((t: any) => t.text)
  // A picture without a height is empty until it loads, and a redraw would throw the reader back to the top.
  expect((await ui.findAll({ type: 'Svg' })).every((p: any) => p.props.height > 0 && p.props.width > 0)).toBe(true)
  const pictures = (await ui.findAll({ type: 'Svg' })).map((p: any) => p.props.alt)

  return [...pictures, ...words].join('\n')
}

test('one skill run fills the whole panel', async ($, on) => {
  const state = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.skill.prompt({ skill: 'keep-my-ideas', text: 'x', frontmatter: {}, source: 'plugin' } as never)
  await $.tool.call({ tool: 'Edit', file_path: '/work/ideas.md', old_string: 'a', new_string: 'b' } as never)
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  await $.turn.complete(turn({ turnId: 't0', agentId: 'a1', usage: { ...USED, model: 'model-b' } }) as never)
  await $.turn.complete(turn({ turnId: 't1', usage: { ...USED, model: 'model-a' } }) as never)

  await unfold($)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    const seen = await text(ui)
    expect(seen).toMatch(/Changed in ideas\.md/)
    expect(seen).toMatch(/✗\nnpm test/)
    expect(seen).toMatch(/Agent failed: Test/)
    expect(seen).toMatch(/model-a: in 1\.2k · out 300/)
    expect(seen).toMatch(/model-b: in 1\.2k · out 300/)
    expect(seen).toMatch(/model-x: in 1\.4k · out 10/)
    expect(seen).toMatch(/1 file changed · 2 errors · 1 agent/)
    await ui.unmount()
  }
  expect(state.toasts.some(t => /weekly limit is 93%/.test(t))).toBe(true)
  expect(state.toasts.filter(t => /limit is/.test(t)).length).toBe(1)
})

test('a skill opens the panel, and goals and file changes show in it', async ($, on) => {
  const state = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.skill.prompt({ skill: 'keep-my-ideas', text: 'x', frontmatter: {}, source: 'plugin' } as never)
  expect(state.opened).toBe(2) // once for the session, once for the skill
  await $.tool.call({ tool: 'TodoWrite', todos: [
    { content: 'Draft', status: 'completed', activeForm: 'Drafting' },
    { content: 'Publish', status: 'pending', activeForm: 'Publishing' },
  ] } as never)
  await $.tool.call({ tool: 'Edit', file_path: '/work/ideas.md', old_string: 'a\nb', new_string: 'a\nc\nd' } as never)
  await unfold($)
  const ui = await $.ui.mount({ ...PANE, surface: 'terminal' })
  const seen = await text(ui)
  expect(seen).toMatch(/1 of 2 done/)
  expect(seen).toMatch(/Publish/)
  expect(seen).toMatch(/\+2/)
  expect(seen).toMatch(/−1/)
  await ui.unmount()
})

test('a UI edit is pictured before and after', async ($, on) => {
  const state = engine(on)
  on('store.get', () => ({ value: 'index.html' }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Edit', file_path: '/work/notes.md', old_string: 'a', new_string: 'b' } as never)
  expect(state.ran.some(argv => argv.includes('take'))).toBe(false)
  await $.tool.call({ tool: 'Edit', file_path: '/work/site.css', old_string: 'a', new_string: 'b' } as never)
  await $.turn.complete(turn({ turnId: 't1' }) as never)
  await unfold($)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await text(ui)).toMatch(/The page looks different/)
    expect(await ui.find({ type: 'Button', text: /side by side/ })).toBeDefined()
    await ui.unmount()
  }
})

test('a Write counts real line changes, and auto-open can be turned off', async ($, on) => {
  const state = engine(on)
  on('store.get', (_, e) => ({ value: e.key === 'autoOpen' || e.key === 'everySession' ? false : undefined }))
  on('fs.read', () => ({ value: 'a\nb\n' }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.skill.prompt({ skill: 'x', text: 'x', frontmatter: {}, source: 'plugin' } as never)
  expect(state.opened).toBe(0)
  await $.tool.call({ tool: 'Write', file_path: '/work/a.md', content: 'a\nc\n' } as never)
  await unfold($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const seen = await text(ui)
  expect(seen).toMatch(/1 added/)
  expect(seen).toMatch(/1 removed/)
  await ui.unmount()
})

test('a command the user declines is not a failure', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'keep abc' })
  await unfold($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const seen = await text(ui)
  expect(seen).toMatch(/⊘/)
  expect(seen).not.toMatch(/\nFailed: |Blocked/)
  await ui.unmount()
})

test('restore from the panel runs the script and clears the idea', async ($, on) => {
  const state = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.turn.complete(turn({ turnId: 't1' }) as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'restore-abc123' })
  // the first press only previews
  expect(state.ran.some(argv => argv.includes('--dry-run'))).toBe(true)
  expect(state.ran.some(argv => argv.includes('restore') && !argv.includes('--dry-run'))).toBe(false)
  await ui.press({ key: 'confirm-abc123' })
  expect(state.ran.some(argv => argv.includes('restore') && argv.includes('abc123') && argv.includes('/work'))).toBe(true)
  expect(await text(ui)).not.toMatch(/Changed in ideas/)
  await ui.unmount()
})

test('a renamed agent keeps its name when the panel is drawn again', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.turn.complete(turn({ turnId: 't1' }) as never)
  await unfold($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'rename-a1' })
  await ui.input({ key: 'name-a1', text: 'Scout' })
  await ui.unmount()
  const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(again)).toMatch(/Scout\nWorking/)
  await again.unmount()
})

test('secrets are hidden before anything is shown', () => {
  for (const secret of [
    'export OPENAI_API_KEY=sk-proj-abcdefgh12345678',
    'curl -H "Authorization: Bearer abcdefghijklmnop"',
    'git push https://me:hunter2hunter2@github.com/x/y',
    'login --password hunter2hunter2',
    'token: ghp_abcdefghijklmnop1234',
  ]) {
    expect(redact(secret)).not.toMatch(/abcdefgh|hunter2/)
  }
  expect(short(`${'x'.repeat(70)} sk-abcdefgh12345678`)).not.toMatch(/abcdefgh/)
  expect(redact('npm test ideas.md')).toBe('npm test ideas.md')
})

test('commands read as words, and repeated errors group', () => {
  expect(describe('Bash', { command: 'K=/long/path; run', description: 'Check git status' })).toBe('Check git status')
  expect(describe('mcp__9b9b1cc4-d822-43a0-9cf3-efce4cc037c4__search_screens', {})).toBe('Connector: search screens')
  expect(describe('mcp__claude-in-chrome__browser_batch', {})).toBe('claude in chrome: browser batch')
  expect(describe('Edit', { file_path: '/a/b/view.tsx' })).toBe('Edit view.tsx')
  expect(grouped(['a', 'b', 'a'])).toEqual([{ text: 'b', times: 1 }, { text: 'a', times: 2 }])
  expect(goalsFrom([{ tool: 'TodoWrite', input: { todos: [{ content: 'x', status: 'pending' }] } }])).toHaveLength(1)
})

test('a task list made before the panel opened still shows', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', entrypoint: 'cli' } as any)
  await $.command.run({ command: 'ideas-panel', args: '' } as any)
  await unfold($)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' } as any)
  expect(await text(ui)).toMatch(/1 of 1 done[\s\S]*Fix the live site/)
})

test('the open panel keeps itself current', async ($, on) => {
  const state = engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  state.changes = []
  await $.command.run({ command: 'ideas-panel', args: '' } as any)
  state.changes = [{ id: 'z', file: 'ideas.md', before: '- Offline', after: '- Online' }]
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await text(ui)).toMatch(/just as you left it/)
  for (let i = 0; i < 8; i++) await state.clock.advance(2000) // no reply, no button: only the timer
  expect(await text(ui)).toMatch(/Changed in ideas.md/)
  await ui.unmount()
})

test("the desktop app's plan tool fills the goals", () => {
  const goals = goalsFrom([
    { tool: 'mcp__ccd_turn__update_plan', input: { items: ['Read', { title: 'Build' }, 'Ship'] } },
    { tool: 'mcp__ccd_turn__update_plan', input: { start: 1 } },
    { tool: 'mcp__ccd_turn__update_plan', input: { advance: true } },
    { tool: 'mcp__ccd_turn__update_plan', input: { done: 'Ship' } },
  ])
  expect(goals.map(g => g.status)).toEqual(['completed', 'in_progress', 'completed'])
})

test('running the keep-my-ideas skill opens its panel even with auto-open off', async ($, on) => {
  const state = engine(on)
  on('store.get', (_, e) => ({ value: e.key === 'autoOpen' || e.key === 'everySession' ? false : undefined }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.skill.prompt({ skill: 'keep-my-ideas:keep-my-ideas', text: 'x', frontmatter: {}, source: 'plugin' } as never)
  expect(state.opened).toBe(1)
})

test('the growth log draws real history entries', async ($, on) => {
  engine(on, [{ at: 1_800_000_000, event: 'kept', file: 'ideas.md', before: 'Fridays.', after: 'Mondays.' }])
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'ideas-panel', args: '' } as any)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    if (surface === 'desktop') await ui.press({ key: 'details' })
    const seen = await text(ui)
    expect(seen).toMatch(/Growth log/)
    expect(seen).toMatch(/Kept new · ideas\.md/)
    await ui.unmount()
  }
})

test('a held-back panel says how to open it', async ($, on) => {
  const state = engine(on, [], 'the window is narrow')
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.skill.prompt({ skill: 'keep-my-ideas:keep-my-ideas', text: 'x', frontmatter: {}, source: 'plugin' } as never)
  expect(state.toasts.join(' ')).toMatch(/\/ideas-panel.*narrow/)
})

test('every session opens the panel until that is turned off', async ($, on) => {
  const state = engine(on)
  const kept: Record<string, unknown> = {}
  on('store.get', (_, e) => ({ value: kept[e.key] }))
  on('store.set', (_, e: any) => {
    kept[e.key] = e.value
    return { value: undefined }
  })
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  for (let i = 0; i < 20; i++) await state.clock.advance(1)
  expect(state.opened).toBe(1)
  await $.command.run({ command: 'ideas-panel', args: 'always off' } as any)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  expect(state.opened).toBe(1)
})

test('ideas come first and the rest is folded away', async ($, on) => {
  engine(on)
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'ideas-panel', args: '' } as any)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const seen = await text(ui)
  expect(seen).toMatch(/1 idea changed/)
  expect(seen).not.toMatch(/model-x/)
  await ui.press({ key: 'details' })
  expect(await text(ui)).toMatch(/model-x/)
  await ui.unmount()
})

test('changed words are the only ones marked', () => {
  const marked = wordDiff('every Monday at noon', 'every Friday at noon')
  expect(marked.before.filter(p => p.changed).map(p => p.text)).toEqual(['Monday'])
  expect(marked.after.filter(p => p.changed).map(p => p.text)).toEqual(['Friday'])
})

test('every running session is listed with what worked and what failed', async ($, on) => {
  engine(on)
  mock.store(on, {
    'live:other': { id: 'other', project: 'shop', asked: 'fix checkout', state: 'stuck', worked: 3, failed: 1, lastWorked: 'Edit cart.ts', lastFailed: 'npm test', at: 0 },
    'live:gone': { id: 'gone', project: 'old', asked: '', state: 'ready', worked: 0, failed: 0, lastWorked: '', lastFailed: '', at: -600_000 },
  })
  on('session.id', () => ({ value: 'mine' }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'ideas-panel', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const shown = await text(ui)
  expect(shown).toContain('Your other chats')
  expect(shown).toContain('shop')
  expect(shown).toContain('Failed: npm test')
  expect(shown).toContain('Stuck')
  expect(shown.includes('old\n')).toBe(false)
})

test('a quiet panel is not redrawn, so scrolling is left alone', async ($, on) => {
  const state = engine(on)
  mock.store(on, {})
  on('session.id', () => ({ value: 'mine' }))
  let writes = 0
  on('state.set', (_: unknown, e: any, next: any) => {
    writes++
    return next(e)
  })
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await state.clock.advance(60_000)
  const settled = writes
  await state.clock.advance(60_000)
  expect(settled > 0).toBe(true)
  expect(writes).toBe(settled)
})

const row = (role: string, text: string, toolUses: object[] = []) => ({ role, text, toolUses })

test('the panel tells this chat’s own story, request by request', async ($, on) => {
  const state = engine(on)
  mock.store(on, {})
  on('session.id', () => ({ value: 'mine' }))
  on('prompt.submit', (_: unknown, e: any) => ({ text: e.text }))
  on('turn.start', () => ({ turnId: 't' }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'ideas-panel', args: '' } as never)
  await $.prompt.submit({ text: 'Make the header blue' } as never)
  await $.turn.start({ turnId: 't' } as never)
  await $.tool.call({ tool: 'Edit', file_path: '/work/header.css', old_string: 'a', new_string: 'b' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await text(ui)).trim()).toMatch(/^(Working|Your ideas changed)/)
  expect(await text(ui)).toMatch(/Right now/)
  await $.turn.complete(turn({ turnId: 't' }) as never)
  await $.prompt.submit({ text: 'Now run the tests' } as never)
  await $.tool.call({ tool: 'Bash', command: 'npm test' })
  const shown = await text(ui)
  expect(shown).toMatch(/Started with: Make the header blue/)
  expect(shown).toMatch(/1\. Make the header blue/)
  expect(shown).toMatch(/changed header\.css/)
  expect(shown).toMatch(/2\. Now run the tests\. 0 steps, 1 failed/)
  expect(state.opened > 0).toBe(true)
})

test('a chat that began earlier is read back, and another chat starts clean', async ($, on) => {
  engine(on)
  mock.store(on, {})
  let id = 'one'
  on('session.id', () => ({ value: id }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'ideas-panel', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await $.prompt.submit({ text: 'Only in chat one' } as never).catch(() => {})
  expect(await text(ui)).toMatch(/Only in chat one/)
  id = 'two'
  await $.command.run({ command: 'ideas-panel', args: '' } as never)
  expect(await text(ui)).not.toMatch(/Only in chat one/)
})

test('a story is read from the chat so far', () => {
  const b = storyFrom(EMPTY, [
    row('user', 'Fix the cart'),
    row('assistant', '', [{ tool: 'Read', input: { file_path: '/w/cart.ts' } }, { tool: 'Edit', input: { file_path: '/w/cart.ts', old_string: 'a', new_string: 'b\nc' } }]),
    row('user', '<system-reminder>not a request</system-reminder>'),
    row('user', 'And the tests'),
    row('assistant', '', [{ tool: 'Bash', input: { command: 'npm test' }, isError: true, text: 'no' }]),
  ] as never)
  expect(b.requests.map(r => [r.text, r.worked, r.failed, r.files.length, r.state])).toEqual([['Fix the cart', 2, 0, 1, 'done'], ['And the tests', 0, 1, 0, 'done']])
  expect(b.kinds).toEqual({ looked: 1, edited: 1, ran: 1 })
  expect(b.changes[0]!.added).toBe(2)
  expect(b.doing.main!.marks).toBe('++x')
})

test('full screen, beside the chat and off the screen, chosen in the panel', async ($, on) => {
  const state = engine(on)
  mock.store(on, {})
  on('session.id', () => ({ value: 'mine' }))
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'ideas-panel', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'seat-full' })
  await ui.press({ key: 'seat-side' })
  expect(await ui.find({ key: 'seat-small' })).toBe(undefined)
  // Versions before the whole-window seat open it beside the chat instead.
  expect(['full', 'side']).toContain(state.seats.at(-2)!)
  expect(state.seats.at(-1)).toBe('side')
  // the app drops a seat asked for under an id it already has, so each change of seat must come under the other one
  expect(state.ids.at(-1)).not.toBe(state.ids.at(-2)!)
  expect(state.ids.at(-2)).not.toBe(state.ids.at(-3)!)
  const before = state.closed
  const opens = state.opened
  await ui.press({ key: 'seat-hide' })
  expect(state.closed).toBe(before + 1)
  await $.session.attach({ surface: 'desktop', clientId: 'a' } as never).catch(() => {})
  expect(state.opened).toBe(opens)
  // and one press on the flag above the message box brings it back
  const band = await $.ui.mount({ plugin: 'keep-my-ideas', component: 'AbovePrompt', requestId: 'band', surface: 'desktop', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 8, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} } } as never)
  await band.press({ key: 'open-panel' })
  expect(state.opened).toBe(opens + 1)
  expect(await band.find({ type: 'Button' })).toBe(undefined)
})

test('the panel beside the chat has a shape of its own, and the leafy window is the garden’s alone', async $ => {
  for (const wanted of [300, 2600, 90_000]) {
    const one = sheet.hedge('left', wanted)
    expect(one.height).toBeGreaterThan(Math.min(wanted, sheet.LONG) - 1)
    expect(one.height < 4097 && one.source.length < 131_072).toBe(true)
  }
  const scene = { component: 'Backdrop', requestId: 'backdrop', surface: 'desktop' }
  const props = { scene: 'garden', glass: { blur: 3, opacity: 0.84 } }
  const ours = await $.ui.mount({ plugin: 'keep-my-ideas', ...scene, props: { ...props, plugin: 'keep-my-ideas' } } as never)
  expect(await ours.find({ type: 'Svg' })).not.toBe(undefined)

  // Words lie over the leaves, so every leaf colour must leave even the quietest words readable.
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)
  for (const [words, shades] of [['#55624f', SHADES.light], ['#aab69e', SHADES.dark]] as const) {
    for (const shade of Object.values(shades)) expect(contrast(words, shade)).toBeGreaterThan(4.5)
  }
  for (const leaving of [false, true]) {
    expect(backdrop(leaving).length < 55_000).toBe(true)
    expect(backdrop(leaving)).not.toMatch(/NaN|undefined/)
  }
})

test('pictures stay small enough to send, and words the fonts lack still show', () => {
  const long = 'Explain — “quotes”, café, 日本語 and 🌱 ' + 'word '.repeat(60)
  const many = Array.from({ length: 14 }, (_, i) => ({ number: i + 1, text: long, note: long, state: 'done' }))
  for (const picture of [sheet.hero(1100, { title: long, first: long, about: long, mood: 'working', word: 'Working', flags: many }), sheet.asks(640, many, '14 requests'), sheet.now(300, { busy: true, step: long, marks: '+x-'.repeat(8), note: long, kinds: [['Looked at', 9]] })]) {
    expect(picture.source.length < 131_072).toBe(true)
    expect(picture.source).not.toMatch(/NaN|undefined/)
    // every group that is opened is closed, or the whole picture is lost
    expect(picture.source.split('<g').length).toBe(picture.source.split('</g>').length)
  }
  expect(sheet.asks(400, many.slice(0, 1), '').source).toMatch(/日本語/)
  expect(wrap('sans', 14, long, 200, 2).length).toBe(2)
  expect(wrap('sans', 14, long, 200, 2).every(line => measure('sans', 14, line) <= 200)).toBe(true)
})

test('a press puts the person back where they were, unless they have scrolled on', () => {
  const place = holder()
  expect(place.press()).toBe(null) // at the top there is nowhere to go back to
  place.scrolled(40)
  const mark = place.press()!
  place.scrolled(0) // thrown to the top by the redraw
  expect([mark.row, place.stillWanted(mark)]).toEqual([40, true])
  place.scrolled(12) // they moved somewhere else themselves
  expect(place.stillWanted(mark)).toBe(false)
  place.forget()
  expect(place.press()).toBe(null)
})

test('a Mac without Chatlight is offered it, and only the press fetches it', async ($, on) => {
  const ran: string[] = []
  const state = engine(on, [], '', { app: argv => (ran.push(argv.at(-1)!), argv.at(-1) === '--has-app' ? 1 : 0) })
  await $.session.start({ cwd: '/work', surface: 'desktop', isInteractive: true })
  await $.command.run({ command: 'ideas-panel', args: '' } as never)
  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(ran).not.toContain('--app-only')
  await ui.press({ key: 'get-app' })
  expect(ran).toContain('--app-only')
  expect(await ui.find({ key: 'get-app' })).toBe(undefined)
  expect(state).not.toBe(undefined)
})
