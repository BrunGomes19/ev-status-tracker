// Opening hours per charging site from the official NAP static file (evChargingInfra, ~180 MB), rebuilt at most once
// a day; otherwise the previously published hours.json is reused. Only CONFIRMED hours are written:
// OpenAllHours → "24/7"; OperatingHoursSpecification with validPeriods → spans per weekday (0=Sun). Unknown → absent.
import fs from 'node:fs'
import { missingStations } from './extras.mjs'

const INFRA = ['https://pgm.mobie.pt/integration/nap/evChargingInfra', 'https://ev-nap.mobie.pt/integration/nap/evChargingInfra']
const MAX_AGE_H = 24
const DAY = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 }
const toMin = (t) => { const [h, m] = t.split(':').map(parseFloat); return Math.round(h * 60 + m) }

function previous() {
  try { return JSON.parse(fs.readFileSync('prev/hours.json', 'utf8')) } catch { return null }
}

function parse(xml) {
  const starts = []
  const re = /<ns\d+:energyInfrastructureSite id="([^"]+)"/g
  let m
  while ((m = re.exec(xml))) starts.push([m.index, m[1]])
  const sites = {}
  let open247 = 0, spec = 0, unknown = 0
  for (let i = 0; i < starts.length; i++) {
    const [pos, id] = starts[i]
    const block = xml.slice(pos, i + 1 < starts.length ? starts[i + 1][0] : xml.length)
    const oh = block.match(/<ns\d+:operatingHours xsi:type="ns\d+:(\w+)"[^>]*?(\/>|>[\s\S]*?<\/ns\d+:operatingHours>)/)
    if (!oh) { unknown++; continue }
    if (oh[1] === 'OpenAllHours') { sites[id] = '24/7'; open247++; continue }
    const sched = {}
    for (const p of oh[2].matchAll(/<validPeriod>([\s\S]*?)<\/validPeriod>/g)) {
      const st = p[1].match(/<startTimeOfPeriod>([^<]+)</)?.[1], en = p[1].match(/<endTimeOfPeriod>([^<]+)</)?.[1]
      if (!st || !en) continue
      let a = toMin(st), b = toMin(en)
      if (b >= 1439) b = 1440
      if (b <= a) b += 1440
      const days = [...p[1].matchAll(/<applicableDay>(\w+)</g)].map((d) => DAY[d[1]]).filter((d) => d != null)
      for (const d of days.length ? days : [0, 1, 2, 3, 4, 5, 6]) (sched[d] ??= []).push([a, b])
    }
    if (!Object.keys(sched).length) { unknown++; continue }
    const all = [0, 1, 2, 3, 4, 5, 6].every((d) => sched[d]?.some(([a, b]) => a === 0 && b >= 1440))
    sites[id] = all ? '24/7' : sched
    spec++
  }
  return { sites, stats: `sites ${starts.length}: 24/7 ${open247}, with hours ${spec}, unknown ${unknown}` }
}

// The same 180 MB file also has chargers that MOBI.Data's list lacks (see extras.mjs). Never blocks the other files.
const EXTRA = 'stations-extra.json'
async function writeExtras(xml) {
  let stations = []
  try {
    const r = await fetch('https://data.mobie.pt/data/stations.json')
    const list = (await r.json()).stations
    const feed = JSON.parse(fs.readFileSync('dist/status-since.json', 'utf8')).points
    if (list.length < 5000) throw new Error(`only ${list.length} stations`)
    stations = missingStations(xml, list, new Set(Object.keys(feed)))
    console.log(`extras: ${stations.length} stations, ${stations.reduce((n, s) => n + s.sockets.length, 0)} points`)
  } catch (e) { console.log(`extras failed: ${e}`) }
  fs.writeFileSync(`dist/${EXTRA}`, JSON.stringify({ generatedAt: new Date().toISOString(), source: 'NAP Portugal DATEX II evChargingInfra', stations }))
}

fs.mkdirSync('dist', { recursive: true })
const prev = previous()
const age = prev?.generatedAt ? (Date.now() - Date.parse(prev.generatedAt)) / 3.6e6 : Infinity
if (prev?.sites && age < MAX_AGE_H && fs.existsSync(`prev/${EXTRA}`)) {
  fs.copyFileSync(`prev/${EXTRA}`, `dist/${EXTRA}`)
  fs.writeFileSync('dist/hours.json', JSON.stringify(prev))
  console.log(`hours: reused (built ${age.toFixed(1)} h ago)`)
} else {
  let done = false
  for (const url of INFRA) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'ev-status-tracker (personal project; github.com/BrunGomes19/ev-status-tracker)' } })
      if (!r.ok) continue
      const xml = await r.text()
      const { sites, stats } = parse(xml)
      if (Object.keys(sites).length < 1000) continue
      fs.writeFileSync('dist/hours.json', JSON.stringify({ generatedAt: new Date().toISOString(), source: 'NAP Portugal DATEX II evChargingInfra (operatingHours)', sites }))
      console.log(`hours: rebuilt — ${stats}`)
      await writeExtras(xml)
      done = true
      break
    } catch (e) { console.log(`hours: ${url} failed: ${e}`) }
  }
  if (!done && prev?.sites) { fs.writeFileSync('dist/hours.json', JSON.stringify(prev)); console.log('hours: rebuild failed, kept previous') }
  if (!done && fs.existsSync(`prev/${EXTRA}`)) fs.copyFileSync(`prev/${EXTRA}`, `dist/${EXTRA}`)
}
