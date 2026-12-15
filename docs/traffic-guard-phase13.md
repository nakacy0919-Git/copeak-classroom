# Phase 13 — traffic spike triage and retry protection

## Read-only monitoring
The analysis tool does not collect browser telemetry, send traffic to production, or change Firewall. It reads aggregate JSON exported or assembled from the Vercel Usage/Observability and Supabase dashboards. Keep sources aligned: the request count, rejected requests and static requests must be from the same project and five-minute window. Successful joins and authenticated users may come from the aligned Supabase window; they are evidence of legitimate activity, not proof all traffic is legitimate. Never enter raw IPs, JWTs, pupil names or IDs. Omit unavailable values rather than treating them as zero.

Run `npm run traffic:review -- traffic.json` (or pipe JSON to stdin).
Example, synthetic only:
```json
{"windowMinutes":5,"baseline":[100,120,130],"current":{"requests":5700,"successfulJoins":40,"authenticatedUsers":100},"monthlyLimits":{"edgeRequests":1000000},"monthToDate":{"edgeRequests":850000}}
```
Use at least three complete comparable five-minute windows for the baseline (same school schedule/day and release where possible). Default review trigger: >=3000 requests per five minutes or >=3x median with at least 500 requests. This is a conservative provisional threshold; calibrate after a school week. Enter actual contracted limits and matching project/team usage, not example quotas; 80% warns and 100% escalates. No cost prediction or automatic blocking.

## Incident runbook
1. Open Vercel project Usage and Observability; compare CDN requests, outgoing transfer, functions and affected paths. If metrics API fails, use dashboard exports or authenticated CLI (`vercel metrics --help`, `vercel firewall traffic list --since 1h --json`). Do not treat missing metrics as no traffic.
2. Compare aligned Supabase auth success, join success, reads, and submissions with school timetable. Many users may share one IP or fingerprint. Do not block a school proxy, country, browser or TLS fingerprint.
3. Check for repeated static asset requests or retry loops. Prefer cache/offload and client retry backoff to access restrictions. Check R2 independently.
4. Keep the active Firewall rule that denies only POST /api/r2-download-url missing both supported authorization headers. No new block/challenge/rate limit in this release. Any later Firewall changes must be scoped, staged in log mode, reviewed and separately published.
5. Confirm actual plan usage and configure account-specific spend notifications in the dashboard where supported. Do not enable automatic project pausing for teaching hours without explicit approval.
6. Recheck after deployment. The script is manual; no scheduled monitoring or alerts are active solely by deploying this code.

## Client retry safety
Student VocaDash dashboard reads only: 30/60/120/240/300 second exponential failure cooldown, with small jitter capped at 300 seconds. Hidden/offline pages do not schedule new passive requests; reconnect checks eligibility. During failure cooldown manual reads also wait; successful saves update the row immediately using the existing path and invalidate stale reads. No throttling of writes, grading, PIN login or teacher management. Auth/account changes reset the refresh state. Test on iPad Safari before production.
