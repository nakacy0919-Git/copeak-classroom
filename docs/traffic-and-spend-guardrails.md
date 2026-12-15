# Phase 13 — traffic and spend guardrails

## Application safeguards
VocaDash student dashboard reads pause offline. A failed read retries after 10, 20, 40, 80, 160, then at most 300 seconds plus 0–5 seconds random jitter. Repeated clicks do not bypass failure cooldown. Normal manual refresh is immediate. Online events spread automatic refresh across 1–5 seconds; the normal 30-second refresh interval still applies. Saves, credential issuance, login and teacher grading are not throttled by this guard. PicSpeak already has a separate backoff. Never use client cooldown as an abuse/security boundary.

## Operator review (not a scheduled monitor)
Use Vercel Usage / Observability and Supabase logs. Compare the same project, same metric, equal-duration windows with similar school usage. Export or transcribe aggregate counts into a JSON file, then run:
`npm run traffic:review -- traffic.json`

Example input (illustrative, not measured):
```json
{"minutes":5,"current":{"edgeRequests":5700},"baseline":{"edgeRequests":800}}
```

Supported metrics: edgeRequests, functionInvocations, transferBytes, supabaseRequests. The review flags >=2x (review) or >=5x (urgent) with absolute volume floors. Zero baseline is review only. It never blocks, changes settings, or assumes an attack. Check actual active users, path mix, errors and deployment changes before acting.

## Vercel settings requiring operator review
- Review Spend Management; configure project-specific budget and notification thresholds with the owner. Prefer notifications only initially. Never automatically pause every production project used by schools.
- Review Anomaly Alerts and notification recipients in the Vercel dashboard.
- Review firewall logs before considering any narrow rule. Do not block shared school IPs, ASNs, Safari fingerprints or geographic regions based on volume alone. No firewall modifications are made by this release.
- Static asset offload remains disabled until Phase 12 Pages verification is complete.
- Before changing plan, verify eligibility and usage limits, including Supabase and R2. Budget alerts may lag; no guarantee of zero fees.

## Release check
Preview authenticated flows, offline/reconnect and simultaneous classroom starts. Compare production usage after release with a comparable class period. Roll back if grading, login or submissions regress. No live load testing against student data.
