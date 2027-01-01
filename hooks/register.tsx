import { backdrop, FALL_MS, LEAFY, LEAVING } from './look'
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { holder, EMPTY, FORGET_MS, LIVE_MS, add, askInto, askedText, endRequest, stepInto, storyFrom, takesPictures, describe, goalStep, goalsFrom, isDeclined, isUiFile, limitName, lineDiff, redact, short } from './panel'
import { draw, wayBack } from './view'
import type { Board, IdeaChange, Limit, Live } from '../types'

// The desktop app reads the seat asked for only when it first sees a panel, and drops it for an id it already knows. So a
// change of seat goes to the other id, which is new to it.
const PANE = 'skill-receipt'
const OTHER = 'skill-receipt-2'
const COMMAND = 'ideas-panel'
const TITLE = 'This chat'
const WARN_AT = 80
const SHOT_COMMAND = 'ideas-shot'

const board = atom({ plugin: 'keep-my-ideas', key: 'board' } as const, EMPTY, { shape: 'board-12' })

/** Writes only what differs: every write redraws the panel, which disturbs scrolling and restarts motion. */
const change = async ($: EngineInterface, fn: (now: Board) => Board) => {
  const was = await read($, board)
  if (JSON.stringify(fn(was)) !== JSON.stringify(was)) await update($, board, fn)
}

const problem = ($: EngineInterface, id: string, text: string) =>
  change($, now =>
    now.problems.some(p => p.id === id)
      ? now
      : {
          ...now,
          problems: [...now.problems, { id, text: short(text, 120) }].slice(-20),
          run: now.run && { ...now.run, errors: now.run.errors + 1 },
        },
  )

let python = 'python3'

/** Runs one of the plugin's scripts with Python 3, which Windows usually calls `python`. */
async function py($: EngineInterface, args: string[], options?: { timeoutMs: number }) {
  const first = await $.process.run([python, ...args], options).catch(() => null)
  // 9009 and 49 are what Windows answers for a `python3` that is only a link to its store.
  if (first && first.exitCode !== 9009 && first.exitCode !== 49 && first.exitCode !== 127) return first
  python = python === 'python3' ? 'python' : 'python3'

  return $.process.run([python, ...args], options)
}

async function kmi($: EngineInterface, args: string[]) {
  const { cwd } = await read($, board)
  const ran = await py($, [`${$.plugin.root}/scripts/kmi.py`, '--project', cwd || '.', ...args])
  if (ran.exitCode !== 0) throw new Error(ran.stderr.trim() || `exit ${ran.exitCode}`)

  return ran.stdout
}

async function refreshIdeas($: EngineInterface) {
  try {
    const status = JSON.parse(await kmi($, ['status', '--json'])) as { protected: string[]; changes: IdeaChange[] }
    const ideas = status.changes.map(c => ({
      ...c,
      before: redact(c.before),
      after: c.after === null ? null : redact(c.after),
    }))
    const note = status.protected.length === 0 ? 'No files are protected yet.' : ''
    const past: unknown = JSON.parse(await kmi($, ['history', '--json']).catch(() => '[]'))
    const history = (Array.isArray(past) ? (past as Board['history']) : [])
      .slice(0, 20)
      .map(h => ({ ...h, before: short(h.before), after: short(h.after) }))
    await change($, now => ({
      ...now,
      ideas,
      ideasNote: note,
      protected: status.protected,
      history,
      // a preview of a change that is gone or has changed since must not be confirmed
      preview: ideas.some(i => i.id === now.preview?.id) ? now.preview : null,
    }))
  } catch (error) {
    await change($, now => ({ ...now, ideasNote: short(`Could not check your ideas: ${String(error)}`, 160) }))
  }
}

async function answerIdea($: EngineInterface, action: 'keep' | 'restore', id: string) {
  try {
    await kmi($, [action, id])
    await refreshIdeas($)
    $.ui.toast(action === 'keep' ? 'Kept the new version' : 'Restored your version')
  } catch (error) {
    await problem($, `${action}-${id}`, `Could not ${action}: ${String(error)}`)
  }
}

/** Shows what Restore mine would change, before anything is written. */
async function previewRestore($: EngineInterface, id: string) {
  try {
    const lines = redact(await kmi($, ['restore', '--dry-run', id]))
      .split('\n')
      .filter(line => /^[-+ ]/.test(line) && !/^(---|\+\+\+) /.test(line))
      .slice(0, 20)
    await change($, now => ({ ...now, preview: { id, lines } }))
  } catch (error) {
    await problem($, `preview-${id}`, `Could not preview: ${String(error)}`)
  }
}

async function refreshAgents($: EngineInterface) {
  const list = await $.agent.list()
  const agents = list.map(a => ({
    id: a.id,
    name: a.name ?? a.type,
    status: a.taskStatus === 'failed' ? 'failed' : a.status,
    task: short(a.label || a.description, 60),
    model: a.model ?? '',
    tokens: a.tokenCount,
    startedAt: a.startTime,
    samples: a.tokenSamples ?? [],
  }))
  const was = await read($, board)
  if (JSON.stringify(was.agents) !== JSON.stringify(agents)) await change($, now => ({ ...now, agents }))
  for (const a of list) {
    if (a.taskStatus === 'failed') await problem($, `agent-${a.id}`, `Agent failed: ${a.name ?? a.type}, ${a.description}`)
  }
}

async function measure(
  $: EngineInterface,
  limits: { kind: string; percentUsed: number; resetsAt?: string }[],
  cost?: number,
  context?: number,
) {
  const seen: Limit[] = limits.map(l => ({ kind: l.kind, percent: l.percentUsed, resetsAt: l.resetsAt }))
  let fresh: Limit[] = []
  await change($, now => {
    // Decided as it is written: of two checks at the same moment only one may warn.
    fresh = seen.filter(l => l.percent >= WARN_AT && !now.warned.includes(`${l.kind} ${l.resetsAt ?? ''}`))

    return {
      ...now,
      limits: seen,
      cost: cost ?? now.cost,
      context: context ?? now.context,
      warned: [...now.warned, ...fresh.map(l => `${l.kind} ${l.resetsAt ?? ''}`)],
    }
  })
  for (const l of fresh) $.ui.toast(`Your ${limitName(l.kind)} limit is ${Math.round(l.percent)}% used`)
}

/** Keeps the goals list and the file changes up to date from tool calls. */
async function track(
  $: EngineInterface,
  tool: string,
  input: Record<string, unknown>,
  result: unknown,
  path: string,
  previous: string,
) {
  await change($, now => {
    const goals = goalStep(now.goals, { tool, input, result }).slice(-30)

    return goals === now.goals ? now : { ...now, goals }
  })
  if (path !== '' && /^(Edit|Write|NotebookEdit)$/.test(tool)) {
    const diff = lineDiff(tool === 'Write' ? previous : String(input.old_string ?? ''), String(input.new_string ?? input.content ?? input.new_source ?? ''))
    await change($, now => {
      const was = now.changes.find(c => c.file === path) ?? { file: path, added: 0, removed: 0, edits: 0 }
      const next = { file: path, added: was.added + diff.added, removed: was.removed + diff.removed, edits: was.edits + 1 }

      return { ...now, changes: [...now.changes.filter(c => c.file !== path), next].slice(-20) }
    })
  }
}

/** Codex writes its counts to local files; none there means none shown. */
async function refreshCodex($: EngineInterface) {
  try {
    const ran = await py($, [`${$.plugin.root}/scripts/codex.py`], { timeoutMs: 20_000 })
    if (ran.exitCode !== 0) return
    const codex = JSON.parse(ran.stdout) as Board['codex']
    await change($, now => ({ ...now, codex }))
  } catch {
    // No Codex usage to show.
  }
}

async function shot($: EngineInterface, args: string[]) {
  const { cwd } = await read($, board)
  const ran = await py($, [`${$.plugin.root}/scripts/shot.py`, '--project', cwd || '.', ...args], {
    timeoutMs: 40_000,
  })
  if (ran.exitCode !== 0) throw new Error(ran.stderr.trim() || `exit ${ran.exitCode}`)

  return JSON.parse(ran.stdout) as { path: string; page: string; same: boolean }
}

/** The "before" picture, taken once, ahead of the first UI edit of a reply. */
async function shootBefore($: EngineInterface) {
  const now = (await read($, board)).shot
  if (now.target === '' || (now.before !== '' && now.after === '')) return
  try {
    const { path } = await shot($, ['take', now.target, 'before'])
    await change($, b => ({ ...b, shot: { ...b.shot, before: path, after: '', page: '', note: 'Waiting for the reply to finish.' } }))
  } catch (error) {
    await change($, b => ({ ...b, shot: { ...b.shot, note: short(`No screenshot: ${String(error)}`, 160) } }))
  }
}

async function shootAfter($: EngineInterface) {
  const now = (await read($, board)).shot
  if (now.before === '' || now.after !== '') return
  try {
    const { path } = await shot($, ['take', now.target, 'after'])
    const made = await shot($, ['compare', now.before, path])
    const note = made.same ? 'The page looks the same.' : 'The page looks different.'
    await change($, b => ({ ...b, shot: { ...b.shot, after: path, page: made.page, isSame: made.same, note } }))
  } catch (error) {
    await change($, b => ({ ...b, shot: { ...b.shot, note: short(`No screenshot: ${String(error)}`, 160) } }))
  }
}

/** The board belongs to one chat. After /clear or a resume the same process shows another one, so it starts over and reads that chat. */
async function own($: EngineInterface) {
  const id = await $.session.id()
  const was = await read($, board)
  if (was.me === id) return
  const fresh = was.me === '' ? was : { ...EMPTY, cwd: was.cwd, shot: was.shot, limits: was.limits, warned: was.warned, codex: was.codex, protected: was.protected, history: was.history, hidden: was.hidden, placed: was.placed, garden: was.garden, pane: was.pane, pictureButtons: was.pictureButtons, app: was.app }
  const rows = was.me === '' && was.requests.length > 0 ? [] : await $.session.messages().catch(() => [])
  await change($, () => ({ ...storyFrom(fresh, Array.isArray(rows) ? (rows as never) : []), me: id }))
  await facts($)
}

/** Downloading the panel offers Chatlight too. Nothing is fetched until the person presses the button. */
async function findApp($: EngineInterface) {
  const { app } = await read($, board)
  if (app === 'installed' || app === 'installing') return
  const ran = await $.process.run(['sh', `${$.plugin.root}/install.sh`, '--has-app'], { timeoutMs: 5000 }).catch(() => null)
  // 1 is a Mac without it. Anything else, there is nothing to offer here.
  const found = ran?.exitCode === 1 ? (app === 'failed' ? 'failed' : 'missing') : ran?.exitCode === 0 ? 'installed' : ''
  if (found !== app) await change($, now => ({ ...now, app: found }))
}

async function getApp($: EngineInterface) {
  if ((await read($, board)).app === 'installing') return
  await change($, now => ({ ...now, app: 'installing' }))
  const ran = await $.process.run(['sh', `${$.plugin.root}/install.sh`, '--app-only'], { timeoutMs: 600_000 }).catch(() => null)
  const ok = ran?.exitCode === 0
  await change($, now => ({ ...now, app: ok ? 'installed' : 'failed' }))
  $.ui.toast(ok ? 'Chatlight is running. Push the cursor to the top middle of your screen.' : 'Chatlight did not install. You can download it from the releases page on GitHub.')
}

/** What kind of chat this is: its model and git branch. */
async function facts($: EngineInterface) {
  const model = await $.session.model().catch(() => '')
  const { cwd } = await read($, board)
  const git = await $.process.run(['git', '-C', cwd || '.', 'rev-parse', '--abbrev-ref', 'HEAD'], { timeoutMs: 5000 }).catch(() => null)
  const version = await $.session.version().then(v => String(v.version), () => '')
  const branch = git && git.exitCode === 0 && /^[\w./-]+$/.test(git.stdout.trim()) ? git.stdout.trim() : ''
  await change($, now => ({ ...now, model: typeof model === 'string' ? model : '', branch, pictureButtons: takesPictures(version) }))
}

async function refreshUsage($: EngineInterface) {
  const usage = await $.session.usage()
  await measure($, usage.rateLimits, usage.cost?.usd, usage.context?.percent)
  await change($, now => ({
    ...now,
    startedAt: usage.startedAt || now.startedAt,
    contextTokens: usage.context?.tokens ?? now.contextTokens,
    contextWindow: usage.context?.window ?? now.contextWindow,
  }))
}

async function refreshGoals($: EngineInterface) {
  // Later steps are followed one by one. Reading a long chat again and again would slow it down.
  if ((await read($, board)).goals.length > 0) return
  const rows = await $.session.messages()
  if (!Array.isArray(rows)) return
  const goals = goalsFrom(rows.flatMap(row => row.toolUses))
  const was = await read($, board)
  if (goals.length > 0 && JSON.stringify(was.goals) !== JSON.stringify(goals)) await change($, now => ({ ...now, goals }))
}

const LIVE = 'live:'

/** Tells the other sessions how this one is doing, through the store they all share. */
async function publish($: EngineInterface) {
  await own($) // first, or a chat read back late would be taken for known
  const b = await read($, board)
  const id = b.me
  const last = b.activity.at(-1) ?? ''
  const mine: Live = {
    id,
    project: b.cwd.split(/[\\/]/).pop() || 'Unknown folder',
    asked: b.asked,
    state: b.busy ? 'working' : last.startsWith('✗') ? 'stuck' : 'ready',
    worked: b.worked,
    failed: b.failed,
    lastWorked: b.lastWorked,
    lastFailed: b.lastFailed,
    at: await $.clock.now(),
  }
  await $.store.set(`${LIVE}${id}`, mine)
}

/** Reads every running session's report. The report time is left out, so a quiet session causes no redraw. */
async function refreshLive($: EngineInterface) {
  const time = await $.clock.now()
  const live: Live[] = []
  for (const key of await $.store.keys()) {
    if (!key.startsWith(LIVE)) continue
    const one = (await $.store.get(key)) as Live | undefined
    if (!one || time - one.at > FORGET_MS) await $.store.delete(key)
    else if (time - one.at <= LIVE_MS) live.push({ ...one, at: 0 })
  }
  live.sort((a, b) => a.id.localeCompare(b.id))
  await change($, now => ({ ...now, live }))
}

/** Never let the shared list get in the way of the session's own work. */
const report = ($: EngineInterface) =>
  publish($)
    .then(() => refreshLive($))
    .catch(() => {})

const TICK_MS = 2000
let isBusy = false
let beat = 0

/** Keeps the panel current while Claude works, not only when a reply ends. */
async function tick($: EngineInterface) {
  if (isBusy) return // a slow check must not pile up on the next one
  isBusy = true
  try {
    beat += 1
    await own($).catch(() => {})
    await follow($).catch(() => {})
    await refreshAgents($).catch(() => {})
    if (beat % 3 === 0) await refreshLive($).catch(() => {})
    // A heartbeat, so the others know this session is still open.
    if (beat % 5 === 0) await publish($).catch(() => {})
    if (beat % 5 === 0) {
      await refreshIdeas($)
      await refreshUsage($).catch(() => {})
    }
    if (beat % 30 === 5) await refreshGoals($).catch(() => {})
    if (beat % 15 === 0) await facts($).catch(() => {})
    if (beat % 15 === 0) await findApp($).catch(() => {})
    if (beat % 30 === 0) await refreshCodex($)
  } finally {
    isBusy = false
  }
}

const wantsPanel = async ($: EngineInterface) => (await $.store.get('everySession').catch(() => true)) !== false

/** Where the panel sits: beside the chat or over the whole window. Off the screen is `hide`. */
type Seat = 'side' | 'full'

async function seat($: EngineInterface, to: Seat) {
  // Leaving the whole window for the side needs a fresh start: a seat is only asked for as it opens.
  const from = (await read($, board)).pane
  const pane = from === PANE ? OTHER : PANE
  await $.ui.close({ id: from }).catch(() => {})
  await change($, now => ({ ...now, hidden: false, pane }))
  place.forget() // a new seat starts at its top
  // 'full' is newer than some versions' types; those that do not know it open the panel beside the chat.
  const placement = 'full' as 'widget'
  const opened = await $.ui.open({ id: pane, title: TITLE, ...(to === 'side' ? {} : { placement }) })
  await change($, now => ({ ...now, placed: opened.isPlaced }))
  if (!opened.isPlaced) $.ui.toast(short(`The panel could not open here. ${opened.reason}`, 200))
}

/** The leafy window: garden colours and vines over the whole app. It takes the place of any other look, so it is there
 *  only for a person who pressed for it. Clearing it lets the leaves fall before the look is taken off. */
async function grow($: EngineInterface, wanted: boolean) {
  await change($, now => ({ ...now, garden: wanted }))
  if (!wanted) {
    await $.theme.set(LEAVING).catch(() => {})
    $.clock.after(FALL_MS, () => void read($, board).then(now => (now.garden ? undefined : $.theme.clear())).catch(() => {}))

    return
  }
  const out = await $.theme.set(LEAFY)
  if (!out.isDrawn) $.ui.toast(short(`The leafy window could not be drawn here. ${out.reason}`, 200))
}

/** The choice is one for all chats: each open one follows it. */
async function follow($: EngineInterface) {
  const wanted = (await $.store.get('garden')) === true
  if (wanted !== (await read($, board)).garden) await grow($, wanted)
}

async function hide($: EngineInterface) {
  await change($, now => ({ ...now, hidden: true }))
  await $.ui.close({ id: (await read($, board)).pane })
}

async function open($: EngineInterface) {
  const opened = await $.ui.open({ id: (await read($, board)).pane, title: TITLE })
  await change($, now => ({ ...now, placed: opened.isPlaced }))
  await own($).catch(() => {})
  await findApp($).catch(() => {})
  await refreshIdeas($)
  await refreshAgents($)
  await refreshCodex($)
  await refreshUsage($).catch(() => {})
  await refreshGoals($).catch(() => {})
  await report($)
  const updatedAt = await $.clock.now()
  await change($, now => ({ ...now, updatedAt }))

  return opened
}

const place = holder()

/** Runs what a button does, then puts the person back on the row they pressed it from. */
const holding =
  <A extends unknown[]>($: EngineInterface, run: (...args: A) => unknown) =>
  async (...args: A): Promise<void> => {
    const mark = place.press()
    await run(...args)
    if (!mark) return
    const back = async (): Promise<void> => {
      if (!place.stillWanted(mark)) return
      place.ask(mark.row)
      await $.ui.scroll({ in: (await read($, board)).pane, to: 'start' }).catch(() => {})
      place.ask(null)
    }
    // Twice: the redraw may still be on its way at the first.
    for (const ms of [120, 450]) $.clock.after(ms, () => void back().catch(() => {}))
  }

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: COMMAND, description: 'Show what needs you, agents, usage and skill receipts' })
    await change($, now => ({ ...now, cwd: now.cwd || e.cwd }))
    await $.command.register({
      name: SHOT_COMMAND,
      description: 'Screenshot a page before and after UI changes: give a web address or a file, or "off"',
    })
    const target = await $.store.get(`shot:${e.cwd}`).catch(() => undefined)
    if (typeof target === 'string') await change($, now => ({ ...now, shot: { ...now.shot, target } }))
    if ((await $.store.get('garden').catch(() => false)) === true) void grow($, true).catch(() => {})
    $.clock.every(TICK_MS, () => void tick($).catch(() => {}))
    // Every session gets the panel, unless the person turned that off. Not awaited: it must not slow the start.
    // The desktop app starts sessions as not interactive and attaches afterwards: see session.attach.
    if (e.isInteractive && (await wantsPanel($)) && !(await read($, board)).hidden) void open($).catch(() => {})
    else void report($)

    return next(e)
  })

  on('ui.render', { component: 'Backdrop' }, ($, e, next) => {
    if (e.props.plugin !== 'keep-my-ideas' || e.surface !== 'desktop') return next(e)
    const { Svg } = $.ui.resolve(e)

    return <Svg source={backdrop(e.props.scene === 'garden-leaving')} alt="Leaves" isInteractive />
  })

  on('session.attach', async ($, e, next) => {
    const out = await next(e)
    if ((await wantsPanel($)) && !(await read($, board)).hidden) void open($).catch(() => {})

    return out
  })

  on('session.end', async ($, e, next) => {
    await $.store.delete(`${LIVE}${e.sessionId}`).catch(() => {})

    return next(e)
  })

  // Closed by the person: stay closed in this chat. Other chats keep theirs.
  on('ui.close', async ($, e, next) => {
    const out = await next(e)
    if ((e.id === PANE || e.id === OTHER) && e.origin.kind === 'person') await change($, now => ({ ...now, hidden: true }))

    return out
  })

  on('prompt.submit', async ($, e, next) => {
    const text = e.isMeta ? '' : askedText(e.text)
    if (text !== '') {
      await own($).catch(() => {})
      const at = await $.clock.now()
      await change($, now => askInto(now, text, at))
    }

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    const out = await next(e)
    if (e.agentId === undefined) {
      await change($, now => ({ ...now, busy: true }))
      await report($)
    }

    return out
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const asked = e.args.trim()
    if (asked === 'always off' || asked === 'always on') {
      await $.store.set('everySession', asked === 'always on')

      return { text: asked === 'always on' ? 'The panel will open in every session.' : 'New sessions will start without the panel.' }
    }
    if (asked === 'auto off' || asked === 'auto on') {
      await $.store.set('autoOpen', asked === 'auto on')

      return { text: asked === 'auto on' ? 'The panel will open when a skill runs.' : 'The panel will only open when you ask.' }
    }
    await change($, now => ({ ...now, hidden: false }))
    if (asked === 'full' || asked === 'side') {
      await seat($, asked)

      return { text: asked === 'full' ? 'The panel fills the window. Press Escape to come back.' : 'Panel moved.' }
    }
    if (asked === 'leaves') {
      const wanted = !(await read($, board)).garden
      await $.store.set('garden', wanted)
      await grow($, wanted)

      return { text: wanted ? 'The leaves are growing, in every chat. /ideas-panel leaves clears them.' : 'Clearing the leaves.' }
    }
    if (asked === 'hide') {
      await hide($)

      return { text: 'Panel hidden in this chat.' }
    }
    await open($)

    return { text: 'Panel opened.' }
  })

  on('command.run', { command: SHOT_COMMAND }, async ($, e) => {
    const target = e.args.trim()
    const { cwd, shot: was } = await read($, board)
    if (target === '') return { text: was.target ? `Screenshots are on for ${was.target}` : `Use /${SHOT_COMMAND} <address or file>` }
    const next = target === 'off' ? '' : target
    await $.store.set(`shot:${cwd}`, next)
    await change($, now => ({ ...now, shot: { ...EMPTY.shot, target: next } }))
    await open($)

    return { text: next ? `Will screenshot ${next} before and after UI changes.` : 'Screenshots are off.' }
  })

  on('skill.prompt', async ($, e, next) => {
    const startedAt = await $.clock.now()
    await change($, now => ({
      ...now,
      // A second skill ends the first one's receipt.
      receipts: now.run ? [{ ...now.run, endedAt: startedAt }, ...now.receipts].slice(0, 10) : now.receipts,
      run: { skill: e.skill, startedAt, files: [], errors: 0, agents: [], tokens: {} },
    }))

    // The panel is part of this skill, so running the skill always opens it. For other skills the user can turn that off.
    const isOurs = /(^|:)keep-my-ideas$/.test(e.skill)
    if (isOurs || (await $.store.get('autoOpen').catch(() => true)) !== false) {
      // The app may hold back a panel nobody asked for, so say how to get it rather than failing quietly.
      const opened = await open($).catch((error: unknown) => ({ isPlaced: false as const, reason: String(error) }))
      if (isOurs && !opened.isPlaced) $.ui.toast(short(`Press Open panel above the message box, or type /${COMMAND}. ${opened.reason}`, 200))
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const asked = e as unknown as Record<string, unknown>
    if (/^(Edit|Write)$/.test(e.tool) && isUiFile(String(asked.file_path ?? ''))) await shootBefore($).catch(() => {})
    // A Write replaces the file, so read what it held to count lines properly.
    const previous = e.tool === 'Write' ? await $.fs.read(String(asked.file_path)).catch(() => '') : ''
    const ran = await next(e)
    const input = e as unknown as Record<string, unknown>
    const path = String(input.file_path ?? input.notebook_path ?? '')
    const what = describe(e.tool, input)
    const declined = ran.isError === true && isDeclined(ran.text)
    const failed = !declined && (ran.deny !== undefined || ran.isError === true)
    const done = !declined && !failed
    const edited = done && path !== '' && /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(e.tool)
    const line = short(`${declined ? '⊘' : failed ? '✗' : '✓'} ${what}`)
    const agent = typeof input.agentId === 'string' ? input.agentId : 'main'
    if (done) await track($, e.tool, input, ran.result, path, String(previous))
    await change($, was => stepInto(was, { tool: e.tool, path, done, failed, what }))
    await change($, now => ({
      ...now,
      activity: [...now.activity, line].slice(-30),
      doing: {
        ...now.doing,
        [agent]: {
          last: line,
          calls: (now.doing[agent]?.calls ?? 0) + 1,
          marks: `${now.doing[agent]?.marks ?? ''}${declined ? '-' : failed ? 'x' : '+'}`.slice(-24),
        },
      },
      run:
        now.run && edited && !now.run.files.includes(path)
          ? { ...now.run, files: [...now.run.files, path] }
          : now.run,
    }))
    if (failed) {
      await problem($, e.tool_use_id, `${ran.deny !== undefined ? 'Blocked: ' : ''}${what}`)
      await report($)
    }

    return ran
  })

  on('turn.complete', async ($, e, next) => {
    const agent = e.agentId
    if (e.usage) {
      const used = e.usage
      await change($, now => ({
        ...now,
        models: add(now.models, used.model, used),
        byAgent: add(now.byAgent, agent ?? 'main', used),
        run: now.run && {
          ...now.run,
          tokens: add(now.run.tokens, used.model, used),
          agents: agent && !now.run.agents.includes(agent) ? [...now.run.agents, agent] : now.run.agents,
        },
      }))
    }
    if (e.reason === 'error' || e.reason === 'refusal') {
      await problem($, `turn-${e.turnId}`, `${agent ? 'An agent' : 'A reply'} ended with ${e.reason === 'error' ? 'an error' : 'a refusal'}`)
    }
    const out = await next(e)
    await refreshAgents($)
    if (agent === undefined) {
      const over = await $.clock.now()
      await change($, now => endRequest({ ...now, busy: false }, e.reason === 'error' || e.reason === 'refusal' ? 'failed' : e.isAborted ? 'stopped' : 'done', over))
      await report($)
      await refreshIdeas($)
      await shootAfter($)
      await refreshCodex($)
      await refreshUsage($).catch(() => {})
      const endedAt = await $.clock.now()
      const { run, ideas } = await read($, board)
      if (run) await change($, now => ({ ...now, run: null, receipts: [{ ...run, endedAt }, ...now.receipts].slice(0, 10) }))
      if (ideas.length > 0) $.ui.toast(`${ideas.length} idea change(s) need you: /${COMMAND}`)
    }

    return out
  })

  on('session.measure', async ($, e, next) => {
    // For Chatlight, the strip at the top of the screen: only percentages and reset times, in a file on this computer.
    const home = (await $.env.get('HOME').catch(() => undefined)) ?? (await $.env.get('USERPROFILE').catch(() => undefined))
    if (home && e.rateLimits.length > 0) await $.fs.write(`${home}/.chatlight/claude-limits.json`, JSON.stringify({ limits: e.rateLimits })).catch(() => {})
    await measure($, e.rateLimits, e.cost?.usd, e.context?.percent)

    return next(e)
  })

  // Hidden is not gone: a flag above the message box opens the panel again with one press.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.plugin !== 'keep-my-ideas' || e.props.hasSurvey) return next(e)
    const b = await read($, board)
    if (b.me === '' || (b.placed && !b.hidden)) return next(e)

    return wayBack($, e, b, async () => {
      await change($, now => ({ ...now, hidden: false }))
      await open($)
    })
  })

  // Remembers where the person is, and sends the panel back there when `holding` asks.
  on('ui.scroll', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE && e.requestId !== OTHER) return next(e)
    const asked = place.asked()
    if (e.origin.kind === 'plugin' && asked !== null) return next({ ...e, offset: Math.min(asked, Math.max(0, e.contentRows - e.bodyRows)) })
    const out = await next(e)
    if (e.origin.kind === 'person') place.scrolled(e.offset)

    return out
  })

  on('ui.render', { component: 'Pane' }, async ($, e, next) => {
    if (e.requestId !== PANE && e.requestId !== OTHER) return next(e)

    return draw($, e, await read($, board), await $.clock.now(), {
      preview: holding($, (id: string) => previewRestore($, id)),
      cancel: holding($, () => change($, now => ({ ...now, preview: null }))),
      restore: holding($, (id: string) => answerIdea($, 'restore', id)),
      toggle: holding($, () => change($, now => ({ ...now, details: !now.details }))),
      keep: holding($, (id: string) => answerIdea($, 'keep', id)),
      clear: holding($, () => change($, now => ({ ...now, problems: [] }))),
      refresh: holding($, () => refreshIdeas($)),
      seat: to => seat($, to),
      hide: async () => {
        await hide($)
        // The app keeps its side column open after a plugin closes a panel. Chatlight, if the person turned that on,
        // closes it: this only leaves the request.
        if ((e.props as { placement?: string }).placement === 'full') return
        const home = await $.env.get('HOME').catch(() => undefined)
        if (home) await $.fs.write(`${home}/.chatlight/ask/close-column`, String(await $.clock.now())).catch(() => {})
      },
      grow: holding($, async (wanted: boolean) => {
        await $.store.set('garden', wanted)
        await grow($, wanted)
      }),
      getApp: holding($, () => getApp($)),
      compare: async () => {
        const { shot: now } = await read($, board)
        await shot($, ['open', now.page]).catch(error => problem($, 'open-shot', `Could not open it: ${String(error)}`))
      },
      rename: id => change($, now => ({ ...now, renaming: id })),
      named: (id, value) => {
        const name = short(value, 24)

        return change($, now => ({
          ...now,
          renaming: '',
          nicknames: name ? { ...now.nicknames, [id]: name } : now.nicknames,
        }))
      },
    })
  })
}
