// Chatlight connector for OpenCode. It only listens, and writes one small file per chat to ~/.chatlight/chats.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const short = (text, most = 200) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, most)

export function tracker(folder, directory) {
  const chats = new Map()
  const names = new Map()
  return event => {
    const type = event?.type || ''
    const data = event?.data || {}
    const id = data.sessionID || data.form?.sessionID
    if (!/^(session|permission|form)\./.test(type) || !/^[A-Za-z0-9_-]{1,60}$/.test(id || '')) return
    const file = path.join(folder, `opencode-${id}.json`)
    if (type === 'session.deleted') {
      chats.delete(id)
      fs.rmSync(file, { force: true })
      return
    }
    const chat = chats.get(id) || { tool: 'OpenCode', cwd: event.location?.directory || directory || '', worked: 0, failed: 0, steps: [], row: 0, state: 'working' }
    const set = (state, why = '') => Object.assign(chat, { state, why })
    const step = ok => {
      chat[ok ? 'worked' : 'failed'] += 1
      chat.steps = [...chat.steps, ok ? 1 : 0].slice(-24)
      chat.row = ok ? 0 : chat.row + 1
      if (chat.row >= 3) set('stuck', `${chat.row} steps failed in a row`)
      else set('working')
    }
    if (type === 'session.inbox.enqueued' && data.item?.type === 'user') Object.assign(set('working'), { asked: short(data.item.payload?.text), startedAt: Date.now(), row: 0 })
    else if (type === 'session.execution.started') set('working')
    else if (type === 'session.tool.input.started') names.set(data.callID, data.name)
    else if (type === 'session.tool.success') step(true)
    else if (type === 'session.tool.failed') {
      chat.lastError = short(`${names.get(data.callID) || 'A step'}: ${data.error?.message || 'failed'}`, 70)
      step(false)
    } else if (type === 'permission.asked') set('needs-you', 'Needs your OK')
    else if (type === 'form.created') set('needs-you', 'It asked you a question')
    else if (type === 'permission.replied' || type === 'form.replied' || type === 'form.cancelled') set('working')
    else if (type === 'session.execution.succeeded') set('done')
    else if (type === 'session.execution.interrupted') set('done', 'You stopped it')
    else if (type === 'session.execution.failed') set('stuck', short(data.error?.message || 'The request failed', 80))
    else if (type === 'session.renamed') chat.title = short(data.title, 60)
    else return
    chats.set(id, chat)
    const { row, ...out } = chat
    fs.mkdirSync(folder, { recursive: true })
    fs.writeFileSync(`${file}.part`, JSON.stringify(out))
    fs.renameSync(`${file}.part`, file)
  }
}

export default {
  id: 'chatlight',
  setup(context) {
    const stop = new AbortController()
    const note = tracker(path.join(os.homedir(), '.chatlight', 'chats'), context.location?.directory)
    // Not awaited: it runs for as long as OpenCode does, and a problem here must never reach the chat.
    void (async () => {
      for await (const event of context.event.subscribe({ signal: stop.signal })) {
        try {
          note(event)
        } catch {}
      }
    })().catch(() => {})
    return () => stop.abort()
  },
}
