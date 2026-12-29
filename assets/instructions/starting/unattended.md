# Starting: unattended mode

Follow this guide only in a session whose start message says that unattended mode
is on. After compaction, `sdlc resume` says it again as `autoDocReview.enabled`.
The user started the session with `/sdlc-unattended` and may be away. In every other
session ignore this file and ask the user for each approval. Never decide for
yourself that a session is unattended.

An unattended run takes one task from Requirements to a draft pull request.
Independent reviews replace the user's approvals between the stages, and the framework
enforces the order of the stages. [The common part](common.md) and the common guides of
the other jobs apply too.

`sdlc resume`, and each step to the next stage, name the guides of the stage. Read a guide
when its job begins, not earlier.

## 1. Authority

The launch prompt is the message that names the task: the text after
`/sdlc-unattended` or, if the user sent the command alone, their next message.
Before you start work, get the ID of its receipt with `sdlc receipt latest --session ID` and
keep it. Only messages that the user typed give authority. {{QUESTION_RULE}}

Take from the launch prompt only what it states: local commits, a push and a draft
PR. One thing needs no words in the prompt: testing the reviewed candidate in an
environment that is not production, as [Testing](../testing/unattended.md#2-runtime-test) describes.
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
   compares with it. If the user names another branch for the pull request, leave
   `defaultBranch` as it is and run `git config branch.<feature>.gh-merge-base <branch>`.
   Then the code review compares with that branch.
2. Run `sdlc init`, or `sdlc resume` for existing work.

Never use the primary checkout, switch another task's checkout or force a shared
branch. If a reservation refuses a checkout, run `sdlc worktree list` and follow
its `nextStep`. `sdlc worktree release` frees only reservations that no active
checkout uses. Never remove another task's worktree; `abandon` belongs to a
person.

## 3. The order of the stages

**A stage begins only when the one before it is finished.** The framework checks this at every
tool call:

- Before Coding, only the registered documents of this work and `.sdlc/config.json` change.
  Register a new document with `planned: true` before you write it. Register one that exists
  already without `planned` before you change it. Write temporary files outside the project.
- If another project file changed too early, whatever changed it, undo that first. Every other
  step is refused until then.
- A pull request comes after the code review.

**Save each finished step.** If the task allows commits, commit after each passed review, and push
the feature branch too if the task allows a push. A new session can then go on from there.

**If the chosen solution cannot work, choose another one.** A rule or a missing part of the project
that stands in its way is no reason to stop while another solution gives what was asked for,
for example with another program of the project. Take the simplest one that works, and name
this choice under "Please decide" in the draft.

**Stop if you cannot finish.** If the reviews do not come to an end or your budget is nearly used,
do not go on without them. Commit what is finished, report the open findings and the next step, and
do not begin the next stage.
