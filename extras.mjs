// Chargers that are in the official NAP files but not (yet) in MOBI.Data's stations.json, in the same record format.
// Only those the live feed knows, with a known plug and a plausible position: some NAP sites have placeholder
// coordinates abroad. For Continente, such a charger takes the position of another one with the same store code.
const CONNECTOR = { iec62196T2COMBO: 'CCS', chademo: 'CHAdeMO', iec62196T2: 'Mennekes' }
const inPortugal = (lat, lng) => (lat > 36.9 && lat < 42.2 && lng > -9.6 && lng < -6.1) || (lat > 32.3 && lat < 33.2 && lng > -17.4 && lng < -16.2) || (lat > 36.8 && lat < 39.8 && lng > -31.4 && lng < -24.9)
const storeCode = (party, evse) => (party === 'CNT' ? evse.match(/^(\w{4})P[LR]\d{4}\b/)?.[1] ?? null : null)
const text = (block, re) => block.match(re)?.[1]?.trim() ?? ''

export function missingStations(xml, stations, feedKeys) {
  const known = new Set(), byStore = new Map(), byParty = new Map()
  for (const s of stations) {
    byParty.set(s.partyId, s)
    for (const k of s.sockets ?? []) {
      known.add(`${s.partyId}|${k.evse}`)
      const code = storeCode(s.partyId, k.evse)
      if (code && inPortugal(s.lat, s.lng)) byStore.set(code, s)
    }
  }
  const starts = [...xml.matchAll(/<(?:\w+:)?energyInfrastructureSite id="([^"]+)"/g)]
  const out = []
  starts.forEach((m, i) => {
    const party = m[1].split('-')[0], like = byParty.get(party)
    if (!like) return // an operator MOBI.Data does not list at all: network rules unknown
    const block = xml.slice(m.index, starts[i + 1]?.index ?? xml.length)
    const sockets = []
    for (const p of block.split(/<(?:\w+:)?refillPoint /).slice(1)) {
      const evse = text(p, /\bid="([^"]+)"/), connector = CONNECTOR[text(p, /connectorType>([^<]+)</)]
      const kw = parseFloat(text(p, /maxPowerAtSocket>([^<]+)</)) / 1000
      if (connector && kw > 0 && !known.has(`${party}|${evse}`) && feedKeys.has(`${party}|${evse}`)) sockets.push({ evse, connector, kw, status: 'unknown' })
    }
    if (!sockets.length) return
    let lat = parseFloat(text(block, /latitude>([^<]+)</)), lng = parseFloat(text(block, /longitude>([^<]+)</))
    const store = byStore.get(storeCode(party, sockets[0].evse))
    if (!inPortugal(lat, lng)) { if (!store) return; ({ lat, lng } = store) }
    const max = Math.max(...sockets.map((s) => s.kw))
    out.push({
      id: `nap:${m[1]}`, name: text(block, /externalIdentifier>([^<]+)</) || m[1], lat, lng,
      address: text(block, /addressLine[\s\S]*?<value [^>]*>([^<]+)/) || store?.address || '', municipality: text(block, /city>\s*<values>\s*<value[^>]*>([^<]+)/) || store?.municipality || '',
      operator: like.operator, partyId: party, mobieNetwork: like.mobieNetwork, powerClass: max > 22 ? 'fast' : 'normal', sockets,
    })
  })
  return out
}
