# Technical Design: Autonomous startup-driven document review and approval

Status: Draft for Technical Design review and Coding authorization.

## 1. Architectural overview

This feature adds an opt-in, startup-configured **autonomous document review
and approval mode** to the AI SDLC Framework without adding runtime
dependencies (Node.js >= 22, ESM, cross-platform Windows/macOS/Linux) and
without altering interactive human-approval behavior when disabled.

The design introduces one cohesive core module (`src/doc-review.mjs`) and
integrates it surgically across existing lifecycle modules:

- **Startup configuration & trust boundary:** `src/hooks.mjs` (`sessionStart`)
  and `src/gate.mjs` (`INPUT_HOOK_EVENTS`, `FRAMEWORK_COMMANDS`, read-only
  `task` review-subagent recognition).
- **Two-step document review state & compact snapshots:** `src/doc-review.mjs`
  and `src/schemas.mjs` (`doc-review` record type, `delegatedDocReview`
  provenance fields).
- **Delegated approval, provenance verification & authority gating:**
  `src/decisions.mjs`, `src/authority.mjs`, `src/validation.mjs`,
  `src/checks.mjs`, `src/audit.mjs`.
- **Mode-aware recovery, CLI & packaging:** `src/store.mjs`, `src/recovery.mjs`,
  `src/cli.mjs`, `src/install.mjs` (add `'doc-review'` to
  `REQUIRED_INSTALLED_FILES`), `test/github-packaging.test.mjs` (add
  `'doc-review'` to the packaged `src/*.mjs` inventory).
- **Authoritative guidance & docs:** `assets/instructions.md`,
  `assets/lifecycle-intent.md`, `assets/templates/technical-design.md`,
  `assets/skills/sdlc*/SKILL.md`, `docs/reference/cli.md`,
  `docs/usage/README.md`, `docs/sdlc/README.md`.

This defines a narrow, opt-in delegated exception to core `FR-003` strictly for
the three specification-phase transitions (`requirements -> test-design`,
`test-design -> technical-design`, `technical-design -> coding`) when
autonomous mode is enabled via host startup environment variables. All
downstream authority rules (push, PR, merge, DEV/STAGING/PROD) and local test
obligations remain unchanged. Candidate Review remains user-confirmed in
interactive mode; section 7 describes automatic candidate Review.

## 2. Startup configuration and trust boundary (`FR-220`, `FR-223`)

### 2.1 Environment variable parsing (`src/doc-review.mjs`)

`parseAutoDocReviewEnv(env = process.env)` normalizes three startup variables:

- `SDLC_AUTO_DOC_REVIEW`:
  - Trimmed, lowercased.
  - Enabled iff value is in `['1', 'true', 'yes', 'on']`.
  - Unset, empty, falsy (`'0'`, `'false'`, `'no'`, `'off'`), or any
    unrecognized value disables autonomous mode safely without throwing and
    causes `SDLC_DOC_REVIEW_MODEL` / `SDLC_DOC_REVIEW_REASONING_EFFORT` to be
    ignored.
- `SDLC_DOC_REVIEW_MODEL`:
  - Optional. Trimmed string. The reserved `session-default` sentinel
    (case-insensitive), unset and empty values are `omitted`.
  - Other values are valid iff length `<= 200` and they match safe printable
    identifier characters (no control characters or whitespace); malformed
    identifiers are `invalid`.
- `SDLC_DOC_REVIEW_REASONING_EFFORT`:
  - Optional. Trimmed, lowercased; valid iff in
    `['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']`.
  - Unset/empty → `omitted`; unrecognized → `invalid` (never crashes hook or
    CLI).

### 2.2 Complete 3×3 fallback matrix (`resolveDocReviewDispatch`)

`resolveDocReviewDispatch(config, runtime = {})` deterministically maps
`{valid, omitted, invalid/unavailable}` model ×
`{valid, omitted, invalid/unsupported}` reasoning effort:

| Requested Model | Requested Effort | Dispatch Parameters | Recorded Effective Metadata |
|---|---|---|---|
| `valid` | `valid` | `(requestedModel, requestedEffort)` | `effectiveModel = requestedModel`, `effectiveEffort = requestedEffort`, `fallbackUsed = false` |
| `valid` | `omitted` | `(requestedModel, omit)` | `effectiveModel = requestedModel`, `effectiveEffort = 'session-default'`, `fallbackUsed = false` |
| `omitted` | `valid` | `(omit, requestedEffort)` (if runtime rejects effort → `(fallbackModel, omit)`) | Initially `effectiveModel = 'session-default'`, `effectiveEffort = requestedEffort`; on fallback `effectiveModel = confirmedOrFallback`, `effectiveEffort = 'session-default'` |
| `omitted` | `omitted` | `(omit, omit)` | `effectiveModel = 'session-default'`, `effectiveEffort = 'session-default'`, `fallbackUsed = false` |
| `omitted` | `invalid/unsupported` | `(fallbackModel, omit)` | `effectiveModel = confirmedOrFallback`, `effectiveEffort = 'session-default'`, `fallbackUsed = true` |
| `invalid/unavailable` | `any` | `(fallbackModel, omit)` | `effectiveModel = confirmedOrFallback`, `effectiveEffort = 'session-default'`, `fallbackUsed = true` |
| `valid` | `invalid/unsupported` | `(fallbackModel, omit)` | `effectiveModel = confirmedOrFallback`, `effectiveEffort = 'session-default'`, `fallbackUsed = true` |

Values shown for an omitted model are provisional until the terminal response.

Host per-subagent default semantics:
- When falling back (`fallbackUsed = true`), if the invoking agent supplies a
  known `parentSessionModel`, `fallbackModel` passes it explicitly unless a
  `model-unavailable` rejection already identified that same model for this
  reviewer invocation. If the explicit model was rejected or the parent model
  is unknown, omit `model` and use the host-selected default. A rejected
  reasoning effort alone does not make a known model unavailable.
- An omitted override does not name a model. Record `session-default` and
  `modelConfirmed: false` unless the correlated terminal host response reports
  the effective model. In that case record the reported model, not the parent
  model or a model named in reviewer-authored output. A primary native
  completion or idle header can report that model in a scalar response or
  when the transport splits the header and verdict into text blocks.
  Validate the reported native header model independently of eligibility
  to confirm it. A header with diagnostic text cannot confirm the model,
  but still blocks a retry if it reports the just-rejected model.
  Check a model explicitly reported in the correlated outer terminal
  transport too, including a structured synchronous completion with an
  inline verdict but no echoed agent ID, or a native completion whose
  header omits the model.
  An exact native completion can establish terminal state even
  without a redundant outer status. Admissibility does not by itself
  establish confirmation. A completed structured collection using the exact
  saved handle still validates its explicit outer host model for both inline
  and wrapped verdicts without an echoed agent ID. A wrapped verdict that
  establishes completion without an outer status still requires the outer
  model to be admissible, but does not by itself confirm that model.
  A background handle, supplemental metadata or error report alone cannot
  confirm a completed review. When finalizing `Blocked` without a correlated
  reviewer verdict, record both effective fields as `session-default` and
  `modelConfirmed: false`, even if preparation selected explicit overrides
  or a fallback model.
- Recorded review evidence stores `requestedModel`, `requestedReasoningEffort`,
  `effectiveModel`, `effectiveReasoningEffort`, `modelConfirmed` (`boolean` —
  `true` only when confirmed by host metadata or explicitly passed & accepted,
  `false` when inherited unconfirmed from host defaults), `fallbackUsed`, and
  `fallbackReason`.

### 2.3 Immutable startup generations & `sessionStart` trust boundary

- **Gate (`src/gate.mjs`):**
  - Add `'sessionStart'` to `INPUT_HOOK_EVENTS`.
  - When an agent invokes `sdlc hook sessionStart` (directly or via an indirect
    shell wrapper) through a shell tool, `gate()` preserves public advisory
    `{}` output while `recordUnmanagedInvocation()` records the uncompleted
    invocation in `session.unmanagedInputHookRequests` (matching existing
    `userPromptSubmitted` / `postToolUse` provenance).
- **Hook writer (`src/hooks.mjs`):**
  - On `event === 'sessionStart'`, read `payload.source` directly from `payload`
    before `normalizeHook()` strips it (accepting `'startup' | 'resume' | 'new'`,
    defaulting to `'startup'`).
  - Publish a durable startup token independently of the session JSON lock
    before attempting its update. Autonomous actions require the token recorded
    in session JSON to match the latest published token. A contended, interrupted,
    or uncredited startup leaves delegation suspended until the latest credited
    configuration is durable; historical generation provenance remains usable.
  - Copilot runs `sessionStart` and `userPromptSubmitted` together, and both
    update the session JSON. Each waits up to three seconds for that lock, within
    the hooks' five-second limit, so a slow disk does not silently cost the run
    its unattended mode or its launch prompt.
  - Inside a single atomic `updateJson(store.sessionPath(sessionId), ...)`
    critical section (preventing any TOCTOU race), check
    `Boolean(session.unmanagedInputHookRequests?.length || session.unmanagedInputHookOverflow)`
    (matching `persistReceipt` so both direct `sdlc hook sessionStart` calls
    and indirect shell wrappers are caught). If true, mark `credited = false`
    and **reject** any `autoDocReview` configuration mutation (do not persist
    or enable autonomous mode).
  - When `credited = true`, call `applySessionStartupConfig` inside that same
    atomic update:
    - Persists an immutable generation entry inside `session.autoDocReview`:
      ```json
      {
        "activeGenerationId": "startup-gen-<hash>",
        "generations": [
          {
            "generationId": "startup-gen-<hash>",
            "configDigest": "<64-hex>",
            "enabled": true,
            "requestedModel": "gpt-6.3-astra",
            "requestedReasoningEffort": "max",
            "resolvedDispatch": { ... },
            "source": "startup",
            "recordedAt": "2026-12-17T..."
          }
        ]
      }
      ```
    - A subsequent host `sessionStart` (`source: 'resume'`) with changed env
      vars (e.g., disabled, or changed model/effort) appends a new immutable
      generation and updates `activeGenerationId` for future actions. Keep
      at most 32 generations in the session JSON. Persist each credited
      generation separately in the immutable, session-scoped archive so
      historical `delegatedDocReview` approvals remain auditable after their
      generations leave the inline window.
    - When active generation has `enabled === true`, append concise
      autonomous-mode guidance to `additionalContext`. When disabled, return
      the exact existing interactive `additionalContext` unchanged.
- **No ambient env trust:** All CLI commands (`doc-review`, `decision`,
  `status`, `resume`) read autonomous configuration strictly from the persisted
  credited session file—never from ambient `process.env.SDLC_AUTO_DOC_REVIEW`.

## 3. Two-step document review protocol and state contracts (`FR-221`, `FR-222`, `FR-224`)

### 3.1 Compact snapshot-set identity (`captureDocReviewSnapshotSet`)

To prevent stale-snapshot races, metadata-only bypasses, and 4,096-byte record
overflows on >20-artifact manifests:

1. Resolve all registered artifacts for `roles` across all bound member
   repositories and `artifactId`s in deterministic canonical order (rejecting
   missing roles or `planned: true` / `digest: 'pending'` artifacts).
2. Read each artifact's current bytes, persist immutable bytes under
   `workPath/snapshots/<sha256>`, and build a manifest entry containing:
   `{ role, repositoryId, artifactId, locator, contentDigest, registeredDigest, bindingDigest }`.
3. Compute `snapshotSetDigest = digest({ schemaVersion: 1, roles, entries, memberRepositoryIds, manifestRevision })`,
   where `memberRepositoryIds` is the sorted list of ALL bound member
   repositories (even members without artifact locators) and
   `manifestRevision` is `manifest.revision` (which `registerArtifact()` in
   `src/artifacts.mjs` increments on every registration, including
   same-content re-registrations; `checkpoint.artifactGeneration` remains
   dedicated to build/deployment artifacts and is not overloaded).
4. Write the full manifest JSON to
   `workPath/doc-reviews/snapshot-set-<snapshotSetDigest>.json` (immutable,
   content-addressed). The `doc-review` record itself stores only
   `snapshotSetDigest`, `roles`, `artifactCount`, `memberRepositoryIdsDigest`
   (`digest(memberRepositoryIds)`), `memberRepositoryCount` (the list length),
   and `manifestRevision` for snapshot identity. Neither the artifact entries
   nor the member ID list grow the compact review record toward the
   4,096-byte `LIMITS.record` limit.

### 3.2 CLI commands & state machine (`sdlc doc-review prepare|finalize|status`)

Add `'doc-review'` to `FRAMEWORK_COMMANDS` in `src/gate.mjs`, and wire it in
`src/cli.mjs` (including adding `'doc-review'` to the `needsInput` allowlist
for `prepare`/`finalize` JSON stdin/`--input-file` parsing and documenting
`doc-review` in `HELP`).

1. **`sdlc doc-review prepare`:**
   - Input: `{ workItemId, sessionId, scope: 'per-doc' | 'final-3doc', role?: 'requirements' | 'test-plan' | 'technical-design', parentSessionModel?: string, reviewer?: { agentType, rationale } }`.
     Validate the resolved scope after merging JSON and CLI flags. Only
     `candidate-review prepare` can open a candidate attempt.
     Supply the selected reviewer's current invocation identity and selection
     rationale to bind that specialist. Omission is supported only by the
     legacy document-review adapter; it is not a fallback after a selected
     reviewer cannot run. Candidate Review always requires a selected reviewer.
   - Preconditions:
     - Bound session's active startup generation has `enabled === true`.
     - Phase matches target:
       - `per-doc` + `requirements` → `phase === 'requirements'`
       - `per-doc` + `test-plan` → `phase === 'test-design'`
       - `per-doc` + `technical-design` → `phase === 'technical-design'`
       - `final-3doc` → `phase === 'technical-design'` (roles fixed to
         `['requirements', 'test-plan', 'technical-design']`).
     - **`final-3doc` entry guard:**
       - By default, entering `final-3doc` requires that the **latest
         authoritative** `technical-design` `per-doc` review is a qualifying
         full pass AND
         its `snapshotSetDigest` matches the current `technical-design`
         snapshot set.
       - In the current `technical-design` phase generation, an admitted
         `ChangesRequired` verdict or an independently observed `Blocked`
         verdict with a finding obligation can waive the `per-doc` snapshot
         match for a `final-3doc` retry after editing the design. An observed finding result
         durably retains the entry review ID in `holisticWaiverEntryId` before
         finalization, so recovery can resume focused review after stale-attempt
         invalidation. Finalized `ChangesRequired` records and subsequent
         `Blocked` or `Passed` retries carrying `enteredViaChangesRequired: true`
         also preserve that waiver. In every case the entry review must remain
         the latest authoritative `technical-design` `per-doc` qualifying full
         pass. Preparation alone or an initial zero-finding `Blocked` cannot
         create a waiver. Missing or unsafe details still block focused dispatch.
         A superseding `per-doc` review invalidates the old entry. Retry
         eligibility is not approval.
   - Effect:
     - Captures `snapshotSetDigest` before subagent dispatch.
     - Assigns monotonic `sequence` and unique `attemptId`
       (`doc-review-<40-hex>`).
     - Supersedes any earlier open (`state === 'prepared'`) attempt for the
       same `(scope, roleKey)`. Archives its prepared record to
       `workPath/doc-review-archive/<id>.prepared.json` before removing it
       from the active working set.
     - Persists `doc-review` record with `state: 'prepared'`, `sessionId`,
       `entryPerDocReviewId` (for `final-3doc`), and returns `{ attemptId,
       scope, roles, snapshotSetDigest, dispatchPlan, artifactLocators }`.
         Each locator includes the snapshot path, SHA-256 and format. The
         result also describes the required breadth and any current focus or
         clean-focus reference (§7).

2. **`sdlc doc-review finalize`:**
   - Input: `{ workItemId, sessionId, attemptId, status: 'Passed' | 'ChangesRequired' | 'Blocked', findingsCount, summary, effectiveModel, effectiveReasoningEffort, modelConfirmed, fallbackUsed, fallbackReason?, fallbackCategory? }`.
   - Preconditions:
     - Bound session's active startup generation has `enabled === true` AND
       `attempt.sessionId === input.sessionId`.
     - `attemptId` exists, belongs to `workItemId`, and has `state === 'prepared'`
       (rejects already-finalized or superseded attempts, preventing delayed
       verdicts from older attempts).
     - `findingsCount` is a non-negative integer; `Passed` requires
       `findingsCount === 0`; `ChangesRequired` requires `findingsCount > 0`.
     - Request a JSON verdict, count and complete current blocking findings
       from the reviewer. The completion hook binds the verdict to observed
       breadth and the model and effort arguments of the successful dispatch,
       including when collecting a background result or retrying a fallback.
       It checks those arguments against the prepared configuration
       and never treats reviewer output as model metadata. CLI finalization
       cannot claim a non-blocked result without matching observed evidence
       or a pass without the expected observed breadth. Incomplete or unsafe
       findings block focused dispatch rather than dropping feedback.
       A native task can spill into the background even when invoked
       synchronously. Keep the review open only after recording a usable
       collection handle. Every explicit identity in a `read_agent` result,
       structured or native, must match that handle before it can supply a
       verdict.
     - Review and delegated decision mutations accept a literal `--input-json`
       argument, avoiding scratch input files in specification phases. The
       Bash and PowerShell adapters accept one final single-quoted JSON object
       argument for these exact framework commands without relaxing expression
       guards on the rest of the command. For PowerShell, require ASCII shell
       syntax outside the payload, but accept ordinary Unicode inside JSON
       strings. Escape smart quotes and line separators as JSON data and use
       PowerShell 7.3+ with a native argument-preserving launcher. Use an input
       file or supported stdin with Legacy argument passing or `.cmd` shims.
       Validate the flag's eligibility and input-file exclusion before
       dispatch, including maintenance and coverage/readiness commands.
       The standalone installer uses the same review-option guard before
       activating a channel, even for a channel-only update.
     - Recomputes current snapshot set and verifies
       `current.snapshotSetDigest === attempt.snapshotSetDigest` (rejecting
       intervening disk edits, same-content re-registrations, or bound member
       additions/removals during review).
     - Validates reviewer metadata truthfully (e.g., if `fallbackUsed` is true,
       `effectiveModel` cannot falsely claim a failed/invalid requested model).
       A fallback requires a nonempty `fallbackReason`. When the attempt has
       a recorded runtime rejection category, finalization requires
       `fallbackUsed: true` and `fallbackCategory` equal to that category
       (`model-unavailable` or `effort-unavailable`), including after recovery.
       Use the value from the hook's retry instruction or the recovered
       `sdlc resume` next action for that same attempt. Omit the category and
       reason when no fallback was used.
   - Effect:
     - Transitions record to `state: 'finalized'`, records monotonic
       `finalizedSequence`, `status`, `reviewingSessionId`,
       `reviewingStartupGenerationId`, `reviewingStartupConfigDigest`, and
       reviewer metadata.
     - **Authoritative precedence & supersession:** The latest authoritative
       review for `(scope, roleKey)` is the finalized `doc-review` record with
       the highest `finalizedSequence`. A newer `ChangesRequired` or `Blocked`
       verdict supersedes any earlier `Passed` verdict even for unchanged
       snapshots and immediately removes any `pending-decision` on this work
       item that carries `delegatedDocReview` (clearing `session.pendingDecisionId`
       if it matches, while leaving unrelated interactive `pending-decision`
       records intact).
     - **Complete bounded working-set archival:** Both `prepare` (when
       superseding an open attempt) and `finalize` archive **all** superseded
       `doc-review` records—`state === 'superseded'` AND every non-latest
       finalized record (including earlier superseded `Passed`,
       `ChangesRequired`, and `Blocked` records) not referenced as
       `entryPerDocReviewId` by an active `final-3doc` record or by an active
       `event`/`pending-decision`—under `workPath/doc-review-archive/` and
       remove them from active `records/`. Finalized records use `<id>.json`.
       This keeps review history outside `LIMITS.workingSet` (256 KiB).

### 3.3 `gate.mjs` unbounded-loop safety

- Add `'doc-review'` to `FRAMEWORK_COMMANDS`.
- Extract a single `isReadOnlyReviewTask(hook)` helper used consistently by
  `evaluateGate()`, `classifyTool()`, and `isReadOnlyHook()` (preventing
  `postToolUse` from flagging `unknownEnvironmentRisk = true`). The legacy
  host adapter recognizes verified built-in read-only task types. It is not
  a reviewer selection rule: the selected-review adapter correlates the
  capability actually chosen for the artifact to the prepared attempt.
  Repeated eligible review calls do not consume the unmanaged fingerprint
  budget. An unknown or mismatched invocation cannot earn review credit.

## 4. Delegated approval, provenance, and authority (`FR-224`)

### 4.1 Schema & structural event validation (`src/schemas.mjs`, `src/decisions.mjs`)

- Add `'doc-review'` to `FIELDS` and `validateRecord`.
- Extend `FIELDS['pending-decision']` with optional `delegatedDocReview`.
- Update **both** `validateRecord()` (`src/schemas.mjs`, branching its required-field
  loop for `type === 'event'`) and `verifyEvent()` (`src/decisions.mjs`) via a
  shared structural event validator so audit formatting, replay, `check state`,
  and `resume` all accept valid delegated events:
  - Common required event fields remain unchanged.
  - For normal human-receipt events: `sourceReceiptId`, `sourceReceiptDigest`,
    and `inputDigest` remain strictly required and `delegatedDocReview` is
    forbidden.
  - For delegated approval events: strictly `kind === 'approval'` AND
    `effect.transition` is one of the 3 spec transitions (`requirements ->
    test-design`, `test-design -> technical-design`, `technical-design ->
    coding`), `delegatedDocReview` is required and validated, and human receipt
    fields (`sourceReceiptId`, `sourceReceiptDigest`, `inputDigest`) are
    omitted (never fabricated).
  - `delegatedDocReview` fields:
    - `approvingSessionId` (must equal `record.sessionId` on both `event` and
      `pending-decision`), `approvingStartupGenerationId`,
      `approvingStartupConfigDigest`
    - `authoritativeReviewId`
    - `entryPerDocReviewId` (required for `technical-design -> coding`, omitted
      otherwise)
    - `reviews`: compact array of structured entries (exact cardinality: 1 for
      `per-doc` transitions, 2 for `technical-design -> coding`, consistent with
      `authoritativeReviewId` and `entryPerDocReviewId`), each with:
      `{ reviewId, scope, roleKey, snapshotSetDigest, sessionId, startupGenerationId, startupConfigDigest, reviewDigest }`.
      New bindings store `reviewDigest = digest(finalizedReviewRecord)` for
      each referenced review; compatible old bindings may omit it.
    - `snapshotSetDigest` identifies the snapshot reviewed by the authoritative
      attempt. The required `decisionSnapshotSetDigest` independently binds
      every artifact needed for the transition: Requirements for Test Design;
      Requirements and Test Plan for Technical Design; and all three roles for
      Coding. For example, the Test Plan review covers only the Test Plan even
      though entry into Technical Design binds both documents. When role sets
      match, the two digests are equal. Both snapshots bind the same
      `memberRepositoryIds` and `manifestRevision`.

### 4.2 `prepareDecision` & `applyDecision` (`src/decisions.mjs`)

- **`prepareDecision`:** Add `'delegated'` to the `object(input, ...)` allowed
  input fields. Delegated mode is entered **explicitly** when
  `input.delegated === true`. An actual user can choose ordinary explicit,
  receipt-backed phase approval without a separate override decision.
  The agent cannot fall back to that path on silence or failed review.
  Receipt-backed approvals are not recorded as delegated passes or permitted
  to consume a pending delegated decision:
  - Rejects if `kind !== 'approval'` or `effect.transition` is not one of the 3
    spec transitions (`AC-224.4`).
  - For `kind === 'approval' && effect.transition?.from !== 'requirements'`
    (never blocking interactive receipt-backed `kind === 'override'` with
    `rules: ['phase']` used to locally confirm or re-establish phase authority),
    computes `delegatedProvenance` and requires
    `phaseAuthority(tx.all(), tx.checkpoint, null, { clock: store.clock, delegatedProvenance }).active`
    so an `'unverified'`/`'inconsistent'` prior delegated transition cannot be
    used to advance phases.
  - Verifies bound session's active startup generation has `enabled === true`.
  - Verifies latest authoritative qualifying full `doc-review` pass for this work
    item (reusable across autonomous sessions for the same work item when
    latest authoritative is a qualifying full pass; rejects reviews from other work items or
    non-autonomous sessions) matches current `snapshotSetDigest`.
  - For `technical-design -> coding`: verifies `final-3doc` was validly entered
    from `entryPerDocReviewId` which remains the latest authoritative
    (unsuperseded) `technical-design` `per-doc` qualifying full pass, AND latest
    authoritative `final-3doc` is a qualifying full pass matching all 3 roles' current
    `snapshotSetDigest`.
  - Binds `delegatedDocReview` onto the `pending-decision` and includes
    `delegatedDocReview` (when present) in the `decisionId` digest inputs so
    re-prepared decisions after supersession never collide with `ID_CONFLICT`.
- **`applyDecision`:**
  - **Input validation branching (before receipt lookup):** When
    `input.delegated === true`, validate allowed fields
    `['workItemId', 'sessionId', 'decisionId', 'delegated', 'kind', 'effect']`
    (requiring `workItemId`, `sessionId`, `decisionId`), explicitly reject any
    `receiptId`/`input` fields, and skip receipt file lookup.
  - **Idempotency (handling removed `pending`):** If `existing` event already
    exists for `decisionId`:
    - Enforce `Boolean(existing.delegatedDocReview) === (input.delegated === true)`
      (blocking human/delegated cross-reuse).
    - For delegated `existing`, verify `existing.sessionId === input.sessionId`,
      `(!input.kind || existing.kind === input.kind)`,
      `(!input.effect || digest(existing.effect) === digest(input.effect))`,
      and check `digest(existing.delegatedDocReview) ===
      digest(pending.delegatedDocReview)` **only when `pending` is still
      present** (removing `pending` if present), then return `{ event:
      existing, idempotent: true }`.
  - **Mode symmetry on non-idempotent apply:** Enforce
    `Boolean(pending.delegatedDocReview) === (input.delegated === true)`
    (failing with `PROVENANCE` on mismatch) so an interactive receipt call
    cannot consume a delegated `pending-decision` and vice versa.
  - For `pending.kind === 'approval' && pending.effect?.transition?.from !== 'requirements'`
    (preserving interactive receipt-backed `kind === 'override'` recovery),
    computes `delegatedProvenance` and requires
    `phaseAuthority(tx.all(), tx.checkpoint, null, { clock: store.clock, delegatedProvenance }).active`.
  - Re-verifies active session autonomous enablement,
    `pending.policyGeneration === tx.checkpoint.policyGeneration`, current
    `snapshotSetDigest` and `decisionSnapshotSetDigest` (catching disk edits,
    same-content re-registration, and member changes between `prepare` and
    `apply`), that
    `authoritativeReviewId` remains the latest authoritative qualifying full pass,
    and (for `technical-design -> coding`) that `entryPerDocReviewId` remains
    the latest authoritative (unsuperseded) `technical-design` `per-doc`
    qualifying full pass.
  - Emits durable `event` with `delegatedDocReview` and `occurredAt: now(store.clock)`,
    persists via `tx.put`, removes `pending`, updates checkpoint durably
    (`checkpoint.phase` advances to `test-design`, `technical-design`, or
    `coding`), and returns `{ event, idempotent: false }`.

### 4.3 Three-way local provenance verification & `phaseAuthority()`

`verifyDelegatedProvenance(store, event, records)` resolves each referenced
`reviewId` in order from `records` (if supplied), then
`store.recordPath(event.workItemId, reviewId)`, then
`workPath/doc-review-archive/<reviewId>.json`. It checks
`workPath/evidence/<reviewId>.json` only as a legacy fallback for an absent
record. This lets `replayAudit({ persist: false })` read active and archived
finalized verdicts without treating a prepared attempt as a verdict. It
returns `'verified'`, `'unverified'`, or `'inconsistent'`:
- Verify the approving startup generation against
  `approvingSessionId`, `approvingStartupGenerationId`, and
  `approvingStartupConfigDigest`. Apply the same lookup to each reviewing
  generation using its own session ID, generation ID and config digest.
  Require the original session file (`store.sessionPath(sessionId)`) to
  exist, then use its matching inline generation or the exact
  `doc-review-generations/<sessionId>--<generationId>.json` archive beside
  the session files. A missing session file or generation is unverified,
  even if an archive survives without the session. When both copies exist,
  require their generation data to agree. Corrupt data, contradictory
  identities, a disabled generation or a config digest that differs from
  the recomputed or event-bound digest is inconsistent.
- Verifies every entry in `event.delegatedDocReview.reviews`:
  - The referenced reviewing startup generation matches
    `sessionId`, `startupGenerationId`, and `startupConfigDigest` with
    `enabled === true`.
  - Local `doc-review` record exists with `state === 'finalized'`, matching
    `reviewId`, `workItemId`, `scope`, `roleKey`, a qualifying full verdict,
    `reviewingSessionId === entry.sessionId`,
    `reviewingStartupGenerationId === entry.startupGenerationId`,
    `reviewingStartupConfigDigest === entry.startupConfigDigest`, and its
    **own** `snapshotSetDigest`. Verify `reviewDigest` against the local
    finalized record when present. The authoritative `final-3doc` review
    matches `event.delegatedDocReview.snapshotSetDigest` across all three
    roles, while the entry review matches its own `per-doc` Technical Design
    digest and `authoritativeReview.entryPerDocReviewId`.
    If an inherited model was confirmed by the host, recheck the retained
    terminal observation, including its full review breadth. Missing
    observation is unverified; a conflicting observation is inconsistent.
    Neither can grant current authority.
    Replay still accepts compatible finalized full records from the legacy
    protocol. New delegated approval and holistic review entry require
    observed full dispatch and verdict, not a historical unobserved pass.
- Verify immutable snapshot manifests against both digests. The review
  manifest binds the reviewed subset of the event's snapshots, and the
  decision manifest binds the exact transition-wide roles, locator/content
  identities, membership and manifest revision. Validate the event's
  snapshot references against both sets, even when the two digests coincide.
- Classification:
  - `'inconsistent'`: a local session generation, review record, or immutable
    snapshot manifest contradicts the event.
  - `'verified'`: the required local session generations, review records and
    snapshot manifests exist and match.
  - `'unverified'`: event structure and digest are valid (`verifyEvent`
    passes), no local contradiction exists, but required local evidence is
    absent (e.g., fresh clone after committed audit trailer replay).

Integration across all authority and audit callers:
- **`src/authority.mjs` (`phaseAuthority`):** Strictly **fail-closed** for any
  delegated transition event unless `context.delegatedProvenance?.[event.id] ===
  'verified'`. When `'verified'`, proceeds through ALL existing independent
  checks (`activeEvents` for revocation and expiration, `matchesScope` for
  repository/action/path scope, and `transitionAuthority`). Verified provenance
  is **necessary, not sufficient**.
- **Explicit enforcement in `startCycle()` and phase transitions:**
  - `startCycle()` (`src/validation.mjs`): computes `delegatedProvenance` and
    explicitly requires `tx.checkpoint.phase === 'coding' &&
    phaseAuthority(tx.all(), tx.checkpoint, null, { clock: store.clock,
    delegatedProvenance }).active`.
  - `prepareDecision()` and `applyDecision()` (`src/decisions.mjs`): explicitly
    require `phaseAuthority(...).active` strictly for `kind === 'approval' &&
    effect.transition?.from !== 'requirements'` (preserving interactive
    receipt-backed `kind === 'override'` recovery from `'unverified'`, revoked,
    or expired phase authority).
  - Forward `delegatedProvenance` through `evaluatePolicy()` (`src/policy.mjs`),
    and compute/pass `delegatedProvenance` in every remaining async caller:
    `gate.mjs` (`evaluateGate`), `operations.mjs` (`prepareOperation`,
    `markDispatching`, `claimOperationDispatch`), and `recovery.mjs` (`status`,
    `resume`).
- **`src/audit.mjs` (`replayAudit`):** Evaluates `verifyDelegatedProvenance`
  strictly **before** entering `if (persist) await store.transaction(...)` so
  inconsistent events are never written to local state. By default (including
  direct calls and `resume`), throws `SdlcError('PROVENANCE', ...)` on
  `'inconsistent'` local contradictions and returns `delegatedProvenance`
  (`{ [eventId]: 'verified' | 'unverified' }`) without throwing on
  `'unverified'` (so `sdlc resume` can persist replayed events on a fresh clone
  while `phaseAuthority()` blocks managed `startCycle()` and phase advancement).
  Accepts optional `{ allowInconsistent: true }` only for read-only checkers so
  `historyChecks` can collect `'inconsistent'` statuses without aborting before
  emitting structured findings. Reject diagnostic tolerance when persistence
  is requested, including inside recovery.
- **`src/checks.mjs` (`stateChecks`, `historyChecks`):**
  - `stateChecks`: runs `verifyDelegatedProvenance` for every delegated event in
    `state.records` and emits `provenance:${event.id}` as `satisfied`
    (`'verified'`), `unverified` (`'unverified'`), or `violation`
    (`'inconsistent'`).
  - `historyChecks`: calls `replayAudit(store, workItemId, { persist: false,
    allowInconsistent: true })`, branches on `event.delegatedDocReview` instead
    of reading `receipts/${event.sourceReceiptId}.json`, and emits
    `provenance:${event.id}` as `satisfied` (`'verified'`), `unverified`
    (`'unverified'`), or `violation` (`'inconsistent'`) for every event in
    `state.records` AND any delegated event in `replay.events` not yet present
    in `state.records` (using `replay.delegatedProvenance`).

## 5. Mode-aware recovery, checkpoint projection, and CLI (`FR-220`, `FR-225`)

- **`src/store.mjs` (`projectCheckpoint`):** Accepts optional
  `{ autonomousMode = false }`. When `autonomousMode === true` and
  `next.phase !== 'coding'`, unconditionally projects `activeTask` to
  `maintain ${next.phase} and run autonomous document review` (even when
  `next.phase === checkpoint.phase` on an already-projected checkpoint);
  preserves existing interactive wording unchanged when false.
- **`src/decisions.mjs` (`applyDecision`):** A receipt decision's ID derives
  from the receipt, kind, scope and item, so reusing a receipt with different
  content is an `ID_CONFLICT`. For an automatic current cycle only, a
  `dev-authorization` that differs just in its cycle, candidate and test
  specification adds the cycle ID to that derivation. A push `permission` that
  differs just in `sourceRevision` adds the revision, if it belongs to the current
  cycle and candidate Review passed. Existing IDs do not change.
- **`src/recovery.mjs` (`nextAction`, `status`, `resume`):**
  - In an automatic cycle, a failed required local test asks for a fix and a new
    unit-first cycle. A failed `post-review` or `DEV` test, or a runtime report
    whose attempt failed, asks for a fix before the draft and otherwise for a
    draft that reports the failure. A Test Plan with a DEV test names DEV until
    it passes.
  - `nextAction(state, clock, { autonomousMode = false, delegatedProvenance })`:
    when `autonomousMode === true` and `checkpoint.phase !== 'coding'`, guides
    the agent to prepare/run the dedicated review subagent (`per-doc` or
    `final-3doc`) and apply the delegated transition rather than waiting for
    human approval.
  - `status`: `src/cli.mjs` passes `sessionId` into `status()`; when
    `sessionId` is provided, `status()` reads session `autoDocReview` and
    includes compact active autonomous-mode summary and mode-aware
    `nextAction` / `activeTask` in both full and paginated (`summaryPage`)
    outputs. Omits cleanly when no session is provided.
  - `resume`: includes compact autonomous-mode summary (`enabled`, effective
    model/effort, active generation ID) while enforcing `LIMITS.context`
    (<= 1536 bytes). After a specification edit in a non-Coding phase,
    complete orientation without starting or replacing a validation cycle.
    Resume starts the required fresh cycle once Coding authority is active.

## 6. Authoritative guidance and documentation updates (`FR-225`)

Update these files consistently so autonomous guidance never contradicts
interactive defaults:
- `assets/instructions.md` — autonomous startup env vars, two-step doc-review
  loop, 3×3 fallback matrix, `final-3doc` cross-review, and seamless transition
  into Coding.
- `assets/lifecycle-intent.md` — narrow opt-in `FR-003` delegated exception for
  spec-phase transitions when enabled at host startup.
- `assets/templates/technical-design.md` — note delegated autonomous transition
  into Coding alongside interactive user approval.
- `assets/skills/sdlc/SKILL.md`, `sdlc-requirements/SKILL.md`,
  `sdlc-test-design/SKILL.md`, `sdlc-technical-design/SKILL.md` — phase-aware
  autonomous loop instructions (including post-compaction/`sdlc resume`).
- `assets/templates/test-plan.md`, `sdlc-test-design/SKILL.md` and
  `assets/instructions/reviewing.md` — the `Command` column and its review.
- `assets/skills/sdlc-coding/SKILL.md` and `assets/instructions/testing.md` —
  select a representative runtime scenario from authoritative work context,
  confirm capability and permission before setup or test dispatch, and record
  the blocker instead of dispatching when preflight fails.
- `docs/usage/unattended.md` and `docs/images/ai-sdlc-framework-unattended.svg`
  (with its editable `.excalidraw` source) — launch, reviews, stops, recovery.
- `docs/reference/cli.md`, `docs/usage/README.md`, `docs/sdlc/README.md` —
  environment variables, `sdlc doc-review prepare|finalize|status`,
  `delegatedDocReview` provenance, narrow `FR-003` exception, and trust
  boundaries.

## 7. Requirements and test traceability

| Requirement | Primary Components | Planned Tests |
|---|---|---|
| FR-220 (AC-220.1..4) | `src/doc-review.mjs`, `src/hooks.mjs`, `src/gate.mjs`, `src/recovery.mjs`, `src/cli.mjs` | `T-220` (`*.unit.test.mjs`), `T-225`, `T-227`, `T-229`, `T-240` |
| FR-221 (AC-221.1..4) | `src/doc-review.mjs`, `src/gate.mjs`, `src/decisions.mjs`, `assets/skills/*` | `T-222`, `T-226`, `T-229`, `T-240` |
| FR-222 (AC-222.1..4) | `src/doc-review.mjs`, `src/decisions.mjs`, `src/store.mjs`, `assets/skills/*` | `T-223`, `T-226`, `T-229`, `T-240` |
| FR-223 (AC-223.1..4) | `src/doc-review.mjs`, `src/hooks.mjs` | `T-221` (`*.unit.test.mjs`), `T-229` |
| FR-224 (AC-224.1..4) | `src/doc-review.mjs`, `src/schemas.mjs`, `src/decisions.mjs`, `src/authority.mjs`, `src/validation.mjs`, `src/checks.mjs`, `src/audit.mjs` | `T-222`, `T-223`, `T-224`, `T-225`, `T-228`, `T-229`, `T-240` |
| FR-225 (AC-225.1..7) | `assets/*`, `docs/*`, `src/recovery.mjs`, `src/decisions.mjs`, `src/store.mjs`, `src/install.mjs`, `test/github-packaging.test.mjs` | `T-226`, `T-227`, `T-228`, `T-229`, `T-237`, `T-238`, `T-240` |
| FR-226 (AC-226.1..2) | Installed reviewing guidance, observed dispatch adapter | `T-226`, `T-230` |
| FR-227 (AC-227.1..3) | `candidate-review`, validation cycle identity, approved specification snapshots, mode-aware Review authority | `T-228`, `T-230`, `T-233`, `T-237`, `T-239`, `T-240` |
| FR-228 (AC-228.1..5) | Installed runtime selection/preflight guidance, `src/runtime-validation.mjs`, current test evidence, `pr runtime-report` and `pr evaluate` sign-off | `T-226`, `T-230`, `T-231`, `T-232` |
| FR-229 (AC-229.1..5) | Scoped review attempts, dispatch breadth, current snapshot/candidate identity and qualifying-pass checks, `pendingSpecificationReview()`, specification review criteria | `T-233`, `T-237`, `T-239` |
| FR-230 (AC-230.1..5) | Git worktree topology, work-item admission and current managed binding, `worktree list` and `worktree release`, installed workflow guidance | `T-234`, `T-235`, `T-236` |
| FR-231 (AC-231.1) | Mode-independent orchestration in `assets/instructions.md` | `T-226` |
| FR-232 (AC-232.1..6) | `src/planned-tests.mjs`, `src/artifacts.mjs`, `src/cli.mjs`, `src/validation.mjs`, Test Design guidance, Test Plan review criteria | `T-226`, `T-240`, `T-241` |

### Mode-independent parallel work

Place the parallel-work instruction in the shared installed entry, not
behind the automatic startup flag. Reassess ready work throughout each
stage and after every dependency completes. Start independent operations
up to the host's available safe capacity; isolate mutable inputs or
sequence work that cannot be isolated. Keep phase consent, unit-first
validation, evidence-dependent actions and external authority in their
required order. This is orchestration guidance for the agent, not a new
scheduler or permission.

### Automatic writing isolation

An automatic writing task first provisions a separate linked Git worktree and
feature branch from the intended base. A work item is the owning task; multiple
mutating agents working in parallel need different branches and checkouts.
Read-only agents may review a frozen checkout without taking ownership.

Verify actual linkage and branch uniqueness from Git, not a cwd or branch name
supplied by the caller. Reject a known default branch, overlapping checkout
paths in the same repository or among any bound or actively reserved
worktrees (including worktrees with distinct Git directories), or redirected
Git worktree or index state.
Reserve both the canonical checkout (including linked Git-directory identity)
and the Git common-directory/branch pair before writing the manifest. The
shared reservation is stored under the Git common directory, outside tracked
content, so different local Copilot homes serialize on the same lock. Owners
bind host, canonical runtime and work-item ID, not ID alone. Each runtime also
has a persistent random instance ID in its own state directory. The same
canonical path with a matching host **or** a matching instance ID is the same
runtime, so a renamed machine keeps its claims, and another machine that merely
uses the same path does not inherit them. Admission locks
the local runtime registry, the work item, then Git common directories in
sorted order; do not lock a foreign runtime to check handoff. Check enclosing
claims before admission and preflight newly reserved checkout trees for nested
linked checkouts before writing any manifest.

Switching branches does not release either claim. An interrupted shared
reservation stays owned even before the local index or manifest is written;
retry with the original runtime and work item. Opt-out does not release an
active task's reservation. Handoff requires readable, stable completion
evidence and no unresolved operations; missing or unavailable state is not
completion. Use a matching root or Git directory to detect conflicting
claims, not to transfer ownership.

`worktree list` classifies each claim as `active`, `completed`,
`worktree-removed`, `worktree-recreated` or `owner-missing`, and an indexed
binding without a claim as `reservation-missing`. `worktree release` rechecks that
classification under the registry and common-directory locks and refuses
`active`. It removes the claim only, so the same work item can resume and claim
the checkout again. `abandon` also removes this runtime's bindings for that
branch, is refused while automatic mode is enabled in the environment or the
session, and deletes no repository content.

Before writing a claim for a new checkout, require complete local history. Read
the worktree list with NUL framing and fall back to line framing when Git does
not know that option; the fallback refuses paths that contain line breaks.
Walk every directory Git does not ignore while looking for nested linked
checkouts. Inside ignored trees, stop after two levels: common tools place
worktrees there, and dependency trees can hold any number of entries.

Persist a worktree-instance marker in the linked Git administrative directory under the common-directory lock.
Check it against the reservation at recovery and managed mutation. A move
retains the marker; Git removes it with the administrative directory. A
replacement cannot renew its predecessor's claim even when Git reuses its
pathname. An indexed automatic binding cannot silently create a replacement
claim when its bound repository and linked checkout have been recreated at
the same paths and branch. A legacy claim without instance evidence remains reserved and
cannot be renewed by inferring ownership from the path alone. Apply a
validated mapping for relocation of the same worktree instance, never for
transferring the existing reservation to a different clone or worktree.
A managed interactive writer respects an existing foreign
automatic claim, including an enclosing claim on a different repository,
without requiring automatic topology in an unreserved interactive checkout.
Preflight live bindings and actual write destinations, including the
coordinator manifest and Test Plans with approved external locators under
an enclosing linked or primary checkout. A nested Git repository does not
hide the enclosing destination. Lock the shared reservation domains in
sorted order, then re-resolve the destinations and verify the bindings
under those locks. For every actual Git checkout with a write destination
and reservations, resolve its attached branch under the same lock.
Respect both the checkout and repository/branch claims. A detached
destination has no branch to match but is still checked for checkout and
enclosing reservations. Hold the locks through interactive initialization
and member binding, including manifest, binding and registry persistence,
as well as through artifact registration and Test Plan writes, so a
concurrent automatic admission cannot invalidate the preflight. Validate
all plans before writing the first one.
An empty claims
list from the former repository is not evidence that the current secondary
checkout is available to write. Explicit interactive relocation remaps the
unreserved coordinator first, then one secondary at a time. Each remap
validates the coordinator, the destination, and every other member whose
former path exists. Hold their shared reservation locks from live validation
through manifest and binding persistence so another home cannot claim them
in between. Other absent secondaries remain bound to their former
locations; remapping one member cannot authorize plan synchronization or other
managed writes while a binding is unresolved.
Git's non-forced branch checkout rules complement this host-local
coordination. It is not a permission
boundary or a lock for other hosts, untracked writers, or external PR
operations.

Validate topology at automatic initialization, member mapping and recovery.
Recheck managed mutations and review/cycle preparation against the current
binding. Test Plan synchronization revalidates all automatic worktree
bindings under the work-item transaction before writing the first plan,
including secondary members and delayed callbacks. A current deployment
artifact may require live checkout evidence for readiness; failure to
establish it for a secondary binding must not discard an otherwise verified
terminal operation result. Keep verified dispatch/result proof independent
of the current projection. Handle an unavailable or changed secondary
checkout both at initial load and if it fails revalidation after result
verification. A directory left at the original path without its linked Git
marker is not the bound checkout. If a Git binding probe reports that the
repository disappeared, including after an earlier probe succeeded, confirm
that the exact linked checkout is now unavailable before deferring projection.
Keep the result and pending synchronization durable,
treat the unavailable checkout as unverified for readiness, and write no
plan. Before projecting hosted evidence, verify that the live linked
checkout still holds the reserved instance, even after opting out. A
replacement at the same path, branch, and commit cannot restore current
artifact, deployment, or test evidence. Verify the coordinator's linked
binding and reserved instance independently of the artifact owner set,
including when only secondary members own current hosted artifacts. A
coordinator binding or instance refusal, including one first detected at
the final post-verification Git probe, aborts the terminal result
transaction and leaves the operation dispatching for reconciliation. Do not
depend on eligibility for hosted secondary deferral when checking the
coordinator of a terminal local test. Do not defer coordinator, storage,
proof or other authority errors.
Recovery can synchronize a retained secondary result after re-establishing
the matching checkout and ownership without retrying the completed operation.
Existing branch checks remain authoritative; do not switch or force reuse of
an automatic task's checkout. Leave uncredited actions to real Git, Copilot
and host controls, and leave ordinary interactive work unaffected.

### Focused review progression

Artifact scope and review breadth are independent. Start with complete
per-document or holistic specification review, or with an impacted-scope
candidate review.
Blocking findings narrow the next dispatch to the current actionable
finding set, fixes, regressions and directly affected behavior. This includes
an observed `Blocked` verdict with findings in any of the three scopes.
Keep the verdict blocked; preserving the findings grants no approval or
candidate Review credit. A later `Blocked` verdict without findings does not
clear an outstanding finding set. The agent uses the full applicable specs
for context, not as a request to reopen
unrelated findings. The workflow carries reviewer feedback forward by
reference rather than growing an ever-longer prompt across retries.

Record `passKind` (`full` or `focused`) independently of artifact scope.
Keep the existing `full` protocol value for a non-focused pass to preserve
record and adapter compatibility. For candidate code that value represents
impacted-scope review, not repository-wide review.
Prepare the complete prompt from the attempt ID, pass kind and scope
instruction, separating instructions from JSON data containing registered
locators, immutable specification snapshots, candidate identity and any
current focus. Locators are finding labels; the reviewer verifies and reads
the referenced snapshot bytes, not the working path, and returns `Blocked`
if it cannot. Candidate Review freezes Test Plan text from the same read used
to verify the cycle's normalized specification digest, for both inline and
catalog-backed cycles. Status-only updates cannot substitute a different
definition, and the request pins the exact captured bytes. Non-focused
prompts include quality criteria for the artifact: the holistic prompt traces
each requirement and acceptance criterion to a verifying test and satisfying
design, and checks omissions, alignment, and contradictions. The candidate
prompt directs review of changed code and its blast radius. For Requirements
and Technical Design by content digest, and for the Test Plan by its normalized
specification digest, compare each registered document with the snapshot in the
latest approval that covered it. List every difference as
`specificationChanges` with both snapshots, after the reviews described in
[Specification changes during Coding](#specification-changes-during-coding).
The cycle stores a
`specContentDigest` over document contents and the normalized Test Plan, without
the manifest revision. A finding stays bound to its candidate digest and this
content digest, so correcting either one permits a focused retry. A focused prompt
omits the broader instructions. Retain only the prompt digest with the attempt.
Parse the control header separately from the JSON data. A quoted header
marker in a retained finding is data and does not invalidate the exact
prepared prompt. The observed task arguments must match the digest
through immediate completion, fallback and background collection. Reject
header-only requests and any changed or appended text, even if the full
header remains intact. Exact request matching proves what was dispatched,
not that a reviewer read or understood the inputs. A focused
retry links to the latest finding record, and a confirming full attempt
links to its clean focused pass. Retain
the complete bounded, sanitized current findings (up to 64 findings and
16 KiB of JSON), referenced by content digest when stored separately.
Verify the retained count against the independently observed verdict.
Replace credential-like text with a redaction marker, shorten entries over 4 KiB
with a truncation marker, and record `findingsPartial` and `findingsOmitted` whenever any
detail is lost. A partial set never narrows the review: its focused prompt
carries the full criteria and covers the complete initial scope. Never truncate
silently. Observations that an earlier build stored with only an error are
treated as fully omitted. The sequence ledger retains those references across
archival and candidate validation cycles without copying all prior finding
text. A prepared attempt that refers to independently observed findings
also retains the finding sequence and observation digest, plus the original
cycle and candidate digest for candidate Review. If recovery cannot find the
ledger, verify that proof against the retained attempt and observation before
restoring focus or reusing a pass; an unresolved reference without verifiable
proof blocks dispatch. Before archiving a stale attempt during ledger
recovery, preserve attempt and finalization floors from retained local
records and invalidation bounds. A replacement cannot reuse an invalidated
sequence, and finding proof alone cannot advance those floors. If the ledger
or only its review-loop map is missing after archival, recover the obligation
and sequence bounds from verifiable retained history or block. Surviving
counters do not prove findings were resolved. After the latest focused attempt
passes, the next attempt is a fresh independent
review on the same inputs:
complete document scope for specifications, impacted scope for code. A changed
snapshot or validated candidate requires new focus before confirmation.
Only the current observed qualifying non-focused pass can enter the holistic
review, authorize a new delegated approval, or complete automatic candidate
Review, as applicable to that artifact scope.
The current dispatch protocol correlates breadth at finalization; compatible
legacy finalized records remain readable for historical provenance replay only.
An independent confirmation with new findings starts another focused loop;
failures and recovery do not silently reset outstanding focus.
This changes neither external authority nor manual Review.

### Specification changes during Coding

`pendingSpecificationReview()` in `src/doc-review.mjs` decides whether a
specification still needs review. `prepareDocReview` calls it for every scope in
Coding, and `status` and `resume` turn its result into the next action.

1. **Baseline.** Use the snapshots of the latest observed full `final-3doc` pass
   in the current Coding generation. Without one, use the snapshots in the latest
   approval that covered each role. Skip a role that has neither, for example
   after an explicit lifecycle override.
2. **Comparison.** Compare every registered artifact of each role by content on
   disk. Compare a Test Plan by its normalized specification digest, and an
   artifact without tests, such as an image, by its bytes. A role that differs, or
   gained or lost an artifact, has changed.
3. **Own review.** Each changed role needs an observed full `per-doc` pass in this
   Coding generation whose snapshots match the current definition.
4. **Review of all three.** `final-3doc` opens when no changed role lacks its own
   pass. While it has unresolved findings, fixes in any role return to it, as in
   Technical Design. Its observed full pass becomes the next baseline.
5. **Gate.** `candidate-review prepare` returns `EVIDENCE` while a review is
   pending. A specification review that is not pending returns `PHASE`.

A pass counts here only while its local reviewer evidence still verifies, as for
a delegated approval. If it does not, that review is pending again.

These attempts carry the Coding phase generation. That tells them apart from
the attempts made in the specification phases, so the record schema does not
change. They need no Technical Design entry pass and grant no phase transition.
In Coding the framework writes test results into the Test Plan. The snapshot for
these reviews therefore stores the plan with every status set to `NotRun`, and
neither a result nor a new cycle makes the review stale.

Rejected alternatives: returning to an earlier phase would revoke Coding
authority and its evidence for each correction, and relying on candidate Review
alone would check a changed document only where the code touches it.

### Planned local tests

Automated evidence is credited only when a trusted producer observed the
execution (`recordReadiness` in `src/validation.mjs`). The installed CLI had no
such producer, so no local test could pass without a separate host.
`src/planned-tests.mjs` is that producer for local tests.

1. **Command.** `parseTestPlan` reads the optional `Command` column.
   `resolveTestSpecification` returns it beside the canonical tests, not inside
   them, so the identity of existing tests and cycles does not change. The
   specification digest already covers the whole document, so a changed command
   needs a new cycle and, in unattended mode, new document reviews.
2. **Selection.** `runPlannedTests` resolves the current cycle, plan and candidate,
   and returns `STALE` for any mismatch. It groups tests that share a command,
   then orders unit tests first.
3. **Execution.** The platform shell runs the command from the root of the member
   that owns the Test Plan. On POSIX it starts its own process group, and on
   Windows `taskkill /t` ends the tree. Output goes to a temporary file, so a
   leftover process that keeps it open cannot hold the run.
4. **Evidence.** The candidate, and the runtime file if there is one, are compared
   again after the command ends. The observed exit code becomes a normalized
   execution report, which passes through the same evaluation and admission as an
   imported one. The caller has no input for a result.

The command proves only its exit code. An agent that controls the machine could
still write a command that always succeeds, so the Test Plan reviewer and the code
reviewer check the commands and tests themselves.

Rejected alternatives: accepting a result from the agent would remove the
evidence rule, and deriving a command from `Implementation` would guess at each
project's test runner.

### Draft publication without a trusted host

`pr prepare` depends on repository facts that only a host with provider access can
verify. The offline CLI does not gain that access. `pr runtime-report` and
`pr description-prepare` need no provider facts, so they prepare the draft's exact
description. The agent's own Git and provider tools publish it under the
permission in the launch prompt, outside the framework's ledger. Host permissions
and branch protection apply, and the framework claims no publication credit.

### Automatic candidate Review and PR sign-off

Selection and evidence admission are separate. The agent selects an enabled
independent reviewer by declared capability, artifact and review objective,
exact read access, unattended invocation, and observable results. Available
specialists may contribute within that workflow. An unfamiliar display name
alone proves nothing, and an unavailable invocation or missing result blocks
managed review. The observed task adapter correlates the invocation identity,
attempt header, startup generation, model/effort and terminal verdict; it does
not grant the reviewer new host capabilities. Existing unselected document
review calls retain their legacy adapter for compatibility.

The automatic validation cycle binds candidate content, configuration,
Requirements and Technical Design snapshots, and the normalized Test Plan
specification. It pins the pre-review passing result identities for each
candidate attempt. Resolve the intended target from current bound PR or
publication context when available, otherwise from the known default branch.
Use local Git objects to pin each member's exact candidate revision, target
commit and unique merge base. With a selected remote, use its local tracking
ref and bind the validated fetch repository URL to the comparison. Use only
current PR observations. Resolve currentness across endpoints before
matching the bound checkout and fetch URL. A freshly verified observation
of the same provider, connection, hosted repository and PR can supersede
older endpoint evidence; unresolved active evidence at a former checkout,
a URL mismatch or ambiguity still blocks. Reject a tracking ref that
disagrees with a verified target revision for the selected PR. For a fork
PR, use the bound hosted target even though the source URL differs; bind
the observed source repository to the comparison, including its stable
provider identity when verified. Allow equal branch names only with
verified distinct source and target identities.
Before publication, pin the authorized PR source or validated Git push
destination. An independently verified source repository identity,
including provider and connection, lets the first matching observed PR
preserve Review. A contradictory provider identity cannot inherit it.
For a same-repository PR, the verified target identity can also identify
the source. When the provider supplies only a fork URL, bind Review to
the exact verified PR observation rather than treating that URL as a
stable source identity. If no matching fetch repository or local target
ref can be verified, block instead of falling back to the default.
For a hosted default branch, require evidence bound to the current fetch URL
or explicit configuration; a cached remote `HEAD` alone does not qualify.
A local-only repository can use its configured default branch. Never fetch
or guess `HEAD^` during Review preparation. Use all committed and effective
validated working changes to identify changed code and tests. Follow the actual
blast radius through affected callers, dependencies, contracts and tests, even
when those files did not change. Stop where the change cannot affect behavior.
Bind the comparison to the exact dispatch and candidate identity, and recheck
it before credit or a dependent action. Missing or ambiguous context blocks
credit; a changed comparison cannot reuse clean focus or candidate Review.
Test Plan status synchronization does not change its
specification identity. `candidate-review` reuses the attempt, background
collection and fallback machinery but cannot participate in delegated
specification approvals. Use the exact current cycle for scoped Coding
authority at preparation and finalization. Only an observed candidate pass
completes Review. Before using it, recheck the retained terminal observation
against the finalized verdict, full breadth, findings and dispatch metadata.
The cycle retains its latest admitted attempt sequence even if recovery
archives a prepared review. Observed blocking findings prevent supersession
before a candidate fix and revalidation, even after a startup change or
receipt-backed restoration of Coding authority in the same phase.
Preserve that obligation when a candidate reviewer returns `Blocked` with
findings, without changing the verdict. Bind the retained observation to
the exact candidate content and cycle before storing it. Finalization or
a new cycle with the same candidate content cannot remove the obligation.
If the observation is missing, altered, or unsafe, block preparation rather
than using unverified findings or restarting impacted-scope review. A
terminal observation with no findings may be replaced under the active
startup generation if it can no longer be finalized. Keep the sequence
floor so the earlier pass cannot reappear; preserve any required focus.
Contradictory host-reported reviewer identity or dispatch metadata prevents
credit, including when an accepted verdict combines outer status with
findings in a supported wrapper. Before retaining a background handle,
validate explicit host metadata even on a statusless acknowledgment,
including a supported structured acknowledgment inside the wrapper.
Validate nested failure aliases in a decoded primary acknowledgment before
saving a handle; a matching outer identity cannot override a nested conflict.
Review fields in that payload must not exempt it from acknowledgment
validation or turn it into a verdict.
Admit a verdict only when the normalized host state is completed or
unreported, and accept a background acknowledgment only when that state
is running or unreported. Choose the primary response before decoding its
native header or verdict. Alternate text and sibling error metadata can
invalidate that response, even on a normal callback, but cannot replace its
verdict. Check explicit identities and overrides even without a status,
including in individual supplemental text blocks of a multipart response
and their supported nested failure aliases. Retain metadata attached to
the block objects themselves for these checks, even when the object also
has verdict fields. This does not make the decoded verdict text host
metadata.
Preserve structured block boundaries while extracting failure reasons;
joining the primary response for native header or verdict parsing must
not turn structured alternate text into a primary reason.
Alternate text cannot supply a rejection reason, even inside a serialized
failure envelope. Keep the prepared attempt and any verified collection
handle when only supplemental evidence prevents admission. A recognized
primary native header remains authoritative across separate header and body
blocks; a contradictory primary completion for a current collection is
blocked and consumes its verified collection handle. A supplemental copy
of the same wrong primary model does not prevent that settlement when all
other metadata agrees, including reported efforts without an effort
override.
Parse recognized native headers independently of their verdict bodies and
optional turn counts. Reject duplicate correlation fields and disagreement
among the native prefix, header status, and outer host execution status.
Terminal metadata in the correlated outer host response remains applicable
when a wrapped verdict is split across outer and inner fields.
For a statusless inline verdict with a uniquely correlated collection
identity, a conflicting explicit outer model can veto admission without
confirming the model on a compatible completion.
Before recommending delegated advancement, recovery checks the finalized
reviewer's startup and execution metadata as approval admission does.
A host-confirmed inherited model needs its matching terminal observation;
missing or contradictory evidence directs the agent to restore it or rerun
the review rather than prepare approval.
Reviewer-authored metadata is not host evidence. Validate supported failure
aliases on both an explicit host execution failure and a failure callback,
even without a background agent ID. Verdict fields in a structured result
do not exempt its explicit host metadata from these failure-callback checks.
When that failure is correlated to the
prepared invocation, a consistent failure alias such as `toolError` can
supply its rejection reason; the alias alone cannot establish failure. A
failure callback contradicts any completed or running outer execution state,
including an unwrapped result carrying verdict fields. Only a rejection of
the exact prepared reviewer invocation and model/effort can authorize a
fallback. Both callback paths require attribution to the current background
reviewer itself, not only to the collection request. An unattributed
collection failure or a delayed obsolete attempt cannot authorize retry. Changes to
candidate, specification, or pre-review evidence stale earlier credit; a
blocking finding requires a new validation cycle. When managed remote work
uses automatic Review, check the current candidate and specifications at
preparation and again at dispatch. Missing session context cannot silently
disable the selected mode; a credited opt-out during recovery starts a new
interactive validation cycle. External authorities remain separate.

Required runtime cases declare Level `runtime`. Select the exact target and
representative scenario from repository instructions, work-item or agent
context, or another authoritative work source, and verify the target's access
and applicable execution authority before resource setup or test dispatch.
On denied or unverified preflight, report the concrete blocker without
dispatching; an authorized draft is not runtime or deployment permission.
Managed hosted execution checks the current grant at operation preparation
and cannot use a successful deployment as substitute authority. Local cases
validate a running candidate at `post-review` and retain observed immutable artifact SHA-256,
runtime instance and target in trusted execution evidence. Authorized remote
cases retain the current deployment/artifact lineage and environment authority.
Automatic runtime credit requires a proven execution start after the current
passing candidate review. For a receipt-bound manual STAGING test, the exact
deployment's completed creation is a lower bound instead. A new Review or
runtime result invalidates prior readiness through the evidence identity.
Interactive runtime results can still be recorded without an independently
observed identity; such results do not satisfy automatic runtime sign-off.
`pr evaluate` with `purpose: sign-off` checks applicable local Review and
post-review results as well as automatic candidate Review, runtime evidence,
and provider-readiness facts for the exact PR source and target. The selected
current PR observation must match the reviewed member's checkout, source
repository, branch and commit, and the reviewed hosted repository URL,
target ref and target commit. A different fork at the same source URL, ref
and commit cannot substitute for that comparison. The interactive confirmation
row is not credited as an automatic execution. A missing target,
access, required execution or current pass prevents sign-off without blocking
authorized PR creation. Runtime failures return to the relevant code, design
or architecture, and Test Plan; candidate fixes require fresh unit-first
validation, independent review, and runtime evidence.

The automatic publication milestone is the authorized draft, not promotion.
An existing publication intent is not proof that its PR is still reusable.
Identify a prior publication for the same source and target independently of
its report, description version and original checkout path. A relocation of
the same bound member keeps the prior publication in scope. Verify current
checkout binding independently; a retained publication cannot authorize a
new checkout or a provider write. Include successful recorded updates at the
current source revision even if the original creation used an older one.
Require the reviewed target revision
at automatic non-early publication preparation and dispatch.
Require active Coding authority separately from current candidate Review and
explicit publication consent for managed non-early automatic publication
and candidate pushes. Check current delegated approval provenance at
preparation and dispatch. Do not impose this condition on read-only reuse
or existing interactive and early-draft paths.
Bind the verified source provider, connection and repository reference at
preparation. Reconcile the intent against the current provider match and
verified source and target; renewed agreement about a different fork
cannot overwrite the original identity. After relocation, check retained
target observations at the original endpoint for the intent's provider and
connection. An unrelated connection's observation cannot disqualify matching
proof, and missing or contradictory proof on the recorded connection still
requires reconciliation. Request keys do not change when
source proof changes. Recheck the bound source when preparing the matching
operation or adopting its result. Older intents without a source identity
remain readable; do not infer an original fork from its URL alone.
For URL-only PR evidence, use the newest qualifying independently verified
source observation among members only after confirming their identities
agree. Recover the terminal operation proof from active or archived
history without weakening verification. If a provider write's verified
operation reached durable storage before its intent was updated, reconcile
that completed write even when the report or description has since changed.
This includes early and ordinary interactive descriptionless creates: a later
description-bearing request cannot replace an independently verified closed
PR on the same comparison. If an interactive create omitted the source
revision from its action or supplied `null`, use the revision pinned in the
causally verified outcome only to match the retained result; never substitute
for a conflicting explicit revision. A prepared intent alone is not terminal
proof.
A closed, superseded or contradictory PR cannot be credited
as reused or silently replaced with a new create after refreshing its
description. Reuse of an existing automatic non-early draft still needs
the current report and a trusted observation whose draft description digest
matches the report-bearing description prepared for that PR. Caller-supplied
text or a digest alone does not verify the provider's description. Require the
same trusted confirmation when a draft must disclose outstanding cleanup
without a current runtime report, including after credited opt-out. If the
current disclosure cannot be verified, require fresh provider evidence or a
separately authorized conditional update, not a duplicate creation.
After Review, attempt the current scenario or record the concrete reason it
cannot start. Before resource-creating setup, durably store
`attempt.status: "Preparing"` and `cleanup.status: "Unverified"` using
`pr runtime-report`. This opens a new unresolved cleanup reference for the
exact current committed candidate and qualifying candidate Review; it claims
no execution and cannot serve as a publishable result. Retain exact owned resource
identifiers and a safe reference to the teardown plan. Read the latest report
and cleanup reference by supplying only `repositoryId`, even if the attempt
was interrupted before its first outcome or the candidate changed. Execute
teardown in a `finally` or equivalent recovery path, reconcile
uncertain effects instead of blindly retrying, and verify removal of only
test-owned state. The offline `pr runtime-report` command renders a visible
section for the bound checkout and exact committed cycle source. It can display a
reported failure or blocker without trusting an asserted pass, derives a pass
only from verified current runtime evidence, and labels the cleanup outcome
separately. It neither runs teardown nor grants or performs publication. An
authorized draft is still created or updated after a runtime or cleanup
failure, but only after attempting the owned teardown and verifying or
reporting its actual outcome. An unresolved cleanup is prominent in the
draft and blocks sign-off; it does not waive teardown or authorize promotion.
The command keeps one current
report per publishing repository in the work item and archives superseded
records under the same lock. A pending preparation cannot be superseded by an
unlinked outcome or another preparation. First record its linked teardown
outcome, or use cleanup-only recovery after verifying all outstanding
resources are gone. A retry after a recorded outcome retains any unresolved
cleanup. An outcome submitted with
`cleanup.settles` must name the latest preparation in the originating member.
It replaces that pending obligation with the measured outcome and retains
any earlier failure reason and reference. Before binding a settlement to
current Review and runtime evidence, match the preparation's source, cycle
and qualifying Review. If any no longer match, store the terminal settlement
under the preparation's original source and cycle as diagnostic only, without
Review or runtime credit. Do not admit that report ID for the current draft.
Require verified execution to begin after the exact preparation was
persisted. Report a settlement without new evidence as unverified, even if
an earlier attempt passed for the same Review. Later report refreshes and
cleanup-only recovery retain the applicable preparation reference. Recheck
the archived preparation and evidence before using the report for
publication or sign-off. If a refresh temporarily has no qualifying Review,
retain its preparation reference within the same cycle without granting
runtime credit, even when a diagnostic reports a different revision with
identical content. Returning to the originating revision and Review does not
erase the evidence boundary. Only the matching source, cycle, and Review can
use that preparation as current evidence.
An explicit current attempt or blocker can be recorded after settlement, but
cannot clear older residue without verified cleanup. `cleanup.settles` is
distinct from and cannot accompany `cleanup.resolves`, which attests to all
outstanding cleanup. A stale preparation ID cannot settle a different
attempt. Managed
non-early automatic draft publication requires the outcome report's ID and the exact
report-bearing description intent.
Bind every publishable report, including blocked and failed outcomes, to the
exact current qualifying candidate Review by ID and report time. A pre-Review
report is diagnostic only; older stored reports without that binding remain
readable but do not qualify. A config, candidate, or Review change that
invalidates the report requires refreshing it before dispatch.
Description preparation puts the owned runtime section first and binds the
new body to the separate publication decision. Updates retain the original
provider body digest and version and preserve unrelated text. After external
promotion, an existing runtime section can be kept byte-for-byte as
historical context or deliberately removed without being credited as a
current draft verdict. For a managed non-early draft, operation preparation
and dispatch recheck the current report under the work-item lock; superseded
reports require fresh description preparation and consent. On an update,
re-read the exact PR identity, including draft state. The conditional provider
write must also enforce that draft state together with the original
body/version conditions, so a promotion after the read or an intervening edit
cannot reuse earlier approval. Pin this trusted adapter capability into the
exact invocation at managed operation preparation and verify it again at
the shared atomic claim. The classified request binds the PR identity and
draft state as well as the description fields. Standalone marking or a legacy
hook cannot establish atomic support. Creation and actions without a managed
description update do not require that capability.
Sign-off takes the latest `runtimeReport`,
rechecks its source, validation cycle, report and passing evidence
identities, and blocks on missing, stale, failed or unverified attempt or
cleanup information. Sign-off also checks for outstanding cleanup in other
bound members; choosing a different publishing member cannot clear residue.
The draft section discloses outstanding cleanup by other owning members
separately from the publishing member's outcome. Bind a digest of the owning
member IDs, outstanding cleanup references and statuses to the current
report and refresh the exact description authorization when it changes.
Changing only this disclosure does not replace the originating member's
unresolved cleanup reference or attest to its removal.
Carry unresolved cleanup across partial setup,
interruption, retries, candidate changes and startup opt-out; neither a
later no-op nor successful cleanup of different resources clears it. Check
outstanding cleanup in PR sign-off independently of the selected mode. An
interactive cycle does not need automatic runtime evidence, but it cannot
clear or omit an earlier obligation by opting out. For a draft without a
`runtimeReportId`, `pr description-prepare` regenerates a cleanup-only
disclosure from persisted outstanding obligations, including the publishing
member and its peers. Follow retained report references in each member's
unresolved chain, without reviving settled preparations or resolved
obligations. Validate archive identity and reject missing or cyclic links.
The section binds the complete owner, status and reference set by digest,
lists up to two publishing-member and two peer obligations with current
references first, and gives an exact omitted count and retrieval location.
This does not require a new runtime attempt, a qualifying Review or successful
cleanup, and it does not claim any of them. Authorize the exact rendered
description separately. `pr prepare` and operation
preparation, dispatch marking and atomic claiming reject an omitted or
stale disclosure, including when an obligation appears, changes or is
resolved. Preserve the exact-report requirement for non-early automatic
drafts and the historical-section treatment on promoted updates.
The test owner retains exact ownership in the authorized environment. The
current report exposes
`unresolvedCleanupReportId`; the owner uses it as `cleanup.resolves` on a
`cleanup.status: "Passed"` in the originating member only after verifying
all outstanding owned resources are gone, even if the runtime attempt was
failed or blocked.
To record only that cleanup attestation, omit `attempt` and supply the
originating `repositoryId` and exact `cleanup.resolves` with `status: "Passed"`.
This recovery operation can resolve earlier cleanup after a mode or candidate
change; it archives the prior report without crediting a new execution or
qualifying the result for draft publication.
Under the same report transaction, reject stale links and let an exact
replay reuse its existing ID. The offline record keeps safe references and diagnostics, not raw
resource names or logs. Cleanup is owner attestation, not an independently
performed action. Runtime and cleanup readiness remain separate from provider
checks and any draft promotion.

## 8. Failure behavior, concurrency, and operational prerequisites

- **Concurrency:** All state mutations (`doc-review prepare/finalize`,
  `decision prepare/apply`, `sessionStart` updates) execute inside existing
  file-locked `store.transaction()` / `updateJson()` critical sections,
  preventing lost updates or interleaved attempt numbering.
- **Failure behavior:** Subagent runtime failures (timeout, tool error,
  malformed output, fallback failure) record `Blocked` on the open `attemptId`
  and halt progression without fabricating `Passed`. Any invalid payload,
  stale snapshot, metadata change, or uncredited hook fails closed with a
  structured `SdlcError` code (`PROVENANCE`, `STALE`, `PHASE`, `INPUT`,
  `AUTHORITY`).
  A failure received during recovery or lock contention is queued after a
  short callback wait, with a typed rejection category and sanitized diagnostic.
  Recovery settles the queue and retains its barrier if a failure arrives
  after draining. A queued model or effort rejection enables the same
  session-default fallback as immediate settlement, without treating a replay
  of the same queue entry as a second failure. A startup change prevents
  success credit and retry under an outdated configuration. Recovery retains
  an unresolved selected attempt for failure settlement. An exact background
  acknowledgment can retain a collection handle after a startup change, but
  both late and already stored handles can only settle a matching terminal
  host failure against the unsuperseded original dispatch. An unattributed
  collection failure or mismatched response cannot invalidate older authority.
  An unresolved newer review in a required scope holds delegated approval
  regardless of the earlier verdict. Recovery guidance checks the same open
  attempts before recommending advancement; explicit human approval is unchanged.
  Startup suspends the old generation until the newest credited configuration
  is durably recorded.
- **Operational prerequisites:** Node.js >= 22, Git, zero third-party runtime
  dependencies. Local validation follows the unit-first sequence in
  `docs/sdlc/auto-doc-review/test-plan.md` (`test/auto-doc-review.unit.test.mjs`
  in `required-units` and `test/auto-doc-review.test.mjs` in `regression` on
  all four platforms; 27-assertion `test:critical` budget preserved).
- **Information protection:** No raw prompts, document bodies, secrets, or
  unbounded logs are copied into session state or audit events; only sanitized
  summaries, metadata, and SHA-256 digests are persisted.
