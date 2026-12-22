# Change history

## Unreleased

### Added

- **Unattended mode.** Start Copilot with `SDLC_AUTO_DOC_REVIEW=1` to take one
  task from Requirements to a draft PR without step-by-step approvals.
  Independent reviewers check the Requirements, the Test Plan, the Technical
  Design, all three together, and the code. The agent then tests the running
  candidate, locally or in DEV if the launch prompt allows it. Review findings
  and failed tests are fixed, then tested and reviewed again. A document that
  changes during Coding is reviewed again, alone and with the other two, before
  the code review. The run stops at
  the draft PR. It never merges, and never deploys beyond DEV. See
  [Run unattended](docs/usage/unattended.md).
- `sdlc doc-review` and `sdlc candidate-review` prepare, record and report those
  reviews. `sdlc decision prepare|apply --delegated` moves between the
  specification phases on the strength of a passing review.
- `sdlc test run` runs the planned local tests on the frozen candidate, unit tests
  first, and records the results. It takes the commands from a new `Command`
  column in the Test Plan. Until now the installed CLI could not record an
  automated test, so an unattended run could not pass its local tests. Existing
  Test Plans need the new column to use the command, and `sdlc cycle start` no
  longer needs a `configDigest`. See
  [Run planned local tests](docs/reference/cli.md#run-planned-local-tests).
- `sdlc pr runtime-report` records how the running candidate was tested, locally
  or in DEV, and whether everything that test created was removed.
  `sdlc pr evaluate` accepts `purpose: "sign-off"` for a merge-readiness check.
- `sdlc worktree list|release` shows which unattended run holds a branch or
  worktree, and frees one that was left behind.

### Changed

These apply in interactive mode too. Check them before you upgrade:

- Starting a validation cycle now requires a Coding approval that is still
  active. If it was revoked or has expired, renew it first.
- Approving the move out of Test Design or Technical Design now requires the
  approval that started that phase to still be active and verified. If it was
  revoked or has expired, renew it first.
- Updating the description of an existing PR through the framework now requires
  an adapter that can replace the text only if nobody changed it meanwhile
  (`supportsAtomicPrDescriptionDraft`). The bundled GitHub adapter cannot do
  this, so the framework refuses the update and leaves the PR unchanged. Edit
  the description yourself, or supply an adapter that has this capability.
  Creating a PR is not affected.
- An interactive session cannot write in a worktree or branch that an unattended
  run has reserved.

### Fixed

- On a slow or busy disk, a session could start without recording the user's
  first message, because Copilot runs the session-start and first-message hooks
  together. Each now waits for the other to finish.

### Documentation

The README now leads with workflow benefits, a first-use path, a concrete
example, and ways to star, try, and contribute. Reader policies use project
roles instead of personal profile introductions. Reader guides are version
agnostic, use release links for availability, and let readers select an exact
version for downloads and upgrades. Documentation checks retain release-link
and runtime/platform validation without requiring the current package version
to appear in policy pages.
The quick start includes installed-entry doctor commands, contributor details
live in the testing guide, and destructive migration requires a selected exact
release. Copyright attribution uses only the maintainer’s GitHub username.

## 0.5.0 - development record

Version 0.5.0 was published on npm and GitHub; the GitHub release date is
2026-11-11. The notes below retain the development-time candidate status and
scope. They do not establish current acceptance or validate later source changes.

<!-- historical:start -->

The launch correction scope is token-family sanitization, automated execution
proof independent of inline plan size, exact literal credential-URL admission
and receipt-capture provenance. CLI help now derives its identity from package
metadata. The package and active reader examples target 0.5.0 without claiming
that npm publication, hosted/native acceptance or default-branch promotion has
occurred. Published 0.4.0 remains immutable.

Safety, evidence and validation fixes preserve unowned installation content,
bound request/process cleanup, retain uncertain workspaces, authenticate original
release-report timestamps and destinations, and account for required skips and
platform budgets. Documentation corrects owned Windows workspaces, current
toolchains, the finite local gate and canonical Test Plan admission. Current
reader/package identity uses the maintainer's GitHub handle and project reporting
routes rather than unnecessary real-name/contact details; required legal
attribution and immutable published history remain unchanged.
Public Homebrew acceptance recipes bind both frozen release destinations;
mixed acceptance keeps automated/provider and manual/user responsibilities explicit.

Public-readiness work includes topic-organized documentation, canonical SDLC
migration and contributor guidance, alongside generic evidence/coverage,
runner/native CI and release-flow implementation maintained in this branch.
This is an implementation description, not a passing readiness claim.
The latest candidate is unvalidated. No native/public-consumer
acceptance or effective provider enforcement is asserted.
The repository-only test-classification guide separates a finite sanity gate
from complete applicable PR coverage. Newcomer guidance now describes installed
doctor, restart and disposable Requirements-first activation; live compatibility
still needs observation. Private vulnerability reporting was enabled and its
setting verified on 2026-10-20; no report submission is claimed.

<!-- historical:end -->

## 0.4.0

The published npm package and release are historical and immutable.
Historical publication/repair/acceptance observations are retained in the
[public-readiness discovery record](docs/sdlc/public-readiness/requirements.md#observed-starting-point);
they do not validate this branch.
The future shared Mac artifact does not replace 0.4.0's published separate Mac
assets. The 0.5.0 source version does not republish or replace this release.
