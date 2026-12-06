# Events and queues

BullMQ queues: `admit-card-jobs`, `scoring-jobs` and `notification-jobs` (Redis), each consumed by an independently scalable worker service. All jobs carry a stable job ID where a natural idempotency key exists. Retries use exponential backoff (8 attempts). Persisted domain state remains authoritative; consumers should return early if the target state is already complete.

| Event / job | Version | Producer | Consumer | Payload | Retry / idempotency |
|---|---:|---|---|---|---|
| `candidate.registered` | 1 | Registration transaction/outbox | Future allocation/communications | `{candidateId, applicationNo}` | Outbox ID; consumer dedupe by event ID |
| `admit-card` | 1 | API | Admit-card worker | `{cardId}` | Job ID `admit:<cardId>`; state check |
| `sheet.uploaded` | 1 | Scan API/outbox | Future scoring dispatcher | `{sheetId,candidateId}` | Unique image checksum |
| `score-sheet` | 1 | API | Scoring worker | `{sheetId}` | Job ID `score:<sheetId>`; `SCORED` state check |
| `results.published` | 1 | Result transaction/outbox | Future notification and department delivery | `{count,revision}` | Outbox event ID |
| `notify` | 1 | Notification service | Notification worker | `{notificationId}` | Unique `(candidateId,channel,eventKey)` |

## Compatibility policy
Consumers must validate `version`, ignore unknown optional fields, reject unsupported major versions to a dead-letter queue, and support old/new consumers side-by-side during rollout. Schema changes are additive first; remove old fields only after all consumers migrate. The current demo uses version 1 and does not yet implement a schema registry or dual-version consumer.

## Department delivery contract (planned)
Each department receives a signed JSON event with `eventId`, `eventType`, `schemaVersion`, `occurredAt`, `candidateApplicationNo`, `postCode`, `selectionStatus`, `revision` and `signature`. Departments verify HMAC-SHA256 over the canonical raw body using a per-department secret, persist `eventId` uniquely, then acknowledge. Sender retries with exponential backoff until acknowledgement; a department outage never deletes the delivery record. The endpoint and signing adapter are not implemented in this starter.
