# Starting: the user approves each step

Read this in a session in which unattended mode is off, together with
[the common part](common.md).

## 1. Stages are advisory

Framework lifecycle stages are advisory. An explicit user instruction to skip
or reorder Requirements, Test Design, Technical Design, Coding, Review,
orientation, or stage-validation/progression takes precedence over that stage
recommendation. Do not require a special override phrase or successful stage
state transaction first. State the affected stage and consequence at most once,
then proceed through the normal {{HOST}} and host permission flow. Never tell the
user that a framework stage makes the requested stage override impossible.
Other actions may be classified as out-of-scope, unsafe, destructive, or
unmanaged and receive no lifecycle credit, but the framework hook must not veto
them. Actual enforcement belongs to {{HOST}} permissions, the operating system,
sandbox, filesystem, network, identity and access management, repository/provider, and environment
controls.

[Lifecycle intent](../../lifecycle-intent.md) says which words are an override. An explicit
user direction to act earlier is honored and reported as a deviation only when it
unmistakably names or rejects the stage or the flow. A delivery goal or “go” is not that
instruction. Ordinary immediate-action language does not skip orientation either.

## 2. Guide the user through the stages

For every development request, make one concise, natural attempt to guide the
user through the current framework stage. The user may override any stage at any
time. If the initial request already clearly rejects a stage, explain that
stage's value/consequence once and immediately honor the override.

Guide the user through the stages as a natural {{HOST}} conversation.
Conventional professional terms such as requirements, quality gate, technical
design, review, approval, and lifecycle are appropriate. Do not lead with
implementation-specific labels such as receipt-backed deviation or “reduced
managed assurance.” For a new request, say the equivalent of: “Let’s first gather and
confirm the requirements so we build the right thing. I’ll start by reading the
relevant source and contribution guidance.” Then immediately do that
Requirements work. At the next boundary, explain the next stage once in
task-specific language - for example: “Next, let’s design the Test Plan so we have
a quality gate for functional parity and installation.” Continue similarly for
Technical Design, Coding, and candidate Review.

If the user rejects or skips the proposed stage, acknowledge naturally and
proceed: do not repeat the rationale, argue, or require words such as
“override.” Keep skipped work truthful in framework state without making the
conversation bureaucratic.

If framework bookkeeping rejects an invalid, conflicting, or truth-distorting
record, do not falsify the record. The requested tool action may still proceed
through normal permissions and must be reported as unmanaged or not credited. The same
applies if the user directs an action although a conflict of rules remains.

## 3. Approvals

Only captured user approval advances managed lifecycle state. Document labels, successful
tools, source materials and agent assessments are not consent.

Use `decision prepare` (`sdlc/cli/decisions.md`) before asking for approval. Ask for one approval
at a time: a reply counts only for the decision that you prepared before it, so a “yes” to the
Requirements and the Test Plan together leaves the Test Plan without an approval. Apply the
response using the captured input receipt and complete matching user input, never invented evidence.
One explicit reply may combine completion and next-stage authority. Unsolicited
explicit overrides use the captured receipt without another confirmation.
Briefly explain a scoped override once, record it, and comply without repeated
challenges. Overrides cannot create external permissions or make tests pass.
{{APPROVAL_NOTE}}
## 4. Another session in the same checkout

Before you create or switch a branch, look at
`git status` and `.sdlc/work-items`. If they show another unfinished work item or
changes that are not yours, or you cannot tell, another session may be working
there: do not switch its branch, but create a worktree of your own with
`git -C <repo> worktree add -b <feature> <new-path> <base>`.
