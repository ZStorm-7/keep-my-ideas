'use strict'
// Text safety: anything from a chat passes through here before it is shown.
const SECRETS = [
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

const redact = text => SECRETS.reduce((out, [pattern, swap]) => out.replace(pattern, swap), String(text))

/** Hide secrets first, then shorten, so a cut never leaves half a key showing. */
const short = (text, max = 90) => {
  const line = redact(text).replace(/\s+/g, ' ').trim()
  return line.length > max ? `${line.slice(0, max - 1)}…` : line
}

const baseName = path => String(path || '').split(/[\\/]/).filter(Boolean).pop() || 'Unknown folder'

module.exports = { redact, short, baseName }
