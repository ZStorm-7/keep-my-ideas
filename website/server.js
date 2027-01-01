'use strict'
// A small server for the website. No dependencies. It serves only the files beside it.
const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' }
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

const server = http.createServer((req, res) => {
  const file = fileFor(req.url || '/')
  fs.readFile(file || '.missing', (error, body) => {
    if (error || !file) {
      res.writeHead(404, { 'content-type': TYPES['.txt'] })
      return res.end('Not found')
    }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'x-content-type-options': 'nosniff', 'cache-control': /\.(png|woff2)$/.test(file) ? 'public, max-age=86400' : 'no-cache' })
    res.end(req.method === 'HEAD' ? undefined : body)
  })
})

const port = Number(process.env.PORT) || 8080
server.listen(port, '0.0.0.0', () => console.log(`Listening on ${port}`))
