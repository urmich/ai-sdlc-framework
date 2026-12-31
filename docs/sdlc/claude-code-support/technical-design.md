# Technical Design: Claude Code

Implements the [requirements](requirements.md). The [test plan](test-plan.md) says how
each part is tested.

## 1. One adapter for each host

Everything that belongs to one host is in its adapter, `src/host-copilot.mjs` or
`src/host-claude.mjs`:

- the home: variable, default folder, instructions file and, if hooks go there, settings
- the names of the hooks, and how they are registered
- a function that translates a hook call, and one that writes the answer
- which messages are the user's own, and how to read the typed text from them
- the name of the built-in code review
- the words that the installed instructions use, and the host's guide

An adapter does not import or mention another one. `src/hosts.mjs` lists them and selects
one for a command. No other module names a host: it asks the selected adapter. To support
another host, add an adapter and its guide and put both into the lists.

The rest of the framework works on one form of hook call, which the framework defines. An
adapter translates each call into that form first. Approvals, unattended mode, reviews and
records therefore have one implementation.

`Store` carries the adapter as `store.host`. The ownership manifest of a home names its host
(`"host": "claude"`), except that of a Copilot home. No record, event or work item does,
because each home belongs to one host. A manifest without the field belongs to Copilot, as before the
field existed. A program that opens a home without naming a host gets the adapter from
that manifest.

### 1.1 Which host and home a command uses

1. `--host` and `--home`, if given.
2. With `--home` alone, the host in the manifest of that home.
3. An installed copy uses the home in which it is installed. Commands that the agent runs
   need no option because of this.
4. Otherwise Copilot, with `COPILOT_HOME` or `~/.copilot`.

If the manifest is lost or damaged, `installedFor` in the installed `package.json` says
which host the home belongs to.

A command whose host differs from that of the home ends with `HOST_MISMATCH`. The
message names the selected host and says that the home belongs to another one, but not to
which.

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
is not a receipt, and the agent is told why. Text in the form of a task notification is
checked too, so the agent cannot schedule the result of a reviewer. A user who types exactly the same text has to
word it differently.

**Question dialogs and plan mode.** An answer in the question dialog calls no
`UserPromptSubmit`, and neither does a plan that the user approves in plan mode. If the
user also clears the context, Claude Code starts a new session with the agent's plan as its
first message, again without that hook. None of these is a receipt. `sdlc init` then
refuses until the user has written a message, and says so. The installed instructions tell
the agent to use the plan as input and to ask for approval in a message.

**Commands that are still running.** The general rule takes the credit from a receipt while
any shell command is pending that the gate could not classify, until the command reports
its end. Claude Code reports no end when the user interrupts or refuses a command, so this
rule would lose approvals. In a Claude home only a command that calls the framework's input
hook counts, and it ends at the latest with the turn (`Stop`).

This keeps an agent from approving its own work by accident or by the direct way. It is
not a security boundary: a program that runs under the user's account can write to the
records of that user.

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

The adapter turns them into the framework's form of a reviewer's result, which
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

## 6. Installed instructions and guides

There is one source for all hosts, and the installer writes the version for one host from
it. The rules of the workflow therefore cannot drift apart, and the user sees one CLI only.

- **Instructions, skills and templates** contain a placeholder such as
  `{{REVIEW_COMMAND}}` where the hosts differ. The adapter has the words for it.
- **Guides** use neutral words. What only one host needs is in a marked part:

  ```markdown
  <!-- for claude -->
  In Claude Code the built-in review is `/code-review`.
  <!-- end -->
  ```

  `<!-- for repository -->` marks text for readers who have not chosen a host, such as the
  choice itself. The marks are invisible on GitHub and npm, which show all parts. An
  installation gets only the parts of its host, without the marks. An unknown reader or an
  incomplete part stops the installation.
- **Installation guides** are complete for one host each, `docs/installation/copilot-cli.md`
  and `docs/installation/claude-code.md`. The guide of another host is not installed.
- **`package.json`** is installed without the description, keywords and scripts of the npm
  page.

Nothing is searched and replaced in a text. A new sentence about one host in a shared place
makes T-250 fail until it has a placeholder or a marked part.

Rejected: two complete sets of instructions. Every change to the workflow would have to be
made twice, and a forgotten one would give the users of one host other rules.

Rejected: naming both hosts side by side, for example in a table. The user of one host
would have to sort out what applies, and so would the agent that reads the page.

## 7. Two hosts, one repository

Worktree reservations are stored in the Git directory of the repository and name the home
that holds them. This already works between two homes, so it works between two hosts
without either of them knowing the other.
Work items, receipts and reviews are in the home and are not shared. The repository
contains only the manifest of a work item. A home that finds a manifest without its own
records says that the work was started elsewhere, and that it can start again here.

## 8. Verification

`test/claude-cli` runs the packaged framework inside the real Claude Code, in a pinned
version, on the four systems on which Copilot is tested. A script plays the model. No
account, key or paid service is involved. The folder has only Claude Code, so it also
shows that no other CLI is needed. The sessions of all CLIs play the same steps, from
`test/cli-sessions`: a dialect turns each step into the tool calls of the CLI, and a
protocol module speaks to it as its model provider. The other tests replay calls that
were recorded from the same version.

A new Claude Code version can change a hook without notice. The pinned version is raised
in a pull request, which then shows what changed. `doctor` names the version that was
tested.

### Evals

A script that plays the model shows that the CLI and the framework work together. It cannot
show whether a changed sentence makes a real agent or reviewer work worse. The evals in `evals/`
can, for every supported CLI:

- `evals/evals.mjs` holds the tasks and what must be true afterwards, `evals/run.mjs` starts the
  real CLI in a fresh copy of an example project, and `evals/judge.mjs` decides from the files, the
  Git history and the answer, without a model.
- `evals/baseline.json` holds the accepted runs. More reviews, time or cost than 1.5 times the
  highest accepted number, twice, counts as worse.
- `test/session-lessons.mjs` connects each sentence that a real session needed with its eval. T-275
  and T-239 fail if such a sentence is gone, without a model.
- T-276 judges saved good and bad answers, so the evals themselves are tested in CI.

They need a signed-in CLI and cost money, so CI does not run them, and they are not in the npm
package. The [Test Plan](test-plan.md#evals) says when to run them and keeps the results.

## 9. Traceability

| Requirement | Design | Tests |
|---|---|---|
| FR-233 | 1, 1.1, 2.1 | T-243, T-248, T-249, T-251, T-254, T-260 |
| FR-234 | 3 | T-244, T-248, T-251, T-253, T-254, T-255, T-258, T-259, T-278 |
| FR-235 | 4, 5 | T-245, T-246, T-248, T-251, T-252, T-254, T-256, T-276, T-279 |
| FR-236 | 1.1, 6, 7 | T-247, T-248, T-253, T-257, T-275 |
| FR-237 | 1, 1.1, 6, 7 | T-243, T-247, T-250, T-253, T-257, T-260 |
| [FR-226, FR-229 and FR-238](../auto-doc-review/requirements.md) with a live model | 8 | T-275, T-276, T-277, T-279 |
