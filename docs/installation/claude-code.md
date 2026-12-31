# Claude Code CLI: install, update and uninstall

One command does everything. Run it in a normal terminal, not inside a Claude Code
session:

| Task | Command |
| --- | --- |
| Install or update | `npx ai-sdlc-framework@latest install --host claude` |
| Check | `npx ai-sdlc-framework@latest doctor --host claude` |
| Uninstall, keep your records | `npx ai-sdlc-framework@latest uninstall --host claude` |
| Start over, delete your records | `npx ai-sdlc-framework@latest install --host claude --purge-existing` |

`npx` comes with npm. It downloads the published package and runs it once. The
framework itself is installed in Claude Code's folder and works offline from there.

The steps below also install Claude Code. If you have it already, or prefer
[another way to install it](https://code.claude.com/docs/en/setup), leave that line out.

**Every `npx ai-sdlc-framework` command needs `--host claude`,** also in the other
guides.

Step by step for your system: [Windows](#windows) · [macOS](#macos) · [Linux](#linux)

Special cases: [another home folder](#use-another-home-folder) ·
[a fixed version](#install-a-fixed-version) · [offline](#install-offline) ·
[limits](#limits) · [troubleshooting](#troubleshooting)

## Windows

Use PowerShell or Command Prompt. The commands are the same in both.

### Install on Windows

1. Install Node.js 22 or later, Git and Claude Code if you do not have them:

   ```powershell
   winget install OpenJS.NodeJS.LTS
   winget install Git.Git
   winget install Anthropic.ClaudeCode
   ```

   Open a new terminal afterwards, so that it finds them.

2. Install the framework. When npx asks whether to proceed, answer `y`:

   ```powershell
   npx ai-sdlc-framework@latest install --host claude
   ```

3. Restart Claude Code, so that it loads the new instructions, skills and hooks.

The files are now in `%USERPROFILE%\.claude\sdlc`. Next, try the
[first task](../getting-started/README.md#your-first-task).

If PowerShell reports that running scripts is disabled, type `npx.cmd` instead of
`npx`. You do not need to change the execution policy.

### Check the installation on Windows

```powershell
npx ai-sdlc-framework@latest doctor --host claude
```

`"installed": true` and an empty `findings` list mean that all files are complete and
unchanged.

### Update on Windows

1. Finish your work in Claude Code and close it. A running session keeps the old version.
2. Install the latest version over the old one:

   ```powershell
   npx ai-sdlc-framework@latest install --host claude
   ```

3. Start Claude Code again.

Your work items, decisions and evidence are kept.

### Uninstall on Windows

1. Close Claude Code.
2. Remove the framework:

   ```powershell
   npx ai-sdlc-framework@latest uninstall --host claude
   ```

This keeps your records in the `runtime` folder, so that a later installation finds
them. To delete them too, add `--purge`. That cannot be undone.

### Start over on Windows

Use this to replace a damaged or modified installation. **It deletes every work item,
decision and result of the framework and cannot be undone.** Your other
Claude Code files and settings are kept.

1. Close Claude Code.
2. Delete and reinstall in one step:

   ```powershell
   npx ai-sdlc-framework@latest install --host claude --purge-existing
   ```

3. Start Claude Code again.

## macOS

The steps are the same on Apple silicon and Intel.

### Install on macOS

1. Install Node.js 22 or later, Git and Claude Code if you do not have them, for
   example with [Homebrew](https://brew.sh):

   ```sh
   brew install node git
   brew install --cask claude-code
   ```

2. Install the framework. When npx asks whether to proceed, answer `y`:

   ```sh
   npx ai-sdlc-framework@latest install --host claude
   ```

3. Restart Claude Code, so that it loads the new instructions, skills and hooks.

The files are now in `~/.claude/sdlc`. Next, try the
[first task](../getting-started/README.md#your-first-task).

### Check the installation on macOS

```sh
npx ai-sdlc-framework@latest doctor --host claude
```

`"installed": true` and an empty `findings` list mean that all files are complete and
unchanged.

### Update on macOS

1. Finish your work in Claude Code and close it. A running session keeps the old version.
2. Install the latest version over the old one:

   ```sh
   npx ai-sdlc-framework@latest install --host claude
   ```

3. Start Claude Code again.

Your work items, decisions and evidence are kept.

### Uninstall on macOS

1. Close Claude Code.
2. Remove the framework:

   ```sh
   npx ai-sdlc-framework@latest uninstall --host claude
   ```

This keeps your records in the `runtime` folder, so that a later installation finds
them. To delete them too, add `--purge`. That cannot be undone.

### Start over on macOS

Use this to replace a damaged or modified installation. **It deletes every work item,
decision and result of the framework and cannot be undone.** Your other
Claude Code files and settings are kept.

1. Close Claude Code.
2. Delete and reinstall in one step:

   ```sh
   npx ai-sdlc-framework@latest install --host claude --purge-existing
   ```

3. Start Claude Code again.

## Linux

### Install on Linux

1. Install Git with your package manager and Node.js 22 or later from
   [nodejs.org](https://nodejs.org/en/download). Many distributions ship an older
   Node.js, so check with `node --version`. Then install Claude Code if you do not
   have it:

   ```sh
   curl -fsSL https://claude.ai/install.sh | bash
   ```

2. Install the framework. When npx asks whether to proceed, answer `y`:

   ```sh
   npx ai-sdlc-framework@latest install --host claude
   ```

3. Restart Claude Code, so that it loads the new instructions, skills and hooks.

The files are now in `~/.claude/sdlc`. Next, try the
[first task](../getting-started/README.md#your-first-task).

Do not use `sudo` for these commands. It would install into the home folder of `root`.

### Check the installation on Linux

```sh
npx ai-sdlc-framework@latest doctor --host claude
```

`"installed": true` and an empty `findings` list mean that all files are complete and
unchanged.

### Update on Linux

1. Finish your work in Claude Code and close it. A running session keeps the old version.
2. Install the latest version over the old one:

   ```sh
   npx ai-sdlc-framework@latest install --host claude
   ```

3. Start Claude Code again.

Your work items, decisions and evidence are kept.

### Uninstall on Linux

1. Close Claude Code.
2. Remove the framework:

   ```sh
   npx ai-sdlc-framework@latest uninstall --host claude
   ```

This keeps your records in the `runtime` folder, so that a later installation finds
them. To delete them too, add `--purge`. That cannot be undone.

### Start over on Linux

Use this to replace a damaged or modified installation. **It deletes every work item,
decision and result of the framework and cannot be undone.** Your other
Claude Code files and settings are kept.

1. Close Claude Code.
2. Delete and reinstall in one step:

   ```sh
   npx ai-sdlc-framework@latest install --host claude --purge-existing
   ```

3. Start Claude Code again.

## Use another home folder

The framework installs into Claude Code's folder: the one in `CLAUDE_CONFIG_DIR` if that
is set, and otherwise `.claude` in your user folder. To choose another one, add `--home`
with an absolute path to **every** command:

```sh
npx ai-sdlc-framework@latest install --host claude --home "/path/to/home"
npx ai-sdlc-framework@latest doctor --host claude --home "/path/to/home"
```

Start Claude Code with the same folder. It then also keeps its settings and sessions there.

| System | Command |
| --- | --- |
| Windows PowerShell | `$env:CLAUDE_CONFIG_DIR = "C:\path\to\home"; claude` |
| macOS, Linux | `CLAUDE_CONFIG_DIR="/path/to/home" claude` |

Each home has its own installation and records.

## Install a fixed version

Replace `latest` with a version number from
[Releases](https://github.com/urmich/ai-sdlc-framework/releases):

```sh
npx "ai-sdlc-framework@<version>" install --host claude
```

The same command also returns to an older version. Your records are kept. Version 1.0.0 is
the first one for Claude Code.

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
npx --yes --offline --package=./ai-sdlc-framework-<version>.tgz sdlc install --host claude
```

After that, the installed copy can do the rest without a download. It needs no `--host`:

```sh
node ~/.claude/sdlc/bin/sdlc.mjs doctor
```

In PowerShell, write `node "$HOME\.claude\sdlc\bin\sdlc.mjs" doctor`.

## What gets installed

| In the home folder | Content |
| --- | --- |
| `CLAUDE.md` | One marked block. Your own text in this file is kept. |
| `settings.json` | The hooks that Claude Code calls. Your settings and your own hooks are kept. |
| `skills/sdlc*` | Skills for the workflow, for each phase and for `/sdlc-unattended` |
| `sdlc/` | The command-line tool, detailed instructions and templates |
| `sdlc/runtime/` | Your work items, decisions and evidence, and [your messages](../usage/README.md#your-messages) as text |

Update and uninstall change only what the framework installed and you have not edited. An
edited file stops an update with a message that names it.

## Work with it

Describe your change in Claude Code, and approve each phase as the
[usage guide](../usage/README.md#a-normal-task) shows.

- **Approve in an ordinary message.** Type it in the conversation, also while Claude
  Code is still working. An answer that you click in a question dialog is not recorded
  as an approval.
- **Plan mode is fine, but it approves nothing.** The agent uses the plan you accept as
  input. It still writes the Requirements and asks you to approve each phase.
- **Start the code review with `/code-review`** when the agent says that the local tests
  have passed. Then confirm the result in a message.

To let the agent work alone up to a draft pull request, see
[Run unattended](../usage/unattended.md).

## Limits

- npm is the only way to install for Claude Code.
- The framework is tested with one version of Claude Code. A newer one can change how
  it calls hooks. `doctor` names the tested version.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| Claude Code ignores the framework, or does not know `/sdlc-unattended` | Restart Claude Code, then run `doctor`. If you use `--home` or `CLAUDE_CONFIG_DIR`, check that Claude Code uses the same folder. |
| `doctor` finds nothing, but approvals are not recorded | Type `/hooks` in Claude Code. If the hooks of the framework are missing, your company may allow only its own (`allowManagedHooksOnly`). Ask your administrator. |
| `SETTINGS_INVALID` | `settings.json` is not valid JSON, or its hooks have an unknown form. Repair the file and install again. Nothing was changed. |
| `doctor` reports a missing or changed hook | Run `install --host claude` again. |
| `Unknown option or missing value: --host` | The version is older than 1.0.0, the first one for Claude Code. Use `@latest`, or 1.0.0 or later. |
| `HOST_MISMATCH` | The command and the folder do not belong together. Add `--host claude`, or check `--home`. |
| `INSTALL_CONFLICT` | You or another program changed an installed file. Restore the named file, or [start over](#start-over-on-windows). |
| An installation was interrupted, and repeating it reports a conflict | Restore the framework files from a backup, or start over. Copy `sdlc/runtime/` first if you need your records. |
| Hooks fail after you moved or removed Node.js | Run `install --host claude` again. The hooks use the Node.js that installed them, and `doctor` does not check it. |
| npm cannot reach the registry, or your company blocks it | Ask your administrator, or [install offline](#install-offline). |
| A command fails on a network path such as `\\server\share` | Use PowerShell instead of Command Prompt. |
| PowerShell 5.1 loses quotes or empty arguments | Call the installed copy with `node`, as shown under [offline](#install-offline). |

For more help see [Support](../../SUPPORT.md). Remove tokens, private paths and session
logs from a report. Report a vulnerability through the
[security policy](../../SECURITY.md).
