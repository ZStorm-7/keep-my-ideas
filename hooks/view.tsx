// How the panel looks. Colors are theme names, so light and dark both work,
// and every state has a mark and a word as well as a color.
import type { EngineInterface, RenderChildren, RenderInput } from 'claude-code'

import { count, grouped, limitName, minutes, short, spark, tokenLine, wordDiff } from './panel'
import type { Part } from './panel'
import { badgeSvg, gardenSvg, vineSvg } from './garden'
import type { Agent, Board, IdeaChange, Live, Run, Tokens } from '../types'

export type Actions = {
  preview: (id: string) => Promise<unknown>
  cancel: () => Promise<unknown>
  toggle: () => Promise<unknown>
  restore: (id: string) => Promise<unknown>
  keep: (id: string) => Promise<unknown>
  clear: () => Promise<unknown>
  refresh: () => Promise<unknown>
  compare: () => Promise<unknown>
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
              {one.id === b.me ? `${one.project} (this chat)` : one.project}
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
  const summary = [
    errors.length > 0 && plural(b.problems.length, 'error'),
    running > 0 && `${plural(running, 'agent')} working`,
    b.goals.length > 0 && `Goals ${done} of ${b.goals.length}`,
  ].filter(Boolean)

  return (
    <Box
      flexDirection="column"
      gap={1}
      paddingX={1}
      paddingY={1}
      backgroundColor={INK.page}
      minHeight={e.props.scroll?.bodyRows}
    >
      {Svg ? (
        <Svg
          source={gardenSvg(plants)}
          alt={`Your ideas, still yours. ${files} protected, ${needs} waiting for you.`}
        />
      ) : (
        <Box flexDirection="column">
          <Text bold color={INK.text}>
            {'Your ideas, still yours'}
          </Text>
          <Box gap={1}>
            {plants.map(plant => (
              <Text color={plant.changed ? INK.amber : INK.green}>{plant.changed ? '❦' : '♣'}</Text>
            ))}
          </Box>
        </Box>
      )}
      <Box justifyContent="space-between" gap={1}>
        <Text bold color={INK.text}>{`${files} file${files === 1 ? '' : 's'} protected`}</Text>
        <Text color={INK.dim} wrap="truncate-end">
          <Text color={INK.green}>●</Text> Watching
        </Text>
      </Box>

      {card(
        'review',
        needs > 0 ? INK.amber : INK.line,
        null,
        undefined,
        <Box flexDirection="column">
          <Box gap={1} flexWrap="wrap" alignItems="center">
            {Svg && <Svg source={badgeSvg(needs > 0)} width={22} height={22} alt={needs > 0 ? 'attention' : 'all clear'} />}
            <Text bold size="title" color={needs > 0 ? INK.amber : INK.green}>
              {`${Svg ? '' : needs > 0 ? '❦ ' : '✓ '}${needs > 0 ? 'Needs your review' : 'Nothing to review'}`}
            </Text>
            {needs > 0 && (
              <Text color={INK.amber} backgroundColor={INK.honey}>{` ${needs} change${needs > 1 ? 's' : ''} `}</Text>
            )}
          </Box>
          {needs === 0 && dim(files > 0 ? 'Your ideas are as you left them' : 'Ask: protect my ideas in PLAN.md')}
          {b.ideasNote !== '' && files > 0 && dim(b.ideasNote)}
          {b.ideas.map(idea)}
          <Box justifyContent="flex-end">
            {link('refresh', 'Check again', act.refresh)}
          </Box>
        </Box>,
      )}

      {b.live.length > 0 &&
        card(
          'sessions',
          INK.line,
          'Open chats',
          `${b.live.length} running`,
          <Box flexDirection="column">
            {b.live.slice(0, 8).map(session)}
            {b.live.length > 8 && dim(`And ${b.live.length - 8} more`)}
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
          {link('details', `${b.details ? '▾' : '▸'} Session details`, act.toggle, INK.text)}
          {summary.length > 0 && dim(summary.join(' · '))}
        </Box>,
      )}

      {b.details && (
        <Box flexDirection="column" gap={1}>
          <Box gap={2} flexWrap="wrap">
            {big(`${running}`, 'Agents working', running > 0 ? INK.green : INK.text)}
            {big(tokens > 0 ? count(tokens) : '—', 'Tokens used')}
            {b.cost !== null && big(`$${b.cost.toFixed(2)}`, 'Estimated cost')}
          </Box>

      {block(
        'Usage',
        undefined,
        <Box flexDirection="column">
          {b.limits.length === 0 && dim('Plan limits not reported yet.')}
          {shares.length > 0 && usage(shares)}
        </Box>,
      )}

      {block(
        'Agents',
        'Last 24 steps',
        <Box flexDirection="column">
          {row('main', 'Main chat', b.run ? 'running' : 'idle', b.doing.main?.last.slice(2) ?? 'No steps yet.', null)}
          {b.agents.map(agent)}
        </Box>,
      )}

      {b.goals.length > 0 &&
        block(
          'Goals',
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
          'Errors',
          `${b.problems.length} this session`,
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

      {b.changes.length > 0 &&
        block(
          'File changes',
          plural(b.changes.length, 'file'),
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

      {Svg && <Svg source={vineSvg()} alt="a vine" />}
      {dim('Saved copies stay in your project folder. Works with Claude Code, Gemini CLI and Codex.')}
    </Box>
  )
}
