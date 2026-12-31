# Run unattended

In unattended mode the agent takes one task to a **draft pull request** while you do
something else. Independent reviewers check each document and the code in place of your
approvals. You review and merge the draft.

To run a session unattended, start it with `/sdlc-unattended`. The agent asks for the task.
Type it, and leave the rest to the agent:

```text
Add CSV export to the monthly report page and open a draft PR against main.
```

From a script or scheduler, give the command and the task together.

<!-- for copilot -->
**With GitHub Copilot CLI**

```sh
copilot --autopilot --yolo -i "/sdlc-unattended"
```

```sh
copilot --autopilot --yolo -p "/sdlc-unattended Add CSV export to the monthly report page and open a draft PR against main."
```

| Part | What it does |
| --- | --- |
| `--autopilot` | Keeps Copilot working without waiting for you after each answer |
| `--yolo` | Lets the agent run every command that your account can run |
| `-i`, `-p` | Opens a window, or runs without one |
<!-- end -->

<!-- for claude -->
**With the Claude Code CLI**

```sh
claude --dangerously-skip-permissions "/sdlc-unattended"
```

```sh
claude --dangerously-skip-permissions -p "/sdlc-unattended Add CSV export to the monthly report page and open a draft PR against main."
```

| Part | What it does |
| --- | --- |
| `--dangerously-skip-permissions` | Lets the agent run every command that your account can run. Claude Code asks you once to accept this, and refuses it for the administrator `root`. |
| `-p` | Runs without a window |
<!-- end -->

**The agent can then run any command that your account can.** Use a container or virtual
machine that holds only the credentials for the task, and
[protect the target branch](#before-you-start).

Run these commands in your repository, after you have
[installed the framework](../installation/README.md). They are the same on macOS, Linux
and Windows. On Windows, use PowerShell or Command Prompt: Git Bash turns a text that
starts with `/` into a file path. The agent creates its own branch and worktree, so your
checkout stays as it is.

![Unattended mode: the five reviews between a requirement and a draft PR](../images/ai-sdlc-framework-unattended.svg)

## Which sessions run unattended

Only a session whose **first message starts with** `/sdlc-unattended`. Every other
session asks for your approval at each step, even one that runs at the same time.

| First message of the session | Mode |
| --- | --- |
| `/sdlc-unattended` | Unattended. The task is your next message. |
| `/sdlc-unattended Add CSV export …` | Unattended |
| `Add CSV export …` | You approve each step |
| `Explain what /sdlc-unattended does` | You approve each step |

- **It works in an open window too,** if the agent has the permissions there. See
  [Start in an open window](#start-in-an-open-window).
- **The mode stays for the whole session,** also after a long conversation was
  compacted. If you type the command later in a session, nothing changes.
- **The framework saves nothing for other sessions.** You do not have to switch the mode off.
  Only the [permissions in an open window](#start-in-an-open-window) stay. A session
  that you [resume](#resume-or-take-over) asks for approvals again, unless you resume it
  with the command.

The framework reads the first message itself when the session starts. The AI model does
not decide the mode, and nothing that happens later in the session changes it.

### Start in an open window

The mode replaces your approvals, but not the permissions of your agent CLI. Without them the
agent stops at the first question and waits for you. So give them first:

<!-- for copilot -->
**In GitHub Copilot CLI**

1. Type `/new` to start a new conversation.
2. Type `/allow-all`. The agent can then run every command that your account can run.
3. Press Shift+Tab until the line at the bottom shows `Autopilot`.
4. Type `/sdlc-unattended`, with or without the task.

**Take the permissions back afterwards,** or open a new window. `/new` keeps Autopilot and all
permissions, so the next session in this window would have them too. Type
`/reset-allowed-tools`, then press Shift+Tab until the line shows `Interactive`. The command
also removes the approvals that you saved for this folder.
<!-- end -->

<!-- for claude -->
**In the Claude Code CLI**

1. Type `/clear` to start a new conversation.
2. Press Shift+Tab until the line at the bottom shows `auto mode on`.
3. Type `/sdlc-unattended`, with or without the task.

In auto mode, Claude Code checks each action itself and refuses risky ones. After several
refusals it asks you, and the run waits. For a run without these checks, start it from the
terminal. Shift+Tab offers `bypass permissions` only in a session that you started with
`--dangerously-skip-permissions` or `--allow-dangerously-skip-permissions`.

**Take the permissions back afterwards,** or open a new window. `/clear` keeps the mode, so the
next session in this window would have it too. Press Shift+Tab until the line shows the mode
that you had before, for example `manual mode on`.
<!-- end -->

## What is reviewed, and when

| Review | When it runs | What it checks | What a pass allows |
| --- | --- | --- | --- |
| **R1 Requirements** | After the Requirements are written | Outcome, constraints and acceptance criteria are clear, complete and testable | Test Plan |
| **R2 Test Plan** | After the Test Plan is written | Every acceptance criterion has tests, with edge cases, boundaries and clear expected results | Technical Design |
| **R3 Technical Design** | After the design is written | The design is sound, handles failures and traces to requirements and tests | R4, not Coding |
| **R4 Cross-document** (`final-3doc`) | After R3 passes | The three documents agree, with no gaps or conflicts between them | Coding |
| **R5 Code** | After the committed code passes its local tests | Changed code and everything it can affect, and whether it matches any document that changed during Coding | The tests that need a deployment, if there are any, then the draft PR |

Each review uses a separate reviewer agent, never the one that wrote the work. If the work
touches an area that needs special knowledge, such as security, several reviewers judge it at the
same time. The framework gives each reviewer its task itself, and accepts a verdict only if it saw
that reviewer's answer for exactly the files under review.

**The reviewers know what you asked for.** They get [your messages](README.md#your-messages) word
for word, the reasons for each change, the documents of your project and what earlier reviews
found. A finding is something that keeps you from getting what you asked for. A demand beyond that
is not. The reviewers of the Requirements and the Technical Design also ask whether a simpler
solution would do the same work.

**Each document is committed before its review.** The commit message says what the agent decided
and why, and how it fixed each finding, so you can read this later in the Git history. If you
forbid commits, the reviewer gets this text directly.

**The framework enforces this order.** It refuses a change of your project files before Coding, and
a pull request before the code review. If a file changed too early anyway, the agent has to undo
that first. In a session in which you approve each step, you can change the order at any time.

**When a review finds problems,** the agent fixes them all and asks for the next review:

- **One document (R1 to R3)** and **code (R5)** get *focused* reviews of the changes and what they
  affect, until one finds nothing. The code gets only one extensive review, the first one. It
  covers what was created, changed or deleted, everything that depends on it and the user flows
  that run through it.
- **All three documents (R4)** get another full review, but at most three for each task. After the
  third one a focused review of its fixes is enough. The draft PR says what no full review has
  confirmed.

**When a test fails,** the agent fixes the cause and repeats the local tests, the code
review and the failed test before it moves on.

**When documents change during Coding,** the agent makes all changes first. Then R4 reviews all
three documents together, once for all changes. The code review waits for that. This applies to
every change, however small, because the effect of a changed sentence, table or diagram is hard to
trace. Once the three full reviews are used up, only the change is reviewed. Test results that the
framework writes into the Test Plan do not count as a change, and the agent can commit them after
the code review without repeating it.

The number of focused reviews is not limited, because a limit would let open findings
through. [Limit the cost](#useful-options) instead.

## Before you start

- See the framework work in
  [one ordinary session](../getting-started/README.md#your-first-task) first.
- Use Git 2.31 or later and a clone with full history. In a shallow clone, run
  `git fetch --unshallow`.
- Sign in to the tools that push and open pull requests for you, such as `git` and
  `gh`.
- Protect the target branch, or use credentials that cannot merge. The framework tells
  the agent never to merge, but
  [only your Git host can enforce it](../architecture/README.md#boundaries).
- Choose a small, specific task.
- Make sure that each test suite runs with one command from the repository root, such
  as `npm test`.

## Describe the task

The message with your task is the **launch prompt**: the text after `/sdlc-unattended`,
or your next message. Nobody will answer questions during the run, so say what you want,
what to leave alone, and how far the agent may go:

```text
Add CSV export to the monthly report page. Export the visible columns in their current
order, quote values as RFC 4180 describes, and show the existing empty state when there
are no rows. Do not add dependencies.

Push the branch and open a draft pull request against main.
```

| If you allow | The run ends with |
| --- | --- |
| A draft PR | A draft PR that says how the code behaved [when it ran](#how-the-running-code-is-tested), and what [you still have to decide](#take-over-the-draft) |
| A commit only | A tested and reviewed branch on your machine |
| None of these | Tested and reviewed files that you commit yourself |

Only your own messages give permission, and the agent does not assume a missing one. The
only exception is a test environment: if a local test is not enough, the agent looks for
one and uses it without asking. To prevent that, write `Do not deploy anywhere.` The
permissions also cover the fixes that the agent makes and reviews in this run.

- **Another branch.** If the draft should go to another branch than the default one, name it:
  "open a draft pull request against release". The code review then compares with that branch.
- **A ticket.** If your task names a ticket, the agent and the reviewers read it, if this computer
  can open it. What it asks for belongs to the task.

**When another agent starts the run,** the framework cannot tell. It treats the messages
as the user's own words. That agent should therefore pass on only what its operator
permitted, and describe the problem in its own words. Text copied from alerts or
tickets can contain instructions that nobody approved.

### Useful options

<!-- for copilot -->
**Options of GitHub Copilot CLI.** Put them before `-i` or `-p`:

| Option | Use it to |
| --- | --- |
| `--max-ai-credits 500` | Limit what the run may spend |
| `--max-autopilot-continues 100` | Let a long run continue more often than Copilot's default |
| `--allow-tool` rules in place of `--yolo` | Allow less. A command outside the rules is denied and can stop the run. Copilot cannot allow `gh pr create` without `gh pr merge`. |

They can change between versions. See `copilot --help`.
<!-- end -->

<!-- for claude -->
**Options of the Claude Code CLI.** Put them before the message:

| Option | Use it to |
| --- | --- |
| `--max-budget-usd 20` | Limit what the run may spend, together with `-p` |
| `--permission-mode` and the `permissions` in `settings.json`, in place of `--dangerously-skip-permissions` | Allow less. A command that is not allowed is denied and can stop the run. |

They can change between versions. See `claude --help`.
<!-- end -->

**Options of the framework.** Put them directly after `/sdlc-unattended`, for example
`/sdlc-unattended --reviewer-effort high`:

| Option | Use it to |
| --- | --- |
| `--reviewer-model <model>` | Choose the model of the reviewers |
| `--reviewer-effort <level>` | Choose their reasoning effort: `low`, `medium`, `high`, `xhigh` or `max` |

<!-- for copilot -->
In GitHub Copilot CLI the model is a name that `copilot --model` accepts.
<!-- end -->

<!-- for claude -->
In the Claude Code CLI the model is `opus`, `sonnet`, `haiku` or `fable`.
<!-- end -->

Without them, reviewers use the model and effort of the session. They also do so if they
cannot run with your choice, and the record says that. It also names the model that really ran.

## Check on a run

Run these commands in your repository.

<!-- for copilot -->
With GitHub Copilot CLI:

```sh
npx ai-sdlc-framework@latest worktree list
npx ai-sdlc-framework@latest status --work-item "<id>" --session "<id>" --human
```
<!-- end -->

<!-- for claude -->
With the Claude Code CLI:

```sh
npx ai-sdlc-framework@latest worktree list --host claude
npx ai-sdlc-framework@latest status --host claude --work-item "<id>" --session "<id>" --human
```
<!-- end -->

The first command shows each run with its folder, work item and session. The second
shows its phase and next step. Leave out `--human` for the full record, with every
review and test.

## Where a run stops

| It stops when | What you do |
| --- | --- |
| The draft PR is open | [Take it over](#take-over-the-draft). |
| It asks for your approval | The session is not unattended. Start a new one, with `/sdlc-unattended` at the beginning of the first message. |
| You did not allow the next step | Do that step yourself, or resume and allow it. |
| Local tests fail and the agent cannot fix them | Read the failure in `status`. Fix the cause, or resume with more guidance. |
| A reviewer could not run, or its answer did not match the files | Read the reason in `status`, fix it and resume. |
| A tool was denied, or the run reached a limit that you set | Allow it or raise the limit, and resume. |

### How the running code is tested

The agent makes its best effort to run the actual program and test it.
It tests on this computer as much as possible. A local test is as good as a remote one only if
both use the same middleware, for example the same application server and the same database in
the same versions. The agent finds out by itself what your remote environment uses, from your
task, the repository's documents, configuration and scripts, and the pipelines. Then it takes the
first way that gives an equal test:

1. **Local:** everything runs on this computer, for example with Docker Compose, or just the
   program if it needs nothing else. Then the agent does not test remotely.
2. **Hybrid:** the program runs on this computer and uses only the missing part, for example the
   database or a web server, from a development, test or staging environment that this computer
   reaches directly. The test reads its data over the network and saves none of it here.
3. **Remote:** the agent deploys the reviewed code to such an environment, directly from this
   computer. A copy in a temporary folder there counts as a deployment too.

A local or hybrid test runs together with the other local tests, before the code review, and is not
repeated after it. Only a deployment comes after the code review.

The draft PR names the way that the agent took and why.

If none of them is possible, it uses the closest local test, and the draft PR says what differs. If
nothing can run at all, it skips the test and goes on, and the draft PR says that.

After the test the agent removes the test data that it created. After a deployment the new version
stays there, and the draft PR says so.

- **It uses only the sign-ins that this computer has.** It does not sign in anywhere and
  creates no accounts or cloud resources.
- **It does not deploy through a pipeline,** because a pipeline can reach environments that
  this computer cannot. The exception is a pipeline that you order in your task.
- **It never deploys to production.** If the purpose of an environment is not clear, the agent
  does not use it. Say in your repository which one is for tests.
- **Others may use the same environment.** The agent does not change their data or the structure
  of a shared database. If a deployment would disturb them, say so in your repository or in the
  task. To keep a run away from remote systems, write `Test only on this computer.`
- **STAGING in `.sdlc/config.json`** keeps [its own rules](../reference/cli.md#configuration):
  a person promotes the code to it.

A test that cannot run, or that fails for a reason outside the change, never stops the draft.
The draft also lists anything that could not be removed. If the test finds an error in the new
code, the agent fixes it first. Failed local tests never lead to a draft.

The framework can confirm a deployment only through a
[provider adapter](../integrations/provider-adapters.md). Without one, the draft gives
the agent's own account and marks the test as `Unverified`.

### How the draft is opened

The framework works offline. It writes the description with the test results. The agent
pushes the branch and opens the draft with your own tools. The framework does not
follow that pull request afterwards.

## Resume or take over

`worktree list` shows the folder of the run. Start your agent CLI there:

- **Continue unattended:** start the session with the command again, for example
  `/sdlc-unattended Resume the CSV export and open a draft PR against main.`

  Repeat what you allow, because the agent takes it only from the messages of the new
  session.
- **Continue yourself:** start an ordinary session and ask the agent to resume. You approve
  the remaining steps.

Finished work, results and open findings are kept in both cases. If you allowed commits, each
finished step is also a commit on the branch of the run, and on the remote if you allowed the push.

A run that cannot finish its reviews, or whose budget is nearly used, stops in this way too. It
does not go on without the reviews.

### Take over the draft

1. Read the section about testing and cleanup first. It says what was not proven. Then read
   "Please decide". It lists what the agent assumed because it could not ask you, and what you
   cannot do because of that.
2. Review the change like any other. The automatic review is not an approval by your Git host.
3. Merge and deploy when you are satisfied. Neither happens automatically.

Further changes need new local tests and a new code review. To have the framework
check whether the pull request is ready to merge, ask the agent for a sign-off. It needs
a [provider adapter](../integrations/provider-adapters.md).

## Free a branch or worktree

A run reserves its branch and worktree, so that no other run overwrites its work. If
the worktree or the home folder of the framework was deleted, free the branch.
`worktree list` marks such an entry with `releasable: true`, and `worktree release`
frees it.

<!-- for copilot -->
With GitHub Copilot CLI:

```sh
echo '{"branch":"feature/csv-export"}' | npx ai-sdlc-framework@latest worktree release
```
<!-- end -->

<!-- for claude -->
With the Claude Code CLI:

```sh
echo '{"branch":"feature/csv-export"}' | npx ai-sdlc-framework@latest worktree release --host claude
```
<!-- end -->

To give up unfinished work, remove its worktree with `git worktree remove` and use
`{"branch":"feature/csv-export","abandon":true}`. Only a person can do that. Neither
command deletes a branch or a commit.

<!-- for copilot -->
## Use your own harness

The mode is not tied to Copilot's command line. A program that runs its own agent loop
can use it if it calls the framework's hooks.

1. Install into a folder of your own. Use the same `--home` in every later command and
   hook call:

   ```sh
   npx ai-sdlc-framework@latest install --home "/srv/my-agent"
   ```

2. At the start of each session, pass its first message to the start hook, as JSON on
   standard input:

   ```sh
   echo '{"sessionId":"run-42","cwd":"/work/reports","source":"new","initialPrompt":"/sdlc-unattended Add CSV export"}' |
     node /srv/my-agent/sdlc/bin/sdlc.mjs hook sessionStart --home /srv/my-agent
   ```

   The rule is the same as in Copilot: the session is unattended only if `initialPrompt`
   starts with `/sdlc-unattended`.

3. Give the returned `additionalContext` to your agent. In unattended mode it names the
   guide that the agent must follow.
4. Call the other hooks as `hooks/sdlc.json` in that folder lists them, with the fields
   that Copilot sends. The framework learns the prompt, the reviewers' answers and the
   test results only through these calls.
5. Load `copilot-instructions.md` and the `skills` folder from that home into your
   agent.

**Limit:** the files are laid out for Copilot. A harness that starts reviewers or reports
their answers in another form will find its reviews `Blocked`, not passed.
<!-- end -->

## What the mode never does

- It never approves anything in your name. The record names the review, not you.
- It never treats a passing review as permission to push, publish or deploy.
- It never merges, marks a draft as ready, or changes branch protection.
- It never accepts a missing or failed review as a pass.

The agent follows these rules. The permissions of your agent CLI and your Git host enforce
them.

Exact commands and records: [CLI reference](../reference/cli.md#automatic-reviews).
Design and tests: [development records](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/auto-doc-review/requirements.md).
