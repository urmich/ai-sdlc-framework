# Evidence and coverage

The module `ai-sdlc-framework/evidence` answers two questions in your own CI:

- **Coverage:** does every acceptance condition have a planned test?
- **Readiness:** did all required tests really pass, on this version and on this machine?

It works with any test runner, language and CI system, without an agent CLI and without a
work item. You keep your own pipelines and rules. It adds no files to your repository and makes
no network calls.

## 1. Compile coverage from your documents

Coverage is computed from the documents that you already have:

- *Requirements* have headings such as `### FR-101: …` and conditions such as
  `- AC-101.1: …`.
- *The Test Plan* has a table with the columns `ID`, `Requirements` and `Status`, among others. See
  the [Test Plan columns](../reference/cli.md#the-test-plan).

```js
import { prepareCoverage, renderCoverageSection, inspectCoverage,
  replaceCoverageSection } from 'ai-sdlc-framework/evidence';

// The caller reads its existing canonical files; it does not write a sidecar.
const definitions = {
  repositoryId: 'consumer',
  sourceRevision, // independently selected exact Git revision
  requirements: [{ artifactId: 'orders',
    path: 'docs/sdlc/orders/requirements.md', contents: requirementText }],
  testPlans: [{ artifactId: 'orders',
    path: 'docs/sdlc/orders/test-plan.md', contents: planText }],
};
const metadata = prepareCoverage(definitions);
const section = renderCoverageSection(metadata);
const inspection = inspectCoverage({ ...definitions, body: section });
const nextBody = replaceCoverageSection(currentPrBody, metadata);
```

The program supplies `sourceRevision`, `requirementText`, `planText` and `currentPrBody`.

`renderCoverageSection` returns a *Requirements Coverage* section for the pull request
description, with one machine-readable `sdlc-coverage:v1` block. `replaceCoverageSection`
replaces only that section and keeps your own text. `inspection.complete` is false if a
condition has no test, an ID is unknown or used twice, or the section belongs to another
version.

The section says which tests are *planned*. It does not say that they passed.

**From the command line,** `sdlc coverage prepare` and `sdlc coverage inspect` read the same
input as JSON: `repositoryId`, `requirements`, `testPlans` and, for `inspect`, `body`. Or name
a registered work item with `--work-item`. Both read the committed documents and warn when
your working copy differs. `inspect` exits with 2 if coverage is incomplete.

## 2. Declare the complete required profile

A *specification* lists every test that must pass. A result can therefore not look complete
because a test is missing:

- `schemaVersion: 1`, `profile` (a name of your choice) and `cases`.
- Each case has `id`, `conditions`, `expectedDigest`, `executionId`, `mode`, `owner`,
  `location`, `checkpoint` and `assertions`.
- Each assertion has an `id` and the exact `selector` of the test.

`validationInventoryDigest(specification)` returns the digest of the whole list. The
*execution context* names what was tested and where: commit, content, configuration, platform,
toolchain, and the CI run with its attempt. Take it from your CI system and not from the report
of the test.

## 3. Normalize actual producer output

Run your tests as usual and keep the original report. Then:

```js
import { normalizeExecutionReport, evaluateReadiness,
  createEvidenceBundle, readEvidenceBundle,
  renderReadinessReport } from 'ai-sdlc-framework/evidence';

const normalized = normalizeExecutionReport(originalBytes, executionContext, {
  id: 'consumer-runner-v1',
  normalize: decodeActualProducerOutput,
  verify: independentlyVerifyProducer,
});
const evaluation = evaluateReadiness(specification, [normalized], selection);
const readable = renderReadinessReport(evaluation);
const bundle = createEvidenceBundle(evaluation);
// The consumer's chosen retention/transport stores these immutable bytes.
const replay = readEvidenceBundle(JSON.parse(JSON.stringify(bundle)), {
  specification, context: independentlySelectedContext,
}, { 'consumer-runner-v1': trustedAdapter });
```

You supply two functions:

- `decodeActualProducerOutput` turns the original bytes of the report into the common form:
  the context, the start and end time, the exit code and one row for each assertion.
- `independentlyVerifyProducer` confirms where the report came from, for example with the API
  of your CI system. If it only repeats what the report says, it proves nothing.

`selection` names the profile, the expected runs, the current time, how old a result may be
and which verifiers you trust.

The result is `Passed` only if every required assertion passed. A skipped, missing, failed,
outdated or unverified one prevents it, and the report names each. A passed parent test does
not replace a missing test inside it.

## 4. Keep and read evidence again

`createEvidenceBundle` packs an evaluation for storage, and `readEvidenceBundle` reads it.
Reading verifies the origin again, so pass the adapter again. A stored `Passed` alone does not
count.

`sdlc readiness evaluate` and `sdlc readiness report` do the same on the command line, with
`specification`, `context` and either `reports` or `bundle`. A report can be
`{ "file": "<path in the repository>" }`. The command has no verifier, so the results stay
unverified. Use the module for a verified answer.

**Evidence inside a work item.** The above works without the framework's workflow. To make a
result count in a validation cycle:

- For planned local tests, use
  [`sdlc test run`](../reference/cli.md#run-planned-local-tests). It runs the test itself and
  needs no adapter.
- For tests that ran elsewhere, use `recordReadiness` in your program with a
  [trusted host](../integrations/provider-adapters.md#verifier-functions).
- Keep the original reports with `retainTestEvidence`. If one is lost or damaged, the result no
  longer counts, but its history stays.

## 5. Set your own rules

You decide which tests are required, where they run and how old a result may be. To enforce
the outcome, make the CI job a required check on your Git host. The framework cannot see
whether you did, and no result here gives permission to push, merge or deploy.

## 6. Authorized PR description handoff

`preparePrDescription` from `ai-sdlc-framework/pr`, or `sdlc pr description-prepare`, creates
the text of a pull request description with the test and coverage sections. It writes nothing
to your Git host. Without an integration, the agent then opens the pull request with your own
tools.

A [trusted host](../integrations/provider-adapters.md#verifier-functions) can publish the text
and record that it did:

1. Prepare the description. You get the `body` and a small `binding` with its digests.
2. Ask the user for a `pr-publication` permission for exactly this binding.
3. Prepare the operation with the same values.
4. Call `publishPrDescription(store, { workItemId, intentId, operationId, body }, host)`.

`host` supplies two functions:

- `read({ intent })` returns the matching pull requests with their description, version and
  draft state. To create one there must be none.
- `write({ operation, body, prId, expectedVersion, expectedBodyDigest, expectedDraft })`
  creates or updates it.

**Updates must not overwrite someone else's change.** The write must fail on the server if the
version, text or draft state changed in the meantime. Set `supportsAtomicPrDescriptionDraft: true`
in the `adapterContract` only if your provider guarantees that. Reading once more before the
write is not enough. Without this guarantee the framework refuses the update, and you edit the
description yourself. If the write was refused because something changed, return
`status: 'stale'` with the provider's answer. Creating a pull request does not need this.

If the answer is lost, call `reconcilePrDescription`. It only reads. Never repeat the write.
