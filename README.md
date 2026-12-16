# ev-status-tracker

Every ~5 minutes (self-chaining runs, with cron as a backup) a GitHub Action reads the public NAP Portugal / MOBI.E live charging-status feed (DATEX II
`evActualStatus`). It compares the feed with the previous run and publishes
[`status-since.json`](https://raw.githubusercontent.com/BrunGomes19/ev-status-tracker/data/status-since.json). For each charging point the file gives:

- **current status:** `a` available, `o` occupied, `x` out of service, `u` unknown
- **since:** when the tracker first saw that status, as epoch seconds; `0` means unknown
- **last known status:** while a point is `u`, its last real status and when it was seen
- **last charge:** when the feed last said the point was charging
- **sessions:** the number of completed charging sessions observed, and their average length in minutes

The exact entry format is in `step.mjs`. Files are published on the `data` branch. Tests: `node --test`.

Notes:
- Times are as observed by this tracker. Runs can be delayed or skipped by GitHub, so "since" is approximate (± ~5–15 min).
- No personal data. Source data: NAP Portugal / MOBI.E (open data, attribution required).
- `hours.json`: official opening hours per site (rebuilt at most daily from the NAP evChargingInfra file; only confirmed hours).
- `superchargers-pt.json`: open Tesla Supercharger sites in Portugal from supercharge.info (community data, daily).
- `stations-extra.json`: chargers in the official NAP files that MOBI.Data's `stations.json` does not list, in the same record format (rebuilt with the hours).
- It is used by a personal EV charging assistant to estimate when a busy charger is likely to become free.
