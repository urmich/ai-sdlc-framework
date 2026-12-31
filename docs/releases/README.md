# Releases

For maintainers. Users find versions, notes and files under
[Releases](https://github.com/urmich/ai-sdlc-framework/releases), and the changes of each
version in the [change history](../../CHANGELOG.md).

## What is published

| Channel | File |
| --- | --- |
| npm | `ai-sdlc-framework`, the main channel for all systems |
| GitHub Release | The npm package, a macOS archive for Apple silicon and Intel, a Windows x64 archive, checksums, and evidence |
| Homebrew and WinGet | Metadata that points to the files of the GitHub Release |

<!-- for repository -->
The npm package installs the framework for GitHub Copilot CLI and for the Claude Code CLI. The
archives, Homebrew and WinGet install it for GitHub Copilot CLI only.
<!-- end -->

All channels get the same bytes, built once. No archive contains Node. A published version is
never changed. A mistake is fixed with a new version.

## From change to release

1. **Merge** the change after its review and a green pull request.
2. **Prepare** the version in `package.json` and the change history, in a pull request.
3. **Start** the *Release* workflow by hand. This is the only way to publish.
4. **Before publishing,** the workflow builds the files and tests them on Linux, Windows and
   both Macs.
5. **Publish** to npm and GitHub.
6. **After publishing,** Windows and both Macs download the public files like a user, and
   install, upgrade and remove them.
7. **Complete:** the release gets a `release-completion-…` file with the result of these tests.

If no such file says `"status": "Passed"` in its `completion.json`, the version was published, but its
last check did not finish successfully. Do not announce it as fully verified.

[Release workflow](release-ci.md) explains the inputs, the settings and how to recover from a
failure.

## Rules

- Only a maintainer starts a release. A merge, a green check or an agent does not.
- If publishing stops halfway, look first at what exists on npm and GitHub. Never overwrite a
  version, tag or file, and never build a replacement with the same version.
- Do not work around a failed login, a blocked registry or a missing permission.

See also the [release policy](../../RELEASING.md).

## Package facts

A check compares this table with the package.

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
recorded with the release.

## Known limitations

| Limitation | What to do |
| --- | --- |
| The workflow checks that `main` is protected and that the merged pull request passed its checks. It does not read the branch rules. | Compare the rules on GitHub with [`.github/rulesets`](https://github.com/urmich/ai-sdlc-framework/tree/main/.github/rulesets) before a release |
| If you select a test file without tests together with others, the runner does not report it | Compare the list of selected files with the report |
| The WinGet check can report a failed start of the program as `NotRun` | Read the exit code in its log. It does not count as success. |
| A dummy password in an example address can be mistaken for a real one, if Markdown or YAML characters follow it | Use a different example. Do not relax the check. |
