# Standalone archives

For maintainers. These archives install the framework without npm, for GitHub Copilot CLI only.
With `--host claude` the installer stops and names npm. Users find the steps under
[Install without npm](../../docs/installation/copilot-cli.md#install-without-npm).

| Archive | Content |
| --- | --- |
| `ai-sdlc-framework-<version>-macos.tar.gz` | One archive for Apple silicon and Intel, with shell launchers and no binary |
| `ai-sdlc-framework-<version>-windows-x64.zip` | The native `sdlc.exe`, the PowerShell installer, and the npm archive from which the files were taken |

There is no archive for Linux. Every archive contains `package/`, `LICENSE`,
`payload-manifest.json` with the size, digest and mode of every file, `platform.json`, and the
launchers. The user needs Node.js 22 or later for the computer's own processor.

## Build and verify

```sh
npm run package:artifact
version="$(node -p 'JSON.parse(require("node:fs").readFileSync("package.json", "utf8")).version')"
npm run package:platforms -- --artifact "dist/ai-sdlc-framework-$version.tgz" \
  --windows-launcher /absolute/path/to/sdlc.exe
npm run verify:platforms -- --windows-launcher /absolute/path/to/sdlc.exe
npm run test:distribution
```

`sdlc.exe` comes from the [WinGet build](../winget/README.md#build-the-launcher). The output folder
may contain only files of this release. The build never empties a folder.

The build is reproducible: the same source gives the same bytes. Verification builds everything
again and compares. It rejects additional files, links, changed files and duplicate paths.

## Functions

| Function | Use |
| --- | --- |
| `buildPlatforms({ artifact, outputDir, windowsLauncher, sourceCommit, metadataFiles, environment, targets })` | Build the archives |
| `writeReleaseMetadata({ outputDir, artifact, sourceCommit, metadataFiles, targets })` | Write the descriptor and `SHA256SUMS`, after the Homebrew and WinGet metadata exist |
| `verifyRelease({ outputDir, windowsLauncher, environment, targets })` | Verify a complete release by building it again |
| `verifyPlatformPackage({ artifact, descriptor, checksums, … })` | Verify one downloaded archive |

An entry of `metadataFiles` is `{ file, kind, filename }` with the kind `homebrew`, `winget` or
`metadata`.

## What the installer does

```sh
sh ./install.sh install
sh ./install.sh doctor
sh ./install.sh update
sh ./install.sh uninstall
sh ./install.sh install --purge-existing
```

In Windows, use `.\install.ps1` with the same arguments.

| Option | Meaning |
| --- | --- |
| `--home <folder>` | Copilot home. Default: `COPILOT_HOME`, then `~/.copilot`. |
| `--channel-root <folder>` | Where the unpacked versions are kept. Default: `~/.local/share/ai-sdlc-framework`, or `%LOCALAPPDATA%\ai-sdlc-framework`. |
| `--channel-only` | Only unpack and print the path of the launcher. Copilot is not touched. |
| `SDLC_NODE` | Absolute path of the Node program. Default: the first `node` in `PATH`. |

1. It checks Node and every file of the archive before it runs any JavaScript from it.
2. It copies the version into its own folder and then switches to it in one step. A version is never
   changed afterwards.
3. It calls the new version by its absolute path to install into Copilot's home. The hooks then use
   that copy and this Node, not the archive.

The two folders must not contain each other. Two installers cannot run at the same time. If one was
killed, look at `.channel-lock/owner.json`, make sure that it no longer runs, and delete the lock.

`uninstall` removes the framework from Copilot's home and keeps the unpacked versions.

Check the archive against `SHA256SUMS` and the release descriptor **before** you unpack it. A check
inside a downloaded archive cannot replace this. If your company blocks scripts, ask the
administrator. Do not change the execution policy.

## Tests on the real systems

| Variable | Meaning |
| --- | --- |
| `SDLC_DISTRIBUTION_TARGET` | The system that this computer must be. The test fails if it is another one, or if a Mac only emulates Intel. |
| `SDLC_WINDOWS_LAUNCHER` | The `sdlc.exe` to test. Required on Windows. |
| `SDLC_DISTRIBUTION_TARGETS` | The archives to build |
| `SDLC_RELEASE_DIR` | Test these finished files instead of new ones |

macOS and Linux also run the installation without network and without npm, inside a sandbox of the
operating system. Windows has no such sandbox here. This check reports `NotRun` there.

A result from one system never counts for another. The release needs all four:
Linux x64, Windows x64, Apple silicon and Intel Mac.
