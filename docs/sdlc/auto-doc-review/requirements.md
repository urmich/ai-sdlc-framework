# Requirements: Unattended mode

Status: Implemented. See the [technical design](technical-design.md) and the
[test plan](test-plan.md).

## Overview

The framework normally waits for the user's approval after Requirements, Test Plan
and Technical Design, and before Review. When nobody is there to answer, for example
in a scheduled run, that wait never ends.

In unattended mode an independent reviewer checks each document, then all three
together, and later the code. The agent fixes the findings and repeats the review
until it passes. A passing document review replaces the user's approval for the three
specification phases, a narrow exception to core `FR-003`. The run ends at a draft
pull request.

The user turns the mode on for one session, by starting that session with
`/sdlc-unattended`. It grants no external permission, and every other session works as
before. The **launch prompt** is the message with the task: the text after the command,
or the user's next message if the command stands alone.

## FR-220: The user decides for each session whether it runs unattended

Let the user start an unattended session with one command at the beginning of its
first message. Neither the AI model nor an agent decides the mode, and no other session
is affected.

**Definition of Done**

- AC-220.1: A session is unattended only if its first message starts with
  `/sdlc-unattended`, in upper or lower case, alone or followed by reviewer options and
  the task. The command anywhere else in the message, a similar word, or no first
  message leaves the mode off. The mode is off by default and is saved only with its
  session. Sessions that run at the same time do not affect each other, and there is
  nothing to switch off.
- AC-220.2: The `sessionStart` hook decides from the text of that message, before the
  model's first turn, and stores the result with the session. The result is the same
  whether the agent CLI passes the message on as typed or adds the text of the skills
  that it names. A later message, the model, a variable, a sub-agent or a hook call by the
  agent does not change the mode. The start message of an unattended session names the
  guidance to read.
- AC-220.3: `sdlc status` and `sdlc resume` show the session's mode and the matching
  next action, also after compaction and within the 1,536-byte context limit. A
  resumed session is decided again, from the message that resumes it. Earlier
  approvals stay verifiable.
- AC-220.4: In every other session every approval, receipt, hook and command works as
  before. A person who resumes an unattended session without the command gets the
  approvals back. When the command arrives too late, the agent tells the user to start
  a new session with it.
- AC-220.5: The mode does not depend on one agent CLI. The command and the rule are the
  same everywhere. A program that calls the framework's hooks itself passes the first
  message in the `sessionStart` payload. An agent CLI whose start hook does not know the
  message decides with the first message that the user types, as
  [Claude Code](../claude-code-support/requirements.md) does. The instructions and the
  guide of an installation describe the start for its own agent CLI only
  ([FR-237](../claude-code-support/requirements.md#fr-237-each-host-works-on-its-own)).

## FR-221: Review each specification document

The agent creates each document and has it reviewed until no blocking finding is
left, before it moves to the next one.

**Definition of Done**

- AC-221.1: The agent creates and registers Requirements, Test Plan and Technical
  Design in this order, without waiting for the user.
- AC-221.2: Before each review the framework freezes the complete set of registered
  documents for that role, from all bound repositories, under a new attempt ID. A
  sub-agent with fresh context reviews exactly that set for completeness, clarity,
  measurable conditions, edge cases, testability and traceability. Repeated reviews
  do not use up the budget for unmanaged tool calls.
- AC-221.3: After blocking findings (`ChangesRequired`) the agent fixes the document,
  registers it again and starts a new attempt in the order of FR-229. The number of
  rounds is not limited. A reviewer that times out, fails or returns no valid verdict
  is recorded as `Blocked` and reported. It is never a pass. A newer
  `ChangesRequired` or `Blocked` cancels an earlier `Passed`, even for unchanged
  documents, and any pending approval that relied on it.
- AC-221.4: Test Design and Technical Design open only if the latest review of the
  previous document is `Passed` and nothing changed since that review started. The
  user may still approve a phase themselves with an ordinary receipt. That is the
  user's decision and is not recorded as a review.

## FR-222: Review all three documents together before Coding

After Technical Design has passed its own review, one review covers the three
documents together.

**Definition of Done**

- AC-222.1: The review of all three documents (`final-3doc`) starts only from a passed
  and current review of the Technical Design, and covers every registered document of
  the three roles.
- AC-222.2: It checks that the Test Plan covers every requirement and acceptance
  condition, that the design meets them, and that the documents do not contradict one
  another.
- AC-222.3: Its findings can be fixed in any of the three documents and return to this
  review, without repeating the review of the Technical Design. A reviewer failure
  without findings is `Blocked` and gives no such shortcut.
- AC-222.4: When its latest review is `Passed` for the current documents, the work item
  moves to Coding without waiting for the user.

## FR-223: Reviewer model, reasoning effort and fallback

Let the user choose the reviewer model and reasoning effort with options of the
command, and fall back to the session model whenever either one is invalid,
unsupported, or unavailable.

**Definition of Done**

- AC-223.1: When a model, a reasoning effort or both are requested, the review
  subagent is invoked with those parameters (passing `model` alone when effort
  is omitted, passing `reasoning_effort` alone when model is omitted, or
  passing both when both are valid).
- AC-223.2: Valid reasoning effort values match Copilot CLI's supported levels
  (`none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, normalized
  case-insensitively). Any other value leads to the fallback of AC-223.3 and never
  crashes the hook or CLI.
- AC-223.3: If the requested model or effort is invalid, unavailable or unsupported, the
  reviewer runs with the session's own model and effort. A model requested alone runs
  with the session's effort, and an effort requested alone with the session's model. The
  session's model is passed explicitly if it is known and was not itself refused.
  Otherwise the agent CLI chooses.
- AC-223.4: The record keeps the requested and the effective model and effort, the
  reason for a fallback, and whether the agent CLI confirmed the model. A model that
  was refused, unused or only claimed by the reviewer is never recorded as the one
  that ran.
- AC-223.5: If the user chose no model or effort, the reviewer gets the ones that the
  session uses at that moment, also after the user changed them. The agent CLI's own
  records supply them. The framework supports another model, but does not demand or
  recommend one. The record names the model that really ran. If it is not the planned
  one, the record and a message to the agent say so. A reviewer that the agent started
  without the planned model counts only if that model ran anyway.

## FR-224: Record an approval by review truthfully

Record reviews and the approvals based on them as what they are, without inventing
user input or widening any permission.

**Definition of Done**

- AC-224.1: `doc-review prepare` opens an attempt on frozen input, and
  `doc-review finalize` closes it with `Passed`, `ChangesRequired` or `Blocked`. A
  result is refused if the attempt is closed or superseded, if no reviewer's answer
  was observed, or if a pass has findings. A pass is also refused if a document, its
  registration or the set of repositories changed. Findings then still count, for the
  version that was reviewed. If the agent started a reviewer in another way than
  planned, the hook and `finalize` say what differed. The agent does not have to report
  the model and effort, because the framework saw them. Old attempts are archived, so
  any number of rounds stays within the storage limits.
- AC-224.2: `decision prepare --delegated` and `decision apply --delegated` approve only
  the three specification transitions. The event names the approving session, its
  stored mode and the review, and contains no receipt. `sdlc check`,
  `audit replay` and every phase check compare it with the local records:
  - `verified`: the records exist and match. The approval still has to be in scope,
    not revoked and not expired.
  - `unverified`: the records are missing, for example in another clone. It is shown
    and grants nothing until confirmed or approved again.
  - `inconsistent`: a record contradicts the event. The check fails and nothing is
    granted.

  Another unattended session of the same work item may use a pass that is still
  current. A review of another work item, or by a session that was not unattended,
  does not count.
- AC-224.3: Any change to a document, its registration or the bound repositories, and any
  newer review with another verdict, cancels the review and every pending approval
  based on it. This is checked when the decision is prepared and again when it is
  applied. Coding needs current passes of both the Technical Design and all three
  documents.
- AC-224.4: The mode grants no push, pull request, merge, policy exception or skipped
  test, and no deployment except the test deployment of AC-225.5. A document review never counts as the code review.

## FR-225: Guidance and documentation

Installed guidance and repository documentation let a user configure an unattended
run and an agent complete it.

**Definition of Done**

- AC-225.1: The installed guides `sdlc/instructions/<job>/unattended.md` describe the
  whole unattended run: the source of authority and the worktree (`starting`), every
  review and what it allows (`reviewing`), `coding`, the tests (`testing`) and the draft
  (`publishing`). The start message, and `sdlc resume` after compaction, lead the agent to
  them. The always-loaded instructions, lifecycle intent, templates and phase skills only
  say how to find them, so an ordinary session does not load them.
- AC-225.2: The task guide `docs/usage/unattended.md`, the usage page and the CLI
  reference document the command, which sessions it applies to, the options, the
  exception to `FR-003` and the trust boundaries. The guide starts with the
  commands of a complete run and covers a custom harness and its limits. A flow
  diagram with a text equivalent shows every review, when it runs, what a pass
  allows, and where a person decides. Reader entry points (`README.md`,
  `docs/README.md`, `docs/getting-started/README.md`) and the architecture pages
  describe the mode and link to the guide.
- AC-225.3: Existing installation, `doctor`, packaging (`package:artifact` /
  `verify:package`), and default interactive workflow tests continue to pass
  without regressions.
- AC-225.4: In an unattended run only messages that the user typed give authority,
  and the launch prompt alone is enough. Startup and installed guidance and the guide say
  so, direct the agent to commit an authorized candidate before its validation
  cycle, and end the run at the authorized draft. When the prompt does not
  authorize a commit, push or draft PR, the run stops before that action and
  reports what is missing. One prompt that authorizes them is sufficient to reach
  the draft without another user response. A person or another agent can launch
  the run. The framework cannot tell them apart, so the guide states that a
  launching agent passes on only what its operator permitted. Text that the agent CLI
  writes itself is not user input: an answer in place of an absent person, a reminder
  to go on, and the text of a skill. The record holds the message as the user typed it.
- AC-225.5: An unattended run finds an environment for the test of the running
  candidate by itself, and tests there without a further question. This is an exception
  to core FR-034. It looks in the launch prompt, the repository's documents and
  configuration, its scripts and its pipelines.
  - **Local first.** The guidance directs the agent to take the first way that gives an
    equal test. "Equal" means the same kind and version of middleware as in the remote
    environment, such as the application server and the database.
    1. Local: everything runs on this computer, for example with Docker Compose, or the
       program alone if it needs no middleware. An equal local test is enough, and nothing is
       tested remotely. This also applies if the repository names no remote environment.
    2. Hybrid: the candidate runs on this computer and uses only the missing part, such as
       the database or a web server, from a development, test or staging environment. The
       test may read data that must not be copied, but saves none of it on this computer.
    3. Remote: the candidate is deployed to such an environment. A temporary folder there
       is a deployment too.

    If none is possible, the agent uses the closest local test and says what differs. The
    draft names the way and its reason.
  - **Direct access only.** The agent checks with a read-only command that this computer
    reaches the environment with its own sign-ins, and deploys directly from this
    computer. It starts no pipeline or workflow for it, because that can reach other
    environments, unless the launch prompt itself orders that pipeline.
  - **Never** production or an environment of unclear purpose, and no new accounts or
    cloud resources. A prompt or repository that forbids the deployment is respected. A
    STAGING environment in `.sdlc/config.json` keeps its own rules.
  - **Order and authority.** A local or hybrid test runs before the code review, like every
    other local test, and is not repeated after it. Only a deployment follows the local tests
    and a passing candidate review. It is bound to the launch prompt, and recorded as DEV whatever the
    name of the environment. A delegated decision does not authorize it.
  - **Shared environments.** The agent changes no data of others and no structure of a
    shared database. It removes only what the test created. It does not
    restore an earlier version, and the draft says that the candidate is still
    deployed.
  - **Best effort.** If nothing can run, the agent records why and continues with the
    authorized draft. The next action does not send the run back to DEV.
- AC-225.6: In an automatic validation cycle, the same captured prompt can
  authorize the push and the DEV test again after a fix, for the current
  candidate only. The candidate must pass Review first, and the remote, refs,
  configuration, scope and lifetime must be those already granted. The DEV target may
  differ, because the agent finds it itself (AC-225.5). Any
  other reuse of a receipt, and every reuse in an interactive session, is refused.
- AC-225.7: The installed package is sufficient to reach the authorized draft. It
  prepares the exact PR description offline. Without a trusted host that verifies
  provider facts, `pr prepare` refuses, and its message, the next action, the
  installed guidance and the guide direct the agent to push and open the draft
  with its own authorized Git and provider tools. The framework claims no credit
  for that push or PR, and the agent reports both.

## FR-226: Choose a reviewer that fits

The agent selects an independent reviewer from what its host offers, instead of using
a code reviewer for everything.

**Definition of Done**

- AC-226.1: Installed guidance separates the review of documents from the review of code
  and tests. The agent reads the descriptions of all reviewers, subagents and review skills
  of its session and chooses the one that is best suited to this kind of artifact, not a
  fixed command, agent, plugin or vendor name. It adds others for areas that need special
  knowledge, such as security. An agent made for searching or quick answers is not a
  reviewer unless nothing else can judge the artifact. For each one it writes one sentence
  that says which part of its description makes it suitable.
- AC-226.2: The reviewer must be able to read the exact input and to run without a user.
  Choosing one installs or enables nothing and widens no access. If none can run, the
  review is reported as blocked.
- AC-226.3: The reviewer knows what the agent knows. Its task has the messages of the user word
  for word, also those from an earlier session of the work item, the messages of the reviewed
  commits, the paths of the project's documents, whatever characters their names have, and the
  findings of earlier reviews. The reviewer of one document also gets the paths of the other
  documents of the work item. Only a message that a hook of the agent CLI received counts as one
  of the user, not a text that the agent hands to the framework.
- AC-226.4: The task says what a finding is: something that keeps the user from getting what
  they asked for, also when something fails. These are none: a demand beyond the request, a rare
  case that destroys no data and that a document names as a limit, a test that could be
  stricter although it performs its case, the time at which a test runs, the opposite of an
  earlier finding, and the settings and records of the framework itself.
- AC-226.5: If the request names a ticket or another source, the reviewers of the documents read
  it, and what it asks for is part of the request. If they cannot open it, they trust the
  document. That is neither a finding nor a reason for `Blocked`.
- AC-226.6: Until the Requirements and the Technical Design have passed, their reviewer compares
  the chosen solution with the simplest one that can do the work, and writes the comparison into
  its result. Correctness decides first, then how much there is to build and to maintain. If the
  simpler one is better, this is the first finding.

## FR-227: Review the code independently

After the local checks pass, a reviewer other than the author reviews each candidate.

**Definition of Done**

- AC-227.1: The review covers the changed code and tests since the merge base with the
  target branch, including uncommitted changes, and the unchanged code, contracts and
  tests that they can affect. It does not cover the whole repository. The target comes
  from the bound pull request if there is one, then from the branch that
  `git config branch.<feature>.gh-merge-base` names for the pull request, otherwise from the
  known default branch. Each is verified locally. An unknown, contradictory or merely cached target
  blocks the review. A remote that is a folder, or any other address at which no hosting
  service can be verified, does not. A fork may use the same branch name as its target. After findings
  the agent fixes the code, repeats the local tests, unit tests first, and follows
  FR-229. In an ordinary session, Review stays the user's step.
- AC-227.2: The review completes without a user. Only a result counts that the hook saw
  from the selected reviewer for exactly this candidate, cycle and specification. The
  record names the reviewer, the reason for the choice, the verdict and the findings.
  A failed, missing, contradictory or outdated result gives no credit. No user receipt
  is created, and the pass is no approval by the Git provider.
- AC-227.3: Candidate Review also compares any registered specification whose
  definition differs from the approved snapshot, after that change passed the
  review in AC-229.4. Give the reviewer the approved and current snapshots,
  and direct it to report requirements, conditions or tests that were removed or weakened
  without need, new contradictions and code that does not match the current text as blocking.
  The reviewer of the changed documents also gets the findings that caused the change, so it
  asks for no reason.
  Recorded test results are not a change of
  definition. A corrected specification can resolve a candidate finding without
  a code change; registering identical content again cannot.
- AC-227.4: A later commit keeps the pass if it changes no code, no test and no definition
  of a registered document, for example a commit of the test results that the framework
  wrote into the Test Plan. The runtime report that was prepared for the earlier commit
  still counts, and the next report names the new commit. Any other commit needs a new
  review, even if the working copy still holds the reviewed content. Results from DEV and
  STAGING belong to the deployed commit.

## FR-228: Test the running candidate before the draft

Besides the unit and static checks, run the real candidate in a runtime that is
available. The authorized draft follows even if that is not possible.

**Definition of Done**

- AC-228.1: The agent takes the runtime and scenario from the repository's instructions,
  the task or another authoritative source. AC-225.5 says which environments an
  unattended run may use. It verifies access and permission first
  and tests representative behavior of the running candidate. A local service, an
  installed CLI or an isolated runtime can qualify. Unit tests, mocks and CI status
  cannot.
- AC-228.2: Sign-off states that a pull request is ready for a person to merge. It needs
  a current code review and a passing runtime test of the same candidate, besides the
  local and provider checks. If every planned test ran and passed before the review, and not
  only unit tests, they are this runtime test, and nothing runs again after it. The pull request must have the reviewed source repository,
  branch and commit and the reviewed target. Another fork does not inherit the review.
  Missing access, a failure or old evidence blocks sign-off and is reported. Sign-off
  is not an approval, a merge or a deployment.
- AC-228.3: After a failure the evidence is kept and the agent looks for the cause in the
  code, the design and the Test Plan. A changed candidate needs new local tests, a new
  code review and a new runtime test. A defect of the candidate that a test finds is
  fixed before the draft, and next actions say so.
- AC-228.4: After the local tests and the code review pass, the agent attempts the
  runtime tests that are left and then creates or updates the authorized draft. A test that is
  blocked, or fails for a reason outside the candidate, does not hold the draft. The
  draft says so prominently. A failed local test does hold it. The report belongs to
  the exact candidate and its code review. An existing draft is reused only with
  current proof that it is the same pull request, from the same repository, and shows
  the current report. A closed or contradictory one is reported, not replaced.
- AC-228.5: Before setup can create anything, the attempt and its open cleanup are
  recorded, so an interruption leaves a trace. Cleanup runs after success and failure,
  removes only what the test created, and is verified. Its result is reported apart
  from the test result. Open cleanup survives retries, new candidates and a return to
  interactive mode. Only its owner can close it, after verifying that everything is
  gone. It does not hold the draft, but every draft of the work item shows it, and it
  blocks sign-off. A short summary says how many entries it leaves out and where they
  are.

## FR-229: Reviews that come to an end

Review the changes thoroughly once and then only the fixes, so that the reviews find
the real problems and still end. The framework, not the agent, decides what each review
covers.

**Definition of Done**

- AC-229.1: Each document alone gets only focused reviews. The first covers what was
  created, changed or deleted in it and what depends on that. Each further one checks that
  every finding is fixed, and then every change since the last review and what it makes wrong
  anywhere, until a review has no findings.
- AC-229.2: The review of all three documents is a full one, at most three times for each
  work item. After findings, the agent fixes them, and the next review is again a full one that
  knows the earlier findings. A full review without findings ends this early. After the third,
  the work goes on as soon as a focused review of its fixes has no findings, and a change after
  that gets only focused reviews. The draft then says that the last full review had findings, or
  that the documents changed after it.
- AC-229.3: The record tells focused from complete reviews. A review counts only if the
  reviewer received exactly the prepared prompt and read the frozen input. Findings
  are kept for the next round, with credentials removed and long entries shortened. If
  a detail is lost, the next review covers the complete scope. A missing, changed or
  interrupted result, a new cycle or a recovery never clears open findings.
- AC-229.4: The blast radius of a changed sentence, table or diagram cannot be
  traced reliably. In unattended mode, when the definition of a registered
  specification changes during Coding for any reason, however small, require one
  observed holistic pass over all three roles on the current content. The agent makes all
  changes first, and no document is reviewed alone. AC-229.2 says what this review covers.
  Refuse candidate Review until then, and name the missing review in the next action.
  Findings of the holistic review may be fixed in any of the documents and return
  to it. Measure the next change from the content that review
  passed. Restoring the last reviewed content needs no further review. Work stays in
  Coding. Test results that the framework records in a Test Plan neither require nor
  invalidate this review.
- AC-229.5: Changes to diagrams must be reviewed like other specification
  content. In unattended mode, guide the agent to write diagrams in the document
  text and to create no image files for specifications. An existing image that
  carries requirements, tests or design decisions is registered under the same
  role with its own `artifactId`, so that AC-229.4 applies to its content.
  Direct specification reviewers to report an unregistered one as blocking.
- AC-229.6: The code gets one extensive review: what was created, changed or deleted,
  everything that depends on it and the user flows that run through it, not the whole
  code base. After it there are only focused reviews of every change since the last one and
  what it makes wrong anywhere, without a limit of rounds. One without findings completes the
  review. If a test fails only sometimes, one failure is proof enough, and the reviewer neither
  repeats the test nor searches for the cause.
- AC-229.7: Every review ends with a request to the reviewer to rate this review from 1 to 10
  and to improve it until it gets 10 before it answers. This adds no round. Wherever a guide or prompt says blast radius, it names at least callers,
  callees, configuration, code that shares the same data, files or settings, and the user
  flows that run through them.
- AC-229.8: A focused review gets the earlier and the current version of each changed
  document, or the commits that the last code review covered. A `Blocked` review reviewed
  nothing: it uses up no full review, and its reasons are no findings, so the same input
  can be reviewed again.

## FR-230: Give each unattended task its own worktree

Unattended tasks that run at the same time, and the user's own checkout, must not
change each other's files, index or branch.

**Definition of Done**

- AC-230.1: The agent creates a linked worktree and a feature branch from the intended
  base before it writes anything, without switching an existing checkout. Tasks that
  run at the same time, and additional bound repositories, have their own. A reviewer
  may read the frozen checkout.
- AC-230.2: The framework verifies the worktree and branch in Git and reserves both for
  the task, across all framework homes on the machine. It refuses the primary
  checkout, a detached or shared branch, the default branch, overlapping worktrees and
  a reservation of another task. Of two tasks that ask at the same time, one gets the
  reservation and the other changes nothing. A new checkout at the same path does not
  inherit it. An interruption or a branch switch does not release it. Interactive
  writers respect it, but need none themselves.
- AC-230.3: Reservations are checked again before managed writes. If a secondary
  repository is unavailable, no Test Plan is written, and verified results are kept
  and written when the matching worktree returns, without repeating the operation. If
  the coordinator's worktree no longer matches, the result is not recorded and the
  operation must be reconciled. The rule grants no right to bypass Git or the host.
- AC-230.4: A person can recover every reservation. Renaming the machine does
  not transfer or lose a reservation held by the same local runtime. List each
  reservation with its owner, state and next step, and name that command in a
  refusal. Release a reservation only when its owner no longer uses it: the work
  item is completed, or the worktree, work item or runtime no longer exists.
  Never release active work. Abandoning unfinished work needs a person outside
  unattended mode and deletes no branch, commit or record.
- AC-230.5: Admission verifies its prerequisites before any specification work.
  Name a default branch that is not recorded, with the command that reads it.
  Refuse a shallow clone with the repairing command, because candidate Review
  needs the merge base. Support every Git release that has the required path
  output, without depending on newer output framing. Search the whole
  checkout for nested linked worktrees regardless of its size; below
  Git-ignored directories, bound the search by depth instead of refusing.

## FR-231: Maximize safe parallel work in every mode

At every stage, keep independent work moving concurrently instead of waiting
for an unrelated task to finish. This applies whether the agent is working
interactively or unattended.

**Definition of Done**

- AC-231.1: The common installed guidance directs the agent in every mode
  to identify independent ready work, run it at the maximum safe capacity
  available to the session, and start newly ready work as capacity frees up.
  Sequence only where dependencies, shared resources, or required
  checkpoints and approvals demand it. Isolate concurrent writers in
  separate owned worktrees and branches where they would otherwise share
  a checkout. Parallel execution does not expand scope or permissions.

## FR-232: Run planned local tests and record what happened

Let the installed CLI produce the evidence for a planned local test, so that a run
needs no separate trusted host and no result comes from the agent.

**Definition of Done**

- AC-232.1: `sdlc test run` runs a command of the agent in the current validation
  cycle and reads the result of each planned test from what the test tool wrote, as
  JUnit XML or TAP. The caller chooses the command, the kind of the tests, a time limit
  and the file under test. It cannot supply a result or an evidence reference. Works in
  interactive and unattended mode, and on all supported platforms.
- AC-232.2: A result belongs to the planned test whose ID stands at the beginning of its
  name, or directly after a prefix that the test tool demands. `T-01` and `T_01` are the
  same ID. The tests in a group whose name has the ID belong to it too, whether the test tool
  reports the group before or after its tests. A name that is only the ID does not count. A planned test without a result stays
  `NotRun`. Unit tests run first. Other tests before the code review wait until every unit
  test has passed.
- AC-232.3: A planned test is `Passed` only if the command ended with 0 and all results
  with its ID passed, and `Failed` if one of them failed. A skipped result is no pass. The
  agent gets only the number of passed tests and, for each failed or missing test, its name
  and the error, checked for secrets. The end of the output is returned only if no result
  explains a failure. A time limit or an interrupt stops the whole process tree. An
  interrupted run records nothing, and a process that a finished run leaves behind does not
  hold it open.
- AC-232.4: The run is refused if there is no current cycle, or if the Test Plan
  or the candidate changed since it started. A result is not recorded if its test
  changed the candidate. Results entered through `evidence test` stay refused for
  automated tests.
- AC-232.5: A local `post-review` runtime test binds the SHA-256 of the file under
  test, which must be unchanged after the run. That evidence satisfies the runtime
  report of FR-228.
- AC-232.6: The code reviewer is told to check that each implemented test proves the
  expected outcome of the Test Plan. A test that performs its case and checks this outcome is
  good enough (AC-226.4). The task also names each test that runs only after the review, and
  each one that is not automated with what was done and seen.
- AC-232.7: A test that cannot be automated is recorded with what was done and what was
  seen. This is refused for a test whose result came from a command on the same candidate.
  As soon as a command gives its result, the test counts as automated, and the code reviewer
  is no longer told that it is not.
- AC-232.9: A test that was set apart for after the code review stays apart when a run before
  the review includes it, unless that run names it together with its new kind. If it fails
  there, the answer says to leave it out of the command.
- AC-232.8: A Test Plan of the old form, which names a command for each test, keeps its rule:
  the framework runs exactly these commands, the caller cannot supply one, and the exit
  code decides. The caller can choose with `--kind` which of these tests run. A test of the
  running program that this plan sets before the code review needs no file under test.

## FR-238: Enforce the order of an unattended run

In unattended mode nobody notices when the agent skips a step. The framework therefore
enforces the order of the stages there, and it gives the reviewers their task itself.

**Definition of Done**

- AC-238.1: A step that comes too early is refused before it runs, with the reason and the
  next step. Before Coding the agent can change only the registered documents of its work
  and `.sdlc/config.json`. Files outside the project stay free. A pull request is refused
  until the code review has passed, and the code review until the local tests have passed.
  A pull request is also refused in a session without a work item, and if the command names the
  program by its path, sets a variable or an option before the action, or stands inside another
  command. A text that only quotes such a command, for example a commit message, is not refused.
- AC-238.2: After each command the framework compares the files, because a shell command can
  write them too. If a project file changed too early, every further step is refused until
  the change is undone. A commit does not hide it. What was there before the run, and what a
  merge brings from others, does not count. Preparing a review and an approval by review
  check the same.
- AC-238.3: In a session in which the user approves each step, nothing is refused. If the
  check before a step fails or takes too long, the step runs, and the comparison after it
  finds an early change.
- AC-238.4: The agent saves each finished step: it commits after each passed review, and
  pushes the feature branch if the task allows a push. If the reviews do not come to an end
  or the budget is nearly used, it commits what is finished, reports the open findings and
  stops. It does not begin the next stage.
- AC-238.5: The agent starts a review with its number only. The framework puts the complete
  task from its records in the place of this text, with the planned model and effort, and
  keeps a record of that. It also does this if the agent copied the task by hand. A reviewer
  that did not get the task says so, does not count, and can be started again for the same
  review. A review with a task that the agent wrote is refused. If a session ends during a
  review, the next one prepares the review again, and a message says so.
- AC-238.6: Up to four reviewers can judge one review. All of them check the same version.
  Their findings form one list, and the review passes only if every one passes. It counts as
  one review. The first answer of each reviewer counts. Starting it again is refused with the
  names of those that have not answered, and a second answer changes nothing.
- AC-238.7: If a project file changes while a review runs, its result does not count. The
  results that the framework writes into a Test Plan are no such change.
- AC-238.8: A failure in a step that a hook does besides its real work, such as archiving
  records, comparing the files or reading a session log, does not cost the agent the hook's
  message, and does not cost the user the record of what they wrote or the mode of the session.
  Stored messages that cannot be read stop no review.
- AC-238.9: A document is reviewed only after a commit. The message says below its title what the
  agent decided and why, and after a review it names each finding with its fix. Otherwise the
  review is refused, with the text that is missing and with a way out that needs no forced push.
  Recorded test results need no commit. If the user forbids commits, the agent gives this text to `prepare` as `changes`.

## Constraints and boundaries

- **No security boundary:** The checks of FR-238 keep an agent on its way. They do not
  stop a program that wants to get around them.
- **Runtime:** Node.js >= 22, zero third-party runtime dependencies, cross-platform
  (Windows, macOS, Linux).
- **Host boundary:** The command changes only the framework's mode. It does not
  configure the agent CLI or widen its permissions. The framework cannot tell whether a
  person or another agent started the session, and its records do not defend against an
  agent that may write any file.
- **No artificial iteration cap:** Only the number of full reviews is limited (AC-229.2). The
  reviews go on until one passes, and the agent never approves its own work instead.
- **Stored messages:** The framework keeps the messages of a session as text in its home
  folder, for the reviewers (AC-226.3). The user documentation says where, and that nothing in
  them is redacted or deleted automatically. They never go into a commit, an audit event or a
  published report by themselves.
- **Trust boundary:** Delegated document-review approval applies strictly to
  the three specification-phase transitions into Coding and never fabricates
  human approval receipts or external permissions.

## Sources

- User requests (2026-12-17): replace the approvals of a run without a person by
  reviews of each document, of all three together and of the code, with a chosen
  model and effort. Require a runtime test before sign-off.
- User request (2026-12-22): add a command that runs a planned test and records its
  result, and close the gaps between a task and its draft pull request.
- User decision (2026-12-28), after a run in which the agent wrote code before the design and
  reviewed it with a task of its own: the framework enforces the order in unattended mode. In
  every other session the user can change it at any time.
- User request (2026-12-30), after live tests in which reviews found something new each time and
  did not come to an end: take over the fixes for unattended reviews and for refusals that
  stopped correct work, with their tests.
- User decision (2026-12-23): unattended mode applies to one session, not to all
  sessions of a user. Code decides it from the first message, not the agent or the
  model. The same command must hold for other agent CLIs and custom harnesses.
- Observed with GitHub Copilot CLI 1.0.127: it refuses options that it does not know.
  Its `sessionStart` hook receives the first message. `copilot -p` passes that message
  as typed. In a window Copilot adds the text of every skill that the message names, at
  any place in the message.
