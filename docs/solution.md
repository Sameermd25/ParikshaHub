# Solution document

## Derived requirements and priority
The brief's non-negotiable invariants are money idempotency, capacity-safe deterministic allocation, exactly-once logical sheet scoring, full scoring provenance, publication gating, revision history, invalidation of superseded cards, at-least-one-channel notification and strict candidate data isolation. Priority is given to payment idempotency, allocation, ingestion, scoring and result gating because incorrect money, seats or marks are more harmful than incomplete screens.

## Conflicts and decisions
1. **Exact-minute publication vs correctness:** build results in a private draft/read-model generation before release; flip one publication pointer at the announced instant. The demo enforces a time gate but does not yet implement a versioned pointer swap.
2. **Accessibility vs preference order:** a centre is eligible only if total capacity and the required accessible inventory are available. Preference order is primary; application timestamp and application number make ties deterministic.
3. **Payment callback vs status query disagreement:** callback processing is idempotent and never creates a second charge. Production must reconcile ambiguous states by querying the gateway and retain immutable gateway events.
4. **Partial scan uploads:** content checksum and batch identity deduplicate completed uploads. Production should use multipart object storage with persisted part manifests and resume tokens.
5. **3,000 unreadable sheets:** quarantine them in a human-review queue; do not block unrelated candidates. A publication barrier must wait for all eligible sheets to reach scored or explicitly adjudicated status.
6. **SMS delivery uncertainty:** persist one notification intent per candidate/channel/event. Treat vendor acceptance separately from delivery receipt; retry on a fallback channel without resending a delivered channel.
7. **Different papers:** answer keys and normalisation parameters are versioned data. A revised key creates a new scoring generation; never overwrite published marks.

## Architecture
```mermaid
flowchart LR
  UI[React / Vite] --> API[Express API]
  API --> PG[(PostgreSQL)]
  API --> Q[(Redis / BullMQ)]
  Q --> W1[Admit-card queue / worker]
  Q --> W2[Scoring queue / worker]
  Q --> W3[Notification queue / worker]
  W1 --> PG
  W2 --> PG
  W1 --> OBJ[(MinIO / S3)]
  API --> READ[Result and QR read endpoints]
  READ --> PG
  SIM[Gateway / Hub / Vendor simulators] --> API
```

## Service and worker boundaries
- Candidate/application and payment domain: owns candidate identity and payment state.
- Allocation domain: owns centres and allocations.
- Admit-card worker: creates versioned card artifacts; urgent jobs receive higher queue priority.
- Scan/scoring domain: accepts checksum-addressed sheets and scores against a published key version.
- Result domain: owns result revisions and public lookup model.
- Notification and department delivery: represented in persistence schema; vendor adapters require completion before claiming delivery guarantees.

This starter is a modular monolith API plus independently deployable admit-card, scoring and notification worker services. The services share a PostgreSQL source of truth and communicate asynchronously through distinct Redis/BullMQ queues, rather than pretending each domain is already a separately deployed microservice. PostgreSQL transaction boundaries are explicit and no API route reads another service's database.

## Decision records
- **ADR-001 — PostgreSQL as source of truth:** relational constraints and serializable transactions protect financial and allocation invariants.
- **ADR-002 — BullMQ over a broker requiring extra operations:** Redis-backed queues fit the required local one-command setup and support priorities, retries and independently scaled queue consumers. For higher isolation and long retention, evaluate RabbitMQ/Kafka.
- **ADR-003 — Transactional outbox:** events are persisted with domain state; a production dispatcher must publish unpublished outbox rows and mark them only after broker confirmation.
- **ADR-004 — Immutable versions:** keys, normalization runs, cards and results carry explicit versions; corrections are additive and audited.

## Scenario status (honest assessment)
| Scenario | Status in this archive |
|---|---|
| 1 duplicate payment callbacks | Partial: idempotent candidate payment row; no real gateway status-query simulator |
| 2 deterministic allocation | Partial: deterministic serializable allocator; accessibility inventory accounting needs stronger per-seat locking and property tests |
| 3 centre cancellation and reallocation | Not implemented |
| 4 restart-safe 9-lakh card generation | Partial: durable queue, worker restart smoke path, idempotent PDF worker and MinIO object storage; no 9-lakh bulk manifest/load proof |
| 5 photo update priority | Partial: urgent queue priority exists; photo update route absent |
| 6 live card progress | Partial: status endpoint exists; no bulk progress read model |
| 7 resumable duplicate batch uploads | Partial: checksum dedupe; multipart resume protocol absent |
| 8 human review | Not implemented |
| 9 objection fee/refund | Partial: objection records; real payment/refund ledger absent |
| 10 revised key and full re-score | Implemented for the scaled scenario runner: publishes a new key version, re-scores affected sheets, creates a new normalisation version and increments result revision; not load-tested at scale |
| 11 worker crash during re-score | Partial: durable queue retry; no re-score generation coordinator |
| 12 exact-minute atomic publication | Not implemented; basic time gate only |
| 13 vendor fallback and no duplicate | Not implemented |
| 14 corrected published revision | Not implemented end-to-end |
| 15 late attendance | Not implemented |
| 16 corrupt sheet quarantine | Not implemented |
| 17 event schema evolution | Not implemented |
| 18 rebuild merit list from event history | Not implemented |

## Known limitations
The demo does not yet implement production authentication/authorization policy on every admin endpoint, signed department webhooks, PDF rendering, MinIO integration, multipart upload, a complete transactional outbox dispatcher, vendor simulators, full multi-shift statistics, result pointer swap, or 900k-scale performance. Seed credentials are local-only. The frontend is intentionally a small operations dashboard, not the full candidate portal.

## AI use and verification
AI assistance may be used to scaffold code and documentation. The candidate must inspect every generated file, run migrations, tests, scenario runner and load test, review security and explain the implementation live. Do not claim generated code is verified until the commands have passed in the target environment.

## Verification performed while preparing this archive
- TypeScript/TSX source files were transpiled for syntax diagnostics: zero syntax diagnostics.
- Package JSON files and Docker Compose/OpenAPI YAML parsed successfully.
- Four isolated core-logic tests passed, including a seeded randomized allocation-capacity/reproducibility test.
- Full npm dependency installation, Prisma schema generation/validation, Docker Compose startup, API integration tests and the scenario runner were not executable in the packaging environment (Docker unavailable and npm installation did not complete). These remain mandatory checks on the target machine.
