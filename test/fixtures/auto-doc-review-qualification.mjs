import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Invert only the feature's fixture delta, from 47e206f4 to the pinned 0a5f7f23
// base. The callers still verify the older archived sources and qualifiers.
const inverses = {
  'test/cli-install.test.mjs': [
    '76db3dc3d3766b7ad2a3530380e1df5ecc43c9819b0c1819b65c094c51b8dd25',
    'a56e561c9f988cdf5d138e0e492e542ba1ee049fa5c2b191659fa7d3f8037fca',
    [[0, 21], [24, 13],
      '    {"root": "T-42 uninstall preflight preserves missing modified and redirected owned entries", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []}\n',
      [39, 20], [60, 4], [79, 1041]],
  ],
  'test/distribution-boundary-lifetime.test.mjs': [
    'a29229ccacf4e621b89574c2ba183180d4398c8327c6eb8ff77c421b9a87e53f',
    '7d64d35889e567dbda9c7b188d124d6fdb53823f4434ae88e91541e9b851e1cf',
    [[0, 454], [457, 403]],
  ],
  'test/github-packaging.test.mjs': [
    '3b1762c2d651769c9e71ce2c1453fdcab75f1be12f6f7a714757757278abcc1c',
    'e36b22e27fc38a3ea3644262642841eedb204cced6a0fc9f7ee209065b66728a',
    [[0, 69], "    'sdlc/src/github.mjs', 'sdlc/src/validation-catalog.mjs', 'sdlc/src/validation-evidence.mjs',\n",
      [71, 103], "      'validation-report', 'documentation-links', 'pr-description'].map(name => `src/${name}.mjs`),\n",
      [175, 24]],
  ],
  'test/multi-repository-artifacts.test.mjs': [
    'e3df525c92af27cf91ef55ca83b8f908803f60d0804cf4870a288104d716f01d',
    '1e7fc758789ad8747cb99082fb372ff8440f4e418f6059db8a07450044560a61',
    [[0, 2], '  "surfaces": [{"coverage": "direct", "paths": ["src/artifacts.mjs"]}],\n', [3, 2],
      '    {"root": "T-45 multiple Test Plans combine and synchronize without changing legacy identity", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []}\n',
      [23, 5], [47, 5], "import * as fs from 'node:fs/promises';\n", [54, 3],
      "import { artifact, coding, fixture, grant, captureUserInput,\n", [59, 12],
      "import { currentCycle } from '../src/authority.mjs';\n", [76, 1],
      "import { recordReadiness, startCycle } from '../src/validation.mjs';\n", [79, 792], [1647, 148]],
  ],
  'test/pr-fork-identity.test.mjs': [
    '5fa63ea5d596fa9e6a51f8475c13a05569cebd37cbec657506693df193ae62e7',
    '26b39cc9015bc4b8256b62f632d80f796aa9a078005d3825c79faaa3d425248c',
    [[0, 212], [226, 9], '  });\n', [236, 36],
      "  assert.equal((await preparePr(f.store, input)).action, 'reuse');\n" +
      "  const wrong = (await prepare('B-pr-wrong-result', 2)).operation;\n" +
      '  registerFixtureProviderRequest(f, wrong);\n' +
      '  await markDispatching(f.store, f.workItemId, wrong.id);\n' +
      '  const wrongResult = registerFixtureProviderResult(f, wrong, {\n' +
      "    providerResultId: 'PR-at-A',\n" +
      "    result: { prId: 'PR-at-A', sourceRef: action.sourceRef,\n" +
      '      targetRef: action.targetRef, sourceRevision: action.sourceRevision,\n' +
      '      targetRevision: action.targetRevision, draft: true,\n' +
      '      sourceRepositoryURL: pushURL,\n' +
      '      targetRepositoryURL: fetchPublication.remoteRepositoryURL },\n' +
      '  });\n' +
      '  assert.equal((await recordOperation(f.store, {\n' +
      "    workItemId: f.workItemId, operationId: wrong.id, status: 'succeeded',\n" +
      '    observedResult: wrongResult,\n' +
      "  })).status, 'uncertain');\n" +
      '  assert.equal(f.providerRequests.size, 2);\n' +
      '  assert.equal(f.providerResults.size, 2);\n',
      [279, 111], '  const { effect: hostedAtA } = await publicationFixture(f);\n',
      [391, 29], "  await observePushRepository(f, forkURL, 'fork-repository-id');\n", [421, 59], [626, 124]],
  ],
  'test/pr-publication.test.mjs': [
    'daa128cb370892f22a69862f787f098beb158fd477d43b8f916ea2968ce39e0b',
    'b05d830e7c819f5d2e7a1fde848ed8f3a412fa7d2e3405855c93cd03eff9abf7',
    [[15, 13], [32, 2], '  const f = await fixture(t);\n', [35, 8], [47, 3],
      '    sourceRepositoryURL: repositoryObservation.remoteRepositoryURL, target: effect.target };\n',
      [52, 23], "  await observeHostedBase(f, repositoryObservation, 'refs/heads/trunk', targetRevision);\n",
      [75, 42], [118, 14], [133, 12], "  assert.equal((await preparePr(f.store, input)).action, 'reuse');\n",
      [169, 3], [292, 88]],
  ],
  'test/pr.test.mjs': [
    '6ed0ae04af1c64d3c2d1a14d27b70ddbe2a1d443d6072a5f98fa4f25f33ddd5d',
    'e62892ddb882db1dd124af6eab4345835752c27ee5a5b43e954049bad3a5181b',
    [[0, 10], [21, 15], [41, 2], [86, 414]],
  ],
  'test/provider-observations.test.mjs': [
    'b2bd255dfb50a23eb23317213ac679cee2b9e3655b5f36e14816fcbc1217c6a2',
    '3c001493d4c5c6f71606aaa2c9e3c611c2fb783c409703b2a65e7bc449599e76',
    [[0, 141], [151, 393]],
  ],
  'test/public-readiness-pr-description.test.mjs': [
    '746daac120b1ea4776dba7309fca905ef8086c09aacafbe2307a4d5e4432ea75',
    'cd10bc990510f014575975854729ac59f0acd1888626f33acdbb290f62b7abe8',
    [[0, 3], '    "src/pr.mjs", "src/pr-description.mjs", "src/operations.mjs",\n', [4, 1],
      '    "src/decisions.mjs", "src/schemas.mjs", "src/cli.mjs"\n  ]}]\n', [30, 7],
      "import { fixture, grant, observeFixtureRepository, orient } from './helpers.mjs';\n", [38, 2], [41, 13],
      'const contract = {\n', [55, 3], "const actionFields = ['sourceRevision', 'targetRevision', 'prId',\n",
      [60, 13], 'async function installedConsumer(t) {\n  const f = await fixture(t, { compactPath: true });\n',
      [75, 3], [79, 3], '  const [pr, operations, artifacts, { Store }, coverage, { runCli }] = await Promise.all([\n',
      [84, 2], [88, 38], "    sourceRef: 'refs/heads/feature/fixture', targetRef: 'refs/heads/main', draft: true,\n",
      [127, 7], "      .map(field => [field, { type: 'string', required: true, actionField: field }])),\n",
      [135, 15], "  await f.runGit('branch', 'main');\n", [155, 2], '  const targetRevision = sourceRevision;\n',
      [158, 1], '    sourceRevision, targetRevision };\n', [160, 14],
      '    loseResponse: false, raceBeforeRead: false, raceBeforeWrite: false,\n', [175, 3], '  async function observe() {\n',
      [179, 4], "      repositoryId: 'primary', localRepositoryPath: f.repo, remoteRepositoryURL: remote,\n",
      [184, 4], "      state: 'active', observedAt: new Date(f.clock.now()).toISOString(),\n", [189, 3],
      '      canonicalLocalRepositoryPath: f.repo, verifiedRemoteRepositoryURL: remote,\n', [193, 5],
      "      verifiedState: 'active', verifiedObservedAt: observation.observedAt,\n", [199, 1], [201, 2],
      "      record.type === 'pr-observation' && record.pullRequestRef === live.prId).at(-1);\n", [205, 14],
      "      draft: true, target: 'origin', localRepositoryPath: f.repo,\n", [220, 27],
      '  async function prepare(actionClass, { consent = true, body, effectMutation } = {}) {\n', [250, 6], [258, 3],
      '      class: actionClass, ...descriptionInput,\n', [262, 16],
      '      class: actionClass, ...destination, sourceRevision: identity.sourceRevision,\n', [279, 8], [288, 3],
      "      correlationKey: `wallet-publication-${serial}`, intent: 'Publish only canonical PR description coverage',\n" +
      '    }, { adapterContract: contract, hostCallId });\n', [293, 5],
      '      invocation: { sessionId: f.sessionId, ...request }, adapterContract: contract, hostCallId,\n', [299, 9],
      '      write: async ({ operation: claimed, body: writtenBody, prId, expectedVersion, expectedBodyDigest }) => {\n',
      [311, 8], [323, 10], [339, 3], "          pr: { ...identity, prId: nextPrId, state: 'active' },\n",
      [343, 7], "          draft: true, state: 'active', descriptionDigest: digest(provider.live.body),\n",
      [351, 18], '  async function preserve() {\n', [370, 3],
      "    assert.equal(await fs.readFile(path.join(f.repo, planPath), 'utf8'), plan,\n" +
      "      'Publication metadata cannot rewrite NotRun into test execution credit');\n",
      [375, 13], '    effectFor, preserve, results, destination, initialFiles, runCli };\n', [390, 2], [459, 44],
      '  const update = await f.pr.publishPrDescription(f.store, updated.input, updated.host);\n' +
      "  assert.equal(update.operation.status, 'succeeded', 'Coverage gaps are declared, not invented passing results or a publication veto');\n",
      [541, 13], [599, 59], "  const f = await installedConsumer(t);\n  const created = await f.prepare('pr-create');\n",
      [662, 21], [703, 21], [740, 1], [797, 48]],
  ],
  'test/public-readiness-runner.test.mjs': [
    'f5bde34f65a0d4959f72decdc5bffebee05b98cafc7b02dcf521902a6121d846',
    '4ff6b51b26095c8ed76860a30ed1e9473fc820be9fe94d502137219aec934202',
    [[0, 548], "    await fs.mkdir(path.join(root, 'test'), { recursive: true });\n" +
      "    await fs.copyFile(path.join(repositoryRoot, 'test', 'helpers.mjs'), path.join(root, 'test', 'helpers.mjs'));\n",
      [552, 2868]],
  ],
  'test/standalone-runtime.unit.test.mjs': [
    '294e519083b21f2f4be6c00d544cbd303db4db2b13a059037c5d1e963243a148',
    '08539c6d605856b656f202cec9e70cfcc32434bcabdec4596e7028757b53bd25',
    [[0, 5], [9, 213], [233, 99]],
  ],
  'test/windows-hook-smoke.test.mjs': [
    '235cba14c13d5953990ef8dcca1baa6f65bd6fc0da5ba2d6ebf90500a97dab32',
    '58099649d75705e3c090c787dda2b9c8be9d7b653e6a9737eec16eec8a76e9f3',
    [[0, 14], [15, 107], '      const pending = execute(handler.exec, handler.args, {\n',
      [123, 48], "          installedEntry, 'init', '--home', home,\n", [172, 44]],
  ],
};

const sha256 = contents => createHash('sha256').update(contents).digest('hex');

export function restoreAutoDocReviewQualificationSource(contents, file) {
  if (file === 'test/public-readiness-native.test.mjs') {
    const restored = contents
      .replace("import { restoreAutoDocReviewQualificationSource } from './fixtures/auto-doc-review-qualification.mjs';\n", '')
      .replace('  contents = restoreAutoDocReviewQualificationSource(contents, file);\n', '')
      .replace('    surfacePaths: [...new Set(actual.surfaces.map(surface => surface.path))]\n' +
        "      .filter(file => !['src/doc-review.mjs', 'src/planned-tests.mjs', 'src/runtime-validation.mjs'].includes(file)) });\n",
      '    surfacePaths: [...new Set(actual.surfaces.map(surface => surface.path))] });\n');
    assert.equal(sha256(restored), '6c7821ef039dbbd7f8a07fdc9f277c98f920572d5174e6610ef7ea718f510ddd',
      'Replay must restore the exact native test source before archived splices');
    return restored;
  }
  if (!Object.hasOwn(inverses, file)) return contents;
  const [current, original, splices] = inverses[file];
  assert.equal(sha256(contents), current, `Unknown auto-doc-review qualification source for ${file}`);
  const lines = contents.match(/[^\n]*\n|[^\n]+$/gu) ?? [];
  const restored = splices.map(part => typeof part === 'string' ? part :
    lines.slice(part[0], part[0] + part[1]).join('')).join('');
  assert.equal(sha256(restored), original, `Replay must restore the exact pre-feature source for ${file}`);
  return restored;
}
