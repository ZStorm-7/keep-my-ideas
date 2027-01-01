'use strict'
// Harvesting a finished chat's flower earns XP. Plain logic, so it can be tested.
const { dayOf, DAY } = require('./week')

const RANKS = [[1, 'Seed'], [10, 'Sprout'], [25, 'Sapling'], [45, 'Bloom'], [70, 'Grove'], [100, 'Old Oak']]
/** From this level a garden can go to seed: start again at level 1, and earn more for good. */
const SEED_AT = 100
/** Each generation earns a tenth more, up to double. */
const boost = seeds => 1 + Math.min(10, seeds || 0) / 10
const GOALS = [
  { id: 'three', name: 'Harvest 3 flowers', xp: 30, done: today => today.length >= 3 },
  { id: 'clean', name: 'Harvest one with no failed steps', xp: 20, done: today => today.some(e => e.clean) },
  { id: 'two', name: 'Harvest from 2 projects', xp: 20, done: today => new Set(today.map(e => e.project)).size >= 2 },
]

/** Each level costs 4% more than the one before, so the last ones cost nearly fifty times the first. Level 100 is about
 *  120,000 XP in all. */
const cost = at => Math.round(100 * 1.04 ** (at - 1))
function level(total) {
  let at = 1
  let into = Math.max(0, Math.floor(total))
  while (into >= cost(at)) {
    into -= cost(at)
    at += 1
  }
  return { level: at, into, need: cost(at) }
}

const rank = at => RANKS.filter(([from]) => at >= from).at(-1)[1]
const nextRank = at => RANKS.find(([from]) => from > at) || null

/** Days in a row with a harvest, up to today. A day not yet harvested today does not break it. */
function streak(entries, now) {
  const days = new Set(entries.map(e => dayOf(e.at)))
  let day = dayOf(now)
  if (!days.has(day)) day = dayOf(day - DAY / 2)
  let run = 0
  for (; days.has(day); day = dayOf(day - DAY / 2)) run += 1
  return run
}

/** 10 for finishing, 1 for each step that worked (up to 40), 10 for a clean run and 5 for each day of a streak (up to 25). */
function worth(chat, days) {
  const clean = !chat.failed && chat.worked > 0
  return { clean, xp: 10 + Math.min(40, chat.worked || 0) + (clean ? 10 : 0) + Math.min(25, Math.max(0, days - 1) * 5) }
}

const todays = (entries, now) => entries.filter(e => dayOf(e.at) === dayOf(now))

/** Adds one harvest to the settings and says what it earned. */
function harvest(settings, chat, now) {
  const before = level(settings.xp).level
  const days = streak([...settings.herbarium, { at: now }], now)
  const earned = worth(chat, days)
  const clean = earned.clean
  const xp = Math.round(earned.xp * boost(settings.seeds))
  const entry = { id: chat.id, at: now, project: chat.project, title: chat.title, worked: chat.worked, clean, xp }
  const had = new Set(todays(settings.herbarium, now).flatMap(e => e.goals || []))
  settings.herbarium = [entry, ...settings.herbarium].slice(0, 120)
  const met = GOALS.filter(g => !had.has(g.id) && g.done(todays(settings.herbarium, now)))
  entry.goals = met.map(g => g.id)
  entry.bonus = met.reduce((sum, g) => sum + g.xp, 0)
  settings.xp += entry.xp + entry.bonus
  const after = level(settings.xp).level
  return { gain: entry.xp + entry.bonus, goals: met.map(g => g.name), level: after, rank: rank(after), levelUp: after > before }
}

/** Takes the newest harvest of a chat back, with everything it earned. */
function undo(settings, id) {
  const at = settings.herbarium.findIndex(e => e.id === id)
  if (at < 0) return
  const [entry] = settings.herbarium.splice(at, 1)
  settings.xp = Math.max(0, settings.xp - (entry.xp || 0) - (entry.bonus || 0))
}

/** Rebirth: the level starts over and the earnings grow. Harvest history, streaks and goals stay. */
function goToSeed(settings) {
  if (level(settings.xp).level < SEED_AT) return false
  settings.seeds = (settings.seeds || 0) + 1
  settings.xp = 0
  return true
}

/** Flowers pressed before there was XP count too. */
function carryOver(settings) {
  if (Number.isFinite(settings.xp)) return
  settings.herbarium = settings.herbarium.map(e => ({ ...e, xp: e.xp ?? 10 + Math.min(40, e.worked || 0) }))
  settings.xp = settings.herbarium.reduce((sum, e) => sum + e.xp, 0)
}

/** What the journal shows. */
function standing(settings, now) {
  const { level: at, into, need } = level(settings.xp || 0)
  const today = todays(settings.herbarium, now)
  const met = new Set(today.flatMap(e => e.goals || []))
  const projects = new Map()
  for (const e of settings.herbarium) {
    if (now - e.at < 7 * DAY) projects.set(e.project, (projects.get(e.project) || 0) + (e.xp || 0) + (e.bonus || 0))
  }
  const next = nextRank(at)
  return {
    xp: settings.xp || 0, level: at, into, need, rank: rank(at), next: next ? { level: next[0], rank: next[1] } : null,
    streak: streak(settings.herbarium, now),
    seeds: settings.seeds || 0, boost: Math.round((boost(settings.seeds) - 1) * 100), canSeed: at >= SEED_AT, seedAt: SEED_AT,
    goals: GOALS.map(g => ({ name: g.name, xp: g.xp, done: met.has(g.id) })),
    ranking: [...projects].map(([project, xp]) => ({ project, xp })).sort((a, b) => b.xp - a.xp).slice(0, 5),
  }
}

module.exports = { level, cost, rank, streak, worth, harvest, undo, goToSeed, carryOver, standing, boost, GOALS, SEED_AT }
