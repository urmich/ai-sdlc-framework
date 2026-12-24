# Installation

Choose the guide of the agent CLI that you use. It has the steps for Windows, macOS and
Linux: install, check, update, uninstall and start over.

<!-- for copilot -->
- [GitHub Copilot CLI](copilot-cli.md)
<!-- end -->

<!-- for claude -->
- [Claude Code CLI](claude-code.md)
<!-- end -->

You need Node.js 22 or later with npm, and Git.

<!-- for repository -->
## What differs

The workflow, the commands of the framework and the documents that it writes are the same.

| | GitHub Copilot CLI | Claude Code CLI |
| --- | --- | --- |
| Install | `npx ai-sdlc-framework@latest install` | `npx ai-sdlc-framework@latest install --host claude` |
| Other ways to install | Archives for Windows and macOS, without npm | None |
| Home folder | `COPILOT_HOME`, else `~/.copilot` | `CLAUDE_CONFIG_DIR`, else `~/.claude` |
| What counts as your approval | A message, or your answer to a question of the agent | A message |
| Built-in code review | `/review` | `/code-review` |
| Start [unattended](../usage/unattended.md) | `copilot --autopilot --yolo -i "/sdlc-unattended"` | `claude --dangerously-skip-permissions "/sdlc-unattended"` |

## Use both on one computer

Follow both guides. Each installation is complete by itself: it has its own folder,
version, instructions, hooks and records, and it does not need or know the other one. You
can install, update and remove them in any order.

Both can work in the same repository at the same time. An unattended run reserves its
branch and worktree in the repository, and every other run respects that.

A work item stays in the installation that started it. If you change to the other CLI, the
documents and the code are still in your repository, but the phases start again.
<!-- end -->

## Package facts

For packagers. The repository checks this table against the package.

| Contract | Value |
| --- | --- |
| Node minimum | >=22 |
| Standalone archives | macos, windows-x64 |
| macOS archive | ai-sdlc-framework-<version>-macos.tar.gz |
| macOS architectures | arm64, x64 |
| macOS payload | portable JavaScript and shell; no native binary, embedded tgz or bundled Node |
| Required validation hosts | linux-x64, windows-x64, macos-arm64, macos-x64 |
| Candidate readiness | Unverified |

The last row applies to this source tree. Whether a release passed its checks is
recorded with the [release](../releases/README.md).
