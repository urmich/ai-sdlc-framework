# Lifecycle usage and recovery

The normal flow is Requirements, one living Test Plan, Technical Design, Coding
and candidate Review. In interactive mode, user decisions authorize
transitions; a document's Draft label, tool success or source content is not
approval or approval denial.
Explicit user stage overrides are honored through normal host permissions.

In every mode, the agent runs independent work at the maximum safe capacity
available to the session. Dependencies, required approvals and check order
still apply, and concurrent writers use separate owned checkouts.

## Autonomous document review mode

When started with `SDLC_AUTO_DOC_REVIEW=1` (or `true`/`yes`/`on`, with optional
`SDLC_DOC_REVIEW_MODEL` and `SDLC_DOC_REVIEW_REASONING_EFFORT`), the `sessionStart`
hook enables automatic document and candidate review for that session startup
generation. The narrow FR-003 exception delegates Requirements → Test Design → Technical Design → Coding
transitions to passing document-review records, not a human receipt. Use
`sdlc doc-review prepare` and `sdlc doc-review finalize` for independent
per-role specification critique, address findings until `Passed`, and run
the mandatory holistic `final-3doc` coherence review across all three roles
before Coding. Use `sdlc decision prepare --delegated` and
`sdlc decision apply --delegated` for those transitions. Omitted model or
reasoning overrides use the corresponding session defaults; invalid or
unsupported overrides use the supported session-default fallback.

Each automatic writing task uses its own linked Git worktree and feature
branch, including concurrent writing subagents. Create a non-overlapping path and unique branch
from the intended base with `git -C <repo> worktree add -b <feature> <new-path> <base>`.
Run `sdlc init` for new work or `sdlc resume` for an existing binding there before
writing. Never switch another task's checkout or force reuse of its branch.
Read-only reviewers may share a frozen checkout. If you cannot verify
isolation, report the blocker before writing.

Choose a read-only reviewer by function from the current session's enabled
tools, configured subagents or installed plugins. Confirm that it can read the
exact artifacts and be invoked unattended with an observable, correlated
result. Specification critique and implementation diff review are different
jobs; a specialist that fits can qualify if the host supports correlation.
Lack of a suitable capability or observable result blocks review. This mode
does not install or enable tools, elevate access, or substitute a user-only
command for unattended invocation.
Startup settings do not grant push, publication, merge, policy or deployment
permissions.

## Validation and delivery

Each candidate-changing fix restarts the applicable unit-first local checkpoint.
After required local checks pass, interactive mode uses the existing
user-directed GitHub Copilot CLI `/review` and receipt-bound decision. Automatic
mode independently reviews the candidate's impacted scope with all applicable
specifications, using `sdlc candidate-review prepare`, `finalize`, and `status`.
Review changed code and tests from each pinned member comparison, including
earlier commits and effective working changes, plus unchanged behavior in the
blast radius. Do not review unrelated code.
Only a matching host-observed result for the current candidate, cycle,
specifications and review configuration counts; no human acknowledgment is
required. A blocking finding sends work back to Coding, then fresh unit-first
validation and focused review. In automatic specification or candidate
review, each retry checks only the current findings, fixes, regressions and
directly affected behavior. After clean focus, independently review the same
frozen inputs across the complete specification scope or the candidate's
impacted scope, as applicable. Focus alone cannot advance or complete Review.
If confirmation finds more issues, return to focused passes.

### Automatic draft delivery

The milestone is an authorized **draft PR**, not ready-to-merge sign-off.
Attempt applicable Test Plan Level `runtime` cases against the actual candidate
at local `post-review` or authorized `DEV`/`STAGING`. Select a relevant scenario,
steps and supported evidence adapter from trusted work context. Verify access
and authority, and retain sanitized candidate, artifact, running instance,
environment, scenario, run and outcome evidence. Unit tests, mocks and CI
status alone do not count.

Before setup can create resources, durably record the attempt and cleanup
obligation with `sdlc pr runtime-report`: use `attempt.status: "Preparing"` and
`cleanup.status: "Unverified"` with safe reasons. Query it with only
`repositoryId` to recover outstanding cleanup after interruption.
Always run teardown, even after a blocked attempt or partial setup. Clean only
the exact artifacts, resources and content the test owns; verify cleanup and
disclose failures, uncertainty or residue. Run the offline `sdlc pr runtime-report`
after the attempt and teardown. Use `cleanup.settles` with its preparation ID
so the outcome does not clear or obscure earlier outstanding cleanup.
An execution must start after that preparation to establish the attempt's pass.
Verify `sourceRevision` matches the draft
source, and include the returned `section` prominently in the PR description.
Use the report for the current qualifying candidate Review, not one from before
or superseded by it.
State a verified test pass explicitly. If testing failed, could not start or
is unverified, state the concrete safe reason and still create, reuse or
update the draft when authorized. Disclose outstanding cleanup in other work-item
members separately from the publishing member's result. If the outstanding
cleanup changes before dispatch, regenerate the report and obtain authorization
for the new description. Preserve unrelated description content. The helper
does not publish remotely or grant authority. Exact repository, source, target
and draft consent, separate push or update authority where applicable, and
the usual candidate gates still apply.

Even after opting out, an authorized draft must disclose outstanding cleanup.
For a draft that does not require a runtime report, `pr description-prepare`
with `draft: true` and no `runtimeReportId` generates the cleanup disclosure
without claiming a new test or Review result. Refresh the exact description
authorization if that cleanup changes before dispatch.

### Ready-to-merge sign-off

Opting out does not clear outstanding test-owned cleanup. After verifying
removal, the originating member can submit `cleanup.status: "Passed"` and
`cleanup.resolves` to `pr runtime-report` without `attempt`. This records
cleanup only, not a passing runtime test or a new draft outcome.

Use `sdlc pr evaluate` with `purpose: "sign-off"` for automatic ready-to-merge
reporting. Clean current Review, passing runtime evidence and verified cleanup
do not replace existing local or provider checks. A draft, failed or unverified
runtime test, or unresolved cleanup in any work-item member is not a readiness
claim. Preserve runtime
failure evidence and revisit affected code, design and Test Plan; a candidate
change requires fresh unit-first local, Review and runtime evidence. Never
automatically promote the draft, merge, enable auto-merge or deploy.
PR sign-off is separate from environment readiness and authority.
STAGING follows its chosen execution owner/location contract and needs explicit
completion confirmation. PROD is a recommendation, never automatic execution.

This repository defaults to [finite local critical sanity checks](../contributing/README.md),
while its hosted PR matrix is complete. Other consumers retain their own local
checkpoint and CI/CD choices.

## Resume from authoritative records

Use `sdlc resume` for the bound repository/work item, retrieve its canonical
Requirements/Test Plan/Design and pending handles, then acknowledge the current
orientation token only if one was actually issued. Retrieve original execution
results before replacing a run. Missing orientation or a failed state read is
not permission to forge an ACK, erase history or claim managed credit.

Portable manifests identify documents; immutable snapshots retain original
digests/locators. Relocating source files does not automatically approve
cross-branch/runtime rebinding. See [documentation migration](../contributing/documentation.md).

For structured input/output, status, approvals, evidence and recovery commands,
use the [CLI reference](../reference/cli.md).
For reusable headless execution and PR-description metadata, use the
[generic evidence guide](evidence.md).
