# Test Plan: Claude Code

Verifies the [requirements](requirements.md). The
[technical design](technical-design.md) explains the terms.

## Tests

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Expected Outcome | Implementation | Status |
|---|---|---|---|---|---|---|---|---|---|---|
| T-243 | local | integration | post-review | automated | provider | GitHub-Actions | FR-233; AC-233.1; AC-233.2; AC-233.3; AC-233.4; AC-233.5; AC-236.2; FR-237; AC-237.3 | Install, update, check and remove the framework in owned Claude homes: an empty one, one with settings, hooks and instructions of the user, and one next to a Copilot home. The user's content keeps its order, the other home does not change, broken settings and a changed block stop the installation, and a failure in the middle restores every file. A command of the installed copy finds its home. A home of another host is refused. The manifest and hooks for Copilot are the same as without a host option. | test/claude-install.test.mjs | NotRun |
| T-244 | local | integration | post-review | automated | provider | GitHub-Actions | FR-234; AC-234.1; AC-234.2; AC-234.3; AC-234.4 | Replayed calls of Claude Code give a credited receipt for each typed message, also with an unfinished, refused or background command. Notifications, messages of agents and sessions, scheduled prompts and answers in the question dialog give none. A call of the hook by the agent gets no credit, and the next turn does again. | test/claude-hooks.test.mjs | NotRun |
| T-245 | local | integration | post-review | automated | provider | GitHub-Actions | FR-235; AC-235.1 | The first typed message after a start, a resume or `/clear` decides the mode once and returns the start message. A background result, a scheduled prompt, a compaction and a later command do not change it. | test/claude-hooks.test.mjs | NotRun |
| T-246 | local | integration | post-review | automated | provider | GitHub-Actions | FR-235; AC-235.2; AC-235.3; AC-235.4 | Reviewers that the agent waits for, that run in the background or that hand back their report give the record of unattended mode. That also holds while another hook changes the records or replaces a file that is being read, and after a command that writes about a hook. After a command that calls an input hook, `finalize` names that reason. A missing verdict and a wrong model are blocked. A refused model falls back once. Names that sub-agents do not accept are reported as invalid. A review result that names the review of another host is refused. | test/claude-hooks.test.mjs | NotRun |
| T-247 | local | contract | post-review | automated | provider | GitHub-Actions | FR-236; AC-236.1; AC-236.3; AC-236.4; FR-237; AC-237.6 | The installed text for Claude Code uses its commands, tools and variables. Two homes of different hosts in one repository respect each other's reservations. | test/claude-install.test.mjs | NotRun |
| T-248 | local | runtime | post-review | automated | provider | GitHub-Actions | FR-233; FR-234; AC-234.1; AC-234.2; FR-235; AC-235.1; AC-235.2; FR-236; AC-236.2 | In the real, pinned Claude Code on all four systems: an unattended session takes a task through all five reviews to a draft pull request, with foreground and background reviewers and a compaction. An ordinary session leaves every approval to the user. Typed messages count while a command runs in the background, and background results do not. A plan that the user approves in plan mode gives no receipt. The recorded results are committed before the push, and the review still counts. On Linux and macOS, a command after a heredoc ends although Claude Code leaves its input open. | test/claude-cli/session.test.mjs | NotRun |
| T-249 | local | contract | post-review | automated | provider | GitHub-Actions | FR-233; AC-233.1; AC-233.6 | The npm package installs, checks, updates and removes the Claude Code integration. The standalone launcher refuses it. | scripts/verify-package.mjs; test/claude-install.test.mjs | NotRun |
| T-250 | local | contract | post-review | automated | provider | GitHub-Actions | FR-237; AC-237.1; AC-237.2; AC-237.3; AC-237.4; AC-237.5; AC-236.1; AC-236.2 | For each host: no installed file outside the program code contains a name, command, tool, variable or file of another host, or an open placeholder or mark, and only the own guide is there. With a user who has only this host, the answers of help, `doctor`, `status`, `worktree list`, a refusal and a hook do not mention another one, and no home of another host appears, also after the manifest was damaged. An installed copy in a folder of its own uses that folder without an option. The adapters do not mention each other and the shared code names none. A guide gives each reader only its own parts, and an incomplete or unknown part is refused. The installation guides have the same chapters. An invented further host installs, answers and uninstalls with only its adapter, its entry in the list and its guide, and nothing in it mentions the other hosts. | test/host-independence.test.mjs | NotRun |

## How the tests run

| When | What | Command |
|---|---|---|
| Before the code review | Critical profile, unchanged | `node scripts/test-runner.mjs critical`, then `node scripts/check.mjs` |
| Pull request, every platform | T-243 to T-247, T-250 | `.github/workflows/ci.yml` |
| Pull request, every platform | T-248 | `.github/workflows/claude-cli.yml` |
| Package verification | T-249 | `npm run verify:package` |

- All new tests are PR-only under `.github/testing-policy.md`. The critical set stays at
  27 assertions.
- Every test owns its homes and repositories under `.test-data/`. None uses the network,
  except the download of the locked Claude Code packages for T-248, or a real home.

**What they do not prove.** A script plays the model, so the tests show that Claude Code
and the framework work together, not how well a model writes or reviews. The hand-back of
a report happens in a permission mode that needs Anthropic's service. T-246 replays it
from the documented form. A user's question to a real model in a real account is the
manual check before a release.
