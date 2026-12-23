# Technical Design: Claude Code

Implements the [requirements](requirements.md). The [test plan](test-plan.md) says how
each part is tested.

## 1. One adapter for each host

`src/hosts.mjs` holds everything that differs between Copilot and Claude Code:

- the home: variable, default folder and instructions file
- the names of the hooks, and how they are registered
- the session variable of the agent's shell
- a function that translates a hook call, and one that writes the answer
- the words that the installed instructions use

Everything else works on one form, the hook payload of Copilot. The Claude adapter
translates each call into that form before the rest of the framework sees it. Approvals,
unattended mode, reviews and records therefore have one implementation. Copilot's adapter
passes the payload on unchanged.

`Store` carries the adapter as `store.host`. Only the ownership manifest of a Claude home
names its host (`"host": "claude"`). No record, event or work item does, because each
home belongs to one host. Copilot's files have no new field.

### 1.1 Which host and home a command uses

1. `--host` and `--home`, if given.
2. With `--home` alone, the host in the manifest of that home.
3. An installed copy inside a Claude home uses that home. Commands that the agent runs
   need no option because of this.
4. Otherwise Copilot, with `COPILOT_HOME` or `~/.copilot`.

A command whose host differs from the manifest of the home ends with `HOST_MISMATCH`.

## 2. Hooks

| Claude Code | Framework | Translation |
|---|---|---|
| `SessionStart` | `sessionStart` | Waits for the first message, section 4. After a compaction it only repeats the start message |
| `UserPromptSubmit` | `userPromptSubmitted` | Section 3 |
| `PreToolUse` | `gate` | Tool names and arguments |
| `PostToolUse`, `PostToolUseFailure` | same | Tool names, arguments and, for sub-agents, the result |
| `PreCompact`, `Stop`, `SessionEnd` | `preCompact`, `agentStop`, `sessionEnd` | None |

Tools get the names that the gate already knows: `Agent` becomes `task`, `Read` becomes
`view`, `Bash` becomes `bash` also on Windows. Tools that only affect the conversation,
such as the task list, count as reading. Unknown tools stay unknown.

Each hook runs `node` with an argument list, without a shell, and carries `--host claude`
and `--home`. `onFailure` is `continue` and each hook has a time limit, so the framework
never stops Claude Code. An advisory of the gate is returned as `systemMessage`, other
context as `additionalContext`.

### 2.1 settings.json

Claude Code reads hooks from `settings.json`, which belongs to the user.
`src/claude-settings.mjs` adds one group per event at the end of the event's list. A
handler is the framework's if its first argument is the installed command of this home.
No further ownership record is needed: an update replaces those handlers and an uninstall
removes them, also if the user moved or changed them. All other content keeps its order.
The file is written again with the user's indentation.

The change goes through the same steps as every installed file: planned first, checked
for concurrent edits, written atomically and undone if a later step fails.

## 3. Approvals

Claude Code calls `UserPromptSubmit` for typed messages and for messages that no person
wrote, and does not say which it is:

| Origin | What the hook receives |
|---|---|
| Typed by the user | The text |
| Result of a background command or sub-agent | `<task-notification>…` |
| Message of a sub-agent | `<agent-message from="…">…` |
| Message of another session | `<cross-session-message from="…">…` |
| Prompt that the agent scheduled | The text that the agent wrote, without a mark |

The adapter recognizes the marked forms by their tag. For scheduled prompts it keeps the
digest of every text that the agent passes to a scheduling tool, and those that `Stop`
lists as scheduled, in `scheduled-prompts.json` of the home. A prompt with such a digest
is not a receipt, and the agent is told why. A user who types exactly the same text has to
word it differently.

With Copilot, a receipt loses its credit while any shell command is pending that the gate
could not classify, until the command reports its end. Claude Code reports no end when
the user interrupts or refuses a command, so this rule would lose approvals. In a Claude
home only a command that calls the framework's input hook counts, and it ends at the
latest with the turn (`Stop`).

This keeps an agent from approving its own work by accident or by the direct way. It is
not a security boundary: a program that runs under the user's account can write to the
records of that user, with either host.

Rejected: blocking receipts while any tool, sub-agent or background task is active. Real
sessions lost typed approvals because of it, and a detached process could still avoid it.

## 4. Unattended mode

`SessionStart` does not contain the first message. For `startup`, `resume`, `clear` and
`fork` the hook therefore stores only that the session waits for it. The mode is off. The
first `UserPromptSubmit` that the user typed decides, in the same locked update that
stores the generation, and returns the start message as `additionalContext`. The model
receives it with that message. Claude Code hands the message over as typed, also in a
window.

A session that is not waiting ignores the command, so a later message cannot switch the
mode on. A new `SessionStart` before the first message replaces the waiting state.

## 5. Reviewers

A sub-agent's result reaches the framework in one of three ways:

| How it runs | Where the result is |
|---|---|
| The agent waits for it | `PostToolUse` of `Agent`, status `completed` |
| In the background | `PostToolUse` with status `async_launched` and an ID. Later a `<task-notification>` with that ID, the status and the result |
| It calls `SubagentHandback`, for example in auto mode | `PostToolUse` of that call inside the sub-agent, with its ID. The other two then contain only a closing remark |

The adapter turns them into the results of Copilot's `task` and `read_agent`, which
[unattended mode](../auto-doc-review/technical-design.md) already evaluates. A report that
was handed back is kept in the session's folder under the sub-agent's ID until the result
that belongs to it arrives, and then replaces its text. In a notification Claude Code
escapes the result and the description, so a task cannot forge another task's fields.

**Model.** The `Agent` tool accepts only `opus`, `sonnet`, `haiku` and `fable`, and
answers with a full name such as `claude-haiku-…`. A full name that contains the
requested name confirms it. A different one is reported as it is, and the review is
refused like any other conflict. If the plan names no model, the record says
`session-default`, because the agent does not get to see the name. `parentSessionModel`
is reduced to its short name, and other models are refused there: a fallback without a
model uses the session's own.

**Refusals.** An unknown model at the provider ends the sub-agent with
`model_not_found`. The adapter reports it as an unavailable model, which starts the one
fallback of FR-223.

## 6. Installed instructions

The assets are shared. Where the hosts differ, they contain a placeholder such as
`{{REVIEW_COMMAND}}`, which the installer replaces with the words of the host from
`src/hosts.mjs`. Nothing is searched and replaced in the text, so a new sentence about
Copilot is not translated silently: the test of section 8 fails until it has a
placeholder.

## 7. Two hosts, one repository

Worktree reservations are stored in the Git directory of the repository and name the home
that holds them. This already works between two homes, so it works between two hosts.
Work items, receipts and reviews are in the home and are not shared. The repository
contains only the manifest of a work item. A home that finds a manifest without its own
records says that the work was started elsewhere, and that it can start again here.

## 8. Verification

`test/claude-cli` runs the packaged framework inside the real Claude Code, in a pinned
version, on the four systems on which Copilot is tested. A script plays the model. No
account, key or paid service is involved. Both CLIs play the same steps, from
`test/cli-sessions`: a dialect turns each step into the tool calls of the CLI, and a
protocol module speaks to it as its model provider. The other tests replay calls that
were recorded from the same version.

A new Claude Code version can change a hook without notice. The pinned version is raised
in a pull request, which then shows what changed. `doctor` names the version that was
tested.

## 9. Traceability

| Requirement | Design | Tests |
|---|---|---|
| FR-233 | 1, 1.1, 2.1 | T-243, T-248, T-249 |
| FR-234 | 3 | T-244, T-248 |
| FR-235 | 4, 5 | T-245, T-246, T-248 |
| FR-236 | 1.1, 6, 7 | T-247, T-248 |
