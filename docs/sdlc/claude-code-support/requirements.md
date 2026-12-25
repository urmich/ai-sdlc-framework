# Requirements: Claude Code

Status: Implemented. See the [technical design](technical-design.md) and the
[test plan](test-plan.md).

## Overview

The framework was built for GitHub Copilot CLI. These requirements add Claude Code with
the same workflow: the same phases, approvals, reviews, commands and records. A user can
install the framework for Copilot, for Claude Code, or for both on one machine. In these
documents Claude Code means the Claude Code CLI, the only form that is supported.

An agent CLI that the framework supports is a **host**. A **framework home** is the
folder of the host that holds the installed framework and its records: `~/.copilot` or
`~/.claude`.

The hosts do not know each other. FR-237 says what that means, and every other
requirement here is read with it.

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
- AC-233.5: The manifest, hooks and records for Copilot keep their form. An existing
  Copilot installation is updated without a migration.
- AC-233.6: Claude Code support is installed with npm. The Homebrew, WinGet and
  standalone launchers install for Copilot only. They refuse another host with a message
  that names npm.

## FR-234: Only what the user types is an approval

Claude Code calls the same hook for a message that the user types and for messages that
no person wrote. Only the first kind may approve anything.

**Definition of Done**

- AC-234.1: Every message that the user types in the main conversation is captured as a
  receipt: while a command or sub-agent runs in the background, during a turn, after an
  interrupted turn, and after a refused tool call.
- AC-234.2: Results of background tasks, messages from sub-agents and from other
  sessions, and prompts that the agent has scheduled never become a receipt. An answer in
  Claude Code's question dialog does not count either, and neither does a plan that the
  user approves in plan mode. The instructions tell the agent to ask in an ordinary
  message, and to use an approved plan as input for the Requirements.
- AC-234.3: While the agent itself calls the framework's input hook through a shell, a
  receipt gets no credit. A document or message that only mentions a hook is no such call.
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
  rules of FR-220 to FR-232 and gives the record that they describe.
- AC-235.3: `--reviewer-model` accepts the names that Claude Code's sub-agents accept:
  `opus`, `sonnet`, `haiku` and `fable`. `--reviewer-effort` accepts `low` to `max`. Any
  other value is reported as invalid and the session's own model and effort are used. A
  model that Claude Code refuses at run time falls back once, as in FR-223.
- AC-235.4: After its local tests, an attended candidate is reviewed with Claude Code's
  built-in `/code-review`. The user confirms the result, and the agent records it as a
  `review-result` decision that names this review. A home refuses a new result that names
  the review of another host.

## FR-236: Both hosts in one repository

**Definition of Done**

- AC-236.1: The instructions, skills and templates installed for a host name that host's
  commands, tools, variables and files.
- AC-236.2: Commands that the agent runs from an installed copy use the home in which it is
  installed, for every host and also in a folder of its own. In Claude Code they find the
  session without further options.
- AC-236.3: Copilot and Claude Code can work in the same repository at the same time.
  They share the reservations of worktrees and branches, so neither takes the checkout of
  an unattended run of the other. The refusal points to `sdlc worktree list`, which names
  the home that holds the checkout.
- AC-236.4: The progress, approvals and reviews of a work item stay in the home that
  recorded them. The other host does not continue them. It says where they are missing
  and that the work can start again there.

## FR-237: Each host works on its own

An installation for one host is complete. It does not mention, need or look for another
host, so a user who has only one of them never reads about the other.

**Definition of Done**

- AC-237.1: No file that is installed for a host mentions another host: its name,
  commands, tools, variables, files or guide. This covers instructions, skills,
  templates, hooks, settings, package data, the command reference and all guides. The
  program code is the only exception, because every installation has the same code.
- AC-237.2: What a command or hook of an installation prints does not mention another
  host. This includes help, `doctor`, `status` and refusals.
- AC-237.3: An installation installs, runs, repairs and uninstalls on a computer that has
  never had another host. It does not read or create anything in the home of another host,
  also if its own manifest is damaged.
- AC-237.4: In the code each host has its own adapter. An adapter does not use or mention
  another one. Code outside the adapters names no host, except for the one list of
  adapters and the list of files to install. A further host needs only its adapter, its entry
  in that list, its guide and its own parts of the shared pages.
- AC-237.5: Each host has its own complete installation guide, and all of them cover the same
  topics. A page that serves all
  hosts uses neutral words. Text for one host is in a marked part, and only an
  installation for that host contains it.
- AC-237.6: Reservations of worktrees and branches belong to the repository, not to a
  host. They are the only thing that installations share, and they name a home, not a
  host.

The pages on GitHub and npm are read before a host is chosen. They may present every host,
each in its own part.
