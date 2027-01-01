// How the panel looks. Colors are theme names, so light and dark both work,
// and every state has a mark and a word as well as a color.
import type { EngineInterface, RenderChildren, RenderInput } from 'claude-code'

import { count, grouped, limitName, minutes, short, spark, tokenLine, wordDiff } from './panel'
import type { Part } from './panel'
import { C } from './ink'
import * as sheet from './sheet'
import type { Picture } from './sheet'
import type { Agent, Board, IdeaChange, Live, Request, Run, Tokens } from '../types'

export type Actions = {
  preview: (id: string) => Promise<unknown>
  cancel: () => Promise<unknown>
  toggle: () => Promise<unknown>
  restore: (id: string) => Promise<unknown>
  keep: (id: string) => Promise<unknown>
  clear: () => Promise<unknown>
  refresh: () => Promise<unknown>
  seat: (to: 'side' | 'full') => Promise<unknown>
  hide: () => Promise<unknown>
  grow: (on: boolean) => Promise<unknown>
  compare: () => Promise<unknown>
  getApp: () => Promise<unknown>
  rename: (id: string) => Promise<unknown>
  named: (id: string, value: string) => Promise<unknown>
}

// The panel brings its own sage greens, so it looks the same on any app theme.
const INK = {
  page: '#eef4ea',
  card: '#ffffff',
  text: '#0f2317',
  dim: '#34463a',
  line: '#c5d5bc',
  leaf: '#1f5c38',
  sprout: '#dcebd0',
  honey: '#fbeac8',
  clayWash: '#f5ded0',
  green: '#1f6f43',
  amber: '#8a520a',
  red: '#a63a34',
  clay: '#9c5b3c',
  sand: '#7c6a2a',
  blue: '#2f6273',
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

const LIVE_STATE: Record<Live['state'], [string, string, string]> = {
  working: ['●', INK.green, 'Working'],
  ready: ['✓', INK.blue, 'Ready'],
  stuck: ['✗', INK.red, 'Last step failed'],
}

const since = (at: number, now: number): string => {
  const ms = Math.max(0, now - at)

  return ms < 3_600_000 ? `${minutes(ms)} ago` : ms < 86_400_000 ? `${Math.floor(ms / 3_600_000)}h ago` : `${Math.floor(ms / 86_400_000)}d ago`
}

const STATUS: Record<string, [string, string, string]> = {
  running: ['●', INK.green, 'Working'],
  waiting: ['◐', INK.amber, 'Waiting'],
  idle: ['○', INK.dim, 'Idle'],
  failed: ['✗', INK.red, 'Failed'],
}

const level = (percent: number, calm: string): [string, string] =>
  percent >= 95 ? ['✗', INK.red] : percent >= 80 ? ['▲', INK.amber] : ['●', calm]

const until = (iso: string | undefined, now: number): string => {
  const left = iso ? Date.parse(iso) - now : NaN
  if (!(left > 0)) return ''
  const hours = Math.floor(left / 3_600_000)

  return hours >= 24
    ? `Resets in ${Math.floor(hours / 24)}d ${hours % 24}h`
    : hours > 0
      ? `Resets in ${hours}h ${Math.floor((left % 3_600_000) / 60_000)}m`
      : `Resets in ${minutes(left)}`
}

const total = (t: Tokens): number => t.input + t.output

/** Open rings, one inside the other, each filled to its share. */
export const ringSvg = (rings: { percent: number; color: string }[]): string => {
  const arcs = rings.map((ring, i) => {
    const radius = 50 - i * 13
    const round = 2 * Math.PI * radius
    const arc = round * 0.75
    const filled = (arc * Math.max(0, Math.min(100, ring.percent))) / 100
    const circle = (color: string, long: number) =>
      `<circle cx="60" cy="60" r="${radius}" fill="none" stroke="${color}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${long.toFixed(1)} ${round.toFixed(1)}" transform="rotate(135 60 60)"/>`

    return circle(INK.line, arc) + (filled > 0 ? circle(ring.color, filled) : '')
  })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="104" viewBox="0 0 120 104"><style>svg{animation:in .7s ease-out both}@keyframes in{from{opacity:0;transform:scale(.85)}to{opacity:1;transform:scale(1)}}@media (prefers-reduced-motion:reduce){svg{animation:none}}</style>${arcs.join('')}</svg>`
}

/** One block per recent step: green worked, red failed, grey declined, dark not yet. */
export const stripSvg = (marks: string): string => {
  const cells = marks.slice(-24).padStart(24, ' ').split('')
  const color = (mark: string) => (mark === '+' ? INK.green : mark === 'x' ? INK.red : mark === '-' ? INK.dim : INK.line)

  return `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="12" viewBox="0 0 144 12">${cells
    .map((mark, i) => `<rect x="${i * 6}" y="0" width="5" height="12" fill="${color(mark)}"/>`)
    .join('')}</svg>`
}

type Mood = 'needs' | 'working' | 'stuck' | 'ready' | 'new'
const MOODS: Record<Mood, [string, string]> = {
  needs: [INK.amber, 'Your ideas changed'],
  working: [INK.green, 'Working'],
  stuck: [INK.red, 'The last step failed'],
  ready: [INK.blue, 'Waiting for you'],
  new: [INK.dim, 'Nothing asked yet'],
}

/** How this chat is doing, with its colour and its words. */
const moodOf = (b: Board): [Mood, string, string] => {
  const latest = b.requests[b.requests.length - 1]
  const lastFailed = b.activity[b.activity.length - 1]?.startsWith('✗') ?? false
  const mood: Mood = b.ideas.length > 0 ? 'needs' : b.busy ? 'working' : latest?.state === 'failed' || lastFailed ? 'stuck' : latest ? 'ready' : 'new'

  return [mood, ...MOODS[mood]]
}

/** While the panel is off the screen: one button above the message box, at the side the panel opens on. */
export function wayBack($: EngineInterface, e: RenderInput<'AbovePrompt'>, b: Board, open: () => unknown) {
  const elements = $.ui.resolve(e)
  const { Box, Text, Button } = elements
  const Svg = e.surface !== 'terminal' && 'Svg' in elements ? elements.Svg : undefined
  const [mood, color, word] = moodOf(b)
  // Stretched to fill its box; drawn near the box's real width so that the stretch is too small to see.
  const p = sheet.flag(e.props.bodyColumns * 9.6, word, mood)

  return (
    <Box flexDirection="column">
      {Svg && b.pictureButtons ? (
        <Button key="open-panel" plain label="Open panel" onPress={open}>
          <Svg source={p.source} width={sheet.FILL} height={p.height} alt={p.alt} />
        </Button>
      ) : (
        <Button key="open-panel" plain onPress={open}>
          <Text bold color={color}>
            {'⚑ Open panel'}
          </Text>
        </Button>
      )}
    </Box>
  )
}

export function draw(
  $: EngineInterface,
  e: RenderInput<'Pane'>,
  b: Board,
  now: number,
  act: Actions,
) {
  const elements = $.ui.resolve(e)
  const { Box, Text, Button, Input, Progress } = elements
  // The terminal draws with characters; the apps can draw pictures and rings.
  const Svg = e.surface !== 'terminal' && 'Svg' in elements ? elements.Svg : undefined
  const Image = 'Image' in elements ? elements.Image : undefined
  const nameOf = (id: string) => b.nicknames[id] ?? b.agents.find(a => a.id === id)?.name ?? id
  const needs = b.ideas.length
  const errors = grouped(b.problems.map(p => p.text))
  const done = b.goals.filter(g => g.status === 'completed').length
  const running = b.agents.filter(a => a.status === 'running').length
  const tokens = Object.values(b.models).reduce((sum, t) => sum + total(t), 0)
  const receipt: Run | undefined = b.run ?? b.receipts[0]
  const wide = Math.max(10, e.props.bodyColumns - 6)

  const say = (value: string, color: string = INK.text) => <Text color={color}>{value}</Text>
  const dim = (value: string) => <Text color={INK.dim}>{value}</Text>

  const big = (value: string, label: string, color: string = INK.text) => (
    <Box flexDirection="column" flexGrow={1} borderStyle="round" borderColor={INK.line} backgroundColor={INK.card} paddingX={2}>
      <Text bold size="title" tabular color={color}>
        {value}
      </Text>
      {dim(label)}
    </Box>
  )

  // The app colors a button's label for its own theme, which vanishes on this
  // light page in dark mode, so every quiet button brings its own color.
  const link = (key: string, label: string, onPress: () => unknown, color: string = INK.leaf) => (
    <Button key={key} plain onPress={onPress}>
      <Text bold color={color}>
        {label}
      </Text>
    </Button>
  )

  // A box with its title on a tinted band, so each section reads as one thing.
  const card = (key: string, border: string, title: string | null, note: string | undefined, children: RenderChildren, band: string = INK.sprout) => (
    <Box key={key} flexDirection="column" borderStyle="round" borderColor={border} backgroundColor={INK.card} hover={{ borderColor: INK.leaf }}>
      {title !== null && (
        <Box justifyContent="space-between" gap={1} paddingX={2} backgroundColor={band}>
          <Text bold color={INK.text}>
            {title}
          </Text>
          {note !== undefined && dim(note)}
        </Box>
      )}
      <Box flexDirection="column" paddingX={2} paddingY={1}>
        {children}
      </Box>
    </Box>
  )

  const block = (title: string, note: string | undefined, children: RenderChildren, color?: string) =>
    card(`block-${title}`, color ?? INK.line, title, note, children, color ? INK.clayWash : INK.sprout)

  const side = (label: string, parts: Part[], mark: string) => (
    <Box flexDirection="column" borderStyle="round" borderColor={INK.line} paddingX={1}>
      <Text bold color={INK.dim}>
        {label}
      </Text>
      <Text color={INK.text}>
        {parts.map(part => (
          <Text bold={part.changed} color={INK.text} backgroundColor={part.changed ? mark : undefined}>
            {part.text}
          </Text>
        ))}
      </Text>
    </Box>
  )

  const idea = (one: IdeaChange) => {
    const words = wordDiff(one.before, one.after ?? '(removed)')
    const shown = b.preview?.id === one.id ? b.preview : null

    return (
      <Box flexDirection="column" marginTop={1} gap={1}>
        <Text bold color={INK.text}>{`Changed in ${one.file}`}</Text>
        {side('Your words', words.before, INK.sprout)}
        {side('Now in the file', words.after, INK.honey)}
        {shown !== null && (
          <Box flexDirection="column">
            {dim('Restoring will change these lines:')}
            {shown.lines.map(line => (
              <Text color={line.startsWith('+') ? INK.green : line.startsWith('-') ? INK.red : INK.dim}>{line || ' '}</Text>
            ))}
          </Box>
        )}
        <Box gap={1} flexWrap="wrap">
          {shown === null ? (
            <Button key={`restore-${one.id}`} label="Restore mine" variant="primary" onPress={() => act.preview(one.id)} />
          ) : (
            <Button key={`confirm-${one.id}`} label="Confirm restore" variant="primary" onPress={() => act.restore(one.id)} />
          )}
          {shown !== null && link(`cancel-${one.id}`, 'Cancel', act.cancel, INK.dim)}
          {link(`keep-${one.id}`, 'Keep new', () => act.keep(one.id))}
        </Box>
      </Box>
    )
  }

  const session = (one: Live, i: number) => {
    const [mark, color, word] = LIVE_STATE[one.state]

    return (
      <Box flexDirection="column" marginTop={i === 0 ? 0 : 1}>
        <Box justifyContent="space-between" gap={1}>
          <Box gap={1}>
            <Text color={color}>{mark}</Text>
            <Text bold color={INK.text} wrap="truncate-end">
              {one.id === b.me ? one.project : one.project}
            </Text>
          </Box>
          <Text bold color={color}>
            {word}
          </Text>
        </Box>
        <Box flexDirection="column" paddingLeft={2}>
          {one.asked !== '' && (
            <Text color={INK.text} wrap="truncate-end">
              {one.asked}
            </Text>
          )}
          <Text color={INK.dim}>{`${plural(one.worked, 'step')} worked · ${one.failed} failed`}</Text>
          {one.lastWorked !== '' && (
            <Text color={INK.green} wrap="truncate-end">{`Worked: ${one.lastWorked}`}</Text>
          )}
          {one.lastFailed !== '' && (
            <Text color={INK.red} wrap="truncate-end">{`Failed: ${one.lastFailed}`}</Text>
          )}
        </Box>
      </Box>
    )
  }

  const eventWord = (event: string): [string, string, string] =>
    event === 'restored' ? ['↺', INK.green, 'Restored'] : event === 'kept' ? ['✓', INK.blue, 'Kept new'] : ['●', INK.amber, 'Changed']

  // Usage: rings with large numbers in the apps, bars in the terminal.
  const shares: { name: string; percent: number; color: string; note: string }[] = [
    ...b.limits.map((l, i) => ({
      name: capital(`${limitName(l.kind)} limit`),
      percent: l.percent,
      color: level(l.percent, i % 2 === 0 ? INK.clay : INK.sand)[1],
      note: until(l.resetsAt, now),
    })),
    ...(b.context === null ? [] : [{ name: "This chat's memory", percent: b.context, color: level(b.context, INK.blue)[1], note: '' }]),
  ]

  const share = (one: (typeof shares)[number]) => (
    <Box flexDirection="column">
      <Box gap={1}>
        <Text color={one.color}>{level(one.percent, one.color)[0]}</Text>
        {say(one.name, one.color)}
      </Box>
      <Text bold size="title" tabular color={INK.text}>
        {Math.round(one.percent)}% used
      </Text>
      {one.note !== '' && dim(one.note)}
    </Box>
  )

  const usage = (list: typeof shares) =>
    Svg ? (
      <Box gap={3} flexWrap="wrap" alignItems="center">
        <Svg source={ringSvg(list.slice(0, 3))} width={120} height={104} alt={list.map(s => `${s.name} ${Math.round(s.percent)}%`).join(', ')} />
        <Box gap={3} flexWrap="wrap">
          {list.map(share)}
        </Box>
      </Box>
    ) : (
      <Box flexDirection="column">
        {list.map(one => (
          <Box flexDirection="column">
            <Box justifyContent="space-between">
              <Box gap={1}>
                <Text color={one.color}>{level(one.percent, one.color)[0]}</Text>
                {say(one.name)}
              </Box>
              <Text bold color={INK.text}>
                {Math.round(one.percent)}% used
              </Text>
            </Box>
            <Progress label={one.name} value={one.percent} max={100} color={one.color} />
            {one.note !== '' && dim(one.note)}
          </Box>
        ))}
      </Box>
    )

  const strip = (marks: string) =>
    Svg ? (
      <Svg source={stripSvg(marks)} width={144} height={12} alt={`last ${marks.length} steps, ${marks.split('x').length - 1} failed`} />
    ) : (
      <Box>
        {marks
          .slice(-24)
          .split('')
          .map(mark => (
            <Text color={mark === '+' ? INK.green : mark === 'x' ? INK.red : INK.dim}>▮</Text>
          ))}
      </Box>
    )

  // One table row per agent, the main chat first.
  const row = (id: string, name: string, status: string, on: string, extra: RenderChildren) => {
    const [mark, color, word] = STATUS[status] ?? STATUS.idle!

    return (
      <Box flexDirection="column">
        <Box justifyContent="space-between" gap={1}>
          <Box gap={1}>
            <Text color={color}>{mark}</Text>
            <Text bold color={INK.text} wrap="truncate-end">
              {name}
            </Text>
          </Box>
          {say(word, color)}
        </Box>
        <Box paddingLeft={2}>{strip(b.doing[id]?.marks ?? '')}</Box>
        <Box paddingLeft={2}>
          <Text color={INK.dim} wrap="truncate-end">
            {on}
          </Text>
        </Box>
        {extra}
      </Box>
    )
  }

  const agent = (a: Agent) =>
    row(
      a.id,
      nameOf(a.id),
      a.status,
      `${a.task} · ${a.model} · ${count(a.tokens)} tokens · ${minutes(now - a.startedAt)} running`,
      <Box flexDirection="column" paddingLeft={2}>
        {a.samples.length > 1 && (
          <Box gap={1}>
            <Text color={INK.blue}>{spark(a.samples)}</Text>
            {dim('Token trend')}
          </Box>
        )}
        <Box>
          {link(`rename-${a.id}`, 'Rename', () => act.rename(a.id), INK.dim)}
        </Box>
        {b.renaming === a.id && (
          <Input key={`name-${a.id}`} label="New name" autoFocus onSubmit={(value: string) => act.named(a.id, value)} />
        )}
      </Box>,
    )

  const goalWord = (status: string): [string, string, string] =>
    status === 'completed' ? ['✓', INK.green, 'Done'] : status === 'in_progress' ? ['▸', INK.amber, 'Working'] : ['·', INK.dim, 'Waiting']

  const quiet = [
    b.goals.length === 0 && 'goals',
    b.changes.length === 0 && 'file changes',
    b.codex.sessions === 0 && 'Codex',
  ].filter(Boolean)

  const files = b.protected.length
  const base = (path: string) => path.split('/').pop() ?? path
  const plants = b.protected.map(path => ({
    name: base(path),
    changed: b.ideas.some(one => one.file === path),
  }))

  const others = b.live.filter(one => one.id !== b.me)
  const added = b.changes.reduce((sum, c) => sum + c.added, 0)
  const removed = b.changes.reduce((sum, c) => sum + c.removed, 0)
  const latest = b.requests[b.requests.length - 1]
  const first = b.requests[0]
  const [mood, moodColor, moodWord] = moodOf(b)
  const project = base(b.cwd) || 'This chat'
  const marks = b.doing.main?.marks ?? ''
  const step = b.doing.main?.last.slice(2) ?? ''
  const kinds: [string, string][] = [['looked', 'Looked at'], ['edited', 'Edited'], ['ran', 'Commands'], ['web', 'Web'], ['helpers', 'Helpers'], ['other', 'Other tools']]
  const placement = (e.props as { placement?: string }).placement
  const took = (r: Request): string => (r.at === 0 ? '' : r.endedAt > 0 ? `took ${minutes(r.endedAt - r.at)}` : `${minutes(now - r.at)} so far`)

  const controls = (
    <Box gap={2} flexWrap="wrap" justifyContent="flex-end">
      {placement !== 'full' && link('seat-full', '⤢ Full screen', () => act.seat('full'), INK.dim)}
      {placement === 'full' && link('seat-side', '▥ Side', () => act.seat('side'), INK.dim)}
      {link('seat-hide', '✕ Hide', act.hide, INK.dim)}
    </Box>
  )

  // ---------- In the apps the panel is drawn: its own type, smooth bars, plants. The terminal keeps the plain one below. ----------
  if (Svg) {
    let tall = 0
    const show = (p: Picture) => {
      tall += p.height + 14

      // Always given a height: a redraw swaps in new pictures, and one without a size has none until it loads, so the page
      // would shrink and throw the reader back to the top. The width is the widest there is, which the app cuts down to the
      // place the picture has, so it fills the panel however far its edge is dragged.
      return <Svg source={p.source} width={sheet.FILL} height={p.height} alt={p.alt} />
    }
    const press = (key: string, words: string, look: 'filled' | 'outline' | 'chosen' | 'quiet', onPress: () => unknown) => {
      const p = sheet.button(words, look)

      // Versions that take only words in a button get words, in a box of the same look.
      if (!b.pictureButtons) {
        const fill = look === 'filled' ? C.green : look === 'quiet' ? C.stone : C.card

        return (
          <Box borderStyle="round" borderColor={look === 'outline' ? C.green : fill} backgroundColor={fill} paddingX={1}>
            <Button key={key} plain onPress={onPress}>
              <Text weight="semibold" color={look === 'filled' ? C.card : look === 'quiet' ? C.soft : C.dark}>
                {words}
              </Text>
            </Button>
          </Box>
        )
      }

      return (
        <Button key={key} plain label={words} onPress={onPress}>
          <Svg source={p.source} width={p.width} height={p.height} alt={words} />
        </Button>
      )
    }
    const seats = (
      <Box justifyContent="space-between" alignItems="center" gap={1}>
        {b.pictureButtons && placement !== 'widget' ? press('garden', b.garden ? 'Clear the leaves' : 'Leafy window', 'outline', () => act.grow(!b.garden)) : <Box />}
        <Box gap={0.5}>
          {press('seat-full', 'Full', placement === 'full' ? 'chosen' : 'quiet', () => act.seat('full'))}
          {press('seat-side', 'Side', placement === 'full' || placement === 'widget' ? 'quiet' : 'chosen', () => act.seat('side'))}
          {press('seat-hide', 'Hide', 'quiet', act.hide)}
        </Box>
      </Box>
    )
    // A column is one character of the app's font, about nine pixels. Pictures are drawn for that and fitted to their place.
    const all = Math.max(240, Math.min(1400, Math.round((e.props.bodyColumns - 2) * sheet.CELL)))
    const title = latest ? latest.text : 'Ask for something, and this panel will follow it'

    // The app's own minimize button makes the panel a small card; the panel itself no longer offers that.
    if (placement === 'widget') {
      return (
        <Box flexDirection="column" backgroundColor={sheet.glanceFill(mood)} minHeight={e.props.scroll?.bodyRows}>
          {show(sheet.glance(Math.min(all, 360), { title, word: moodWord, mood, step, share: b.goals.length > 0 ? [done, b.goals.length] : null }))}
          <Box justifyContent="flex-end" paddingX={1}>
            {press('seat-side', 'Bigger', 'quiet', () => act.seat('side'))}
            {press('seat-hide', 'Hide', 'quiet', act.hide)}
          </Box>
        </Box>
      )
    }

    const two = placement === 'full' && e.props.bodyColumns >= 100
    // Beside the chat the hedges and the ground's own padding take 5.2 columns; the branch and meadow run the whole way.
    const inner = placement === 'full' ? all : Math.max(220, Math.round((e.props.bodyColumns - 5.2) * sheet.CELL))
    const edge = Math.max(240, Math.min(1400, Math.round(e.props.bodyColumns * sheet.CELL)))
    const left = two ? Math.round(all * 0.58) : inner
    const right = two ? Math.round(all * 0.4) : inner
    const count0 = b.worked + b.failed
    const busyFor = b.busy && latest && latest.at > 0 ? `, ${minutes(now - latest.at)}` : ''
    const asked = b.requests.map((r, i) => ({
      number: i + 1,
      text: r.text,
      state: r.state,
      note: [took(r), r.worked + r.failed > 0 ? `${plural(r.worked, 'step')}${r.failed > 0 ? `, ${r.failed} failed` : ''}` : '', r.files.length > 0 ? `changed ${r.files.slice(-3).map(base).join(', ')}${r.files.length > 3 ? ` and ${r.files.length - 3} more` : ''}` : ''].filter(Boolean).join(' · '),
    }))
    const LIVE = { working: ['Working', C.mint], ready: ['Ready', C.sky], stuck: ['Stuck', C.pink] } as const
    const AGENT: Record<string, [string, string]> = { running: ['Working', C.mint], waiting: ['Waiting', C.butter], failed: ['Failed', C.pink], idle: ['Done', C.stone] }

    const ideaBlock = (wide: number) => (
      <Box flexDirection="column" gap={1}>
        {show(sheet.ideas(wide, plants, needs > 0 ? `${plural(needs, 'idea')} changed` : files > 0 ? 'Your ideas, still yours' : 'Keep your ideas safe', needs > 0 ? 'Look at each one, then keep the new words or bring yours back.' : files > 0 ? `${plural(files, 'file')} protected, just as you left ${files === 1 ? 'it' : 'them'}.` : 'Say: protect my ideas in PLAN.md', needs > 0))}
        {b.ideas.map(one => {
          const words = wordDiff(one.before, one.after ?? '(removed)')
          const shown = b.preview?.id === one.id ? b.preview : null

          return (
            <Box flexDirection="column" gap={1} borderStyle="round" borderColor={C.card} backgroundColor={C.card} paddingX={2} paddingY={1}>
              <Text weight="semibold" color={C.ink}>{`Changed in ${one.file}`}</Text>
              {side('Your words', words.before, C.mint)}
              {side('Now in the file', words.after, C.butter)}
              {shown !== null && (
                <Box flexDirection="column">
                  {dim('Restoring will change these lines:')}
                  {shown.lines.map(line => (
                    <Text color={line.startsWith('+') ? INK.green : line.startsWith('-') ? INK.red : INK.dim}>{line || ' '}</Text>
                  ))}
                </Box>
              )}
              <Box gap={1} flexWrap="wrap">
                {shown === null ? press(`restore-${one.id}`, 'Restore mine', 'filled', () => act.preview(one.id)) : press(`confirm-${one.id}`, 'Confirm restore', 'filled', () => act.restore(one.id))}
                {shown !== null && press(`cancel-${one.id}`, 'Cancel', 'outline', act.cancel)}
                {press(`keep-${one.id}`, 'Keep new', 'outline', () => act.keep(one.id))}
              </Box>
            </Box>
          )
        })}
        {b.ideasNote !== '' && files > 0 && dim(b.ideasNote)}
        {files > 0 && <Box justifyContent="flex-end">{press('refresh', 'Check again', 'outline', act.refresh)}</Box>}
      </Box>
    )

    const main = (
      <Box flexDirection="column" gap={1}>
        {needs > 0 && ideaBlock(left)}
        {(b.app === 'missing' || b.app === 'installing' || b.app === 'failed') && (
          <Box flexDirection="column" gap={1} borderStyle="round" borderColor={C.card} backgroundColor={C.card} paddingX={2} paddingY={1}>
            <Text weight="semibold" color={C.ink}>Chatlight, the top bar</Text>
            <Text color={C.soft}>{b.app === 'installing' ? 'Downloading about 110 MB. This takes a minute or two.' : b.app === 'failed' ? 'That did not work. Check your internet connection and try again.' : 'A strip at the top of your screen that shows all your chats. About 110 MB.'}</Text>
            {b.app !== 'installing' && <Box>{press('get-app', 'Get the top bar', 'filled', act.getApp)}</Box>}
          </Box>
        )}
        {show(
          sheet.now(left, {
            busy: b.busy,
            step: step === '' ? 'No steps yet. What it does will show here as it happens.' : step,
            marks,
            note: `${plural(count0, 'step')}${b.failed > 0 ? `, ${b.failed} failed` : ''}${busyFor}`,
            kinds: kinds.filter(([kind]) => (b.kinds[kind] ?? 0) > 0).map(([kind, label]) => [label, b.kinds[kind]!]),
          }),
        )}
        {b.goals.length > 0 && show(sheet.plan(left, b.goals, done))}
        {errors.length > 0 && show(sheet.troubles(left, errors, `${b.problems.length} in this chat`))}
        {errors.length > 0 && <Box justifyContent="flex-end">{press('clear', 'Clear these', 'outline', act.clear)}</Box>}
        {asked.length > 0 && show(sheet.asks(left, asked.slice(two ? -10 : -5).reverse(), plural(asked.length, 'request')))}
        {b.changes.length > 0 && show(sheet.files(left, b.changes.slice(-7).reverse().map(c => ({ name: base(c.file), added: c.added, removed: c.removed })), plural(b.changes.length, 'file')))}
      </Box>
    )
    const rest = (
      <Box flexDirection="column" gap={1}>
        {show(
          sheet.limits(
            right,
            [
              ...(b.context === null ? [] : [{ name: 'This chat’s memory', percent: b.context, note: b.contextTokens > 0 ? `${count(b.contextTokens)} of ${count(b.contextWindow)} tokens` : '' }]),
              ...b.limits.map(l => ({ name: capital(`${limitName(l.kind)} limit`), percent: l.percent, note: until(l.resetsAt, now) })),
            ],
            [...(tokens > 0 ? [[count(tokens), 'tokens here'] as [string, string]] : []), ...(b.cost !== null ? [[`$${b.cost.toFixed(2)}`, 'estimated cost'] as [string, string]] : [])],
          ),
        )}
        {b.agents.length > 0 &&
          show(
            sheet.people(
              right,
              'Helpers',
              b.agents.slice(0, 6).map(a => {
                const [word, tone] = AGENT[a.status] ?? AGENT.idle!

                return { name: nameOf(a.id), text: `${a.task} · ${count(a.tokens)} tokens`, word, tone }
              }),
              C.card,
              plural(b.agents.length, 'agent'),
            ),
          )}
        {needs === 0 && ideaBlock(right)}
        {others.length > 0 &&
          show(
            sheet.people(
              right,
              'Your other chats',
              others.slice(0, 6).map(o => ({ name: o.project, text: o.state === 'stuck' && o.lastFailed ? `${o.asked ? `${o.asked}. ` : ''}Failed: ${o.lastFailed}` : o.asked || (o.lastWorked && `Last: ${o.lastWorked}`), word: LIVE[o.state][0], tone: LIVE[o.state][1] })),
              C.card,
              `${others.length} open`,
            ),
          )}
        <Box>{press('details', b.details ? 'Show less' : 'Show more', 'outline', act.toggle)}</Box>
        {b.details && (
          <Box flexDirection="column" gap={1}>
      {b.agents.length > 0 &&
        block(
        'Helpers',
        'Last 24 steps',
        <Box flexDirection="column">
          {b.agents.map(agent)}
        </Box>,
      )}
      {b.history.length > 0 &&
        card(
          'log',
          INK.line,
          'Growth log',
          undefined,
          <Box flexDirection="column">
            {b.history.slice(0, 4).map(entry => {
              const [mark, color, word] = eventWord(entry.event)

              return (
                <Box flexDirection="column" marginTop={1}>
                  <Box justifyContent="space-between" gap={1}>
                    <Text bold color={color} wrap="truncate-end">{`${mark} ${word} · ${entry.file}`}</Text>
                    {dim(since(entry.at * 1000, now))}
                  </Box>
                  <Text color={INK.dim} wrap="truncate-end">
                    {entry.event === 'restored' ? entry.before : entry.after}
                  </Text>
                </Box>
              )
            })}
          </Box>,
        )}
      {receipt &&
        block(
          'Skill summary',
          receipt.endedAt ? `Took ${minutes(receipt.endedAt - receipt.startedAt)}` : `● Running ${minutes(now - receipt.startedAt)}`,
          <Box flexDirection="column">
            <Text bold color={INK.text}>
              {receipt.skill}
            </Text>
            {say(`${plural(receipt.files.length, 'file')} changed · ${plural(receipt.errors, 'error')} · ${plural(receipt.agents.length, 'agent')}`)}
            {receipt.files.slice(0, 5).map(file => dim(short(file.replace(`${b.cwd}/`, ''))))}
            {Object.entries(receipt.tokens).map(([model, t]) => dim(`${model}: ${count(total(t))} tokens (estimate)`))}
          </Box>,
        )}
      {b.shot.target !== '' &&
        block(
          'Before and after',
          undefined,
          <Box flexDirection="column">
            {dim(short(b.shot.target))}
            {b.shot.note !== '' && say(b.shot.note)}
            {Image !== undefined &&
              [
                ['Before', b.shot.before],
                ['After', b.shot.after],
              ].map(
                ([title, file]) =>
                  file !== '' && (
                    <Box flexDirection="column">
                      <Text bold color={INK.text}>
                        {title}
                      </Text>
                      <Image
                        source={{ file: file!, format: 'png' }}
                        columns={Math.max(10, Math.min(255, wide))}
                        rows={Math.max(4, Math.min(255, Math.round(wide * 0.31)))}
                        alt={`${title} picture: use Open side by side`}
                      />
                    </Box>
                  ),
              )}
            {b.shot.page !== '' && link('compare', 'Open side by side', act.compare)}
          </Box>,
        )}

      {tokens > 0 &&
        block(
          'Tokens by model',
          'Updates after each reply',
          <Box flexDirection="column">
            {Object.entries(b.models).map(([model, t]) => say(`${model}: ${tokenLine(t)}`))}
            {Object.entries(b.byAgent).map(([id, t]) => (
              <Box justifyContent="space-between">
                {dim(id === 'main' ? 'Main chat' : nameOf(id))}
                {dim(count(total(t)))}
              </Box>
            ))}
          </Box>,
        )}

      {b.codex.sessions > 0 &&
        block(
          'Codex',
          'Last 7 days',
          <Box flexDirection="column">
            {b.codex.limits.length > 0 &&
              usage(
                b.codex.limits.map(l => ({
                  name: capital(`${limitName(l.kind)} limit`),
                  percent: l.percent,
                  color: level(l.percent, INK.blue)[1],
                  note: until(l.resetsAt, now),
                })),
              )}
            {Object.entries(b.codex.models).map(([model, t]) => say(`${model}: ${tokenLine(t)}`))}
          </Box>,
        )}

      {b.activity.length > 0 &&
        block(
          'Activity',
          'Newest first',
          <Box flexDirection="column">
            {b.activity
              .slice(-6)
              .reverse()
              .map(line => (
                <Box gap={1}>
                  <Text color={line.startsWith('✗') ? INK.red : line.startsWith('⊘') ? INK.dim : INK.green}>{line.slice(0, 1)}</Text>
                  <Text color={INK.dim} wrap="truncate-end">
                    {line.slice(2)}
                  </Text>
                </Box>
              ))}
          </Box>,
        )}
      {quiet.length > 0 && dim(`Nothing yet in: ${quiet.join(', ')}.`)}
      {b.shot.target === '' && dim('Screenshots before and after: /ideas-shot followed by a page or file.')}
          </Box>
        )}
      </Box>
    )

    const page = (
      <Box flexDirection="column" gap={1}>
        {seats}
        {show(
          sheet.hero(all, {
            title,
            first: first && first !== latest ? first.text : '',
            about: [b.branch || project, b.model.replace(/^claude-/, '').replace(/-\d{8}$/, '')].filter(Boolean).join(' · '),
            mood,
            word: moodWord,
            flags: b.requests.map((r, i) => ({ number: i + 1, state: r.state })),
          }),
        )}
        {two ? (
          <Box gap={2} alignItems="flex-start">
            <Box flexDirection="column" width="59%">
              {main}
            </Box>
            <Box flexDirection="column" width="40%">
              {rest}
            </Box>
          </Box>
        ) : (
          <Box flexDirection="column" gap={1}>
            {main}
            {rest}
          </Box>
        )}
      </Box>
    )
    const foot = 'Only about this chat. It all stays on your computer.'

    // Over the whole window the page reaches every edge. Beside the chat the app leaves a margin round it, so there the
    // panel has a shape of its own: a branch on top, a hedge up each side and a meadow to stand on.
    if (placement === 'full') {
      return (
        <Box flexDirection="column" gap={1} paddingX={1} paddingY={1} backgroundColor={C.ground} minHeight={e.props.scroll?.bodyRows}>
          {page}
          {show(sheet.meadow(all, foot))}
        </Box>
      )
    }
    const climber = (which: 'left' | 'right') => {
      // The buttons and the parts drawn as plain boxes are not counted in `tall`, so there is room for them on top.
      const need = tall + 700 + (b.ideas.length > 0 || b.details ? 1600 : 0)
      const p = sheet.hedge(which, need)

      return (
        <Box position="absolute" top={1} bottom={2} {...(which === 'left' ? { left: 0 } : { right: 0 })} width={2.6} overflow="hidden">
          <Box flexDirection="column" flexShrink={0}>
            <Svg source={p.source} width={p.width} height={p.height} alt="" />
            {need > sheet.LONG && <Svg source={p.source} width={p.width} height={p.height} alt="" />}
          </Box>
        </Box>
      )
    }

    return (
      <Box flexDirection="column" position="relative">
        {show(sheet.canopy(edge))}
        <Box marginX={1} paddingX={1.6} backgroundColor={C.ground}>
          <Box flexDirection="column" flexGrow={1} minWidth={0} paddingBottom={1}>
            {page}
          </Box>
        </Box>
        {show(sheet.meadow(edge, foot, true))}
        {climber('left')}
        {climber('right')}
      </Box>
    )
  }

  const review = card(
        'review',
        needs > 0 ? INK.amber : INK.line,
        null,
        undefined,
        <Box flexDirection="column">
          <Box gap={1} flexWrap="wrap" alignItems="center">
            <Text bold size="title" color={needs > 0 ? INK.amber : INK.green}>
              {`${needs > 0 ? '❦ ' : '✓ '}${needs > 0 ? 'Needs your review' : 'Nothing to review'}`}
            </Text>
            {needs > 0 && (
              <Text color={INK.amber} backgroundColor={INK.honey}>{` ${needs} change${needs > 1 ? 's' : ''} `}</Text>
            )}
          </Box>
          {needs === 0 && dim(files > 0 ? `${plural(files, 'file')} protected, just as you left them` : 'Ask: protect my ideas in PLAN.md')}
          {b.ideasNote !== '' && files > 0 && dim(b.ideasNote)}
          {b.ideas.map(idea)}
          <Box justifyContent="flex-end">
            {link('refresh', 'Check again', act.refresh)}
          </Box>
        </Box>,
      )

  const requestWord = (state: Request['state']): [string, string, string] =>
    state === 'working' ? ['●', INK.green, 'Working'] : state === 'failed' ? ['✗', INK.red, 'Failed'] : state === 'stopped' ? ['■', INK.dim, 'Stopped'] : ['✓', INK.blue, 'Done']

  const story = (
    <Box flexDirection="column" gap={1}>
      {needs > 0 && review}

      {card(
        'now',
        b.busy ? INK.green : INK.line,
        b.busy ? 'Right now' : 'So far',
        `${plural(b.worked + b.failed, 'step')}${b.failed > 0 ? `, ${b.failed} failed` : ''}`,
        <Box flexDirection="column" gap={1}>
          <Text color={step === '' ? INK.dim : INK.text} wrap="truncate-end">
            {step === '' ? 'No steps yet. What it does will show here as it happens.' : `${b.busy ? '' : 'Last: '}${step}`}
          </Text>
          {marks !== '' && strip(marks)}
          <Box columnGap={3} flexWrap="wrap">
            {kinds
              .filter(([kind]) => (b.kinds[kind] ?? 0) > 0)
              .map(([kind, label]) => (
                <Box gap={1}>
                  <Text bold tabular color={INK.text}>
                    {b.kinds[kind]}
                  </Text>
                  {dim(label)}
                </Box>
              ))}
          </Box>
        </Box>,
      )}

      {b.goals.length > 0 &&
        block(
          'Its plan',
          `${done} of ${b.goals.length} done`,
          <Box flexDirection="column">
            <Progress label="Goals" value={done} max={b.goals.length} color={INK.leaf} valueText={`${done} of ${b.goals.length}`} />
            {b.goals.slice(-8).map((g, i) => {
              const [mark, color, word] = goalWord(g.status)

              return (
                <Box justifyContent="space-between" gap={1}>
                  <Box gap={1}>
                    <Text color={color}>{mark}</Text>
                    <Text color={g.status === 'completed' ? INK.dim : INK.text} bold={g.status === 'in_progress'} wrap="truncate-end">
                      {Math.max(0, b.goals.length - 8) + i + 1}. {g.text}
                    </Text>
                  </Box>
                  {say(word, color)}
                </Box>
              )
            })}
          </Box>,
        )}
      {errors.length > 0 &&
        block(
          'What went wrong',
          `${b.problems.length} in this chat`,
          <Box flexDirection="column">
            {errors.slice(-4).map(one => (
              <Box justifyContent="space-between" gap={1}>
                <Box gap={1}>
                  <Text color={INK.red}>✗</Text>
                  <Text color={INK.text} wrap="truncate-end">
                    {one.text}
                  </Text>
                </Box>
                {one.times > 1 && dim(`×${one.times}`)}
              </Box>
            ))}
            {errors.length > 4 && dim(`and ${errors.length - 4} more`)}
            <Box justifyContent="flex-end">
              {link('clear', 'Clear errors', act.clear, INK.dim)}
            </Box>
          </Box>,
          INK.red,
        )}
      {b.requests.length > 0 &&
        block(
          'What you asked',
          plural(b.requests.length, 'request'),
          <Box flexDirection="column" gap={1}>
            {b.requests
              .slice(-(placement === 'full' ? 14 : 6))
              .reverse()
              .map(r => {
                const [mark, color, word] = requestWord(r.state)

                return (
                  <Box flexDirection="column">
                    <Box justifyContent="space-between" gap={2}>
                      <Box gap={1}>
                        <Text color={color}>{mark}</Text>
                        <Text bold={r === latest} color={INK.text} maxLines={2}>
                          {r.text}
                        </Text>
                      </Box>
                      <Box flexShrink={0}>{say(word, color)}</Box>
                    </Box>
                    <Box paddingLeft={2}>
                      {dim([took(r), r.worked + r.failed > 0 ? `${plural(r.worked, 'step')} worked${r.failed > 0 ? `, ${r.failed} failed` : ''}` : 'answered without steps', r.files.length > 0 ? `changed ${r.files.slice(-3).map(base).join(', ')}${r.files.length > 3 ? ` and ${r.files.length - 3} more` : ''}` : ''].filter(Boolean).join(' · '))}
                    </Box>
                  </Box>
                )
              })}
          </Box>,
        )}

      {b.changes.length > 0 &&
        block(
          'Files it changed',
          `${plural(b.changes.length, 'file')}, +${added} −${removed}`,
          <Box flexDirection="column">
            {b.changes.slice(-6).map(c => (
              <Box justifyContent="space-between" gap={1}>
                <Text color={INK.text} wrap="truncate-start">
                  {short(c.file.replace(`${b.cwd}/`, ''))}
                </Text>
                <Box gap={1} flexShrink={0}>
                  <Text color={INK.green}>+{c.added}</Text>
                  <Text color={INK.red}>−{c.removed}</Text>
                </Box>
              </Box>
            ))}
          </Box>,
        )}
    </Box>
  )

  const around = (
    <Box flexDirection="column" gap={1}>
      {block(
        'Memory and limits',
        b.contextTokens > 0 ? `${count(b.contextTokens)} of ${count(b.contextWindow)} remembered` : undefined,
        <Box flexDirection="column">
          {b.limits.length === 0 && dim('Plan limits not reported yet.')}
          {shares.length > 0 && usage(shares)}
        </Box>,
      )}
      {(tokens > 0 || b.cost !== null) && (
        <Box gap={1} flexWrap="wrap">
          {big(tokens > 0 ? count(tokens) : '—', 'Tokens in this chat')}
          {b.cost !== null && big(`$${b.cost.toFixed(2)}`, 'Estimated cost')}
        </Box>
      )}
      {b.agents.length > 0 &&
        block(
        'Helpers',
        'Last 24 steps',
        <Box flexDirection="column">
          {b.agents.map(agent)}
        </Box>,
      )}
      {needs === 0 && review}
      {others.length > 0 &&
        card(
          'sessions',
          INK.line,
          'Your other chats',
          `${others.length} open`,
          <Box flexDirection="column">
            {others.slice(0, 8).map(session)}
            {others.length > 8 && dim(`And ${others.length - 8} more`)}
          </Box>,
        )}
      {b.history.length > 0 &&
        card(
          'log',
          INK.line,
          'Growth log',
          undefined,
          <Box flexDirection="column">
            {b.history.slice(0, 4).map(entry => {
              const [mark, color, word] = eventWord(entry.event)

              return (
                <Box flexDirection="column" marginTop={1}>
                  <Box justifyContent="space-between" gap={1}>
                    <Text bold color={color} wrap="truncate-end">{`${mark} ${word} · ${entry.file}`}</Text>
                    {dim(since(entry.at * 1000, now))}
                  </Box>
                  <Text color={INK.dim} wrap="truncate-end">
                    {entry.event === 'restored' ? entry.before : entry.after}
                  </Text>
                </Box>
              )
            })}
          </Box>,
        )}
      {card(
        'details',
        INK.line,
        null,
        undefined,
        <Box justifyContent="space-between" gap={1} flexWrap="wrap">
          {link('details', `${b.details ? '▾' : '▸'} More`, act.toggle, INK.text)}
          {!b.details && dim('Every step, tokens by model, skills')}
        </Box>,
      )}

      {b.details && (
        <Box flexDirection="column" gap={1}>
      {receipt &&
        block(
          'Skill summary',
          receipt.endedAt ? `Took ${minutes(receipt.endedAt - receipt.startedAt)}` : `● Running ${minutes(now - receipt.startedAt)}`,
          <Box flexDirection="column">
            <Text bold color={INK.text}>
              {receipt.skill}
            </Text>
            {say(`${plural(receipt.files.length, 'file')} changed · ${plural(receipt.errors, 'error')} · ${plural(receipt.agents.length, 'agent')}`)}
            {receipt.files.slice(0, 5).map(file => dim(short(file.replace(`${b.cwd}/`, ''))))}
            {Object.entries(receipt.tokens).map(([model, t]) => dim(`${model}: ${count(total(t))} tokens (estimate)`))}
          </Box>,
        )}
      {b.shot.target !== '' &&
        block(
          'Before and after',
          undefined,
          <Box flexDirection="column">
            {dim(short(b.shot.target))}
            {b.shot.note !== '' && say(b.shot.note)}
            {Image !== undefined &&
              [
                ['Before', b.shot.before],
                ['After', b.shot.after],
              ].map(
                ([title, file]) =>
                  file !== '' && (
                    <Box flexDirection="column">
                      <Text bold color={INK.text}>
                        {title}
                      </Text>
                      <Image
                        source={{ file: file!, format: 'png' }}
                        columns={Math.max(10, Math.min(255, wide))}
                        rows={Math.max(4, Math.min(255, Math.round(wide * 0.31)))}
                        alt={`${title} picture: use Open side by side`}
                      />
                    </Box>
                  ),
              )}
            {b.shot.page !== '' && link('compare', 'Open side by side', act.compare)}
          </Box>,
        )}

      {tokens > 0 &&
        block(
          'Tokens by model',
          'Updates after each reply',
          <Box flexDirection="column">
            {Object.entries(b.models).map(([model, t]) => say(`${model}: ${tokenLine(t)}`))}
            {Object.entries(b.byAgent).map(([id, t]) => (
              <Box justifyContent="space-between">
                {dim(id === 'main' ? 'Main chat' : nameOf(id))}
                {dim(count(total(t)))}
              </Box>
            ))}
          </Box>,
        )}

      {b.codex.sessions > 0 &&
        block(
          'Codex',
          'Last 7 days',
          <Box flexDirection="column">
            {b.codex.limits.length > 0 &&
              usage(
                b.codex.limits.map(l => ({
                  name: capital(`${limitName(l.kind)} limit`),
                  percent: l.percent,
                  color: level(l.percent, INK.blue)[1],
                  note: until(l.resetsAt, now),
                })),
              )}
            {Object.entries(b.codex.models).map(([model, t]) => say(`${model}: ${tokenLine(t)}`))}
          </Box>,
        )}

      {b.activity.length > 0 &&
        block(
          'Activity',
          'Newest first',
          <Box flexDirection="column">
            {b.activity
              .slice(-6)
              .reverse()
              .map(line => (
                <Box gap={1}>
                  <Text color={line.startsWith('✗') ? INK.red : line.startsWith('⊘') ? INK.dim : INK.green}>{line.slice(0, 1)}</Text>
                  <Text color={INK.dim} wrap="truncate-end">
                    {line.slice(2)}
                  </Text>
                </Box>
              ))}
          </Box>,
        )}
      {quiet.length > 0 && dim(`Nothing yet in: ${quiet.join(', ')}.`)}
      {b.shot.target === '' && dim('Screenshots before and after: /ideas-shot followed by a page or file.')}
        </Box>
      )}
    </Box>
  )

  return (
    <Box flexDirection="column" gap={1} paddingX={1} paddingY={1} backgroundColor={INK.page} minHeight={e.props.scroll?.bodyRows}>
      {controls}
      <Box flexDirection="column">
        <Text bold color={moodColor}>{`● ${moodWord}${b.busy && latest && latest.at > 0 ? ` for ${minutes(now - latest.at)}` : ''}`}</Text>
        <Text bold size="title" color={INK.text} maxLines={3}>
          {latest ? latest.text : 'Ask for something and this panel will follow it.'}
        </Text>
        {first && first !== latest && (
          <Text color={INK.dim} maxLines={2}>
            {`Started with: ${first.text}`}
          </Text>
        )}
        {dim([project, b.branch && `branch ${b.branch}`, b.model.replace(/^claude-/, '').replace(/-\d{8}$/, ''), b.startedAt > 0 && `open ${minutes(now - b.startedAt)}`].filter(Boolean).join(' · '))}
      </Box>

      {placement === 'full' && e.props.bodyColumns >= 110 ? (
        <Box gap={2} alignItems="flex-start">
          <Box flexDirection="column" width="58%">
            {story}
          </Box>
          <Box flexDirection="column" width="40%">
            {around}
          </Box>
        </Box>
      ) : (
        <Box flexDirection="column" gap={1}>
          {story}
          {around}
        </Box>
      )}

      {dim('Only about this chat. Everything stays on your computer.')}
    </Box>
  )
}
