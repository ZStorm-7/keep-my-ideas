// Plain functions the panel uses. Nothing here touches the engine.
import type { Board, Request, Tokens } from '../types'

export const EMPTY: Board = {
  cwd: '',
  ideas: [],
  ideasNote: '',
  problems: [],
  agents: [],
  nicknames: {},
  renaming: '',
  activity: [],
  goals: [],
  changes: [],
  doing: {},
  models: {},
  byAgent: {},
  limits: [],
  warned: [],
  cost: null,
  run: null,
  codex: { sessions: 0, models: {}, limits: [] },
  shot: { target: '', before: '', after: '', page: '', isSame: false, note: '' },
  receipts: [],
  beat: 0,
  updatedAt: 0,
  context: null,
  protected: [],
  history: [],
  preview: null,
  details: false,
  me: '',
  live: [],
  busy: false,
  asked: '',
  worked: 0,
  failed: 0,
  lastWorked: '',
  lastFailed: '',
  requests: [],
  kinds: {},
  model: '',
  branch: '',
  startedAt: 0,
  contextTokens: 0,
  contextWindow: 0,
  hidden: false,
  placed: false,
  garden: false,
  pane: 'skill-receipt',
  pictureButtons: false,
  app: '',
}

const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '[hidden key]'],
  [/\b(sk|pk|rk)[-_][A-Za-z0-9_-]{8,}/g, '[hidden]'],
  [/\b(ghp|gho|ghs|ghu|github_pat|xox[abprs])[-_][A-Za-z0-9_-]{8,}/g, '[hidden]'],
  [/\bAKIA[0-9A-Z]{16}\b/g, '[hidden]'],
  [/\bAIza[0-9A-Za-z_-]{20,}/g, '[hidden]'],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[hidden]'],
  [/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, '$1[hidden]'],
  [/(:\/\/[^\s/:@]+:)[^\s/@]+@/g, '$1[hidden]@'],
  [/([A-Za-z0-9_]*(?:key|token|secret|password|passwd|pwd)[A-Za-z0-9_]*["']?\s*[=:]\s*|--(?:password|token|api-key)\s+)("[^"]*"|'[^']*'|[^\s"']+)/gi, '$1[hidden]'],
]

/** A session that has not reported for this long is taken to be closed. */
export const LIVE_MS = 60_000
export const FORGET_MS = 86_400_000

export const redact = (text: string): string =>
  SECRETS.reduce((out, [pattern, swap]) => out.replace(pattern, swap), text)

/** Hide secrets first, then shorten, so a cut never leaves half a key showing. */
export const short = (text: string, max = 80): string => {
  const line = redact(text).replace(/\s+/g, ' ').trim()

  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

export type Used = {
  input_tokens: number
  output_tokens: number
  cache_read_input_tokens: number
  cache_creation_input_tokens: number
}

export const add = (to: Record<string, Tokens>, key: string, used: Used): Record<string, Tokens> => {
  const was = to[key] ?? { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

  return {
    ...to,
    [key]: {
      input: was.input + used.input_tokens,
      output: was.output + used.output_tokens,
      cacheRead: was.cacheRead + used.cache_read_input_tokens,
      cacheWrite: was.cacheWrite + used.cache_creation_input_tokens,
    },
  }
}

export const count = (n: number): string =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`

export const tokenLine = (t: Tokens): string =>
  `in ${count(t.input)} · out ${count(t.output)} · cached ${count(t.cacheRead)}`

export const minutes = (ms: number): string =>
  ms < 60_000 ? `${Math.max(0, Math.round(ms / 1000))}s` : ms < 3_600_000 ? `${Math.round(ms / 60_000)}m` : `${Math.floor(ms / 3_600_000)}h ${Math.floor((ms % 3_600_000) / 60_000)}m`

export const limitName = (kind: string): string =>
  kind === 'five_hour' ? '5-hour' : kind === 'seven_day' ? 'weekly' : kind.replace(/_/g, ' ')

const words = (name: string): string => name.replace(/[_-]+/g, ' ').trim()

/** A tool call in words a person can read, not the raw command. */
export const describe = (tool: string, input: Record<string, unknown>): string => {
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool)
  if (mcp) {
    // Some connectors are named only by a long id, which tells the reader nothing.
    const server = /^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(mcp[1]!) ? 'Connector' : words(mcp[1]!)

    return `${server}: ${words(mcp[2]!)}`
  }
  const path = String(input.file_path ?? input.notebook_path ?? '')
  if (path !== '') return `${tool} ${path.split(/[\\/]/).pop()}`
  const said = String(input.description ?? input.command ?? '')

  return said === '' ? tool : tool === 'Bash' ? said : `${tool}: ${said}`
}

export type Step = { tool: string; input: Record<string, unknown>; result?: unknown }

type Goals = { id: string; text: string; status: string }[]

/** The desktop app's plan tool: the whole list as `items`, then `advance`, `done` or `start`. */
const planStep = (goals: Goals, input: Record<string, unknown>): Goals => {
  let next = goals
  if (Array.isArray(input.items)) {
    next = (input.items as unknown[]).map((item, i) => {
      const one = (typeof item === 'string' ? { title: item } : item) as Record<string, unknown>
      const text = one.title ?? one.content ?? one.text ?? one.step ?? one.label ?? `Step ${i + 1}`

      return { id: String(one.id ?? i + 1), text: short(String(text), 60), status: String(one.status ?? 'pending') }
    })
  }
  // A step is named by its id, its text, or its place in the list (from 1).
  const mark = (which: unknown, status: string) => {
    for (const ref of [which].flat()) {
      if (ref === undefined || ref === null || typeof ref === 'boolean') continue
      const found = next.findIndex((g, i) => g.id === String(ref) || g.text === String(ref) || String(i + 1) === String(ref))
      if (found >= 0) next = next.map((g, i) => (i === found ? { ...g, status } : g))
    }
  }
  if (input.advance) {
    const now = next.findIndex(g => g.status === 'in_progress')
    if (now >= 0) next = next.map((g, i) => (i === now ? { ...g, status: 'completed' } : g))
    const after = next.findIndex(g => g.status === 'pending')
    if (after >= 0) next = next.map((g, i) => (i === after ? { ...g, status: 'in_progress' } : g))
  }
  mark(input.done, 'completed')
  mark(input.start, 'in_progress')

  return next
}

/** One tool call's effect on the task list. */
export const goalStep = (goals: Goals, { tool, input, result }: Step): Goals => {
  if (tool.endsWith('update_plan')) return planStep(goals, input)
  if (tool === 'TodoWrite' && Array.isArray(input.todos)) {
    return (input.todos as { content: string; status: string }[]).map((t, i) => ({ id: `todo-${i}`, text: short(t.content, 60), status: t.status }))
  }
  const made = tool === 'TaskCreate' ? (result as { task?: { id: string; subject: string } } | undefined)?.task : undefined
  if (made) return [...goals.filter(g => g.id !== made.id), { id: made.id, text: short(made.subject, 60), status: 'pending' }]
  if (tool === 'TaskUpdate') {
    const id = String(input.taskId)

    return input.status === 'deleted'
      ? goals.filter(g => g.id !== id)
      : goals.map(g =>
          g.id !== id
            ? g
            : {
                ...g,
                status: typeof input.status === 'string' ? input.status : g.status,
                text: typeof input.subject === 'string' ? short(input.subject, 60) : g.text,
              },
        )
  }

  return goals
}

/** Rebuilds the task list from the conversation, for lists made before the panel was watching. */
export const goalsFrom = (steps: Step[]): Goals => steps.reduce(goalStep, [] as Goals).slice(-30)

/** Repeated errors become one line with a count. Newest last. */
export const grouped = (texts: string[]): { text: string; times: number }[] => {
  const seen = new Map<string, number>()
  for (const text of texts) {
    const times = (seen.get(text) ?? 0) + 1
    seen.delete(text)
    seen.set(text, times)
  }

  return [...seen].map(([text, times]) => ({ text, times }))
}

/** What Claude Code reports when the person says no, or stops the call: their choice, not a failure. */
export const isDeclined = (text: unknown): boolean =>
  typeof text === 'string' && /^(The user doesn't want to proceed with this tool use|\[Request interrupted by user)/.test(text)

/** Lines that are only in the new text, and only in the old one. */
export const lineDiff = (before: string, after: string): { added: number; removed: number } => {
  const left = new Map<string, number>()
  const lines = (text: string) => (text === '' ? [] : text.replace(/\n$/, '').split('\n'))
  for (const line of lines(before)) left.set(line, (left.get(line) ?? 0) + 1)
  let added = 0
  for (const line of lines(after)) {
    const n = left.get(line) ?? 0
    if (n > 0) left.set(line, n - 1)
    else added++
  }

  return { added, removed: [...left.values()].reduce((sum, n) => sum + n, 0) }
}

/** 2.1.358 is the first version tried that takes a picture inside a button. */
export const takesPictures = (version: string): boolean => {
  const [a = 0, b = 0, c = 0] = version.split(/[.-]/).map(Number)

  return a > 2 || (a === 2 && (b > 1 || (b === 1 && c >= 358)))
}

/** What sort of step a tool call is, in the panel's words. */
export const kindOf = (tool: string): string =>
  /^(Read|Grep|Glob|LS|NotebookRead)$/.test(tool)
    ? 'looked'
    : /^(Edit|Write|MultiEdit|NotebookEdit)$/.test(tool)
      ? 'edited'
      : /^(Bash|BashOutput|PowerShell)$/.test(tool)
        ? 'ran'
        : /^(WebSearch|WebFetch)$/.test(tool)
          ? 'web'
          : /^(Agent|Task|Workflow)$/.test(tool)
            ? 'helpers'
            : 'other'

/** What the person typed, or '' for a command or a notice from the app. */
export const askedText = (text: string): string => {
  const said = text.trim()

  // A long chat is carried on from a summary that arrives as if the user had typed it.
  return said === '' || /^[/<[]/.test(said) || said.startsWith('This session is being continued from a previous conversation') ? '' : short(said, 140)
}

export type StepResult = { tool: string; path: string; done: boolean; failed: boolean; what: string }

/** One step's effect on the chat's story. Everything in the panel that counts steps goes through here. */
export const stepInto = (b: Board, step: StepResult): Board => {
  const last = b.requests[b.requests.length - 1]
  const edited = step.done && step.path !== '' && kindOf(step.tool) === 'edited'
  const requests = last
    ? [
        ...b.requests.slice(0, -1),
        {
          ...last,
          worked: last.worked + (step.done ? 1 : 0),
          failed: last.failed + (step.failed ? 1 : 0),
          files: edited && !last.files.includes(step.path) ? [...last.files, step.path].slice(-20) : last.files,
        },
      ]
    : b.requests
  const kind = kindOf(step.tool)

  return {
    ...b,
    requests,
    kinds: { ...b.kinds, [kind]: (b.kinds[kind] ?? 0) + 1 },
    worked: b.worked + (step.done ? 1 : 0),
    failed: b.failed + (step.failed ? 1 : 0),
    lastWorked: step.done ? short(step.what, 60) : b.lastWorked,
    lastFailed: step.failed ? short(step.what, 60) : b.lastFailed,
  }
}

export const askInto = (b: Board, text: string, at: number): Board => {
  const open: Request = { id: `r${(Number(b.requests[b.requests.length - 1]?.id.slice(1)) || 0) + 1}`, text, at, endedAt: 0, worked: 0, failed: 0, files: [], state: 'working' }

  return { ...b, asked: short(text, 60), requests: [...b.requests.map(r => (r.state === 'working' ? { ...r, endedAt: at, state: 'done' as const } : r)), open].slice(-30) }
}

export const endRequest = (b: Board, state: Request['state'], at: number): Board => ({
  ...b,
  requests: b.requests.map((r, i) => (i === b.requests.length - 1 && r.state === 'working' ? { ...r, state, endedAt: at } : r)),
})

type Row = { role: string; text: string; toolUses: { tool: string; input: Record<string, unknown>; text?: string; isError?: true }[]; toolResults?: unknown[] }

/** Reads the chat so far, for one that began before the panel was watching (a resumed chat, or an update). */
export const storyFrom = (b: Board, rows: readonly Row[]): Board => {
  let now = b
  for (const row of rows) {
    if (row.role === 'user') {
      const text = (row.toolResults?.length ?? 0) > 0 ? '' : askedText(row.text)
      if (text !== '') now = askInto(now, text, 0)
      continue
    }
    for (const use of row.toolUses) {
      const path = String(use.input.file_path ?? use.input.notebook_path ?? '')
      const declined = use.isError === true && isDeclined(use.text)
      const failed = use.isError === true && !declined
      const what = describe(use.tool, use.input)
      now = stepInto(now, { tool: use.tool, path, done: use.isError !== true, failed, what })
      const main = now.doing.main
      now = {
        ...now,
        activity: [...now.activity, short(`${declined ? '⊘' : failed ? '✗' : '✓'} ${what}`)].slice(-30),
        doing: { ...now.doing, main: { last: short(`${failed ? '✗' : '✓'} ${what}`), calls: (main?.calls ?? 0) + 1, marks: `${main?.marks ?? ''}${declined ? '-' : failed ? 'x' : '+'}`.slice(-24) } },
      }
      if (use.isError !== true && kindOf(use.tool) === 'edited' && path !== '') {
        const diff = lineDiff(String(use.input.old_string ?? ''), String(use.input.new_string ?? use.input.content ?? use.input.new_source ?? ''))
        const was = now.changes.find(c => c.file === path) ?? { file: path, added: 0, removed: 0, edits: 0 }
        now = { ...now, changes: [...now.changes.filter(c => c.file !== path), { file: path, added: was.added + diff.added, removed: was.removed + diff.removed, edits: was.edits + 1 }].slice(-20) }
      }
    }
  }

  return now.requests.length === 0 ? now : { ...now, requests: now.requests.map((r, i) => (r.state === 'working' && (i < now.requests.length - 1 || !b.busy) ? { ...r, state: 'done' as const } : r)) }
}

const BARS = '▁▂▃▄▅▆▇█'

export const spark = (samples: number[]): string => {
  const top = Math.max(...samples, 1)

  return samples.map(n => BARS[Math.round((n / top) * (BARS.length - 1))]).join('')
}

/** Files whose edit can change what a page looks like. */
export const isUiFile = (path: string): boolean => /\.(html?|css|scss|sass|less|jsx|tsx|vue|svelte|astro|svg)$/i.test(path)

export type Part = { text: string; changed: boolean }

/** Splits both texts into runs, marking the words that are not in the other one. */
export const wordDiff = (before: string, after: string): { before: Part[]; after: Part[] } => {
  const a = before.split(/(\s+)/).filter(Boolean)
  const b = after.split(/(\s+)/).filter(Boolean)
  const whole = { before: [{ text: before, changed: false }], after: [{ text: after, changed: false }] }
  if (a.length * b.length > 160_000) return whole // too long to compare word by word

  const size: number[][] = Array.from({ length: a.length + 1 }, () => Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      size[i]![j] = a[i] === b[j] ? size[i + 1]![j + 1]! + 1 : Math.max(size[i + 1]![j]!, size[i]![j + 1]!)
    }
  }
  const out = { before: [] as Part[], after: [] as Part[] }
  const put = (to: Part[], text: string, changed: boolean) => {
    const last = to[to.length - 1]
    if (last && last.changed === changed) last.text += text
    else to.push({ text, changed })
  }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      put(out.before, a[i++]!, false)
      put(out.after, b[j++]!, false)
    } else if (j >= b.length || (i < a.length && size[i + 1]![j]! >= size[i]![j + 1]!)) {
      put(out.before, a[i++]!, true)
    } else {
      put(out.after, b[j++]!, true)
    }
  }

  return out
}

/** Where the person is in the panel. A press redraws it, and the app can throw them back to the top when it does, so the
 *  row they were on is remembered at the press and asked for again once the redraw has landed. */
export const holder = () => {
  let row = 0
  let moves = 0
  let asked: number | null = null

  return {
    /** The person's own scrolling. Being thrown to the top arrives the same way, so row 0 does not count as moving on. */
    scrolled(offset: number): void {
      row = offset
      if (offset > 0) moves += 1
    },
    /** A press: what to go back to, or null when they are at the top already. */
    press(): { row: number; moves: number } | null {
      return row > 0 ? { row, moves } : null
    },
    /** Whether to still go back: not once they have scrolled somewhere else themselves. */
    stillWanted(mark: { moves: number }): boolean {
      return mark.moves === moves
    },
    ask(at: number | null): void {
      asked = at
    },
    asked: (): number | null => asked,
    forget(): void {
      row = 0
    },
  }
}
