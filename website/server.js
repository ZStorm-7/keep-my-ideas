'use strict'
// A small server for the website. No dependencies. It serves only the files beside it.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8' }
const PRIVATE = new Set(['server.js', 'package.json'])

function fileFor(url) {
  let name
  try {
    name = decodeURIComponent(url.split('?')[0])
  } catch {
    return ''
  }
  const file = path.join(__dirname, name === '/' ? 'index.html' : name)
  if (!file.startsWith(__dirname + path.sep) || PRIVATE.has(path.basename(file)) || !TYPES[path.extname(file)]) return ''
  return file
}

/**
 * Put a mark of each file's contents on the addresses a page loads it from. The host's cache tells browsers
 * to reuse a stylesheet for hours, which once paired a new page with an old one and left it blank.
 */
function stamp(page) {
  return page.replace(/\b(href|src|poster)="((?:img\/)?[\w-]+\.(?:css|js|png|jpg|mp4))"/g, (whole, attr, name) => {
    try {
      return `${attr}="${name}?v=${crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname, name))).digest('hex').slice(0, 10)}"`
    } catch {
      return whole
    }
  })
}

function origin(req) {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '')
  const scheme = String(req.headers['x-forwarded-proto'] || '').split(',')[0] === 'https' ? 'https' : 'http'
  return /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `${scheme}://${host}` : ''
}

const server = http.createServer((req, res) => {
  const file = fileFor(req.url || '/')
  fs.readFile(file || '.missing', (error, body) => {
    if (error || !file) {
      let page = 'Not found'
      let type = TYPES['.txt']
      try {
        page = stamp(fs.readFileSync(path.join(__dirname, '404.html'), 'utf8')).replaceAll('__ORIGIN__', origin(req))
        type = TYPES['.html']
      } catch {
        // Without the page, plain words will do.
      }
      res.writeHead(404, { 'content-type': type, 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache' })
      return res.end(req.method === 'HEAD' ? undefined : page)
    }
    const head = { 'content-type': TYPES[path.extname(file)], 'x-content-type-options': 'nosniff', 'cache-control': /\.(png|jpg|mp4|woff2)$/.test(file) ? 'public, max-age=86400' : 'no-cache' }
    // Link previews need whole addresses, and only the request knows the address the site is served from.
    if (file.endsWith('.html')) body = Buffer.from(stamp(body.toString('utf8')).replaceAll('__ORIGIN__', origin(req)))
    let status = 200
    // Safari plays a video only if it can ask for a part of it.
    const range = path.extname(file) === '.mp4' && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
    if (range && (range[1] || range[2])) {
      const size = body.length
      const from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]))
      const to = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1
      if (from > to || from >= size) {
        res.writeHead(416, { 'content-range': `bytes */${size}` })
        return res.end()
      }
      status = 206
      head['content-range'] = `bytes ${from}-${to}/${size}`
      body = body.subarray(from, to + 1)
    }
    if (path.extname(file) === '.mp4') head['accept-ranges'] = 'bytes'
    head['content-length'] = body.length
    res.writeHead(status, head)
    res.end(req.method === 'HEAD' ? undefined : body)
  })
})

const port = Number(process.env.PORT) || 8080
server.listen(port, '0.0.0.0', () => console.log(`Listening on ${port}`))
