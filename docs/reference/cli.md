# CLI reference

This page describes every `sdlc` command: its input, its result and what it refuses.
You rarely type these commands yourself. The agent runs most of them while you work.

- To install, update or remove the framework, see
  [Installation](../installation/README.md).
- To run without a person, see [Run unattended](../usage/unattended.md). Its command,
  `/sdlc-unattended`, belongs in a message to the agent. [How it is read](#unattended-mode).

## Command index

**For you**

| Command | Purpose |
| --- | --- |
| [`install`, `update`, `uninstall`, `doctor`](#install-update-uninstall-and-doctor) | Manage and check the installation |
| [`status`](#status) | Show the phase, evidence and next step of a work item |
| [`worktree list`, `release`](#worktree-list-and-release) | See and free the branches of unattended runs |

**For the agent**

| Command | Purpose |
| --- | --- |
| [`init`, `adopt`, `member bind`](#init-adopt-and-member-bind) | Create or register a work item and bind it to a repository |
| [`artifact register`](#artifact-register) | Register the Requirements, Test Plan and Technical Design |
| [`resume`, `context ack`](#resume-and-context-ack) | Continue a work item in a new or compacted session |
| [`receipt latest`, `capture`](#receipt-latest-and-capture) | Find the captured user message behind a decision |
| [`decision prepare`, `apply`](#decision-prepare-and-apply) | Record approvals, permissions and other decisions |
| [`cycle start`](#cycle-start) | Freeze the candidate and its tests |
| [`test run`, `test later`, `test record`](#run-planned-local-tests) | Run planned local tests and record their results |
| [`evidence …`](#evidence-commands) | Record other test results and build artifacts |
| [`doc-review …`, `candidate-review …`](#automatic-reviews) | Run the independent reviews of an unattended run |
| [`pr …`](#pull-request-commands) | Prepare descriptions, record pull request facts, check readiness |
| [`op …`](#external-operations) | Track one external action from intent to verified result |
| [`monitor …`](#pipeline-monitors) | Keep the state of a pipeline that somebody else polls |
| [`repository observe`](#repository-observe) | Record a verified fact about the hosted repository |
| [`handoff staging`](#handoff-staging) | Describe what to test in STAGING, and who does it |
| [`conflict add`, `resolve`](#conflict-add-and-resolve) | Record opposing rules and their resolution |
| [`check`](#check) | Verify documents, records and evidence |
| [`audit format`, `record`, `replay`](#audit-format-record-and-replay) | Carry decisions in commit messages |
| [`prune`](#prune) | Archive finished records |
| [`maintenance select`](#maintenance-select) | Allow a source checkout to maintain the installation from inside the agent's session |

**For integrations**

| Command | Purpose |
| --- | --- |
| [`coverage prepare`, `inspect`](../usage/evidence.md) | Map requirements to tests for a pull request description |
| [`readiness evaluate`, `report`](../usage/evidence.md) | Evaluate normalized test results |
| [`gate`, `hook EVENT`](#hooks-and-the-gate) | Entry points that the agent CLI calls |

**Also described here:** the [review that you start yourself](#candidate-review-through-the-built-in-review),
[Test Plans from version 0.6.0](#test-plans-from-version-060), the [configuration](#configuration),
and [storage and limits](#storage-and-limits).

## Conventions

**Calling the CLI.** The npm package provides the command `sdlc`:
`npx ai-sdlc-framework@latest <command>`. The agent uses the installed copy:
`node "<home>/sdlc/bin/sdlc.mjs" <command>`.

**Network.** The CLI never contacts a server, and it never commits, pushes or resets.

**Input.** Commands that change records read one JSON object of up to 1 MiB, from
standard input, from `--input-file FILE` or from [`--input-json`](#inline-json). Fields marked `?` are optional.
Records refuse text that looks like a credential. A command needs no input if its options say
everything. It stops reading when the object is complete, and after one second if standard input
is a socket to which nothing is written, as in the shells of some agents. It waits for a pipe,
because its input may come late. On Windows every open input is a pipe, so a command without input
can wait there. In Git Bash, end it with `</dev/null`.

**Output.** JSON by default. `--human` prints a short readable view.

**Home folder.** Records live in the home folder that `--home` names. Without it, the
installed copy uses the folder in which it is installed, and the npm package uses that of the
agent CLI.

<!-- for copilot -->
For GitHub Copilot CLI that is `COPILOT_HOME`, else `~/.copilot`.
<!-- end -->

<!-- for claude -->
For the Claude Code CLI that is `CLAUDE_CONFIG_DIR`, else `~/.claude`. The npm package needs
`--host claude`, the installed copy does not.
<!-- end -->

### Options

| Option | Meaning |
| --- | --- |
| `--home PATH` | Home folder for this command |
| `--host HOST` | The agent CLI. Only the npm package needs it, and only if the [installation guide](../installation/README.md) says so. |
| `--cwd PATH` | Repository or worktree; default is the current folder |
| `--work-item ID` | Work item; otherwise found through the session |
| `--session ID` | Session; default is `SDLC_SESSION_ID`, or what the agent CLI sets in its shell if the framework can read it |
| `--repository ID` | One repository of a work item that spans several |
| `--input-file FILE`, `--input-json JSON` | Input without standard input |
| `--human`, `--json` | Output format |
| `--offset N`, `--limit N` | Page of `status` or `check`; limit 1–1000, default 100 |

Other options belong to one command and are described there. The JSON input uses the
names `workItemId`, `sessionId`, `repositoryId` and `cwd` for the same values. Two
sessions must not share a session ID.

### Inline JSON

Every command that reads JSON accepts `--input-json` with one JSON argument, so that the
agent does not have to write a file. The exceptions are `coverage`, `readiness` and the decisions
of the user. Put it last, in single quotes.

| Shell | Notes |
| --- | --- |
| Bash | Write an apostrophe as `'\''` |
| PowerShell 7.3 or later | Write an apostrophe as `''`. Use JSON escapes such as `\u2019` for curly quotes. |
| Windows PowerShell 5.1, or a `.cmd` launcher | Not supported, because they change quotes. Use `--input-file`. |

### Exit codes

| Code | Meaning |
| --- | --- |
| 0 | The command succeeded. For `check` and `test run`: everything passed. |
| 1 | `test run`: a test failed |
| 2 | `check`: a rule is violated. `test run`: a planned test has no usable result. |
| 3 | `check`: something could not be verified |
| 4 | The command was refused or failed |

## Manage the installation

### install, update, uninstall and doctor

| Command | Effect |
| --- | --- |
| `install` | Installs the framework, or replaces an older version in place. `update` does the same. |
| `install --purge-existing` | Removes all framework files and records first. This cannot be undone. |
| `uninstall` | Removes the framework's files, instructions and hooks. Keeps the records and everything of yours. |
| `uninstall --purge` | Also removes the records. This cannot be undone. |
| `doctor` | Checks the installed files and reports what the environment lacks. Changes nothing. |

- `install --source-root PATH` installs from another checkout or unpacked package.
- An installation checks every destination first and restores the previous files when it
  fails. It never touches files that it does not own. When you edited an installed
  file, it stops with `INSTALL_CONFLICT` and names the file.
- `doctor` checks files. It cannot tell whether a running agent CLI has
  loaded them.

### maintenance select

Input: `{sessionId,receiptId,input,sourceRoot}`, where `input` is the complete user
message of the receipt.

Lets the agent run `install`, `update` or `uninstall` from the source checkout
`sourceRoot`, because the user asked for it in this session. The command checks that
the folder holds this framework and that the message is the captured one.

## Work items

A work item is one task. Its portable manifest is `.sdlc/work-items/<id>.json` in the
repository. Its records stay in the home folder.

### init, adopt and member bind

Input: `{workItemId,repositoryId,sessionId,cwd}`

- **`init`** (or `create`) starts a work item at Requirements. If the branch holds a work
  item from another home folder or computer, it starts that one again. Its documents stay
  registered, but its approvals and reviews do not count here, and the `warning` says so.
- **`adopt`** (or `init --adopt`) registers existing work. `historyStartsAt` names the
  commit from which the framework knows the history; the default is the current one.
  This imports no approvals.
- **`member bind`** adds a repository or a new session. `replace: true` moves a
  repository to another folder on the same branch, once its operations are settled.

`init` needs a captured user request in the session, and a Git repository. It creates
neither a repository nor a branch. If the checkout also holds unfinished work of another work
item, the result has a `warning`: use a worktree of your own unless that work is yours.

**In unattended mode** the checkout must be a linked worktree on its own feature
branch. These are refused: the primary checkout, a detached or shared branch, the
default branch, a checkout that another run reserved, a shallow clone, Git before 2.31
(before 2.36 for paths that contain line breaks), and a worktree that encloses another
one. The search for enclosed worktrees skips deeper levels of ignored folders such as
`node_modules`. The reservation holds for every framework home on this machine, not for
other machines. When the default branch is unknown, `init` returns a `warning`, because
the code review needs it.

**Before a repository exists,** a session may start in a folder outside Git. After the
user's request the gate accepts plain `git clone`, `git init`, `git switch` and
`git worktree add` with literal arguments inside that folder. Options that overwrite or
delete are not accepted there. Then run `init --cwd` with the path of the repository.
A folder whose Git data is damaged is an error, not "outside Git".

### artifact register

Input: `{workItemId,role,repositoryId,artifactId?,path,planned?}`

Registers one document with the role `requirements`, `test-plan` or
`technical-design`. Use `artifactId` for more than one document per role.

1. Register the path with `planned: true` before the file exists.
2. Write the file.
3. Register it again without `planned`. This records its digest.

A file that exists already needs only step 3, before and after you change it.

A Git document whose IDs no test could find is refused, with the line: requirements need headings
like `### FR-001 - Title` and conditions like `- AC-001.1: …` with the number of their
requirement, and a Test Plan names these conditions. An approval checks this again. A `warning`
names tests that `sdlc test run` will not run because of their Location, if the Test Plan has that column.

The digest is that of the registered version. Later the framework writes test results into the
Test Plan, so the digest of the file differs. That is expected and needs no new registration.

Approvals need the digest. Paths inside `.git` and `.sdlc` and duplicate paths are
refused. For a file outside the repository, use `externalPath` with an
`authorizationId`: the ID of a `permission` decision with the grant
`artifact-location` for that path.

### status

Shows the phase, documents, tests, review, permissions, conflicts, pull requests and
the next step. It is not an approval.

A response over 256 KiB becomes a list of pages with counts and digests. Follow
`detailCommand` until `nextOffset` is null. An item that a page does not list may still
exist on another page.

### resume and context ack

- **`resume`** rebuilds the state from the records and the commits, finds changed files
  and uncertain operations, and returns the document paths, the next action and a
  token. The summary has at most 1.5 KiB; `detailCommand` leads to the rest. `guides` names the
  installed instructions that the current stage and the mode of the session need, unless the
  summary would get too long. A step to the next stage returns it too.
- **`context ack --token TOKEN`** confirms that the session has read this state. It is
  accepted in the same session, while nothing has changed since.

### worktree list and release

- **`worktree list`** shows the reservations of unattended runs in this clone: branch,
  folder, work item, home, `sessionId`, `state`, `releasable` and `nextStep`.

  | State | Meaning |
  | --- | --- |
  | `active` | The run owns the worktree |
  | `completed` | The work item is finished |
  | `worktree-removed`, `worktree-recreated` | The folder is gone, or is a different one now |
  | `owner-missing` | The home folder or the work item no longer exists |
  | `reservation-missing` | This home expects a reservation that the repository does not have |

- **`worktree release`** takes `{branch,abandon?}` and frees a branch that is not
  `active`. The same work item can reserve it again. With `abandon: true` an
  unfinished work item gives up the branch, so that another task can use it; only a
  person can do that. Neither form deletes a branch, commit, file or record.

### conflict add and resolve

- **`conflict add`**: `{workItemId,id?,reason,scope?,references}`. `references` names
  both opposing rules.
- **`conflict resolve`**: `{workItemId,conflictId,eventId}` with the override decision,
  or `correctionRef` with the corrected file as
  `repository:path@sha256:<content digest>`.

Resolving one conflict does not waive another rule.

### prune

Archives finished operations, replaced evidence, inactive permissions and solved
conflicts. It keeps everything that is open, uncertain or still needed. This also happens by
itself at the end of a turn, and during a long one. If a command is refused with `CAPACITY`,
run it yourself.

## Decisions

A decision needs the user's own words. The hooks capture each message as a *receipt*: its hash and
origin. The text itself is kept apart, in `requests.json`, for the reviewers of an [automatic
review](#automatic-reviews).

### receipt latest and capture

- **`receipt latest`** returns the latest receipt of the session.
- **`receipt capture`**: `{sessionId,source,input,timestamp?}`. Keeps a message for
  reference. It gives no authority, because only a message that a hook captured does.
  An agent cannot create a user message with it, and the reviewers do not get it either.

<!-- for copilot -->
In GitHub Copilot CLI the answer to `ask_user` counts as a message, except in an
unattended session, because there no person wrote it. The receipt holds the answer without the
words `User responded: `, which Copilot puts in front. A dismissed question gives no receipt.
<!-- end -->

<!-- for claude -->
In the Claude Code CLI an answer to `AskUserQuestion` and a plan approved in plan mode are not
messages and give no authority.
<!-- end -->

### decision prepare and apply

1. `decision prepare` with `{workItemId,sessionId,kind,effect,id?}` returns a decision
   ID. For an approval it also stores the exact documents under approval.
2. Ask the user.
3. `decision apply` records the answer:

```json
{
  "workItemId": "wi-example",
  "sessionId": "session-1",
  "decisionId": "decision-ID-returned-by-prepare",
  "receiptId": "receipt-ID-captured-by-hook",
  "input": "The complete user response, matching its captured hash"
}
```

If the user decided something without being asked, supply `kind` and `effect` instead
of `decisionId`. Phase approvals always need `prepare`. Applying the same decision
twice changes nothing. One answer can carry several decisions.

| Kind | Required effect |
| --- | --- |
| `approval` | `transition:{from,to}` to the next phase |
| `override` | `rules:[rule-ID]`, `reason`; optional `transition:{from,to}`, which needs the rule `phase` |
| `stage-completion` | The cycle, and `completedStage`: `local`, `review`, `DEV` or `STAGING`. DEV and STAGING also need the current `deploymentId`. |
| `permission` | `grant`: `push`, `merge`, `auto-merge`, `policy-bypass`, `prod-execution` or `artifact-location`. For a push, see [below](#push-and-pull-request). |
| `pr-publication` | See [below](#push-and-pull-request) |
| `review-result` | The cycle, `status`, `evidenceRef`, `summary`, `blockingFindings`. `Passed` also needs `completedStage: "review"`. |
| `dev-authorization` | The cycle and `target`, after a passed code review |
| `staging-promotion` | The cycle and `target`; optional `completedStage: "DEV"` with the current `deploymentId` |
| `staging-result` | The cycle, `target`, `deploymentId`, `artifactId`, `testIds`, `outcome`, `owner`, `host` and `evidenceRef`. It records results, not the completion of STAGING. |
| `out-of-scope-execution`, `out-of-scope-documentation` | `itemId`; one does not imply the other |
| `scope-inclusion` | `itemId`; the only way to bring an item into scope |
| `revocation` | `revokes:[event-ID]` |
| `work-completion` | `lifecycleStatus`: `active`, `paused` or `completed` |

- **The cycle** means `cycleId`, `candidateDigest`, `testSpecDigest` and
  `configDigest` of the current validation cycle. A changed candidate therefore needs
  a new decision. In unattended mode the same user message can grant the same push or DEV
  permission again for a fixed and reviewed candidate.
- **Scope.** Every effect can have a `scope` with repositories, paths, actions, item,
  operation, environment, target, owner or host. The values must match exactly.
- **Lifetime.** A decision holds for the work item. Narrow it with
  `lifetime:{kind:"cycle",cycleId}`, `{kind:"until",expiresAt}` or `{kind:"once"}`.
- **Revocation** stops later actions, not one that has already been sent.
- **Leaving out a stage.** If the user says "Skip the Technical Design", use an `override` with
  the rule `phase` and the transition from the current phase to the one after it. The same rule
  leads back to an earlier stage. The command refuses a rule that no check asks for and lists the
  valid ones, and a transition that does not start at the current phase.
- **A message that arrived too early.** If a command that might call the input hooks was still
  noted as running when the user answered, the answer does not count as a decision. The command
  says so. The agent ends its turn, and the user answers again.

#### Push and pull request

The framework can record these two permissions only after a
[trusted host](#which-commands-need-an-adapter) has observed the hosted repository. The installed
CLI alone answers `ADAPTER`. Then the user's message is the permission: the agent does exactly
what it allows and says that the framework has no record of it.

With a trusted host, the effect needs all of these fields:

| Permission | Fields |
| --- | --- |
| Push: `permission` with `grant: "push"` | `target`, `remoteUrlDigest`, `sourceRef`, `targetRef` and the booleans `force` and `delete`; optional `sourceRevision` |
| Pull request: `pr-publication` | `repositoryId`, `localRepositoryPath`, `target`, `remoteRepositoryURL`, `sourceRepositoryURL`, `sourceRef`, `targetRef`, `draft` |

`target` is the name of the Git remote, for example `origin`. `remoteUrlDigest` is the SHA-256 of
the JSON list of its push URLs, for example of `["https://host/owner/name"]`.

**`--delegated`** applies a phase approval in unattended mode. It works only for the
three steps from Requirements to Coding, and only after the framework saw a pass
of the required [document reviews](#automatic-reviews). It gives no permission to push,
publish or deploy.

## Local tests and evidence

### cycle start

Input: `{workItemId,cause,configDigest?,sessionId?}`

Freezes the candidate and reads every test from the Test Plan. A candidate is the
content of the member repositories without the registered documents and the framework's
own files. A new cycle starts when the code, the tests, the Test Plan or the
configuration changed. Results and reviews of the old cycle no longer count.

After a commit that adds only recorded test results, framework files or documents as they were
reviewed, local results and the code review still count. Results in DEV and STAGING do not,
because they belong to the deployed commit.

Unit tests run first. All `pre-review` tests must pass before the code review.
`configDigest` is the SHA-256 of the configuration under test; without it the framework
uses the digest of its own configuration.

Plans with more than 100 tests are stored in separate files under the work item. A
missing or damaged file is an evidence gap, not an empty list of tests.

### The Test Plan

The Test Plan says what is tested and which result is correct. It does not say how a test
is run. Its table needs these columns:

| ID | Requirements | Conditions | What is tested | Expected outcome | Status |
| --- | --- | --- | --- | --- | --- |
| T-01 | FR-001 | AC-001.1 | The history of the calculations | Only the last 20 calculations are kept | NotRun |

More about a test, such as its edge cases and boundaries, can follow below the table in any
form. The framework writes `NotRun`, `Passed` or `Failed` into `Status`.
[Test Plans from version 0.6.0](#test-plans-from-version-060) stay valid as they are.

### Run planned local tests

```sh
sdlc test run --work-item wi-example --kind unit --command "npm run test:unit"
```

`test run` runs a command in the current cycle and reads the results by the names of the
tests. It takes no result from its caller.

- **Names.** The name of an implemented test begins with the ID of its planned test and says
  what is tested: `T-01: the history keeps only the last 20 calculations`. If a name must be an
  identifier, the ID follows the prefix that the test tool demands: `test_T_01_history_keeps_20`.
  `T-01` and `T_01` are the same ID. The tests in a group whose name has the ID belong to it too.
- **Results.** The test tool writes JUnit XML or TAP, to its output or to the file or
  folder in `--results`. Only a file that this run wrote counts.
- **Outcome.** A planned test is `Passed` if the command exits with 0 and all results with its ID
  passed. It is `Failed` if one of them failed. Without a result, or with a skipped one, it
  stays `NotRun`.

| Option | Meaning |
| --- | --- |
| `--command COMMAND` | The command that runs the tests. Repeat `test run` for each command. |
| `--kind KIND` | `unit` for the unit tests, which run first. Without it, the other local tests before the code review. `runtime` for the tests that `test later` set apart. If the Test Plan names the commands, it only chooses which of them run. |
| `--results PATH` | The file or folder with the results. Default: the output of the command. |
| `--repository ID` | The repository in which the command runs. Default: the coordinator. |
| `--test ID` | Use only the results of this test. Repeat it for several. |
| `--artifact PATH` | The file under test, for `--kind runtime`. Required in unattended mode. Its SHA-256 is recorded and must be the same after the run. |
| `--timeout-minutes N` | Time limit for the command, 1–1440; default 30 |

- **Execution.** The command runs in `/bin/sh`, or in `cmd.exe` on Windows, from the
  root of the repository. A timeout is a failure.
- **Frozen candidate.** The run is refused with `STALE` if the candidate or the Test
  Plan changed since `cycle start`. If a test changes files of the candidate, its
  result is not recorded. Let tests write to paths that Git ignores.

The answer has the number of planned tests that `passed`, and the name and error of each
`failed` test. `missing` gives the reason for each test without a usable result, and `waiting`
lists the tests that have no pass yet. The end of the output is included only if no result
explains a failure. Values that look like secrets are removed.

A pass proves that the test passed on this candidate, not that the test is a good one.
The code reviewer checks that.

**A test that needs the reviewed application while it runs** is set apart before the code
review. It then does not hold up that review, and the reviewer is told about it:

```sh
sdlc test later --work-item wi-example --kind runtime --test T-07
```

Use `--kind DEV` or `--kind STAGING` for a test in that environment. This is refused for a
test that failed on the current candidate. The next cycle keeps the decision, and so does a run
that includes the test, unless you name it with `--kind` and `--test`. Leave such a test out of the
commands that run before the review. For `STAGING`, the owner and the location come from the
[configuration](#configuration), and a change there applies from the next cycle, or when you
repeat `test later`.

**A test that cannot be automated** is recorded with what was done and seen:

```sh
sdlc test record --work-item wi-example
```

Input: `{testId,status,did,saw}` with the status `Passed` or `Failed`. As soon as a command of
`test run` gives the result of this test, it counts as automated.

## Test Plans from version 0.6.0

A Test Plan of an older version also says how each test runs. It stays valid as it is, with
these columns:

| Column | Values |
| --- | --- |
| Environment | `local`, `DEV`, `STAGING` |
| Level | `unit`, `integration`, `runtime` or another word. Unit tests run first. |
| Checkpoint | `pre-review`, `review`, `post-review`, `DEV`, `STAGING` |
| Mode | `automated`, `semi-automated`, `manual` |
| Owner | Who runs the test: `agent`, `user`, `provider` or `external-system`. For STAGING it must match the configured execution contract. |
| Location | Where the test runs. `sdlc test run` runs only tests at `local`, which is this computer. For STAGING it must match the configured execution contract. |
| Implementation | The test file and name |
| Command | The command for `sdlc test run`. Write `\|` for a pipe. |

For such a plan, use `sdlc test run` without `--command`. It runs every automated `pre-review`
test of the agent that has not passed yet, or the ones in `--test`. Tests with the same
command share one run. Exit code 0 is `Passed`, and any other is `Failed`. The answer has
`runs`, with the end of the output, and `remaining`, with the reason for each test that did not
run.

## DEV and STAGING evidence

These commands record results that `sdlc test run` cannot see.

### Evidence commands

| Command | Input | Purpose |
| --- | --- | --- |
| `evidence test` | `{workItemId,cycleId,testId,status,evidenceRef,expectedMet,owner,host}` and optional `artifactId,deploymentId,runId,operationId,eventId,activity` | Record the result of one test in DEV or STAGING |
| `evidence tests` | `{workItemId,cycleId,results:[…]}` | Record several results together. One invalid row refuses all. |
| `evidence show` | `{workItemId,cycleId,testId}` | Show the status and history of one test |
| `evidence retain` | `{workItemId,evidenceRef}` with a local `file:` reference | Keep a cleaned copy of a report and return its `validation-evidence:` reference |
| `evidence artifact` | `{workItemId,cycleId,artifactId,environment,sourceDigest,configDigest,buildRunId,name,artifactType,evidenceRef,status:"succeeded"}` with the repository, producer and content identities | Record a build artifact |

- DEV evidence needs the current deployment, its artifact and a DEV permission.
- STAGING evidence needs a finished operation (`operationId`) or a `staging-result`
  decision (`eventId`) with the same deployment, artifact, owner and host. Each passing
  test is a result. The completion of STAGING is a separate decision.
- An artifact needs `artifactSha256`, or `artifactImmutableVersion` with
  `artifactRetrievalContext`. A link alone is not enough. A provider adapter must
  confirm that it exists and came from this candidate.
- `evidence retain` proves that a report exists, not that a test passed.

### handoff staging

Returns the deployment, the candidate, the tests and the configured owner and location
for STAGING. The owner is the `user`, an `agent`, the `provider` or an
`external-system`, as the [configuration](#configuration) says.

## Candidate Review through the built-in review

In an ordinary session you start the built-in review of your agent CLI after the local
tests pass. The framework has no command for it. The agent records the result that you
confirm. `evidenceRef` names the review.

<!-- for copilot -->
In GitHub Copilot CLI you type `/review`, and `evidenceRef` starts with
`copilot-cli:/review`.
<!-- end -->

<!-- for claude -->
In the Claude Code CLI you type `/code-review`, and `evidenceRef` starts with
`claude-code:/code-review`.
<!-- end -->

```json
{
  "workItemId": "wi-example",
  "sessionId": "session-1",
  "receiptId": "receipt-user-confirmation",
  "input": "The complete captured user confirmation of the review result",
  "kind": "review-result",
  "effect": {
    "cycleId": "cycle-current",
    "candidateDigest": "candidate-sha256",
    "testSpecDigest": "test-spec-sha256",
    "configDigest": "configuration-revision",
    "status": "Passed",
    "evidenceRef": "<built-in review>/session-reference",
    "summary": "No blocking findings",
    "blockingFindings": [],
    "completedStage": "review"
  }
}
```

The status is `Passed`, `ChangesRequired` or `Blocked`. A result counts only for the
candidate, tests and configuration that were reviewed. Blocking findings lead back to
Coding, and the fixed candidate needs a new cycle and a new review. The same answer can
also permit the push, the pull request or the DEV deployment.

A document-only draft can be pushed before the code review with `earlyDraft: true`. The
framework verifies from the Git diff that it contains only registered documents and
manifests.

## Automatic reviews

In unattended mode separate reviewer agents take the place of your approvals.
`doc-review` is for documents and `candidate-review` for code. Both work the same way:

1. The agent commits what is to be reviewed.
2. **`prepare`** freezes the input and returns the number of the review as `review`, the
   `reviewers`, and a short text in `start`.
3. The agent starts each reviewer with the text in `start`. The hook replaces it with the
   complete task, the model and the effort, so what you see in the call is only the short text.
4. The hook sees the answers of the reviewers.
5. **`finalize`** records the verdict, if it matches these answers. A pass counts only for files
   that have not changed. Findings also count if the agent has already started to fix them.

**`status`** shows the latest reviews and any open attempt.

| Command | Input |
| --- | --- |
| `doc-review prepare` | `{workItemId,sessionId,scope,role?,parentSessionModel?,reviewers?,changes?}`. `scope` is `per-doc` with a `role`, or `final-3doc`. Also as `--scope` and `--role`. |
| `candidate-review prepare` | `{workItemId,sessionId,reviewers,parentSessionModel?}` |
| `doc-review finalize`, `candidate-review finalize` | `{workItemId,sessionId,review,status,findingsCount,summary,effectiveModel?,effectiveReasoningEffort?,modelConfirmed?,fallbackUsed?,fallbackCategory?,fallbackReason?}` |
| `doc-review status`, `candidate-review status` | `{workItemId,sessionId?}` |

**When `prepare` is allowed**

| Phase | Allowed review |
| --- | --- |
| Requirements, Test Plan, Technical Design | `per-doc` for the document of the phase |
| Technical Design, after its `per-doc` pass | `final-3doc` |
| Coding, after a document has changed | `final-3doc`, once for all changes |
| Coding, after all `pre-review` tests passed and no document review is open | `candidate-review` |

Anything else returns `PHASE` or `EVIDENCE` and names what is missing. Results that the
framework writes into the Test Plan do not count as a change.

**Commit first.** `doc-review prepare` refuses a document that is not committed. Below its title,
the commit message says what was decided and why. After a review it names each finding by its
number, for example `Finding 1: the error had no name. Fix: empty input is an error.` If the user
forbids commits, pass this text as `changes`, at most 8,000 characters.

**What the reviewer gets.** The messages of the user, the commit messages, the paths of the
Markdown files in the repository, the findings of earlier reviews and, for one document, the paths
of the other two. The reviewer checks the work against the request and asks for nothing beyond it.
If the request names a ticket, the reviewers of the documents read it. If they cannot open it,
they trust the document.

**Reviewers.** `reviewers` is a list of 1 to 4 `{agentType,rationale}`: separate agents that suit
the review, can read the files and return their result. `reviewer` with one of them works too.
Several reviewers judge the same version at the same time and count as one review. Their findings
form one list, and the review passes only if every one passes. The first answer of each reviewer
counts, and one that has answered can't be started again for the same review.

The model and the effort are the ones that the user chose with an [option](#unattended-mode),
otherwise those of the session. `prepare` shows them as `dispatchModel` and
`dispatchReasoningEffort`. A value is null only if the framework does not know it.

<!-- for copilot -->
In GitHub Copilot CLI the reviewers start with the `task` tool and its `agent_type`.
<!-- end -->

<!-- for claude -->
In the Claude Code CLI the reviewers start with the `Agent` tool and its `subagent_type`.
<!-- end -->

**What does not count.** A review whose task the agent wrote is refused. A task that the agent
only copied is replaced by the right one. If a project file changes while a review runs, its
result does not count. Results that the framework writes into the Test Plan are no such change. If
a reviewer answers `NOT DELIVERED`, it did not get its task, and the agent starts the same review
again. If the session ended during a review, the next one prepares it again.

**Focused and full.** `prepare` decides what a review covers and returns it as
`passKind`. A focused review is repeated until it has no findings.

| Review | `full` | `focused` |
| --- | --- | --- |
| `per-doc` | Never | First what the branch created, changed or deleted and what depends on it. Then the last findings, and every change since the last review with what it affects. |
| `final-3doc` | At most 3 for each work item, one after the other. One without findings is enough. | The changes after the third full review. Its pass is enough. |
| `candidate-review` | Once: all changes since the merge base, everything that depends on them and the user flows that run through them, not the whole repository | Every later review: the last findings, and every change since the last review with what it affects. Its pass is enough. |

A focused review of documents gets `changes` with the earlier and the current version of
each changed document. One of code gets `reviewedRevisions` with the commits of the last
review. A `Blocked` review does not count, and the reasons in it are not findings.
If the last full review of all three documents had findings, or a document changed after
it, the section of `pr runtime-report` for the draft says so.

**Rating step.** Every review ends with the same request: the reviewer rates its review from 1 to
10 and improves it until it is a 10. Only then it answers.

**Simplest solution.** Until the Requirements and the Technical Design have passed, their reviewer
also compares the chosen solution with the simplest one that does the work. Its answer has this
comparison in the field `solutions`. If the simpler one is better, that is the first finding.

**Comparison base of the code review.** The merge base with the default branch, from
`defaultBranch` in the [configuration](#configuration) or from a provider adapter. If the pull
request goes to another branch, name it with `git config branch.<feature>.gh-merge-base <branch>`,
the setting that `gh pr create` uses too. The framework does not guess `main`. If the base is
missing, the review is not prepared.

**Changed documents.** The code review also lists every document that differs from the version
approved for Coding, with both versions. The reviewer reports requirements that were removed or
weakened without need, and new contradictions. The review of the changed documents also gets the
findings that caused the change.

**Findings.** The reviewer returns at most 64 findings and 16 KiB. The framework
removes text that looks like a credential and shortens entries over 4 KiB. If anything
was left out, the next review covers the full scope again.

**Verdict and model in `finalize`**

- `status` is `Passed`, `ChangesRequired` or `Blocked`. The verdict, the number of
  findings, the model and the effort must match what the hook saw.
- Leave out the model, the effort and the fallback. The framework saw them and adds them. If you
  give one of them, it must match.
- `effectiveModel` is the model of the review, and `actualModel` the full name of the one that ran,
  if the agent CLI reported it. If another model ran than planned, both name that one.
  `session-default` means that the agent CLI did not say it.
- If the CLI refused the model or effort, start the same review again as the hook or `resume` says. The
  record gives the reason in `fallbackReason` and `fallbackCategory`: `model-unavailable`,
  `effort-unavailable`, `invalid-config` or `runtime-fallback`.
- If the agent started a reviewer in another way than `prepare` says, its
  answer does not count. The hook says what differed, and so does `finalize`.

A passed code review completes the review step. It gives no permission to publish.

## Pull requests

The agent performs these actions with your own tools. The CLI records what was
permitted and what happened.

The table in [Which commands need an adapter](#which-commands-need-an-adapter) says what works
without one.

### Pull request commands

| Command | Purpose |
| --- | --- |
| `pr runtime-report` | Record how the running code was tested before the draft |
| `pr description-prepare` | Render the pull request description |
| `pr prepare` | Look for an existing pull request and prepare the publication |
| `pr create-result` | Record the created pull request |
| `pr adopt` | Record an existing pull request. This gives no permission. |
| `pr update` | Record fresh checks, reviews and the merge state |
| `pr evaluate` | Say whether the pull request is ready |

**`pr runtime-report`**: `{repositoryId,attempt?:{status,reason?},cleanup?:{status,reason?,settles?,resolves?}}`

If all planned tests have passed before the code review, and they are not only unit tests, nothing
runs again. Then call it once after the review, with `attempt.status: "Completed"` and
`cleanup.status: "NotNeeded"` or `"Passed"`. The reason says how the running code was tested.
Otherwise call it twice, after the code review passed:

1. *Before the test creates anything:* `attempt.status: "Preparing"` and
   `cleanup.status: "Unverified"`, with reasons that name the scenario and the cleanup
   plan. The report ID that it returns opens a cleanup obligation.
2. *After the test and the cleanup:* `attempt.status` is `Completed`, `Failed` or
   `Blocked`. `cleanup.status` is `Passed`, `Failed`, `NotNeeded` or `Unverified`, with
   `cleanup.settles` set to that report ID.

- With only `{repositoryId}` it returns the stored report and any
  `unresolvedCleanupReportId`.
- Every status except `Completed`, `Passed` and `NotNeeded` needs a reason of one line
  and at most 300 bytes.
- A failed or unverified cleanup stays in every later description. To clear it, verify
  that **all** test resources are gone and report `cleanup.status: "Passed"` with
  `cleanup.resolves` and the `unresolvedCleanupReportId`, without `attempt`.
- It returns the `section` for the description, `testingStatus`, `cleanupStatus`,
  `runtimeReady` and `runtimeReport`. Only recorded test evidence for the reviewed
  candidate makes the testing status a pass. The cleanup status is the agent's own
  statement.

**`pr description-prepare`**: `{workItemId,repositoryId,sourceRevision,class,body,descriptionVersion?,runtimeReportId?,draft?,removeRuntimeSection?}`

Returns the body with the test section first and the requirements coverage last. `class`
is `pr-create` or `pr-update`. An unattended draft needs `runtimeReportId` from the
current report. Without a report, pass `draft: true`; an open cleanup is then still
disclosed. An update replaces only the two generated sections, and needs the current
body and `descriptionVersion`. After somebody marked the draft as ready, an update with
`draft: false` keeps the test section, or removes it with `removeRuntimeSection: true`.
See [the description handoff](../usage/evidence.md#6-authorized-pr-description-handoff).

**`pr prepare`**: provider, connection, `repositoryId`, `sourceRef`, `targetRef`,
`sourceRevision`, `targetRevision`, `remoteSourceRevision`, `draft` and `matches`, the
pull requests that the provider found. It reuses one suitable match and stops when
several fit. A pull request from a fork needs verified facts about both repositories.

**`pr create-result`** takes `{workItemId,pr,intentId,operationId}`, and **`pr adopt`**
takes `{workItemId,pr}`. The `pr` object has `provider`, `connection`, `repositoryId`,
`sourceRef`, `targetRef`, `sourceRevision`, `targetRevision`, `draft`, `prId`, `url`,
`state` (`active`, `merged` or `closed`) and `evidenceRef`; optional `autoMerge`,
`scope` and `mergeRevision`.

**`pr update`**: `{workItemId,prRecordId,policyVersion,sourceRevision,targetRevision,requiredChecks,checks,providerEvidenceRef,reviewsSatisfied?,merged?,mergeContext?,runMonitorRefs?}`.
Each check has its ID, status, revisions, `evidenceRef` and the identity of its run.

**`pr evaluate`** answers one of two questions:

| Question | Input |
| --- | --- |
| Can this pull request be merged? | `purpose: "sign-off"`, `prRecordId`, `prId`, `repositoryId`, `localRepositoryPath`, `remoteRepositoryURL`, `sourceRevision`, `targetRevision`, `policyVersion`, and in unattended mode the current `runtimeReport` |
| Can this candidate be deployed? | `environment`, and with `requireArtifact: true` also `localRepositoryPath` and `remoteRepositoryURL` |

- An unattended sign-off also needs the reviewed candidate, passed tests of the running code,
  before or after the review, and no open cleanup.
- PROD always needs a validated pull request and uses the artifact that was tested in STAGING.
- Facts older than one minute must be read again.
- "Ready" is an answer, not a permission.

## External actions and pipelines

### Which commands need an adapter

The CLI believes no statement about a server that it cannot verify. Such facts need a
*trusted host*: a program that calls the framework with verifier functions for your
provider.

| Works with the installed CLI | Needs a trusted host |
| --- | --- |
| `pr description-prepare`, `pr runtime-report`, `op prepare`, `op show` | `repository observe`, `pr prepare`, `pr adopt`, `pr create-result`, `pr update`, a successful `op record` of a remote action, `evidence artifact`, a passing sign-off |

Without a trusted host the agent opens the pull request with its own tools, and the
framework does not follow it. To write one, see
[Provider adapters](../integrations/provider-adapters.md) and
[GitHub](../integrations/github-adapters.md).

### External operations

One operation stands for one external action, such as a push or a deployment.

1. `op prepare`: `{workItemId,sessionId,operationId?,action,request,correlationKey,intent}`,
   where `request` is the exact `{toolName,toolArgs,cwd}`.
2. `op mark-dispatching --operation ID`, immediately before the call.
3. The agent makes the call. The gate accepts exactly one matching call.
4. `op record`: `{workItemId,operationId,status,handle?,evidenceRef?,target?,requestFingerprint?,expectedMet?,providerStatus?}`.
5. `op reconcile`, with the same input, after a read-only query when the result was
   unclear.

`op show --operation ID` shows the record.

- **States:** `prepared`, `dispatching`, `submitted`, `running`, then `succeeded`,
  `failed` or `cancelled`. `not-started` needs proof that nothing was sent.
- **A lost answer makes the operation uncertain.** Never repeat it. Query the provider
  and reconcile. An override of the rule `uncertain-retry` permits a new operation; the
  old one stays visible.
- An operation ID belongs to one request. A different request returns `ID_CONFLICT`.
- After the agent's tool call returns, the operation is marked uncertain, because the hook
  data cannot tell a late answer from a repeated call. Reconcile it.
- A managed push has one remote, one push URL and one full
  `refs/heads/source:refs/heads/target`. Force and delete need their own overrides.
- Publishing code and every DEV, STAGING or PROD action need a passed code review of the
  current candidate.

**`action`** has a `class` and the fields that belong to it, such as `repositoryId`,
`environment`, `target`, `sourceRef`, `targetRef`, `sourceRevision`, `artifactId`,
`deploymentId`, `testId`, `owner`, `host`, `provider`, `pipeline` and `stages`.

| Group | Classes |
| --- | --- |
| Local work | `read`, `bookkeeping`, `document`, `configuration`, `code`, `local-build`, `test` |
| Publishing | `push`, `pr-create`, `pr-update`, `pr-validation`, `merge`, `auto-merge`, `policy-bypass` |
| Delivery | `build`, `artifact`, `artifact-produce`, `pipeline`, `deploy`, `notification` |
| Recommendations | `recommend-staging`, `recommend-prod` |
| Not managed | `destructive`, `unknown` |

### repository observe

Input: `{workItemId,repositoryId?,selectedRemoteName?,localRepositoryPath,remoteRepositoryURL,provider,connection,repositoryRef,revision,defaultBranchRef?,verifiedBranch?,observedAt,evidenceRef,adapterObservation?,pushURL?}`

Records which hosted repository a Git remote belongs to. It checks the fetch URL, or
with `pushURL: true` the push URL. If the two differ, each needs its own observation
and its own permission. `verifiedBranch: {branchRef,revision}` states that a branch is
at a commit. Two separate facts do not prove that.

### Pipeline monitors

The framework stores the state of a pipeline run. It starts no timer and calls no
server. A scheduled task in your agent host does that with its own tools.

| Command | Input and effect |
| --- | --- |
| `monitor attach` | `{identity,origin,schedulerAvailable,readAvailable,…}`. Starts a record. `identity` has `provider`, `connection`, `scopeRef`, `executionRef` and optional `definitionRef`, `attemptRef`. For a pull request check add `prRecordId`, `checkId`, `sourceRevision`, `targetRevision`. |
| `monitor associate` | `{runKey,workItemId,prRecordId,checkId,sourceRevision,targetRevision,evidenceRef}`. Links a run to a pull request check later. |
| `monitor refresh-capabilities` | `{runKey,schedulerAvailable,readAvailable,evidenceRef}`. Updates whether polling is possible. |
| `monitor due` | Lists the runs that need a poll |
| `monitor claim` | `{runKey,workerId,replaceInterrupted?}`. Reserves a run for one worker and returns `claimGeneration`. |
| `monitor begin-poll` | `{runKey,workerId,claimGeneration}`. One poll at a time, every 300 seconds. |
| `monitor observe` | The claim, the identity, and `status` with `evidenceRef`, or `error`. Status: `queued`, `running`, `waiting-approval`, `succeeded`, `failed`, `cancelled`. `--evidence-file FILE` attaches a report. |
| `monitor link` | `{runKey,adapterId,observation,evidenceRef}`. Verifies the web link of the run through its adapter. |
| `monitor notice` | `{runKey,deliveredRef?,noticeGeneration?}`. Returns the message for the user, or records that this message was shown. |
| `monitor interrupt` | `{runKey,reason}`. Records that nobody polls any more. |
| `monitor prune` | `{runKey}`. Archives a finished run after its notice was shown. |

Without a scheduler or read access a monitor is `blocked`, never "active".

## Configuration

`.sdlc/config.json` is optional, except that an unattended run needs `defaultBranch`
unless a provider adapter supplies it. The agent writes it when it is missing.

```json
{
  "schemaVersion": 1,
  "defaultBranch": "refs/heads/main",
  "commands": [
    {"command": "npm test", "action": {"class": "test", "environment": "local",
      "testId": "T-01", "owner": "agent", "host": "local"}}
  ],
  "environments": {
    "DEV": {"target": "reports-dev", "configDigest": "dev-config-revision",
      "allowedStages": ["pre-production"], "pr": {"required": false, "validation": false}},
    "STAGING": {"target": "reports-staging", "configDigest": "staging-config-revision",
      "allowedStages": ["staging-deploy"],
      "execution": {"owner": "user", "locations": ["secured-runner"]}}
  },
  "environmentMappings": [
    {"provider": "ci-provider", "pipeline": "application-delivery",
      "label": "pre-production", "environment": "DEV",
      "target": "reports-dev", "configDigest": "dev-config-revision"}
  ],
  "toolAdapters": [
    {"toolName": "provider_exact_read_tool", "match": {"action": "get"},
      "action": {"class": "read"}}
  ]
}
```

| Key | Meaning |
| --- | --- |
| `defaultBranch` | Branch that pull requests target, as a full ref |
| `remote` | Name of the Git remote to use. Set it if the repository has several, or if its only one is not called `origin`. |
| `commands` | What a command does. The whole command must match. An entry can also have `platforms`, a list of `darwin`, `win32` and `linux`, and `shell`: `bash`, `powershell` or `cmd`. It then counts only on these systems or in this shell. |
| `environments` | Target, configuration, allowed pipeline stages and pull request rules of DEV, STAGING and PROD |
| `environments.STAGING.execution` | The STAGING execution contract: the owner (`user`, `agent`, `provider` or `external-system`) and the locations of the tests. A different owner or location needs a changed contract or a `staging-execution-contract` override for the cycle. |
| `environmentMappings` | Which environment a provider's label means |
| `toolAdapters` | What a tool call does, by exact tool name and fields |

Some settings have no effect: `artifactLocations`, and `buildPipeline`, `deployPipeline`, `tests`
and `artifact` of an environment. The framework accepts them but does not use them.

Take tool names and fields from the provider's documentation. A command or label that
is not listed or is ambiguous stays unmanaged: it runs, but earns no credit.

## Check and audit

### check

`check artifacts|state|history|evidence|all` returns every finding. Without a word it checks all.

| Verdict | Exit code |
| --- | --- |
| `satisfied`, `not-applicable`, `authorized-deviation` | 0 |
| `violation` | 2 |
| `unverified` | 3 |
| `error` | 4 |

The worst verdict decides, in the order error, violation, unverified. Missing evidence
never counts as success.

Large results come in pages, as with `status`; every page repeats the overall verdict.
A finding that is too long or could contain a secret appears as a digest.
`check KIND --finding N` returns its cleaned text in parts of up to 65,536 characters.

`check` verifies structure: headings, IDs, tables and digests. Whether a requirement is
sensible is for reviewers to judge.

### audit format, record and replay

- **`audit format`** `{eventIds?}` returns the `SDLC-Work-Item` and `SDLC-Event`
  trailers for a commit message. Copy them completely. An `SDLC-Event` line with only the
  ID of an event is ignored, because it restores nothing.
- **`audit record --commit FULL_SHA`** verifies the commit and its trailers. Add
  `--repository ID` (`repositoryId`) if the work item has several repositories.
- **`audit replay`** reads the trailers again and restores the decisions that they
  hold.

Records that were lost before they were committed cannot be restored. Git does not
prove when code was written.

## Hooks and the gate

The agent CLI calls the framework through hooks. `hook EVENT` reads the event as JSON,
with the fields that the agent CLI sends.

<!-- for copilot -->
For GitHub Copilot CLI the hooks are in `hooks/sdlc.json` in the home folder. The fields
follow the
[Copilot hooks reference](https://docs.github.com/en/copilot/reference/hooks-reference).
<!-- end -->

<!-- for claude -->
For the Claude Code CLI the hooks are in `settings.json` in the home folder, and `/hooks` lists
them. The fields follow the
[Claude Code hooks reference](https://code.claude.com/docs/en/hooks). There the events are named
`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`,
`PreCompact`, `Stop` and `SessionEnd`, in the order of this table.
<!-- end -->

| Event | What the framework does |
| --- | --- |
| `sessionStart` | Decides the [mode](#unattended-mode) and gives the agent the state of its work |
| `userPromptSubmitted` | Captures the message as a receipt |
| `preToolUse` (`gate`) | Links a tool call to a prepared operation or review. In unattended mode it also gives reviewers their task and [enforces the order of the stages](#enforced-order). |
| `postToolUse`, `postToolUseFailure` | Records the results of reviewers and operations. In unattended mode it also compares the project files. |
| `preCompact`, `agentStop`, `sessionEnd` | Keeps the state for the next session |

**The gate is advisory when you approve each step.** It gives credit to actions that it
recognizes and blocks nothing. An unknown command, an error or a timeout falls through to the
normal permissions of your agent CLI, in every mode. The hooks and the local records are not a security
boundary against a program that can write to your files.

### Enforced order

In [unattended mode](#unattended-mode) the hook refuses a step that comes too early and tells the
agent why:

| Too early | Until |
| --- | --- |
| A change of a project file. The registered documents of the work, `.sdlc/config.json` and files outside the project can change. | Coding begins |
| Every other step, after a project file changed too early in any way | The change is undone |
| `candidate-review prepare` | The local tests have passed |
| A pull request, also in a session without a work item | The code review has passed |

### Unattended mode

The first message of a session decides its mode:

```text
/sdlc-unattended [--reviewer-model ID] [--reviewer-effort LEVEL] [task]
```

| Part | Rule |
| --- | --- |
| `/sdlc-unattended` | The message must start with it. Upper and lower case are equal. Anywhere else, or as part of another word, it changes nothing. |
| `--reviewer-model ID` | Model for the reviewers. Default: the model of the session. |
| `--reviewer-effort LEVEL` | `none`, `minimal`, `low`, `medium`, `high`, `xhigh` or `max`. Default: that of the session. |
| Task | Everything else. Without it the agent asks for the task. Options after the first word of the task belong to the task. |

- A resumed session is decided again from the message that it is resumed with.
- The mode is saved with the session, so `status` and `resume` show it after a
  compaction. It is not saved anywhere else.
- If a reviewer option is not valid, or the CLI refuses it when a review starts, that
  review uses the model and effort of the session. The record gives the reason.

<!-- for copilot -->
GitHub Copilot CLI gives the first message to `sessionStart` as `initialPrompt`. A start
without it is attended. In its window Copilot adds the text of the `sdlc-unattended` skill
to the message, and the framework removes it before it applies the rule.
<!-- end -->

<!-- for claude -->
In the Claude Code CLI the first message that you type decides, also after `/clear`. It reaches the
framework through `userPromptSubmitted`. The model is `opus`, `sonnet`, `haiku` or `fable`,
and the efforts `none` and `minimal` are not available.
<!-- end -->

## Storage and limits

| Where | What |
| --- | --- |
| `.sdlc/work-items/<id>.json` in the repository | Portable manifest of a work item |
| `.sdlc/config.json` in the repository | [Configuration](#configuration) |
| `<home>/sdlc/runtime/` | Sessions, work items, records and monitors of this machine |
| `requests.json` in `runtime/sessions/<id>/` and `runtime/work-items/<id>/` | [The messages of the user](../usage/README.md#your-messages) as text. They are not redacted and not deleted automatically. |

| Limit | Value |
| --- | --- |
| Input of one command | 1 MiB |
| Checkpoint; decision; operation or other record | 16 KiB; 64 KiB; 4 KiB |
| Validation cycle; one stored evidence object | 256 KiB; 4 MiB |
| Tests stored inside a cycle | 100 |
| Open operations; open conflicts | 20; 20 |

A command that exceeds a limit fails. It does not cut off data. Writes are atomic, and locks
belong to one process. A command waits up to 20 seconds while another process uses the same work
item, for example the hook of another tool that checks the files. An old lock is not removed
because of its age alone. Network file systems and power failures are not covered by the tests.
