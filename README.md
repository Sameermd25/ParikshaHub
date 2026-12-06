# ParikshaHub — Examination Operations Platform

A TypeScript/React implementation of the Algohire Software Engineer take-home assessment. It focuses on correctness under retries, durable asynchronous work, deterministic allocation, scoring traceability and a rebuildable result read path.

> **Scope honesty:** This is a runnable engineering foundation and demo, not a claim that all 18 adversarial scenarios or production-scale 9-lakh-candidate requirements have been proven. See `docs/solution.md` for implemented scope and known gaps. Do not represent unimplemented scenarios as passing.

## Stack
- React + Vite dashboard
- Node.js + Express + TypeScript API
- PostgreSQL + Prisma data model
- Redis + BullMQ background queue (independent worker services)
- Docker Compose for local infrastructure
- S3-compatible object storage service (SILO) included for local development

## Start from a fresh clone
Requires Docker Desktop / Docker Engine with Compose and Node 22+ (Node is only needed for local scripts; containers run the app).

```bash
cp .env.example .env
docker compose up --build
```

On Windows, double-click `start.bat` (Docker Desktop must be running). On macOS/Linux, run `./start.sh`.

Open:
- Dashboard: http://localhost:5173
- API health: http://localhost:4000/health
- Object-storage console: http://localhost:9001 (minioadmin / minioadmin)

The API container pushes the Prisma schema and seeds demo records on startup. The frontend opens with a sign-in screen. Demo logins:
- Admin: `admin@pariksha.demo` / `Admin@12345`
- Candidate: `candidate@pariksha.demo` / `Candidate@123`

After sign-in, administrators see the exam operations dashboard and candidates see their application portal. New candidates can use the Candidate registration tab. The admin dashboard includes candidate search, payment register, centre allocation, admit-card register and generation, answer-sheet upload/scoring queue, answer-key publication, result publication/lookup, and audit history. The demo frontend stores its 12-hour bearer token in browser local storage; use this only in a local demo, not as a production authentication pattern. Admit cards are rendered as PDFs and stored in S3-compatible object storage; answer-sheet image uploads are stored in the same S3-compatible service. QR checks resolve current validity from the database. Do not use demo credentials outside a local demo.

## Local development
```bash
npm install
cp .env.example .env
# For local Node processes, change DATABASE_URL to localhost:5433, REDIS_URL to localhost:6379, and MINIO_ENDPOINT to localhost.
# Start PostgreSQL, Redis and S3-compatible storage first (docker compose up postgres redis minio -d)
npx prisma db push
npm run db:seed
npm run dev
```

## Tests and operational commands
```bash
npm test                         # unit tests
npm run scenario                 # scenarios 1, 2, 4, 7 and 10 on scaled demo data
RESTART_WORKER=1 npm run scenario # stop/start worker during queued admit-card job (Docker required)
REQUESTS=1000 CONCURRENCY=50 npm run loadtest
```
Scale or isolate workers:
```bash
docker compose up --scale scoring-worker=3 scoring-worker
# stop / restart one worker type without stopping the API
docker compose stop admit-worker
docker compose start admit-worker
```

## Main API
All request bodies are JSON. Protected routes require `Authorization: Bearer <token>`. Administrator routes require an `ADMIN` token; scanning/scoring routes allow `ADMIN` or `DEPARTMENT`; candidate-specific routes require the matching candidate token or an `ADMIN` token. Errors use `{ "error": "...", "requestId": "..." }`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | API/database health |
| POST | `/api/auth/register` | Register candidate; creates ₹500 pending payment or waiver |
| POST | `/api/auth/login` | Issue JWT |
| GET | `/api/me` | Current identity and candidate state (Bearer token) |
| POST | `/api/payments/simulate/:candidateId` | Simulate payment confirmation |
| POST | `/api/simulators/payment/callback` | Idempotent gateway callback |
| POST | `/api/admin/allocation/run` | Deterministic seat allocation |
| POST | `/api/candidates/:id/admit-card` | Enqueue card generation; `{urgent:true}` gets higher priority |
| GET | `/api/admit-cards/:id/status` | Card generation status |
| GET | `/api/qr/:token` | Public QR validity check |
| POST | `/api/scanning/upload` | Idempotent sheet upload by content checksum |
| POST | `/api/scoring/:sheetId` | Enqueue scoring |
| POST | `/api/admin/results/publish` | Publish results after scoring gate; `{announcedAt}` |
| GET | `/api/results/:applicationNo` | Published result read endpoint |
| POST | `/api/objections` | File objection |
| POST | `/api/admin/objections/:id/resolve` | Resolve objection |
| GET | `/api/admin/overview` | Dashboard counts |
| GET | `/api/admin/candidates` | Admin candidate register; optional `?q=` search |
| GET | `/api/admin/payments` | Admin payment register |
| GET | `/api/admin/centres` | Centre inventory and allocation counts |
| GET | `/api/admin/admit-cards` | Admit-card register |
| GET | `/api/admin/scanning/sheets` | Answer-sheet register |
| GET | `/api/admin/results` | Ranked result register |
| GET | `/api/admin/audit` | Recent audit events |
| POST | `/api/admin/answer-keys/:shift/publish` | Publish a shift answer key and queue re-scoring |

Example registration:
```json
{"email":"candidate@example.test","password":"Password@123","fullName":"Test Candidate","dob":"2000-01-01","preferences":["Hyderabad","Rangareddy","Medchal"],"disability":false,"feeWaiver":false,"requiresGroundFloor":false,"requiresScribe":false}
```

## Repository map
- `apps/api`: HTTP API, domain services and separately runnable BullMQ workers
- `apps/web`: React/Vite dashboard
- `prisma/schema.prisma`: relational model and constraints
- `tests`: deterministic unit tests
- `scenarios`: runnable API smoke scenario
- `docs`: architecture, solution, events and operations

## Important engineering notes
- PostgreSQL owns authoritative state. Separate BullMQ queues and independently scalable admit-card, scoring and notification worker services use stable job IDs; consumers check persisted state before acting.
- Payment callback handling is idempotent at the candidate payment row. The gateway status-query reconciliation is a documented follow-up, not yet implemented.
- Allocation sorts candidates deterministically and executes in a serializable transaction. For a real 900k-candidate run, replace the in-memory loop with district-partitioned allocation batches, advisory/partition locks and explicit seat-inventory rows.
- Sheet checksum uniqueness prevents the same bytes being ingested twice. Admit-card PDFs and uploaded answer-sheet images are stored in S3-compatible object storage. Uploads currently use a JSON/base64 request and are not multipart/resumable; use multipart upload for production-scale scans.
- Result publication is gated on scored sheets and writes a result read model. This demo normalises using a simplified single-shift calculation; full per-shift statistics and release-time staging are documented as gaps.
- Each worker service is independently scalable. BullMQ retries with exponential backoff; configure a dedicated failed-job alert and retention policy in production.

## Deployment and submission
A public deployment, public GitHub repository and walkthrough video must be created by the candidate. This archive does not contain live hosting credentials, a public URL, or a recorded video. Never commit `.env` or real candidate data.

## Verification note
The source files were syntax-checked during packaging. Full dependency installation, Prisma generation, Docker startup and end-to-end execution were **not run in this environment** because Docker is unavailable and the npm install attempt could not complete. Run the commands above on your machine before submitting; resolve any environment-specific issues and do not claim tests passed until they do.

## Admin allocation screen update

The admin console's **Allocation** tab now calls the protected `POST /api/admin/allocation/run` endpoint. It displays the assigned/unassigned counts and the centre/day/shift returned for each new assignment. Only authenticated `ADMIN` users can run the allocator. The allocator processes paid or fee-waived candidates who do not already have a seat, and respects seeded centre inventory and candidate district/accessibility preferences.

This is a local demo workflow. It is not a substitute for production load, concurrency, accessibility inventory, or cancellation/reallocation validation.

## Admin dashboard modules

The admin tabs are backed by authenticated API read models. Candidate and payment tabs are read-only registers; allocation runs the deterministic allocator; admit cards can be requested from the candidate register after a seat exists and downloaded once the worker marks them valid; scanning accepts an image plus a manually supplied/extracted answer JSON map; answer keys are versioned per shift and queue scoring; results publish only after the scoring gate; audit trail lists recent audit rows. The demo does not include OCR, real payment gateway reconciliation, or a production refund ledger.
