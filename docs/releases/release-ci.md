# Release workflow

`.github/workflows/release.yml` publishes a version. It starts only by hand, from `main`, and
runs to the end without further input.

```text
preflight -> build the files once
  -> test them on Linux, Windows, Apple silicon and Intel Mac
  -> seal files and evidence -> GitHub draft -> npm -> make the GitHub release public
  -> test the public files on Windows, Apple silicon and Intel Mac
  -> completion evidence
```

## Start a release

In GitHub, open **Actions → Release → Run workflow**, select `main` and fill in:

| Input | Value |
| --- | --- |
| `source_commit` | Full SHA of the current commit on `main` |
| `version` | The version in `package.json`. The workflow does not change it. |
| `release_repository` | Public repository for the files, as `owner/repository` |
| `release_intent_id` | A name of your choice for this release. Use the same name if you have to repeat it. |

Leave the `saved_…` inputs empty for a first attempt.

**Preflight** stops before anything is built if the commit is not the current `main`, or if it does
not come from a merged pull request that passed the checks `All tests passed` and
`Requirements coverage`. It also checks the npm publisher settings and the tools.

## One-time setup

| Repository variable | Value |
| --- | --- |
| `NPM_TRUSTED_PUBLISHER_REPOSITORY` | `urmich/ai-sdlc-framework` |
| `NPM_TRUSTED_PUBLISHER_CALLER` | `release.yml`, not the reusable workflow `npm-publish.yml` |
| `NPM_TRUSTED_PUBLISHER_ENVIRONMENT` | `npm` |

Also needed:

- npm trusts this workflow as publisher for the package, with the environment `npm`. No npm token
  is used, and there is no fallback to one.
- `main` has the two rulesets in `.github/rulesets/`. Import them under **Settings → Rules →
  Rulesets**. They require the checks `All tests passed` and `Requirements coverage`, and the approval
  of the owner.
- The environment `npm` must not wait for another reviewer. The workflow would stop there.

Nothing has to be updated between releases.

## Previous version

The tests upgrade from the newest public release before the new version. Drafts and prereleases do
not count. The workflow finds that release itself, before it builds the files.

The digests of its files come from its own test report (`release-prepublication-…`), after GitHub's
signature on that report was verified. Replacing a file of an old release therefore stops the new
one. The release also stops if there is no signed report. It never falls back to an older version.

The version and its digests become part of the new files, so a repeated release uses the same ones.

## Tool versions

| Purpose | Versions |
| --- | --- |
| Users | Node >=22 |
| Tests on all systems | Node 24.20.0, Go 1.27.1, CPython 3.12.10 |
| Test of the oldest supported Node | Node 22.23.3 |
| Publishing | Node 24.22.0, npm 11.16.0 |

The [test plan](https://github.com/urmich/ai-sdlc-framework/blob/main/docs/sdlc/public-readiness/test-plan.md#22-hosts-and-prerequisites)
lists the exact systems and digests.

## Tests before publishing

Each system tests the files that will be published, not a new build:

| System | What it proves |
| --- | --- |
| Linux x64 | All shared tests, checks and schemas. There is no archive for Linux. |
| Windows x64 | All tests, the Windows launcher, PowerShell and Command Prompt, hooks, install and removal |
| Apple silicon Mac | All tests, and the macOS archive and Homebrew from install to removal |
| Intel Mac | The same, with the same archive |

The next job reads the original reports of all four systems and evaluates them again. A summary
that says "passed" is not enough. Then it seals the files with their evidence. The evidence is
published as `release-prepublication-…` with a signed attestation.

## Publishing

1. **GitHub draft.** The tag, the release and the files are created. If one exists already, it must
   be identical.
2. **npm.** A separate job publishes the package. It has the permission to publish and therefore
   runs no code from the repository or the package.
3. **Public release.** After the package can be read from npm, the draft becomes public.

A version is complete only after the tests below, not when it appears on npm.

## Tests after publishing

Windows and both Macs start clean and download the public files without a login. They compare the
files with the sealed ones, install them, upgrade from the previous version, and check that a
user's other files stay as they were.

The result is added to the release as `release-completion-…`, also if a test failed or did not run.
Only a file whose `completion.json` says `"status": "Passed"` shows that every test passed. A test that
failed stays in the evidence, even if a repetition passes.

## Repeat a failed release

First look at what happened. The *Release* run shows the last successful job, and npm and GitHub
show what is public.

**One of the four systems gave no result before publishing,** for example because GitHub had no machine
("The job was not acquired by Runner"): when the run has ended, choose **Re-run failed jobs**. The results
of the other systems stay valid, and the release continues by itself.

**In every other case,** start the workflow again with the same four inputs and **one** of these sets:

| Situation | Extra inputs | What runs |
| --- | --- | --- |
| The files were sealed, and publishing or a test of the public files failed, stopped or did not run | `saved_run_id`, `saved_bundle_artifact_id`, `saved_bundle_sha256`, `saved_evidence_artifact_id` | The same files continue. What is already public is only compared. The tests of the public files run again. The tests before publishing are not repeated if they are less than 24 hours old. |
| Failed before the files were sealed, or the tests are older than 24 hours | `saved_run_id`, `saved_candidate_artifact_id`, `saved_candidate_identity` | The same files are tested again on all four systems, then published. |

`saved_candidate_identity` is JSON with `descriptorSha256` and `checksumsSha256`.

- The files are never built again for the same version. If the source has to change, use a new
  version.
- The workflow refuses to continue if the tag, a file or the npm package differs from the saved
  one.
- After an unclear answer from npm, it reads for up to ten minutes. If it still cannot tell,
  check npm yourself before you repeat anything.
- The workflow never unpublishes, moves a tag or replaces a file.

## Evidence

| File | Content |
| --- | --- |
| `SHA256SUMS`, `release-descriptor.json` | Digest and description of every file |
| `release-prepublication-…` | Reports of the tests before publishing |
| `release-attestation-…`, `release-trust-…` | Signatures, and what is needed to verify them later |
| `release-completion-…` | Reports of the tests after publishing |

`scripts/release-retention.mjs` verifies this evidence after the CI artifacts expired.
`scripts/release-report.mjs` creates a summary. Both work offline and need the expected digests from
you, because a file cannot confirm itself.

## Windows tester guide

The build also creates a test instruction for a person with a Windows computer, in `handoff/` of the
CI bundle. It names the exact files and digests of this version. It is optional and replaces none of
the tests above.
