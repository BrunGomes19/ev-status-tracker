// EV charging status tracker for Portugal (public NAP MOBI.E data only).
// Every run: stream the DATEX II evActualStatus feed, compare with the previous run's published state, and write
// dist/status-since.json: per point, current status + since when (as first observed by this tracker) + typical
// charging-session length learned from observed sessions. No personal data. Node ≥ 20, no dependencies.
//
// Output format (v1):
// { v: 1, publishedAt, generatedAt, prevPublishedAt,
//   points: { "<PARTY>|<POINT>": [status, since, n, avgMin] } }
//   status: "a" available | "o" occupied (charging/reserved/blocked) | "x" out of service | "u" unknown
//   since:  epoch seconds when this status was first observed, or 0 when unknown (first time seen)
//   n/avgMin: number of completed charging sessions observed and their average length (minutes)
import fs from 'node:fs'

const FEEDS = ['https://pgm.mobie.pt/integration/nap/evActualStatus', 'https://ev-nap.mobie.pt/integration/nap/evActualStatus']
const PREV_URL = process.env.PREV_URL // previously published status-since.json
const OUT = 'dist'

const RE = /<(?:\w+:)?publicationTime>([^<]+)<|<(?:\w+:)?energyInfrastructureSiteStatus>\s*<(?:\w+:)?reference[^>]*?\bid="([^"]+)"|<(?:\w+:)?refillPointStatus\b[^>]*>\s*<(?:\w+:)?reference[^>]*?\bid="([^"]+)"\s*\/>\s*<(?:\w+:)?status>([^<]*)</g
const code = (s) => ({ available: 'a', charging: 'o', occupied: 'o', reserved: 'o', blocked: 'o', outOfOrder: 'x', inoperative: 'x', faulted: 'x' }[s.trim()] ?? 'u')

async function fetchFeed() {
  let last = ''
  for (const url of FEEDS) {
    try {
      const res = await fetch(url, { headers: { 'user-agent': 'ev-status-tracker (personal project; github.com/BrunGomes19/ev-status-tracker)' } })
      if (!res.ok || !res.body) { last = `HTTP ${res.status}`; continue }
      const points = new Map()
      let publishedAt = null, site = null, buf = ''
      const dec = new TextDecoder()
      const scan = (final) => {
        RE.lastIndex = 0
        let m, end = 0
        while ((m = RE.exec(buf))) {
          end = RE.lastIndex
          if (m[1]) publishedAt ??= m[1].trim()
          else if (m[2]) site = m[2]
          else if (m[3] && site) points.set(`${site.split('-')[0]}|${m[3]}`, code(m[4]))
        }
        buf = final ? '' : buf.slice(Math.max(end, buf.length - 4096))
      }
      for await (const chunk of res.body) { buf += dec.decode(chunk, { stream: true }); if (buf.length > 1 << 20) scan(false) }
      buf += dec.decode(); scan(true)
      if (points.size < 1000) { last = `only ${points.size} points`; continue }
      return { publishedAt, points }
    } catch (e) { last = String(e) }
  }
  throw new Error(`feed unavailable: ${last}`)
}

async function fetchPrev() {
  if (!PREV_URL) return null
  try {
    const r = await fetch(`${PREV_URL}?t=${Date.now()}`)
    if (!r.ok) return null
    const j = await r.json()
    return j?.v === 1 ? j : null
  } catch { return null }
}

const { publishedAt, points } = await fetchFeed()
const prev = await fetchPrev()
const nowSec = Math.floor((Date.parse(publishedAt ?? '') || Date.now()) / 1000)
if (prev && prev.publishedAt === publishedAt) {
  console.log(`feed not republished since ${publishedAt}; keeping previous state`)
}
const out = {}
let changed = 0, sessions = 0, firstSeen = 0
for (const [key, s] of points) {
  const p = prev?.points?.[key]
  let since = 0, n = p?.[2] ?? 0, avg = p?.[3] ?? 0
  if (!p) firstSeen++
  else if (p[0] === s) since = p[1]
  else {
    since = nowSec
    changed++
    // a charging session ended (occupied → anything else) and we know when it started → learn its length
    if (p[0] === 'o' && p[1] > 0) {
      const mins = (nowSec - p[1]) / 60
      if (mins >= 5 && mins <= 12 * 60) { n += 1; avg = avg + (mins - avg) / Math.min(n, 30); sessions++ } // running mean, recent-weighted after 30
    }
  }
  out[key] = [s, since, n, Math.round(avg * 10) / 10]
}
fs.mkdirSync(OUT, { recursive: true })
fs.writeFileSync(`${OUT}/status-since.json`, JSON.stringify({ v: 1, publishedAt, generatedAt: new Date().toISOString(), prevPublishedAt: prev?.publishedAt ?? null, points: out }))
fs.writeFileSync(`${OUT}/index.html`, `<!doctype html><meta charset="utf-8"><title>ev-status-tracker</title><p>Public NAP MOBI.E charging status with "since" times. Data: <a href="status-since.json">status-since.json</a> (feed published ${publishedAt}). Source: NAP Portugal / MOBI.E (open data).</p>`)
console.log(`points ${points.size}, changed ${changed}, new ${firstSeen}, sessions learned ${sessions}, published ${publishedAt}`)
