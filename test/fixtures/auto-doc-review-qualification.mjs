import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

// Invert only the feature's fixture delta, from 47e206f4 to the pinned 0a5f7f23
// base. The callers still verify the older archived sources and qualifiers.
const inverses = {
  'test/advisory-gate.test.mjs': [
    '57c0407ba0aa110fa7a9182b1d2bc795caea4eef8f39ed66fc1750fa4e9975a7',
    '61881a79957de0002dd82a7c92d3db81446eed9a2a86c5f1e470c82210b9d1e8',
    [[0, 1570],
      '  const migrationStart = installation.indexOf(\'### Clean migration from the private or an earlier installation\');\n' +
        '  assert.ok(migrationStart >= 0);\n' +
        '  const migrationEnd = installation.indexOf(\'For a repository on a UNC share\', migrationStart);\n' +
        '  assert.ok(migrationEnd > migrationStart);\n' +
        '  const migration = installation.slice(migrationStart, migrationEnd);\n',
      [1579, 1],
      '    /^```(?:sh|powershell|bat)\\r?\\n([\\s\\S]*?)^```/gmu)]\n',
      [1581, 1],
      '  const migrationCommands = commands(migration);\n' +
        '  assert.equal((migrationCommands.match(/sdlc install --purge-existing/gu) ?? []).length, 1);\n' +
        '  assert.match(migrationCommands,\n' +
        '    /npx --yes --registry=https:\\/\\/registry\\.npmjs\\.org --package="ai-sdlc-framework@<release-version>" sdlc install --purge-existing --home "<owned-copilot-home>"/u);\n' +
        '  assert.match(migration, /Select an\\s+exact version from \\[Releases\\]/u);\n' +
        '  assert.match(migration, /replace `<release-version>` before running it/u);\n' +
        '  assert.match(migration, /cross-platform command/iu);\n' +
        '  assert.match(migration, /postpublication/iu);\n' +
        '  assert.match(migration, /explicit,[\\s\\S]*irreversible clean migration/iu);\n' +
        '  assert.match(migration, /Close every Copilot CLI process first/iu);\n' +
        '  assert.match(migration, /preserves unrelated[\\s\\S]*Copilot files/iu);\n' +
        '  const updateStart = installation.indexOf(\'## Update the framework\');\n' +
        '  const uninstallStart = installation.indexOf(\'## Uninstall the framework\');\n' +
        '  const nextStart = installation.indexOf(\'## What gets installed\');\n' +
        '  assert.ok(updateStart >= 0 && uninstallStart > updateStart && nextStart > uninstallStart);\n' +
        '  const update = installation.slice(updateStart, uninstallStart);\n' +
        '  const uninstall = installation.slice(uninstallStart, nextStart);\n' +
        '  const updateCommands = commands(update);\n' +
        '  const uninstallCommands = commands(uninstall);\n' +
        '  for (const platform of [\'macOS or Linux\', \'Windows PowerShell\', \'Windows Command Prompt\']) {\n' +
        '    assert.ok(update.includes(`### Update on ${platform}`), platform);\n' +
        '    assert.ok(uninstall.includes(`### Uninstall on ${platform}`), platform);\n',
      [1608, 1],
      '  assert.equal((updateCommands.match(/\\bupdate --home\\b/gu) ?? []).length, 3);\n' +
        '  assert.equal((updateCommands.match(/\\bdoctor --home\\b/gu) ?? []).length, 3);\n' +
        '  assert.equal((updateCommands.match(/--clobber/gu) ?? []).length, 3);\n' +
        '  assert.ok(updateCommands.includes(\'SOURCE_ROOT="$PACKAGE_ROOT/node_modules/ai-sdlc-framework"\'));\n' +
        '  assert.ok(updateCommands.includes(\'$SourceRoot = Join-Path $PackageRoot "node_modules\\\\ai-sdlc-framework"\'));\n' +
        '  assert.ok(updateCommands.includes(\'set "SOURCE_ROOT=%PACKAGE_ROOT%\\\\node_modules\\\\ai-sdlc-framework"\'));\n' +
        '  assert.ok(updateCommands.includes(\'node "$SOURCE_ROOT/bin/sdlc.mjs"\'));\n' +
        '  assert.ok(updateCommands.includes(\'node (Join-Path $SourceRoot "bin\\\\sdlc.mjs")\'));\n' +
        '  assert.ok(updateCommands.includes(\'node "%SOURCE_ROOT%\\\\bin\\\\sdlc.mjs" update\'));\n' +
        '  assert.doesNotMatch(updateCommands, /\\buninstall --home\\b/u);\n' +
        '  assert.equal((uninstallCommands.match(/\\buninstall --home\\b/gu) ?? []).length, 3);\n' +
        '  assert.doesNotMatch(uninstallCommands, /\\bupdate --home\\b/u);\n' +
        '  assert.match(uninstall, /always retains[\\s\\S]*sdlc\\/runtime/iu);\n',
      [1613, 1]],
  ],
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
    '2932a7a8f602ec4abe38f2de8fd8f01d0b38bf16db3d26fc95ee94b3130af55c',
    'e36b22e27fc38a3ea3644262642841eedb204cced6a0fc9f7ee209065b66728a',
    [[0, 69],
      '    \'sdlc/src/github.mjs\', \'sdlc/src/validation-catalog.mjs\', \'sdlc/src/validation-evidence.mjs\',\n',
      [72, 103],
      '      \'validation-report\', \'documentation-links\', \'pr-description\'].map(name => `src/${name}.mjs`),\n',
      [176, 24]],
  ],
  'test/instructions.test.mjs': [
    'b81eda29b4db045b71fb26e249044f7889e94d7efa487a563f8f743a8a00e506',
    '2770e8bf95c42c41a0185c9962bb41ac2e652289470759bcd9be8851ac56db59',
    [[0, 84], [90, 1], [92, 230]],
  ],
  'test/multi-repository-artifacts.test.mjs': [
    '0085dc9121a4c87b6ab5e09efa0f245f83d142d2e29b6fdb39ec3cb7121c0103',
    '1e7fc758789ad8747cb99082fb372ff8440f4e418f6059db8a07450044560a61',
    [[0, 2],
      '  "surfaces": [{"coverage": "direct", "paths": ["src/artifacts.mjs"]}],\n',
      [3, 2],
      '    {"root": "T-45 multiple Test Plans combine and synchronize without changing legacy identity", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []}\n',
      [23, 5], [47, 5],
      'import * as fs from \'node:fs/promises\';\n',
      [54, 3],
      'import { artifact, coding, fixture, grant, captureUserInput,\n',
      [59, 12],
      'import { currentCycle } from \'../src/authority.mjs\';\n',
      [76, 1],
      'import { recordReadiness, startCycle } from \'../src/validation.mjs\';\n',
      [79, 790], [1645, 150]],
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
    'f2fc1557a3c2a42c41df1f8984f1bf7778edb4a929f0e5120f080cb7a72224f9',
    'b05d830e7c819f5d2e7a1fde848ed8f3a412fa7d2e3405855c93cd03eff9abf7',
    [[15, 13], [32, 2],
      '  const f = await fixture(t);\n',
      [35, 8], [47, 3],
      '    sourceRepositoryURL: repositoryObservation.remoteRepositoryURL, target: effect.target };\n',
      [52, 23],
      '  await observeHostedBase(f, repositoryObservation, \'refs/heads/trunk\', targetRevision);\n',
      [75, 42], [118, 14], [133, 12],
      '  assert.equal((await preparePr(f.store, input)).action, \'reuse\');\n',
      [169, 2], [291, 89]],
  ],
  'test/pr.test.mjs': [
    '671ef00b4774ceaec287f1b23e95bc47c5414ec9d857beb27e3122e8311e12e9',
    'e62892ddb882db1dd124af6eab4345835752c27ee5a5b43e954049bad3a5181b',
    [[0, 10], [21, 15], [40, 1], [84, 415]],
  ],
  'test/provider-observations.test.mjs': [
    'b2bd255dfb50a23eb23317213ac679cee2b9e3655b5f36e14816fcbc1217c6a2',
    '3c001493d4c5c6f71606aaa2c9e3c611c2fb783c409703b2a65e7bc449599e76',
    [[0, 141], [151, 393]],
  ],
  'test/public-readiness-ci.test.mjs': [
    '29b7764c4ff573e6fd31c80b96538b277f75f0823e05930164f4bc433f613bc6',
    'd149fc2993387d4b3bca0238d9b234799125cf3c267045f51c7b505f5b1bbdcb',
    [[0, 2200], '  assert.ok(ci.on.pull_request.types.includes(\'edited\'));\n', [2201, 1166]],
  ],
  'test/public-readiness-docs.test.mjs': [
    '07b64895f32ff91f0ead54d35a52f4697a532161554faa3eb7dc98ee0e22880b',
    'be3548e76fe9bc59169e0723f1ab225a980cd8ee35c8daf7ba7a48d5c5261941',
    [[0, 162],
      '    assert.ok(files.has(`sdlc/${current}`), `Missing installed source copy ${current}`);\n',
      [164, 70],
      '  assert.match(records, /historical implementation[\\s\\S]*not current passing evidence/u);\n',
      [235, 704]],
  ],
  'test/public-readiness-pr-description.test.mjs': [
    'ec58bcf9301a5c8469e5340d2e5e169d847e2fa599e055fc513390f77a92a896',
    'cd10bc990510f014575975854729ac59f0acd1888626f33acdbb290f62b7abe8',
    [[0, 3],
      '    "src/pr.mjs", "src/pr-description.mjs", "src/operations.mjs",\n',
      [4, 1],
      '    "src/decisions.mjs", "src/schemas.mjs", "src/cli.mjs"\n' +
        '  ]}]\n',
      [30, 7],
      'import { fixture, grant, observeFixtureRepository, orient } from \'./helpers.mjs\';\n',
      [38, 2], [41, 13],
      'const contract = {\n',
      [55, 3],
      'const actionFields = [\'sourceRevision\', \'targetRevision\', \'prId\',\n',
      [60, 13],
      'async function installedConsumer(t) {\n' +
        '  const f = await fixture(t, { compactPath: true });\n',
      [75, 3], [79, 3],
      '  const [pr, operations, artifacts, { Store }, coverage, { runCli }] = await Promise.all([\n',
      [84, 2], [88, 38],
      '    sourceRef: \'refs/heads/feature/fixture\', targetRef: \'refs/heads/main\', draft: true,\n',
      [127, 7],
      '      .map(field => [field, { type: \'string\', required: true, actionField: field }])),\n',
      [135, 15],
      '  await f.runGit(\'branch\', \'main\');\n',
      [155, 2],
      '  const targetRevision = sourceRevision;\n',
      [158, 1],
      '    sourceRevision, targetRevision };\n',
      [160, 14],
      '    loseResponse: false, raceBeforeRead: false, raceBeforeWrite: false,\n',
      [175, 3],
      '  async function observe() {\n',
      [179, 4],
      '      repositoryId: \'primary\', localRepositoryPath: f.repo, remoteRepositoryURL: remote,\n',
      [184, 4],
      '      state: \'active\', observedAt: new Date(f.clock.now()).toISOString(),\n',
      [189, 3],
      '      canonicalLocalRepositoryPath: f.repo, verifiedRemoteRepositoryURL: remote,\n',
      [193, 5],
      '      verifiedState: \'active\', verifiedObservedAt: observation.observedAt,\n',
      [199, 1], [201, 2],
      '      record.type === \'pr-observation\' && record.pullRequestRef === live.prId).at(-1);\n',
      [205, 14],
      '      draft: true, target: \'origin\', localRepositoryPath: f.repo,\n',
      [220, 27],
      '  async function prepare(actionClass, { consent = true, body, effectMutation } = {}) {\n',
      [250, 6], [258, 3],
      '      class: actionClass, ...descriptionInput,\n',
      [262, 16],
      '      class: actionClass, ...destination, sourceRevision: identity.sourceRevision,\n',
      [279, 8], [288, 3],
      '      correlationKey: `wallet-publication-${serial}`, intent: \'Publish only canonical PR description coverage\',\n' +
        '    }, { adapterContract: contract, hostCallId });\n',
      [293, 5],
      '      invocation: { sessionId: f.sessionId, ...request }, adapterContract: contract, hostCallId,\n',
      [299, 9],
      '      write: async ({ operation: claimed, body: writtenBody, prId, expectedVersion, expectedBodyDigest }) => {\n',
      [311, 8], [323, 10], [339, 3],
      '          pr: { ...identity, prId: nextPrId, state: \'active\' },\n',
      [343, 7],
      '          draft: true, state: \'active\', descriptionDigest: digest(provider.live.body),\n',
      [351, 18],
      '  async function preserve() {\n',
      [370, 3],
      '    assert.equal(await fs.readFile(path.join(f.repo, planPath), \'utf8\'), plan,\n' +
        '      \'Publication metadata cannot rewrite NotRun into test execution credit\');\n',
      [375, 13],
      '    effectFor, preserve, results, destination, initialFiles, runCli };\n',
      [390, 2], [459, 44],
      '  const update = await f.pr.publishPrDescription(f.store, updated.input, updated.host);\n' +
        '  assert.equal(update.operation.status, \'succeeded\', \'Coverage gaps are declared, not invented passing results or a publication veto\');\n',
      [541, 13], [599, 59],
      '  const f = await installedConsumer(t);\n' +
        '  const created = await f.prepare(\'pr-create\');\n',
      [662, 21], [703, 21], [740, 1], [797, 46], [1326, 2]],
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
        "      .filter(file => !['src/doc-review.mjs', 'src/planned-tests.mjs', 'src/runtime-validation.mjs', 'src/unattended.mjs'].includes(file)) });\n",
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
