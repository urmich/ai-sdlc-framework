# Lifecycle usage and recovery

The normal flow is Requirements, one living Test Plan, Technical Design, Coding
and candidate Review. In interactive mode, user decisions authorize
transitions; a document's Draft label, tool success or source content is not
approval or approval denial.
Explicit user stage overrides are honored through normal host permissions.

In every mode, the agent runs independent work at the maximum safe capacity
available to the session. Dependencies, required approvals and check order
still apply, and concurrent writers use separate owned checkouts.

## Choose how much you approve

| | Interactive (default) | Unattended |
| --- | --- | --- |
| Who starts it | You, in a Copilot session | You, or another agent such as an SRE agent, with one launch prompt |
| Who approves each phase | You | An independent review of each document |
| Who reviews the code | Copilot `/review`, and you confirm the result | An independent reviewer agent |
| Where it stops | Wherever you decide | At a draft PR, if your launch prompt allows one |
| Who tests the running candidate | The agent, after you authorize DEV or a local run | The agent: locally, or in DEV if your launch prompt allows it |
| Who merges and deploys beyond DEV | You | You |

Interactive mode is right when you want to shape the work as it develops.
Unattended mode suits a small, well-described task that you want to come back
to. Start it by setting `SDLC_AUTO_DOC_REVIEW=1` for one session, in a
dedicated worktree. [Run unattended](unattended.md) shows every review, how to
launch, and what to do when a run stops.

## Validation and delivery

Validate the exact candidate you intend to publish: local unit tests first, then
the other required local checks, then review. Any fix makes a new candidate, so
it starts again at the unit tests and needs a fresh review.

In both modes, `sdlc test run` runs the local tests with the commands named in
the Test Plan and records the results. The agent cannot record a pass for an
automated test that it did not run. See
[Run planned local tests](../reference/cli.md#run-planned-local-tests).

In interactive mode you run GitHub Copilot CLI `/review` and confirm its
result. In unattended mode an independent reviewer examines the changed code
and everything it can affect. Neither review is a provider approval or
permission to publish.

A draft PR and a PR that is ready to merge are different milestones. A draft
may state that testing failed or could not run. For a merge-readiness check, use
`sdlc pr evaluate` with `purpose: "sign-off"`. After unattended work it requires
a clean current review, a passing test of the running candidate, verified
cleanup of everything that test created, and your provider's checks. The
[CLI reference](../reference/cli.md) describes the inputs.

Cleanup that a test could not finish stays on record until its owner verifies
the removal, even if you switch back to interactive mode. Every draft discloses
it until then.

Environment stages stay separate from the PR. STAGING follows its chosen
execution owner and location and needs your explicit confirmation. PROD is a
recommendation, never automatic execution.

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
