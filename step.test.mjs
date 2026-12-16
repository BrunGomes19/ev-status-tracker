import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isComplete, nextEntry } from './step.mjs'

const M = 60
const run = (readings, start = null) => {
  let e = start, last = 0
  for (const [min, s, charging] of readings) { const t = 1e6 + min * M; e = nextEntry(e, s, !!charging, t, last); last = t }
  return e
}
const at = (min) => 1e6 + min * M

test('first sight has no start time', () => assert.deepEqual(run([[0, 'a']]), ['a', 0, 0, 0]))
test('a change is timed, a repeat keeps the start', () => assert.deepEqual(run([[0, 'a'], [5, 'o'], [10, 'o']]), ['o', at(5), 0, 0]))
test('unknown keeps the last real status and when it was seen', () =>
  assert.deepEqual(run([[0, 'a'], [5, 'o', 1], [10, 'u'], [15, 'u']]), ['u', at(10), 0, 0, 'o', at(5), at(5), at(5)]))
test('a short unknown gap does not split a session', () =>
  assert.deepEqual(run([[0, 'a'], [5, 'o'], [10, 'u'], [15, 'o'], [35, 'a']]), ['a', at(35), 1, 30]))
test('a long gap leaves the start unknown and learns nothing', () => {
  assert.deepEqual(run([[0, 'a'], [5, 'o'], [10, 'u'], [100, 'o']]), ['o', 0, 0, 0])
  assert.deepEqual(run([[0, 'a'], [5, 'o'], [10, 'u'], [100, 'a']]), ['a', 0, 0, 0])
})
test('a tracker outage counts as a gap', () => assert.deepEqual(run([[0, 'a'], [5, 'o'], [100, 'o']]), ['o', 0, 0, 0]))
test('last charge survives later states; occupied alone is not a charge', () => {
  assert.equal(run([[0, 'a'], [5, 'o', 1], [10, 'a'], [15, 'u']])[7], at(5))
  assert.deepEqual(run([[0, 'a'], [5, 'o'], [10, 'a']]), ['a', at(10), 1, 5])
})
test('reads entries written by the previous version', () => {
  assert.deepEqual(nextEntry(['u', 5, 3, 70], 'a', false, at(0), at(-5)), ['a', 0, 3, 70])
})
test('truncated feed', () => {
  assert.equal(isComplete('x></ns4:payload>\n'), true)
  assert.equal(isComplete('<ns3:status>available</ns3:sta'), false)
})
