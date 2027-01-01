export type Tokens = { input: number; output: number; cacheRead: number; cacheWrite: number }

export type IdeaChange = { id: string; file: string; before: string; after: string | null }

export type HistoryEntry = { at: number; event: string; file: string; before: string; after: string }

export type Preview = { id: string; lines: string[] }

export type Agent = { id: string; name: string; status: string; task: string; model: string; tokens: number; startedAt: number; samples: number[] }

export type Goal = { id: string; text: string; status: string }

export type FileChange = { file: string; added: number; removed: number; edits: number }

export type Problem = { id: string; text: string }

export type Run = {
  skill: string
  startedAt: number
  endedAt?: number
  files: string[]
  errors: number
  agents: string[]
  tokens: Record<string, Tokens>
}

export type Limit = { kind: string; percent: number; resetsAt?: string }

export type Shot = {
  target: string
  before: string
  after: string
  page: string
  isSame: boolean
  note: string
}

export type Codex = { sessions: number; models: Record<string, Tokens>; limits: Limit[] }

/** One thing the person asked in this chat, and what came of it. Times are 0 when the panel was not there to see. */
export type Request = {
  id: string
  text: string
  at: number
  endedAt: number
  worked: number
  failed: number
  files: string[]
  state: 'working' | 'done' | 'stopped' | 'failed'
}

/** What one running session says about itself, for the others to show. */
export type Live = {
  id: string
  project: string
  asked: string
  state: 'working' | 'ready' | 'stuck'
  worked: number
  failed: number
  lastWorked: string
  lastFailed: string
  at: number
}

export type Board = {
  cwd: string
  ideas: IdeaChange[]
  ideasNote: string
  problems: Problem[]
  agents: Agent[]
  nicknames: Record<string, string>
  renaming: string
  activity: string[]
  goals: Goal[]
  changes: FileChange[]
  doing: Record<string, { last: string; calls: number; marks: string }>
  models: Record<string, Tokens>
  byAgent: Record<string, Tokens>
  limits: Limit[]
  warned: string[]
  cost: number | null
  run: Run | null
  shot: Shot
  codex: Codex
  receipts: Run[]
  /** Moves on every tick, so the open panel redraws. */
  beat: number
  updatedAt: number
  context: number | null
  protected: string[]
  history: HistoryEntry[]
  /** The restore the user is looking at before confirming it. */
  preview: Preview | null
  /** Whether everything that is not about ideas is unfolded. */
  details: boolean
  /** This session's id, and what every running session last reported. */
  me: string
  live: Live[]
  busy: boolean
  asked: string
  worked: number
  failed: number
  lastWorked: string
  lastFailed: string
  /** This chat's story: every request, newest last. */
  requests: Request[]
  /** How many steps of each kind: looked, edited, ran, web, helpers, other. */
  kinds: Record<string, number>
  model: string
  branch: string
  startedAt: number
  contextTokens: number
  contextWindow: number
  /** The person closed the panel in this chat, so it stays closed until they ask. */
  hidden: boolean
  /** Whether the panel is on the screen, as far as is known. */
  placed: boolean
  /** Whether the garden scene stands behind the whole window. */
  garden: boolean
  /** Which of its two ids the panel is open under. */
  pane: string
  /** Whether this version of Claude Code takes a picture inside a button. */
  pictureButtons: boolean
  /** Whether Chatlight, the strip at the top of the screen, is on this Mac. Empty until known. */
  app: '' | 'missing' | 'installing' | 'failed' | 'installed'
}

declare module 'claude-code' {
  interface PluginState {
    'keep-my-ideas': { board: Shaped<Board> }
  }
}
