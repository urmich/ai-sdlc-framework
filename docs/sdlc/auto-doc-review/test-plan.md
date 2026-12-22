# Test Plan: Autonomous startup-driven document review and approval

Use owned, disposable repository-local fixtures and isolated Copilot homes
(`Store` / temp directories) on Node.js >= 22. Never test against a live
Copilot home, shared package-manager prefix, or remote provider.

Per `.github/testing-policy.md`, all new feature tests
(`test/auto-doc-review.unit.test.mjs` for unit roots `T-220`–`T-221` so the
hosted shard planner assigns them to `required-units` on all four platforms,
and `test/auto-doc-review.test.mjs` for integration/contract roots
`T-222`–`T-226`, `T-230`, `T-233`, and `T-234`, plus
`test/unattended-flow.test.mjs` for `T-235`–`T-239` and
`test/planned-tests.test.mjs` for `T-241`, with additional `T-234`
synchronization roots in `test/multi-repository-artifacts.test.mjs`)
enter **complete applicable PR coverage by default** and do
not expand the 27-assertion finite local critical sanity budget
(`npm run test:critical`).

Only `T-220`, `T-221` and `T-227` are required local `pre-review` rows.
The PR-only regressions are `post-review` rows executed in `T-229`; selected
diagnostics can run locally without making the full PR suite a local prerequisite.

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Expected Outcome | Implementation | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| T-220 | local | unit | pre-review | automated | agent | local | FR-220; AC-220.1; AC-220.2; AC-220.3; AC-220.4 | `sessionStart` parses the full `SDLC_AUTO_DOC_REVIEW` matrix (truthy `1`/`true`/`yes`/`on` case-insensitive; empty, falsy `0`/`false`/`no`/`off`, and unrecognized values safely disabled without crashing), ignores `SDLC_DOC_REVIEW_MODEL`/`SDLC_DOC_REVIEW_REASONING_EFFORT` when disabled, persists immutable startup generations in the session file, injects autonomous-mode guidance into `additionalContext` only when active, reports active config and mode-aware `nextAction()` in `sdlc status --session` (and omits config cleanly when no session is supplied), preserves config across `preCompact`/`resume` within the 1536-byte `LIMITS.context` budget even when env vars are unset on later CLI invocations, handles subsequent host `sessionStart` (`source: 'resume'`) transitions (enabled → disabled and changed model/effort) by updating active enablement while retaining prior immutable startup generations, isolates config from separate interactive sessions, leaves interactive startup behavior unchanged when disabled, and keeps both unattended mode and the first prompt when the session file is busy while Copilot runs both startup hooks together. | test/auto-doc-review.unit.test.mjs :: T-220 startup env-var parsing, sessionStart persistence and preservation | NotRun |
| T-221 | local | unit | pre-review | automated | agent | local | FR-223; AC-223.1; AC-223.2; AC-223.3; AC-223.4 | Complete 3×3 fallback matrix: `(valid model, valid effort)` preserves both (`none`..`max`, case-insensitive); `(valid model, omitted effort)` runs `(requestedModel, session-default)`; `(omitted model, valid effort)` runs `(session-default, requestedEffort)` (or `(session-default, session-default)` if unsupported at runtime); `(omitted model, omitted effort)` uses `(session-default, session-default)`; `(omitted model, invalid/unsupported effort)`, `(invalid/unavailable model, any effort)`, and `(valid model, invalid/unsupported effort)` all fall back to `(session-default, session-default)` (passing the active parent session model explicitly when known, or accepting host-selected default otherwise). Invalid effort never crashes hooks or CLI; a deterministic host fixture where the configured per-subagent default differs from the parent session model exercises fallback and runtime confirmation, verifying recorded review evidence truthfully stores requested vs effective model/effort, `modelConfirmed`, and fallback reason without claiming unconfirmed/failed models ran; subagent runtime failure records `Blocked` without fabricating `Passed`. | test/auto-doc-review.unit.test.mjs :: T-221 reviewer model, reasoning effort normalization and session-model fallback | NotRun |
| T-222 | local | integration | post-review | automated | provider | GitHub-Actions | FR-221; AC-221.1; AC-221.2; AC-221.3; AC-221.4; FR-224; AC-224.1 | In autonomous mode, two-step `per-doc` review (`prepare` `attemptId` before dispatch → `finalize` verdict) binds the complete input snapshot set (artifact digests plus registration and bound-member metadata) across bound member repositories and `artifactId`s (including a >20-artifact manifest whose raw bindings exceed 4,096 bytes). Rejects phase-order skipping, transitions with no review, `Blocked` reviews, invalid payloads (`Passed` with `findingsCount > 0`, invalid statuses, unregistered/`planned:true` `pending` artifacts), intervening edits/re-registrations/membership changes *during* review, and delayed verdicts from older/superseded `attemptId`s. A newer `ChangesRequired`/`Blocked` verdict supersedes an earlier `Passed` review even for unchanged snapshots and invalidates pending delegated decisions. Unbounded revise → re-register → re-review iterations plus >32 **distinct** `task` review-subagent requests and doc-review CLI commands succeed without `unmanagedFingerprintOverflow`, with bounded active records and archival/pruning of superseded records within `LIMITS.workingSet` (256 KiB). A clean Requirements pass unlocks delegated Test Design entry. A newer open Test Plan review blocks delegated Technical Design entry while preserving explicit human approval; T-224 and T-233 cover successful delegated Technical Design entry. | test/auto-doc-review.test.mjs :: T-222 per-document review loop, negative guards and unbounded iterations | NotRun |
| T-223 | local | integration | post-review | automated | provider | GitHub-Actions | FR-222; AC-222.1; AC-222.2; AC-222.3; AC-222.4; FR-224; AC-224.1 | Entering `final-3doc` is rejected unless the **latest authoritative** `technical-design` `per-doc` review is `Passed` and matches the current registered/on-disk `technical-design` snapshot set (explicitly testing that editing Design A → Design B *before* entering `final-3doc` rejects `final-3doc` preparation until `per-doc` passes for Design B). `technical-design -> coding` is rejected without valid `final-3doc` entry and a latest authoritative `Passed` `final-3doc` review binding the complete current snapshot set and membership of all three roles (`requirements`, `test-plan`, `technical-design`, including a >20-artifact / multi-member fixture). A controlled reviewer fixture exercises fresh dispatch, cross-document inconsistencies (`AC-222.2`), malformed output, and runtime failure (`Blocked`). Intervening edits during `final-3doc`, delayed verdicts from older attempts, and newer `ChangesRequired`/`Blocked` verdicts superseding an earlier `Passed` verdict are enforced. After an entered `final-3doc` returns `ChangesRequired`, editing `technical-design` (or any of the 3 docs), re-registering digests, and finalizing a clean `Passed` `final-3doc` review durably transitions the work item to `coding` (`checkpoint.phase === 'coding'` with active `coding` phase authority persisted on disk) without requiring a redundant `per-doc` re-run. | test/auto-doc-review.test.mjs :: T-223 final 3-document cross-review loop and transition to coding | NotRun |
| T-224 | local | integration | post-review | automated | provider | GitHub-Actions | FR-224; AC-224.2; AC-224.3 | Delegated-review phase transitions succeed without human receipts and store auditable `delegatedDocReview` provenance for both sessions, immutable startup generations, and passing review IDs. Committed audit recovery distinguishes verified, absent, and contradictory provenance across state/history checks, audit replay, resume and downstream authority. Verified provenance does not override revocation, expiry, scope or policy-generation changes. Current registered and on-disk snapshots, membership and the latest review are rechecked at approval. An identical-content re-registration or binding a new member without artifacts invalidates stale approval. The original reviewed artifacts remain unchanged during membership-only checks in both `per-doc` and `final-3doc`. Cross-session review reuse remains restricted to matching current inputs and work item; ambient env vars cannot opt in an interactive session. | test/auto-doc-review.test.mjs :: T-224 delegated-review provenance, audit checks, stale-snapshot and isolation; test/auto-doc-review.test.mjs :: T-224 inconsistent audit diagnostics cannot persist replayed events | NotRun |
| T-225 | local | integration | post-review | automated | provider | GitHub-Actions | FR-220; AC-220.2; FR-224; AC-224.4 | End-to-end `gate -> hook sessionStart -> persisted session -> delegated decision` trust-boundary test: `gate.mjs` classifies agent-authored shell invocations of `sdlc hook sessionStart` as unmanaged (recording `unmanagedInputHookRequests` while preserving public advisory `{}` output), the `sessionStart` writer rejects the uncredited configuration change so autonomous mode is not persisted/enabled, and a subsequent delegated decision is rejected. Even when enabled, delegated specification approval cannot substitute for receipt-bound external or downstream actions, including the interactive `review-result`. Automatic candidate Review uses separate observed evidence after local pre-review tests (T-230). | test/auto-doc-review.test.mjs :: T-225 trust-boundary enforcement for external and downstream actions | NotRun |
| T-226 | local | contract | post-review | automated | provider | GitHub-Actions | FR-221; AC-221.1; AC-221.2; FR-222; AC-222.2; FR-225; AC-225.1; AC-225.2; FR-226; AC-226.1; FR-228; AC-228.1; FR-231; AC-231.1; FR-232; AC-232.6 | Installed instructions (`assets/instructions.md`), shared lifecycle intent (`assets/lifecycle-intent.md`), installed Technical Design template (`assets/templates/technical-design.md`), mode-aware recovery and checkpoint projection (`src/recovery.mjs` `nextAction()` and projected `activeTask`), phase skills (`assets/skills/sdlc*`), and repository docs (`docs/reference/cli.md`, `docs/usage/README.md`, `docs/sdlc/README.md`) consistently specify the narrow `FR-003` delegated exception, startup env vars, phase-order creation (`AC-221.1`), two-step fresh-context review subagent loop (`AC-221.2`), fallback matrix, final 3-document coherence checks (`AC-222.2`), mode-aware `status`/`resume` instructions, and trust boundaries while preserving interactive approval when disabled. Shared installed guidance requires maximum safe parallel work in both modes, subject to dependency order, ownership isolation and approvals. Installed reviewing guidance distinguishes per-document and holistic specification critique from review of the implementation diff and tests, and directs selection by live capability rather than a fixed reviewer name. Installed Coding and testing guidance selects the runtime and scenario from authoritative work sources, checks access and authority before execution, and forbids setup or dispatch on denied preflight. Asserts exact `T-220`–`T-221` and `T-222`–`T-226` planned root bindings, 4-platform native applicability and exactly-once hosted placement in `required-units` and `regression` respectively. Verifies coverage independently of `T-228` and `T-229`. The standalone inventory suite is optional locally (Step 5a) and required in hosted `T-229`. | test/auto-doc-review.test.mjs :: T-226 instructions, skills, docs and inventory contract | NotRun |
| T-227 | local | regression | pre-review | automated | agent | local | FR-220; AC-220.4; FR-225; AC-225.3 | The finite local gate passes on a symlink-capable host before `T-228` without expanding or weakening the 27-root/27-assertion profile. Static checks pass. Verify the exact archive on an npm-capable host with no new runtime dependencies. | node scripts/test-runner.mjs critical; node scripts/check.mjs; npm run package:artifact; npm run verify:package | NotRun |
| T-228 | local | review | review | automated | user | local | FR-224; AC-224.4; FR-225; AC-225.3 | User invokes built-in GitHub Copilot CLI `/review` on the frozen, locally validated candidate and confirms the receipt-bound `review-result` separately from delegated document reviews, with zero blocking findings. | GitHub Copilot CLI /review | NotRun |
| T-229 | local | integration | post-review | automated | provider | GitHub-Actions | FR-220; AC-220.1; AC-220.4; FR-221; AC-221.4; FR-222; AC-222.4; FR-223; AC-223.3; FR-224; AC-224.2; FR-225; AC-225.3 | Complete applicable PR CI matrix executes `test/auto-doc-review.unit.test.mjs` in `required-units`, `test/auto-doc-review.test.mjs`, full `test/public-readiness-inventory.test.mjs`, interactive, installer and symlink-capable regressions (including Step 4's inline input cases), hosted packaging assertions (`buildPackage()`/`verifyPackage()`), and existing suites across Linux (`linux-x64`), Windows (`windows-x64`), and macOS (`macos-arm64`, `macos-x64`) on Node >= 22 with zero failures or unexpected skips; remains `NotRun` until observed post-publication. | .github/workflows/ci.yml PR validation matrix | NotRun |
| T-230 | local | integration | post-review | automated | provider | GitHub-Actions | FR-226; AC-226.2; FR-227; AC-227.1; AC-227.2; FR-228; AC-228.2; AC-228.4 | Reject missing and contradictory reviewer evidence, including background host metadata. Preserve observed findings before finalization and prevent recovery from reviving a superseded pass. Pin the verified source and target comparison, requiring renewed unambiguous observations after a fetch URL changes. Reject a different target revision or stale specification at managed preparation and dispatch. Missing proof prevents sign-off without session context, and credited opt-out restores interactive Review. | test/auto-doc-review.test.mjs :: T-230 automatic candidate Review binds the selected reviewer and current validation; T-230 candidate comparison requires current target evidence | NotRun |
| T-231 | local | integration | post-review | automated | provider | GitHub-Actions | FR-228; AC-228.1; AC-228.2; AC-228.3; AC-228.4; AC-228.5 | Verify automatic runtime outcomes against independent candidate, artifact, instance, target and result evidence while preserving interactive recording. A denied hosted preflight leaves no operation to dispatch against an otherwise matching deployment. Exercise current, failed, blocked and stale outcomes, exact owned teardown, and prominent draft reporting including own and peer residue after opt-out. Refuse omitted and stale cleanup disclosure before managed publication; require separate exact consent for a refresh. Missing, failed, unauthorized or stale runtime evidence does not satisfy sign-off. Recorded publication reuse requires a matching current PR; closed or contradictory source evidence requires reconciliation. | test/automatic-runtime.test.mjs :: T-231 current runtime evidence and authorization for automatic PR sign-off; test/public-readiness-pr-description.test.mjs :: T-231 authorized draft descriptions publish current runtime and cleanup failures without changing human content; test/pr-publication.test.mjs :: T-32 early PR creation/reuse requires publication authority, does not grant Coding, and uncertain intent prevents duplicates; exact PR reuse selectors in Step 5 below | NotRun |
| T-232 | local | runtime | post-review | semi-automated | agent | isolated packaged CLI | FR-228; AC-228.1; AC-228.2; AC-228.4; AC-228.5 | Install the verified package in an owned disposable home. Exercise startup, recovery, readiness refusal and draft runtime reporting using the installed CLI/hooks and an isolated Git work item. Retain archive, candidate, runtime and outcome identities; verify cleanup without using the live Copilot home. | procedure: T-232 packaged CLI runtime walkthrough below | NotRun |
| T-233 | local | integration | post-review | automated | provider | GitHub-Actions | FR-222; AC-222.3; FR-224; AC-224.2; FR-227; AC-227.2; FR-229; AC-229.1; AC-229.2; AC-229.3 | Start with the complete document scope or the candidate's impacted scope. Focus subsequent passes on the current findings and fixes. A clean focus permits independent confirmation of the original scope on those exact inputs, not phase approval or candidate Review. Current Review and push require retained terminal evidence; a managed automatic push also requires active Coding authority. Restoring Coding authority or changing cycles cannot clear outstanding findings or restore stale Review. | test/auto-doc-review.test.mjs :: T-233 automatic review narrows until a clean focused pass; T-233 candidate Review lifecycle verifies retained evidence and current authority; T-233 automatic candidate push requires current delegated Coding provenance | NotRun |
| T-234 | local | integration | post-review | automated | provider | GitHub-Actions | FR-230; AC-230.1; AC-230.2; AC-230.3 | With real disposable Git worktrees, admit independent automatic writing tasks on distinct linked branches, reject the primary checkout and a second owner of one physical checkout even after a branch change, and preserve ordinary interactive use and read-only access. Refusing a binding cannot switch a branch or alter another checkout. A changed or unavailable secondary binding prevents all automatic plan writes while preserving recoverable terminal evidence, including after opt-out and while the secondary member owns a current deployment artifact. | test/auto-doc-review.test.mjs :: T-234 automatic writers use a dedicated worktree and feature branch; test/multi-repository-artifacts.test.mjs :: T-234 roots listed in Step 1 below | NotRun |
| T-235 | local | integration | post-review | automated | provider | GitHub-Actions | FR-230; AC-230.2; AC-230.4 | With real disposable worktrees and separate Copilot homes: a claim whose recorded host name changed is still renewed by the runtime that holds its instance ID, and refused to a runtime at the same path without it. Listing reports `active`, `worktree-recreated`, `worktree-removed` and `owner-missing` with the owning work item, home and next step. Releasing active work is refused with and without `abandon`, and leaves the reservation bytes unchanged. After an explicit release the same work item resumes in a recreated worktree. `abandon` is refused in automatic mode, succeeds for a person after the worktree is removed, and lets a different task use the branch. A foreign home can release only after the owning home is gone. | test/unattended-flow.test.mjs :: T-235 a reservation survives a renamed host and a person can list, release or abandon it | NotRun |
| T-236 | local | integration | post-review | automated | provider | GitHub-Actions | FR-230; AC-230.5 | A shallow clone is refused before any manifest or reservation is written, with the command that repairs it, and is admitted after that command. A Git that rejects NUL-framed worktree output lists the same worktrees and is admitted. A deep checkout inside an ignored dependency tree does not block admission, and a linked checkout in an ignored `.worktrees` directory is still refused. | test/unattended-flow.test.mjs :: T-236 unattended admission checks its prerequisites before any work starts | NotRun |
| T-237 | local | integration | post-review | automated | provider | GitHub-Actions | FR-221; AC-221.3; FR-222; AC-222.4; FR-225; AC-225.4; FR-227; AC-227.3; FR-228; AC-228.4; FR-229; AC-229.2 | Run the complete unattended path once from a single captured launch prompt: every review in its required order, a blocked review whose reason appears in status and grants nothing, a finding with focused and full confirmation, refusal to enter Coding before the holistic review, a committed candidate, local tests and candidate Review. An unchanged specification adds nothing to the candidate request; a weakened acceptance criterion that passed its document reviews is still presented with its approved and current snapshots. Registering the same bytes again cannot reopen Review, while restoring the criterion permits focus and confirmation without a code change. A blocked runtime attempt is reported, then the prompt alone authorizes the exact push and draft PR. Delegation cannot grant publication or work-item completion, and a description refresh without an atomic adapter leaves the PR unchanged. | test/unattended-flow.test.mjs :: T-237 an unattended run reaches an authorized draft from its launch prompt alone | NotRun |
| T-238 | local | integration | post-review | automated | provider | GitHub-Actions | FR-225; AC-225.5; AC-225.6; FR-228; AC-228.1; AC-228.3; AC-228.4 | From one captured launch prompt that names a DEV target, go through both test loops to a passing runtime report. A failed local test asks for a fix and refuses Review. Before candidate Review passes, DEV authorization is refused; after it, a DEV build without that authorization and a delegated DEV authorization are refused. A failed DEV test asks for a fix before the draft. The fixed candidate needs local tests, a new full Review, and new push and DEV grants, which the same prompt can give only for that reviewed candidate and unchanged terms. The second DEV test settles as `Passed`, and STAGING promotion cannot be delegated. An interactive session still needs a new user decision for each candidate. | test/unattended-flow.test.mjs :: T-238 an unattended run tests the candidate in DEV when its launch prompt authorizes that; test/unattended-flow.test.mjs :: T-238 an interactive DEV or push decision does not carry over to a new candidate | NotRun |
| T-239 | local | integration | post-review | automated | provider | GitHub-Actions | FR-227; AC-227.3; FR-229; AC-229.4; AC-229.5 | After a failed local test, change a registered design diagram and the Test Plan during Coding. The next action names the first missing document review, and candidate Review is refused even though the local tests pass. Reviewing an unchanged document, or all three before each changed document has its own full pass, is refused. A finding narrows and then repeats the full review in each scope, and a holistic finding can be fixed in another document. Recorded test results neither request nor invalidate these reviews. Only the full holistic pass opens candidate Review, which receives every change since approval. A later edit is measured from the reviewed content, survives recovery, and needs both reviews again. Specification reviewers are told to report an unregistered image that carries specification content. | test/unattended-flow.test.mjs :: T-239 a specification changed during Coding is reviewed alone and with the others before the code review | NotRun |
| T-240 | local | runtime | post-review | automated | provider | GitHub-Actions | FR-220; AC-220.1; AC-220.2; AC-220.4; FR-221; AC-221.2; AC-221.3; AC-221.4; FR-222; AC-222.1; AC-222.4; FR-224; AC-224.2; FR-225; AC-225.7; FR-227; AC-227.1; FR-228; AC-228.4; FR-232; AC-232.1; AC-232.3; AC-232.5 | Install the package in an owned Copilot home and run it inside the pinned, real Copilot CLI with the documented launch options. A script plays the model. In an unattended session the installed instructions, skills and session hook load, the shell provides the session ID, and all five reviews run as Copilot sub-agents that open the frozen snapshots, both directly and in the background. A finding needs a focused and a full review of the fix. Advancing without a full pass is refused, and a background reviewer without a verdict does not count. A failed local test keeps the code review closed until the fix passes. `sdlc test run` records the local tests and the test of the running candidate. The agent pushes the branch and opens a draft PR with the prepared description, through a local Git remote and a recording `gh`. An ordinary session prepares no autonomous review and delegates no approval. `doctor` stays clean. | test/copilot-cli/session.test.mjs :: T-240 an unattended Copilot session takes a task through all five reviews to a draft pull request; T-240 an ordinary Copilot session leaves every approval to the user; test/copilot-cli-lanes.test.mjs :: T-240 the Copilot CLI sessions run on all four lanes with a pinned version and no credentials | NotRun |
| T-241 | local | integration | post-review | automated | provider | GitHub-Actions | FR-232; AC-232.1; AC-232.2; AC-232.3; AC-232.4; AC-232.5 | Run planned commands through the platform shell in owned repositories. Unit tests run first, a shared command runs once, and the recorded outcome matches the exit code. A failure returns its output without a secret in it and holds back the tests that depend on it. A manual test, another owner or location, a missing command and a missing acceptance criterion are each returned with a reason. A changed plan, a changed candidate, a test that writes to the candidate and an unusable configuration digest are refused without a recorded result. A time limit and an interrupt stop the helper processes too, and a leftover process does not hold the run. A runtime test records the SHA-256 of the file it ran and is refused if it changed that file. | test/planned-tests.test.mjs :: T-241 planned tests run with their reviewed commands, unit tests first, and record the outcome; test/planned-tests.test.mjs :: T-241 a failed test is recorded with its output and stops the tests that depend on it; test/planned-tests.test.mjs :: T-241 a run refuses results that the reviewed plan and frozen candidate do not support; test/planned-tests.test.mjs :: T-241 a run stops its processes on a timeout or interrupt and does not wait for leftovers; test/planned-tests.test.mjs :: T-241 a post-review runtime test records the exact file that it ran | NotRun |

## Execution and evidence

**Delegated approval regressions:** `T-224` exercises start of a validation
cycle and further phase transitions after audit recovery. Valid trailers
alone do not activate authority when local provenance is absent; contradictory
startup or review records fail closed. Both state and history checks report
missing provenance as `unverified` and contradictory provenance as `violation`,
while retaining the valid committed audit record. Verify that read-only
diagnostics cannot enable inconsistent provenance to persist during recovery.
With a current Test Plan review,
missing or contradictory provenance for the recovered Requirements approval
blocks both preparing and applying the next transition. Restoring that
provenance allows the same pending decision to apply. `T-225` separately
rejects delegated preparation after uncredited startup even when a valid
review exists. Verified history remains auditable after startup changes.
An elapsed Coding grant blocks cycle creation despite
verified provenance. Bind a real additional member between preparation and
application of each delegated approval, including Test Design to Technical
Design with its two-document binding. Reject the stale approval without changing
the reviewed document identities or bytes. A scope decision advances
the policy generation and rejects a pending approval, while a fresh
preparation with the current generation can apply.

**Review callback regressions:** `T-220` covers startup opt-out under both the
session JSON and startup locks and reasoning effort in resumed context.
`T-221` also exercises a host rejection when the requested reviewer model is
the known parent session model: the one retry omits both overrides and records
the unconfirmed host default, not the rejected model. This is the exception
to explicitly passing a known parent model on fallback. A correlated
structured or native terminal response can instead confirm the host's
actual default. In multipart native collections the primary terminal header,
turn marker and verdict are separate blocks: a header reporting the rejected
model settles as `Blocked` without admitting the verdict, including when
the header contains diagnostic text. A compatible header with a diagnostic
stays unconfirmed; a valid idle header without diagnostics confirms a
different default and permits observed finalization. With no primary header
model, the verdict stays unconfirmed even when the verdict body and a
supplemental block name models.
An exact outer terminal host report naming the rejected model also blocks
the collection with either an inline verdict or a native header that does
not report a model. A correlated native completion still validates the outer
reported model when the outer transport omits its redundant status: the
rejected model is blocked and a compatible report stays unconfirmed.
Each terminal collection consumes its saved handle. Structured collection
cases carry the verdict in `message` or `summary` and the confirmed model in
the outer host envelope.
For a completed structured collection using the exact saved handle without
an echoed agent ID, reject both inline and wrapped fallback verdicts from
the previously rejected outer host model. Also reject a wrapped verdict with
that model when the outer execution status is omitted: record `Blocked` without
an observed verdict. A different compatible model still records an unconfirmed
`session-default` pass. Both consume the exact saved collection handle.
For a statusless inline structured verdict collected through the exact saved
handle without an echoed identity, validate the explicit outer model without
using it to confirm the default. The rejected model must not earn a pass.
Across both normal and failure callbacks, check that a correlated current
background rejection can schedule the one fallback, but an unattributed
collection failure or historical callback cannot.
An explicit host failure callback carrying both verdict fields and conflicting
host identity metadata cannot schedule fallback from that response. A primary
wrapped acknowledgment with a contradictory nested failure identity cannot
save a collection handle, even if its outer identity and running state match
and its decoded payload or serialized failure aliases also carry review fields.
Matching identities still save the handle without authorizing fallback.
For synchronous completion, a `message` wrapper reporting the rejected
model is blocked, while a `summary` wrapper can confirm a different host
default, including when the host carries `findingsCount` outside the verdict
wrapper. For a correlated structured synchronous completion with an
inline verdict but no echoed agent ID, reject a previously rejected model
and an explicit model that contradicts the prepared override. A compatible
inline completion remains unconfirmed; a bare reviewer-authored model
claim is ignored and an acknowledgment cannot confirm the model.
Finalization must verify the observed callback, not only the caller's
declared verdict. `T-221` rejects a CLI claim that the prepared but
undispatched fallback model ran, rejects a prepared effort-only claim, and
records an unobserved `Blocked` with unconfirmed defaults. `T-222` exercises
the same refusal when the claimed model and effort match the initial,
non-fallback plan. Replay distinguishes missing terminal model evidence
from metadata that contradicts the recorded model or reports a focused pass
for a finalized full review.
For those same cases, `status` recommends restoring reviewer evidence or
rerunning the review, not delegated approval. Restoring the exact terminal
observation restores the approval guidance.
`T-221` also verifies that after a startup change or opt-out, an exact
selected per-document review's delayed terminal failure settles as `Blocked`
without fallback. Mismatched callbacks cannot settle that attempt, and an
exact callback with a stale success cannot earn credit.
`T-222` covers malformed or missing verdicts, contradictory model or effort
metadata, native synchronous task spillover, background polling and wrapped
completion, rejection of mismatched agent IDs and missing collection handles,
bounded failure retention under both work-item and startup-lock contention,
typed model rejection and idempotent fallback recovery, late recovery
callbacks, and more than 32 distinct JSON requests with literal punctuation
through each of Bash and PowerShell. Include localized text in the PowerShell
JSON strings. Verify that the literal requests consume no unmanaged
fingerprints and that the next observed review permits delegated approval.
Keep non-ASCII shell syntax, smart quote and line separator literals,
argument adjacency and `.cmd` launchers outside this managed inline form.
JSON escapes remain usable with a launcher that preserves native arguments.
`T-223` verifies that recovery guidance and decision preparation both honor a
newer open Technical Design review after an earlier holistic pass. It also
checks the emitted holistic prompt requests requirements-to-test-to-design
traceability and coherence. A working-copy edit after preparation cannot
change the dispatched snapshot bytes; while the edit is still present,
finalization rejects the otherwise passing verdict. A delayed callback for
a superseded holistic attempt cannot record a verdict. On identical inputs,
a malformed callback finalized as `Blocked` and a separate observed
`ChangesRequired` verdict each supersede a clean full pass and deny fresh
Coding approval even after the negative verdict is finalized. The large fixture
checks 21 snapshot locators and digests across two repositories, with a third
bound member that has no artifacts, before preparing Coding approval.
`T-222` adds a member after per-document preparation with all 23 artifacts
unchanged; the observed pass cannot finalize on the old membership.
New holistic entry and delegated approvals reject unobserved full passes;
replay of valid historical decisions remains supported (`T-223`, `T-224`). `T-230`
checks that code review references frozen copies of all three specifications.
It verifies the Test Plan snapshot for both inline and catalog-backed cycles,
including that an intervening working copy edit cannot alter the catalog-backed
review input. A structured terminal background response cannot combine a
passing verdict with contradictory outer reviewer metadata, including
verdicts wrapped in `message` or `summary` or a verdict assembled from
outer status and inner findings. Metadata inside a direct reviewer-authored
verdict is not host evidence. A rejection of the wrong reviewer configuration
cannot trigger fallback (`T-221`, `T-230`), including a synchronous rejection
without a background agent ID (`T-230`). `T-230` checks nested structured
metadata in `error`, `toolError`, and `reason` on both the normal result
and failure callbacks before rejection text can trigger fallback. A failure
callback reporting completion or continued execution cannot trigger fallback,
including an unwrapped outer completed status with verdict fields.
The matching failure still permits fallback, regardless of metadata claimed
in a reviewer-authored verdict. Contradictory supplemental metadata vetoes
clean collection even on a normal callback, without invalidating the prepared
attempt or consuming its saved handle; a subsequent valid collection still
succeeds. Statusless alternate metadata cannot hide a wrong collection
identity or a mismatched model on rejection, and a failed status in one
supplemental multipart text block vetoes a clean primary result. A matching
alternate identity with a contradictory nested `toolError` still vetoes
collection and preserves the exact handle, including when that metadata is
on a supplemental text block object rather than encoded in its text. A
conflicting transport identity on such an object still vetoes collection
when the object also carries a verdict field such as `findingsCount`. In
contrast, a wrong model in the primary native header settles the current
review as `Blocked` and removes its handle even when the header, turn marker
and verdict occupy separate blocks and a supplemental copy repeats the
wrong model. If the copy instead names a different agent, or repeats the
wrong model but contradicts the primary effort on an effort-only fallback
that omitted the override, the collection remains prepared and retains the
handle for an exact response.
An alternate native clean result cannot replace the primary
`Blocked` verdict with findings, and an alternate native failure cannot
authorize fallback or settle an attempt. A primary timeout in a serialized
result or nested failure alias settles as `Blocked` even if an alternate text
field reports a matching model rejection. The result is still `Blocked`
when the serialized timeout is one block of a multipart response.
Contradictory nested alternate
metadata instead leaves the attempt prepared. A failure status reported only
in an alternate wrapper cannot admit a clean collection or save a statusless
acknowledgment's handle.
After a startup change and recovery, `T-230` verifies that the delayed
terminal failure of the exact selected candidate reviewer settles as
`Blocked`, without fallback or restoration of the older passing review.
For both already saved and late background handles, it accepts only an
exact terminal host failure after startup changes, not a stale success,
still-running status, mismatched metadata, or an unattributed collection error.
Statusless late acknowledgments with contradictory metadata, including in
wrapped acknowledgment JSON, cannot save a handle. Native terminal headers
validate explicit identity, model, and effort in any supported order, without
requiring a turn count. Duplicate, invalid, or mismatched header values
cannot settle the attempt; an exact header can, without deriving host
identity from the verdict body. Disagreement between the native prefix,
header status, and host wrapper cannot admit a pass or settle a delayed
failure. Consistent aliases, such as `cancelled` and `error`, can settle
the same failed execution.
It also verifies that a previously observed, unfinalized clean candidate
verdict cannot be finalized after a startup change. A new review can replace
it under the active generation on unchanged inputs; the old pass stays
withheld until the replacement actually qualifies.
The separate `T-233 candidate Review lifecycle verifies retained evidence and
current authority` root removes or contradicts the retained terminal
observation for a finalized pass in an owned fixture: status and dependent
push must both withhold Review credit. An active Coding grant restricted to
the exact current cycle permits Review preparation and finalization, not
another cycle.
`T-233 automatic candidate push requires current delegated Coding provenance`
removes the delegated Coding approval's retained snapshot manifest in an
owned fixture. With the same qualifying Review and exact push consent,
preparation and dispatch both refuse the push. Restore the manifest to
verify the same prepared operation can be marked dispatching. No remote is called.
`T-233 resume defers validation restart until Coding is active` returns to
Technical Design by override and re-registers an edited design. Resume clears
the recovery barrier without starting a validation cycle in Technical Design.
After returning to active Coding, resume starts a fresh cycle with reset results.
`T-230` also checks that a candidate request pins the comparison base and
includes earlier feature commits and effective working changes. The prepared
scope directs review of changed code and tests and affected unchanged
behavior only, not an unrelated code audit. For an authorized fork PR targeting
a non-default branch, it verifies the hosted target is used and absence of
its local tracking ref blocks preparation rather than silently using the
default. It also adopts a verified active fork PR, checks that the observed
target works without a publication grant, and rejects a later fetch URL
mismatch instead of defaulting. Verify that a tracking ref pointing to a
different commit from the observed target cannot prepare Review, and that
the exact target commit and merge base are used after the local ref is
corrected. A changed target revision invalidates an earlier comparison even
when the merge base is unchanged. A cached remote `HEAD` cannot supply a
default for a changed fetch URL without current hosted evidence or explicit
configuration. An independently verified fork with equal source and target
branch names is valid; a same-repository self-comparison does not qualify.
After migrating the fetch URL for the same hosted PR, stale URL evidence
alone still blocks Review. Fresh Git and provider evidence for that exact
hosted PR allows a new Review, without silently ignoring ambiguous
observations or a different hosted PR. Relocate the bound checkout with an
active non-default PR target. Refuse the default-branch fallback while the
current active observation names the former checkout, and use the hosted
target after verifying the relocated binding. Bind a URL-only fork to
its exact verified PR observation rather than carrying Review to a different
observation at that URL.
`T-225` checks that
automatic startup does not permit delegated advancement without a full pass
and that a separately captured, explicit human approval advances the
current phase without inventing review credit. `T-233`
also checks recovery guidance after a focused pass in each scope. These
remain PR-only cases.

1. **Test classification, host capabilities, and `validationDeclarations` (`.github/testing-policy.md`, `docs/contributing/README.md`):**
   - `test/auto-doc-review.unit.test.mjs` (`T-220`–`T-221`) and
     `test/auto-doc-review.test.mjs` (`T-222`–`T-226`, `T-230`, `T-233`, `T-234`) and
     `test/unattended-flow.test.mjs` (`T-235`–`T-239`) are classified as
     **PR-only default** (run locally via targeted commands during development
     and included automatically in full/PR runs; never expand the 27-assertion
     `test:critical` budget). Separating the two unit roots into
     `*.unit.test.mjs` ensures the hosted shard planner assigns `T-220` and
     `T-221` to `required-units` on all four platforms.
   - All three test files declare strict-JSON `validationDeclarations`
     (`schemaVersion: 1`, four-platform `applicability` across `linux-x64`,
     `windows-x64`, `macos-arm64`, `macos-x64`, `plannedCases` mapping
     `T-220..T-226`, `T-230`, and `T-233..T-239` to exact root test names, and
     process-isolated root groups).
   - `T-235`–`T-239` are PR-only across all four native lanes, with Node and
     Git. Each root owns its repositories, worktrees and Copilot homes. `T-236`
     substitutes a local Git wrapper on its own `PATH` to reject the newer output
     framing. Windows cannot launch that wrapper through `execFile`, so it
     compares both framings from the installed Git there.
     `T-237`–`T-239` supply controlled reviewer results, and `T-238` a
     controlled DEV provider. They prove the framework's
     order, evidence and authority rules, not the judgment of a live reviewer or
     the behavior of a live Copilot session.
   - `T-240` runs in a live Copilot CLI, in the `Copilot CLI` workflow on all four
     platforms. It is an independent project, `test/copilot-cli`, because it needs
     npm registry access for the integrity-pinned Copilot CLI. A script plays the
     model, so it uses no model, subscription, secret or paid service, and it
     says nothing about the judgment of a real model. Git pushes to a local bare
     repository, and a stand-in for `gh` writes down the PR that it was asked to
     open. Nothing is sent to a Git host.
     `test/copilot-cli-lanes.test.mjs` runs in the shared lanes and protects the
     workflow's platforms, its pinned versions and the absence of credentials.
   - `T-241` is PR-only across all four native lanes, with Node and Git. Each root
     owns its repository and Copilot home, and stops every process it starts.
     Windows cannot deliver a termination signal to another process, so the
     interrupt is checked on the other platforms.
   - **Host capability prerequisites (evaluated independently):** Node >= 22
     and Git are required for the Node-only local gate. Native directory-symlink
     privileges are required for `T-23` in the mandatory 27-assertion
     `test:critical` gate (Step 2) and for symlink-dependent regression cases
     (`T-23`, `T-42`, `T-46`) in Step 4; the complete 27-assertion
     `test:critical` gate must pass on a symlink-capable host before `T-228`
     without weakening its selection. Independently,
     `test/public-readiness-inventory.test.mjs` requires >=7 scheduler slots
     (does not require npm), while `npm run package:artifact` / `verify:package`
     require an npm-capable host (do not require >=7 scheduler slots; note that
     `.github/workflows/ci.yml` executes `buildPackage()`/`verifyPackage()`
     assertions directly rather than those npm scripts). A check without
     applicable passing or failing evidence remains `NotRun` locally,
     whether a prerequisite is absent or an optional check was not selected.
     Missing evidence does not waive a required check or a hosted obligation.
   - Process-isolated root tests with owned temporary Copilot homes and Git
     fixtures; no shared mutable globals, no network, no credentials; every
     fixture is removed in `finally`.
   - `T-234` is PR-only across all four native lanes, with Node and Git. One
     isolated root owns the fixture repositories, worktrees and runtime homes.
     Admission attempts exercise both the shared runtime registry and the
     Git common-directory lock across separate homes. No runner capacity
     beyond the root slot is required.
     Distinct writers must both succeed; a simultaneous race for one checkout
     must yield one owner and no loser manifest. Reject nested checkouts
     within and across repositories, including separate members and tasks.
     Reject otherwise unreserved linked checkouts on a configured or known
     default branch, with a detached HEAD, or sharing a branch. Verify each
     refusal creates no manifest and leaves the recorded Git worktree topology
     intact in `linked checkouts reject configured and known default branches
     and duplicated branch checkouts`. Attempt duplicate-branch
     initialization before any reservation of that branch and verify
     recovery also refuses duplication after the legitimate owner is bound.
     A forced branch change must not permit taking either
     the original checkout or its reserved feature branch. Verify the peer
     worktree's branch, index and file bytes are unchanged.
     Move the owned link, switch its branch and create a different link at
     the original path and branch; recovery must refuse renewal and retain
     the original claim. Explicitly map the same physical link to its new
     path and verify recovery succeeds. An explicit mapping to a distinct Git
     checkout cannot transfer that reservation, even on the same branch.
     Also remove and recreate a linked checkout at the same path and branch
     with the same Git administrative
     directory pathname; it cannot renew the original reservation.
     Repeat with both the secondary repository and its linked checkout
     recreated at their original paths and ref, without the original shared
     reservation or instance marker. Do not create a new claim or renew the
     previous one for the replacement.
     A managed interactive session in another home must not acquire or
     mutate a checkout with an active automatic reservation, directly or
     through a nested repository; unreserved interactive operation remains valid.
     When a different automatically reserved worktree occupies the former
     path of an interactive secondary, preflight the live binding before
     writing either Test Plan. Verify both plans and readiness stay unchanged
     until the original binding is restored.
     Reject synchronization if any actual Test Plan destination, including
     an authorized external locator, is now inside another task's reservation.
     Repeat when a separate checkout of the same repository attaches the
     foreign owner's still-reserved branch after that owner switches branches.
     Both plans remain unchanged and retained results stay pending. Detaching
     the destination allows synchronization without replay or changing the
     reservation. Also place the external plan in a nested Git repository
     inside a primary checkout on the foreign reserved branch. The enclosing
     branch still blocks synchronization and leaves both plans unchanged.
     Prevent a newly admitted automatic writer from overtaking a checked
     interactive initialization, member binding, registration or plan write
     through shared locking. Treat the coordinator manifest as a write
     destination too: reject it when a nested coordinator would write inside
     another task's reserved enclosing checkout or branch.
     Relocate the unreserved interactive coordinator and two secondaries
     before explicitly remapping each, coordinator first. A live mismatched
     member still blocks remapping, and an unresolved secondary blocks artifact
     registration and resume until every binding is restored. Verify that an
     interactive remap and another home's automatic admission serialize across
     the coordinator reservation while an unrelated secondary remains absent.
     Pause the remap before manifest replacement, observe the contender wait
     at the shared lock, then verify it sees the persisted manifest and binding.
     Interrupt admission after reserving both keys but before manifest
     creation; deny claimants from both homes and retry with the original
     owner. Verify across homes that an identical work-item ID is not
     ownership, nested linked checkouts cannot admit overlapping writers,
     changing branches releases neither reservation, and an unavailable owner's
     ledger prevents handoff until completion can actually be verified.
     Under `T-234 automatic writers use a dedicated worktree and feature branch`,
     `interactive init and member binding serialize manifest writes with cross-home admission`
     verifies that automatic admission cannot overtake interactive
     initialization or ordinary binding before the manifest, local binding
     and registry are persisted.
     `interactive coordinator relocation respects the enclosing primary's reserved branch`
     verifies that a nested coordinator cannot remap into an enclosing
     primary on a foreign reserved branch and leaves the manifest, local
     binding and registry unchanged.
     Exercise automatic Test Plan synchronization with two bound worktrees.
     After the secondary checkout switches branches, retain the terminal
     evidence and pending synchronization without editing either plan. Restore
     the original ownership and branch, then verify the pending statuses can
     synchronize. Repeat after a credited opt-out to verify retained
     reservations; keep the ordinary interactive synchronization behavior.
     Repeat with a current deployment artifact bound to the switched member.
     Verify that terminal outcome recording does not depend on that
     checkout's live identity, that stale readiness and plan writes are
     withheld, and that restoring the binding recovers the retained results
     without replaying the callback or rerunning the test.
     Repeat when the artifact-owning secondary checkout is moved away before
     result recording, moves away during independent result verification,
     switches branches during verification, or relocates between the
     repository-path and branch-binding Git probes. Include a former path
     containing a directory without its linked Git marker, both before
     recording and during verification. In each case,
     retain the verified terminal proof and pending synchronization without
     current readiness or plan writes. While the moved original still holds
     its instance marker, attach a replacement at its old path on the same
     branch and commit. Verify read-only projection does not restore current
     deployment or test evidence and neither plan changes. Restore the
     secondary, then replace the reserved coordinator at the same path,
     branch and commit with the same manifest. Even though only the secondary
     owns the artifact, verify that the coordinator replacement blocks
     hosted projection and leaves both plans unchanged. If the final
     post-verification Git probe first detects a coordinator instance
     refusal, leave the operation dispatching for reconciliation without
     writing either plan. Also refuse terminal local test recording when
     the reserved coordinator instance changes, without requiring any hosted
     artifact or writing a plan. Restore the original checkout and reconcile
     the still-dispatching operation without launching another test.
     At the same probe, a secondary instance refusal retains verified
     terminal proof and pending synchronization without writing either plan.
     Keep unverified outcomes rejected. For a retained secondary result,
     restore current evidence and plan synchronization only when the matching
     checkout is available again, without replaying the result or test.

     The exact `test/auto-doc-review.test.mjs` roots for `T-234` are:
     - `T-234 automatic writers use a dedicated worktree and feature branch`
     - `T-234 indexed automatic secondary cannot renew without its repository reservation`
     - `T-234 interactive remaps recover moved members coordinator first`

     The exact `test/multi-repository-artifacts.test.mjs` roots for `T-234` are:
     - `T-234 delayed terminal evidence cannot update any Test Plan after a member switches branches`
     - `T-234 Test Plan synchronization enforces reservations after an automatic task opts out`
     - `T-234 interactive Test Plan synchronization rejects a reserved replacement secondary checkout`
     - `T-234 external Test Plan synchronization preflights foreign enclosing reservations`
     - `T-234 external Test Plan synchronization respects a foreign reserved branch`
     - `T-234 artifact manifest writes serialize with cross-home admission`
     - `T-234 external Test Plan writes serialize with cross-home admission`
     - `T-234 delayed hosted test evidence survives a switched artifact-owning member`
     - `T-234 delayed hosted test evidence survives a moved artifact-owning worktree`
     - `T-234 delayed hosted test evidence survives an empty former worktree path`
     - `T-234 verified hosted test evidence survives a worktree switch during result verification`
     - `T-234 verified hosted test evidence survives a worktree move during result verification`
     - `T-234 verified hosted test evidence survives an empty former worktree path during result verification`
     - `T-234 verified hosted test evidence survives relocation between Git binding probes`
     - `T-234 late coordinator instance refusal aborts verified terminal result recording`
     - `T-234 late secondary instance refusal retains verified terminal evidence`
     - `T-234 replaced coordinator cannot record a completed local test`
2. **Pre-review local validation sequence (strictly unit-first, without duplicating the canonical unit stage):**
   After an implementation, test or configuration change, run Steps 1 and 2 on
   the current frozen candidate. For a documentation-only change, keep feature
   unit evidence only if its tested inputs and prerequisites still match; run
   Step 2 when the finite gate's captured source or specification differs.
   Steps 3 through 5a list relevant PR coverage and optional local targets:
   select only changed or invalidated behavior that needs fresh local proof
   and leave the complete applicable matrix to T-229. Preserve earlier reports
   unchanged; reuse a pass only where the tested behavior, dependencies,
   fixture, specification, configuration, environment and checkpoint still
   apply. The package checks in Step 5b verify the exact artifact for T-232.
   - **Step 1 (feature unit roots first — applicable passing evidence required before any integration root starts):**
     `node scripts/test-runner.mjs targeted test/auto-doc-review.unit.test.mjs`
   - **Step 2 (default local gate — executes the 16 canonical unit assertions first, then 11 risk roots including symlink-dependent `T-23`, plus static checks; requires native directory-symlink capability and must pass in full on a capable host before `T-228` without weakening the 27-assertion critical profile):**
     `node scripts/test-runner.mjs critical` then `node scripts/check.mjs`
     (or `npm run test:critical` and `npm run check` on npm-capable hosts).
   - **Step 3 (PR-only feature integration & contract roots; optionally narrow locally):**
     `node scripts/test-runner.mjs targeted test/auto-doc-review.test.mjs test/automatic-runtime.test.mjs test/public-readiness-pr-description.test.mjs test/multi-repository-artifacts.test.mjs test/pr-publication.test.mjs test/pr-fork-identity.test.mjs`
   - **Step 4 (PR-only interactive/install/`doctor` regressions; optionally narrow locally):**
     On symlink-capable hosts:
     `node scripts/test-runner.mjs targeted test/workflow.test.mjs test/decisions.test.mjs test/instructions.test.mjs test/cli-install.test.mjs`
     On Windows hosts without symlink privileges, run the portable selection
     (excluding symlink-dependent `T-23`/`T-42`/`T-46`, keeping them `NotRun`
     locally for capable hosted runners in `T-229`).
     In `test/cli-install.test.mjs`, `T-227 invalid inline review input is rejected before CLI dispatch`
     verifies that an unsupported or conflicting `--input-json` is refused
     before opening a Store or executing maintenance, even with a purge flag.
     On native Windows and macOS, `test/standalone-runtime.unit.test.mjs ::
     standalone activation reuses the current dispatcher while freshly verifying the exact activated version`
     also rejects inline review input before standalone channel activation.
     An existing launcher and version remain unchanged for invalid updates,
     including `--channel-only`.
   - **Step 5a (optional local inventory verification — requires >=7 scheduler slots, independent of npm; `NotRun` if not selected and no applicable evidence):**
     `node scripts/test-runner.mjs targeted test/public-readiness-inventory.test.mjs`
   - **Step 5b (npm packaging script verification — requires npm; evaluated independently of scheduler slots, `NotRun` only if npm is unavailable locally):**
     `npm run package:artifact` and `npm run verify:package`.
3. **Candidate Review (`T-228`):**
   - Freeze the validated candidate. In interactive mode the **user** invokes
     built-in Copilot CLI `/review` and provides receipt-bound `review-result`
     confirmation. Automatic mode instead uses the observed independent
     candidate Review covered by `T-230`.
   - Any fix restarts the local unit-first pre-review validation sequence and
     current-mode candidate Review.
4. **Post-review PR CI coverage (`T-229`):**
   - After authorized PR publication, observe the full cross-platform PR matrix
     (`T-229`) across Linux, Windows, and macOS before marking `T-229` `Passed`.
5. **Evidence rules:**
   - Keep statuses strictly `NotRun`, `Passed`, or `Failed`.
   - Record exact commands, exit codes, pass/fail/skip counts, and commit/tree
     identities after actual execution; never infer passes from declarations.
   - `T-231` rejects runtime execution preceding the current qualifying
     candidate Review, including execution after only a clean focused pass. It verifies
     that automatic sign-off rejects a missing or
     superseded report, a blocked attempt or unresolved cleanup even with
     passing runtime evidence. Verify that review supersession invalidates a
     draft report and that a report from before Review cannot qualify, even
     when the report says testing was blocked or failed. A current post-Review
     blocked or failed attempt can still be included in the authorized draft.
     Exercise sign-off with two observed PRs that point at the same source
     commit but have different source branches and target comparisons. A clean
     review for the bound branch and matching hosted target cannot qualify the
     other PR. The matching branch, hosted repository, target ref, and exact
     target commit are independently required even with passing runtime evidence
     and provider checks.
     Preserve a pre-publication review when the first observed PR matches
     the independently verified source repository and target comparison.
     Then close it and
     observe a replacement from another source fork with the same source
     branch name and commit and the same hosted target. Verify that the old
     Review does not qualify the replacement. Repeat with the same source URL
     but a contradictory verified provider source repository identity.
     Repeat a recorded publication request with the same active matching PR
     to verify legitimate reuse. Then close it or change its verified source
     repository and verify the repeat requires reconciliation rather than
     reusing a stale record or preparing another create.
     Refresh the report and body after the original PR closes; reconciliation
     must still precede any create. Repeat after a recorded update at a
     later source revision than the original create, checking that a
     refreshed create at the updated revision cannot reach the provider.
     Repeat after relocating the same member's checkout and refreshing the
     binding: the closed PR still requires reconciliation at preparation and
     before dispatch. An active PR can still be reused with fresh matching
     provider proof and current authorization for the relocated checkout.
     Exercise that reuse with an earlier observation from a different
     connection and verify that the connection used for publication still
     determines target continuity. Verify the same intent is reused without
     another provider write and both duplicate-create guards still hold.
     For a current automatic draft, reject
     reuse without a qualifying current report or matching verified owned
     disclosure. An update to correct the disclosure needs separate exact
     consent. Refuse automatic non-early publication if the target revision
     differs from the reviewed comparison at preparation or dispatch.
     Repeat with the independent source and PR observations both refreshed
     to the same different fork identity at the original URL. Verify they
     do not replace the intent's original source identity. For a URL-only
     fork with agreeing evidence from two members, verify a newer proof
     qualifies even when the first member's observation predates the PR.
     Verify that a recorded description publication with an exact active PR
     remains reusable after normal session-stop archival of its operation
     proof, with no duplicate write.
     Interrupt descriptionless draft creation after independently verified
     completion but before the intent is adopted. Cover an early draft with
     an explicit source revision and interactive drafts with an omitted or
     explicitly null revision that is inferred and pinned in the verified
     operation outcome. While the PR is
     active, reuse it. After closure, a separately authorized create with a
     description requires reconciliation; a duplicate dispatch remains blocked
     after archival. The exact `test/pr-publication.test.mjs` roots are
     `T-32 completed descriptionless draft creation blocks duplicate publication before adoption`,
     `T-32 completed interactive draft with an inferred source revision blocks duplicate publication`,
     and `T-32 completed interactive draft with an explicit null source revision blocks duplicate publication`.
     Interrupt an authorized update after the independently verified result
     persists but before the intent is marked recorded. A prepared intent
     alone earns no publication credit. With exact terminal proof, reuse the
     same verified active PR; after closing it, require reconciliation at
     preparation, and reject duplicate-create dispatch after archival.
     Refreshing the report or body does not clear the verified result.
     These PR reuse regressions run in `test/pr-fork-identity.test.mjs`
     (`T-103 equal branch refs require a distinct verified fork, never URL similarity or legacy identity`;
     `T-231 URL-only fork reuse uses the newest agreeing source observation across members`)
     and `test/public-readiness-pr-description.test.mjs`
     (`T-PRD084 lost create and update responses require read-only causal reconciliation and never duplicate provider writes`;
     `T-PRD084 installed authorized create and refreshed update preserve unrelated description, canonical history and consumer policy`).
     Exercise sign-off through another member while cleanup remains unresolved,
     and verify that only the originating member can resolve its current report.
     The draft section discloses another member's residue separately. A
     change in outstanding peer cleanup invalidates the prior description
     binding without preventing a newly authorized, accurate draft.
     Before a runtime creates resources, persist `Preparing` with unresolved
     cleanup. Simulate stopping after an actual resource is created but before
     the first outcome report. Recover the obligation in a fresh CLI process,
     reject the preparation as a draft result, and reject an unlinked blocked
     report or another preparation while setup is unresolved. Record an actual
     failed teardown linked to the preparation and verify that the outcome
     qualifies for draft reporting. Start a separate retry only after that
     outcome is recorded, and verify settling its own
     successful cleanup leaves the original failure reason and reference
     in the draft and sign-off blocked. Reject stale settlement, and clear
     the original obligation only after verifying removal.
     Settle an earlier candidate's exact pending preparation only after
     a new candidate passes qualifying candidate Review. The terminal diagnostic
     retains the preparation source and cycle without Review or runtime
     credit, and its ID cannot prepare the new draft. A separate blocker
     for the new candidate can prepare its draft and still discloses the
     earlier failed teardown and retained cleanup references.
     Under the same source, cycle and Review, settle a newly prepared retry
     without executing it. Verify that an earlier pass cannot credit the
     retry or a subsequent report refresh, including a refresh while an
     assurance recheck temporarily suspends the same Review. In the same
     cycle, record a diagnostic for a different revision with identical
     content, restore the reviewed revision, and verify the earlier execution
     still cannot qualify. A real execution starting after the next
     preparation can qualify.
     With passing provider checks, credit startup opt-out and start an
     interactive cycle. Verify existing own and peer residue still blocks
     sign-off without introducing automatic runtime-evidence requirements.
     Reject cleanup-only resolution by a different member; verified removal
     allows the original owner to clear the obligation without recording
     new runtime or Review credit.
     A later `NotNeeded` or independently successful
     cleanup of other resources cannot clear earlier residue. Follow retained
     cleanup across unsuccessful/denied teardown and candidate changes; only
     the owner's current attestation covering all outstanding cleanup may
     clear it. The provider-adapter regression in
     `test/public-readiness-pr-description.test.mjs` exercises exact runtime
     report selection, stale reports, provider promotion between preparation
     and dispatch, including promotion after the exact provider read without
     changing the body or version, and both preserving and removing a historical section
     without changing unrelated description text or assuming promotion authority.
     The adjacent direct managed update regression verifies the shared
     preparation and claim reject absent, disabled or unpinned atomic
     draft-state capability, and that neither marking nor a legacy hook can
     bypass the claim. Creation and a separately authorized promoted
     description update still work with their applicable conditions.
     After credited opt-out and a new interactive cycle, prepare a draft
     without a runtime report ID or new runtime/Review evidence. Verify the
     CLI discloses both owners, statuses and exact outstanding references
     without exposing peer diagnostics. An existing draft with missing or
     stale trusted description evidence cannot receive reuse credit. Verify a
     matching disclosure can be reused and fixing a stale one requires
     separate update consent. Cover recorded and previously unrecorded drafts,
     then confirm ordinary reuse still works when cleanup is resolved.
     With three distinct unresolved
     teardowns in each member, show the current peer reference first and
     count exactly one omitted obligation per member. The digest binds each
     owner, status and reference exactly once, including omitted entries.
     Refuse a managed draft omitting the disclosure even with publication
     consent. Refuse stale operation preparation, dispatch marking and
     atomic claiming after the peer
     verifies removal of all its obligations without changing the publishing
     member's cleanup chain. Confirm no provider write occurs for the stale
     body, then publish a freshly rendered description with separate exact
     consent. Once both owners resolve their obligations, normal interactive
     description preparation remains unchanged. This reuses the existing
     PR-only four-platform `T-231` provider fixture and does not change
     the finite critical budget.
   - `T-233` rejects missing or contradictory observed breadth, including an
     intact request with narrower instructions appended. It retains a
     complete current finding list, keeps quoted control markers in its JSON
     data from interfering with exact focused dispatch, and blocks on a missing
     or altered observation. Credential-like, oversized or incomplete
     details are redacted, shortened or counted as omitted; the focused
     request then covers the complete initial scope. A clean focused
     verdict is never full Review credit. For both per-document and holistic
     specification reviews, a positive-count `Blocked` callback preserves the
     exact findings across finalization and recovery, including after a
     specification edit. The holistic case edits Technical Design after
     observing `Blocked` and prepares focus without a redundant per-document
     pass. Missing or substituted observations prevent focused dispatch, and
     findings reported without details are never treated as resolved. An intervening zero-finding `Blocked` preserves the
     original focus. Neither a blocked verdict nor a clean focused verdict
     grants delegated approval; a new full pass is required. Startup changes
     preserve observed candidate findings (including a `Blocked` verdict with
     findings) and the required focus when replacing an unfinalized clean pass,
     even when only the startup generation changed and the digest is the same.
     Observed `Blocked` candidate findings stay binding whether the verdict is
     finalized or not. A configuration-only cycle cannot clear the obligation,
     including after an explicit restoration of Coding authority in the same
     phase.
     After a code change and unit-first validation, missing or substituted
     finding evidence blocks focus rather than restarting the applicable
     review scope. An intervening no-findings `Blocked` retry preserves the
     earlier focus. With the sequence ledger missing and the original
     findings archived, retain the obligation through the exact finding
     reference or refuse preparation; never restart the broader review.
     With the entire ledger removed after a clean focused review, change its
     specification inputs and recover. The replacement stays focused on the
     retained findings and advances both attempt and finalization sequences.
     The stale pass cannot qualify for confirmation or delegated approval.
     Also lose the ledger after recovery has already archived the stale focus,
     then repeat with just the review-loop map missing and the sequence
     counters intact. The archived obligation cannot be reset to a new broad
     review or used to reuse sequences.
     With a candidate's entire ledger removed, restore Coding and archive
     the unfinalized focus. Its replacement also advances the attempt
     sequence and cannot grant Review credit on its own.
     A candidate scope supplied through a `doc-review prepare` flag must not
     create or supersede a candidate attempt. The exact added roots in
     `test/auto-doc-review.test.mjs` are `T-233 missing review-loop ledger preserves archived unresolved findings`,
     `T-233 lost sequence ledger preserves Review ordering after stale focus is archived`
     and `T-230 CLI separates document scope flags from candidate Review`. The
     lost-ledger candidate case extends `T-233 candidate Review lifecycle verifies retained evidence and current authority`.
     After clean focus, candidate recovery and the prepared
     confirmation prompt direct a fresh impacted-scope review on the same
     frozen inputs, while specification confirmation retains its complete
     document scope.

### T-232 packaged CLI runtime walkthrough

1. Freeze the source and run the applicable local pre-review checkpoint and
   independent candidate Review. Build and verify the installable package;
   retain the source identity and archive SHA-256.
   Select the local installed-CLI scenario defined by this Test Plan, not an
   arbitrary live environment. Before setup or test dispatch verify that the
   exact package, supported Node/Git and the owned isolated location are
   available and that execution and cleanup are authorized there. If preflight
   fails, record the exact reason and do not start the test or its setup.
   The automated denied-preflight case is `test/automatic-runtime.test.mjs ::
   T-231 hosted preflight refuses a revoked runtime grant`. After revocation,
   preparing the hosted test must fail before dispatch and leave no operation
   to launch, despite a matching current deployment.
2. Before extraction, installation or worktree provisioning, persist an outer
   `Preparing`/`Unverified` cleanup record outside the disposable fixture.
   Link it to the delivery work item and exact candidate, and retain the
   owned directory, ownership marker, runner and teardown procedure. Use the
   delivery runtime report when eligible; otherwise retain an external
   execution record for the work item without managed lifecycle credit.
   Recover this obligation first if setup is interrupted. Extract the exact
   archive into the recorded uniquely owned local directory. Use its
   CLI to install into an isolated Copilot home and run installed `doctor`.
   Use a separate disposable Git work item in a linked feature worktree, never
   the contributor's live home or checkout. The inner fixture report in
   step 4 does not replace or settle the outer cleanup record.
3. Invoke the installed startup adapter with both opted-in and ordinary host
   startup settings. Exercise the installed candidate review entry point and
   sign-off on that work item: opted-in recovery exposes the correct mode,
   missing observed review/runtime proof cannot pass, and an ordinary session
   is not granted automatic authority. Do not publish, claim sign-off, or touch
   a provider in this walkthrough.
4. Using the isolated work item's exact prepared request, inject a controlled
   fixture reviewer result via the installed adapter to establish the
   post-Review precondition. This is not an independent review of the real
   delivery candidate. Verify a blocked attempt can be rendered after that
   fixture Review, with a specific reason, separate cleanup status, and
   unchanged unrelated description text. Persist a preparation record with an
   unresolved cleanup reference before setup. Then execute a representative
   installed command against the package's running CLI, capture its timing, instance,
   artifact digest and semantic outcome, and admit that execution through
   the installed evidence path. Tear down and verify the exact test-owned
   resource and settle the preparation before preparing the draft description.
   Confirm that a verified runtime pass and verified cleanup are reported
   separately, without
   claiming provider sign-off or publication.
5. Record the package SHA-256, exact source, installed runtime location/instance,
   commands and observed outcomes. Run teardown even if an earlier step fails:
   reconcile the owned processes, remove only the owned temporary resources,
   and verify they are gone. Settle the outer record only with the observed
   teardown outcome; keep unresolved cleanup visible after interruption or
   failed verification. Retain the prepared description digest
   and rendering observations; provider submission is a separate authorized action.
