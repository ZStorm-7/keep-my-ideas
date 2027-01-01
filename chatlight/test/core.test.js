'use strict'
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const claude = require('../src/core/claude')
const codex = require('../src/core/codex')
const { view } = require('../src/core/state')
const { alerts, summary } = require('../src/core/alerts')
const { claudeLimits, fillsIn } = require('../src/core/limits')
const { redact } = require('../src/core/text')

const NOW = new Date('2026-06-15T12:00:00').getTime()
const at = secondsAgo => new Date(NOW - secondsAgo * 1000).toISOString()
const user = (text, ago = 100) => ({ type: 'user', timestamp: at(ago), cwd: '/home/me/shop', message: { role: 'user', content: text } })
const call = (id, name, input, ago = 90) => ({ type: 'assistant', timestamp: at(ago), message: { id: `m${id}`, stop_reason: 'tool_use', usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'tool_use', id, name, input }] } })
const result = (id, bad, ago = 80) => ({ type: 'user', timestamp: at(ago), message: { content: [{ type: 'tool_result', tool_use_id: id, is_error: bad }] } })
const reply = (ago = 10) => ({ type: 'assistant', timestamp: at(ago), message: { id: 'end', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done' }] } })

const chat = lines => ({ ...lines.reduce(claude.apply, claude.blank()), id: 'c', source: 'claude', project: 'shop' })
const stateOf = (lines, now = NOW) => view([chat(lines)], [], now).chats[0]

test('each state, with its reason', () => {
  assert.equal(stateOf([user('fix it'), call('1', 'Bash', { command: 'ls' }, 20)]).state, 'working')
  assert.equal(stateOf([user('fix it'), reply()]).state, 'done')
  assert.equal(stateOf([user('fix it'), call('1', 'AskUserQuestion', {})]).state, 'needs-you')
  assert.equal(stateOf([user('fix it', 400), call('1', 'Bash', { command: 'x' }, 300)]).state, 'needs-you')
  const failing = [user('fix it'), ...['1', '2', '3'].flatMap(i => [call(i, 'Bash', { command: i }), result(i, true, 20)])]
  assert.equal(stateOf(failing).state, 'stuck')
  assert.equal(stateOf([user('fix it'), user('[Request interrupted by user]', 50)]).state, 'idle')
})

test('a reply split over several lines is counted once', () => {
  const one = call('1', 'Read', { file_path: '/a' })
  assert.equal(stateOf([user('hi'), one, one]).tokens, 15)
})

test('notices from the app are not taken for your request', () => {
  assert.equal(stateOf([user('real ask'), user('<system-reminder>x</system-reminder>', 50)]).asked, 'real ask')
})

test('secrets are hidden', () => {
  assert.doesNotMatch(redact('password=hunter2 sk-abcdefghij1234'), /hunter2|abcdefghij/)
})

test('chat logs are read as they grow, half lines kept for later', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatlight-'))
  fs.mkdirSync(path.join(dir, 'p'))
  const file = path.join(dir, 'p', 'abc.jsonl')
  const second = JSON.stringify(reply())
  fs.writeFileSync(file, `${JSON.stringify(user('héllo'))}\n${second.slice(0, 20)}`)
  const memos = new Map()
  assert.equal(claude.scan(dir, memos, Date.now())[0].ended, false)
  fs.appendFileSync(file, `${second.slice(20)}\n`)
  const [found] = claude.scan(dir, memos, Date.now())
  assert.deepEqual([found.asked, found.ended, found.id], ['héllo', true, 'abc'])
  fs.rmSync(dir, { recursive: true })
})

test('Codex chats and limits', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatlight-'))
  const line = (type, payload) => JSON.stringify({ type, timestamp: new Date().toISOString(), payload })
  fs.writeFileSync(path.join(dir, 'rollout-1.jsonl'), [
    line('session_meta', { cwd: '/x/game' }),
    line('event_msg', { type: 'user_message', message: 'add a level' }),
    line('event_msg', { type: 'token_count', rate_limits: { primary: { used_percent: 30, window_minutes: 10080 } } }),
    line('event_msg', { type: 'task_complete' }),
  ].join('\n') + '\n')
  const found = codex.scan(dir, new Map(), Date.now())
  assert.deepEqual([found.chats[0].project, found.chats[0].ended, found.limits[0].percent], ['game', true, 30])
  fs.rmSync(dir, { recursive: true })
})

test('alerts come once, only for changes', () => {
  const before = view([chat([user('go'), call('1', 'Bash', {}, 20)])], [{ tool: 'Claude', name: 'Weekly', percent: 70 }], NOW)
  const after = view([chat([user('go'), call('1', 'AskUserQuestion', {}, 20)])], [{ tool: 'Claude', name: 'Weekly', percent: 85 }], NOW)
  assert.deepEqual(alerts(before, after).map(a => a.kind), ['needs-you', 'limit'])
  assert.deepEqual(alerts(after, after), [])
  assert.deepEqual(alerts(undefined, after), [])
  assert.match(summary(after), /shop/)
})

test('limits file and the pace forecast', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatlight-'))
  const file = path.join(dir, 'l.json')
  fs.writeFileSync(file, JSON.stringify({ limits: [{ kind: 'seven_day', percentUsed: 60 }] }))
  assert.equal(claudeLimits(NOW, file)[0].name, 'Weekly')
  assert.deepEqual(claudeLimits(NOW, path.join(dir, 'none')), [])
  const history = [{ at: NOW - 1_800_000, percent: 50, resetsAt: 0 }, { at: NOW, percent: 60, resetsAt: 0 }]
  assert.equal(fillsIn(history, { percent: 60, resetsAt: 0 }, NOW), 7_200_000)
  fs.rmSync(dir, { recursive: true })
})

test('an old error stops counting as stuck, and connector steps read as words', () => {
  const broke = [user('go', 20_000), { type: 'assistant', isApiErrorMessage: true, timestamp: at(19_000), message: { content: 'Limit reached' } }]
  assert.equal(stateOf(broke).state, 'idle')
  assert.equal(stateOf(broke, NOW - 18_000_000).state, 'stuck')
  assert.equal(stateOf([user('go'), call('1', 'mcp__terminal__read_terminal', {}, 20)]).why, 'terminal: read terminal')
})

test('opens every time the cursor arrives at the top, and closes when it leaves', () => {
  const { step } = require('../src/core/autohide')
  const bounds = { x: 0, y: 0, width: 1470, height: 956 }
  const bar = { x: 405, y: 0, width: 660, height: 107 }
  const memo = {}
  const look = (now, x, y, extra = {}) => step(memo, { now, pointer: { x, y }, bounds, width: 660, strip: bar, mode: 'tucked', held: false, ...extra })
  const out = { mode: 'bar' }
  assert.equal(look(0, 700, 300), '')
  assert.equal(look(16, 700, 8), '') // near the top is not the top
  assert.equal(look(32, 700, 0), 'show')
  assert.equal(look(48, 700, 40, out), '')
  assert.equal(look(64, 700, 300, out), '')
  assert.equal(look(190, 700, 300, out), 'hide')
  assert.equal(look(206, 700, 2), 'show') // a fast flick straight back
  assert.equal(look(222, 700, 1, { mode: 'bar' }), '')
  assert.equal(look(238, 700, 1), '') // closed with Escape while resting there: stays closed
  assert.equal(look(900, 700, 1), '')
  assert.equal(look(916, 100, 0), '') // the far corner is not the spot
  assert.equal(look(932, 500, 0), '') // slid in sideways: not at once
  assert.equal(look(1080, 510, 0), 'show') // but once it settles
  assert.equal(look(2000, 100, 300, { mode: 'panel', held: true }), '') // "Keep open"
  memo.peekUntil = Infinity // opened from the keyboard: wait for the cursor
  assert.equal(look(9000, 100, 300, { mode: 'panel' }), '')
})

test('two chats editing one file are flagged, and spending is grouped', () => {
  const edit = (id, who) => ({ ...chat([user('go'), call(id, 'Edit', { file_path: '/w/cart.ts' }, 20)]), id: who, title: who })
  const seen = view([edit('1', 'a'), edit('2', 'b')], [], NOW)
  assert.deepEqual(seen.clashes, [{ file: 'cart.ts', chats: ['a', 'b'] }])
  assert.equal(seen.byProject[0].tokens, 30)
  assert.equal(seen.hours.reduce((a, b) => a + b), 30)
})

test('no false alarms for a working helper or for looking again', () => {
  assert.equal(stateOf([user('go', 900), call('1', 'Agent', { description: 'search' }, 600)]).state, 'working')
  const looks = [user('go'), ...['1', '2', '3', '4', '5'].flatMap(i => [call(i, 'Read', { file_path: '/a' }, 30), result(i, false, 20)])]
  assert.equal(stateOf(looks).state, 'working')
  const loop = [user('go'), ...['1', '2', '3', '4'].flatMap(i => [call(i, 'Bash', { command: 'make' }, 30), result(i, false, 20)])]
  assert.equal(stateOf(loop).state, 'stuck')
})

test('looks often while things happen, rarely when idle, never in a flood', () => {
  const pace = require('../src/core/pace')
  const ask = (working, sinceChange, extra = {}) => pace.wait({ counts: { working }, now: 100_000, changedAt: 100_000 - sinceChange, lookedAt: 99_000, changed: false, ...extra })
  assert.equal(ask(1, 500_000), pace.LIVE)
  assert.equal(ask(0, 1000), pace.LIVE)
  assert.equal(ask(0, 61_000), pace.IDLE)
  assert.equal(ask(0, 0, { changed: true }), 0) // wakes at once from idle
  assert.equal(ask(1, 0, { changed: true, lookedAt: 99_900 }), 200)
})

test('each chat hangs from the vine in the shape of its state, and picked flowers stay off', () => {
  const vine = require('../src/ui/vine.js')
  const chat = (state, extra = {}) => ({ id: state, state, worked: 9, turn: 100, steps: [1, 0], ...extra })
  assert.deepEqual(['needs-you', 'stuck', 'done', 'working'].map(s => vine.shape(chat(s)).tip), ['bud', 'wilt', 'flower', 'sprout'])
  assert.deepEqual(vine.shape(chat('working')).leaves.map(l => l.ok), [true, false])
  assert.ok(vine.shape(chat('working', { worked: 40 })).length > vine.shape(chat('working', { worked: 1 })).length)
  const all = [chat('working'), chat('done'), chat('idle')]
  assert.equal(vine.hanging(all).length, 2)
  assert.equal(vine.hanging(all, { done: { turn: 100 } }).length, 1)
  assert.equal(vine.hanging([chat('done', { turn: 200 })], { done: { turn: 100 } }).length, 1) // it did something new
})

test('sounds stay in one scale, and a chat always has the same note', () => {
  const sound = require('../src/ui/sound.js') // a pentatonic scale, so that any two notes fit
  assert.equal(sound.noteOf('abc'), sound.noteOf('abc'))
  for (const id of ['a', 'b', 'c', 'some-long-id']) assert.ok(sound.noteOf(id) >= 500 && sound.noteOf(id) <= 2000)
})

test('the week adds up by day and compares with the one before', () => {
  const { week, report } = require('../src/core/week')
  const now = new Date(2026, 5, 17, 15).getTime()
  const on = (back, hour = 12) => new Date(2026, 5, 17 - back, hour).getTime()
  const one = (id, project, times, days = []) => ({ id, project, usage: new Map(times.map(([time, n], i) => [i, { time, input: n, output: 0 }])), days: new Map(days) })
  const w = week([
    one('a', 'shop', [[on(0), 100], [on(2), 400], [on(9), 250]], [[new Date(2026, 5, 15).getTime(), { worked: 4, failed: 1 }]]),
    one('b', 'notes', [[on(6, 0), 50], [on(20), 999]]),
  ], now)
  assert.deepEqual([w.tokens, w.before, w.chats, w.worked, w.failed, w.top], [550, 250, 2, 4, 1, 'shop'])
  assert.equal(w.busiest, new Date(2026, 5, 15).getTime())
  assert.equal(w.days[0].tokens, 50)
  assert.match(report(w, 3), /120% more/)
  assert.equal(week([], now).busiest, 0)
})

test('a chat is traced to its window', () => {
  const { linkTo, desktopId, processes, appOf } = require('../src/core/jump')
  assert.equal(linkTo({ id: 'x', entry: 'claude-desktop' }, () => 'local_abc'), 'claude://code/continue?session=local_abc')
  assert.equal(linkTo({ id: 'x', entry: 'claude-desktop' }, () => ''), null)
  assert.equal(linkTo({ id: 'x', entry: 'claude-vscode', cwd: '/a b/c' }), 'vscode://file/a%20b/c')
  assert.equal(linkTo({ id: 'x', entry: 'cli', cwd: '/a' }), null)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatlight-'))
  fs.mkdirSync(path.join(dir, 'u', 'o'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'u', 'o', 'local_1.json'), JSON.stringify({ sessionId: 'local_1', cliSessionId: 'x' }))
  fs.writeFileSync(path.join(dir, 'u', 'o', 'local_2.json'), JSON.stringify({ sessionId: 'local_2&evil=1', cliSessionId: 'y' }))
  assert.deepEqual([desktopId('x', dir), desktopId('y', dir), desktopId('z', dir)], ['local_1', '', ''])
  fs.rmSync(dir, { recursive: true })
  const all = processes(' 10 1 ?? /Applications/iTerm.app/Contents/MacOS/iTerm2\n 20 10 ttys003 -zsh\n 30 20 ttys003 claude --resume x\n')
  assert.equal(appOf(all, '30'), '/Applications/iTerm.app')
})

test('a chat archived or deleted in the Claude app leaves the garden', () => {
  const { records, gone } = require('../src/core/desktop')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatlight-'))
  const put = (name, extra) => fs.writeFileSync(path.join(dir, `local_${name}.json`), JSON.stringify({ sessionId: `local_${name}`, cliSessionId: name, ...extra }))
  put('open', { isArchived: false })
  put('shelved', { isArchived: true })
  const c = (id, ago = 300_000, extra = {}) => ({ id, source: 'claude', entry: 'claude-desktop', last: NOW - ago, ...extra })
  const is = chat => gone(chat, records(dir), NOW)
  assert.deepEqual(['open', 'shelved', 'deleted'].map(id => is(c(id))), [false, true, true])
  assert.equal(is(c('just-begun', 5000)), false)
  assert.equal(is(c('deleted', 300_000, { entry: 'cli' })), false) // not the app's to delete
  assert.equal(gone(c('deleted'), null, NOW), false) // no records kept here at all
  put('open', { isArchived: true, more: 1 })
  assert.equal(is(c('open')), true)
  fs.writeFileSync(path.join(dir, 'local_open.json'), '{"half')
  assert.equal(is(c('open')), true) // half written: what was known still holds
  fs.unlinkSync(path.join(dir, 'local_open.json'))
  assert.equal(is(c('open')), true)
  fs.rmSync(dir, { recursive: true })
})

test('newer Codex logs: requests, steps, questions, files and the resume command', () => {
  const at = new Date(NOW - 30_000).toISOString()
  const ev = payload => ({ type: 'event_msg', timestamp: at, payload })
  const item = payload => ({ type: 'response_item', timestamp: at, payload })
  const s = [
    { type: 'session_meta', timestamp: at, payload: { id: '019a-thread-id', cwd: '/x/game', originator: 'codex_vscode' } },
    ev({ type: 'task_started' }),
    ev({ type: 'item_completed', item: { type: 'UserMessage', id: 'u', content: [{ type: 'text', text: 'add a level' }] } }),
    item({ type: 'function_call', name: 'shell', call_id: '1', arguments: '{"command":["bash","-lc","npm test"]}' }),
    item({ type: 'function_call_output', call_id: '1', output: '{"output":"no","metadata":{"exit_code":1}}' }),
    item({ type: 'function_call', name: 'exec_command', call_id: '2', arguments: '{"cmd":"ls"}' }),
    item({ type: 'function_call_output', call_id: '2', output: 'Process exited with code 0\nOutput: ok' }),
    ev({ type: 'item_completed', item: { type: 'FileChange', id: 'f', status: 'completed', changes: { '/x/game/a.js': {} } } }),
    item({ type: 'function_call', name: 'request_user_input', call_id: '3', arguments: '{}' }),
  ].reduce(codex.apply, claude.blank())
  assert.deepEqual([s.asked, s.worked, s.failed, s.lastError, s.entry], ['add a level', 1, 1, 'Command: npm test', 'codex-vscode'])
  assert.deepEqual([...s.files.keys()], ['/x/game/a.js'])
  assert.equal(view([{ ...s, id: 'c', source: 'codex', project: 'game' }], [], NOW).chats[0].state, 'needs-you')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatlight-'))
  fs.writeFileSync(path.join(dir, 'rollout-2.jsonl'), [{ type: 'session_meta', timestamp: at, payload: { id: '019a-thread-id', cwd: '/x/game' } }, ev({ type: 'user_message', message: 'hi' })].map(l => JSON.stringify(l)).join('\n') + '\n')
  const [found] = codex.scan(dir, new Map(), Date.now()).chats
  assert.deepEqual([found.resume, found.tool], ['codex resume 019a-thread-id', 'Codex'])
  fs.rmSync(dir, { recursive: true })
})

test('Gemini CLI chats', () => {
  const gemini = require('../src/core/gemini')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatlight-'))
  const chats = path.join(dir, 'shop', 'chats')
  fs.mkdirSync(chats, { recursive: true })
  fs.writeFileSync(path.join(dir, 'shop', '.project_root'), '/home/me/shop')
  const file = path.join(chats, 'session-2026-01-01T00-00-abc.jsonl')
  const stamp = new Date().toISOString()
  const add = (...lines) => fs.appendFileSync(file, lines.map(l => JSON.stringify(l) + '\n').join(''))
  const call = status => ({ id: 'g1', timestamp: stamp, type: 'gemini', content: '', tokens: { input: 100, output: 20, cached: 40 }, toolCalls: [{ id: 't', name: 'run_shell_command', args: { command: 'make' }, status }] })
  add({ sessionId: 's-1', projectHash: 'h', startTime: stamp, kind: 'main' }, { id: 'u1', timestamp: stamp, type: 'user', content: [{ text: 'build it' }] }, call('executing'))
  const memos = new Map()
  const look = () => view(gemini.scan(dir, memos, Date.now()), [], Date.now()).chats[0]
  assert.deepEqual([look().state, look().asked, look().project, look().tool], ['working', 'build it', 'shop', 'Gemini'])
  add(call('error')) // the same message again, now with its outcome
  assert.deepEqual([look().failed, look().tokens], [1, 80])
  add({ id: 'g2', timestamp: stamp, type: 'gemini', content: 'Done.' })
  assert.deepEqual([look().state, look().resume], ['done', 'gemini --resume s-1'])
  add({ $rewindTo: 'g1' })
  assert.equal(look().failed, 0)
  fs.rmSync(dir, { recursive: true })
})

test('any other tool can report its own chats', () => {
  const others = require('../src/core/others')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chatlight-'))
  const put = (name, c) => fs.writeFileSync(path.join(dir, `${name}.json`), typeof c === 'string' ? c : JSON.stringify(c))
  put('one', { tool: 'Cursor', cwd: '/w/site', title: 'Fix the menu', state: 'needs-you', why: 'token=abc123secret', worked: 4 })
  put('bad', { state: 'on fire' })
  put('half', '{"state":')
  const [c, ...rest] = view(others.scan(dir, Date.now()), [], Date.now()).chats
  assert.equal(rest.length, 0)
  assert.deepEqual([c.tool, c.project, c.state, c.worked], ['Cursor', 'site', 'needs-you', 4])
  assert.doesNotMatch(c.why, /abc123secret/)
  assert.equal(view(others.scan(dir, Date.now() + 3_600_000), [], Date.now()).chats[0].state, 'needs-you')
  fs.rmSync(dir, { recursive: true })
})

test('chats hang as different plants, and each keeps its own', () => {
  const vine = require('../src/ui/vine.js')
  const ids = Array.from({ length: 9 }, (_, i) => `chat-${i}`)
  const kinds = ids.map(id => vine.kindOf(id, ids))
  assert.equal(new Set(kinds).size, 9)
  assert.deepEqual(ids.map(id => vine.kindOf(id, ids)), kinds)
})

test('a chat removed by hand stays away until it is asked something new', () => {
  const { isAway } = require('../src/core/state')
  assert.equal(isAway({ id: 'a', turnStart: 5 }, { a: { turn: 5 } }), true)
  assert.equal(isAway({ id: 'a', turnStart: 9 }, { a: { turn: 5 } }), false)
  assert.equal(isAway({ id: 'b', turnStart: 5 }, { a: { turn: 5 } }), false)
  assert.equal(isAway({ id: 'b' }, undefined), false)
})

test('Codex: a turn that ends in an error is stuck, and its own housekeeping is not a chat', () => {
  const at = new Date(NOW - 20_000).toISOString()
  const line = (type, payload) => ({ type, timestamp: at, payload })
  const asked = line('event_msg', { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text: 'fix the cart' }] } })
  const stateOf = s => view([{ ...s, id: 'c', source: 'codex', project: 'shop' }], [], NOW).chats[0]
  const hit = [asked, line('event_msg', { type: 'task_complete', error: { message: "You've hit your usage limit." } })].reduce(codex.apply, claude.blank())
  assert.deepEqual([stateOf(hit).state, stateOf(hit).why], ['stuck', "You've hit your usage limit."])
  const again = [line('event_msg', { type: 'task_started' }), asked, line('event_msg', { type: 'task_complete' })].reduce(codex.apply, hit)
  assert.equal(stateOf(again).state, 'done')
  assert.equal(codex.apply(claude.blank(), line('session_meta', { id: 'x', source: { internal: 'memory_consolidation' } })).child, true)
})

test('Gemini: waiting for permission names the step, not a plan', () => {
  const gemini = require('../src/core/gemini')
  const timestamp = new Date(NOW - 5_000).toISOString()
  const messages = new Map([['u', { id: 'u', type: 'user', timestamp, content: 'build it' }], ['g', { id: 'g', type: 'gemini', timestamp, content: '', toolCalls: [{ id: 't', name: 'run_shell_command', displayName: 'Shell', args: { command: 'npm test' }, status: 'awaiting_approval' }] }]])
  const [chat] = view([{ ...gemini.chatOf({ title: '', messages }), id: 'g', source: 'gemini', project: 'shop' }], [], NOW).chats
  assert.equal(chat.state, 'needs-you')
  assert.match(chat.why, /^Needs your OK: .*npm test/)
})

test('the side panel sits on the right edge, whole when open and a small tab when folded', () => {
  const { place } = require('../src/core/dock')
  const area = { x: 100, y: 30, width: 1440, height: 870 }
  assert.deepEqual(place(area, {}), { x: 1240, y: 30, width: 300, height: 870 })
  assert.deepEqual(place(area, { wide: true }), { x: 1140, y: 30, width: 400, height: 870 })
  assert.deepEqual(place(area, { folded: true }), { x: 1506, y: 401, width: 34, height: 128 })
})

test('the OpenCode connector writes a chat Chatlight can read', async () => {
  const { tracker } = await import('../../scripts/connect/opencode.js')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-'))
  const note = tracker(dir, '/x/shop')
  const send = (type, data = {}) => note({ type, data: { sessionID: 'ses_1', ...data } })
  send('session.inbox.enqueued', { item: { type: 'user', payload: { text: 'fix the cart' } } })
  send('session.tool.input.started', { callID: 'a', name: 'bash' })
  send('session.tool.failed', { callID: 'a', error: { message: 'exit 1' } })
  send('permission.asked')
  const others = require('../src/core/others')
  const [chat] = view(others.scan(dir, Date.now()), [], Date.now()).chats
  assert.deepEqual([chat.tool, chat.state, chat.asked, chat.project, chat.failed, chat.lastError], ['OpenCode', 'needs-you', 'fix the cart', 'shop', 1, 'bash: exit 1'])
  send('session.deleted')
  assert.equal(others.scan(dir, Date.now()).length, 0)
})

test('a request to close the column counts once, only while it is fresh, and presses only into Claude', () => {
  const column = require('../src/core/column')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ask-'))
  assert.equal(column.take(dir, Date.now()), false)
  fs.writeFileSync(path.join(dir, 'close-column'), '1')
  assert.deepEqual([column.take(dir, Date.now()), column.take(dir, Date.now())], [true, false])
  fs.writeFileSync(path.join(dir, 'close-column'), '1')
  assert.equal(column.take(dir, Date.now() + column.FRESH_MS + 1000), false)
  assert.equal(fs.existsSync(path.join(dir, 'close-column')), false)
  assert.match(column.SCRIPT.join(' '), /frontmost is true is "Claude" then keystroke "\\\\" using command down/)
})

test('harvesting earns XP, meets daily goals once, levels up, and undo takes it all back', () => {
  const xp = require('../src/core/xp')
  const noon = new Date(2027, 0, 1, 12).getTime()
  const settings = { xp: 0, herbarium: [] }
  const chat = (id, project, worked, failed = 0) => ({ id, project, title: id, worked, failed })
  const one = xp.harvest(settings, chat('a', 'shop', 100), noon)
  assert.deepEqual([one.gain, one.goals.length, one.level], [80, 1, 1]) // 10 + 40 capped + 10 clean, and the clean goal
  const two = xp.harvest(settings, chat('b', 'site', 5, 2), noon + 1000)
  assert.deepEqual([two.gain, two.levelUp, two.level], [35, true, 2]) // 15, and the two-projects goal
  const three = xp.harvest(settings, chat('c', 'shop', 0), noon + 2000)
  assert.deepEqual([three.gain, three.goals], [40, ['Harvest 3 flowers']])
  assert.equal(settings.xp, 155)
  assert.deepEqual(xp.standing(settings, noon + 3000).ranking.map(r => r.project), ['shop', 'site'])
  xp.undo(settings, 'c')
  assert.equal(settings.xp, 115)
  assert.equal(xp.standing(settings, noon + 3000).goals.find(g => g.name === 'Harvest 3 flowers').done, false)
})

test('a streak counts days in a row, ranks follow levels, and old pressed flowers carry over', () => {
  const xp = require('../src/core/xp')
  const noon = d => new Date(2027, 0, d, 12).getTime()
  assert.equal(xp.streak([{ at: noon(1) }, { at: noon(2) }, { at: noon(3) }], noon(4)), 3)
  assert.equal(xp.streak([{ at: noon(1) }], noon(4)), 0)
  assert.deepEqual([1, 10, 45, 100].map(xp.rank), ['Seed', 'Sprout', 'Bloom', 'Old Oak'])
  assert.deepEqual([1, 2, 99].map(xp.cost), [100, 104, 4669])
  const settings = { xp: null, herbarium: [{ id: 'a', at: noon(1), project: 'p', worked: 12 }] }
  xp.carryOver(settings)
  assert.deepEqual([settings.xp, settings.herbarium[0].xp], [22, 22])
})

test('a garden goes to seed only from level 100, and each generation earns a tenth more', () => {
  const xp = require('../src/core/xp')
  const noon = new Date(2027, 0, 1, 12).getTime()
  const total = Array.from({ length: 99 }, (_, i) => xp.cost(i + 1)).reduce((a, b) => a + b)
  const settings = { xp: total - 1, seeds: 0, herbarium: [] }
  assert.equal(xp.goToSeed(settings), false)
  assert.equal(xp.level(settings.xp).level, 99)
  settings.xp = total
  assert.equal(xp.level(settings.xp).level, 100)
  assert.equal(xp.standing(settings, noon).canSeed, true)
  assert.equal(xp.goToSeed(settings), true)
  assert.deepEqual([settings.xp, settings.seeds, xp.level(settings.xp).level, xp.standing(settings, noon).boost], [0, 1, 1, 10])
  assert.equal(xp.harvest(settings, { id: 'a', project: 'p', title: 't', worked: 30, failed: 0 }, noon).gain, 55 + 20) // 50 and a tenth, plus the clean goal
  assert.equal(xp.boost(50), 2)
})

test('the panel installer finds Claude inside the desktop app, and only the last step decides', async () => {
  const panel = require('../src/core/panel')
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'panel-'))
  assert.equal(panel.installed(home), false)
  const versions = ['2.1.9', '2.1.10'].map(v => path.join(home, 'Library', 'Application Support', 'Claude', 'claude-code', v, 'claude.app', 'Contents', 'MacOS'))
  for (const dir of versions) {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'claude'), '')
  }
  const found = panel.findClaude(home, { PATH: '' }, 'darwin')
  // A claude installed for the whole computer comes first; without one, the newest inside the app.
  if (!['/opt/homebrew/bin/claude', '/usr/local/bin/claude'].includes(found)) assert.equal(found, path.join(versions[1], 'claude'))
  const asked = []
  assert.equal(await panel.install('claude', async (_, args) => (asked.push(args[1]), args[1] === 'install')), true)
  assert.deepEqual(asked, ['marketplace', 'marketplace', 'install', 'uninstall', 'marketplace']) // the old name goes only after the new one is in
  const failed = []
  await panel.install('claude', async (_, args) => (failed.push(args[1]), false))
  assert.equal(failed.includes('uninstall'), false)
  assert.equal(await panel.install('claude', async () => false), false)
  fs.mkdirSync(path.join(home, '.claude', 'plugins'), { recursive: true })
  fs.writeFileSync(path.join(home, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { [panel.NAME]: [] } }))
  assert.equal(panel.installed(home), true)
})

test('the side panel reads a folder’s ideas and restores one with the same checker, for any tool', async () => {
  const ideas = require('../src/core/ideas')
  const { execFileSync } = require('node:child_process')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ideas-'))
  assert.deepEqual((await ideas.read(dir)).protected, [])
  const py = await ideas.findPython()
  assert.notEqual(py, '')
  const file = path.join(dir, 'ideas.md')
  fs.writeFileSync(file, '# Plan\n\n- Post every Monday\n')
  execFileSync(py, [path.join(__dirname, '..', '..', 'scripts', 'kmi.py'), '--project', dir, 'protect', 'ideas.md'])
  fs.writeFileSync(file, '# Plan\n\n- Post every Friday\n')
  const [change] = (await ideas.read(dir)).changes
  assert.match(change.before, /Monday/)
  assert.equal(await ideas.answer(dir, 'delete', change.id), false)
  assert.equal(await ideas.answer(dir, 'restore', '--all'), false)
  assert.equal(await ideas.answer(dir, 'restore', change.id), true)
  assert.match(fs.readFileSync(file, 'utf8'), /Monday/)
})
