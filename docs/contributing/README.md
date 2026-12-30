# Testing

How to test a change to this repository. The rules here do not apply to projects that use the
framework.

## Small default local gate

You need Node >=22 and Git. There are no dependencies to install.

```sh
npm run test:critical
npm run check
```

The first command runs the unit tests and then the tests of the most important rules: 27 at
most, listed in `scripts/test-profiles.mjs`. The second checks the source files and the
documentation. This finds broken basics in a few minutes. It is not a full test.

**Every PR gets the complete applicable hosted validation** on Linux, Windows, Apple silicon
and Intel Macs. You do not have to run it yourself first.

### More local tests

| Command | Use it to |
| --- | --- |
| `npm run test:targeted -- --name "^T-PRD049 " test/public-readiness-docs.test.mjs` | Run the tests that you are working on. `--name` is optional. |
| `npm run test:critical -- --affected <file>` | Add your tests to the critical ones. This is a developer choice, **not the default gate** or an automatic impact guess. |
| `npm run test:full -- --workers 15`, `npm run test:coverage -- --workers 15` | Run everything. These opt-in local exhaustive runs take about 20 minutes or more. Some tests start several processes, so fewer than 14 workers are refused. |

The standalone `npm run test:unit` runs only the unit tests. `test:critical` already includes
them.

### Protected hosts without npm

If npm is blocked on your computer, do not work around the block. Two commands need only Node:

```sh
node scripts/test-runner.mjs critical
node scripts/check.mjs
```

Tests that need npm then run only on the pull request. Say in the pull request that you did not
run them.

### Safe local recipe

To check the documentation and one of its tests:

<!-- recipe:docs-local -->
```sh
node scripts/check-docs.mjs
node scripts/test-runner.mjs targeted --name "^T-PRD048 " test/public-readiness-docs.test.mjs
```

## Write a test

- **A new test runs on pull requests.** Do not add it to the critical profile because it is
  fast or a unit test. `AGENTS.md` and `.github/testing-policy.md` in the repository explain the
  choice.
- **Use a folder of your own** under `.test-data`. Never use the real home of
  your agent CLI, a global npm folder, a provider setting or a published release.
- **Do not share state.** Test files run in parallel in separate processes. Tests in one file run
  one after the other, because they may share environment variables.
- **Skip honestly.** If a tool or system is missing, report `NotRun` with the reason. Never turn
  a skip into a pass, and keep the output of a failed run.

After a fix, run the local gate again from the start.

To build and check the npm package:

```sh
npm run package:artifact
npm run verify:package
```

### Sessions in the real agent CLI

These tests run the packaged framework inside a real agent CLI.

<!-- for copilot -->
GitHub Copilot CLI:

```sh
cd test/copilot-cli
node --test session.test.mjs
```
<!-- end -->

<!-- for claude -->
Claude Code CLI:

```sh
cd test/claude-cli
node --test session.test.mjs
```
<!-- end -->

Each folder has only its own agent CLI, so it also shows that no other one is needed. The
sessions take about two minutes, and need Git and access to the npm registry. The first run
downloads the version pinned in that folder. Everything is installed under `.test-data`,
never in your own home folder. The steps are the same for every agent CLI and come from
`test/cli-sessions/journey.mjs`.

No subscription, sign-in or AI model is involved. A script plays the model: it answers
the CLI over a local connection and says which tool to use next. The CLI itself loads
the installed instructions and skills, runs the hooks and starts the reviewer
sub-agents. Git pushes to a local repository, and a stand-in for `gh` writes down the
pull request that it was asked to open.

| The sessions show | They do not show |
| --- | --- |
| The hooks, instructions, skills and commands work in this version, on Linux, Windows and both Macs | Whether a real model follows the instructions |
| Each review runs as a sub-agent, and its verdict is recorded correctly | Whether a real reviewer finds a defect |
| Only a session that starts with `/sdlc-unattended` runs unattended, with `-p` and, except on Windows, in the window | Whether a deployment to DEV works |
| The mode survives a compaction, and what the CLI itself tells the agent is not taken for a user message | Whether a real model remembers its task after a compaction |
| The installed package is enough to go from a task to a draft pull request, including a failed test and its fix | Whether a Git host accepts the push and the pull request |

CI runs them for every pull request, with the same versions on every system. To move to
a newer version, change it in the `package.json` of that folder, run
`npm install --package-lock-only` there and commit both files.

<!-- for copilot -->
For Copilot, first check that
[Copilot CLI starts on Intel Macs again](https://github.com/github/copilot-cli/issues/5782):
versions 1.0.128 and 1.0.129 do not.
<!-- end -->

<!-- for claude -->
For the Claude Code CLI, also change `CLAUDE_TESTED_VERSION` in `src/host-claude.mjs`.
<!-- end -->

### Evals with a real model

The evals in `evals/` give a real agent CLI with a live model a task and check the result. They show what no
scripted test can: whether a changed rule makes the agent or the reviewer work worse. They need a signed-in CLI and cost
money, so CI does not run them. `evals/README.md` in the repository explains how to run, judge and add them.

- **You changed a sentence in `assets/` or in the task of a reviewer:** `test/session-lessons.mjs` lists the
  sentences that real sessions needed, and the eval for each. Name these evals in the pull request as not run.
- **Do not change an expected result** in `evals/` to make a run pass. Say in the pull request what seems wrong.

## Support each agent CLI

The workflow has one implementation. Each supported agent CLI adds only what is special about
it, and an installation never mentions or needs another one.

| What you change | Where |
| --- | --- |
| Hooks, home folder, tool names, the wording for one CLI | Its adapter in `src/`, a file with `host-` in its name |
| Instructions, skills and templates for the agent | `assets/`. Where the CLIs differ, use a placeholder in double braces, and define it under `words` in every adapter. |
| Guides | Neutral text, with a [part for each CLI](documentation.md#text-for-one-agent-cli) where they differ. The installation guides have the same chapters. |

A test checks this. Run it after such a change, and then the
[sessions](#sessions-in-the-real-agent-cli) of every agent CLI that the change reaches:

```sh
npm run test:targeted -- test/host-independence.test.mjs
```

To support a further agent CLI, add its adapter, its guide and its sessions. The
[development records](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/README.md)
explain how the parts fit together.

## Complete hosted PR gate

Every pull request, also one that changes only documentation, needs three things before it can be
merged. GitHub enforces them.

| Needed | What it means |
| --- | --- |
| The check `All tests passed` | Every job below succeeded, and the test reports show that each planned test ran exactly once |
| The check `Requirements coverage` | The *Requirements Coverage* section of the description matches the documents. See [Update the coverage section](#update-the-coverage-section). |
| The approval of the owner | For the last commit. A new commit needs a new approval. All conversations are resolved. |

The jobs behind `All tests passed`:

| Job | What it does |
| --- | --- |
| `Freeze source candidate` | Checks the source, builds the package once and divides the tests into parts |
| `Linux x64 units`, then `Linux x64 tests`, and the same for Windows, Apple silicon and Intel Mac | Run all tests that apply to the system, with that package |
| `Minimum supported Node compatibility` | Checks that the framework works on the oldest supported Node |
| One job for each agent CLI, with its name | Runs the [sessions above](#sessions-in-the-real-agent-cli) |

- A missing tool, a missing job, an unexpected skip or a cancelled run fails the check.
- A new push cancels the run of the previous one.
- If a job failed for a reason outside your change, for example because GitHub had no free computer,
  use **Re-run failed jobs**. The results of the other jobs stay valid.
- Editing the title or description does not start the tests again, and the result of the last run
  stays in force. It only repeats the quick coverage check.
- Changing the target branch does not start the tests either. Push a commit to test the change
  against the new branch.

A pull request from a fork gets the same tests, without secrets or write access. The maintainer
starts them after a first look at the change.

### Update the coverage section

The section belongs to one commit. Commit your work, then print the section and replace the old one in
the description with it:

```sh
node scripts/ci.mjs describe
```

Do this after your last push. The check runs again as soon as you save the description. The section
says which tests are planned for each acceptance condition. It does not say that they passed.

### Change CI

Two rules keep the workflows small:

1. **No duplicate flows.** A question such as "did the tests pass?" is answered in one place.
2. **GitHub first.** Use a function of GitHub if it does the job. Write code only for what GitHub
   cannot know, such as whether every planned test really ran.

`node scripts/workflow-policy.mjs` checks permissions, pinned actions and job limits. The rules for
`main` are in `.github/rulesets/`, in the format that GitHub imports. The
[technical design](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/public-readiness/technical-design.md#4-pull-requests)
explains the workflows.

### Reproduce a CI lane

Use the same system, architecture and tool versions as the lane. They are listed in the
[test plan](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/public-readiness/test-plan.md#22-hosts-and-prerequisites).
The Linux lane runs this command:

<!-- recipe:native-pr -->
```sh
node scripts/native-validation.mjs --target linux-x64 --profile pr --phase validation --candidate-dir .test-data/native-candidate --evidence-dir .test-data/native-evidence --build-candidate false
```

It works only in CI, because it needs the identities of the run and of the package. Do not
invent them. To repeat a failure locally, run the failed test file with `test:targeted` on the
same system.

Each lane keeps `execution.json`, `readiness-bundle.json`, `readiness.md` and the original
reports as artifacts.

## When a test fails

1. Open the failed job and find the first failed test. A later failure is often a result of it.
2. Keep the command, the exit code, the tool versions and the link to the run.
3. Remove credentials, signed links and personal paths before you share a log.
4. If a second run passes, report both. A test that sometimes fails is a problem too.

## Signed npm fixture

One test, T-PRD041, verifies a real npm signature offline. It needs a signed public package that
CI downloads with pinned digests, and these variables: `SDLC_NPM_SIGNED_FIXTURE_BUNDLE`,
`SDLC_NPM_SIGNED_FIXTURE_SHA256`, `SDLC_NPM_SIGNED_FIXTURE_CERTIFICATE_IDENTITY`,
`SDLC_NPM_TOOL_ROOT` and `SDLC_NPM_TUF_CACHE`. Without them the test reports `NotRun` locally and
fails in CI. It is not part of the local gate.

Tests of published releases are described under [Releases](../releases/README.md).
