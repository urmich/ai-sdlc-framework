# Use the framework with Claude Code

The framework works in Claude Code as it does in Copilot CLI: the same phases, records
and reviews. The other guides describe it with Copilot. This page says what is
different.

## Install

You need Claude Code, Node.js 22 or later with npm, and Git, on Windows, macOS or
Linux. Run the commands in a normal terminal, not inside a Claude Code session:

| Task | Command |
| --- | --- |
| Install or update | `npx ai-sdlc-framework@latest install --host claude` |
| Check | `npx ai-sdlc-framework@latest doctor --host claude` |
| Uninstall, keep your records | `npx ai-sdlc-framework@latest uninstall --host claude` |
| Start over, delete your records | `npx ai-sdlc-framework@latest install --host claude --purge-existing` |

Close Claude Code first, and start it again afterwards. `doctor` should report
`"installed": true` and no findings. Then try the
[first task](../getting-started/README.md#your-first-task) with `claude` in place of
`copilot`.

**Add `--host claude` to every `npx ai-sdlc-framework` command** that you find in the
other guides. Without it, the command is for Copilot.

### What gets installed

The framework installs into the folder in `CLAUDE_CONFIG_DIR` if that is set, and
otherwise into `.claude` in your user folder.

| In that folder | Content |
| --- | --- |
| `CLAUDE.md` | One marked block. Your own text in this file is kept. |
| `settings.json` | The framework's hooks. Your settings and your own hooks are kept. |
| `skills/sdlc*` | Skills for the workflow, for each phase and for `/sdlc-unattended` |
| `sdlc/` | The command-line tool, detailed instructions, templates and your records |

## Work with it

Describe your change in Claude Code, and approve each phase as the
[usage guide](../usage/README.md#a-normal-task) shows.

- **Approve in an ordinary message.** Type it in the conversation, also while Claude
  Code is still working. An answer that you click in a question dialog is not recorded
  as an approval.
- **Start the code review with `/code-review`** when the agent says that the local tests
  have passed. It takes the place of Copilot's `/review`. Then confirm the result in a
  message.

## Run unattended

Start the session with `/sdlc-unattended`, then type your task:

```sh
claude --dangerously-skip-permissions "/sdlc-unattended"
```

Or give both together, for example in a script:

```sh
claude --dangerously-skip-permissions -p "/sdlc-unattended Add CSV export to the monthly report page and open a draft PR against main."
```

`--dangerously-skip-permissions` lets the agent run every command that your account can
run. Use a container or virtual machine that holds only the credentials for the task,
and protect the target branch. Claude Code asks you once to accept this mode, and
refuses it for the administrator `root`.

The [unattended guide](../usage/unattended.md) covers the reviews, the preparation and
what to do when a run stops. These points differ:

| In the guide | In Claude Code |
| --- | --- |
| `copilot --autopilot --yolo -i` | `claude --dangerously-skip-permissions` |
| `copilot --autopilot --yolo -p` | `claude --dangerously-skip-permissions -p` |
| `/new` | `/clear` |
| `--reviewer-model` | `opus`, `sonnet`, `haiku` or `fable` |
| `--reviewer-effort` | `low`, `medium`, `high`, `xhigh` or `max` |
| `--max-ai-credits` | `--max-budget-usd`, together with `-p` |
| `--allow-tool` rules | `--permission-mode` and the `permissions` in `settings.json` |

## Use both on one computer

Install once for each. Every installation has its own folder, version and records:

```sh
npx ai-sdlc-framework@latest install
npx ai-sdlc-framework@latest install --host claude
```

Both can work in the same repository at the same time. An unattended run reserves its
branch and worktree for itself, and the other one respects that.

**A work item stays where it was started.** Progress, approvals and reviews are not
shared between Copilot and Claude Code. If you change over, the documents and the code
are still in your repository, but the phases start again.

## Limits

- Install with npm. The [archives without npm](README.md#install-without-npm) are for
  Copilot only.
- The framework is tested with one version of Claude Code. A newer one can change how
  it calls hooks. `doctor` names the tested version.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| Claude Code ignores the framework, or does not know `/sdlc-unattended` | Restart Claude Code, then run `doctor`. If you use `--home` or `CLAUDE_CONFIG_DIR`, check that Claude Code uses the same folder. |
| `doctor` finds nothing, but approvals are not recorded | Type `/hooks` in Claude Code. If the hooks of the framework are missing, your company may allow only its own (`allowManagedHooksOnly`). Ask your administrator. |
| `SETTINGS_INVALID` | `settings.json` is not valid JSON, or its hooks have an unknown form. Repair the file and install again. Nothing was changed. |
| `doctor` reports a missing or changed hook | Run `install --host claude` again. |
| `HOST_MISMATCH` | The folder belongs to the installation for Copilot. Use another `--home`, or leave out `--host claude`. |

For everything else see the [installation guide](README.md#troubleshooting).
