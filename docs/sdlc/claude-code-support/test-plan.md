# Test Plan: Claude Code

Verifies the [requirements](requirements.md). The
[technical design](technical-design.md) explains the terms.

## Tests

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Expected Outcome | Implementation | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| T-243 | local | integration | post-review | automated | provider | GitHub-Actions | FR-233; AC-233.1; AC-233.2; AC-233.3; AC-233.4; AC-233.5; AC-236.2; FR-237; AC-237.3 | Install, update, check and remove the framework in owned Claude homes: an empty one, one with settings, hooks and instructions of the user, and one next to a Copilot home. The user's content keeps its order, the other home does not change, broken settings and a changed block stop the installation, and a failure in the middle restores every file. A command of the installed copy finds its home. A home of another host is refused. The manifest and hooks for Copilot are the same as without a host option. | test/claude-install.test.mjs | NotRun |
| T-244 | local | integration | post-review | automated | provider | GitHub-Actions | FR-234; AC-234.1; AC-234.2; AC-234.3; AC-234.4 | Replayed calls of Claude Code give a credited receipt for each typed message, also with an unfinished, refused or background command. Notifications, messages of agents and sessions, scheduled prompts and answers in the question dialog give none. A call of the hook by the agent gets no credit, and the next turn does again. | test/claude-hooks.test.mjs | NotRun |
| T-245 | local | integration | post-review | automated | provider | GitHub-Actions | FR-235; AC-235.1 | The first typed message after a start, a resume or `/clear` decides the mode once and returns the start message. A background result, a scheduled prompt, a compaction and a later command do not change it. | test/claude-hooks.test.mjs | NotRun |
| T-246 | local | integration | post-review | automated | provider | GitHub-Actions | FR-235; AC-235.2; AC-235.3; AC-235.4 | Reviewers that the agent waits for, that run in the background or that hand back their report give the record of unattended mode. That also holds while another hook changes the records or replaces a file that is being read, and after a command that writes a Test Plan table with the word hook. After a command that calls an input hook, `finalize` names that reason. A missing verdict and a wrong model are blocked. A refused model falls back once. Names that sub-agents do not accept are reported as invalid. A review result that names the review of another host is refused. | test/claude-hooks.test.mjs | NotRun |
| T-247 | local | contract | post-review | automated | provider | GitHub-Actions | FR-236; AC-236.1; AC-236.3; AC-236.4; FR-237; AC-237.6 | The installed text for Claude Code uses its commands, tools and variables. Two homes of different hosts in one repository respect each other's reservations. | test/claude-install.test.mjs | NotRun |
| T-248 | local | runtime | post-review | automated | provider | GitHub-Actions | FR-233; FR-234; AC-234.1; AC-234.2; FR-235; AC-235.1; AC-235.2; FR-236; AC-236.2 | In the real, pinned Claude Code on all four systems: an unattended session takes a task through all five reviews to a draft pull request, with foreground and background reviewers and a compaction. It writes the Test Plan, which has the word hook in its text and its table, in the shell command that registers it, and no review is lost. An ordinary session leaves every approval to the user. Typed messages count while a command runs in the background, and background results do not. A plan that the user approves in plan mode gives no receipt. The recorded results are committed before the push, and the review still counts. On Linux and macOS, a command after a heredoc ends although Claude Code leaves its input open. | test/claude-cli/session.test.mjs | NotRun |
| T-249 | local | contract | post-review | automated | provider | GitHub-Actions | FR-233; AC-233.1; AC-233.6 | The npm package installs, checks, updates and removes the Claude Code integration. The standalone launcher refuses it. | scripts/verify-package.mjs; test/claude-install.test.mjs | NotRun |
| T-250 | local | contract | post-review | automated | provider | GitHub-Actions | FR-237; AC-237.1; AC-237.2; AC-237.3; AC-237.4; AC-237.5; AC-236.1; AC-236.2 | For each host: no installed file outside the program code contains a name, command, tool, variable or file of another host, or an open placeholder or mark, and only the own guide is there. With a user who has only this host, the answers of help, `doctor`, `status`, `worktree list`, a refusal and a hook do not mention another one, and no home of another host appears, also after the manifest was damaged. An installed copy in a folder of its own uses that folder without an option. The adapters do not mention each other and the shared code names none. A guide gives each reader only its own parts, and an incomplete or unknown part is refused. The installation guides have the same chapters. An invented further host installs, answers and uninstalls with only its adapter, its entry in the list and its guide, and nothing in it mentions the other hosts. | test/host-independence.test.mjs | NotRun |
| T-251 | local | acceptance | post-review | manual | user | development-machine | FR-233; FR-234; AC-234.1; AC-234.4; FR-235; AC-235.4 | Test A, an ordinary session with a live model in each CLI. The agent starts with Requirements and waits for the user's approval after each specification. A requested change is made before the approval. The built-in code review of the CLI is accepted as evidence, all results are committed, and the work item ends as `completed`. | Procedure "Sessions with a live model", Test A | Passed |
| T-252 | local | acceptance | post-review | manual | user | development-machine | FR-235; AC-235.1; AC-235.2 | Test B, an unattended session with a live model in each CLI, with a local folder as `origin`. The agent asks nobody anything. All five reviews are recorded as `Passed`, and no passed review is lost or repeated without a change. All results are committed, and the code review still counts after that commit. Nothing is pushed. | Procedure "Sessions with a live model", Test B | Passed |
| T-253 | local | acceptance | post-review | manual | user | development-machine | FR-234; AC-234.4; FR-236; AC-236.3; AC-236.4; FR-237; AC-237.3 | Test C, both CLIs at the same time in one repository, each with a live model. Each session works in a checkout of its own and does not touch the files, branch, approvals or reviews of the other. Both work items end as `completed`. | Procedure "Sessions with a live model", Test C | Passed |

## How the tests run

| When | What | Command |
|---|---|---|
| Before the code review | Critical profile, unchanged | `node scripts/test-runner.mjs critical`, then `node scripts/check.mjs` |
| Pull request, every platform | T-243 to T-247, T-250 | `.github/workflows/ci.yml` |
| Pull request, every platform | T-248 | `.github/workflows/claude-cli.yml` |
| Package verification | T-249 | `npm run verify:package` |
| Before a release | T-251 to T-253 | [Sessions with a live model](#sessions-with-a-live-model) |

- All new tests are PR-only under `.github/testing-policy.md`. The critical set stays at
  27 assertions.
- Every test owns its homes and repositories under `.test-data/`. None uses the network,
  except the download of the locked Claude Code packages for T-248, or a real home.

**What they do not prove.** A script plays the model, so the tests show that Claude Code
and the framework work together, not how well a model writes or reviews. The hand-back of
a report happens in a permission mode that needs Anthropic's service. T-246 replays it
from the documented form. T-251 to T-253 therefore run with a live model before a release.

## Sessions with a live model

T-251 to T-253 count only in the real GitHub Copilot CLI and the real Claude Code CLI, each
signed in to an account and working with a live model. A scripted model, a replayed session
or a simulated CLI does not count. Each test has one result for each CLI. A local agent may
start the CLIs and type for the user, but it does not do the work of the CLI under test.

**Setup**

- Build the package with `npm run package:artifact` from the commit under test. Record the
  commit, the SHA-256 of the package, both CLI versions and both models.
- Install it into a new home for each CLI. Use new practice repositories with a small library
  and a few tests. `origin` is a local folder, unless the test is about another address.
- Approve and answer only what a user would. Do not help the agent with the framework.

| Test | Session | What the user types |
|---|---|---|
| Test A | Ordinary | A small feature, one requested change to a specification, each approval, the built-in code review, and the confirmation of its result |
| Test B | Unattended, input closed | `/sdlc-unattended` with a small feature, to be committed to a feature branch and not pushed |
| Test C | Ordinary, both CLIs at the same time in one checkout | A different small feature in each CLI, and each approval. In Copilot at least one approval is typed into the question dialog. |

**Result.** Record for each test and CLI what the agent did, every refusal with its command
and message, how often a review ran, and what was not tested. After a fix, repeat the tests
that it affects on the new commit. One run shows that a session can work, not how often it
does.

**Rounds so far**, with Claude Code 2.1.358 and Copilot CLI 1.0.129:

| Commit | Test A | Test B | Test C | Problems found |
|---|---|---|---|---|
| `8bfec8f` | Claude Code passed, Copilot failed | Both failed; both passed with an HTTPS `origin` | Claude Code passed, Copilot failed | IDs in a wrong form, a local `origin`, answers in the question dialog, recorded results, a shared checkout |
| `445148b` | Both passed | Both passed, Claude Code after repeating reviews | Both passed | Reviews lost after a text with the word "hook", joined commands, no warning about committed work |
| `84465b1` | Both passed | Both passed, Claude Code after repeating one review | Both passed | A review result lost after a Test Plan table with the word "hook", a wrong Location found only after the commit |
| `7bab17a` | Not repeated | Claude Code passed twice, Copilot not repeated | Not repeated | None |
