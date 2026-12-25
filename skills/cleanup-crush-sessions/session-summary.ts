#!/usr/bin/env tsx
// Summarize crush sessions so an agent can group them by actual topic.
// Usage:
//   tsx session-summary.ts [--top|--children|--all]
// Scope: the project containing the current working directory. The DB is found
// by walking up from cwd to the nearest .crush/crush.db, matching the scope of
// `crush session list`. Other projects' DBs are deliberately not reachable.
// Default flag: --top.
//
// Session ids are reported as the same short hash ids `crush session list`
// shows (the first 7 hex chars of the XXH3 hash of the UUID), so they can be
// passed straight to `crush session delete` / `crush session rename`. The hash
// is resolved by shelling out to `crush session list --json` instead of
// reimplementing it, so it always matches the installed crush.

import { DatabaseSync } from 'node:sqlite'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

if (process.argv[2] && !process.argv[2].startsWith('--')) {
  console.error('Refusing to read a DB outside the current working directory.')
  console.error('Run this script from inside the project you want to clean up.')
  process.exit(1)
}

function findDb(): string {
  let dir = resolve(process.cwd())
  while (true) {
    const candidate = join(dir, '.crush', 'crush.db')
    if (existsSync(candidate)) return candidate
    const parent = dirname(dir)
    if (parent === dir) {
      console.error(`No .crush/crush.db found above ${process.cwd()}.`)
      process.exit(1)
    }
    dir = parent
  }
}

// uuid -> full XXH3 hash id, exactly as `crush session list --json` reports it.
function hashIds(): Map<string, string> {
  try {
    const raw = execFileSync('crush', ['session', 'list', '--json'], {
      encoding: 'utf8',
      cwd: process.cwd(),
    })
    const rows = JSON.parse(raw) as { id: string; uuid: string }[]
    return new Map(rows.map(r => [r.uuid, r.id]))
  } catch {
    console.error('Could not run `crush session list --json`; falling back to full UUIDs.')
    return new Map()
  }
}

const dbPath = findDb()
const flag = process.argv.find(a => a.startsWith('--')) ?? '--top'

const db = new DatabaseSync(dbPath, { readOnly: true })
const byUuid = hashIds()

function short(uuid: string): string {
  // 7 chars, matching what `crush session list` prints; a full UUID is a
  // valid (if uglier) delete/rename target if the hash lookup failed.
  return byUuid.get(uuid)?.slice(0, 7) ?? uuid
}

function fmtTs(ts: number): string {
  if (ts < 1e11) ts *= 1000 // seconds -> ms
  else if (ts > 1e15) ts /= 1e6 // nanoseconds -> ms
  return new Date(ts).toISOString().slice(0, 16).replace('T', ' ')
}

function textOf(parts: string | null): string {
  if (!parts) return ''
  try {
    for (const part of JSON.parse(parts)) {
      if (part.type === 'text') {
        const t = String(part.data?.text ?? '').trim()
        if (t) return t
      }
    }
  } catch { /* ignore malformed parts */ }
  return ''
}

function userTexts(id: string): string[] {
  const rows = db.prepare(
    `SELECT parts FROM messages WHERE session_id = ? AND role = 'user' ORDER BY created_at`
  ).all(id) as { parts: string | null }[]
  return rows.map(r => textOf(r.parts)).filter(Boolean)
}

function lastAssistantText(id: string): string {
  const row = db.prepare(
    `SELECT parts FROM messages WHERE session_id = ? AND role = 'assistant'
     ORDER BY created_at DESC LIMIT 1`
  ).get(id) as { parts: string | null } | undefined
  return row ? textOf(row.parts) : ''
}

type Row = { id: string; parent: string; title: string; message_count: number; updated_at: number }

const topRows = db.prepare(
  `SELECT id, COALESCE(parent_session_id, '') AS parent, COALESCE(title, '') AS title,
          message_count, updated_at
   FROM sessions
   WHERE parent_session_id IS NULL OR parent_session_id = ''
   ORDER BY updated_at DESC`
).all() as Row[]
const childRows = db.prepare(
  `SELECT id, COALESCE(parent_session_id, '') AS parent, COALESCE(title, '') AS title,
          message_count, updated_at
   FROM sessions
   WHERE parent_session_id IS NOT NULL AND parent_session_id != ''
   ORDER BY updated_at DESC`
).all() as Row[]

const showTop = flag === '--top' || flag === '--all'
const showChildren = flag === '--children' || flag === '--all'

if (showTop) {
  console.log(`TOP-LEVEL SESSIONS (${topRows.length}) — shown in 'crush session list'`)
  for (const r of topRows) {
    const users = userTexts(r.id)
    const last = lastAssistantText(r.id)
    console.log('='.repeat(100))
    console.log(`${short(r.id)} | ${fmtTs(r.updated_at)} | msgs=${r.message_count} | ${r.title.slice(0, 60)}`)
    console.log(`  first user : ${(users[0] ?? '').replace(/\s+/g, ' ').slice(0, 140)}`)
    if (users.length > 1) console.log(`  last  user : ${users[users.length - 1].replace(/\s+/g, ' ').slice(0, 140)}`)
    console.log(`  last  asst : ${last.replace(/\s+/g, ' ').slice(0, 160)}`)
  }
}

if (showChildren) {
  console.log(`\nSUB-AGENT SESSIONS (${childRows.length}) — hidden from 'crush session list'`)
  for (const r of childRows) {
    const parent = byUuid.has(r.parent) ? short(r.parent) : `(orphan) ${r.parent}`
    console.log(`${r.id} | parent=${parent} | msgs=${r.message_count} | ${r.title.slice(0, 60)}`)
  }
  if (childRows.length) {
    console.log('\nDeleting a parent session already deletes its sub-agents. Only orphaned')
    console.log('sub-agents (parent no longer present) need a manual delete by exact stored id:')
    console.log("  crush session delete '<id>'")
  }
}
