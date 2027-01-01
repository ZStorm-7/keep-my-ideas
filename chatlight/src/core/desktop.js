'use strict'
// The Claude app keeps a small record for each of its chats. Only three things in it are used: both ids, and whether it is archived.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = () => path.join(process.platform === 'win32' ? process.env.APPDATA || os.homedir() : path.join(os.homedir(), 'Library', 'Application Support'), 'Claude', 'claude-code-sessions')

const seen = new Map() // file -> { stamp, chat, id, archived }, as most records do not change between looks

/** Every chat the app knows, by the id its log goes under. Null when the app keeps no records here. */
function records(dir = root()) {
  let files = []
  try {
    files = fs.readdirSync(dir, { recursive: true }).filter(f => /(^|[\\/])local_[^\\/]+\.json$/.test(f)).map(f => path.join(dir, f))
  } catch {
    return null
  }
  for (const file of files) {
    try {
      const { mtimeMs, size } = fs.statSync(file)
      const stamp = `${mtimeMs} ${size}`
      if (seen.get(file)?.stamp === stamp) continue
      const { sessionId, cliSessionId, isArchived } = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (!/^local_[A-Za-z0-9-]{1,64}$/.test(sessionId)) continue
      seen.set(file, { stamp, chat: cliSessionId, id: sessionId, archived: isArchived === true })
    } catch {
      // Being written just now: what was known before still holds.
    }
  }
  const known = new Set(files)
  for (const file of seen.keys()) if (file.startsWith(dir) && !known.has(file)) seen.delete(file)
  return new Map([...seen].filter(([file]) => known.has(file)).map(([, r]) => [r.chat, r]))
}

/** A chat of the app that was archived or deleted there is over, though its log stays behind. */
function gone(chat, known, now) {
  if (!known || !/desktop/.test(chat.entry || '') || chat.source !== 'claude') return false
  const record = known.get(chat.id)
  if (record) return record.archived
  return now - chat.last > 60_000 // a chat begun this minute may not have its record yet
}

module.exports = { root, records, gone }
