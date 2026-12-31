# Monitoring instructions

Use these instructions before you start a pipeline or another remote job, and when the user
reports a run that you should watch.

## 1. Start a remote job

- Before triggering pipelines, verify scheduler and provider-read capability.
- For managed tracking, prepare the exact operation and its correlation key, mark dispatching
  before the call, and record the matching actual result. A user-directed call without that
  bookkeeping proceeds as unmanaged.
- Missing handles and timeouts remain uncertain, not safe automatic retries, until a read of
  the provider has reconciled them.

## 2. Watch a run

- Monitor every framework-triggered and user-reported run, even standalone PROD runs. A
  reported run needs no work item, and you do not queue another one. Record its origin
  `user-reported` and its receipt.
- Use provider run metadata and verify the actual accessible run page, not a login page.
  Attach status polling immediately, independently of link verification.
- Poll at the monitor's stored interval via the host scheduler and authorized provider tools:
  new monitors default to 300 seconds (five minutes); existing records retain their actual
  interval. Use lightweight status reads while active, not repeated full logs or unchanged
  notifications.
- Report denied reads without automatically retrying them. Do not claim unsupported
  reset-aware scheduling. A stopped monitor is not active.
- Report origin, monitoring gaps and terminal results. Retain terminal notices until they are
  delivered. Observation grants no consent: never infer tests or stage approval from it.
- The offline ledger has no connector access and cannot poll while its host stops.

`sdlc/cli/external-actions-and-pipelines.md` describes the commands for both.
