// EV charging status tracker for Portugal (public NAP MOBI.E data only).
// Every run: stream the DATEX II evActualStatus feed, compare with the previous run's state (prev/, checked out from
// the `data` branch) and write dist/status-since.json. Entry format: see step.mjs. No personal data. No dependencies.
// { v: 1, publishedAt, generatedAt, prevPublishedAt, points: { "<PARTY>|<POINT>": entry } }
import fs from 'node:fs'
import { isComplete, nextEntry } from './step.mjs'

const FEEDS = ['https://pgm.mobie.pt/integration/nap/evActualStatus', 'https://ev-nap.mobie.pt/integration/nap/evActualStatus']

const RE = /<(?:\w+:)?publicationTime>([^<]+)<|<(?:\w+:)?energyInfrastructureSiteStatus>\s*<(?:\w+:)?reference[^>]*?\bid="([^"]+)"|<(?:\w+:)?refillPointStatus\b[^>]*>\s*<(?:\w+:)?reference[^>]*?\bid="([^"]+)"\s*\/>\s*<(?:\w+:)?status>([^<]*)</g
const code = (s) => ({ available: 'a', charging: 'o', occupied: 'o', reserved: 'o', blocked: 'o', outOfOrder: 'x', inoperative: 'x', faulted: 'x' }[s.trim()] ?? 'u')

async function fetchFeed() {
  let last = ''
  for (const url of FEEDS) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'ev-status-tracker (personal project; github.com/BrunGomes19/ev-status-tracker)' } })
      if (!res.ok || !res.body) { last = `HTTP ${res.status}`; continue }
      const points = new Map(), charging = new Set()
      let publishedAt = null, site = null, buf = ''
      const dec = new TextDecoder()
      const scan = (final) => {
        RE.lastIndex = 0
        let m, end = 0
        while ((m = RE.exec(buf))) {
          end = RE.lastIndex
          if (m[1]) publishedAt ??= m[1].trim()
          else if (m[2]) site = m[2]
          else if (m[3] && site) {
            const key = `${site.split('-')[0]}|${m[3]}`
            points.set(key, code(m[4]))
            if (m[4].trim() === 'charging') charging.add(key); else charging.delete(key)
          }
        }
        buf = final ? '' : buf.slice(Math.max(end, buf.length - 4096))
      }
      for await (const chunk of res.body) { buf += dec.decode(chunk, { stream: true }); if (buf.length > 1 << 20) scan(false) }
      buf += dec.decode()
      const complete = isComplete(buf.slice(-200))
      scan(true)
      if (!complete) { last = `truncated after ${points.size} points`; continue }
      if (points.size < 1000) { last = `only ${points.size} points`; continue }
      return { publishedAt, points, charging }
    } catch (e) { last = String(e) }
  }
  throw new Error(`feed unavailable: ${last}`)
}

function readPrev() {
  try { const j = JSON.parse(fs.readFileSync('prev/status-since.json', 'utf8')); return j?.v === 1 ? j : null } catch { return null }
}

const { publishedAt, points, charging } = await fetchFeed()
const prev = readPrev()
const sec = (iso) => Math.floor((Date.parse(iso ?? '') || Date.now()) / 1000)
let out = {}, changed = 0
if (prev && prev.publishedAt === publishedAt) {
  console.log(`feed not republished since ${publishedAt}; keeping previous state`)
  out = prev.points
} else {
  const now = sec(publishedAt), lastRun = prev ? sec(prev.publishedAt) : 0
  for (const [key, s] of points) {
    const p = prev?.points?.[key]
    if (p && p[0] !== s) changed++
    out[key] = nextEntry(p, s, charging.has(key), now, lastRun)
  }
}
fs.mkdirSync('dist', { recursive: true })
fs.writeFileSync('dist/status-since.json', JSON.stringify({ v: 1, publishedAt, generatedAt: new Date().toISOString(), prevPublishedAt: prev?.publishedAt ?? null, points: out }))
console.log(`points ${points.size}, changed ${changed}, published ${publishedAt}, previous ${prev?.publishedAt ?? 'none'}`)
