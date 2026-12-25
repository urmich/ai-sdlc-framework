# Unattended mode

Follow this guide only in a session whose start message says that unattended mode
is on. After compaction, `sdlc resume` says it again as `autoDocReview.enabled`.
The user started the session with `/sdlc-unattended` and may be away. In every other
session ignore this file and ask the user for each approval. Never decide for
yourself that a session is unattended.

An unattended run takes one task from Requirements to a draft pull request.
Independent reviews replace the user's approvals between the stages. Everything
else in the installed instructions still applies.

## 1. Authority

The launch prompt is the message that names the task: the text after
`/sdlc-unattended` or, if the user sent the command alone, their next message.
Before you start work, get the ID of its receipt with `sdlc receipt latest` and
keep it. Only messages that the user typed give authority. {{QUESTION_RULE}}

Take from the launch prompt only what it states: local commits, a push, a DEV
deployment and test for an exact target, and a draft PR. A request to open a draft
PR includes the local commits and the push of the new feature branch that it needs,
to the remote of this checkout. You choose the branch name. The target is the branch
the prompt names, or else the default branch.

- Record a push, DEV authorization or publication with `sdlc decision apply`, that
  `receiptId` and the complete message, including `/sdlc-unattended` if it starts
  with the command. One receipt can carry several decisions if each has its own exact
  `scope`. After a fix, record them again for the new reviewed candidate, changing
  only the values that identify it.
- When a permission is missing, finish the work that is allowed, stop there and
  report what is missing. Never infer it.
- Never merge, enable auto-merge, promote a draft, bypass a policy or go beyond
  DEV. STAGING needs a person to confirm the DEV result.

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
`sdlc status` names the next step. Refresh orientation with `sdlc resume` and
`sdlc context ack` when registering a document invalidates it.

Write diagrams in the document text, for example as Mermaid or tables, and create
no image files for specifications. If a specification already relies on an image
that carries requirements, tests or design decisions, register the image under
the same role with its own `artifactId`.

## 4. Running a review

1. **Choose the reviewer.** Inspect the session's enabled tools, subagents and
   plugins. Choose a fresh, independent, read-only capability by what it can
   review, not by its name: one that suits the document's role for `per-doc`,
   coherence across all documents for `final-3doc`, and code for the candidate.
   It must run without a person, read the exact inputs and return a result that
   the host can observe. Do not install or enable tools, elevate access or search
   for reviewers externally. If none qualifies, report the review as blocked.
   Never review your own work instead.
2. **Prepare.** Run `sdlc doc-review prepare` or `sdlc candidate-review prepare`
   with the reviewer, why it fits and, if known, `parentSessionModel`.
3. **Dispatch.** Pass the complete `dispatchPlan.prompt` unchanged; it already
   carries the scope and inputs. Use the model and effort the plan reports. If
   the host rejects them, use the reported fallback once. The reviewer returns
   one JSON object with `verdict`, `findingsCount` and actionable findings.
{{REVIEWER_NOTE}}4. **Finalize.** Record the matching observed verdict, count, model and effort
   with `sdlc doc-review finalize` or `sdlc candidate-review finalize`. Without a
   model override, record the model the host reported with `modelConfirmed: true`.
   If it reported none, use `session-default` and `modelConfirmed: false`. An
   acknowledgment or a claim by the reviewer is not a result.
5. **Fix findings.** Prepare a focused review of the open findings, the fixes and
   the behavior they affect, and repeat until it is clean. Then run a full review
   of the unchanged inputs. Only a full `Passed` completes the stage.

Pass review and delegated-decision input as one literal JSON argument after
`--input-json`. In PowerShell 7.3 or later put the single-quoted JSON last, keep
the rest of the command ASCII and double any apostrophe. In Windows PowerShell
5.1 or through a `.cmd` shim, use `--input-file` or stdin.

## 5. Coding and local tests

- Commit the finished candidate before `sdlc cycle start`, if commits are
  authorized. A later commit of code, tests or a changed specification needs a new
  cycle and a new Review. A commit that adds only the test results recorded in the
  Test Plan and files under `.sdlc` keeps the Review.
- Run `sdlc test run`. A failed test is a finding: fix it and repeat the
  unit-first local tests.
- If a registered specification must change, give the reason in that document and
  register it again. Review each changed document on its own, then all three with
  `--scope final-3doc`, because a change of meaning in a specification has no
  reliable blast radius. Then repeat the local tests. Name the change in the
  draft PR. Recording test results in the Test Plan is not such a change.
- Keep the candidate frozen from the last local test to the end of the Review.
  The candidate review covers the changed code and tests and the unchanged
  behavior they can affect, not unrelated code.

## 6. Runtime test

The Test Plan needs at least one case at Level `runtime` that exercises the
actual runnable candidate: a local `post-review` case, or a `DEV` case if the
launch prompt authorizes that target. Choose the target and scenario from the
repository instructions or the work item. Unit tests, mocks and CI status do not
count.

1. Verify access and authority. If either is missing, do not start: record a
   blocked attempt with its reason. If DEV builds from a pushed branch, push after
   the candidate review and before this test.
2. Before setup can create anything, run `sdlc pr runtime-report` with
   `attempt.status: "Preparing"` and `cleanup.status: "Unverified"`.
3. Run a local case with `sdlc test run --test ID --artifact PATH`, where PATH is
   the file under test. A DEV case needs a supported evidence adapter.
4. Always clean up what the test created, also after a blocked or partial setup,
   and nothing else. Verify the cleanup and report it with `cleanup.settles` set
   to the preparation's ID. If a report returns `unresolvedCleanupReportId`, carry
   it along; clear it only with `cleanup.resolves`, `status: "Passed"` and no
   `attempt`, in the member that owns it, after verifying the removal.

If commits are authorized, commit the results that the framework recorded in the
Test Plan after the last local test and before the draft, so that nothing stays
uncommitted. Do it before a DEV deployment, not after it: DEV evidence belongs to
the deployed commit, so report results in DEV in the draft instead.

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
