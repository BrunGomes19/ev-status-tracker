// Open Tesla Supercharger sites in Portugal from supercharge.info (community data), rebuilt at most once a day,
// otherwise the previously published superchargers-pt.json is reused. Fields kept: id, name, gps, stalls, kW, otherEVs.
import fs from 'node:fs'

const SRC = 'https://supercharge.info/service/supercharge/allSites'
const PREV_URL = process.env.PREV_SC_URL
fs.mkdirSync('dist', { recursive: true })

let prev = null
try { if (PREV_URL) { const r = await fetch(`${PREV_URL}?t=${Date.now()}`); if (r.ok) prev = await r.json() } } catch {}
const age = prev?.generatedAt ? (Date.now() - Date.parse(prev.generatedAt)) / 3.6e6 : Infinity
if (prev?.sites && age < 24) {
  fs.writeFileSync('dist/superchargers-pt.json', JSON.stringify(prev))
  console.log(`superchargers: reused (${prev.sites.length} sites, built ${age.toFixed(1)} h ago)`)
} else {
  try {
    const r = await fetch(SRC, { headers: { 'user-agent': 'ev-status-tracker (personal project; github.com/BrunGomes19/ev-status-tracker)' } })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const all = await r.json()
    const sites = all
      .filter((s) => s?.address?.country === 'Portugal' && s.status === 'OPEN' && s.gps)
      .map((s) => ({ id: s.id, name: s.name, city: s.address.city ?? '', street: s.address.street ?? '', lat: s.gps.latitude, lng: s.gps.longitude, stalls: s.stallCount ?? 0, kw: s.powerKilowatt ?? null, otherEVs: !!s.otherEVs }))
    if (sites.length < 3) throw new Error(`only ${sites.length} sites`)
    fs.writeFileSync('dist/superchargers-pt.json', JSON.stringify({ generatedAt: new Date().toISOString(), source: 'supercharge.info (community data)', sites }))
    console.log(`superchargers: rebuilt — ${sites.length} open sites in Portugal`)
  } catch (e) {
    if (prev?.sites) { fs.writeFileSync('dist/superchargers-pt.json', JSON.stringify(prev)); console.log(`superchargers: rebuild failed (${e}), kept previous`) }
    else console.log(`superchargers: failed (${e})`)
  }
}
