# Run unattended

Unattended mode lets GitHub Copilot CLI take one task from Requirements to a
**draft pull request** without anyone answering along the way. Independent
reviewers check each specification and the finished code in place of
step-by-step approvals. The run stops at the draft PR. A person reviews it,
merges it and deploys it.

The run can be launched by a person or by another agent, for example an SRE
agent that turns an incident into a fix. Either way, Copilot runs the framework,
as it does in interactive mode.

It is off by default, applies only to the session you start with it, and does
not change how the framework works in your other sessions.

![Unattended mode: the five reviews between a requirement and a draft PR](../images/ai-sdlc-framework-unattended.svg)

## What is reviewed, and when

| Review | When it runs | What it checks | What a pass allows |
| --- | --- | --- | --- |
| **R1 Requirements** | After the Requirements are written | Outcome, constraints and acceptance criteria are clear, complete and testable | Test Plan |
| **R2 Test Plan** | After the Test Plan is written | Every acceptance criterion has realistic positive and negative evidence | Technical Design |
| **R3 Technical Design** | After the design is written | The design is sound, handles failures and traces to requirements and tests | R4, not Coding |
| **R4 Cross-document** (`final-3doc`) | After R3 passes | The three documents agree, with no gaps or conflicts between them | Coding |
| **R5 Code** | After the committed candidate passes its local tests | Changed code and everything it can affect, and whether it matches any document that changed during Coding | Testing the running candidate, then the draft PR |

Each review uses a separate reviewer agent, never the agent that wrote the
work. The framework accepts a verdict only if it observed that reviewer's
result for exactly the files under review.

**When a review finds problems,** the agent fixes them and asks for a *focused*
review of only those findings and their fixes. Once that is clean, a fresh
reviewer repeats the *full* review on the same files. Only that full pass
counts. A code fix also goes back through the local tests, unit tests first,
before any review.

**When a test fails,** the agent goes back to the code too. Whether the local
tests failed or the running candidate did, the agent fixes the cause, commits,
and repeats the local tests, the code review and the test that failed. Only then
does it move on to the draft PR.

**When one of the three documents changes during Coding,** for example because a
fix alters the design, that document gets its own review again, and then R4
reviews all three together. The code review cannot start until R4 has passed on
the current versions. This applies to every change, however small, because the
effect of a changed sentence, table or diagram is hard to trace. Only the code
review is limited to what a change can affect. Test results that the framework
records in the Test Plan do not count as a change.

Diagrams in the documents are reviewed like the rest of the text, so the agent
writes them as Mermaid or tables and does not create image files. If your
documents already use an image that carries real content, ask for it to be
registered with the document. Otherwise a change to that image goes unnoticed.

There is no limit on the number of rounds, because an arbitrary limit would let
unresolved findings through. Put a limit on cost when you launch instead, as
shown below.

## Before you start

- The framework is [installed](../installation/README.md), `sdlc doctor`
  reports no problems, and you have seen it work in
  [one interactive session](../getting-started/README.md#safe-first-use).
- Git is version 2.31 or later, and the clone has its full history. In a shallow
  clone, run `git fetch --unshallow` first. Reviewers need the history to
  compare your branch with its base.
- The repository's default branch is recorded in a committed
  [`.sdlc/config.json`](../reference/cli.md#configuration-and-conflicts), for
  example `{"schemaVersion":1,"defaultBranch":"refs/heads/main"}`. The code review
  compares your branch with it, and the framework does not guess the name.
- The task is small and specific enough to describe in one prompt. Nobody will
  be there to answer questions.
- If you want a pull request, Git can push and your GitHub or Azure DevOps tool
  is signed in.
- Your tests run from the repository root with one command each, such as
  `npm test`, and write only to paths that Git ignores.
- The target branch is protected, or the credentials in use cannot merge to it.
  The framework tells the agent never to merge, but its hooks advise and do not
  block. [Your host and provider enforce permissions](../architecture/README.md#boundaries).

## Start a run

### 1. Create a dedicated worktree

An unattended run needs its own linked worktree and feature branch, so it
cannot disturb your checkout or another run. From your repository:

```sh
git fetch origin
git worktree add -b feature/csv-export ../reports-csv-export origin/main
```

Start each parallel run in its own worktree. For a work item that spans
repositories, create one worktree in each.

### 2. Write the launch prompt

The launch prompt is the run's only instruction and its only source of
permission. State the outcome, the limits, and what the agent may do with Git and
DEV:

```text
Add CSV export to the monthly report page. Export the visible columns in
their current order, quote values as RFC 4180 describes, and show the existing
empty state when there are no rows. Do not add dependencies.

Commit your work to feature/csv-export, push that branch to origin, and open a
draft pull request against main.
```

| If the prompt allows | The run can end with |
| --- | --- |
| Commit, push, a DEV deployment and a draft PR | A draft PR that states how the candidate behaved in DEV, with [a limit on proof](#test-the-running-candidate) |
| Commit, push and a draft PR | A draft PR that states how the candidate behaved locally, or that it could not be tested |
| Commit only | A committed, tested and reviewed branch on your machine |
| None of these | A tested and reviewed working tree that you commit yourself |

Name the branch, the remote and the target. The agent may not infer a missing
permission. For DEV, name the environment, for example: `Deploy the reviewed
candidate to our DEV environment reports-dev and test it there.` If your DEV
pipeline builds from a pushed branch, allow the push too.

If you allow a commit, the agent commits *before* the final tests and the code
review, because a later commit is a new candidate that needs both again.

#### When another agent launches the run

The framework cannot tell who wrote the launch prompt. It treats the prompt as
the user's own words, whoever sent it. So the launching agent should:

- Include only the permissions that its operator has granted it.
- Describe the problem in its own words. Text copied from alerts, logs or tickets
  can contain instructions that nobody approved.
- Say who should review the draft PR.

### 3. Launch Copilot

Save the prompt outside the worktree, for example as `../csv-export.txt`.

macOS / Linux:

```bash
SDLC_AUTO_DOC_REVIEW=1 copilot -C ../reports-csv-export \
  --autopilot --max-autopilot-continues 100 --no-ask-user \
  --allow-all-tools --add-dir "${COPILOT_HOME:-$HOME/.copilot}/sdlc" \
  --max-ai-credits 500 \
  -p "$(cat ../csv-export.txt)"
```

Windows PowerShell:

```powershell
$CopilotHome = if ($env:COPILOT_HOME) { $env:COPILOT_HOME } else { Join-Path $HOME ".copilot" }
$env:SDLC_AUTO_DOC_REVIEW = "1"
copilot -C ..\reports-csv-export `
  --autopilot --max-autopilot-continues 100 --no-ask-user `
  --allow-all-tools --add-dir (Join-Path $CopilotHome "sdlc") `
  --max-ai-credits 500 `
  -p (Get-Content -Raw ..\csv-export.txt)
Remove-Item Env:SDLC_AUTO_DOC_REVIEW
```

| Option | Why the run needs it |
| --- | --- |
| `SDLC_AUTO_DOC_REVIEW=1` | Turns on unattended mode for this session. Copilot has no command-line flag for it. |
| `--autopilot`, `--max-autopilot-continues` | Lets Copilot continue between phases. Its default of five continuations is too few for a full run. |
| `--no-ask-user` | Stops the agent from waiting for an answer that will not come. |
| `--allow-all-tools` | Copilot denies any tool request that would normally prompt you. |
| `--add-dir` | Lets reviewers read the frozen copies of your documents, which the framework keeps in your Copilot home. |
| `--max-ai-credits` | Limits what the run can spend. Choose a value that suits the task. |

These are Copilot CLI options and can change between its versions. Check
`copilot --help` and `copilot help permissions` for yours. If your repository has
its own Copilot hooks or skills, also add `--trust-folder`, because Copilot does
not trust a new worktree yet.

`--allow-all-tools` lets the agent run any command your account can run. Use a
container, a virtual machine or another isolated environment that holds only
the credentials the task needs. To allow less, replace it with rules such as
`--allow-tool='write' --allow-tool='shell(git:*)' --allow-tool='shell(npm:*)' --allow-tool='shell(node:*)'`.
A command outside the rules is then denied, which can block the run. Copilot
cannot allow `gh pr create` without also allowing `gh pr merge`, so rely on
branch protection rather than on tool rules to prevent a merge.

## Check on a run

Run these from the repository or the worktree. `worktree list` shows the work
item and session IDs that `status` needs.

macOS / Linux:

```bash
SDLC="${COPILOT_HOME:-$HOME/.copilot}/sdlc/bin/sdlc.mjs"
node "$SDLC" worktree list
node "$SDLC" status --work-item "<work-item-id>" --session "<session-id>" --human
```

Windows PowerShell:

```powershell
$CopilotHome = if ($env:COPILOT_HOME) { $env:COPILOT_HOME } else { Join-Path $HOME ".copilot" }
$Sdlc = Join-Path $CopilotHome "sdlc\bin\sdlc.mjs"
node $Sdlc worktree list
node $Sdlc status --work-item "<work-item-id>" --session "<session-id>" --human
```

`status` prints the current phase and the exact next action. Leave out `--human`
for the full record as JSON: tests, operations, and every review with the
reason if it is `Blocked`.

## How tests are run and recorded

The Test Plan names the exact command for each local test, so the reviewer sees
it before any code exists. During Coding, `sdlc test run` runs those commands on
the frozen candidate, unit tests first, and records the exit codes. The agent
cannot type in a result. A test without a command, or one that changes the
candidate's files, is not recorded.
See [Run planned local tests](../reference/cli.md#run-planned-local-tests).

## How the draft PR is opened

The framework works offline and never contacts your Git host. It writes the PR
description with the test and cleanup results. The agent pushes the branch and
opens the draft with the tools your account already uses, such as `git` and
`gh`, and only if your launch prompt allows both. The framework does not track
that PR afterwards. The agent reports its link.

## Where a run stops

| It stops when | What you do |
| --- | --- |
| The draft PR is open | [Take over the draft](#take-over-the-draft). |
| The prompt did not allow a commit, a push or a PR | Finish that step yourself, or resume with a prompt that allows it. |
| The local tests fail and the agent cannot fix them | Read the failing tests in `status`, then fix the cause or resume with more guidance. |
| A reviewer could not run, or its result could not be matched to the files | Read the reason in `status`, fix it and resume. If only your chosen reviewer model or reasoning effort was rejected, the run first retries once with the session default. |
| A tool or permission was denied | Allow it and resume, or do that step yourself. |
| Copilot reached its credit or continuation limit | Resume with a higher limit. |

### Test the running candidate

After the code review passes, the agent runs the actual candidate, not only its
unit tests. The Test Plan says what to check and where:

- **Locally:** a local service, an installed CLI or another isolated runtime.
- **In DEV:** only if your launch prompt allows deploying to that environment.
  The framework can confirm a deployment only through a
  [provider adapter](../integrations/provider-adapters.md). Without one, the draft
  PR gives the agent's account and marks the DEV test as `Unverified`.

The agent then removes what the test created. If the test fails because of the
change, the agent [fixes it and tests again](#what-is-reviewed-and-when) before
the draft PR. The permissions in your launch prompt cover each reviewed fix, on
the same branch and DEV environment.

If the test cannot run, or its failure cannot be fixed in this run, the draft PR
still opens and says so. It also lists anything that could not be cleaned up.
Local tests are stricter: if they still fail, there is no draft PR. STAGING and
PROD always wait for a person.

## Resume or take over

- **Continue unattended:** launch again from the same worktree, with
  `SDLC_AUTO_DOC_REVIEW=1` and a prompt such as `Resume the CSV export work item`.
  Repeat the permissions to commit, push, deploy to DEV and open a draft PR.
- **Continue interactively:** start Copilot in the same worktree without
  `SDLC_AUTO_DOC_REVIEW`, and ask it to resume. You approve each remaining step.
  Finished work and its evidence are kept.

Findings stay open in both cases. Restarting a session does not clear them.

### Take over the draft

1. Read the testing and cleanup section of the PR first. It tells you what was
   not proven.
2. Review the change as you would any other. The automatic code review is not a
   provider approval.
3. If you want the framework to check merge readiness, ask Copilot for a
   sign-off. It requires a current code review, a passing test of the running
   candidate, verified cleanup and your provider's checks, so it needs a
   [provider adapter](../integrations/provider-adapters.md).
4. Merge, and deploy beyond DEV, when you are satisfied. Neither happens
   automatically.

If you ask for further changes, they need new local tests and a new code
review. The framework can prepare a refreshed PR description, but no bundled
adapter can replace an existing one safely, so paste it in yourself.

## Free a branch or worktree

A run reserves its branch and worktree until its work item is completed, so no
other run can overwrite unfinished work. If a worktree was deleted or
recreated, or its Copilot home no longer exists, run `worktree list` as shown in
[Check on a run](#check-on-a-run).

Each entry has a `state` and a `nextStep`. If `releasable` is `true`, free the
branch and then resume the work item or start a new one:

```sh
echo '{"branch":"feature/csv-export"}' | node "$SDLC" worktree release
```

In PowerShell, use `'{"branch":"feature/csv-export"}' | node $Sdlc worktree release`.

To give up on an unfinished work item, remove its worktree with
`git worktree remove`, then run the same command with
`{"branch":"feature/csv-export","abandon":true}`. Only a person can do this. The
command is refused in unattended mode. It never deletes a branch or a commit.

## Settings

| Variable | Effect |
| --- | --- |
| `SDLC_AUTO_DOC_REVIEW` | `1`, `true`, `yes` or `on` turns the mode on. Anything else leaves it off. |
| `SDLC_DOC_REVIEW_MODEL` | Optional model for the reviewers. Defaults to the session's model. |
| `SDLC_DOC_REVIEW_REASONING_EFFORT` | Optional reasoning effort for the reviewers. Defaults to the session's effort. |

They are read once, when the Copilot session starts. If either optional value
is invalid or unavailable, reviewers use the session default for **both**.

## What the mode never does

These are the rules the framework gives the agent. Copilot's permissions and your
provider's branch protection enforce them.

- It never approves anything as you. Records name the review that allowed each
  step, not a person.
- It never treats a passing review as permission to commit, push, publish or
  deploy. Only your prompt gives that.
- It never merges, promotes a draft, enables auto-merge, or changes branch
  protection, installed tools or provider settings.
- It never accepts a missing, failed or mismatched review as a pass.

For exact commands, inputs and records, see the
[CLI reference](../reference/cli.md#unattended-mode-sdlc_auto_doc_review).
Maintainers can read the
[canonical specification](../sdlc/auto-doc-review/requirements.md).
