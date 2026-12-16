import assert from 'node:assert/strict'
import test from 'node:test'
import { missingStations } from './extras.mjs'

const point = (id, type = 'iec62196T2COMBO', w = 50000) => `<ns6:refillPoint xsi:type="x" id="${id}"><ns6:connectorType>${type}</ns6:connectorType><ns6:maxPowerAtSocket>${w}.0</ns6:maxPowerAtSocket></ns6:refillPoint>`
const site = (id, lat, lng, ...points) => `<ns6:energyInfrastructureSite id="${id}" version="1"><ns5:externalIdentifier>${id.split('-')[1]}</ns5:externalIdentifier><ns3:latitude>${lat}</ns3:latitude><ns3:longitude>${lng}</ns3:longitude>${points.join('')}</ns6:energyInfrastructureSite>`
const known = [{ partyId: 'CNT', operator: 'Continente', mobieNetwork: false, lat: 41.18, lng: -8.65, address: 'Rua A', municipality: 'Matosinhos', sockets: [{ evse: '0001PR0002.01' }] }]
const run = (xml, ...feed) => missingStations(xml, known, new Set(feed))

test('adds a charger the station list lacks', () => {
  const [s] = run(site('CNT-1503PR0001', 37.96, -8.85, point('1503PR0001.01')), 'CNT|1503PR0001.01')
  assert.deepEqual([s.lat, s.operator, s.mobieNetwork, s.sockets], [37.96, 'Continente', false, [{ evse: '1503PR0001.01', connector: 'CCS', kw: 50, status: 'unknown' }]])
})
test('position abroad: uses the same store, or leaves the charger out', () => {
  assert.equal(run(site('CNT-0001PR0009', 50.4, -24.6, point('0001PR0009.01')), 'CNT|0001PR0009.01')[0].lat, 41.18)
  assert.equal(run(site('CNT-E072PL0110', 66.1, -25.2, point('E072PL0110.01')), 'CNT|E072PL0110.01').length, 0)
})
test('skips listed chargers, unknown plugs, unknown operators and points the live feed does not have', () => {
  assert.equal(run(site('CNT-0001PR0002', 41.1, -8.6, point('0001PR0002.01')), 'CNT|0001PR0002.01').length, 0)
  assert.equal(run(site('CNT-1503PR0001', 37.9, -8.8, point('1503PR0001.01', '')), 'CNT|1503PR0001.01').length, 0)
  assert.equal(run(site('ZZZ-1', 37.9, -8.8, point('1.01')), 'ZZZ|1.01').length, 0)
  assert.equal(run(site('CNT-1503PR0001', 37.9, -8.8, point('1503PR0001.01'))).length, 0)
})
