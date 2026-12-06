# ParikshaHub — Result publication idempotency patch

This patch protects result publication at both the UI and database layers. The Results button disables while a request is in flight and ignores repeated clicks in the same browser session. The API serializes concurrent publication attempts with a PostgreSQL transaction-scoped advisory lock, then checks whether the currently published result set still matches the scored sheets. If nothing changed, it returns `alreadyPublished: true` without creating a new normalization, result revision, audit event, or outbox event. If scores, ranks, eligible candidates, or answer-key versions change, a new revision can still be published.

## Apply

Extract this ZIP over the existing project folder. Keep your existing `.env` and Docker volumes. Then rebuild with `docker compose up --build`. Do not run `docker compose down -v`.

## Notes

- Requires PostgreSQL (already used by this project).
- This prevents duplicate publication side effects for unchanged results and serializes concurrent publication requests.
- It does not retroactively remove duplicate audit entries already stored in your database. It prevents new duplicates from unchanged re-publication.
- A genuine re-score or changed candidate set can still create a new result revision.
- This is a source-level patch; run the Docker build and workflow tests in your local environment before treating it as production-ready.
