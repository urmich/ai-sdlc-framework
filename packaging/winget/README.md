# WinGet package

For maintainers. WinGet installs the same `ai-sdlc-framework-<version>-windows-x64.zip` as the
[standalone installer](../standalone/README.md). The simplest way to install is still
[npm](../../docs/installation/README.md). The package is for GitHub Copilot CLI only.

## Build the launcher

`sdlc.exe` is a small Go program in `cmd/sdlc-launcher`. It has no dependencies.

```sh
node packaging/winget/build-launcher.mjs --output-dir dist/winget-launcher
```

or, from JavaScript:

```js
import { buildLauncher } from './packaging/winget/build-launcher.mjs';
const launcher = await buildLauncher({ outputDir: 'dist/winget-launcher' });
// { artifact, filename: 'sdlc.exe', sha256, size, toolchain: 'go1.27.1' }
```

- It needs exactly Go 1.27.1, as pinned in [`toolchain.json`](toolchain.json). `SDLC_GO` names the
  program if it is not in `PATH`.
- It builds twice, in separate folders with empty caches, and both results must be identical.
- The output folder must be empty or contain only files of this build.
- The program is not signed.

The archive contains it as `bin/sdlc.exe`.

### What the launcher does

1. It finds the framework files relative to its own real location, not through `PATH` or the current
   folder.
2. It verifies them before any JavaScript runs: every file, size and digest must match the manifest
   and the npm archive inside the ZIP. Additional files and links are rejected.
3. It selects Node: `SDLC_NODE` if that is set, and otherwise the first `node` in `PATH`. It must be
   a stable x64 Node.js 22 or later. A wrong `SDLC_NODE` is an error, not a reason to look elsewhere.
4. It runs the command without a shell, and passes on the arguments, the streams and the exit code.
   `NODE_OPTIONS` and `NODE_PATH` are removed.

This finds damaged files. It cannot protect against someone who replaces the whole archive. For
that, compare the ZIP with `SHA256SUMS` before you unpack it.

## Generate the manifests

Write the input to `winget-input.json` as soon as the ZIP exists:

```json
{
  "version": "<release-version>",
  "releaseRepository": "approved-owner/public-release-assets",
  "archive": {
    "filename": "ai-sdlc-framework-<release-version>-windows-x64.zip",
    "kind": "archive",
    "sha256": "<64 hexadecimal characters>",
    "size": 123
  },
  "archivePath": "dist/ai-sdlc-framework-<release-version>-windows-x64.zip"
}
```

`releaseRepository` is the public repository with the files.

```sh
node packaging/winget/generate.mjs --input winget-input.json --output-dir dist/winget
node packaging/winget/validate.mjs --input winget-input.json --manifest-dir dist/winget
```

On Windows, add `--native` to the second command. It then also runs `winget validate`.

The result are three files: `Urmich.AISDLCFramework.installer.yaml`,
`Urmich.AISDLCFramework.locale.en-US.yaml` and `Urmich.AISDLCFramework.yaml`. Add them to the release
descriptor, and write `SHA256SUMS` last. In the WinGet community repository they belong in
`manifests/u/Urmich/AISDLCFramework/<version>/`.

They describe a portable x64 package for the current user with the command `sdlc`, and need
`OpenJS.NodeJS.LTS`. Installing or removing the package does not change Copilot's home.

`scripts/validate-winget-schema.py` checks them against the official schemas of WinGet 1.10.0, which
are pinned in `schema-lock.json`.

## Install with WinGet

These commands work only after the WinGet community accepted the package:

```powershell
winget install --id Urmich.AISDLCFramework --exact --scope user
winget upgrade --id Urmich.AISDLCFramework --exact --scope user
winget uninstall --id Urmich.AISDLCFramework --exact --scope user
```

Then run `sdlc install`, `sdlc doctor` or `sdlc uninstall` to change Copilot's home, and restart
Copilot.

## Test

```sh
cd cmd/sdlc-launcher && go test ./... && go vet ./...
```

From the root of the repository:

```sh
SDLC_GO=go node --test test/winget.test.mjs test/winget-launcher-native.test.mjs test/winget-smoke.test.mjs
```

The real test needs a disposable Windows x64 computer on which local manifests are allowed:

```sh
node packaging/winget/smoke.mjs --input BEFORE.json --upgrade-input AFTER.json
```

It installs the older version, upgrades to the newer one and removes it with the real WinGet. It
checks the link, runs `install`, `update` and `doctor`, and checks that Copilot's home stays as it was
and that the hooks still work after the package is gone.

- It uses a local server, and a separate test package `Urmich.AISDLCFramework.Test` with the command
  `sdlc-test`. Never publish these manifests.
- It does not change any policy. If the computer blocks something, it reports `NotRun` and
  `Blocked`, not a success.
- If it cannot clean up safely, it keeps its folder.

A valid manifest does not prove that WinGet accepts it or that users can find it. The
[release workflow](../../docs/releases/release-ci.md) tests the real files on Windows before and after
publication, and creates the
[Windows tester guide](../../docs/releases/release-ci.md#windows-tester-guide).
