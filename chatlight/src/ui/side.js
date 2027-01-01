// The docked panel draws the same state as the top bar, for one chat at a time. Text goes in with textContent only.
'use strict'
;(() => {
  const $ = id => document.getElementById(id)
  const api = window.chatlight || { act() {}, onState() {}, onJumped() {}, onIdeas() {} }
  const WORDS = { 'needs-you': 'Needs you', stuck: 'Stuck', working: 'Working', done: 'Done', idle: 'Idle' }
  const NS = 'http://www.w3.org/2000/svg'
  let state = null
  let chosen = '' // empty: follow whichever chat wrote last
  let shown = null
  let waiting = null // another chat that wants you
  let seen = { id: '', steps: 0 }

  const say = (id, text) => {
    const node = $(id)
    if (node.textContent !== text) node.textContent = text
  }
  const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
  const big = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : `${Math.round(n)}`)
  const shape = (tag, attrs) => {
    const node = document.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
    return node
  }

  /** A leaf for each of the last steps: green when it worked, brown when it failed. Only a new one pops. */
  function vine(chat) {
    const steps = chat.steps || []
    const key = `${chat.id} ${steps.join('')}`
    if ($('vine').dataset.key === key) return
    $('vine').dataset.key = key
    const y = x => 22 + Math.sin(x / 34) * 5
    const parts = [shape('path', { class: 'stem', d: `M4 ${y(4)}${Array.from({ length: 31 }, (_, i) => `L${14 + i * 10} ${y(14 + i * 10).toFixed(1)}`).join('')}` })]
    steps.forEach((ok, i) => {
      const x = 12 + i * 12.6
      const side = i % 2 ? 1 : -1
      parts.push(shape('path', { class: `${ok ? 'ok' : 'dry'}${seen.id === chat.id && i === steps.length - 1 && chat.worked + chat.failed > seen.steps ? ' new' : ''}`, d: `M${x} ${y(x).toFixed(1)}q-1 ${side * 11} 11 ${side * 14}q2 ${side * -11} -11 ${side * -14}z` }))
    })
    $('vine').replaceChildren(...parts)
    seen = { id: chat.id, steps: chat.worked + chat.failed }
  }

  function choose() {
    const options = [['', 'Latest chat'], ...state.chats.map(c => [c.id, `${WORDS[c.state]} · ${state.settings.privacy ? c.project : c.title}`.slice(0, 70)])]
    const key = JSON.stringify(options)
    if ($('chats').dataset.key === key || document.activeElement === $('chats')) return // never rebuilt under an open list
    $('chats').dataset.key = key
    $('chats').replaceChildren(...options.map(([value, words]) => Object.assign(document.createElement('option'), { value, textContent: words })))
    $('chats').value = chosen
  }

  function draw(next) {
    state = next
    const s = state.settings
    document.documentElement.dataset.theme = s.theme
    document.body.classList.toggle('folded', Boolean(s.dockFolded))
    $('wide').setAttribute('aria-pressed', Boolean(s.dockWide))
    $('wide').setAttribute('aria-label', s.dockWide ? 'Make the panel narrower' : 'Make the panel wider')
    const urgent = state.chats.find(c => c.state === 'needs-you' || c.state === 'stuck')
    $('tab').className = urgent ? urgent.state : ''
    if (chosen && !state.chats.some(c => c.id === chosen)) chosen = ''
    choose()
    const chat = state.chats.find(c => c.id === chosen) || [...state.chats].sort((a, b) => a.quietMs - b.quietMs)[0]
    if (chat && (shown?.id !== chat.id || Date.now() - asked > 5000)) {
      asked = Date.now()
      api.act('ideas', chat.id)
    }
    if (shown?.id !== chat?.id) $('ideas-card').hidden = true
    shown = chat || null
    const others = state.chats.filter(c => c !== shown && (c.state === 'needs-you' || c.state === 'stuck'))
    waiting = others[0] || null
    $('urgent').hidden = !waiting
    if (waiting) say('urgent', `${others.length === 1 ? 'Another chat needs you' : `${others.length} other chats need you`}: ${waiting.project} →`)
    $('empty').hidden = Boolean(chat)
    $('chat').hidden = !chat
    if (!chat) return
    const hide = text => (s.privacy ? 'Hidden for screen sharing' : text)
    $('state').className = `pill ${chat.state}`
    say('state', WORDS[chat.state])
    say('title', hide(chat.title))
    say('where', [chat.tool || { claude: 'Claude', codex: 'Codex', gemini: 'Gemini' }[chat.source] || 'Other', chat.project, chat.model].filter((v, i, a) => v && a.indexOf(v) === i).join(' · '))
    say('why', hide(chat.why))
    const minutes = Math.floor(chat.quietMs / 60000)
    say('quiet', minutes < 1 ? 'Active just now' : minutes < 60 ? `Quiet for ${minutes}m` : `Quiet for ${Math.floor(minutes / 60)}h ${minutes % 60}m`)
    $('nudge').hidden = chat.state !== 'stuck'
    say('tally', `${many(chat.worked + chat.failed, 'step')}${chat.failed ? `, ${chat.failed} failed` : ''}`)
    vine(chat)
    say('worked', chat.lastWorked && !s.privacy ? `Last: ${chat.lastWorked}` : '')
    say('error', chat.lastError && !s.privacy ? `Failed: ${chat.lastError}` : '')
    $('asked-card').hidden = !chat.asked || chat.asked === chat.title
    say('asked', hide(chat.asked || ''))
    const files = s.privacy ? [] : chat.files || []
    $('files-card').hidden = files.length === 0
    if ($('files').dataset.key !== files.join('\n')) {
      $('files').dataset.key = files.join('\n')
      $('files').replaceChildren(...files.map(f => Object.assign(document.createElement('li'), { textContent: f })))
    }
    say('tokens', [chat.tokens ? `${big(chat.tokens)} tokens today in this chat` : '', chat.context ? `${big(chat.context)} in its memory` : ''].filter(Boolean).join(' · ') || 'No token counts from this tool.')
    const limits = JSON.stringify(state.limits.map(l => [l.tool, l.name, Math.round(l.percent)]))
    if ($('limits').dataset.key !== limits) {
      $('limits').dataset.key = limits
      $('limits').replaceChildren(
        ...state.limits.map(l => {
          const used = Math.max(0, Math.min(100, Math.round(l.percent)))
          const row = Object.assign(document.createElement('div'), { className: 'limit' })
          const words = document.createElement('span')
          words.append(Object.assign(document.createElement('b'), { textContent: `${l.tool} ${l.name}` }), `${used}% used`)
          row.append(words, Object.assign(document.createElement('progress'), { max: 100, value: used }))
          return row
        }),
      )
    }
  }

  let asked = 0
  let armed = '' // restoring takes a second press
  const button = (words, run) => {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: words })
    b.addEventListener('click', () => run(b))
    return b
  }

  /** The protected ideas of the chat on show, whichever tool it is in. */
  function drawIdeas(found) {
    if (!shown || found.id !== shown.id) return
    const hidden = state.settings.privacy
    const changes = hidden ? [] : found.changes
    $('ideas-card').hidden = false
    say('ideas-count', found.changes.length ? `${many(found.changes.length, 'idea')} changed` : '')
    say('ideas-note', !found.python ? 'Install Python 3 to check your ideas here.' : hidden && found.changes.length ? 'Hidden for screen sharing.' : !found.protected.length ? 'Nothing is protected in this folder yet. Tell your agent: protect my ideas in PLAN.md' : found.changes.length ? '' : `${many(found.protected.length, 'file')} protected, just as you left ${found.protected.length === 1 ? 'it' : 'them'}.`)
    const key = JSON.stringify([found.id, changes])
    if ($('ideas').dataset.key === key) return // a second press must not be lost to a redraw
    $('ideas').dataset.key = key
    armed = ''
    $('ideas').replaceChildren(...changes.map(c => {
      const item = document.createElement('article')
      const line = (words, text) => Object.assign(document.createElement('blockquote'), { textContent: `${words}: ${text}` })
      const row = Object.assign(document.createElement('div'), { className: 'buttons' })
      row.append(
        button('Restore mine', b => {
          if (armed !== c.id) {
            armed = c.id
            b.textContent = 'Press again to restore'
            return
          }
          api.act('idea', { chat: found.id, action: 'restore', change: c.id })
          toast('Restoring your words.')
        }),
        button('Keep new', () => api.act('idea', { chat: found.id, action: 'keep', change: c.id })),
      )
      item.append(Object.assign(document.createElement('b'), { textContent: c.file }), line('Yours', c.before), line('Now', c.after ?? '(removed)'), row)
      return item
    }))
  }

  let fading
  const toast = words => {
    say('toast', words)
    $('toast').classList.add('on')
    clearTimeout(fading)
    fading = setTimeout(() => $('toast').classList.remove('on'), 2600)
  }

  $('chats').addEventListener('change', () => {
    chosen = $('chats').value
    $('chats').blur()
    draw(state)
  })
  $('urgent').addEventListener('click', () => {
    if (!waiting) return
    chosen = waiting.id
    $('chats').value = chosen
    draw(state)
  })
  $('go').addEventListener('click', () => shown && api.act('jump', shown.id))
  $('nudge').addEventListener('click', () => {
    if (!shown) return
    api.act('copy-nudge', shown.id)
    toast('Copied. Paste it into the chat.')
  })
  $('fold').addEventListener('click', () => api.act('toggle', 'dockFolded'))
  $('tab').addEventListener('click', () => api.act('toggle', 'dockFolded'))
  $('wide').addEventListener('click', () => api.act('toggle', 'dockWide'))
  api.onState(draw)
  api.onIdeas(drawIdeas)
  api.onJumped(({ found, copied, archived }) => {
    if (!found) toast(archived ? 'That chat is archived.' : copied ? 'No window found, so the resume command is copied.' : 'I couldn’t find its window.')
  })
  window.sidePanel = { draw, drawIdeas }
})()
