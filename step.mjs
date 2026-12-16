// State of one charging point from one reading to the next. Pure, tested in step.test.mjs.
//
// Entry: [status, since, n, avgMin, known, knownAt, knownSince, chargeAt] (trailing empty values are omitted)
//   status      "a" available | "o" occupied | "x" out of service | "u" unknown
//   since       epoch seconds when this status was first observed, 0 = unknown
//   n, avgMin   completed occupied periods observed and their average length
//   known*      only while status is "u": last real status, when it was last seen and since when it held
//   chargeAt    last time the feed said "charging" here, 0 = never observed
//
// Operators flip points to "unknown" for minutes at a time. A gap up to GAP_SEC is treated as a pause, not a change.
export const GAP_SEC = 40 * 60

export function nextEntry(prev, status, isCharging, now, lastRun) {
  let n = prev?.[2] ?? 0, avg = prev?.[3] ?? 0
  const chargeAt = isCharging ? now : prev?.[7] ?? 0
  const trim = (e) => { while (e.length > 4 && !e[e.length - 1]) e.pop(); return e }
  if (!prev) return trim([status, 0, n, avg, '', 0, 0, chargeAt])

  // last real status before this reading
  const wasUnknown = prev[0] === 'u'
  const known = wasUnknown ? prev[4] ?? '' : prev[0]
  const knownAt = wasUnknown ? prev[5] ?? 0 : lastRun
  const knownSince = wasUnknown ? prev[6] ?? 0 : prev[1]

  if (status === 'u') return trim(['u', wasUnknown ? prev[1] : now, n, avg, known, known ? knownAt : 0, known ? knownSince : 0, chargeAt])

  const continuous = known !== '' && now - knownAt <= GAP_SEC
  if (known === status) return trim([status, continuous ? knownSince : 0, n, avg, '', 0, 0, chargeAt])
  // an occupied period ended and both its ends were observed → learn its length
  if (continuous && known === 'o' && knownSince > 0) {
    const mins = (now - knownSince) / 60
    if (mins >= 5 && mins <= 12 * 60) { n += 1; avg += (mins - avg) / Math.min(n, 30) } // recent-weighted after 30
  }
  return trim([status, continuous ? now : 0, n, Math.round(avg * 10) / 10, '', 0, 0, chargeAt])
}

/** The feed is one XML document: a download that stops early has no closing tag. */
export const isComplete = (tail) => /<\/(?:\w+:)?payload>\s*$/.test(tail)
