'use strict'
// Reads only what was added to a log since the last look.
const fs = require('node:fs')

const CHUNK = 4 * 1024 * 1024

function readNew(path, memo) {
  const { size, mtimeMs } = fs.statSync(path)
  if (size < memo.offset) Object.assign(memo, { offset: 0, rest: '', data: null }) // rewritten
  const lines = []
  if (size > memo.offset) {
    const file = fs.openSync(path, 'r')
    try {
      const buffer = Buffer.alloc(CHUNK)
      let carry = memo.rest ? Buffer.from(memo.rest, 'base64') : Buffer.alloc(0)
      while (memo.offset < size) {
        const got = fs.readSync(file, buffer, 0, Math.min(CHUNK, size - memo.offset), memo.offset)
        if (got <= 0) break
        memo.offset += got
        const joined = Buffer.concat([carry, buffer.subarray(0, got)])
        const end = joined.lastIndexOf(10)
        carry = Buffer.from(joined.subarray(end + 1))
        if (end >= 0) {
          for (const line of joined.subarray(0, end).toString('utf8').split('\n')) {
            try {
              lines.push(JSON.parse(line))
            } catch {
              // A half-written or foreign line is skipped.
            }
          }
        }
      }
      memo.rest = carry.toString('base64')
    } finally {
      fs.closeSync(file)
    }
  }
  return { lines, mtimeMs }
}

module.exports = { readNew }
