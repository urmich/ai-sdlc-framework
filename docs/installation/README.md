# Install, update and uninstall

One command does everything. Run it in a normal terminal, not inside a Copilot
session:

| Task | Command |
| --- | --- |
| Install or update | `npx ai-sdlc-framework@latest install` |
| Check | `npx ai-sdlc-framework@latest doctor` |
| Allow runs without you | `npx ai-sdlc-framework@latest unattended on` |
| Uninstall, keep your records | `npx ai-sdlc-framework@latest uninstall` |
| Start over, delete your records | `npx ai-sdlc-framework@latest install --purge-existing` |

`npx` comes with npm. It downloads the published package and runs it once. The
framework itself is installed in Copilot's home folder and works offline from there.

Step by step for your system: [Windows](#windows) · [macOS](#macos) · [Linux](#linux)

Special cases: [another home folder](#use-another-home-folder) ·
[a fixed version](#install-a-fixed-version) · [offline](#install-offline) ·
[without npm](#install-without-npm) · [troubleshooting](#troubleshooting)

## Windows

Use PowerShell or Command Prompt. The commands are the same in both.

### Install on Windows

1. Install Node.js 22 or later, Git and Copilot CLI if you do not have them:

   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install Git.Git
   npm install -g @github/copilot
   ```

   Open a new terminal afterwards, so that it finds them.

2. Install the framework. When npx asks whether to proceed, answer `y`:

   ```powershell
   npx ai-sdlc-framework@latest install
   ```

3. Restart Copilot, so that it loads the new instructions, skills and hooks.

The files are now in `%USERPROFILE%\.copilot\sdlc`. Next, try the
[first task](../getting-started/README.md#your-first-task).

If PowerShell reports that running scripts is disabled, type `npx.cmd` instead of
`npx`. You do not need to change the execution policy.

### Check the installation on Windows

```powershell
npx ai-sdlc-framework@latest doctor
```

`"installed": true` and an empty `findings` list mean that all files are complete and
unchanged.

### Update on Windows

1. Finish your work in Copilot and close it. A running session keeps the old version.
2. Install the latest version over the old one:

   ```powershell
   npx ai-sdlc-framework@latest install
   ```

3. Start Copilot again.

Your work items, decisions, evidence and settings are kept.

### Uninstall on Windows

1. Close Copilot.
2. Remove the framework:

   ```powershell
   npx ai-sdlc-framework@latest uninstall
   ```

This keeps your records in the `runtime` folder, so that a later installation finds
them. To delete them too, add `--purge`. That cannot be undone.

### Start over on Windows

Use this to replace a damaged or modified installation. **It deletes every work item,
decision, result and setting of the framework and cannot be undone.** Your other
Copilot files are kept.

1. Close Copilot.
2. Delete and reinstall in one step:

   ```powershell
   npx ai-sdlc-framework@latest install --purge-existing
   ```

3. Start Copilot again.

## macOS

The steps are the same on Apple silicon and Intel.

### Install on macOS

1. Install Node.js 22 or later, Git and Copilot CLI if you do not have them, for
   example with [Homebrew](https://brew.sh):

   ```sh
   brew install node git
   npm install -g @github/copilot
   ```

2. Install the framework. When npx asks whether to proceed, answer `y`:

   ```sh
   npx ai-sdlc-framework@latest install
   ```

3. Restart Copilot, so that it loads the new instructions, skills and hooks.

The files are now in `~/.copilot/sdlc`. Next, try the
[first task](../getting-started/README.md#your-first-task).

### Check the installation on macOS

```sh
npx ai-sdlc-framework@latest doctor
```

`"installed": true` and an empty `findings` list mean that all files are complete and
unchanged.

### Update on macOS

1. Finish your work in Copilot and close it. A running session keeps the old version.
2. Install the latest version over the old one:

   ```sh
   npx ai-sdlc-framework@latest install
   ```

3. Start Copilot again.

Your work items, decisions, evidence and settings are kept.

### Uninstall on macOS

1. Close Copilot.
2. Remove the framework:

   ```sh
   npx ai-sdlc-framework@latest uninstall
   ```

This keeps your records in the `runtime` folder, so that a later installation finds
them. To delete them too, add `--purge`. That cannot be undone.

### Start over on macOS

Use this to replace a damaged or modified installation. **It deletes every work item,
decision, result and setting of the framework and cannot be undone.** Your other
Copilot files are kept.

1. Close Copilot.
2. Delete and reinstall in one step:

   ```sh
   npx ai-sdlc-framework@latest install --purge-existing
   ```

3. Start Copilot again.

## Linux

### Install on Linux

1. Install Git with your package manager and Node.js 22 or later from
   [nodejs.org](https://nodejs.org/en/download). Many distributions ship an older
   Node.js, so check with `node --version`. Then install Copilot CLI if you do not
   have it:

   ```sh
   npm install -g @github/copilot
   ```

2. Install the framework. When npx asks whether to proceed, answer `y`:

   ```sh
   npx ai-sdlc-framework@latest install
   ```

3. Restart Copilot, so that it loads the new instructions, skills and hooks.

The files are now in `~/.copilot/sdlc`. Next, try the
[first task](../getting-started/README.md#your-first-task).

Do not use `sudo` for these commands. It would install into the home folder of `root`.

### Check the installation on Linux

```sh
npx ai-sdlc-framework@latest doctor
```

`"installed": true` and an empty `findings` list mean that all files are complete and
unchanged.

### Update on Linux

1. Finish your work in Copilot and close it. A running session keeps the old version.
2. Install the latest version over the old one:

   ```sh
   npx ai-sdlc-framework@latest install
   ```

3. Start Copilot again.

Your work items, decisions, evidence and settings are kept.

### Uninstall on Linux

1. Close Copilot.
2. Remove the framework:

   ```sh
   npx ai-sdlc-framework@latest uninstall
   ```

This keeps your records in the `runtime` folder, so that a later installation finds
them. To delete them too, add `--purge`. That cannot be undone.

### Start over on Linux

Use this to replace a damaged or modified installation. **It deletes every work item,
decision, result and setting of the framework and cannot be undone.** Your other
Copilot files are kept.

1. Close Copilot.
2. Delete and reinstall in one step:

   ```sh
   npx ai-sdlc-framework@latest install --purge-existing
   ```

3. Start Copilot again.

## Use another home folder

The framework installs into Copilot's home: the folder in `COPILOT_HOME` if that is
set, and otherwise `.copilot` in your user folder. To choose another one, add `--home`
with an absolute path to **every** command:

```sh
npx ai-sdlc-framework@latest install --home "/path/to/home"
npx ai-sdlc-framework@latest doctor --home "/path/to/home"
npx ai-sdlc-framework@latest unattended on --home "/path/to/home"
```

Each home has its own installation, records and settings. To run the framework from
your own agent program, see
[Use your own harness](../usage/unattended.md#use-your-own-harness).

## Install a fixed version

Replace `latest` with a version number from
[Releases](https://github.com/urmich/ai-sdlc-framework/releases):

```sh
npx "ai-sdlc-framework@<version>" install
```

The same command also returns to an older version. Your records are kept.

## Install offline

Every release has the npm package as a file. On a computer with internet access,
download `ai-sdlc-framework-<version>.tgz` and `SHA256SUMS` from
[Releases](https://github.com/urmich/ai-sdlc-framework/releases) and compare the
checksum:

| System | Command |
| --- | --- |
| Windows PowerShell | `Get-FileHash .\ai-sdlc-framework-<version>.tgz` |
| macOS | `shasum -a 256 ai-sdlc-framework-<version>.tgz` |
| Linux | `sha256sum ai-sdlc-framework-<version>.tgz` |

Then copy the file to the target computer and run it from there. It needs no other
packages:

```sh
npx --yes --offline --package=./ai-sdlc-framework-<version>.tgz sdlc install
```

After that, the installed copy can do the rest without a download:

```sh
node ~/.copilot/sdlc/bin/sdlc.mjs doctor
```

In PowerShell, write `node "$HOME\.copilot\sdlc\bin\sdlc.mjs" doctor`.

## Install without npm

If npm is not allowed on your computer, use the archive for your system. You still
need Node.js 22 or later. There is no such archive for Linux.

1. Download the archive and `SHA256SUMS` from
   [Releases](https://github.com/urmich/ai-sdlc-framework/releases), compare the
   checksum as shown above, and unpack the archive.
2. In the unpacked folder, run the installer:

   | Task | Windows PowerShell | macOS |
   | --- | --- | --- |
   | Install | `.\install.ps1 install` | `sh ./install.sh install` |
   | Check | `.\install.ps1 doctor` | `sh ./install.sh doctor` |
   | Update, from the new archive | `.\install.ps1 update` | `sh ./install.sh update` |
   | Uninstall | `.\install.ps1 uninstall` | `sh ./install.sh uninstall` |
   | Start over | `.\install.ps1 install --purge-existing` | `sh ./install.sh install --purge-existing` |

It uses the same home folder and records as the npm package. For any other command,
use the installed copy, for example
`node ~/.copilot/sdlc/bin/sdlc.mjs unattended on`.

## What gets installed

| In the home folder | Content |
| --- | --- |
| `copilot-instructions.md` | One marked block. Your own text in this file is kept. |
| `hooks/sdlc.json` | The hooks that Copilot calls |
| `skills/sdlc*` | One skill for the workflow and one for each phase |
| `sdlc/` | The command-line tool, detailed instructions and templates |
| `sdlc/runtime/` | Your work items, decisions, evidence and settings |

Update and uninstall change only files that the framework installed and that you have
not edited. An edited file stops an update with a message that names it.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| Copilot ignores the framework | Restart Copilot, then run `doctor`. If you use `--home` or `COPILOT_HOME`, check that Copilot uses the same folder. |
| `INSTALL_CONFLICT` | You or another program changed an installed file. Restore the named file, or [start over](#start-over-on-windows). |
| An installation was interrupted, and repeating it reports a conflict | Restore the framework files from a backup, or start over. Copy `sdlc/runtime/` first if you need your records. |
| Hooks fail after you moved or removed Node.js | Run `install` again. The hooks use the Node.js that installed them, and `doctor` does not check it. |
| npm cannot reach the registry, or your company blocks it | Ask your administrator, or [install offline](#install-offline). |
| A command fails on a network path such as `\\server\share` | Use PowerShell instead of Command Prompt. |
| PowerShell 5.1 loses quotes or empty arguments | Call the installed copy with `node`, as shown under [offline](#install-offline). |

For more help see [Support](../../SUPPORT.md). Remove tokens, private paths and session
logs from a report. Report a vulnerability through the
[security policy](../../SECURITY.md).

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
