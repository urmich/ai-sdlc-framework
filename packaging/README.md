# Packaging

For maintainers. To install the framework, see the
[installation guide](../docs/installation/README.md).

All packages contain the same JavaScript files, taken from one npm archive. None contains Node.
They install the framework for GitHub Copilot CLI only. For the Claude Code CLI use
[npm](../docs/installation/claude-code.md).

| Package | Guide |
| --- | --- |
| Archives for macOS and Windows | [Standalone](standalone/README.md) |
| Homebrew formula | [Homebrew](homebrew/README.md) |
| WinGet manifests and the Windows launcher | [WinGet](winget/README.md) |

The [release workflow](../docs/releases/release-ci.md) builds, tests and publishes them.
