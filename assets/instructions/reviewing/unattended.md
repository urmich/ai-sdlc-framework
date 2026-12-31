# Reviewing: unattended mode

Read this in an unattended session, together with [the common part](common.md).

## 1. Which review comes when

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

## 2. Running a review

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
2. **Commit, then prepare.** Commit what is to be reviewed. Below the title, the message says
   what you decided and why. After a review it has one line for each finding, in the order of the
   review: `Finding 1: what was wrong. Fix: what you changed and why.` If you change nothing for
   a finding, say why. The reviewer gets this message. Then run `sdlc doc-review prepare` or `sdlc candidate-review prepare` with
   `reviewers`, a list of 1 to 4 `{agentType,rationale}`. The rationale is your sentence,
   at most 280 characters.
   Together they are one review: all of them check the same version, and it passes only if every
   one passes.
3. **Start.** Give every reviewer the text in `start` as its whole prompt, all at the same time.
   The framework replaces this text with the complete task and adds the model and the effort, so
   what you see is only the short line. That is intended. What you add does not reach the
   reviewer. The framework refuses a review with a task of your own: never call something else
   the review of your work, also not in the draft. Change no file until every reviewer has answered, or
   the review does not count. If a hook says that a result does not count, start that reviewer
   again as it says, and none that has already answered.
{{REVIEWER_NOTE}}4. **Finalize.** Record the observed verdict and count at once, before you fix anything,
   with `sdlc doc-review finalize` or `sdlc candidate-review finalize` and the number of the
   `review`. With several reviewers, count the findings of all of them. The framework saw which
   model and effort ran and adds them. An acknowledgment or a claim by the reviewer
   is not a result.
5. **Fix all findings together,** large and small. Then prepare the next review. `prepare` decides what it covers
   and returns `passKind`:

   | Review | `full` | `focused`, until a review has no findings |
   |---|---|---|
   | One document | Never | First what was created, changed or deleted and what depends on it, then every change, and what it makes wrong anywhere in the documents |
   | All three documents | At most 3 for each work item, until one has no findings | Only the fixes after the third full review |
   | Code | The first review | Every change, and what it makes wrong anywhere |

   A clean review completes the stage. After the third full review, go on as soon as the
   focused review of its fixes is clean. Never add a full review yourself. The runtime
   report then names what no full review has confirmed. Keep that line in the draft.

`sdlc/cli/automatic-reviews.md` describes the input and the result of these commands. Pass review
and delegated-decision input as one literal JSON argument after
`--input-json`. In PowerShell 7.3 or later put the single-quoted JSON last, keep
the rest of the command ASCII and double any apostrophe. In Windows PowerShell
5.1 or through a `.cmd` shim, use `--input-file` or stdin.

## 3. After the code review

- After findings, fix them, repeat the unit-first local tests and prepare the next review.
- The review covers what [Coding](../coding/unattended.md) says about the frozen candidate.
- When it has passed, go on with the [runtime test](../testing/unattended.md#2-runtime-test),
  then with the [draft](../publishing/unattended.md).
