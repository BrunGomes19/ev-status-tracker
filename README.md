# ev-status-tracker

Every ~5 minutes (self-chaining runs, with cron as a backup) a GitHub Action reads the public NAP Portugal / MOBI.E live charging-status feed (DATEX II
`evActualStatus`). It compares the feed with the previous run and publishes
[`status-since.json`](https://brungomes19.github.io/ev-status-tracker/status-since.json). For each charging point the file gives:

- **current status:** `a` available, `o` occupied, `x` out of service, `u` unknown
- **since:** when the tracker first saw that status, as epoch seconds; `0` means unknown
- **sessions:** the number of completed charging sessions observed, and their average length in minutes

Notes:
- Times are as observed by this tracker. Runs can be delayed or skipped by GitHub, so "since" is approximate (± ~5–15 min).
- No personal data. Source data: NAP Portugal / MOBI.E (open data, attribution required).
- `hours.json`: official opening hours per site (rebuilt at most daily from the NAP evChargingInfra file; only confirmed hours).
- `superchargers-pt.json`: open Tesla Supercharger sites in Portugal from supercharge.info (community data, daily).
- It is used by a personal EV charging assistant to estimate when a busy charger is likely to become free.
