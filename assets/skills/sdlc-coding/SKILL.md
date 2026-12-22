---
name: sdlc-coding
description: Implement and validate the approved design, with unit-first local tests, candidate Review, and separately authorized DEV/STAGING workflows.
---

Read `{{LIFECYCLE_INTENT_INSTRUCTIONS}}` before interpreting a Coding request
that arrives before its prerequisites. Ordinary implementation/fix/urgency
language returns to the applicable current stage and begins useful work there;
only unmistakable lifecycle-bypass intent follows the shared one-warning
override path.

Resume, load relevant requirements/Test Plan/design and acknowledge orientation.
These are managed-lifecycle recommendations, not execution locks. A genuine
stage override proceeds through normal host permissions without waiting for a
phase record, while remaining truthfully unmanaged. Non-stage controls remain
applicable.
Read `{{KNOWLEDGE_INSTRUCTIONS}}`, `{{CODING_INSTRUCTIONS}}`, and
`{{BUILDING_INSTRUCTIONS}}` before implementation. Read
`{{TESTING_INSTRUCTIONS}}` before changing or running tests, and
`{{REVIEWING_INSTRUCTIONS}}` before Review. Apply compatible
project-specific rules first. Implement focused increments and planned tests.
Verify APIs, keep documents aligned, and notify changes.

Follow `sdlc/templates/pr-coverage.md` for coverage authoring. Use
`coverage prepare/inspect` and the existing Requirements/Test Plan/test sources;
create no coverage/index/binding/policy sidecar. Report uncovered ACs and
unimplemented selectors without calling them passes. Regenerate for the actual
source after authorized commits/pushes and include the owned section only during
authorized PR creation/update. Framework helpers do not grant those permissions
or impose this repository's mandatory coverage check on consumer CI.

After every implementation/test/configuration fix, create a current candidate
validation cycle and reset current test projections to NotRun. Run the full local
unit suite first, then every other required local check: `sdlc test run` runs the
planned commands in that order and records the results. Preserve prior results as
historical. No automatic DEV-specific build, deployment or test after a fix.
Multiple locally validated fixes may precede one authorized DEV attempt.

Keep the exact candidate frozen for final local validation and Review. After
local success, in interactive mode direct the user to GitHub Copilot CLI
`/review`. Use its findings instead of self-review or a custom review skill.
Introduce it as the final candidate quality check before publication or DEV.
Apply its outcome only through a captured receipt-bound `review-result`
decision. A clean result also records Review completion; the same response may
grant candidate/cycle/configuration/target-bound DEV authorization.

When `SDLC_AUTO_DOC_REVIEW` is active for the current session startup generation,
select a fresh independent read-only reviewer for the implementation diff and its
tests, with all applicable Requirements, Test Plan and Technical Design in context.
Verify capability fit, unattended invocation, read access to the exact inputs
and supported host correlation. Prepare with `sdlc candidate-review prepare`
before dispatch, using the reviewer identity and selection rationale. Follow
the returned correlation and dispatch instructions, inspect
`sdlc candidate-review status`, and use `sdlc candidate-review finalize` only
against the matching observed verdict. Bind the terminal verdict and blocking
findings to the exact candidate, cycle, comparison bases, specs and review
configuration. Review the changed code and tests from each pinned base, not
only the previous commit, and the unchanged behavior those changes can affect.
Do not audit unrelated code. Do not wait
for user invocation or acknowledgment, create a human receipt, or substitute
specification review or self-review. Report missing, failed, contradicted or
stale evidence as blocked. After findings in automatic mode, use focused
review for the current findings, fixes, tests and directly affected behavior.
Only after a clean focused pass, run an independent impacted-scope review
on the same frozen candidate. A focused pass does not complete Review. In
either mode, address blocking findings through Coding; every fix restarts unit-first
local validation and fresh Review on the changed candidate.
If the work or a fix changes a specification in automatic mode, first review that
document with `sdlc doc-review prepare --scope per-doc`, then all three with
`--scope final-3doc`. Candidate Review is refused until that pass covers the
current content.

In automatic mode, select a relevant runtime target and representative behavior
from repository instructions, the work item or agent context, or another
authoritative work source. Keep this scenario in the living Test Plan at Level
`runtime` and checkpoint local `post-review` or authorized `DEV`/`STAGING`.
Choose the steps, verify access and authority, and attempt the actual candidate
(for example a local service, candidate CLI or isolated runtime). For a local
case, use `sdlc test run --test ID --artifact PATH`, where PATH is the file under
test. If access or authority cannot be verified, do not start setup or
dispatch the test. Record a blocked attempt with the specific reason. Capture
the candidate, artifact digest, running instance, target,
scenario, run and outcome with supported evidence. Mocks, unit tests and green
CI alone do not count. Before resource-creating setup, use `pr runtime-report`
with `attempt.status: "Preparing"` and `cleanup.status: "Unverified"` and safe
reasons. To recover an interrupted attempt, query with only `repositoryId`.
Track exact artifacts, resources and content owned by the test.
Always run `finally`/teardown, even after blocked or partial setup;
clean only test-owned state within existing authority. Verify cleanup and
report failure, uncertainty or residue with `cleanup.settles` set to the
current preparation ID. Credit a pass only from execution observed after that
preparation. Do not replace a pending preparation with an unlinked
report or another preparation. Settlement does not resolve older cleanup. If
`pr runtime-report` returns an `unresolvedCleanupReportId`, carry it across
attempts, candidates and opt-out. Supply it as `cleanup.resolves` with `status: "Passed"` only
in the originating member after verifying removal of all outstanding
test-owned state. Omit `attempt` for cleanup-only recovery without runtime
or Review credit.

The automatic delivery milestone is the authorized draft after the runtime
attempt and teardown, not a runtime pass. Use `sdlc pr runtime-report` and
place its testing and cleanup section prominently in the draft PR description.
Verify the report's `sourceRevision` matches the draft source and that it
belongs to the current qualifying candidate Review. State a verified
pass explicitly; give exact safe reasons for failed, blocked or unverified
testing and cleanup issues. Create/reuse/update the authorized draft even
when testing fails, cannot start or is unverified. Preserve unrelated PR
description content. The installed CLI cannot contact a Git host, so
`pr prepare` refuses there. That does not block the draft: take the body from
`sdlc pr description-prepare`, look for an open PR from the branch,
then push and open the draft with your own authorized Git and provider tools.
If exact repository, source, target or draft consent is missing, stop
publication and report the blocker; do not bypass the existing local/Review
gates or host/provider permissions. Do not provision or deploy merely to obtain
a runtime for draft delivery.

Before each remote operation check external access, push authority, implicit
pipeline stages and conditional PR requirements. PR publication itself needs
explicit authority; its own validation must not depend on a previous passing
validation. Keep `sdlc pr evaluate` with `purpose: "sign-off"` and the current
`runtimeReport` separate from draft delivery and environment readiness. Do not
claim merge readiness on draft delivery or incomplete testing or cleanup, or
automatically promote the draft, merge, enable auto-merge or deploy. Retain
failure evidence. When a test finds a candidate defect, fix the affected code,
design and Test Plan before the draft; every candidate-changing fix requires fresh
unit-first local validation, candidate Review and runtime evidence. Do not hold
the authorized draft for a blocked runtime test or a runtime failure that cannot be
fixed in this run.

For managed tracking, prepare the exact operation and correlation key, mark
dispatching, invoke the provider tool, then record its actual result. A
user-directed call without that bookkeeping proceeds as unmanaged. Reuse a
matching available artifact or matching running build; never describe an
unqualified "latest" as verified. Pin build, artifact and deployment identity.
Timeouts/missing handles remain uncertain until read reconciliation.

Within the authorized DEV attempt, build/reuse, deploy and execute DEV tests without
per-job prompts. A live DEV test from a local host remains DEV. Monitor every run
through a capable host scheduler at its stored interval: new monitors default to
300 seconds (five minutes); existing records retain their actual interval. Use
lightweight status reads, verified provider links, origin-aware updates and
terminal notices without repeated unchanged notifications. Stop/report denied
reads without automatic retries. A stopped monitor is not active.

Obtain current DEV completion before recommending STAGING. Capture STAGING consent before
its build/deployment; one response may confirm DEV and authorize STAGING. After
deployment, follow the configured STAGING owner/location or an exact authorized fallback;
provide a user handoff only when that effective policy selects the user, and
record deployment/artifact/cycle/spec-bound actual results without inventing a
pass. Do not assume development-host access.

After confirmed STAGING success, evaluate current required PR validation and separate
provider-review/merge/artifact prerequisites. Framework Review does not satisfy
provider approvals, and provider approval does not replace current candidate
Review. Recommend PROD or the missing prerequisites; never automatically queue
PROD. A fix from any environment returns to local units and the applicable
candidate Review, not a remote-only retry, and old-cycle consent is not reusable.

Report accurate NotRun/Passed/Failed outcomes, blocked capabilities and conformance
deviations. Use complete audit trailers in meaningful commits when authorized.
The local framework CLI does not commit, push, access providers or deploy for you.
