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
| `npm run test:full`, `npm run test:coverage` | Run everything. These opt-in local exhaustive runs take about 20 minutes or more. |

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
- **Use a folder of your own** under `.test-data`. Never use your real Copilot home, a global npm
  folder, a provider setting or a published release.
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

### Copilot CLI sessions

`test/copilot-cli` runs the packaged framework inside the real GitHub Copilot CLI:

```sh
cd test/copilot-cli
node --test session.test.mjs
```

It takes about two minutes and needs Git and access to the npm registry. The first
run downloads the Copilot CLI version pinned in that folder. Everything is
installed under `.test-data/copilot-cli`, never in your own Copilot home.

No Copilot subscription, sign-in or AI model is involved. A script plays the
model: it answers Copilot over a local connection and says which tool to use
next. Copilot itself loads the installed instructions and skills, runs the hooks
and starts the reviewer sub-agents. Git pushes to a local repository, and a
stand-in for `gh` writes down the pull request that it was asked to open.

| The sessions show | They do not show |
| --- | --- |
| The hooks, instructions, skills and commands work in this Copilot version, on Linux, Windows and both Macs | Whether a real model follows the instructions |
| Each review runs as a Copilot sub-agent, and its verdict is recorded correctly | Whether a real reviewer finds a defect |
| Only a session that starts with `/sdlc-unattended` runs unattended, with `copilot -p` and, except on Windows, in Copilot's window | Whether a deployment to DEV works |
| The mode survives a compaction, and Copilot's own reminder to go on is not taken for a user message | Whether a real model remembers its task after a compaction |
| The installed package is enough to go from a task to a draft pull request, including a failed test and its fix | Whether a Git host accepts the push and the pull request |

The `Copilot CLI` workflow runs them for every pull request, with the same Copilot
CLI version in every lane. To move to a newer version, change it in
`test/copilot-cli/package.json`, run `npm install --package-lock-only` in that
folder and commit both files. First check that
[Copilot CLI starts on Intel Macs again](https://github.com/github/copilot-cli/issues/5782):
versions 1.0.128 and 1.0.129 do not.

## Complete hosted PR gate

Every pull request, also one that changes only documentation, runs these jobs:

| Job | What it does |
| --- | --- |
| `Freeze source candidate` | Checks the source once and builds the package that the native jobs test |
| `native-…` for Linux, Windows, Apple silicon and Intel Mac | Run all tests that apply to the system, with that package |
| `Minimum supported Node compatibility` | Checks that the framework works on the oldest supported Node |
| `Native producer completeness` | Passes only if every job ran and passed. **This is the required check.** |
| `Copilot CLI` | Runs the [sessions above](#copilot-cli-sessions) |

- A missing tool, a missing job, an unexpected skip or a cancelled run fails the gate.
- Editing the title or description of a pull request does not start this workflow, so the
  result of the last run stays in force.
- Changing the target branch does not start it either. Push a commit to test the change
  against the new branch.

### The coverage and validation status

Two more status checks can be set up: `framework/coverage` compares the *Requirements Coverage*
section of the description with the documents, and `framework/validation` verifies the test
results independently. They are not required, and need these repository variables:

| Variable | Value |
| --- | --- |
| `READINESS_STATUS_CREATOR_ID` | The account that writes the status |
| `READINESS_ARTIFACT_ORIGINS` | Optional: further HTTPS origins from which results may be downloaded |

The program behind them runs from the default branch. It reads the results of a pull request as
data and never runs its code. Changes to how tests are produced count only after a maintainer
approved them.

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
