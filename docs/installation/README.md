# Installation

Choose the guide of the agent CLI that you use. It has the steps for Windows, macOS and
Linux: install, check, update, uninstall and start over.

<!-- for copilot -->
- [GitHub Copilot CLI](copilot-cli.md)
<!-- end -->
<!-- for claude -->
- [Claude Code](claude-code.md)
<!-- end -->

You need Node.js 22 or later with npm, and Git.

<!-- for repository -->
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
