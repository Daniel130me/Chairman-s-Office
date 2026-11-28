# Character agency release runbook (Phases 1–4)

## Release boundaries

The combined branch is isolated from production. All business transactions are fictional; no real funds or external legal commitments are created. Do not promote a deployment until the gates below are met. A build passing in CI is not evidence of a working installed device or a real model provider.

## Preview and data isolation

1. Identify the currently deployed production Git branch, deployment ID and engine revision. Record the release commit and previous known-good deployment.
2. Configure a separate Neon database/branch for preview, using a distinct preview-only connection string. Verify the database identity without printing credentials. Do not reuse production credentials for preview. Keep WORLD_ENGINE_ENABLED=false until migration and isolation have been confirmed.
3. Create a sanitized fictional fixture; never copy confidential real-world contacts or secrets into test data. Back up preview and production independently. Verify a restore in an isolated database.
4. Run the additive migration twice in preview, then run the read-only reconciliation script. Confirm no orphaned records or changes to existing balances. The new tables and nullable fields remain safe to retain during a code rollback.
5. Enable the preview-only durable engine. Verify revision 28, heartbeat, lease renewal, per-stage success, and token fencing. Confirm the old worker cannot renew the replacement token.
6. Confirm the preview has the intended AI and Vapi configurations, VAPID push keys and cron authentication. Do not log keys or signed call tokens.

## Live acceptance

- Using a fictional internal and external character, observe a real model refusing a questionable instruction, accepting a permitted one, proposing an alternative, and independently deciding whether to answer a colleague. Compare the characters against their distinct constitutions. Confirm each speaker sees only their own private context and the shared dialogue.
- Ask an executive to act within a delegated authority and outside it. Confirm the ledger, approval and outcome records, and test revocation and coapproval. A live voice proposal must still require explicit Chairman approval; no automatic expense is permitted merely because a voice model invoked a tool.
- Test a direct text and voice-note instruction, a live Vapi proposal, a colleague call and report, a missed call and voicemail, a calendar proposal with mutual confirmation, a rejected meeting slot and task completion with a real saved report. Inspect Phone, Messages, Calendar, Documents, Approvals, Employees and Activity for consistent recorded states. An unanswered or queued call must not appear as completed.
- Confirm current sourced external data influences relevant decisions. Use stale or unavailable fixture signals to verify uncertainty and prevent unsupported actions. Check no external fact silently mutates the fictional ledger.
- Install the preview on an Android and iOS device where supported. Register notifications, deliver a real test alert, close the app, receive an actual call notification, answer in-app, and check voicemail audio. Browser acceptance of a push is not proof of on-device display or background ringtone.
- Leave the preview unopened for an actual 72 hours. Verify autonomous activity, scheduled decisions, recovery after interruption, bounded coordination, causal history, absence catch-up, and repeated stage health. Confirm no duplicate jobs, messages, calls, approvals or journal postings. The automated simulated-clock scenario is separate from this elapsed-time gate.
- Inspect autonomous dispatch counts by provider and stage, compare against provider-side token and billing data, and test a temporary optional cap and pause. Restore the intended policy afterwards. No default cap is imposed; voice/transcription costs are outside text-model accounting.
- Confirm API authorization, tenant isolation, private-data cache safety, input validation and recoverability. Test corrections, role changes and employment history.

## Release and rollback

Only after the live gates are recorded as passed and release approval is obtained, take a fresh production backup and verify restore. Confirm the actual production branch in Vercel; merge into that branch rather than assuming main is the deployment branch. Apply additive migrations before serving new code, then deploy the approved commit. Confirm engine handover and run post-deploy checks without triggering real financial actions.

If regression occurs: disable the engine first, fence the active worker token, roll back to the prior known-good deployment, and leave additive schema intact unless an independently tested rollback specifically requires otherwise. Because engine revisions are monotonic, do not simply restart an older revision while the newer engine token is valid; coordinate a fenced rollback revision or documented operator recovery in the target environment. Reconcile pending approvals and ledger effects before enabling workers again. Do not restore an old database over newer recorded business actions without explicit approval, a verified backup, and a reviewed data-loss plan.

Current release status: isolated CI passed for runtime commit `6db90de2c86a292ec973dd5b0d3c34498c1a4df2` (full verification run `46177620710`). Live preview and release remain blocked by the Vercel build-rate limit. The Phase 4 branch has no Vercel preview deployment; existing production remains READY on main at `55ecf2e38c9b9f6f1e525ad1e4632872b3339c59` (deployment `dpl_BywSECSoHpudw8NNzRD9aDt7xE35`). Do not skip acceptance or change billing without approval.
