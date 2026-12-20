# Install and use the framework in Claude Code

Use **Claude Code CLI 2.1.295 or later**, Node.js 22 or later, npm, and Git on
Windows, macOS or Linux. Install from `ai-sdlc-framework`, the same npm package
used by Copilot. Claude Code support is npm-only. Check the
[releases](https://github.com/urmich/ai-sdlc-framework/releases) for availability;
the source documentation can describe changes not yet published as `latest`.

The installer targets `CLAUDE_CONFIG_DIR` when set, otherwise `~/.claude`.
It adds a managed block to `CLAUDE.md`, individual exec handlers to
`settings.json`, five phase skills under `skills/`, and the framework runtime
under `sdlc/`. It does not install Claude Code or change Copilot's configuration.
Keep the two CLIs in separate configuration homes. They can read the same Git
documents, but cannot resume one another's native sessions or work items.

## Install and verify

macOS or Linux:

```sh
ClaudeHome="${CLAUDE_CONFIG_DIR:-$HOME/.claude}"
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc install --host claude --home "$ClaudeHome"
node "$ClaudeHome/sdlc/bin/sdlc.mjs" doctor --host claude --home "$ClaudeHome"
```

Windows PowerShell:

```powershell
$ClaudeHome = if ($env:CLAUDE_CONFIG_DIR) { $env:CLAUDE_CONFIG_DIR } else { Join-Path $HOME ".claude" }
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc install --host claude --home $ClaudeHome
node (Join-Path $ClaudeHome "sdlc\bin\sdlc.mjs") doctor --host claude --home $ClaudeHome
```

Restart Claude Code and launch it normally in a disposable Git repository. If
using a custom home, launch Claude Code with `CLAUDE_CONFIG_DIR` set to that
home. Use the [safe first-use exercise](../getting-started/README.md#safe-first-use)
to observe requirements discovery. Doctor checks installed files and personal
hook settings, not live hook loading, policy enforcement or Review execution.
Investigate disabled or managed-only hooks without weakening organization policy.

## Update or remove

For an ordinary update, run the new package's `update` command and then verify
with the installed Doctor command above. Restart Claude Code after maintenance.
Ordinary uninstall preserves runtime history and reports modified managed
content instead of discarding it.

macOS or Linux:

```sh
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc update --host claude --home "$ClaudeHome"
node "$ClaudeHome/sdlc/bin/sdlc.mjs" uninstall --host claude --home "$ClaudeHome"
```

Windows PowerShell:

```powershell
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc update --host claude --home $ClaudeHome
node (Join-Path $ClaudeHome "sdlc\bin\sdlc.mjs") uninstall --host claude --home $ClaudeHome
```

Only use explicit purge if you intend to delete the selected integration's
framework files and local history. Run it from a package outside the target
home. Unrelated settings, hooks, and native Claude sessions are not targets.
Choose removal (`uninstall --purge`) **or** clean replacement
(`install --purge-existing`), not both.

macOS or Linux:

```sh
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc uninstall --purge --host claude --home "$ClaudeHome"
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc install --purge-existing --host claude --home "$ClaudeHome"
```

Windows PowerShell:

```powershell
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc uninstall --purge --host claude --home $ClaudeHome
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc install --purge-existing --host claude --home $ClaudeHome
```

## Working in Claude Code

- Use the installed entry with `--host claude --home <selected-home>`. The
  framework can use `CLAUDE_CODE_SESSION_ID` when neither an explicit
  `--session` nor `SDLC_SESSION_ID` is set.
- Confirm decisions in a direct prompt. The framework uses native
  `UserPromptSubmit` and does not credit `AskUserQuestion` responses. It
  rejects recognizable automation but cannot prove human origin for an
  unmarked host-initiated turn.
- Run Claude Code's `/code-review` (alias `/review`) after local tests. Cover
  the comparison base through the current candidate, including uncommitted and
  untracked changes. Claude Code 2.1.339 or later provides optional
  `--include-nits` and `--include-pre-existing` flags. Framework evidence is
  [user-attested, not vendor-authenticated](../reference/cli.md#candidate-review-through-claude-code).
- Framework handlers request `onFailure: "continue"` using exec-form hooks.
  Claude Code controls admission and timeouts; check the Code Mode timeout
  behavior on your version (aligned with normal hooks as of 2.1.329).

Official Claude Code docs: [hooks](https://code.claude.com/docs/en/hooks),
[Code Mode](https://code.claude.com/docs/en/code-mode),
[settings](https://code.claude.com/docs/en/settings),
[environment variables](https://code.claude.com/docs/en/env-vars),
[memory](https://code.claude.com/docs/en/memory),
[skills](https://code.claude.com/docs/en/skills),
[local code review](https://code.claude.com/docs/en/code-review-local), and
[tools](https://code.claude.com/docs/en/tools-reference).
