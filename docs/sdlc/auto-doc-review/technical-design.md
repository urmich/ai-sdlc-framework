# Technical Design: Unattended mode

Status: Implemented.

Implements the [requirements](requirements.md) and is verified by the
[test plan](test-plan.md). The [user guide](../../usage/unattended.md) shows the
flow as a diagram.

## 1. Overview

In unattended mode one [launch prompt](requirements.md#overview) takes a task from
requirements to a draft pull request. Independent reviewers replace the user's approval at three points:
Requirements to Test Design, Test Design to Technical Design, and Technical Design
to Coding. A code review replaces the user's review of the candidate. Every other
permission still comes from the launch prompt.

| Part | Module | Section |
|---|---|---|
| The command, the mode of a session, receipts | `src/unattended.mjs`, `src/hooks.mjs`, the [adapter](../claude-code-support/technical-design.md#1-one-adapter-for-each-host) of the agent CLI | [2](#2-how-a-run-starts) |
| Review attempts, snapshots, verdicts | `src/doc-review.mjs`, `src/gate.mjs` | [3](#3-reviews) |
| Specification changes during Coding | `src/doc-review.mjs`, `src/recovery.mjs` | [4](#4-specification-changes-during-coding) |
| Approval from a review, and its proof | `src/decisions.mjs`, `src/authority.mjs`, `src/audit.mjs` | [5](#5-approval-from-a-review) |
| Separate worktrees | `src/store.mjs`, `src/git.mjs` | [6](#6-separate-worktrees) |
| Local test runs | `src/planned-tests.mjs` | [7](#7-local-tests) |
| Code review | `src/doc-review.mjs`, `src/validation.mjs` | [8](#8-code-review) |
| Order of the stages, delivery of reviews | `src/unattended-rules.mjs`, `src/early-changes.mjs`, `src/review-task.mjs` | [9](#9-the-order-is-enforced) |
| Test of the running candidate, cleanup | `src/runtime-validation.mjs` | [10](#10-runtime-test-and-cleanup) |
| Draft pull request and sign-off | `src/pr.mjs`, `src/pr-description.mjs` | [11](#11-draft-pull-request) |
| Next action, status, resume | `src/recovery.mjs` | [12](#12-recovery-and-guidance) |

Two rules hold in every section:

- **Evidence comes from an observer, not from the agent.** The framework's hooks
  see the reviewer start and answer, and its own runner sees a test exit. What the
  agent merely states earns no credit.
- **Missing evidence stops the step.** An error, a timeout or an unclear answer
  never counts as a pass.

## 2. How a run starts

```text
first message of a session  →  sessionStart hook: does it start with /sdlc-unattended?
                                 yes → unattended, saved in this session
                                 no  → the user approves, as always
```

### 2.1 The command

```text
/sdlc-unattended [--reviewer-model ID] [--reviewer-effort LEVEL] [task]
```

`sessionMode()` in `src/unattended.mjs` compares the text. It is a pure function without
a model, a file or a process lookup, so the same message always gives the same mode.

- The message must start with the command. Upper and lower case are equal. The options
  follow the command directly; everything after them is the task.
- The command anywhere else, or as part of another word, does not count. A user can
  therefore ask about it, or paste a text that contains it, without starting a run.
- Without the task, the agent asks for it. The next message is then the launch prompt.

### 2.2 What the agent CLI passes on

This is different for every agent CLI, so it is in the CLI's adapter. This section describes
Copilot's, `src/host-copilot.mjs`.

Copilot gives the first message to the `sessionStart` hook as `initialPrompt`. The text
depends on how the session was started:

| Start | `initialPrompt` |
|---|---|
| `copilot -p "…"` | The message as typed |
| `copilot -i "…"`, or typed in the window | If the message names the command anywhere, the text of the `sdlc-unattended` skill, together with the message |

In a window the message arrives in one of two forms:

- If it starts with the command and names no other skill, the task stands inside the
  skill's context, as its arguments.
- Otherwise the whole message stands behind the texts of all the skills that it names.

`typedMessage()` of the adapter restores what the user typed from both forms, and
`sessionMode()` then applies the rule of 2.1 to it. Text in any other form is taken as
typed, so the mode stays off.

The skill exists because Copilot's window refuses commands that it does not know. Its
text decides nothing: it tells the agent to follow the mode that the framework
announced. `disable-model-invocation` keeps a model from starting it.

Another agent CLI needs an adapter that finds the first message, translates its hooks and
recognizes its reviewers. The
[design for Claude Code](../claude-code-support/technical-design.md) describes one. A
program that calls the hooks itself passes the message as `initialPrompt`.

Rejected alternatives:

- **A saved setting.** It applies to every session of the user, also to those in which
  they want to approve each step.
- **A command-line option of our own.** Copilot refuses options that it does not know.
- **An environment variable.** The user would have to set and unset it around each
  start, in a different way on each system.
- **Recognizing `copilot -p` in the process list.** How Copilot was started does not say
  what the user wants. An unattended task can also start in a window.
- **The agent or the model decides.** The mode replaces the user's approval, so the
  choice must be the user's, and a weak model must not be able to misread it.

### 2.3 What the session keeps

The hook stores the result in the session file as an immutable generation: enabled
or not, requested model and effort, a digest, and the time. Later commands read
only this record. Nothing that is typed later, or set in the agent's shell, changes the
mode, and it survives a compaction of the conversation.

- A resumed session is decided again, from the message that resumes it, and gets a new
  generation. A person who resumes an unattended session without the command gets the
  approvals back. Earlier generations stay available as proof of earlier approvals: 32
  in the session file, all in `doc-review-generations/`.
- Copilot starts sub-agents without a `sessionStart` hook, so they have no mode. A
  `sessionStart` hook that the agent runs itself is recorded as uncredited and changes
  nothing.
- A startup token is published before the session file is updated. Until both
  match, no review can approve anything. An interrupted start therefore never
  leaves an old mode active.
- Copilot runs the start and first-prompt hooks together. Each waits up to three
  seconds for the session file, so a slow disk does not cost the run its mode or
  its launch prompt. Their time limits, 15 and 5 seconds, leave room for these waits.

**Receipts.** Only what the user typed becomes a receipt:

- If Copilot added the text of the command's skill, the receipt holds the digest of the
  restored message. A decision may quote either form. This also holds in an ordinary
  session, for an approval that only mentions the command.
- In autopilot, Copilot sends a message of its own when the agent stops before the task
  is complete. It creates no receipt, so the launch prompt stays the current one.
- When Copilot answers `ask_user` for an absent person, that is not user input either.
  An unattended session records no receipt for any `ask_user` answer.
- Copilot puts `User responded: ` in front of the answer of a person who is present. The
  receipt holds the answer without it, and none is created for a dismissed question or an
  empty answer. A decision may quote either form.

### 2.4 Reviewer model and effort

`resolveDocReviewDispatch()` uses the requested model and effort if they work and
otherwise falls back to the session's own:

| Model | Effort | Reviewer runs with |
|---|---|---|
| valid | valid | both as requested |
| valid | not set | requested model, session effort |
| not set | valid | session model, requested effort |
| not set | not set | session model and effort |
| rejected, or effort rejected | any | session model and effort, recorded as a fallback |

- **Session model and effort.** Each CLI reports them in another way, so `sessionModel` of
  its adapter supplies them. Before each command of an unattended session the hook stores
  them in the session file as `hostModel`, because the user can change them at any time.
  `prepare` passes them on as explicit values. Without them, a CLI may choose a smaller model
  for a sub-agent.
- **Model that ran.** `ranModel` of the adapter reads it from the CLI's records, not from
  the reviewer's text. It becomes `actualModel` in the review. If it is not the planned one,
  it is also the effective model. A CLI may write its record a little late, so the hook waits
  up to two seconds for it.
- An invalid value falls back at once, and the start message says so. If the agent CLI
  refuses a valid one for a reviewer, one retry is allowed, only after an observed
  refusal of exactly that invocation.
- On a fallback, the session's model is passed explicitly if it is known and was not
  itself refused.
- The record separates requested from effective values. `modelConfirmed` is true
  only if the CLI accepted an explicit model or reported which one ran. What the
  reviewer says about itself is not evidence.

## 3. Reviews

### 3.1 The five reviews

| Review | Scope in the CLI | Runs in | A pass allows |
|---|---|---|---|
| R1 Requirements | `per-doc`, `requirements` | Requirements | Test Design |
| R2 Test Plan | `per-doc`, `test-plan` | Test Design | Technical Design |
| R3 Technical Design | `per-doc`, `technical-design` | Technical Design | R4 |
| R4 All three documents | `final-3doc` | Technical Design | Coding |
| R5 Code | `candidate-review` | Coding, after the local tests | Runtime test, then the draft |

R4 also runs during Coding, for specifications that changed there
([section 4](#4-specification-changes-during-coding)).

### 3.2 One attempt

1. **`prepare`** freezes the input, stores the reviewer's [complete task](#37-what-the-reviewer-knows),
   and returns the number of the review with a short line. A document has to be
   [committed](#38-commit-before-the-review) first. An earlier open attempt for the same scope
   is superseded. Only the session that prepared an attempt can finish it. If that session has
   ended, the next one prepares the review again, and `finalize` and the next action say so.
2. **The agent starts the reviewer** as a sub-agent with that line, and the framework
   [puts the task in its place](#9-the-order-is-enforced). The
   `postToolUse` hook compares the prompt, reviewer, model and effort with the
   prepared attempt and saves the verdict that it sees. A review in the background
   is matched through its handle when the agent collects it.
   `reviewDispatchMismatch()` names what differs. The hook tells the agent at once, and
   `finalize` repeats it, so that a lost answer has a visible cause.
3. **`finalize`** closes the attempt with `Passed`, `ChangesRequired` or `Blocked`.
   It refuses a verdict that the hook did not see, a superseded attempt, a pass for
   changed input, and a pass with findings. It takes model, effort and fallback from the
   observation if the agent leaves them out.

**Findings of an earlier version.** Agents often correct a finding before they record it.
Observed findings therefore count although the documents or the code have changed. They
approve nothing, and the next focused review covers the correction. The rejected
alternative, `STALE`, threw away correct findings and needed one more review.

The latest finalized attempt counts. A newer `ChangesRequired` or `Blocked` cancels
an earlier pass, and any pending approval built on it, even if nothing changed.
A reviewer that fails or returns no verdict is `Blocked`, never a pass and never an
endless retry. Superseded records move to `doc-review-archive/`, so long review
loops stay within the 256 KiB working set.

### 3.3 Frozen input

A snapshot set covers every registered document of the reviewed roles in all bound
repositories. Each document is stored by its SHA-256 under `snapshots/`. The set's
digest also covers registration, member repositories and manifest revision. The
review record holds only that digest, so it stays small for any number of
documents.

The reviewer reads the snapshots, not the working files, and returns `Blocked` if
it cannot. `finalize`, and later the approval, compute the set again. An edit, a new
registration, even of identical content, or a new member repository makes a pass
stale.

### 3.4 Full and focused

`reviewDispatchBreadth()` in `src/doc-review.mjs` decides what an attempt covers. The
agent cannot ask for more or less.

| Review | Full reviews for a work item | After findings | What completes it |
|---|---|---|---|
| R1 to R3 | 0 | Focused | A focused review without findings |
| R4 | At most 3 | Full, after the third focused | A full review without findings. After the third, also a focused one. |
| R5 | 1, the first | Focused | A review without findings |

- **Counter.** `reviewed` in `doc-reviews/sequences.json` keeps the last review of each
  scope and the IDs of its full reviews. Only an observed `Passed` or `ChangesRequired`
  counts. If the file is lost, the count is restored from the records and the archive.
  `earlierFullReviews` in an R4 record shows whether its focused pass may open Coding.
- **Task of a focused review.** It checks that each finding is fixed, and then every change
  since the last review and what it makes wrong anywhere. It reports a problem in an unchanged
  part only if a change caused it.
- **Input of a focused review.** For documents, `changes` lists each changed artifact with
  the snapshots before and after. Before the first review, the earlier version comes from
  the merge base with the default branch. For code, `reviewedRevisions` names the commits
  of the last review.
- **Rating step.** `RATING` is the last line of every task: the reviewer rates its review and
  improves it before it answers. The rating itself is not part of the result.
- **Open points.** If no full R4 confirmed the last state, `openSpecificationReview()` adds
  a line to the runtime section of the draft.

Rejected alternatives:

- **A fresh full review after every clean focused one.** A reviewer that reads everything again
  nearly always finds something new, so the work did not end.
- **A focused R4 between two full ones.** It read the same three documents, and the full review
  after it covered the same fixes again.

Findings are kept between rounds, up to 64 findings and 16 KiB. Text that looks
like a credential is replaced, and long entries are shortened. If any detail was
lost, the next focused review covers the full scope. A missing stored finding stops it.
A finding is never dropped silently. A new cycle, an interruption or an archived
record does not clear open findings.

R4 starts from a current R3 pass. After R4 reports findings, fixes in any of the
three documents return to R4 without repeating R3.

### 3.5 Choosing the reviewer

The agent picks one to four reviewers that its host offers, by their descriptions:
independent of the author, able to read the input, and able to run without a user. It names
its choice and one sentence for each in `prepare`. No reviewer name is built in, because hosts and plugins
differ. The reviewer gets no rights that the host did not already give it.

`isReadOnlyReviewTask()` in `src/gate.mjs` recognizes review calls, so repeated
reviews do not use up the budget for unmanaged tool calls.

### 3.6 Reading the host's answer

Agent CLIs return a sub-agent's result in several shapes: plain text, structured
fields, several text blocks, or a background handle first and the result later.
`src/doc-review.mjs` reads them by three rules:

- Status, identity and model come only from the host's own fields and native
  header. Text by the reviewer supplies the verdict and findings, nothing else.
- Every identity, status or model that the host reports must agree. A contradiction
  gives no credit, wherever it appears.
- A late or repeated answer to an attempt that is no longer open changes nothing.

### 3.7 What the reviewer knows

In live runs the reviewers did not know what the agent knew, and their task did not say when
something is no finding. Each fix then led to a new demand, and the reviews did not come to an
end. `prepareDocReview()` therefore puts this into the task:

| Input | Source | In |
|---|---|---|
| `userRequest` | The messages of the user, word for word ([section 9](#9-the-order-is-enforced)) | Every review |
| `projectDocuments` | The paths of up to 40 Markdown files in each repository that are no document of this work. `git ls-files -z`, because without `-z` Git writes names with other than ASCII letters in quotes and as numbers | Every review |
| `earlierFindings` | The findings of all earlier reviews of the work item. The reviewer must not demand the opposite | Every review |
| `commits` | The messages of the commits since the last review of this scope, or since the work began | R1 to R4 |
| `relatedSpecifications` | The paths of the other documents of the work item | R1 to R3 |
| `causeOfChange` | The findings of the code review that led to the change of a document | R4 during Coding |

- **What is no finding.** The task has these rules as fixed sentences: nothing beyond the
  request, no mechanism for a rare case that destroys no data, no stricter test than its case
  needs, and nothing about AI SDLC itself. The code reviewer also learns that the time at which a
  test runs is no finding, and that one failure of a test is proof enough.
- **A ticket.** The reviewers of the documents read a source that the request names. If they
  cannot open it, they trust the document. The code reviewer does not get this sentence,
  because the documents are its context.
- **The simplest solution.** Until R1 and R3 have passed, their reviewer writes
  `COMPARISON_OF_SOLUTIONS` into its result: the chosen solution, the simplest one that can do the
  work, and which is better. It is a field of the result, because reviewers passed over the same
  question when they did not have to answer it. After a pass it is not asked again, so finished
  work is not repeated.
- **Wording.** Each sentence was tested with live models. `test/session-lessons.mjs` lists them
  with what went wrong without them, and with the eval that shows it.

### 3.8 Commit before the review

`commitsForReview()` refuses to prepare R1 to R4 until each reviewed document is committed. The
message is the only place in which the agent says what it decided and why, and it stays in the
history of the project.

- The newest message needs a text below its title. After findings the messages together have to
  name each one by its number, `Finding 1: …`. The numbers are read from the whole message, and
  the reviewer gets at most the first 16,000 characters of each one. The refusal says what is
  missing, and that `git commit --amend` corrects it, or a further commit if the last one is
  already pushed.
- A document that was there before the work and did not change needs no commit. Recorded
  test results need none either: `hasUncommittedText()` compares the Test Plan without them.
- If the user forbids commits, `prepare` takes the text as `changes`.

## 4. Specification changes during Coding

A small change of wording can change what the code must do, and its effect cannot be
traced as in code. So a changed specification is reviewed again together with the
others, however small the change is.

`pendingSpecificationReview()` in `src/doc-review.mjs` decides what is missing:

1. **Baseline.** The snapshots of the latest R4 pass in this Coding phase, or else
   those of the approval that covered each document.
2. **Comparison.** Each registered document is compared by content, the Test Plan
   without its recorded results, and an image by its bytes.
3. **R4** is the only review. The agent makes all changes first, so one review covers them, and
   no document is reviewed alone. The reviewer gets the approved and the current version and the
   cause of the change. Its pass is the next baseline.
4. **R5** is refused until then. It then compares the approved with the current
   text and reports requirements that were removed or weakened without need as blocking.

Work stays in Coding, and these passes approve no phase change. Test results that
the framework writes into the Test Plan do not count as a change. Diagrams belong
in the document text. A registered image is reviewed like any document.

Rejected alternatives: returning to an earlier phase would discard the Coding
authority and its evidence for every correction. A review of each changed document before R4
read the same text twice. Relying on R5 alone would check a
document only where the code touches it.

## 5. Approval from a review

### 5.1 Record

`decision prepare --delegated` and `decision apply --delegated` accept only the
three specification transitions. The resulting event carries `delegatedDocReview`
in place of the receipt fields. The schema allows one or the other, never both, so
an approval by review cannot look like an approval by a user.

`delegatedDocReview` names the approving session and its generation, the passing
review, for Coding also the R3 review that R4 started from, and digests of each
review and of all documents that the next phase relies on.

- `prepare` and `apply` both check that the session is unattended, that the review
  is still the latest pass, and that nothing changed in between.
- A pending decision made one way cannot be applied the other way. Applying the
  same decision twice returns the first result.
- A person can always approve a phase themselves. That needs no override and is
  recorded as their approval.

### 5.2 Proof on this machine

The event is committed, but the sessions and reviews behind it are local.
`verifyDelegatedProvenance()` compares them:

| Result | Meaning | Effect |
|---|---|---|
| `verified` | Sessions, reviews and snapshots exist here and match | The approval can grant the phase, if it is not revoked, expired or out of scope |
| `unverified` | The event is valid, but its local records are missing, as in another clone | Visible in `sdlc check`; grants nothing until confirmed or approved again |
| `inconsistent` | A local record contradicts the event | `sdlc check` and `sdlc audit replay` fail; grants nothing |

`phaseAuthority()` treats every delegated approval as not granted unless it is
passed a `verified` result. Its callers in `decisions`, `validation`, `gate`,
`operations`, `policy` and `recovery` compute that result first. Replay checks
before it writes, so a contradicting event never reaches local state.

## 6. Separate worktrees

Each unattended task writes in its own linked Git worktree on its own branch. The
agent creates it from the user's checkout before it writes anything, so the user
does not have to prepare one. Admission checks Git itself, not names or paths that
the caller supplies. It refuses the primary checkout, a shared or detached branch,
the default branch, overlapping worktrees and shallow clones.

**Reservation.** The worktree and its branch are reserved in a file in the Git
common directory, so all framework homes on the machine see it. The owner is the
runtime and the work item. The runtime is recognized by its path together with the
host name or a random instance ID, so renaming the machine loses nothing. A marker
in the worktree's Git directory tells the original from a later worktree at the
same path.

**Locks** are taken in one order: runtime registry, work item, then Git
directories sorted by path. They cover the writes as well as the checks.
Interactive writers respect a reservation, but need none themselves.

**Release.** `worktree list` shows each reservation with its owner and state.
`worktree release` frees one only if its owner is finished or gone. A person can
abandon unfinished work with `abandon`. An unattended session cannot, and no
command deletes a branch, commit or record.

**Rechecks.** Later writes, reviews and recovery verify the reservation again. If a
secondary repository is unavailable, verified results are kept and written into its
Test Plan when it returns. If the coordinator's worktree fails the check, the
result is not recorded and the operation must be reconciled.

**Default branch.** The code review needs the merge base with the default branch. A
cached `origin/HEAD` is not proof of it, and the CLI does not use the network.
`init` therefore says when `defaultBranch` is missing in `.sdlc/config.json`, with
the Git command that reads it. The agent records it first, not after hours of work.

These reservations coordinate framework sessions on one machine. They are no lock
against other programs or other machines.

## 7. Local tests

`sdlc test run` is the trusted observer for local tests. Without it, only a
separate host program could have recorded a pass.

1. **Command.** The agent gives it when it runs the tests, because the Test Plan says
   only what is tested. `testKinds` in the validation cycle holds how each planned test
   runs: `unit`, `local`, `observed`, `runtime`, `DEV` or `STAGING`. `cycleTests()` adds
   the level, checkpoint and environment that belong to the kind, so every later rule works
   the same for old and new Test Plans. The next cycle takes the kinds over and reads the owner
   and location of STAGING tests from the configuration again. A run changes the kind of a test
   that was set apart only if it names the test.
2. **Order.** The current cycle, plan and candidate must match, or the run is refused as
   `STALE`. Unit tests run first, and the others wait until they pass. A test of the running
   program runs before the review too if it can. Only one that cannot, for example because it
   needs a deployment, is set apart. If the plan has more than unit tests and
   none is set apart, as `allTestsRanBeforeReview()` checks, the passed code review covers them all:
   the runtime report is ready, and the next action says that nothing runs again.
3. **Execution.** The platform shell runs the command from the root of the repository. A
   time limit or an interrupt stops the whole process tree. Output goes to a file, so a
   process that is left behind cannot hold the run open.
4. **Results.** `readTestResults()` reads JUnit XML or TAP, from the output or from files
   that this run wrote. `plannedTestOf()` finds the planned test by the ID in the name of
   the test, or of its group. Node.js reports a group after its tests; Vitest opens it before
   them with a brace. Nothing counts as a pass if the command failed, because it may
   have stopped early.
5. **Evidence.** The candidate is compared again after the command ends. The caller has no
   input for a result.

A result shows only what the test chose to check. The code reviewer therefore checks the
tests themselves. A Test Plan with a `Command` column works as before: tests with the same
command share one run, and exit code 0 is a pass. There `--kind` only chooses which of the
commands run.

Rejected alternatives: accepting a result from the agent would end the evidence
rule. A file that lists the commands would be one more document to review. Reading the ID
from a comment would need a parser for every language.

## 8. Code review

R5 runs after the local tests of the current validation cycle pass.

**Scope.** The changes since the merge base with the target branch, committed and
uncommitted, and the unchanged code, contracts and tests that they can affect. It is
not a review of the whole repository.

**Base.** The target is the bound pull request's target if there is one. Otherwise
`namedPullRequestBase()` reads `branch.<feature>.gh-merge-base` from the Git configuration, the
setting that `gh pr create` uses too, for a user who wants another branch than the default one.
Without it, the target is the known default branch. Local Git objects supply the commits. The framework
never fetches, and never assumes the last commit as the base. If a target or
repository identity is missing or contradictory, the review is blocked. A fork is
identified by the provider's repository identity, not by its URL.
`candidateReviewBase()` works without a verified address too, for example if `origin` is a
folder. It then compares with the tracking branch of that remote and records no address.
Pushing, publishing and sign-off still need a hosting service that can be verified.

**Binding.** The pass belongs to the exact code, documents, test results and base.
A change to any of them needs a new cycle, new local tests and a new review.
`addsOnlyRecords()` finds the commits that change none of them: the content digest of the
code is equal, and each registered document is the same blob or, for the Test Plan, the
same text without its results. Both committed versions must also equal the reviewed one, so
an unreviewed text cannot enter through a commit. The cycle then keeps its digest and lists
the first and later commits in `earlierRevisions`. `sameCandidateRevision()` uses that list
for the review and for the runtime report. Anything that cannot be compared counts as a
change. Before `candidate-review prepare`, `recheckCandidate()` compares the files itself,
because the agent can commit and prepare the review in one tool call, and no hook runs between
the two.
Findings must be fixed in a new candidate. A new cycle on unchanged content does not
clear them.

**Rights.** The pass completes the Review step of an unattended cycle. It is no
approval by the Git provider and grants no push. A session that returns to a person
starts a new, interactive cycle.

## 9. The order is enforced

`src/unattended-rules.mjs` holds the rules and `src/early-changes.mjs` finds early changes.
They act only if `isAutonomousDocReviewActive()` says that the session is unattended.

1. **Before a tool call,** `gate()` calls `unattendedRule()`. It refuses an edit of a project
   file before Coding, a pull request before the code review, and a review with a task of the
   agent. `programOf()` finds the program of a command behind variables, folders and programs
   such as `env`, also inside `$(…)`. It leaves out what the shell does not run there: an escaped
   backtick, every backtick in PowerShell, and the text of a quoted here-document, in which agents often
   write a commit message. A session without a work item cannot have a passed review,
   so a pull request is refused there too. `projectFiles()` leaves out registered documents, also planned ones, and files
   outside the project. Another checkout of the same repository belongs to the project.
2. **After a tool call,** `noteEarlyChanges()` compares the files with the state at
   `sdlc init`, which `unattended-start.json` keeps: the commit, and the files that differed
   from it. A file is early if it differs from that state and was changed by an own commit or
   not committed yet. Commits of the default branch and merge commits are not own. The flag
   `changedTooEarly` in the session file makes the next check before a tool call compare again, and
   refuse everything that does not undo the change.
3. **`prepare` and an approval by review** call `requireNoEarlyChanges()`, so an early change
   cannot reach the next stage even if both hooks failed.

**Delivery of a review.** `prepare` stores the task in `doc-reviews/task-<attempt>.json` and
returns the line `Review N. …`. The check before the tool call replaces the arguments, with the
means of the agent CLI, by the task, the model and the effort, and writes `delivered-….json`. The hook after
the call accepts the short line only with that record, and compares the stored task with the
attempt as before. A task that the agent copied by hand has the header of a task, so it is
replaced in the same way, also with a mistake in the number of the attempt. Both hooks find the
review with `calledReview()`, so its answer counts too. The line tells a reviewer that gets it to answer `NOT DELIVERED`. The
attempt then stays open.

**Several reviewers.** The verdict of each one is stored alone. The last one combines them:
`ChangesRequired` if one reviewer has findings, otherwise `Blocked` if one is blocked,
otherwise `Passed`. From there on it is one verdict of one attempt. A stored verdict is never
replaced: `deliverReview()` refuses to start a reviewer again that has answered, and a second
answer that arrives anyway is ignored. Otherwise other words for the same finding would
contradict the stored verdict and block the review.

**Unchanged files.** `captureFiles()` stores the commit and the digest of each changed file at
`prepare`. The hook compares them when a verdict arrives. `.sdlc` is left out, because the
framework itself writes there. `planState()` compares a Test Plan without its results, because
the framework writes these too, also while a review runs.

**The user's words.** `persistReceipt()` stores each message that a hook of the agent CLI
received in `runtime/sessions/<session>/requests.json`, next to the receipts. A message without
credit is not stored, because the agent could have written it (AC-234.3).
`prepare` copies them to `requests.json` of the work item, so that a later session, in which
the user may only say "Resume", still knows the task. Neither file grows beyond the 1 MiB that can
be read again: `addRequest()` leaves out a later message that does not fit. A file that cannot be
read counts as empty, and one that cannot be written stops no review. The text is complete and not redacted: a
rule that removes what looks like a password could remove a part of the task. It is not deleted
automatically, and it stays in the home folder of the agent CLI, which keeps the same messages in
its own session log.

**Steps beside the real work of a hook** run in `aside()`: archiving finished records, the
comparison for early changes, the look into the session log and storing the user's words for the
reviewers. An error there ends only that step. A later hook, `prepare` or the end of the turn
does the first two again.

**A failing check refuses nothing.** The settings of the hooks stay the same in every mode, and
a check that stops all tools on a failure would stop ordinary sessions too. The comparison
afterwards and the delivery record find what such a failure lets through.

## 10. Runtime test and cleanup

The agent tests the running candidate, locally if that equals the remote
environment, and otherwise in a hybrid or remote way (AC-225.5). A local or hybrid test runs
before R5 with the other local tests. Only a deployment runs after R5. The agent chooses target and
scenario from the repository's instructions or the task, and checks access and
permission before it sets anything up.

**Finding the environment** is a judgment about documents, scripts and pipelines, so it
is the agent's work and stands in the installed guide, not in code. The same applies to
the question whether a local test equals a remote one, which depends on the middleware
on both sides. A local and a hybrid test are a local case, because the candidate runs on
this computer. A test is set apart as `DEV` only if the candidate must be deployed. If a local
case also needs the reviewed file, it runs before the deployment, so that its recorded result is
committed first. Both are one attempt with one report. Deployment is direct from the agent's
computer, so its own access limits what a run can reach. A pipeline would run with other
rights.

The code keeps the checks around it. `dev-authorization` needs the receipt of the launch
prompt, passed local tests and a passed R5, and cannot be delegated. The next action
asks for it unless the prompt forbids the deployment. After a completed or blocked
attempt in every repository it goes on to the draft, until a new preparation starts
another attempt.

1. **Before setup,** `pr runtime-report` stores the attempt as `Preparing` with
   cleanup `Unverified`. An interrupted run therefore leaves a record of what may
   still exist.
2. **The test** counts only if it started after the code review passed and used the
   exact file or deployment under test. If every planned test passed before the review, no
   further test is needed, and the report names the way and its reason.
3. **Cleanup** removes only what the test created, and runs after success and
   failure. The report keeps the test result and the cleanup result apart.
4. **The outcome** replaces the preparation it names in `cleanup.settles`.

Unresolved cleanup survives retries, new candidates and a return to interactive
mode. Only its owner can clear it, after verifying that everything is gone, with
`cleanup.resolves`. It never blocks the draft, but the draft shows it, and it blocks
sign-off. The framework records what the owner reports. It does not run the cleanup.

If the candidate causes the failure, the agent fixes it, and tests and review run
again. If the test cannot run, or the failure has another cause, the draft says so.

## 11. Draft pull request

The draft is the end of the run. The framework never merges, and never marks a
draft as ready.

**Publishing.** `pr description-prepare` writes the exact description offline, with
the test and cleanup report first. The agent pushes the branch and opens the draft
with its own Git and provider tools, under the permission in the launch prompt. The
framework claims no credit for that. `pr prepare` offers managed publication to a
host program that can verify provider facts. The CLI alone cannot.

**Report.** It belongs to the exact commit and code review. A newer candidate,
review or cleanup obligation makes it stale, and a stale description is refused.

**Existing pull request.** Reuse needs a current observation of the same pull
request, the same source repository and the current report in its description. A
closed or contradictory one is reported, not silently replaced. A managed update is
conditional on the description and draft state that were read.

**Sign-off.** `pr evaluate` with `purpose: sign-off` tells a person whether the
candidate, code review, runtime test, cleanup and provider checks all match the pull
request. It approves and merges nothing.

**Repeated permission.** After a fix in the same run, the launch prompt can
authorize the push again, and cover the DEV test, also in another environment if the first
one did not answer. The remote, branch and scope must be the same and the new candidate must have passed R5. Any other reuse of a receipt
is refused.

## 12. Recovery and guidance

`status --session` and `resume` show the mode, and `nextAction()` names the next
step of the unattended flow, for example the missing review or the fix after a
failed test. `resume` stays within 1,536 bytes. A reviewer that failed during a
recovery is settled first.

The guides of unattended mode are `<home>/sdlc/instructions/<job>/unattended.md`
([design](../core-framework/technical-design.md)). The start message of an unattended session
names the one of `starting`. `resume`, `decision apply` and a passed code review name the guides
that come next, from `src/guides.mjs`. `resume` names those for publishing only if the code
review has passed, not while it is open or has findings. An ordinary session gets those of the other mode, so its
guidance stays short.

## 13. Requirements and tests

| Requirement | Section | Tests |
|---|---|---|
| FR-220 | 2 | T-220, T-225, T-227, T-229, T-240, T-242 |
| FR-221 | 3 | T-222, T-226, T-229, T-240 |
| FR-222 | 3 | T-223, T-226, T-229, T-240 |
| FR-223 | 2.4 | T-221, T-229, T-240, T-262 |
| FR-224 | 3, 5 | T-222, T-223, T-224, T-225, T-228, T-229, T-240, T-262 |
| FR-225 | 2, 11, 12 | T-226, T-227, T-228, T-229, T-237, T-238, T-240, T-242 |
| FR-226 | 3.5, 3.7, 9 | T-226, T-230, T-239, T-261, T-272, T-273 |
| FR-227 | 8 | T-228, T-230, T-233, T-237, T-239, T-240 |
| FR-228 | 7, 10, 11 | T-226, T-230, T-231, T-232, T-270 |
| FR-229 | 3.4, 4 | T-233, T-237, T-239, T-261 |
| FR-230 | 6 | T-234, T-235, T-236, T-242 |
| FR-231 | installed instructions | T-226 |
| FR-232 | 7 | T-226, T-240, T-241, T-269, T-270 |
| FR-238 | 3.8, 9 | T-237, T-239, T-240, T-271, T-272, T-273 |

T-275 to T-279 of [Claude Code support](../claude-code-support/test-plan.md) check the sentences
for the agent and the reviewers, and what they do with a live model.

## 14. Operation

- Node.js 22 or later and Git. No runtime packages.
- Every state change runs under the store's file locks. A lock conflict, invalid
  input or stale state returns a named error and changes nothing.
- A command and a hook after a tool wait up to 20 seconds for the records of the work item.
  Another hook holds them while it calls Git many times, which takes seconds on a slow
  computer. The time limit of these hooks, 60 seconds, leaves room for the wait. Without
  it, the verdict of a reviewer would be lost, and the review would have to be repeated.
  Every other hook waits up to two seconds, and up to three for the session file.
- A command also waits up to 20 seconds, without the lock, for the hook of another tool that is
  still checking the files (`whenRechecked()`). Until then passed tests and reviews do not count,
  and a correct step would be refused. `resume` does not wait, because it does this check itself.
- Reading needs no lock. If another process replaces a file at that moment, the records
  are read again, up to four times. Otherwise a hook would take this for a changed
  candidate, start a new validation cycle and lose the verdict in the same way.
- Document text and logs are not copied into session state, and audit events hold no
  message of the user either. They hold digests, short summaries and redacted findings. Only
  [the user's words](#9-the-order-is-enforced) are stored in full, in files of their own.
