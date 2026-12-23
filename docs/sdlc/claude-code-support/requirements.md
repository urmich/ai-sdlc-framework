# Requirements: Claude Code

Status: Implemented. See the [technical design](technical-design.md) and the
[test plan](test-plan.md).

## Overview

The framework was built for GitHub Copilot CLI. These requirements add Claude Code with
the same workflow: the same phases, approvals, reviews, commands and records. A user can
install the framework for Copilot, for Claude Code, or for both on one machine.

An agent CLI that the framework supports is a **host**. A **framework home** is the
folder of the host that holds the installed framework and its records: `~/.copilot` or
`~/.claude`.

## FR-233: Install for Claude Code, alone or next to Copilot

Let the user install, update, check and remove the framework for Claude Code without
affecting an installation for Copilot.

**Definition of Done**

- AC-233.1: `sdlc install --host claude` installs into `CLAUDE_CONFIG_DIR`, or else
  `~/.claude`. Without `--host` every command works with Copilot, as before. The
  same option selects the host for `update`, `doctor` and `uninstall`.
- AC-233.2: The installation adds the skills, the framework's files, one marked block in
  `CLAUDE.md` and its hooks in `settings.json`. Every other setting, hook, instruction
  and file of the user keeps its content and order. Invalid settings, or an instruction
  block that the user changed, stop the installation before it changes anything. A
  failed installation restores what it changed.
- AC-233.3: Uninstalling removes only what the framework added, also if the user edited
  `settings.json` in between. `doctor` reports a missing or changed hook, and settings
  that keep Claude Code from running the hooks.
- AC-233.4: Both installations have their own version, records and hooks. Installing,
  updating or removing one leaves the other byte for byte as it was. A home that already
  belongs to one host is refused for the other.
- AC-233.5: The installed files, manifest and records for Copilot stay the same as
  without this feature. An existing Copilot installation needs no migration.
- AC-233.6: Claude Code support is installed with npm. The Homebrew, WinGet and
  standalone launchers refuse `--host claude` with a message that names npm.

## FR-234: Only what the user types is an approval

Claude Code calls the same hook for a message that the user types and for messages that
no person wrote. Only the first kind may approve anything.

**Definition of Done**

- AC-234.1: Every message that the user types in the main conversation is captured as a
  receipt: while a command or sub-agent runs in the background, during a turn, after an
  interrupted turn, and after a refused tool call.
- AC-234.2: Results of background tasks, messages from sub-agents and from other
  sessions, and prompts that the agent has scheduled never become a receipt. An answer in
  Claude Code's question dialog does not count either; the instructions tell the agent to
  ask in an ordinary message.
- AC-234.3: While the agent itself calls the framework's input hook through a shell, a
  receipt gets no credit, as with Copilot.
- AC-234.4: A receipt belongs to one home. An approval given in one host does not count
  in the other.

## FR-235: Run unattended in Claude Code

`/sdlc-unattended` works in Claude Code by the rules of
[FR-220 to FR-232](../auto-doc-review/requirements.md).

**Definition of Done**

- AC-235.1: The first message that the user sends after a start, a resume or `/clear`
  decides the mode, before the model's turn begins. The model receives the start message
  in that turn. A background result, a compaction or a later message changes nothing.
- AC-235.2: A reviewer that Claude Code runs as a sub-agent is recognized with its type,
  model and effort, both when the agent waits for it and when it runs in the background,
  and also when it hands its report back through a separate call. Its verdict follows the
  same rules and gives the same record as with Copilot.
- AC-235.3: `--reviewer-model` accepts the names that Claude Code's sub-agents accept:
  `opus`, `sonnet`, `haiku` and `fable`. `--reviewer-effort` accepts `low` to `max`. Any
  other value is reported as invalid and the session's own model and effort are used. A
  model that Claude Code refuses at run time falls back once, as in FR-223.
- AC-235.4: After its local tests, an attended candidate is reviewed with Claude Code's
  built-in `/code-review`. The user confirms the result with the same `review-result`
  decision as for Copilot's `/review`.

## FR-236: Both hosts in one repository

**Definition of Done**

- AC-236.1: The instructions, skills and templates installed for a host name that host's
  commands, tools, variables and files only. Claude Code users are not sent to Copilot's tools, and the text for
  Copilot does not change.
- AC-236.2: Commands that the agent runs from the installed copy find their own home and
  the session of Claude Code without further options.
- AC-236.3: Copilot and Claude Code can work in the same repository at the same time.
  They share the reservations of worktrees and branches, so neither takes the checkout of
  an unattended run of the other. The refusal points to `sdlc worktree list`, which names
  the home that holds the checkout.
- AC-236.4: The progress, approvals and reviews of a work item stay in the home that
  recorded them. The other host does not continue them. It says where they are missing
  and that the work can start again there.
