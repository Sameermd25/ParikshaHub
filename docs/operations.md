# Operations and capacity plan

## Local deployment
Docker Compose starts PostgreSQL, Redis, MinIO, API, worker and Vite frontend. For production, deploy API and worker as separate autoscaled workloads; PostgreSQL is managed and backed up; Redis has persistence/HA; object storage is durable and private.

## Admit-card release
Pre-generate cards into a versioned object prefix, maintain a manifest keyed by candidate ID, and expose a read model for `QUEUED / PROCESSING / READY / FAILED`. Urgent single-candidate reissues use a higher-priority queue. CDN serves immutable PDFs; QR verification checks current card version/status rather than trusting the PDF alone. Track queue age, generation throughput, error rate and missing manifest entries.

## Result day
Precompute and validate a complete immutable result generation. At release, atomically switch the active generation pointer; public lookups read only the active generation from a read replica/cache and never call scoring workers. Cache by application number with short negative-cache TTL. Use rate limiting and CDN/API gateway protection. Scale stateless lookup replicas horizontally.

## Failure and recovery
- Queue backlog: scale the relevant worker pool, apply vendor back-pressure and alert on oldest-job age.
- Worker crash: BullMQ lock expiry and retry; handlers must be idempotent.
- PostgreSQL outage: reject writes safely; never acknowledge a payment or upload before durable commit.
- Object storage outage: retain upload manifests and retry; do not mark sheet ingested until object checksum is verified.
- SMS uncertainty: query receipts where possible, then fallback to WhatsApp; maintain channel-specific idempotency keys.
- Department outage: retain signed event in durable delivery table and retry until acknowledged.

## Required production metrics
API p50/p95/p99 latency, error rate, DB pool saturation/replication lag, Redis memory/latency, queue depth and oldest age per queue, worker throughput/retries/dead letters, scan checksum duplicates, unscorable count, allocation capacity violations (must remain zero), payment duplicate attempts (must not charge twice), result generation completeness, cache hit ratio, notification reachability by channel, webhook age and signature failures.

## Capacity estimates and caveats
The brief implies up to 900,000 applications, 2,000,000 result lookups in the first hour (~556 lookups/s average), and 900,000 notifications in 30 minutes (~500 notifications/s average). A 100 msg/s SMS vendor cannot deliver that volume in 30 minutes alone; WhatsApp or another approved channel and pre-warmed vendor capacity are necessary. These are arithmetic workload estimates, not benchmark results. The included load test reports measurements from the machine on which it is run; no performance result is claimed here.

## Rough cost model
Actual monthly cost depends on cloud region, retention, bandwidth, provider and HA targets. Budget categories: managed PostgreSQL (primary + replica + backups), Redis, API/worker compute, object storage + requests, CDN/egress, SMS/WhatsApp, observability and domain/TLS. Obtain vendor quotes and load-test before committing to a rupee estimate; inventing a precise monthly figure without deployment parameters would be misleading.
