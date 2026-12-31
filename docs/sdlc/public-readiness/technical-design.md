# Technical Design: Public repository readiness

How this repository tests itself, proves the results, and publishes a release.

- [Requirements](requirements.md): FR-200 to FR-215
- [Test Plan](test-plan.md): T-PRD001 to T-PRD089

This page describes the current solution. Earlier versions of it contain the history of single
changes; they are in Git. Results are not recorded here: look at the CI run of a commit or the
evidence files of a release.

## 1. Overview

```text
change
  -> local gate: 27 checks, no tools except Node and Git
  -> pull request: all tests on 4 systems, with one package built once
       -> required checks "All tests passed" and "Requirements coverage"
  -> approval of the owner -> merge
  -> release (started by hand)
       -> build once -> test on 4 systems -> seal -> GitHub draft -> npm -> public
       -> test the public files -> completion evidence
```

| Part | Code |
| --- | --- |
| Test inventory, profiles and runner | `scripts/validation-inventory.mjs`, `test-profiles.mjs`, `test-runner.mjs`, `test-worker.mjs`, `test-scheduling.mjs`, `test-budget.mjs` |
| Tests on the four systems | `scripts/ci.mjs`, `native-validation.mjs`, `native-toolchain.mjs`, `.github/workflows/ci.yml`, `native-tests.yml`, `copilot-cli.yml`, `claude-cli.yml` |
| Evidence and readiness, also for other projects | `src/evidence.mjs`, `validation-readiness.mjs`, `validation-report.mjs`, `validation-evidence.mjs`, `validation-catalog.mjs` |
| Requirements coverage in the pull request | `src/coverage.mjs`, `coverage-cli.mjs`, `.github/workflows/coverage.yml` |
| Merge rules | `.github/rulesets/`, `.github/CODEOWNERS`, `scripts/workflow-policy.mjs` |
| Packages | `scripts/package.mjs`, `package-platforms.mjs`, `packaging/` |
| Release | `.github/workflows/release.yml`, `npm-publish.yml`, `release-acceptance.yml`, `scripts/release-*.mjs`, `npm-handoff.mjs`, `publish-release.mjs`, `accept-release.mjs` |

**Limits.** The shipped framework needs only Node >=22 and has no dependencies. There is no
additional service, database, GitHub App or npm token. The evidence functions work without GitHub.
Everything else on this page is for this repository and is not installed for users.

## 2. Tests

### 2.1 Inventory

A planned test (`T-PRD014`) and an executed assertion are different things: one planned test can
need many assertions on several systems. The inventory connects them.

- The Test Plan names the tests, their conditions, and the file and test name that implements them.
- `compileValidationInventory` reads every test file without running it and lists its tests with a
  digest of their source.
- A run registers the tests that it really executed. The result is compared with the inventory.

A missing, additional or duplicate test fails the run. A skipped test is reported as `NotRun`, never
as passed. Therefore a test cannot disappear because it was renamed, filtered or not found.

A test that creates cases in a loop declares them, so that the list is known before the run.

### 2.2 Profiles

| Profile | Content |
| --- | --- |
| `critical` | The 16 unit checks and 11 selected risks: 27 at most. The list is in `test-profiles.mjs` and in the [Test Plan](test-plan.md#31-closed-local-sanity-membership). Both must agree. |
| `targeted` | Named files and tests |
| `full`, `coverage` | Everything |
| Pull request | Everything that applies to the system, divided among several jobs |

New tests do not enter the critical profile automatically. Growth needs an explicit change of the
budget with a reason. Time limits are guidance. A slow result is reported, but does not fail a
correct one.

### 2.3 Parallel execution

- Each test file runs in a process of its own. Independent top-level tests of one file can be
  separate groups. Tests in one group keep their order.
- A group declares its dependencies, exclusive resources and the number of workers that it needs.
  Groups that fit into the free capacity start first with the largest and then the longest.
- **One budget for the whole tree.** The first runner opens a local broker. A nested runner borrows
  from the same budget instead of starting its own. A parent that waits for a child gives its slot
  back.
- A failure stops the groups that depend on it. The others continue, and every result is kept.
- Cancelling stops the processes that the run started, and waits until they are gone.

Each group has its own home, cache, Git and temporary folders. Tests that change environment
variables or modules never run at the same time in one process.

On Windows a helper in `test/windows-runtime-observer` watches how a stopped command ends. PowerShell
starts it and compiles its C# part, which takes about a second, but much longer on a busy runner. Both
steps have their own limit of 15 seconds, and the second one begins when the compilation begins. The
limits for the watched command are separate and stay short.

### 2.4 Reports

A run writes a report with every case, its raw result, times and exit code. It is written before the
gate evaluates it, also after a failure or cancellation. The summary of the GitHub job lists what
failed and links to the log.

## 3. Evidence for any project

This part ships with the framework as `ai-sdlc-framework/evidence`. It needs no CI system.

| Function | Result |
| --- | --- |
| `normalizeExecutionReport(report, context, verifier)` | Checked observations from a test report |
| `evaluateReadiness(specification, observations, context)` | `Passed`, `Failed` or `NotRun` for a profile, with the reason for each case |
| `createEvidenceBundle(evaluation, objects)` | One file with the evaluation and its evidence |
| `readEvidenceBundle(bundle, expected, verifier)` | The same, verified again |
| `renderReadinessReport(evaluation, …)` | A report for people |

Rules:

- **An observation is not an approval.** A report from CI never becomes a phase approval or a managed
  test result. A managed import checks that it belongs to the current validation cycle.
- **Who says so matters.** A field `verified: true` has no effect. The host passes a function that
  asks the source, for example GitHub. Without it the result is `NotRun`, with the gap named.
- **Current means the same inputs.** If the code, the documents, the configuration, the tools or the
  package changed, an earlier result does not count.
- **A later failure wins** over an earlier success. All attempts are kept.
- Exit code 0 means everything required passed, 1 means a test failed, 2 means that evidence is
  missing or invalid.

Reports are cleaned of secrets before they are stored. The digest of the original and of the cleaned
file are both kept. If a file cannot be cleaned without changing its meaning, it is refused. Large
results are split into pages with digests. Nothing is cut off silently.

## 4. Pull requests

Two rules decide how this repository uses CI:

1. **No duplicate flows.** Every question, such as "did the tests pass?", is answered in one place.
2. **GitHub first.** Where GitHub offers a supported function, it is used instead of code of our own.
   Our own code does only what GitHub cannot know: which tests must exist, and whether the reports
   really show that each of them ran.

| Question | Answered by |
| --- | --- |
| Did everything pass? | GitHub's required check `All tests passed` |
| Did every planned test really run? | The last step of the same check, `scripts/ci.mjs verify` |
| Does the description match the documents? | GitHub's required check `Requirements coverage` |
| Did the owner approve this version? | GitHub's approval rule with `CODEOWNERS` |
| Are all conversations resolved? | GitHub's rule for conversations |
| Is the result still current? | GitHub binds a check to its commit, and requires a branch that is up to date with `main` |
| Which run counts after a new push? | GitHub's `concurrency` cancels the older run |

### 4.1 Tests

`ci.yml` runs when a pull request is opened, reopened or gets a new commit, also from forks. It has
read-only permission and no secrets.

```text
minimum-node, copilot-cli, claude-cli --------------------------+
source -> units on each system -> other tests on that system ---+-> All tests passed
```

1. **Freeze.** `source` checks the source, builds the package once and divides the tests into parts.
2. **Units.** Linux, Windows, Apple silicon and Intel Mac download this package by its ID and digest,
   and run their unit tests.
3. **Other tests.** When the units of a system passed, three jobs share its other tests. The slowest
   tests are spread first. Tests that depend on each other stay together. Every test belongs to
   exactly one part.
4. **Homebrew.** Each Mac runs a real installation, upgrade and removal with a Homebrew of its own,
   in a short path that the job creates and removes. A real system installation is never used.
5. **Minimum Node.** One job runs the local gate on the oldest supported version.
6. **Copilot CLI** and **Claude Code.** The installed framework runs in each real agent CLI on all
   four systems, with a script in place of the model. Each job has only its own CLI.
7. **All tests passed.** This job always runs, because GitHub counts a skipped required check as
   passed. It first requires that every other job succeeded. Then it reads the reports of all parts
   and fails if a planned test is missing, was skipped without a declared reason, ran twice, or
   belongs to another commit, package or run.

A job installs only the tools that its tests need, with pinned versions and digests, for example Go
only where a Go test runs. A tool that cannot be installed fails the job.

If a job fails for a reason outside the change, **Re-run failed jobs** is enough. The results of the
other jobs of this run stay valid.

An edit of the title or description does not start `ci.yml`, and neither does a change of the target
branch. GitHub looks for a required check only in the newest run of a workflow. A run without tests
would therefore either hide the last result or replace it.

### 4.2 Untrusted changes

The tests run code of the pull request, so they get nothing worth stealing: no secret, no write
permission, no deployment. No workflow runs with privileges on a pull request. `workflow-policy.mjs`
checks this, and that every action is pinned to a commit.

A pull request can change its own workflow and tests, and could make a check pass that way. No check
inside the pull request can prevent this. These rules do:

- Nothing is merged without the approval of the owner, who sees every changed file, including those
  under `.github/`. A new commit removes the approval.
- GitHub asks the owner before it runs the workflows of an outside contributor.
- A release tests the merged source again, from `main`, before anything is published.

### 4.3 Branch rules

GitHub enforces the rules, not the framework. The wanted settings are in `.github/rulesets/`, in the
format that GitHub imports and exports:

| File | Rules for `main` | Who may bypass |
| --- | --- | --- |
| `main.json` | Only through a pull request that is up to date. The checks `All tests passed` and `Requirements coverage` passed. Conversations are resolved. No force push, no deletion. | Nobody |
| `owner-approval.json` | The owner approved the last version (`CODEOWNERS`) | The owner, only when merging a pull request |

GitHub does not let anyone approve their own pull request. The exception in the second file therefore
lets the owner merge their own work. The tests still have to pass, because the first file has no
exception.

The owner imports the files under **Settings → Rules → Rulesets**. Under **Settings → Actions →
General**, the workflows of all outside contributors need approval, and GitHub Actions may not approve
pull requests. No code in this repository changes the settings. After a change of a ruleset in GitHub,
export it and update the file.

### 4.4 Requirements coverage

`sdlc coverage prepare` reads the Requirements and the Test Plan and creates one section with a JSON
block (`sdlc-coverage:v1`) for the description of the pull request. No additional file is created in
the repository.

- It lists which test covers which condition, and which conditions have none.
- It contains the digests of the documents, so that an old section can be recognized.
- It does not say that a test passed or is good.

The check `Requirements coverage` (`coverage.yml`) compares the section with the documents of the
commit. It runs again when the description is edited, because that can remove the section without a
new commit. It also fails if the pull request drops a condition that `main` still requires.

Other projects may use the section without any check. Only this repository has a check for it.

## 5. macOS archive

One archive serves both Mac processors. It contains JavaScript and shell files and no binary, so one
file is enough. `platform.json` lists `arm64` and `x64`. The installer checks the real processor and
the processor of Node, and refuses an emulated Node.

Readers still accept the older archives with one processor. Windows keeps its own archive because of
`sdlc.exe`. See [Packaging](../../../packaging/README.md).

## 6. Release

[Release workflow](../../releases/release-ci.md) describes the inputs, the jobs and how to repeat a
failed release. The decisions behind it:

- **One start.** The maintainer names the commit, the version and the destination. Nothing else
  triggers a release.
- **Build once.** All systems test the bytes that will be published. If a comparison build differs,
  the release stops.
- **Previous version from signed evidence.** The version from which the upgrade is tested is the newest
  public release before the new one. Its digests come from its signed test report, not from settings
  and not from the files that are being checked. They are frozen with the new files.
- **Seal in one direction.** Files, then descriptor and checksums, then test reports, then the bundle,
  then the evaluation, then the evidence archive. Nothing contains its own digest.
- **The publishing job runs no foreign code.** It receives data with digests, checks them and
  publishes the archive through npm trusted publishing. It does not check out the repository.
- **Provenance has two identities:** the reusable workflow that signs, and the workflow that called it.
  Both are checked.
- **Repeat, never replace.** A retry with the same `release_intent_id` continues with the same files.
  Test results are reused for at most 24 hours. Existing files must be identical. A failed or
  uncertain attempt stays visible.
- **A copied job is not a new result.** When only the failed jobs are restarted, GitHub lists the
  other jobs again under the new attempt. The copy has a new ID, but the same result, times, machine
  and steps. The history therefore counts a job only in the attempt in which it ran. If one of these
  facts differs, or is missing, the job counts as a new execution and replaces the older result.
- **Every job after the seal names what must have succeeded.** A repetition with sealed files skips the
  build and the tests before publishing on purpose. GitHub then also skips every later job that has no
  condition of its own, even if the jobs directly before it succeeded.
- **Two kinds of proof.** The tests before publishing permit the release. The tests of the public files
  permit the statement that it works for users.

### 6.1 Tests of the public files

Windows and both Macs start with empty folders and without a login. They compare the digests, install,
upgrade from the previous public version, run the hooks, remove everything and compare the user's
other files. The digests come from the sealed evidence, not from the downloaded release.

npm signatures and GitHub attestations are verified with the official tools, not with code of our own.

### 6.2 Evidence that lasts

CI artifacts expire after 90 days. Everything that is needed to verify a release again is part of the
release: reports, definitions, origins and trust material. `scripts/release-retention.mjs` verifies it
offline. This shows that the release was correct then. It does not renew a result.

## 7. Documentation

Reader pages are arranged by topic under `docs/`. The development records are under
`docs/sdlc/<feature>/` with the fixed names `requirements.md`, `test-plan.md` and
`technical-design.md`. They are not part of the npm package.

`scripts/check-docs.mjs` checks the structure, all links and anchors, and statements that must agree
with the product, such as package names and versions. It cannot judge whether a page is clear.

T-PRD090 compares the guides with the product, so that nothing stays undocumented. It takes the
agent CLIs from the adapters, the skills from `assets/skills` and the settings from `loadConfig`,
and reads each guide as the user of one CLI gets it. The commands to start a session are in a
table for each CLI, because an installed page must not mention another one. Only the table at
the top of the README shows the CLIs side by side, for readers who have not chosen one.

Three older work items still name the earlier paths of their nine documents. Their
owner registers the new paths with `sdlc artifact register`; see
[moved documents](../../contributing/documentation.md#moved-documents).

## 8. Which section covers which requirement

| Requirement | Sections |
| --- | --- |
| FR-200 Complete coverage | 2.1, 4.1 |
| FR-201 Fast local loop | 2.2, 2.4 |
| FR-202 Parallel execution | 2.3 |
| FR-203 Complete pull request validation | 2.1, 4.1 |
| FR-204 Untrusted pull requests | 4.1, 4.2 |
| FR-205 Merge guardrails | 4.3 |
| FR-206 One release flow | 6 |
| FR-207 Retries and outcomes | 6, 6.2 |
| FR-208 Published installation | 6.1 |
| FR-209 Documentation by topic | 7 |
| FR-210 Contributor experience | 7 |
| FR-211 Failure and success paths | 2.1, 3, 4.1, 6 |
| FR-212 One macOS archive | 5 |
| FR-213 Evidence and readiness | 3, 6.2 |
| FR-214 Coverage metadata | 4.4 |
| FR-215 Professional repository | 7 |

## 9. Rejected alternatives

| Alternative | Why not |
| --- | --- |
| Run fewer tests for small changes | A wrong guess about the impact would hide a failure |
| One macOS job for both processors | An emulated run does not show how the other processor behaves |
| Our own program that judges pull requests from `main` and writes statuses | It repeated what GitHub's required checks and approvals do, needed write access, and had to be operated |
| Our own order for the Mac jobs | GitHub's queue and fewer jobs do the same without extra runs |
| A coverage file in the repository | It becomes outdated, and every project would get another file to maintain |
| An npm token as a fallback | A stolen token could publish. Trusted publishing has none. |
| A model in CI that judges tests | Not repeatable, and it costs money |
