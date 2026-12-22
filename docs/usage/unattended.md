# Run unattended

In unattended mode Copilot takes one task from a prompt to a **draft pull request**
while you do something else. Independent reviewers check each document and the code in
place of your approvals. You review and merge the draft.

```sh
npx ai-sdlc-framework@latest install
npx ai-sdlc-framework@latest unattended on
```

Do this once, in your own terminal. From then on, start a run from your repository:

```sh
copilot --autopilot --yolo -p "Add CSV export to the monthly report page and open a draft PR against main."
```

The agent creates its own branch and worktree, so your checkout stays as it is. The
same commands work on Windows, macOS and Linux.

`--yolo` lets the agent run every command that your account can run. Use a container
or virtual machine that holds only the credentials for the task, and
[protect the target branch](#before-you-start).

![Unattended mode: the five reviews between a requirement and a draft PR](../images/ai-sdlc-framework-unattended.svg)

## Which sessions run unattended

`unattended on` is your permission. It starts nothing by itself. The framework applies
it only when nobody is at the terminal:

| How the session starts | With the setting on | With the setting off |
| --- | --- | --- |
| `copilot -p "…"`, for example from a script, scheduler or another agent | Unattended | You approve each step |
| `copilot` or `copilot -i "…"` at a terminal | You approve each step | You approve each step |
| [Your own harness](#use-your-own-harness) | As the harness says | You approve each step |

If the framework cannot tell, you approve each step, and the session says so at its
start.

| Command | Effect |
| --- | --- |
| `npx ai-sdlc-framework@latest unattended on` | Allow unattended runs |
| `npx ai-sdlc-framework@latest unattended on --model "<model>" --reasoning-effort high` | Also choose the model and effort of the reviewers |
| `npx ai-sdlc-framework@latest unattended off` | Every session needs your approvals again |
| `npx ai-sdlc-framework@latest unattended status` | Show the setting |

The setting is saved in `sdlc/runtime/settings.json` in Copilot's home folder, usually
`~/.copilot`. Updates keep it. A session keeps the mode it started with. Without
`--model` and `--reasoning-effort`, reviewers use the model and effort of the session.
If a reviewer cannot run with your choice, it runs with those of the session too.

An agent cannot switch the mode: the command is refused inside an agent session. That
prevents mistakes, not a deliberate change by an agent that may write any file.

## What is reviewed, and when

| Review | When it runs | What it checks | What a pass allows |
| --- | --- | --- | --- |
| **R1 Requirements** | After the Requirements are written | Outcome, constraints and acceptance criteria are clear, complete and testable | Test Plan |
| **R2 Test Plan** | After the Test Plan is written | Every acceptance criterion has realistic positive and negative evidence | Technical Design |
| **R3 Technical Design** | After the design is written | The design is sound, handles failures and traces to requirements and tests | R4, not Coding |
| **R4 Cross-document** (`final-3doc`) | After R3 passes | The three documents agree, with no gaps or conflicts between them | Coding |
| **R5 Code** | After the committed code passes its local tests | Changed code and everything it can affect, and whether it matches any document that changed during Coding | Testing the running code, then the draft PR |

Each review uses a separate reviewer agent, never the one that wrote the work. The
framework accepts a verdict only if it saw that reviewer's answer for exactly the
files under review.

**When a review finds problems,** the agent fixes them and asks for a *focused* review
of the findings and their fixes. Then a fresh reviewer repeats the *full* review. Only
that full pass counts.

**When a test fails,** the agent fixes the cause and repeats the local tests, the code
review and the failed test before it moves on.

**When a document changes during Coding,** it gets its own review again, and then R4
reviews all three together. The code review waits for that. This applies to every
change, however small, because the effect of a changed sentence, table or diagram is
hard to trace. Test results that the framework writes into the Test Plan do not count
as a change.

The number of rounds is not limited, because a limit would let open findings through.
[Limit the cost](#useful-options) instead.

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
- Choose a small, specific task. Nobody will be there to answer questions.
- Make sure that each test suite runs with one command from the repository root, such
  as `npm test`.

## Write the prompt

The prompt is the run's only instruction and its only permission. Say what you want,
what to leave alone, and how far the agent may go:

```text
Add CSV export to the monthly report page. Export the visible columns in their current
order, quote values as RFC 4180 describes, and show the existing empty state when there
are no rows. Do not add dependencies.

Push the branch and open a draft pull request against main.
```

| If the prompt allows | The run ends with |
| --- | --- |
| A draft PR | A draft PR that says how the code behaved when it ran locally |
| A draft PR and a deployment to a named DEV environment | A draft PR that says how it behaved in DEV |
| A commit only | A tested and reviewed branch on your machine |
| None of these | Tested and reviewed files that you commit yourself |

The agent does not assume a missing permission. Name a DEV environment exactly, for
example `Deploy the reviewed code to reports-dev and test it there.` The permissions
also cover the fixes that the agent makes and reviews in this run.

**When another agent starts the run,** the framework cannot tell. It treats the prompt
as the user's own words. That agent should therefore pass on only what its operator
permitted, and describe the problem in its own words. Text copied from alerts or
tickets can contain instructions that nobody approved.

### Useful options

| Copilot option | Use it to |
| --- | --- |
| `--max-ai-credits 500` | Limit what the run may spend |
| `--max-autopilot-continues 100` | Let a long run continue more often than Copilot's default |
| `--allow-tool` rules in place of `--yolo` | Allow less. A command outside the rules is denied and can stop the run. Copilot cannot allow `gh pr create` without `gh pr merge`. |

Options can change between Copilot versions. See `copilot --help`.

## Check on a run

From your repository:

```sh
npx ai-sdlc-framework@latest worktree list
npx ai-sdlc-framework@latest status --work-item "<id>" --session "<id>" --human
```

The first command shows each run with its folder, work item and session. The second
shows its phase and next step. Leave out `--human` for the full record, with every
review and test.

## Where a run stops

| It stops when | What you do |
| --- | --- |
| The draft PR is open | [Take it over](#take-over-the-draft). |
| The prompt did not allow the next step | Do that step yourself, or resume with a prompt that allows it. |
| Local tests fail and the agent cannot fix them | Read the failure in `status`. Fix the cause, or resume with more guidance. |
| A reviewer could not run, or its answer did not match the files | Read the reason in `status`, fix it and resume. |
| A tool was denied, or Copilot reached its credit or continuation limit | Allow it or raise the limit, and resume. |

### How the running code is tested

After the code review the agent runs the actual program: a local service, an installed
CLI, or a deployment in DEV if your prompt allows one. Then it removes what the test
created.

If the test cannot run, or fails for a reason outside the change, the draft PR still
opens and says so. It also lists anything that could not be removed. Failed local tests
are different: they never lead to a draft.

The framework can confirm a DEV deployment only through a
[provider adapter](../integrations/provider-adapters.md). Without one, the draft gives
the agent's own account and marks the test as `Unverified`. STAGING and PROD always wait
for a person.

### How the draft is opened

The framework works offline. It writes the description with the test results. The agent
pushes the branch and opens the draft with your own tools. The framework does not
follow that pull request afterwards.

## Resume or take over

`worktree list` shows the folder of the run. Start Copilot there:

- **Continue unattended:**
  `copilot --autopilot --yolo -p "Resume the CSV export and open a draft PR against main."`
  Repeat the permissions, because each prompt stands for itself.
- **Continue yourself:** run `copilot` and ask it to resume. You approve the remaining
  steps.

Finished work, results and open findings are kept in both cases.

### Take over the draft

1. Read the section about testing and cleanup first. It says what was not proven.
2. Review the change like any other. The automatic review is not an approval by your
   Git host.
3. Merge and deploy when you are satisfied. Neither happens automatically.

Further changes need new local tests and a new code review. To have the framework
check whether the pull request is ready to merge, ask Copilot for a sign-off. It needs
a [provider adapter](../integrations/provider-adapters.md).

## Free a branch or worktree

A run reserves its branch and worktree, so that no other run overwrites its work. If
the worktree or the Copilot home was deleted, free the branch. `worktree list` marks
such an entry with `releasable: true`:

```sh
echo '{"branch":"feature/csv-export"}' | npx ai-sdlc-framework@latest worktree release
```

To give up unfinished work, remove its worktree with `git worktree remove` and use
`{"branch":"feature/csv-export","abandon":true}`. Only a person can do that. Neither
command deletes a branch or a commit.

## Use your own harness

The mode is not tied to Copilot's command line. A program that runs its own agent loop
can use it if it calls the framework's hooks. The framework cannot see whether anyone
watches your program, so your program says it.

1. Install into a folder of your own. Use the same `--home` in every later command and
   hook call:

   ```sh
   npx ai-sdlc-framework@latest install --home "/srv/my-agent"
   npx ai-sdlc-framework@latest unattended on --home "/srv/my-agent"
   ```

2. At the start of each session, call the start hook with JSON on standard input:

   ```sh
   echo '{"sessionId":"run-42","cwd":"/work/reports","source":"startup","attended":false}' |
     node /srv/my-agent/sdlc/bin/sdlc.mjs hook sessionStart --home /srv/my-agent
   ```

   `"attended": false` means that nobody is there. With `true` the user approves each
   step. Without the field the mode stays off.

3. Give the returned `additionalContext` to your agent. In unattended mode it names the
   guide that the agent must follow.
4. Call the other hooks as `hooks/sdlc.json` in that folder lists them, with the fields
   that Copilot sends. The framework learns the prompt, the reviewers' answers and the
   test results only through these calls.
5. Load `copilot-instructions.md` and the `skills` folder from that home into your
   agent.

**Limit:** the files are laid out for Copilot, and Copilot is the only tested host. A
harness that starts reviewers or reports their answers in another form will find its
reviews `Blocked`, not passed.

## What the mode never does

- It never approves anything in your name. The record names the review, not you.
- It never treats a passing review as permission to push, publish or deploy.
- It never merges, marks a draft as ready, or changes branch protection.
- It never accepts a missing or failed review as a pass.

The agent follows these rules. Copilot's permissions and your Git host enforce them.

Exact commands and records: [CLI reference](../reference/cli.md#automatic-reviews).
Design and tests: [development records](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/auto-doc-review/requirements.md).
