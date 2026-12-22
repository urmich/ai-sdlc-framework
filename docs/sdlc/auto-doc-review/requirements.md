# Requirements: Autonomous startup-driven document review and approval

Status: Draft for Requirements review and Test Design approval.

## Overview

Today, AI SDLC Framework pauses at each specification phase
(**Requirements → Test Plan → Technical Design → Coding**) to wait for an
explicit human approval prompt (`userPromptSubmitted` or `ask_user` receipt).
When an autonomous agent runs unattended—where there is no human at the
terminal to review each document and type approval prompts—the framework still
needs to provide its structured thinking guardrails without stalling on human
input.

This feature introduces an opt-in, startup-configured **autonomous document
review and approval mode** controlled via environment variables at Copilot CLI
startup. When enabled, the agent drives creation of each specification document,
critically reviews each document using a dedicated review subagent configured
with the user's chosen model and reasoning effort (falling back to the session
model if a parameter is invalid, unavailable, or unsupported), fixes all
findings in a loop until clean, performs a final holistic cross-document review
across all three documents together until clean, and then proceeds seamlessly
into Coding.

This capability defines a narrow, opt-in delegated exception to core `FR-003`
(user-only phase advancement) strictly for the three specification-phase
transitions (`requirements → test-design`, `test-design → technical-design`,
and `technical-design → coding`) when automatic mode is enabled at host
startup. Automatic mode also requires artifact-appropriate review, independent
candidate code review, and runtime evidence before the agent can sign off a PR.
It does not grant external permissions or change the interactive path.

## FR-220: Startup environment-variable signal for autonomous document review

Allow the user (or launcher) to opt into autonomous document review and
approval at Copilot CLI startup using standard environment variables, while
preserving existing interactive human-approval behavior by default.

**Definition of Done**

- AC-220.1: Three startup environment variables are defined and recognized by
  the framework: `SDLC_AUTO_DOC_REVIEW` (enables autonomous document review
  mode when set to a truthy value `1`, `true`, `yes`, or `on`, case-insensitive;
  unset, empty, falsy values `0`, `false`, `no`, or `off`, and unrecognized
  values safely keep standard interactive human-approval mode unchanged and
  ignore reviewer model/effort variables), `SDLC_DOC_REVIEW_MODEL` (optional
  reviewer model identifier to pass to the dedicated review subagent), and
  `SDLC_DOC_REVIEW_REASONING_EFFORT` (optional reviewer reasoning effort level
  to pass to the dedicated review subagent).
- AC-220.2: On host `sessionStart` (both initial `startup` and host `resume`),
  the framework hook reads these environment variables, persists an **immutable
  startup generation** (normalized autonomous-review config + config digest)
  while updating the session's active generation pointer, and includes clear,
  concise startup guidance in `additionalContext` when active (and does not
  alter interactive startup guidance when disabled). Delegated transitions
  trust only the session state persisted by a credited host `sessionStart`
  hook—never ambient `SDLC_AUTO_DOC_REVIEW` passed on later CLI commands.
  `gate.mjs` classifies agent-authored shell invocations of
  `sdlc hook sessionStart` as unmanaged (recording `unmanagedInputHookRequests`
  while preserving public advisory `{}` output), and the `sessionStart`
  startup-state writer itself rejects uncredited invocations so an agent cannot
  self-enable or mutate autonomous startup config.
- AC-220.3: The session's active autonomous-review configuration and mode-aware
  next-action guidance (`src/recovery.mjs` `nextAction()`) are inspectable via
  `sdlc status` when a session is identified (`--session` / `SDLC_SESSION_ID`,
  omitted cleanly when no session is provided), and are preserved across
  `preCompact` / `sdlc resume` within the same session while staying within the
  1536-byte `LIMITS.context` budget. A subsequent host `sessionStart` with
  `source: 'resume'` updates the active enablement/model/effort for future
  actions while preserving earlier immutable startup generations so historical
  delegated approvals remain auditable.
- AC-220.4: When `SDLC_AUTO_DOC_REVIEW` is unset or disabled (including after a
  host `sessionStart` resume that disables it), all existing interactive
  approval requirements, receipts, hooks, and CLI behaviors apply without
  regression.

## FR-221: Agent-driven per-document creation and critical review loop

When autonomous document review mode is active, drive creation and critical
review of each specification document (**Requirements**, **Test Plan**,
**Technical Design**) until all review feedback is settled before advancing.

**Definition of Done**

- AC-221.1: In autonomous mode, when the agent initiates development work
  (without waiting for a human to type phase-approval prompts), the framework
  guides it to create and register each canonical document in phase order:
  Requirements (`requirements`), Test Plan (`test-plan`), then Technical Design
  (`technical-design`).
- AC-221.2: Before dispatching a **dedicated review subagent** with fresh
  context to critically review the complete registered document set for a role
  against its phase quality criteria (completeness, clarity, observable
  acceptance conditions / DoDs, edge cases, constraints, testability, and
  traceability), the agent captures an **immutable review-attempt identity**
  (`attemptId`) recording the complete input snapshot set across all bound
  member repositories and `artifactId`s. Repeated distinct read-only review
  subagent invocations (`task`) and document-review CLI commands are recognized
  by `gate.mjs` so unbounded review loops never trip
  `unmanagedFingerprintOverflow` or taint subsequent session operations.
- AC-221.3: If the review subagent reports blocking findings
  (`ChangesRequired`), the agent updates the document(s), re-registers updated
  digests, prepares a fresh `attemptId`, and invokes a fresh review subagent
  again. This fix-and-re-review loop continues without an artificial iteration
  cap through the focused-then-full sequence in FR-229 until the review
  subagent reports a clean full pass (`Passed`, zero blocking findings). If
  the review subagent fails at runtime (timeout, tool error,
  malformed/non-verdict output, or session-default fallback failure), the
  framework records `Blocked` against that `attemptId` and halts/surfaces the
  error rather than looping indefinitely or fabricating `Passed`. Any newer
  finalized `ChangesRequired` or `Blocked` verdict supersedes an earlier
  `Passed` review even for unchanged snapshots and invalidates pending
  delegated decisions.
- AC-221.4: A delegated phase transition (`requirements → test-design` or
  `test-design → technical-design`) is not permitted until
  the **latest authoritative finalized** per-document review for that role is
  `Passed` and its pre-dispatch input snapshot set matches the complete current
  registered and on-disk snapshot set across all bound member repositories and
  `artifactId`s. An actual user may explicitly elect to approve the current
  phase themselves through the ordinary receipt-backed flow. This is a
  human decision, not delegated review credit or an automatic fallback, and
  does not require a separate framework override decision.

## FR-222: Final cross-document holistic review before Coding

After all three specification documents are individually created and clean,
perform a holistic review across all three documents together and settle all
cross-document feedback before entering Coding.

**Definition of Done**

- AC-222.1: After Technical Design passes its own per-document review, the
  framework requires a **final 3-document cross-review** (`final-3doc`)
  prepared with an immutable `attemptId` and invoked via the dedicated review
  subagent covering the complete registered snapshot set across all three roles
  (**Requirements**, **Test Plan**, and **Technical Design**). Entering the
  `final-3doc` loop (preparing the first `final-3doc` attempt for a Technical
  Design revision) requires that the **latest authoritative** `technical-design`
  `per-doc` review is `Passed` and matches the current registered and on-disk
  `technical-design` snapshot set (a stale `per-doc` pass from an earlier
  revision cannot enter `final-3doc`).
- AC-222.2: The final 3-document review verifies end-to-end coherence across all
  three documents: every requirement/AC is covered in the Test Plan, the
  Technical Design satisfies all requirements and constraints without
  contradictions, and the Test Plan aligns with the Technical Design.
- AC-222.3: If an entered `final-3doc` review reports blocking findings in a
  `ChangesRequired` or observed `Blocked` verdict, the agent fixes the affected
  documents, updates their registered artifact digests, prepares a fresh
  `final-3doc` `attemptId`, and re-runs the review using the focused-then-full
  sequence in FR-229 until the latest authoritative full verdict is `Passed`
  against the complete current snapshot set of all three roles
  (subsequent holistic retries for those findings do not require a redundant
  `per-doc` re-run while the original entry review remains authoritative).
  If a subagent runtime failure occurs without findings, record `Blocked`
  and surface it without creating a new retry waiver. Any newer
  `ChangesRequired` or `Blocked` `final-3doc` verdict supersedes an earlier
  `Passed` verdict even for unchanged snapshots.
- AC-222.4: Once the `final-3doc` loop was validly entered from a current,
  unsuperseded `technical-design` `per-doc` pass and the latest authoritative
  `final-3doc` review is `Passed` against the complete current registered and
  on-disk snapshot set of all three roles (`requirements`, `test-plan`,
  `technical-design`), the framework durably transitions the work item from
  `technical-design` to `coding` (with active `coding` phase authority) without
  pausing for human input, allowing the agent to proceed immediately with
  implementation, validation, and independent candidate code review.

## FR-223: Reviewer model, reasoning effort, and session-model fallback

Allow the user to choose the reviewer model and reasoning effort via startup
environment variables, and fall back gracefully to the session model whenever
either parameter is invalid, unsupported, or unavailable.

**Definition of Done**

- AC-223.1: When `SDLC_DOC_REVIEW_MODEL` and/or
  `SDLC_DOC_REVIEW_REASONING_EFFORT` are provided and valid, the review
  subagent is invoked with those parameters (passing `model` alone when effort
  is omitted, passing `reasoning_effort` alone when model is omitted, or
  passing both when both are valid).
- AC-223.2: Valid reasoning effort values match Copilot CLI's supported levels
  (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, normalized
  case-insensitively). Invalid or unrecognized `SDLC_DOC_REVIEW_REASONING_EFFORT`
  values are detected and never crash the hook or CLI.
- AC-223.3: Fallback follows a complete, deterministic 3×3 matrix across
  `{valid, omitted, invalid/unavailable}` model × `{valid, omitted,
  invalid/unsupported}` effort:
  `(valid model, valid effort)` runs `(requestedModel, requestedEffort)`;
  `(valid model, omitted effort)` runs `(requestedModel, session-default)`;
  `(omitted model, valid effort)` runs `(session-default, requestedEffort)` (or
  `(session-default, session-default)` if unsupported at runtime);
  `(omitted model, omitted effort)` runs `(session-default, session-default)`;
  `(omitted model, invalid/unsupported effort)`,
  `(invalid/unavailable model, any effort)`, and
  `(valid model, invalid/unsupported effort)` all fall back to
  `(session-default, session-default)` so any wrong, unavailable, or
  unsupported parameter triggers fallback. If the active parent session model
  is known, pass it explicitly unless it is the same model the host just
  rejected as unavailable for this reviewer. In that case, or when the parent
  model is unknown, omit the override and accept the host-selected default.
- AC-223.4: Recorded document-review evidence truthfully captures the requested
  and effective model/reasoning effort, `modelConfirmed`, and any fallback
  reason. The effective model is the accepted explicit override (including a
  parent model passed on fallback) or the actual default reported by the
  correlated terminal host response. Record `session-default` as unconfirmed
  when the host inherits a model without reporting which one ran. A host
  per-subagent default may differ from the parent model. Never record an
  unused, failed, or unconfirmed requested model as the model that ran.
  Reject a contradictory host-reported model even when the response lacks
  enough metadata to confirm a compatible inherited model.

## FR-224: Truthful, auditable delegated-review authority in CLI and state

Record autonomous document reviews and phase approvals truthfully in managed
SDLC state without falsifying human input receipts or expanding external
permissions.

**Definition of Done**

- AC-224.1: The CLI provides a deterministic two-step command contract
  (registered in `FRAMEWORK_COMMANDS`) to (a) prepare an immutable review
  attempt (`attemptId`) capturing the complete input snapshot set (compactly
  digest-referenced so large multi-artifact manifests remain within per-record
  size limits, and binding artifact digests plus registration and bound
  member-repository metadata) before subagent dispatch, and (b) finalize the
  outcome (`Passed`, `ChangesRequired`, or `Blocked`) against that `attemptId`
  only if the attempt is open, not superseded by a newer attempt, and its
  captured snapshot set still matches current registered, membership, and
  on-disk state (rejecting intervening edits, re-registrations, membership
  changes, delayed verdicts from older attempts, and `Passed` with
  `findingsCount > 0`). Superseded `ChangesRequired`/`Blocked` review records
  are archived/pruned so unbounded review loops remain within
  `LIMITS.workingSet` (256 KiB).
- AC-224.2: In autonomous mode, `decision prepare` / `decision apply` allows
  phase transitions `requirements → test-design`,
  `test-design → technical-design`, and `technical-design → coding` **without**
  requiring a human `userPromptSubmitted` or `ask_user` receipt, recording an
  explicit `delegatedDocReview` provenance object binding the approving session
  ID and active startup generation digest, the reviewing session ID(s) and
  originating startup generation digest(s), and the authoritative passing
  review record ID(s) instead of human receipt fields. Structural validation
  (`verifyEvent`, `validateRecord`) is distinct from local provenance
  verification (`sdlc check` `state`/`history`, `sdlc audit replay`, and
  `phaseAuthority()`):
  - `verified`: valid event structure and matching local startup generation(s)
    and passing review record(s) — **necessary, not sufficient**, for active
    managed phase authority (independent revocation, expiration, policy
    generation, and scope checks remain enforced).
  - `unverified`: valid event structure and committed audit trailer, but local
    session startup/review records are absent (e.g., another clone) —
    explicitly surfaced as `unverified`, **does not** confer active managed
    phase authority, and blocks managed downstream work (such as starting a
    managed validation cycle or subsequent phase advancement) until locally
    confirmed, re-approved, or backed by valid local review records.
  - `inconsistent`: local session/review records exist and contradict the event
    — fails `sdlc check` and `sdlc audit replay` and never grants authority.
  A `Passed` review from one autonomous session remains reusable in another
  autonomous session for the same work item when it is the latest authoritative
  review and snapshots/metadata are unchanged; reviews from another work item
  or a non-autonomous session are rejected.
- AC-224.3: Stale-snapshot, metadata, and supersession enforcement is preserved
  across all bound member repositories and `artifactId`s: if any canonical
  document changes on disk, is re-registered (even with identical bytes), or
  changes bound repository membership (including adding a member without
  artifact locators) during or after its `Passed` review or between
  `decision prepare` and `decision apply`, or if a newer
  `ChangesRequired`/`Blocked` review is recorded for the same scope/role, any
  pending delegated decision is invalidated and the phase transition is
  rejected until a fresh review attempt passes against the complete current
  snapshot set. For `technical-design → coding`, the CLI rejects the transition
  unless the `final-3doc` loop was validly entered from a current, unsuperseded
  `technical-design` `per-doc` pass and the latest authoritative `final-3doc`
  review is `Passed` against the complete current snapshots and membership of
  all three roles (`requirements`, `test-plan`, `technical-design`).
- AC-224.4: Autonomous document review mode never implicitly grants external or
  downstream permissions: remote push, PR publication/update, merge,
  auto-merge, policy bypass, DEV/STAGING/PROD deployment, and skipping required
  local tests remain governed by their existing explicit authority rules. A
  document review cannot satisfy candidate Review. Automatic code-review
  evidence follows the separate contract in FR-227; interactive Review retains
  its existing user-confirmed workflow.

## FR-225: Framework instructions, skills, and documentation updates

Update installed instructions, phase skills, and repository documentation so
agents and users can reliably configure and execute autonomous document review
mode.

**Definition of Done**

- AC-225.1: Installed instructions (`assets/instructions.md`), shared lifecycle
  intent (`assets/lifecycle-intent.md`), installed Technical Design template
  (`assets/templates/technical-design.md`), mode-aware recovery and checkpoint
  guidance (`src/recovery.mjs` `nextAction()` and projected `activeTask`), and
  phase skills (`assets/skills/sdlc/SKILL.md`, `sdlc-requirements/SKILL.md`,
  `sdlc-test-design/SKILL.md`, `sdlc-technical-design/SKILL.md`) consistently
  describe the narrow delegated exception to `FR-003`, autonomous startup mode,
  two-step per-document dedicated review subagent loop, session-model fallback
  matrix, final 3-document cross-review, and automatic transition into Coding
  (including after compaction/`sdlc resume`), while preserving interactive
  guidance unchanged when disabled.
- AC-225.2: CLI reference (`docs/reference/cli.md`), usage documentation
  (`docs/usage/README.md` and the task guide `docs/usage/unattended.md`), and
  canonical records index (`docs/sdlc/README.md`)
  document the startup environment variables, CLI commands, narrow `FR-003`
  delegated exception, and trust boundaries accurately with passing
  documentation link checks. A flow diagram with a text equivalent shows every
  review, when it runs, what a pass allows, and where a person decides. Reader
  entry points (`README.md`, `docs/README.md`, `docs/getting-started/README.md`)
  and the architecture pages describe the mode and link to the guide.
- AC-225.3: Existing installation, `doctor`, packaging (`package:artifact` /
  `verify:package`), and default interactive workflow tests continue to pass
  without regressions.
- AC-225.4: The captured launch prompt is the only user authority in an
  unattended run. Startup and installed guidance, next actions and the guide say
  so, direct the agent to commit an authorized candidate before its validation
  cycle, and end the run at the authorized draft. When the prompt does not
  authorize a commit, push or draft PR, the run stops before that action and
  reports what is missing. One prompt that authorizes them is sufficient to reach
  the draft without another user response. A person or another agent can launch
  the run. The framework cannot tell them apart, so the guide states that a
  launching agent passes on only what its operator permitted.
- AC-225.5: The launch prompt can also authorize deploying and testing the
  reviewed candidate at an exact DEV target. Local success, a passing review or a
  delegated decision does not. Next actions, startup and installed guidance, the
  guide and the diagram name DEV as a place to test the running candidate. Without
  that permission the DEV test is reported as blocked and the authorized draft
  still proceeds. An unattended run does not go beyond DEV.
- AC-225.6: In an automatic validation cycle, the same captured prompt can
  authorize the push and the DEV test again after a fix, for the current
  candidate only. The candidate must pass Review first, and the remote, refs, DEV
  target, configuration, scope and lifetime must be those already granted. Any
  other reuse of a receipt, and every reuse in an interactive session, is refused.
- AC-225.7: The installed package is sufficient to reach the authorized draft. It
  prepares the exact PR description offline. Without a trusted host that verifies
  provider facts, `pr prepare` refuses, and its message, the next action, the
  installed guidance and the guide direct the agent to push and open the draft
  with its own authorized Git and provider tools. The framework claims no credit
  for that push or PR, and the agent reports both.

## FR-226: Select the reviewer that fits the artifact

Direct the automatic-mode agent to discover and select appropriate independent
review capabilities from its current host, configured subagents, and installed
plugins, rather than using a code reviewer for every artifact.

**Definition of Done**

- AC-226.1: Installed guidance distinguishes specification critique
  (Requirements, Test Plan, Technical Design, and the holistic spec set) from
  review of an implementation diff and its tests. It directs the agent to
  inspect the current session's enabled review capabilities and choose by fit
  for the artifact and review objective, not by a fixed command, agent, plugin,
  or vendor name. A configured or installed specialist can be chosen or added
  when its capability fits the artifact or work context requires it.
- AC-226.2: Select only a reviewer with a supported invocation path in the
  current mode and sufficient read access to the exact inputs. Automatic mode
  uses an unattended invocation capable of returning verifiable findings and
  a verdict, not an interaction that requires a user. Selection preserves
  model/effort and fallback requirements where applicable and does not install
  or enable plugins, elevate access, or pretend an unavailable reviewer ran.
  A renamed or replaced capability can still be selected by function; when
  no eligible reviewer can run, report the blocked review.

## FR-227: Run independent candidate code review in automatic mode

After the required local checks pass, automatically review each changed
implementation candidate with a reviewer suited to code, not the artifact's
author or a prior specification review.

**Definition of Done**

- AC-227.1: Automatic mode runs a fresh independent code review on the frozen
  candidate with all applicable requirements, Test Plan, and design in
  context. Review the **impacted scope**: each member's changed code and tests
  from its pinned comparison base, including committed and effective working
  changes, plus unchanged code, contracts and tests whose behavior can be
  affected. Trace affected callers, dependencies and shared behavior as far
  as the change can reach; do not review unrelated code or require a
  repository-wide pass. For a bound PR, bind the observed source repository,
  resolve the hosted target repository and branch, and verify the local
  target commit against the observed target
  revision before deriving the merge base. After a fetch URL change or
  checkout relocation, accept fresh, verified evidence for the same hosted
  PR in place of the older observation. An unresolved active PR, including
  one still bound to the former checkout, blocks review rather than falling
  back to the default branch. When no PR target is bound, a cached remote
  `HEAD` alone does not verify the default branch for the current fetch URL.
  A verified fork may use the same branch name as its target; a
  same-repository self-comparison does not qualify. An unknown base does not
  default to reviewing just the most recent commit.
  Address blocking findings, rerun applicable local tests unit-first,
  and follow the focused-then-impacted sequence in FR-229 until the
  impacted-scope review is clean.
  A failed or unobservable review remains blocked. When automatic mode is
  disabled, keep the existing user-directed Review flow.
- AC-227.2: Automatic-mode review completion does not wait for an interactive
  user to invoke or acknowledge the review. Accept only a correlated result
  from an eligible reviewer for the exact candidate, validation cycle, specs,
  and review configuration. Record the reviewer identity, selection rationale,
  terminal verdict and blocking findings. Reject missing, failed, contradicted
  or stale evidence, including the retained observation supporting a current
  finalized Review and contradictory host metadata on terminal background
  responses. Rejection of an invocation that does not match the
  prepared reviewer and model/effort does not authorize fallback. Never
  manufacture a human receipt or credit a spec review as code review.
  Completion grants no provider approval or external authority.
- AC-227.3: Candidate Review also compares any registered specification whose
  definition differs from the approved snapshot, after that change passed the
  reviews in AC-229.4. Give the reviewer the approved and current snapshots,
  and direct it to report removed or weakened requirements, unexplained changes,
  new contradictions and code that does not match the current text as blocking.
  Recorded test results are not a change of
  definition. A corrected specification can resolve a candidate finding without
  a code change; registering identical content again cannot.

## FR-228: Attempt runtime validation before an automatic draft PR

Validate the actual runnable candidate in a relevant, accessible runtime in
addition to the required synthetic and static checks. Reach the authorized
draft PR milestone even when the runtime cannot be validated.

**Definition of Done**

- AC-228.1: The automatic-mode Test Plan and Coding guidance direct the agent
  to select a runtime and test scenario from repository instructions, the
  work-item or agent context, or another authoritative work source. Verify
  access and authority before execution and test representative behavior
  against the actual running candidate. A supported local service, installed
  CLI, or isolated runtime can qualify when applicable; unit tests, mocks,
  or CI status alone cannot. Existing remote authorization still applies.
- AC-228.2: Automatic-mode PR sign-off requires both clean current candidate
  code review and passing runtime evidence for that exact candidate and
  environment, in addition to existing local and provider checks. Sign-off
  verifies that the selected current PR has the reviewed source checkout,
  repository, branch and revision and the reviewed hosted target repository,
  branch and revision. Bind the provider-verified source repository identity
  when available. Another source fork does not inherit Review even if it
  uses the same URL, branch, commit and target. A first observed PR may use
  unchanged pre-publication Review when independent evidence already binds
  the reviewed source destination to the same hosted repository and the
  comparison still matches; this cannot transfer that Review to a later,
  contradictory source identity. Runtime evidence identifies
  the candidate, tested artifact and deployment or running instance, runtime
  target, test scenario, and outcome without exposing secrets.
  Missing runtime context, unavailable access, missing authorization, failure,
  or stale evidence blocks sign-off and is reported explicitly. Sign-off means
  the agent can report that the PR is ready for merge; it is separate from
  opening an authorized PR, provider approval, merge, or deployment.
- AC-228.3: On runtime failure, retain the failed evidence, diagnose the
  cause, and revisit affected code, Technical Design or architecture, and
  Test Plan. A candidate-changing fix invalidates prior readiness and requires
  the applicable unit-first local checkpoint, fresh code review, and fresh
  runtime validation. Never carry a prior pass forward as current evidence
  for the changed candidate. In an unattended run, a candidate defect found by a
  local or runtime test is fixed before the draft, and next actions say so.
- AC-228.4: After required local validation and clean independent code review,
  attempt the authorized runtime scenario and create, reuse, or update the
  authorized draft for the exact source and target. A blocked attempt, or a
  failure that cannot be fixed in the run or is not caused by the candidate,
  does not hold the draft; it is reported there. A failed local test does.
  Reusing a recorded publication requires current
  evidence for the same active PR and original verified source repository.
  Agreement between later observations at the same URL does not establish
  the original identity. Retained terminal proof can establish the original
  result after archival. A closed or contradictory observation requires
  reconciliation, not reuse or duplicate creation, even after refreshing the
  report or description or relocating the checkout of the same bound member.
  Automatic non-early publication must match the reviewed target revision.
  Before crediting reuse, verify that the existing
  draft carries the current owned runtime and cleanup disclosure; if not,
  require separate exact authorization for an update. Prominently report a
  verified pass, or say that testing failed, could not run, or could not be
  verified and why. An unavailable target or test authorization does not
  grant permission to run there, and runtime failure does not grant authority
  to publish or promote a draft. Managed non-early draft publication binds
  the current runtime and cleanup report to the current qualifying
  impacted-scope candidate Review, even if the attempt did not pass. A report
  from before Review or from a superseded Review does not qualify.
  A linked settlement of an earlier preparation cannot report an attempt
  for a different source, cycle or qualifying Review. Keep such reports
  diagnostic only; the current draft needs its own
  runtime outcome or a concrete blocker. A passing settlement requires
  verified execution starting after its own preparation, not a pass from
  before the retry. Report refreshes and cleanup-only recovery cannot remove
  that evidence boundary. A separately authorized
  description update to an already promoted PR can preserve or
  deliberately remove its historical report without treating it as current
  or changing draft state. Keep the draft milestone separate from sign-off.
- AC-228.5: Define teardown and durably record the attempt and unresolved
  cleanup obligation before setup can create resources. Recover that record
  after interruption even if no outcome has been reported. Execute teardown on
  both success and failure, including partial setup. Clean up only resources
  and content created or explicitly isolated for the attempt; verify removal
  or that no test-owned resources were created. Retain and report cleanup
  separately, including residual resources, denied cleanup, or incomplete
  verification. Do not replace a pending preparation with a new attempt
  or an unlinked no-setup report. Record its linked teardown outcome, which
  need not pass, or verify all outstanding cleanup through owner recovery.
  If the preparation is no longer current, keep its original source and
  cycle on the settlement and retain any unresolved cleanup.
  Keep unresolved ownership across retries, candidate changes
  and opting out of automatic mode;
  a later unrelated pass or an attempt that created nothing cannot clear it.
  Report the outcome of a prepared retry separately from prior outstanding
  cleanup. If the retry cleans up its own resources, the earlier failure and
  its reference remain visible until the owner verifies their removal.
  Require the owner to verify removal of all outstanding resources before
  reporting merge readiness. Resolve it against its current report in the
  originating member, even after returning to interactive mode. Clearing
  cleanup alone does not verify testing or Review, and interactive work
  does not acquire new automatic runtime-evidence requirements. A managed
  draft published through any member must disclose outstanding cleanup,
  including after a credited opt-out. Reuse requires trusted confirmation
  that the existing draft carries the required disclosure; otherwise require
  a separately authorized update. Disclose other members' cleanup
  separately from the publishing member's runtime outcome. For drafts
  that do not require a current runtime report, identify the cleanup owners,
  statuses and exact references without crediting testing or Review. A
  bounded summary must report how many obligations it omits, where to find
  them, and a digest of the complete set. Refresh the description and its
  exact authorization if obligations appear, change or are resolved before
  dispatch. If updating an existing draft, condition the provider write on
  the reviewed draft state as well as the existing description identity.

## FR-229: Narrow review after findings, then confirm the required scope

Avoid repeatedly reviewing unaffected work after fixes. Review the complete
specification scope for documents and the impacted scope for code.

**Definition of Done**

- AC-229.1: Start each automatic per-document or holistic specification
  review with the complete document scope. Start candidate code review
  with the impacted scope in AC-227.1. After blocking findings, narrow the
  next attempt to the current unresolved or newly actionable findings,
  their fixes, applicable regressions and directly affected behavior.
  Carry forward only the current finding set, not the
  original list or an increasingly broad diff. Use the applicable
  specifications as context without rereviewing unrelated or unchanged behavior
  outside the findings' impact.
- AC-229.2: After the focused review reports no remaining issues, require
  a fresh independent review on the exact same frozen inputs: the complete
  document scope for specification review, or changed code and its blast
  radius for candidate Review. A focused pass does not authorize phase
  advancement, complete candidate Review, or permit downstream work requiring
  Review. If the confirmation finds new issues, repeat the focused fix and
  validation loop before confirming again. Do not require a broader code pass.
- AC-229.3: Distinguish focused attempts from complete-document or
  impacted-code attempts in dispatch guidance and recorded evidence.
  Bind review credit to the exact prepared scope instruction
  and input references independently observed at dispatch. Review specifications
  from content-addressed snapshots, not mutable source paths; if the reviewer
  cannot access or verify those snapshots, report `Blocked`. A breadth label
  with replaced or appended instructions cannot earn review credit.
  New delegated transitions and holistic review entry require an observed
  full pass; compatible historical events remain readable for audit replay.
  Preserve the sanitized current findings or a retrievable reference. Redact
  credential-like text and bound oversized entries instead of discarding the
  set, and record how many findings lost detail. When any detail is missing, the
  focused attempt covers the complete initial scope with the full criteria, so
  that no finding is dropped and the run can still continue. A missing or altered
  retained observation blocks a focused dispatch.
  A failed, missing, unobserved, stale or interrupted result cannot clear focus
  or authorize confirmation on changed inputs. Preserve the applicable
  focused loop through recovery, validation-cycle changes and restoration of
  Coding authority in the same phase. Code fixes still require fresh unit-first
  local validation; interactive Review stays user-directed.
- AC-229.4: The blast radius of a changed sentence, table or diagram cannot be
  traced reliably. In automatic mode, when the definition of a registered
  specification changes during Coding for any reason, however small, require an
  observed full per-document pass for each changed role and then an observed full
  holistic pass over all three roles, both on the current content. Refuse
  candidate Review until then, and name the missing review in the next action.
  Findings of the holistic review may be fixed in any of the documents and return
  to the holistic review. Measure the next change from the content that review
  passed. Restoring the last reviewed content needs no further review, and an
  unchanged document cannot be reviewed again. Work stays in Coding. Test results
  that the framework records in a Test Plan neither require nor invalidate these
  reviews.
- AC-229.5: Changes to diagrams must be reviewed like other specification
  content. In automatic mode, guide the agent to write diagrams in the document
  text and to create no image files for specifications. An existing image that
  carries requirements, tests or design decisions is registered under the same
  role with its own `artifactId`, so that AC-229.4 applies to its content.
  Direct specification reviewers to report an unregistered one as blocking.

## FR-230: Isolate automatic writers in separate Git worktrees

Keep concurrent automatic tasks from changing each other's files, Git index,
or branch. Provision isolation before writing, rather than assuming that
separate processes or a prior branch check are enough.

**Definition of Done**

- AC-230.1: Each automatic writing task uses a dedicated linked worktree on its
  own feature branch before writing specifications, tests or implementation.
  Create it non-destructively from the intended base, never by switching an
  occupied checkout. Independent writing tasks use distinct branches and
  worktrees, including separately bound repository members. Read-only
  reviewers may share the exact frozen checkout.
- AC-230.2: Managed automatic initialization, member binding and recovery
  verify the actual worktree and attached, uniquely checked out branch. Reject
  a primary checkout, detached or shared branch, a branch known to be the
  default, overlapping worktrees within or across active writing tasks, or a
  physical checkout or repository/branch pair reserved by another active
  task. Reservations apply across local Copilot homes; the same work-item ID
  in another home is not ownership. A replacement checkout at the same path
  and branch does not inherit a reservation. Managed interactive writers
  must respect active automatic reservations; interactive use of unreserved
  checkouts is unchanged. A branch switch or interruption does not release
  a reservation. Concurrent attempts for the same checkout or branch
  admit one owner and leave the other checkout data intact. An unavailable
  owner's state is not evidence of completion.
- AC-230.3: Carry the isolation rule into startup and installed workflow
  guidance. Revalidate before crediting managed changes; diagnose an
  unavailable isolated worktree rather than switching an active one. Before
  writing Test Plan statuses, revalidate the automatic work item's bound
  checkouts, including secondary members. If a checkout no longer qualifies,
  write no plan and withhold current readiness credit. A coordinator binding
  or instance refusal aborts terminal result recording, including at the last
  verification probe. The still-dispatching operation requires reconciliation.
  For a refused secondary binding, retain independently verified terminal
  evidence and pending synchronization, including when the artifact-owning
  checkout becomes unavailable or changes during verification, or its former
  path still exists without the linked checkout. Restore current evidence and
  synchronize without repeating the operation only for a retained result
  after the matching secondary binding is restored.
  Preserve normal interactive behavior and read-only access. This rule grants
  no authority to bypass Git, host controls, or coordinate remote writes.
- AC-230.4: A person can recover every reservation. Renaming the machine does
  not transfer or lose a reservation held by the same local runtime. List each
  reservation with its owner, state and next step, and name that command in a
  refusal. Release a reservation only when its owner no longer uses it: the work
  item is completed, or the worktree, work item or runtime no longer exists.
  Never release active work. Abandoning unfinished work needs a person outside
  automatic mode and deletes no branch, commit or record.
- AC-230.5: Admission verifies its prerequisites before any specification work.
  Refuse a shallow clone with the repairing command, because candidate Review
  needs the merge base. Support every Git release that has the required path
  output, without depending on newer output framing. Search the whole
  checkout for nested linked worktrees regardless of its size; below
  Git-ignored directories, bound the search by depth instead of refusing.

## FR-231: Maximize safe parallel work in every mode

At every stage, keep independent work moving concurrently instead of waiting
for an unrelated task to finish. This applies whether the agent is working
interactively or unattended.

**Definition of Done**

- AC-231.1: The common installed guidance directs the agent in every mode
  to identify independent ready work, run it at the maximum safe capacity
  available to the session, and start newly ready work as capacity frees up.
  Sequence only where dependencies, shared resources, or required
  checkpoints and approvals demand it. Isolate concurrent writers in
  separate owned worktrees and branches where they would otherwise share
  a checkout. Parallel execution does not expand scope or permissions.

## FR-232: Run planned local tests and record what happened

Let the installed CLI produce the evidence for a planned local test, so that a run
needs no separate trusted host and no result comes from the agent.

**Definition of Done**

- AC-232.1: `sdlc test run` runs automated, agent-owned tests at Location `local`
  in the current validation cycle, with the exact commands of the registered Test
  Plan. The caller selects tests, a time limit and the runtime file under test. It
  cannot supply a command, a result or an evidence reference. Tests that share a
  command share one run. Works in interactive and unattended mode, and on all
  supported platforms.
- AC-232.2: Unit tests run first. Other `pre-review` tests wait until every unit
  test has passed. Each test that does not run is returned with the reason.
- AC-232.3: Exit code 0 is `Passed`. Any other exit code, a crash and an expired
  time limit are `Failed`. The result returns the end of the output, checked for
  secrets. A time limit or an interrupt stops the whole process tree. An
  interrupted test records nothing, and a process that a finished test leaves
  behind does not hold the run open.
- AC-232.4: The run is refused if there is no current cycle, or if the Test Plan
  or the candidate changed since it started. A result is not recorded if its test
  changed the candidate. Results entered through `evidence test` stay refused for
  automated tests.
- AC-232.5: A local `post-review` runtime test binds the SHA-256 of the file under
  test, which must be unchanged after the run. That evidence satisfies the runtime
  report of FR-228.
- AC-232.6: The Test Plan names each command at Test Design. Its independent
  reviewer is told to check that the command runs the planned test and fails when
  that test fails. A changed command is a specification change (FR-229).

## Constraints and boundaries

- **Runtime:** Node.js >= 22, zero third-party runtime dependencies, cross-platform
  (Windows, macOS, Linux).
- **Host boundary:** GitHub Copilot CLI does not accept arbitrary custom CLI
  flags; startup configuration uses standard environment variables read solely
  by the host `sessionStart` hook and persisted in session state (never trusted
  from ambient CLI command environments).
- **No artificial iteration cap:** Per-document and final 3-document review
  loops continue until feedback is settled (`Passed`), using a dedicated review
  subagent.
- **Trust boundary:** Delegated document-review approval applies strictly to
  the three specification-phase transitions into Coding and never fabricates
  human approval receipts or external permissions.

## Sources

- User request and answers (2026-12-17): startup environment variables for
  autonomous document review mode, model and reasoning effort parameters,
  session-model fallback on invalid/missing parameters, dedicated review
  subagent loop per doc without artificial iteration cap, final 3-doc review
  loop before Coding, and seamless progression into Coding.
- User scope expansion: review code as well as specs in automatic mode,
  choose a reviewer appropriate to the artifact, and require runtime tests
  in an accessible work-context environment before automatic PR sign-off.
- User request (2026-12-22): add a command that runs a planned test and records
  its result, and close the gaps that stop an unattended run between its task and
  its draft PR.
- Verified GitHub Copilot CLI 1.0.129-2 documentation: `sessionStart` hook
  `additionalContext`, `task` subagent `model` and `reasoning_effort`
  parameters, supported reasoning effort levels
  (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`).
