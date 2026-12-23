# Claude Code: install, update and uninstall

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

**Every `npx ai-sdlc-framework` command needs `--host claude`,** also in the other
guides.

## Install

1. Install Node.js 22 or later, Git and Claude Code if you do not have them:

   | System | Commands |
   | --- | --- |
   | Windows | `winget install OpenJS.NodeJS.LTS`, `winget install Git.Git`, then in a new terminal `npm install -g @anthropic-ai/claude-code` |
   | macOS, with [Homebrew](https://brew.sh) | `brew install node git`, then `npm install -g @anthropic-ai/claude-code` |
   | Linux | Git with your package manager, Node.js from [nodejs.org](https://nodejs.org/en/download), then `npm install -g @anthropic-ai/claude-code` |

2. Install the framework. When npx asks whether to proceed, answer `y`:

   ```sh
   npx ai-sdlc-framework@latest install --host claude
   ```

3. Restart Claude Code, so that it loads the new instructions, skills and hooks.

The command is the same on every system. If PowerShell reports that running scripts is
disabled, type `npx.cmd` instead of `npx`. Do not use `sudo`: it would install into the
home folder of `root`.

Next, try the [first task](../getting-started/README.md#your-first-task).

## Check, update, uninstall, start over

- **Check.** `doctor` should report `"installed": true` and an empty `findings` list.
- **Update.** Close Claude Code, install again, and start it again. A running session
  keeps the old version. Your records are kept.
- **Uninstall.** Close Claude Code first. Your records stay in the `runtime` folder, so
  that a later installation finds them. To delete them too, add `--purge`. That cannot be
  undone.
- **Start over.** Use `install --host claude --purge-existing` to replace a damaged or
  modified installation. **It deletes every work item, decision and result of the
  framework and cannot be undone.** Your own files are kept.

## What gets installed

The framework installs into the folder in `CLAUDE_CONFIG_DIR` if that is set, and
otherwise into `.claude` in your user folder.

| In that folder | Content |
| --- | --- |
| `CLAUDE.md` | One marked block. Your own text in this file is kept. |
| `settings.json` | The framework's hooks. Your settings and your own hooks are kept. |
| `skills/sdlc*` | Skills for the workflow, for each phase and for `/sdlc-unattended` |
| `sdlc/` | The command-line tool, detailed instructions and templates |
| `sdlc/runtime/` | Your work items, decisions and evidence |

Update and uninstall change only what the framework installed and you have not edited. An
edited file stops an update with a message that names it.

To choose another folder, add `--home "/path/to/folder"` to every command. Each folder has
its own installation and records.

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

## Install a fixed version, or offline

Replace `latest` with a version number from
[Releases](https://github.com/urmich/ai-sdlc-framework/releases). The same command also
returns to an older version. Your records are kept.

Without internet access, download `ai-sdlc-framework-<version>.tgz` and `SHA256SUMS` from
[Releases](https://github.com/urmich/ai-sdlc-framework/releases) on another computer,
compare the checksum, copy the file and run:

```sh
npx --yes --offline --package=./ai-sdlc-framework-<version>.tgz sdlc install --host claude
```

After that, the installed copy can do the rest without a download, for example
`node ~/.claude/sdlc/bin/sdlc.mjs doctor`. It needs no `--host`.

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
| `HOST_MISMATCH` | The command and the folder do not belong together. Add `--host claude`, or check `--home`. |
| `INSTALL_CONFLICT` | You or another program changed an installed file. Restore the named file, or start over. |
| Hooks fail after you moved or removed Node.js | Run `install --host claude` again. The hooks use the Node.js that installed them. |
| npm cannot reach the registry, or your company blocks it | Ask your administrator, or install offline. |

For more help see [Support](../../SUPPORT.md). Remove tokens, private paths and session
logs from a report. Report a vulnerability through the
[security policy](../../SECURITY.md).
