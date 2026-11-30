// Opening hours per charging site from the official NAP static file (evChargingInfra, ~180 MB), rebuilt at most once
// a day; otherwise the previously published hours.json is reused. Only CONFIRMED hours are written:
// OpenAllHours → "24/7"; OperatingHoursSpecification with validPeriods → spans per weekday (0=Sun). Unknown → absent.
import fs from 'node:fs'

const INFRA = ['https://pgm.mobie.pt/integration/nap/evChargingInfra', 'https://ev-nap.mobie.pt/integration/nap/evChargingInfra']
const PREV_URL = process.env.PREV_HOURS_URL
const MAX_AGE_H = 24
const DAY = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 }
const toMin = (t) => { const [h, m] = t.split(':').map(parseFloat); return Math.round(h * 60 + m) }

async function previous() {
  if (!PREV_URL) return null
  try { const r = await fetch(`${PREV_URL}?t=${Date.now()}`); return r.ok ? await r.json() : null } catch { return null }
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

fs.mkdirSync('dist', { recursive: true })
const prev = await previous()
const age = prev?.generatedAt ? (Date.now() - Date.parse(prev.generatedAt)) / 3.6e6 : Infinity
if (prev?.sites && age < MAX_AGE_H) {
  fs.writeFileSync('dist/hours.json', JSON.stringify(prev))
  console.log(`hours: reused (built ${age.toFixed(1)} h ago)`)
} else {
  let done = false
  for (const url of INFRA) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'ev-status-tracker (personal project; github.com/BrunGomes19/ev-status-tracker)' } })
      if (!r.ok) continue
      const { sites, stats } = parse(await r.text())
      if (Object.keys(sites).length < 1000) continue
      fs.writeFileSync('dist/hours.json', JSON.stringify({ generatedAt: new Date().toISOString(), source: 'NAP Portugal DATEX II evChargingInfra (operatingHours)', sites }))
      console.log(`hours: rebuilt — ${stats}`)
      done = true
      break
    } catch (e) { console.log(`hours: ${url} failed: ${e}`) }
  }
  if (!done && prev?.sites) { fs.writeFileSync('dist/hours.json', JSON.stringify(prev)); console.log('hours: rebuild failed, kept previous') }
}
