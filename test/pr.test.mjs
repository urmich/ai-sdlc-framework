export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["src/pr.mjs", "src/store.mjs", "src/validation-evidence.mjs"]}],
  "plannedCases": [
    {"id": "T-PRD010", "selectors": [
      {"name": "T-PRD010 empty PR checks persist exact facts with one authoritative history load", "parents": []}
    ]},
    {"id": "T-PRD013", "selectors": [
      {"name": "T-PRD013 empty PR checks reject stale identities revisions and corrupt history without writing facts", "parents": []}
    ]}
  ],
  "applicability": [{
    "names": ["automatic sign-off requires independent local Review and post-Review checks"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression for existing local checkpoint obligations in automatic sign-off.",
    "prerequisites": ["Node >=22", "Git"]
  }],
  "groups": [
    {"root": "automatic sign-off requires independent local Review and post-Review checks",
      "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []}
  ]
};
import {
  test, assert, fs, path, cli,
  coding, completeReview, fixture, fixtureArtifact, fixtureBuild,
  grant, grantPush, observeFixtureRepository, pushAction, registerFixtureProviderRequest,
  registerFixtureProviderResult, testDefinitions, preparePr, adoptPr, updatePrFacts,
  evaluateReadiness, publicationAuthority, prepareOperation, markDispatching, recordOperation,
  evaluatePolicy, associateMonitor, attachMonitor, beginPoll, claimMonitor,
  monitorAssociationKey, monitorNotice, observeMonitor, pruneMonitor, readActiveMonitor,
  readMonitor, refreshMonitorCapabilities, verifyMonitorLink, recordTest, startCycle,
  azureDevOpsScopeRef, withLock, writeJson, digest, executionIdentity,
  linkObservation, prIdentity, publicationFixture, observePushRepository, observeHostedBase,
  prCreateAction, successfulCheckMonitor, reviewedCoding,
} from './pr-support.mjs';
import { registerArtifact } from '../src/artifacts.mjs';
import { currentCycle } from '../src/authority.mjs';
import { AUTO_DOC_REVIEW_ENV } from '../src/doc-review.mjs';
import { handleHook } from '../src/hooks.mjs';
import { resume } from '../src/recovery.mjs';
import { retentionFixture, refreshPr, factsInput } from './observation-retention-fixture.mjs';

test('automatic sign-off requires independent local Review and post-Review checks', async t => {
  const f = await coding(await fixture(t, { compactPath: true, linkedWorktree: true }));
  const plan = 'docs/test-plan.md';
  await fs.writeFile(path.join(f.repo, plan), '# Plan\n' +
    '| ID | Requirements | Conditions | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Status | Classification |\n' +
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n' +
    '| T-unit | FR-001 | AC-001.1 | local | unit | pre-review | automated | agent | local | Unit passes | node --test | NotRun | |\n' +
    '| T-builtin | FR-001 | AC-001.1 | local | review | review | automated | user | local | Receive interactive Review | GitHub Copilot CLI /review | NotRun | |\n' +
    '| T-review-extra | FR-001 | AC-001.1 | local | review | review | semi-automated | agent | local | Independent review check passes | Review check procedure | NotRun | |\n' +
    '| T-post | FR-001 | AC-001.1 | local | workflow | post-review | manual | user | local | Post-Review check passes | Verify handover after /review | NotRun | |\n' +
    '| T-excluded | FR-001 | AC-001.1 | local | review | review | semi-automated | agent | local | Optional check passes | Optional check procedure | NotRun | out-of-scope |\n');
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'test-plan',
    repositoryId: 'primary', path: plan });
  await handleHook(f.store, 'sessionStart', { sessionId: f.sessionId, cwd: f.repo, source: 'startup' },
    { env: { [AUTO_DOC_REVIEW_ENV]: '1' } });
  await resume(f.store, { workItemId: f.workItemId, sessionId: f.sessionId, cwd: f.repo });
  const { cycle } = await startCycle(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    configDigest: digest('sign-off configuration'), cause: 'Verify required later checkpoints' });
  assert.equal(cycle.automaticReview, true);
  const laterGaps = async input => {
    const state = await f.store.load(f.workItemId);
    return evaluateReadiness(state.records, input, {
      clock: f.clock, cycle: currentCycle(state.records, state.checkpoint),
    }).gaps.filter(gap => gap.startsWith('automatic-local-check:')).sort();
  };
  const signOff = { purpose: 'sign-off', repositoryId: 'primary' };
  const observe = async (testId, owner, status) => recordTest(f.store, {
    workItemId: f.workItemId, cycleId: cycle.id, testId, owner, host: 'local',
    status, expectedMet: status === 'Passed', evidenceRef: `fixture:${testId}:${status}`,
  });
  assert.deepEqual(await laterGaps(signOff), [
    'automatic-local-check:T-post:NotRun', 'automatic-local-check:T-review-extra:NotRun',
  ]);
  f.clock.advance(1);
  await observe('T-review-extra', 'agent', 'Passed');
  await observe('T-post', 'user', 'Failed');
  assert.deepEqual(await laterGaps(signOff), ['automatic-local-check:T-post:Failed']);
  assert.deepEqual(await laterGaps({ environment: 'DEV', repositoryId: 'primary' }), []);
  f.clock.advance(1);
  await observe('T-post', 'user', 'Passed');
  assert.deepEqual(await laterGaps(signOff), []);
});

test('T-PRD010 empty PR checks persist exact facts with one authoritative history load', async t => {
  const f = await retentionFixture(t);
  const repository = await observeFixtureRepository(f);
  const pr = await refreshPr(f, repository);
  const operation = {
    type: 'operation', id: 'op-empty-facts-history', workItemId: f.workItemId,
    repositoryId: 'primary', class: 'build', action: { class: 'build' },
    target: 'owned-fixture-build', status: 'succeeded', dispatchBound: true,
    correlationKey: 'empty-facts-history', requestFingerprint: digest('fixture request'),
  };
  const archive = path.join(f.store.workPath(f.workItemId), 'evidence', `${operation.id}.json`);
  await writeJson(archive, operation);
  const archiveBefore = await fs.readFile(archive);
  const checkpointFile = path.join(f.store.workPath(f.workItemId), 'checkpoint.json');
  const lock = path.join(f.store.workPath(f.workItemId), '.lock');
  const load = f.store.load.bind(f.store);
  const mocked = t.mock.method(f.store, 'load', async (...args) => {
    assert.equal((await fs.stat(lock)).isFile(), true,
      'The only load must execute under the authoritative work-item lock');
    const state = await load(...args);
    assert.deepEqual(state.operationHistory.get(operation.id), operation);
    return state;
  });
  try {
    for (const explicitEmptyRefs of [false, true]) {
      mocked.mock.resetCalls();
      const checkpointBefore = JSON.parse(await fs.readFile(checkpointFile, 'utf8'));
      const input = { ...factsInput(f, pr), ...(explicitEmptyRefs ? { runMonitorRefs: [] } : {}) };
      const facts = await updatePrFacts(f.store, input);
      assert.equal(mocked.mock.callCount(), 1);
      assert.deepEqual(facts, {
        ...input, runMonitorRefs: [], id: `facts-${pr.id}`, type: 'pr-facts',
        observedAt: new Date(f.clock.now()).toISOString(),
      });
      assert.deepEqual((await f.store.records(f.workItemId))
        .find(record => record.id === facts.id), facts);
      assert.equal(JSON.parse(await fs.readFile(checkpointFile, 'utf8')).revision,
        checkpointBefore.revision + 1);
      assert.deepEqual(await fs.readFile(archive), archiveBefore);
      await assert.rejects(fs.stat(lock), { code: 'ENOENT' });
      f.clock.advance(1);
    }
  } finally {
    mocked.mock.restore();
  }
});

test('T-PRD013 empty PR checks reject stale identities revisions and corrupt history without writing facts', async t => {
  const f = await retentionFixture(t);
  const repository = await observeFixtureRepository(f);
  const previous = await refreshPr(f, repository);
  const pr = await refreshPr(f, repository, previous);
  await writeJson(f.store.recordPath(f.workItemId, previous.id), previous);
  const input = factsInput(f, pr);
  const directory = path.join(f.store.workPath(f.workItemId), 'records');
  const names = (await fs.readdir(directory)).sort();
  const recordBytes = await Promise.all(names.map(name => fs.readFile(path.join(directory, name))));
  const checkpointFile = path.join(f.store.workPath(f.workItemId), 'checkpoint.json');
  const checkpointBefore = await fs.readFile(checkpointFile);
  const unchanged = async () => {
    assert.deepEqual((await fs.readdir(directory)).sort(), names);
    assert.deepEqual(await Promise.all(names.map(name =>
      fs.readFile(path.join(directory, name)))), recordBytes);
    assert.deepEqual(await fs.readFile(checkpointFile), checkpointBefore);
  };
  for (const [invalid, code] of [
    [factsInput(f, previous), 'STALE'],
    [{ ...input, prRecordId: repository.id }, 'INPUT'],
    [{ ...input, sourceRevision: 'c'.repeat(40) }, 'STALE'],
    [{ ...input, targetRevision: 'd'.repeat(40) }, 'STALE'],
    [{ ...input, runMonitorRefs: ['unverified-monitor-reference'] }, 'EVIDENCE'],
  ]) {
    await assert.rejects(updatePrFacts(f.store, invalid), { code });
    await unchanged();
  }
  const archive = path.join(f.store.workPath(f.workItemId), 'evidence',
    'repository-observation-invalid-archive.json');
  await fs.mkdir(path.dirname(archive), { recursive: true });
  await fs.writeFile(archive, '{');
  await assert.rejects(updatePrFacts(f.store, input), { code: 'JSON' });
  await unchanged();
  await writeJson(archive, {
    type: 'operation', id: 'repository-observation-invalid-archive',
    workItemId: 'wi-other', status: 'succeeded',
  });
  await assert.rejects(updatePrFacts(f.store, input), { code: 'BINDING' });
  await unchanged();
  await fs.unlink(archive);
  assert.equal((await f.store.records(f.workItemId)).some(record => record.type === 'pr-facts'), false);
});

test('T-33/T-34 legacy PR policy and monitor history cannot grant new readiness or deployment permission', async t => {
  const f = await fixture(t);
  const { pr } = await adoptPr(f.store, { workItemId: f.workItemId, pr: { ...prIdentity(), prId: '17',
    url: 'https://example.invalid/project/pull/17', state: 'active', evidenceRef: 'fixture:pr' } });
  const evaluation = { environment: 'PROD', prRecordId: pr.id,
    localRepositoryPath: pr.localRepositoryPath,
    remoteRepositoryURL: pr.remoteRepositoryURL,
    sourceRevision: 'source-1', targetRevision: 'target-1',
    policyVersion: 'policy-1' };
  const facts = { workItemId: f.workItemId, prRecordId: pr.id, policyVersion: 'policy-1', sourceRevision: 'source-1',
    targetRevision: 'target-1', requiredChecks: ['check-build'], checks: [{ id: 'check-build', status: 'succeeded',
      sourceRevision: 'source-1', targetRevision: 'target-1', evidenceRef: 'fixture:check' }], providerEvidenceRef: 'fixture:policy', reviewsSatisfied: false, merged: false };
  await updatePrFacts(f.store, facts);
  let records = (await f.store.load(f.workItemId)).records;
  assert.ok(evaluateReadiness(records, evaluation, { clock: f.clock }).gaps.includes(
    'pr-observation-unverified'));
  assert.ok(evaluateReadiness(records, evaluation, { clock: f.clock }).gaps.includes(
    'check:check-build:monitor-identity-missing'));
  const wrongLinkRunKey = await successfulCheckMonitor(f, pr.id, {
    runId: '99',
    wrongLink: true,
  });
  Object.assign(facts.checks[0], {
    runKey: wrongLinkRunKey,
    identity: executionIdentity('99'),
  });
  await updatePrFacts(f.store, facts);
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready,
    false);
  assert.ok(evaluateReadiness(records, evaluation, { clock: f.clock }).gaps.includes(
    'check:check-build:monitor-not-attached-or-verified'));
  const unrelatedRunKey = await successfulCheckMonitor(f, pr.id, { runId: '100', includePrContext: false });
  Object.assign(facts.checks[0], {
    runKey: unrelatedRunKey,
    identity: executionIdentity('100'),
  });
  await updatePrFacts(f.store, facts);
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready, false);
  await attachMonitor(f.store, { identity: executionIdentity('100'),
    origin: 'framework', workItemId: f.workItemId,
    prRecordId: pr.id, checkId: 'check-build', sourceRevision: 'source-1', targetRevision: 'target-1',
    associationEvidenceRef: 'fixture:late-provider-check-association',
    schedulerAvailable: true, readAvailable: true });
  await updatePrFacts(f.store, { ...facts, requiredChecks: ['required-security'], checks: [
    facts.checks[0],
    { ...facts.checks[0], id: 'required-security', evidenceRef: 'fixture:required-security' },
  ] });
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, { ...evaluation }, { clock: f.clock }).ready, false);
  await updatePrFacts(f.store, facts);
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready, false);
  const runKey = unrelatedRunKey;
  const revokedObservation = linkObservation('100');
  revokedObservation.build._links.web.href =
    'https://dev.azure.com/example/project/_build/results?buildId=other';
  await verifyMonitorLink(f.store, {
    runKey,
    adapterId: 'azure-devops',
    observation: revokedObservation,
    evidenceRef: 'fixture:link-revoked',
  });
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready,
    false);
  await verifyMonitorLink(f.store, {
    runKey,
    adapterId: 'azure-devops',
    observation: linkObservation('100'),
    evidenceRef: 'fixture:link-restored',
  });
  await updatePrFacts(f.store, facts);
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready, false);
  let releaseWorkLock;
  let workLockStarted;
  const workLockStartedPromise = new Promise(resolve => {
    workLockStarted = resolve;
  });
  const workLockRelease = new Promise(resolve => {
    releaseWorkLock = resolve;
  });
  const heldWorkLock = withLock(path.join(
    f.store.workPath(f.workItemId), '.lock'), async () => {
    workLockStarted();
    await workLockRelease;
  });
  await workLockStartedPromise;
  await assert.rejects(refreshMonitorCapabilities(f.store, {
    runKey,
    schedulerAvailable: false,
    readAvailable: true,
    evidenceRef: 'fixture:blocked-capability-revocation',
  }), { code: 'LOCK_BUSY' });
  releaseWorkLock();
  await heldWorkLock;
  assert.equal((await readMonitor(f.store, runKey))
    .capability.schedulerAvailable, true);
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready,
    false);
  assert.ok(evaluateReadiness(records, evaluation, { clock: f.clock }).gaps.includes(
    'pr-observation-unverified'));
  await assert.rejects(refreshMonitorCapabilities(f.store, {
    runKey,
    schedulerAvailable: false,
    readAvailable: true,
    evidenceRef: 'fixture:authorization:disabled',
  }), { code: 'UNSAFE' });
  assert.equal((await readMonitor(f.store, runKey))
    .capability.schedulerAvailable, true);
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready,
    false);
  await refreshMonitorCapabilities(f.store, {
    runKey,
    schedulerAvailable: false,
    readAvailable: true,
    evidenceRef: 'fixture:monitor-capability-revoked',
  });
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready,
    false);
  await refreshMonitorCapabilities(f.store, {
    runKey,
    schedulerAvailable: true,
    readAvailable: true,
    evidenceRef: 'fixture:monitor-capability-restored',
  });
  await updatePrFacts(f.store, facts);
  records = (await f.store.load(f.workItemId)).records;
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready,
    false);
  assert.deepEqual(evaluateReadiness(records, evaluation, { clock: f.clock }).permissions, { publish: false, merge: false, deploy: false });
  assert.equal(evaluateReadiness(records, { ...evaluation, policy: { reviews: true, merge: true }, requireArtifact: true }, { clock: f.clock }).ready, false);
  assert.equal(evaluateReadiness(records, { ...evaluation, targetRevision: 'target-2' }, { clock: f.clock }).ready, false);
  f.clock.advance(60001);
  assert.equal(evaluateReadiness(records, evaluation, { clock: f.clock }).ready, false);
  assert.equal(evaluateReadiness([], { environment: 'DEV' }).verdict, 'not-applicable');
  assert.equal(evaluateReadiness([], { environment: 'PROD', policy: { required: false, validation: false } }).ready, false);
  for (const status of ['failed', 'pending', 'cancelled', 'missing']) {
    await updatePrFacts(f.store, { ...facts, checks: [{ ...facts.checks[0], status }] });
    assert.equal(evaluateReadiness((await f.store.load(f.workItemId)).records, evaluation, { clock: f.clock }).ready, false);
  }
  await updatePrFacts(f.store, { ...facts, checks: [{ id: 'check-build', status: 'succeeded', mergeRevision: 'merge-1',
    evidenceRef: 'fixture:merge-check', runKey,
    identity: executionIdentity('100') }],
    mergeContext: { sourceRevision: 'source-1', targetRevision: 'target-1', mergeRevision: 'merge-1', evidenceRef: 'fixture:provider-proven-merge' } });
  assert.equal(evaluateReadiness((await f.store.load(f.workItemId)).records, evaluation, { clock: f.clock }).ready, false);
  const finalNotice = await monitorNotice(f.store, { runKey });
  await monitorNotice(f.store, {
    runKey,
    deliveredRef: 'fixture:terminal-check-notice',
    noticeGeneration: finalNotice.notice.generation,
  });
  const associationKey = monitorAssociationKey({ runKey, workItemId: f.workItemId,
    prRecordId: pr.id, checkId: 'check-build' });
  const durableRecords = await f.store.records(f.workItemId);
  const retainedFacts = durableRecords.find(record => record.id === `facts-${pr.id}`);
  assert.equal(retainedFacts.checks[0].runKey, runKey);
  assert.deepEqual(retainedFacts.runMonitorRefs, [associationKey]);
  assert.deepEqual(durableRecords.filter(record =>
    [runKey, associationKey].some(key => JSON.stringify(record).includes(key)))
    .map(record => record.id), [retainedFacts.id]);
  t.diagnostic(`Retained consumer: ${retainedFacts.id}; checks[0].runKey=${runKey}; runMonitorRefs[0]=${associationKey}`);
  const terminalMonitor = await readActiveMonitor(f.store, runKey);
  await assert.rejects(pruneMonitor(f.store, { runKey }), { code: 'MONITOR' });
  assert.deepEqual(await readActiveMonitor(f.store, runKey), terminalMonitor);
  const releasedFacts = await updatePrFacts(f.store, { ...facts, checks: [] });
  assert.deepEqual(releasedFacts.requiredChecks, facts.requiredChecks);
  assert.deepEqual(releasedFacts.runMonitorRefs, []);
  assert.equal(evaluateReadiness((await f.store.load(f.workItemId)).records,
    evaluation, { clock: f.clock }).ready, false);
  assert.equal((await pruneMonitor(f.store, { runKey })).archived, true);
  assert.equal(await readActiveMonitor(f.store, runKey), null);
  assert.deepEqual(await readMonitor(f.store, runKey), terminalMonitor);
  const archivedFacts = await updatePrFacts(f.store, facts);
  assert.equal(archivedFacts.checks[0].runKey, runKey);
  assert.deepEqual(archivedFacts.runMonitorRefs, []);
  assert.equal(evaluateReadiness(
    (await f.store.load(f.workItemId)).records,
    evaluation,
    { clock: f.clock }).ready, false);
  await assert.rejects(refreshMonitorCapabilities(f.store, {
    runKey,
    schedulerAvailable: false,
    readAvailable: false,
    evidenceRef: 'fixture:archived-capability-revocation',
  }), { code: 'MONITOR' });
});

test('T-104 same-name checks in one run cannot borrow another producer or result association', async t => {
  const f = await fixture(t);
  await f.runGit('commit', '--allow-empty', '-qm', 'Create target revision');
  const targetRevision = await f.runGit('rev-parse', 'HEAD');
  await f.runGit('commit', '--allow-empty', '-qm', 'Create source revision');
  const sourceRevision = await f.runGit('rev-parse', 'HEAD');
  const repository = await observeFixtureRepository(f, {
    provider: 'azure-devops', connection: 'fixture', repositoryRef: 'repository-id',
    revision: sourceRevision,
  });
  const prDetails = {
    repositoryId: 'primary', localRepositoryPath: f.repo,
    remoteRepositoryURL: repository.remoteRepositoryURL,
    provider: 'azure-devops', connection: 'fixture',
    repositoryRef: 'repository-id', pullRequestRef: 'pr-two-checks',
    sourceBranchRef: 'refs/heads/feature/fixture',
    targetBranchRef: 'refs/heads/trunk',
    sourceRevision, targetRevision, state: 'active',
    observedAt: new Date(f.clock.now()).toISOString(),
    evidenceRef: 'fixture:pr-two-checks',
  };
  f.store.verifyPullRequest = () => ({
    canonicalLocalRepositoryPath: f.repo,
    verifiedRemoteRepositoryURL: repository.remoteRepositoryURL,
    verifiedProvider: 'azure-devops', verifiedConnection: 'fixture',
    verifiedRepositoryRef: 'repository-id', verifiedPullRequestRef: prDetails.pullRequestRef,
    verifiedSourceBranchRef: prDetails.sourceBranchRef,
    verifiedTargetBranchRef: prDetails.targetBranchRef,
    verifiedSourceRevision: sourceRevision, verifiedTargetRevision: targetRevision,
    verifiedState: 'active', verifiedObservedAt: prDetails.observedAt,
    verifiedEvidenceRef: prDetails.evidenceRef,
  });
  const { observation: pr } = await adoptPr(f.store, {
    workItemId: f.workItemId, observation: prDetails,
  });

  const identity = { ...executionIdentity('two-checks'), attemptKind: 'not-applicable' };
  const evidenceFilePath = path.join(f.root, 'two-check-results.bin');
  const bytes = Buffer.from('Distinct check results for one execution attempt');
  await fs.writeFile(evidenceFilePath, bytes);
  const evidence = {
    reference: {
      locator: 'fixture:two-check-results',
      retrievalContext: {
        provider: 'azure-devops', connection: 'fixture',
        scopeRef: identity.scopeRef, retrievedAt: new Date(f.clock.now()).toISOString(),
      },
      sha256: digest(bytes),
    },
  };
  const checks = [
    { requiredCheckRef: 'build', checkResultRef: 'result-build',
      producerRef: identity.definitionRef },
    { requiredCheckRef: 'security', checkResultRef: 'result-security',
      producerRef: 'security-producer' },
  ].map(check => ({
    ...check, displayName: 'Verify', status: 'succeeded',
    testedRevision: sourceRevision, evidenceRef: `fixture:${check.checkResultRef}`,
    localRepositoryPath: f.repo, remoteRepositoryURL: repository.remoteRepositoryURL,
    repositoryRef: repository.repositoryRef, pullRequestRef: pr.pullRequestRef,
    sourceRevision, targetRevision,
  }));
  const monitor = await attachMonitor(f.store, {
    identity, origin: 'framework', workItemId: f.workItemId,
    schedulerAvailable: true, readAvailable: true,
  });
  const workerId = 'worker-two-checks';
  const claimed = await claimMonitor(f.store, { runKey: monitor.key, workerId });
  const poll = await beginPoll(f.store, {
    runKey: monitor.key, workerId, claimGeneration: claimed.claimGeneration,
  });
  f.store.verifyCheckResults = () => ({
    identity, status: 'succeeded',
    evidenceReference: evidence.reference, checkResults: checks,
  });
  await observeMonitor(f.store, {
    runKey: monitor.key, workerId, claimGeneration: claimed.claimGeneration,
    pollGeneration: poll.pollGeneration, identity, status: 'succeeded',
    evidence, evidenceFilePath, checkResults: checks,
  });
  await verifyMonitorLink(f.store, {
    runKey: monitor.key, adapterId: 'azure-devops',
    observation: linkObservation('two-checks'), evidenceRef: 'fixture:run-link',
  });
  const association = check => ({
    runKey: monitor.key, workItemId: f.workItemId,
    prRecordId: pr.id, prObservationKey: pr.id,
    localRepositoryPath: f.repo, remoteRepositoryURL: repository.remoteRepositoryURL,
    checkId: check.requiredCheckRef, requiredCheckRef: check.requiredCheckRef,
    checkResultRef: check.checkResultRef, producerRef: check.producerRef,
    testedRevision: sourceRevision, sourceRevision, targetRevision,
    evidenceRef: check.evidenceRef, evidence,
  });
  await associateMonitor(f.store, association(checks[0]));
  await assert.rejects(associateMonitor(f.store, {
    ...association(checks[1]), checkResultRef: checks[0].checkResultRef,
    producerRef: checks[0].producerRef,
  }), { code: 'EVIDENCE' });
  await assert.rejects(associateMonitor(f.store, association(checks[1])),
    { code: 'EVIDENCE' });
  const facts = {
    workItemId: f.workItemId, prRecordId: pr.id,
    policyVersion: 'policy-two-checks', sourceRevision, targetRevision,
    requiredChecks: ['build', 'security'],
    checks: checks.map(check => ({
      id: check.requiredCheckRef, requiredCheckRef: check.requiredCheckRef,
      checkResultRef: check.checkResultRef, producerRef: check.producerRef,
      testedRevision: sourceRevision, sourceRevision, targetRevision,
      runKey: monitor.key, identity, status: 'succeeded',
      evidenceRef: check.evidenceRef,
    })),
    providerEvidenceRef: 'fixture:policy-two-checks',
  };
  const evaluation = {
    environment: 'PROD', repositoryId: 'primary', prRecordId: pr.id,
    localRepositoryPath: f.repo, remoteRepositoryURL: repository.remoteRepositoryURL,
    prId: pr.pullRequestRef, sourceRevision, targetRevision,
    policyVersion: facts.policyVersion,
  };
  await updatePrFacts(f.store, { ...facts,
    requiredChecks: ['build'], checks: [facts.checks[0]] });
  assert.deepEqual(evaluateReadiness((await f.store.load(f.workItemId)).records,
    evaluation, { clock: f.clock }).gaps, []);
  const updated = await updatePrFacts(f.store, facts);
  assert.equal(updated.runMonitorRefs.length, 1);
  const result = evaluateReadiness((await f.store.load(f.workItemId)).records,
    evaluation, { clock: f.clock });
  assert.equal(result.ready, false);
  assert.deepEqual(result.gaps, ['check:security:monitor-not-attached-or-verified']);
});
