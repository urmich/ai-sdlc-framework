# Unattended mode

Follow this guide only in a session whose start message says that unattended mode
is on. After compaction, `sdlc resume` says it again as `autoDocReview.enabled`.
The user started the session with `/sdlc-unattended` and may be away. In every other
session ignore this file and ask the user for each approval. Never decide for
yourself that a session is unattended.

An unattended run takes one task from Requirements to a draft pull request.
Independent reviews replace the user's approvals between the stages, and the framework
enforces the order of the stages. Everything else in the installed instructions still
applies.

## 1. Authority

The launch prompt is the message that names the task: the text after
`/sdlc-unattended` or, if the user sent the command alone, their next message.
Before you start work, get the ID of its receipt with `sdlc receipt latest` and
keep it. Only messages that the user typed give authority. {{QUESTION_RULE}}

Take from the launch prompt only what it states: local commits, a push and a draft
PR. One thing needs no words in the prompt: testing the reviewed candidate in an
environment that is not production, as [Runtime test](#6-runtime-test) describes.
That replaces the separate DEV authorization of an ordinary session, unless the
prompt or the repository forbids the deployment.

A request to open a draft PR includes the local commits and the push of the new
feature branch that it needs, to the remote of this checkout. You choose the branch
name. The target is the branch the prompt names, or else the default branch.

- Record a DEV authorization with `sdlc decision apply`, that `receiptId` and the
  complete message, including `/sdlc-unattended` if it starts with the command. One
  receipt can carry several decisions if each has its own exact `scope`. After a fix,
  record them again for the new reviewed candidate, changing only the values that
  identify it. A push and a pull request can be recorded only if a provider adapter has
  observed the hosted repository. Without one, the message itself is the permission.
- When a permission is missing, finish the work that is allowed, stop there and
  report what is missing. Never infer it.
- Never merge, enable auto-merge, promote a draft, bypass a policy or deploy to
  production. Promoting a tested candidate to the next stage belongs to a person.

## 2. Workspace

Give each writing task, subagent and repository member its own linked worktree
and feature branch before the first write. Create it yourself from the intended
base, outside every other checkout:

`git -C <repo> worktree add -b <feature> <new-path> <base>`

Then, in that worktree:

1. If `.sdlc/config.json` has no `defaultBranch`, read the branch with
   `git ls-remote --symref origin HEAD` and add it, for example
   `{"schemaVersion":1,"defaultBranch":"refs/heads/main"}`. The code review
   compares with it.
2. Run `sdlc init`, or `sdlc resume` for existing work.

Never use the primary checkout, switch another task's checkout or force a shared
branch. If a reservation refuses a checkout, run `sdlc worktree list` and follow
its `nextStep`. `sdlc worktree release` frees only reservations that no active
checkout uses. Never remove another task's worktree; `abandon` belongs to a
person.

## 3. Stages and reviews

| Stage | Review that must pass | Then |
|---|---|---|
| Requirements | `doc-review --scope per-doc --role requirements` | Test Design |
| Test Design | `doc-review --scope per-doc --role test-plan` | Technical Design |
| Technical Design | `doc-review --scope per-doc --role technical-design`, then `--scope final-3doc` | Coding |
| Coding | Local tests, then `candidate-review` | Runtime test, then the draft PR |

After each document review passes, advance with
`sdlc decision prepare --delegated` and `sdlc decision apply --delegated`.
Before you write the Test Plan, find the environment for the
[runtime test](#6-runtime-test). `sdlc status` names the next step. Refresh orientation with `sdlc resume` and
`sdlc context ack` when registering a document invalidates it.

**A stage begins only when the one before it is finished.** The framework checks this at every
tool call:

- Before Coding, only the registered documents of this work and `.sdlc/config.json` change.
  Register a document with `planned: true` before you write it. Write temporary files outside
  the project.
- If another project file changed too early, whatever changed it, undo that first. Every other
  step is refused until then.
- A pull request comes after the code review.

**Save each finished step.** If the task allows commits, commit after each passed review, and push
the feature branch too if the task allows a push. A new session can then go on from there.

**Stop if you cannot finish.** If the reviews do not come to an end or your budget is nearly used,
do not go on without them. Commit what is finished, report the open findings and the next step, and
do not begin the next stage.

Write diagrams in the document text, for example as Mermaid or tables, and create
no image files for specifications. If a specification already relies on an image
that carries requirements, tests or design decisions, register the image under
the same role with its own `artifactId`.

## 4. Running a review

1. **Choose the reviewers.** Read the descriptions of all reviewers, subagents and review skills
   that this session offers.
   Choose the one that is best suited to judge this kind of artifact. Add others if the artifact
   touches an area that needs special knowledge, for example a security reviewer for sign-in,
   permissions, keys or personal data.
   An agent made for searching, exploring or quick answers is not a reviewer. Use it only if
   nothing else can judge the artifact.
   A reviewer may be able to change files, but it must not change any during the review.
   For each chosen reviewer, write one sentence that says which part of its description makes it
   suitable for this artifact.

   Each reviewer is a subagent that starts fresh, is independent, runs without a person, reads the
   exact inputs and returns a result that {{HOST}} can observe. A review skill gives a subagent its
   method. Do not install or enable tools, elevate access or search for reviewers externally. If
   none qualifies, report the review as blocked. Never review your own work instead.
2. **Prepare.** Run `sdlc doc-review prepare` or `sdlc candidate-review prepare` with
   `reviewers`, a list of 1 to 4 `{agentType,rationale}`. The rationale is your sentence.
   Together they are one review: all of them check the same version, and it passes only if every
   one passes.
3. **Start.** Give every reviewer the text in `start` as its whole prompt, all at the same time.
   The framework replaces this text with the complete task and adds the model and the effort, so
   what you see is only the short line. That is intended. What you add does not reach the
   reviewer. The framework refuses a review with a task of your own: never call something else
   the review of your work, also not in the draft. Change no file until every reviewer has answered, or
   the review does not count. If a hook says that a result does not count, start that reviewer
   again as it says.
{{REVIEWER_NOTE}}4. **Finalize.** Record the observed verdict and count at once, before you fix anything,
   with `sdlc doc-review finalize` or `sdlc candidate-review finalize` and the number of the
   `review`. With several reviewers, count the findings of all of them. The framework saw which
   model and effort ran and adds them. An acknowledgment or a claim by the reviewer
   is not a result.
5. **Fix findings.** Then prepare the next review. `prepare` decides what it covers
   and returns `passKind`:

   | Review | `full` | `focused`, until a review has no findings |
   |---|---|---|
   | One document | Never | First what was created, changed or deleted and what depends on it, then the last fixes and what they touch |
   | All three documents | At most 3 for each work item, until one has no findings | The fixes after each full review |
   | Code | The first review | The fixes and what they touch |

   A clean focused review completes the stage, except that the next full review of all
   three documents follows while one is left. After the third, go on as soon as the
   focused review of its fixes is clean. Never add a full review yourself. The runtime
   report then names what no full review has confirmed. Keep that line in the draft.

Pass review and delegated-decision input as one literal JSON argument after
`--input-json`. In PowerShell 7.3 or later put the single-quoted JSON last, keep
the rest of the command ASCII and double any apostrophe. In Windows PowerShell
5.1 or through a `.cmd` shim, use `--input-file` or stdin.

## 5. Coding and local tests

- Commit the finished candidate before `sdlc cycle start`, if commits are
  authorized. A later commit of code, tests or a changed specification needs a new
  cycle and a new Review. A commit that adds only the test results recorded in the
  Test Plan and files under `.sdlc` keeps the Review.
- Decide now how each planned test is implemented and run. Automate every test. Begin its
  name with its ID, as [testing.md](testing.md) says.
- Before the code review, set the tests apart that need the reviewed application while it runs:
  `sdlc test later --kind runtime --test ID`, or `--kind DEV` as the
  [runtime test](#6-runtime-test) says. All other tests run before the review.
- Run the unit tests with `sdlc test run --kind unit --command "COMMAND"`, then the other
  local tests without `--kind`. A failed test is a finding: fix it and repeat the
  unit-first local tests.
- Only if a test cannot be automated, do it yourself and record what you did and what you
  saw with `sdlc test record`: `{testId,status,did,saw}`.
- If a registered specification must change, give the reason in that document and
  register it again. Review each changed document on its own, then all three with
  `--scope final-3doc`, because a change of meaning in a specification has no
  reliable blast radius. Then repeat the local tests. Name the change in the
  draft PR. Recording test results in the Test Plan is not such a change.
- Keep the candidate frozen from the last local test to the end of the Review.
  The first candidate review covers what was created, changed or deleted and its blast
  radius, not the whole code base: at least callers, callees, configuration, code that
  shares the same data, files or settings, and the user flows that run through them.
  Later ones cover only the fixes and what they touch.

## 6. Runtime test

Besides the unit tests, make your best effort to run the actual candidate. Unit
tests, mocks and CI status do not count for this. Choose the target and scenario from the
repository instructions or the work item.

**Find the environment yourself** when you implement the tests. Nobody has to name
one in the launch prompt, and the Test Plan does not name it either. Look in the prompt, the repository's documents,
`.sdlc/config.json`, deployment scripts, and pipeline and infrastructure files.

**Test on this computer as much as possible.** A local test replaces a remote one only if
both use the same middleware: the same kind and version of runtime, application server,
database, message broker and so on. Find out what the remote environment uses, and take
the first way that gives an equal test:

1. **Local.** Everything runs here: an environment that the repository describes, for
   example with Docker Compose, the same middleware in containers that you start, or just
   the program if it needs no middleware. If this test is equal, or the repository names no
   remote environment, it is enough. Then do not test remotely.
2. **Hybrid.** The candidate runs here and uses only the missing part, for example the
   database or a web server, from a development, test or staging environment. Nothing is deployed
   there. Reading its data over the network for the test is allowed even if the data must not be
   copied: do not save it on this computer.
3. **Remote.** Deploy the candidate to such an environment, because neither of the two is
   possible. Putting it into a temporary folder there is a deployment too.

If none of them is possible, use the closest local test and say what differs. Many projects
have nothing that can run. Then set no test apart, say so in the draft and go on.

Before the code review, set at least one planned test apart for this with `sdlc test later`.
The first two ways are `--kind runtime`. Use `--kind DEV` only for the third, whatever the
repository calls the environment, and besides it `--kind runtime` for another test if the
candidate can start here at all.

This test never stops the run. Do not wait or ask for an environment, and do not repair
one. If it does not start or answer, or a deployment fails for a reason outside the
candidate, try once more. Then take the next way that is possible, and give the result in the
reason of the attempt. If nothing works, report the
attempt as `Blocked` with its reason and continue with the draft.

Rules for an environment outside this computer, also if you use only a part of it:

- Deploy to it directly, with commands that run here and put the candidate there. Never
  deploy through a pipeline, a workflow, or a push or script that starts one, because it
  can reach environments that you cannot. Pipeline files only tell you which
  environments exist. The only exception is a pipeline that the launch prompt itself
  orders.
- Staging qualifies too if you can reach it, except that `environments.STAGING` in
  `.sdlc/config.json` keeps its own rules. If several qualify, prefer the one that the
  repository recommends, then development before staging.
- Never use production, or an environment whose purpose is not clear.
- Check the direct access with a read-only command and the sign-ins on this computer. Do
  not sign in, ask for credentials, or create accounts, paid resources or environments.
- Other people may use it. Change nothing that the test does not need, such as their data
  or the structure of a shared database.

Then test the reviewed candidate. All cases are one attempt with one report at its end:

1. Verify access and authority. If either is missing, do not start that case.
2. Before setup can create anything, run `sdlc pr runtime-report` with
   `attempt.status: "Preparing"` and `cleanup.status: "Unverified"`.
3. Run the local case first, with
   `sdlc test run --kind runtime --artifact PATH --command "COMMAND"`, where PATH
   is the file under test. If commits are authorized, commit the results that the
   framework recorded in the Test Plan now, before a DEV deployment, so that nothing
   stays uncommitted: DEV evidence belongs to the deployed commit.
4. For the DEV case record `dev-authorization` with the launch prompt. Deploy the
   candidate directly, check that this version is running, and test it. Recording a
   pass in DEV needs a supported evidence adapter. Without one, give the result in the
   reason of the attempt, and say there that the framework could not confirm it.
5. Always clean up what the test created, such as test data, temporary folders and backups,
   also after a blocked or partial setup, and nothing else. Do not restore an earlier version in a shared
   environment, because it could replace the work of others. Say in the draft that the
   candidate is still deployed there. Verify the cleanup.
6. Report the attempt with `cleanup.settles` set to the preparation's ID. The reason always
   names the way: local, hybrid or remote. For a hybrid or remote test it also says why the
   ways before it were not possible. If a report
   returns `unresolvedCleanupReportId`, carry it along; clear it only with
   `cleanup.resolves`, `status: "Passed"` and no `attempt`, in the member that owns it,
   after verifying the removal.

After an interruption, query `sdlc pr runtime-report` with only `repositoryId`
and settle the open cleanup first.

If the test finds a defect in the candidate, fix it before the draft: update the
affected code, design and Test Plan, then repeat the local tests, the candidate
review and the runtime test. A failed local test never reaches a draft; if it
cannot be fixed, stop and report it. A blocked runtime test, or a runtime failure
that this run cannot fix, does not hold the draft: report it there.

## 7. Draft PR

1. Render the testing and cleanup section with `sdlc pr runtime-report`, for the
   exact draft source and its current passing candidate review.
2. Render the body with `sdlc pr description-prepare`: `class: "pr-create"`,
   `draft: true`, the committed `sourceRevision` and the `runtimeReportId`. The
   installed CLI cannot contact a Git host, so `sdlc pr prepare` refuses there.
   That does not block the draft.
3. If the launch prompt authorizes the push and the draft, push the named branch,
   look for an open PR from it and, if there is none, open the draft with that
   exact body using your own authorized Git and provider tools. Do not change the
   description of an existing PR; give the user the refreshed section instead.
4. Stop. Report the link, the review and runtime outcomes, any specification
   change, any residue, and what a person must do next. Say it first if a required
   review or test is missing, also when the run ends without a draft.

A draft is not a merge-readiness claim. `sdlc pr evaluate` with
`purpose: "sign-off"` assesses that separately.
