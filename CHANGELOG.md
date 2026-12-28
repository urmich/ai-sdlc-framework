# Change history

## 1.0.0

To update from 0.6.0, follow the [installation guide](docs/installation/README.md). Work
in progress is kept and continues in its phase.

### Changed

- **An unattended run finds out by itself where to test the running code.** It tests on your
  computer if that uses the same middleware as your remote environment, for example with Docker
  Compose. Otherwise it uses only the missing part, such as the database, from a development, test
  or staging environment. Only if that is not possible either, it deploys the reviewed code there,
  directly and without a pipeline. The new version then stays deployed. If nothing can run, it goes
  on and the draft says so. It never deploys to production. Until now you had to name the
  environment. To prevent a deployment, write `Do not deploy anywhere.` See
  [How the running code is tested](docs/usage/unattended.md#how-the-running-code-is-tested).

- **The reviews of an unattended run come to an end.** Each document and the code get focused
  reviews, which cover only what changed and what it touches. All three documents together get at
  most three full reviews, and the code gets one extensive review. Until now a full review followed
  every clean focused one and nearly always found something new. The draft says what no full review
  has confirmed. See [What is reviewed, and when](docs/usage/unattended.md#what-is-reviewed-and-when).
- **The Test Plan says only what is tested.** It names the behavior, edge cases, boundaries and
  expected results, and no longer the command, level or environment of each test. You and the
  reviewers check less, and a change of the test tool needs no new review. The agent decides how a
  test runs when it implements it, and the framework reads each result by the name of the test. A
  Test Plan that you started with 0.6.0 works as before. See
  [Tests](docs/usage/README.md#tests).
- **The framework enforces the order of an unattended run.** It refuses code before the three
  documents have passed their reviews, and a pull request before the code review. If a shell command
  changed a file too early, the agent has to undo that first. In a session in which you approve each
  step, nothing changes: you can skip or reorder every step.
- **The framework gives the reviewers their task.** Until now the agent copied the task of the review
  of its own work, and sometimes wrote one of its own. Now it writes only the number of the review.
  Up to four reviewers can judge the same version, for example one more for security. If a file
  changes while a review runs, the result does not count.
- **An unattended run saves each finished step.** After each passed review the agent commits if
  you allow commits, and pushes the branch if you allow a push. A new session can go on from there. If the reviews do not
  come to an end or the budget is nearly used, it stops with a commit and the open findings instead
  of going on without them.
- **The agent reads what its job needs.** Its instructions are now separate for each job, such as
  coding, testing and reviewing, and for each mode. The framework names the ones that the current
  stage needs. The text that every session and every reviewer loads is about two thirds shorter,
  and the installed command reference has a file for each topic.
- **Reviewers check their own work.** Each review of a document and the extensive code review end
  with a request to rate the review, close its gaps and return one final list.

<!-- for claude -->
### Added

- **Claude Code CLI.** This is the first version for the Claude Code CLI. It has all phases,
  records, reviews and unattended mode. Install it with
  `npx ai-sdlc-framework@latest install --host claude`. See
  [Claude Code CLI](docs/installation/claude-code.md).

<!-- end -->
<!-- for repository -->
- **One installation for each agent CLI.** GitHub Copilot CLI and the Claude Code CLI can be
  used on one computer and in one repository. Each installation is complete by itself and contains
  only the guides of its own CLI.

<!-- end -->
### Fixed

- An installation in a folder of its own (`--home`) used the default home folder when the
  agent ran its commands, so approvals could be missing there. The installed copy now always
  uses the folder in which it is installed.
- A passed review could be lost when two hooks changed the records at the same moment, and
  then had to be repeated. Hooks now wait longer for each other, also on a slow computer,
  and read again what another hook was just replacing.
- Reviewers of an unattended run could use another model than your session, often a smaller one.
  They now get the model and effort of your session, unless you choose others with
  `--reviewer-model` and `--reviewer-effort`. The record names the model that really ran.
- The result of a review was lost if the agent corrected a finding before it recorded it, or if it
  started the reviewer in another way than planned. The findings now count, and the agent is told
  at once what was different.
- `sdlc resume` made passed tests invalid if another command ran at the same moment. They now stay
  as long as no file changes. It also waits for the other command instead of failing at once.
- "Skip the Technical Design" could be recorded in a form without effect, and later records were
  then refused. The framework now refuses such a form at once and names the right one.
- The agent tried again and again to record your permission for a push or a pull request, although
  that needs a [provider adapter](docs/integrations/provider-adapters.md). It now learns at once
  that your message is enough.
- If a commit follows the built-in code review and its result was not recorded, the framework now
  reminds the agent to ask you for it.
- The result of a review was not recorded if the agent had written a text with the word "hook"
  and `sdlc` in one command, for example a Test Plan with a teardown hook.
- Two joined commands such as `sdlc resume; sdlc receipt latest` made the orientation token
  invalid that they had just returned, and reset results in DEV and STAGING.
- An acceptance condition with another ID than, for example, `AC-001.1` was ignored without a
  word, and the work stopped much later. `sdlc artifact register` and the approval now refuse
  such a document. The message names the line and the right form. A document from an earlier
  version is only checked when you register or approve it again.
<!-- for copilot -->
- An approval that you gave in Copilot's question dialog was refused, and you had to type it
  again as a message.
- After you had declined a command of the agent, your later answers in that session no longer
  counted as approvals. Now the next one counts again.
<!-- end -->
- In unattended mode, committing the test results that the framework had written into the Test
  Plan ended the code review, which then had to be repeated. The review now stays valid as long
  as no code, test or specification changes.
- A reviewer that could not work locked the code review, because its reasons counted as findings of
  the code. The same code can now be reviewed again.
- The code review in unattended mode was refused if `origin` was a folder. It now works.
  Publishing a pull request still needs a hosting service.
- A command that was started without its input could wait for it forever. It now ends, except on
  Windows, where an open input can't be told from a slow one.
- `sdlc artifact register` names planned tests that `sdlc test run` will not run because of
  their Location. Before, you only heard about it after the commit.
- `sdlc audit record` finds the repository by itself if the work item has only one.
- Work from another computer could not be started again: `sdlc init` refused, and
  `sdlc resume` then took over the old approvals from the Git history. `init` now starts it
  again at Requirements, with its documents but without its approvals.
- A long unattended run could stop because the records of the work item had become too large.
  Finished records are now also archived during a run.
- `sdlc init` warns if another agent has unfinished work in the same checkout, and shows how to
  create a worktree of your own.

## 0.6.0

To update from 0.5.0, follow the [installation guide](docs/installation/README.md). Work
in progress is kept and continues in its phase. Some steps are stricter now: read "Changed"
below before you update.

### Added

- **Unattended mode.** The agent can take one task to a draft PR while nobody watches.
  Start a session with `/sdlc-unattended`. Independent reviewers check the
  Requirements, the Test Plan, the Technical Design, all three together, and the code.
  The agent then tests the running code, locally or in DEV if you allow it. Findings and
  failed tests are fixed, then tested and reviewed again. The run stops at the draft PR.
  It never merges, and never deploys beyond DEV. See
  [Run unattended](docs/usage/unattended.md).
- `/sdlc-unattended` applies to the one session whose first message starts with it. The
  framework reads that message itself, so the mode does not depend on the AI model. In
  every other session you still approve each step.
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
- The npm package and the installed copy no longer contain the internal development
  records (`docs/sdlc`). An update removes them from the home folder. They remain in
  the repository.

For contributors:

- A pull request to this repository now needs two GitHub checks, `All tests passed` and
  `Requirements coverage`, and the approval of the owner. They replace the check
  `Native producer completeness` and our own status program. The same tests run on the
  same four systems. See
  [Complete hosted PR gate](docs/contributing/README.md#complete-hosted-pr-gate).

### Fixed

- On a slow or busy disk, a session could start without recording the user's
  first message, because the agent CLI can run the session-start and first-message
  hooks together. Each now waits for the other to finish.

### Documentation

- The [installation guide](docs/installation/README.md) has separate steps for Windows,
  macOS and Linux: install, check, update, uninstall and start over. One short command
  installs and updates on every system.
- The [CLI reference](docs/reference/cli.md) starts with an index of all commands and
  describes each one in the same order.
- The guides for usage, architecture, integrations, contributing and releases are shorter.
  They describe the current behavior and no longer contain work logs.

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
[public-readiness discovery record](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/public-readiness/requirements.md#observed-starting-point);
they do not validate this branch.
The future shared Mac artifact does not replace 0.4.0's published separate Mac
assets. The 0.5.0 source version does not republish or replace this release.
