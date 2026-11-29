# Phase 4 release evidence — 29 November 2026

Owner instruction (29 Nov 09:35 WAT): release Phase 4 to production, merge directly, avoid extra Vercel builds and any cost. This record replaces the "awaiting approval" status in `character-agency-release-runbook.md`.

## Verified infrastructure identity

| Item | Finding |
|---|---|
| Production alias | `chairmans-office-vercel-test.vercel.app` → `dpl_BywSECSoHpudw8NNzRD9aDt7xE35` (main `55ecf2e`) before release |
| Production database | Neon `icy-night-35753422`, root branch `br-summer-glitter-bjxg7fhw` (`migration-test`). Evidence: live engine heartbeat at revision 27 (= `ENGINE_REVISION` on main), the owner's push subscriptions, writes every 2 minutes from the production deployment's workflow |
| `raspy-hall-33003176` ("production") | Archived since 28 Nov, compute idle since 27 Nov. **Not** the live database |
| Validation branch | `br-rapid-butterfly-bj0ku53n`, no push subscriptions |
| Phase 4 isolated copy | `br-odd-resonance-bjf0c1e8` (`phase4-preview-20261129`), marked by database comment `isolated-preview` |

## Findings fixed or contained

1. **Reconciliation violations (2)** — caused by an ad hoc test tenant (`living-world-db-test@example.invalid`, user `00000000-…-101`). All 10 of its journal rows were inserted by direct SQL (`operation_key` `dbtest:*`, actor `Test`); no `financial-transaction` events exist, proving `economy.post()` (which re-projects `companies.cash` from the ledger) never ran. No inventory items or purchase orders back its 50 inventory debit. **Fixture-only, not a code defect.** The tenant was removed from the disposable Phase 4 copy only; the validation branch keeps it as evidence. Production has no such tenant and reconciles cleanly.
2. **Orphaned preview engine** — the 3-day-old `living-world` preview (`dpl_4CjmJPfV5qbv2PMxPeer8jyHksGU`) was still running a durable engine against the validation branch every 2 minutes and exhausting all five AI providers (shared keys). Fenced on 29 Nov by replacing its `engine_runs` token on the validation branch (history kept).
3. **Production notifications not delivered** — the production engine was still executing on `dpl_9fi7G63kM89h93PdNDpY8c1nBpWb` (`4024a32`), because later deployments kept `ENGINE_REVISION=27` and could not take over. That deployment carries VAPID keys from before the 28 Nov key rotation; both registered devices (created after rotation) had **zero** push receipts, and every tick logged `World engine push Error`. Phase 4 raises `ENGINE_REVISION` to 28, so the first authenticated app visit (`POST /api/engine/activate`, also every 5 min while open) hands the engine to the release deployment with the current keys.
   - **Operational rule:** any deployment that changes engine code *or engine-relevant environment variables (VAPID, AI keys, DATABASE_URL)* must bump `ENGINE_REVISION`; otherwise the engine keeps running on the previous deployment's code and configuration.

## Database rehearsal and production migration

Tooling: `scripts/isolated-db-rehearsal.sh` + `scripts/isolated-db-rehearsal.mjs` (guarded by the isolation marker; fingerprints are table row counts plus MD5 digests of money-bearing columns). Run from an ephemeral Vercel Sandbox (Neon is unreachable from the agent workspace); PostgreSQL 18 client tools, direct (non-pooled) endpoints.

Isolated copy (`br-odd-resonance-bjf0c1e8`):
- Baseline reconciliation: 19/19 checks, 0 violations.
- `pg_dump` custom format (751 KB, 296 table entries) → restored into disposable database → fingerprint **equivalent** → reconciliation 0 violations → disposable database dropped.
- `npm run db:migrate` twice → fingerprints equivalent to baseline and to each other → reconciliation 0 violations.

Production (`br-summer-glitter-bjxg7fhw`):
- Guard correctly **refused** isolated-only steps (no marker).
- Independent backups: Neon point-in-time branch `prod-backup-pre-phase4-20261129` (`br-falling-snow-bjgp4nzm`, LSN `0/5580518`) and a logical `pg_dump` (16.2 MB).
- Restore verification: the production dump was restored into a disposable database on the **isolated** branch (never over a live branch) → fingerprint **equivalent** to production → reconciliation 0 violations → dropped.
- Migration (`scripts/migrate.mjs`) twice. Only change: `character_relationships` 54 → 130, the intended idempotent `ON CONFLICT DO NOTHING` backfill of default colleague/counterparty relationships in `economy-schema.mjs`. All financial digests and the company cash total unchanged; second run identical to first.
- Post-migration reconciliation: 19/19 checks, 0 violations.

## Tests

`npm test` (sandbox, Node 24): 298 tests, 290 pass, 0 fail, 8 skipped (database-only suites run in CI with PostgreSQL). Prior CI runs `46177620710`, `46177620725`, `46177620767` passed on runtime commit `6db90de`; commits after it are documentation, tests and the rehearsal tooling.

## Release

Fast-forward of `main` to the Phase 4 head plus this evidence commit; a single production build. PR #9 closes as merged.

Rollback: `request_rollback` / Instant Rollback to `dpl_BywSECSoHpudw8NNzRD9aDt7xE35` after fencing the revision-28 engine token (runbook). Schema changes are additive and safe to keep. Data restore, if ever needed, from `br-falling-snow-bjgp4nzm`, only with a reviewed data-loss plan.

## Still requiring the owner's device or real elapsed time

- Installed Android/iOS push and call notifications with the app closed, answering in-app, voicemail audio, Vapi callback.
- Live model behaviour checks (accept/refuse/alternative, colleague calls, delegated authority, voice expense approval).
- Actual 72-hour unattended operation without duplicates.
