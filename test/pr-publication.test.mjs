export const validationDeclarations = {
  "schemaVersion": 1,
  "applicability": [{
    "names": [
      "T-32 completed descriptionless draft creation blocks duplicate publication before adoption",
      "T-32 completed interactive draft with an inferred source revision blocks duplicate publication",
      "T-32 completed interactive draft with an explicit null source revision blocks duplicate publication"
    ],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only AC-039.2 / AC-228.4 regressions; each root has an owned local checkout, verified provider fixtures, and no network or shared resources.",
    "prerequisites": ["Node >=22", "Git"]
  }]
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
import { handleHook } from '../src/hooks.mjs';
import { preparePrDescription } from '../src/pr.mjs';
import { artifact, orient } from './helpers.mjs';

test('T-32 early PR creation/reuse requires publication authority, does not grant Coding, and uncertain intent prevents duplicates', async t => {
  const f = await fixture(t, { linkedWorktree: true });
  await f.runGit('commit', '--allow-empty', '-qm', 'Create target baseline');
  const targetRevision = await f.runGit('rev-parse', 'HEAD');
  await f.runGit('branch', 'trunk', targetRevision);
  await f.runGit('update-ref', 'refs/remotes/origin/trunk', targetRevision);
  await f.runGit('add', '.sdlc');
  await f.runGit('commit', '-qm', 'Preserve the fixture documentation for publication');
  const sourceRevision = await f.runGit('rev-parse', 'HEAD');
  const { repositoryObservation, effect } = await publicationFixture(f);
  await handleHook(f.store, 'sessionStart', { sessionId: f.sessionId, cwd: f.repo, source: 'resume' },
    { env: { SDLC_AUTO_DOC_REVIEW: '1' } });
  await orient(f);
  await observeHostedBase(f, repositoryObservation, 'refs/heads/trunk', targetRevision);
  const input = { workItemId: f.workItemId, ...prIdentity(), sourceRevision, targetRevision,
    remoteSourceRevision: sourceRevision, matches: [],
    localRepositoryPath: f.repo, remoteRepositoryURL: repositoryObservation.remoteRepositoryURL,
    sourceRepositoryURL: repositoryObservation.remoteRepositoryURL, target: effect.target,
    sessionId: f.sessionId, earlyDraft: true, paths: [`.sdlc/work-items/${f.workItemId}.json`] };
  await assert.rejects(preparePr(f.store, input), { code: 'AUTHORITY' });
  await assert.rejects(grant(f, 'pr-publication', {
    repositoryId: 'primary', sourceRef: input.sourceRef, targetRef: input.targetRef, draft: true,
  }), { code: 'INPUT' });
  await assert.rejects(grant(f, 'pr-publication', {
    ...effect, remoteRepositoryURL: 'https://example.invalid/unrelated.git',
  }), { code: 'EVIDENCE' });
  await grant(f, 'pr-publication', effect);
  const prepared = await preparePr(f.store, input);
  assert.equal(prepared.action, 'prepare-operation');
  assert.equal((await preparePr(f.store, input)).action, 'reconcile-before-create');
  assert.equal(evaluatePolicy(await f.store.load(f.workItemId), {
    class: 'pr-create', repositoryId: 'primary', sourceRef: input.sourceRef,
    targetRef: input.targetRef, draft: true,
  }, { clock: f.clock }).allowed, false);
  assert.equal(evaluatePolicy(await f.store.load(f.workItemId), { class: 'code', repositoryId: 'primary', paths: ['code.mjs'] }).allowed, false);
  const pushCommand = 'git push --no-follow-tags --no-recurse-submodules origin refs/heads/feature/fixture:refs/heads/feature/fixture';
  const push = await grantPush(f, pushCommand, { repositoryObservation });
  await assert.rejects(prepareOperation(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    action: { ...push.action, earlyDraft: true, draft: true, targetRevision,
      baseRef: 'refs/heads/trunk~1', paths: [`.sdlc/work-items/${f.workItemId}.json`] },
    request: { toolName: 'bash', toolArgs: { command: pushCommand }, cwd: f.repo },
    correlationKey: 'invalid-early-base', intent: 'Attempt an expression-based early draft comparison' }), { code: 'INPUT' });
  const earlyPush = await prepareOperation(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    action: { ...push.action, earlyDraft: true, draft: true, targetRevision,
      baseRef: 'refs/heads/trunk',
      paths: [`.sdlc/work-items/${f.workItemId}.json`] },
    request: { toolName: 'bash', toolArgs: { command: pushCommand }, cwd: f.repo },
    correlationKey: 'early-document-push', intent: 'Push the authorized document-only draft source' });
  assert.equal(earlyPush.operation.status, 'prepared');
  const { operation } = await prepareOperation(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    action: { class: 'pr-create', repositoryId: 'primary', sourceRef: input.sourceRef, targetRef: input.targetRef,
      sourceRevision, targetRevision, draft: true, earlyDraft: true, target: effect.target,
      localRepositoryPath: effect.localRepositoryPath, remoteRepositoryURL: effect.remoteRepositoryURL,
      sourceRepositoryURL: effect.sourceRepositoryURL,
      paths: [`.sdlc/work-items/${f.workItemId}.json`] },
    request: { toolName: 'fixture_create_pr', toolArgs: { source: input.sourceRef, target: input.targetRef }, cwd: f.repo },
    correlationKey: 'pr-create-1', intent: 'Create the explicitly requested draft documentation PR' });
  registerFixtureProviderRequest(f, operation);
  await markDispatching(f.store, f.workItemId, operation.id);
  await recordOperation(f.store, { workItemId: f.workItemId, operationId: operation.id, status: 'uncertain' });
  await assert.rejects(markDispatching(f.store, f.workItemId, operation.id), { code: 'UNCERTAIN' });
  const observedResult = registerFixtureProviderResult(f, operation, {
    providerResultId: 'PR-17',
    result: { prId: 'PR-17', sourceRef: input.sourceRef, targetRef: input.targetRef,
      sourceRevision, targetRevision, draft: true,
      sourceRepositoryURL: effect.sourceRepositoryURL,
      targetRepositoryURL: effect.remoteRepositoryURL },
  });
  await recordOperation(f.store, { workItemId: f.workItemId, operationId: operation.id,
    status: 'succeeded', observedResult }, { reconcile: true });
  const pr = { ...prIdentity(), sourceRevision, targetRevision, prId: 'PR-17',
    url: 'https://scm.example.invalid/repository/pull/17', state: 'active', evidenceRef: 'fixture:provider-pr' };
  await adoptPr(f.store, { workItemId: f.workItemId, pr, intentId: prepared.intent.id, operationId: operation.id });
  const observation = { repositoryId: 'primary', localRepositoryPath: f.repo,
    remoteRepositoryURL: effect.remoteRepositoryURL, provider: pr.provider,
    connection: pr.connection, repositoryRef: repositoryObservation.repositoryRef,
    pullRequestRef: pr.prId, sourceRepositoryURL: effect.sourceRepositoryURL,
    sourceBranchRef: input.sourceRef, targetBranchRef: input.targetRef,
    sourceRevision, targetRevision, state: 'active',
    observedAt: new Date(f.clock.now()).toISOString(),
    evidenceRef: 'fixture:verified-provider-pr' };
  await assert.rejects(adoptPr(f.store, {
    workItemId: f.workItemId, observation, adapterObservation: observedResult,
  }), { code: 'ADAPTER' });
  let verifiedSourceRepositoryRef;
  f.store.verifyPullRequest = ({ provider, adapterObservation, localRepositoryPath,
    remoteRepositoryURL }) => {
    const verified = f.providerResults.get(operation.id)?.observation;
    assert.equal(adapterObservation.fixtureResultId, verified.providerResultId);
    assert.equal(provider, observation.provider);
    assert.equal(localRepositoryPath, f.repo);
    assert.equal(remoteRepositoryURL, repositoryObservation.remoteRepositoryURL);
    return { canonicalLocalRepositoryPath: f.repo,
      verifiedRemoteRepositoryURL: repositoryObservation.remoteRepositoryURL,
      verifiedProvider: repositoryObservation.provider,
      verifiedConnection: repositoryObservation.connection,
      verifiedRepositoryRef: repositoryObservation.repositoryRef,
      verifiedPullRequestRef: verified.result.prId,
      verifiedSourceRepositoryURL: verified.result.sourceRepositoryURL,
      ...(verifiedSourceRepositoryRef === undefined ? {} : { verifiedSourceRepositoryRef }),
      verifiedSourceBranchRef: verified.result.sourceRef,
      verifiedTargetBranchRef: verified.result.targetRef,
      verifiedSourceRevision: verified.result.sourceRevision,
      verifiedTargetRevision: verified.result.targetRevision,
      verifiedState: observation.state, verifiedObservedAt: observation.observedAt,
      verifiedEvidenceRef: observation.evidenceRef };
  };
  const adopted = await adoptPr(f.store, {
    workItemId: f.workItemId, observation, adapterObservation: observedResult,
  });
  assert.equal(adopted.observation.type, 'pr-observation');
  assert.equal(adopted.observation.remoteRepositoryURL, effect.remoteRepositoryURL);
  const retry = { ...input, matches: [pr] };
  assert.equal((await preparePr(f.store, retry)).action, 'reuse');
  assert.equal((await preparePr(f.store, input)).action, 'reconcile-before-create');
  await assert.rejects(preparePr(f.store, { ...input, matches: [pr, { ...pr, prId: 'PR-18' }] }),
    { code: 'CONFLICT' });
  f.clock.advance(1);
  observation.state = 'closed';
  observation.observedAt = new Date(f.clock.now()).toISOString();
  const { observation: closed } = await adoptPr(f.store, {
    workItemId: f.workItemId, observation, adapterObservation: observedResult,
    previousObservationKey: adopted.observation.id });
  assert.equal((await preparePr(f.store, retry)).action, 'reconcile-before-create');
  assert.equal((await preparePr(f.store, input)).action, 'reconcile-before-create');
  f.clock.advance(1);
  observation.state = 'active';
  observation.observedAt = new Date(f.clock.now()).toISOString();
  verifiedSourceRepositoryRef = 'different-provider-repository';
  await adoptPr(f.store, { workItemId: f.workItemId, observation, adapterObservation: observedResult,
    previousObservationKey: closed.id });
  assert.equal((await preparePr(f.store, retry)).action, 'reconcile-before-create');
  assert.equal((await preparePr(f.store, input)).action, 'reconcile-before-create');
  const records = await f.store.records(f.workItemId);
  assert.deepEqual(records.filter(record => record.type === 'pr-intent').map(record => record.id),
    [prepared.intent.id]);
  assert.equal(evaluatePolicy(await f.store.load(f.workItemId), { class: 'merge', repositoryId: 'primary' }).allowed, false);
});

async function recoverDescriptionlessDraft(t, { earlyDraft = false, nullRevision = false } = {}) {
  const f = await fixture(t, { compactPath: true, linkedWorktree: true });
  const paths = [`.sdlc/work-items/${f.workItemId}.json`];
  if (earlyDraft) {
    const base = await f.runGit('rev-parse', 'HEAD');
    await f.runGit('branch', 'trunk', base);
    await f.runGit('update-ref', 'refs/remotes/origin/trunk', base);
    for (const [role, contents] of [
      ['requirements', '# Requirements\n### FR-001 - Reconcile publication\n**Definition of Done**\n- AC-001.1: A completed publication is not duplicated.\n'],
      ['test-plan', '# Test Plan\n| ID | Requirements | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Status |\n' +
        '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n' +
        '| T-1 | FR-001; AC-001.1 | local | integration | pre-review | automated | agent | local | A prior PR is reconciled | planned | NotRun |\n'],
    ]) {
      const file = await artifact(f, role, contents);
      await registerArtifact(f.store, { workItemId: f.workItemId, repositoryId: 'primary', role, path: file });
      paths.push(file);
    }
    await f.runGit('add', '.sdlc', 'docs');
    await f.runGit('commit', '-qm', 'Commit the early draft documents');
  } else {
    await reviewedCoding(f);
  }
  const { repositoryObservation, effect } = await publicationFixture(f);
  const action = await prCreateAction(f, effect, { earlyDraft, paths });
  const { sourceRevision, ...inferredAction } = action;
  const createAction = earlyDraft ? action :
    nullRevision ? { ...inferredAction, sourceRevision: null } : inferredAction;
  const { targetRevision } = action;
  await observeHostedBase(f, repositoryObservation, effect.targetRef, targetRevision);
  await grant(f, 'pr-publication', effect);
  const input = { workItemId: f.workItemId, ...prIdentity(), ...effect, sourceRevision, targetRevision,
    remoteSourceRevision: sourceRevision, matches: [], sessionId: f.sessionId,
    ...(earlyDraft ? { earlyDraft: true, paths } : {}) };
  const prepared = await preparePr(f.store, input);
  assert.equal(prepared.action, 'prepare-operation');
  const prepareCreate = attempt => prepareOperation(f.store, {
    workItemId: f.workItemId, sessionId: f.sessionId, action: createAction,
    request: { toolName: 'fixture_create_pr', toolArgs: { attempt }, cwd: f.repo },
    correlationKey: `descriptionless-draft-create-${attempt}`, intent: 'Create the authorized draft',
  });
  const { operation } = await prepareCreate(1);
  assert.equal(operation.action.sourceRevision, createAction.sourceRevision);
  assert.equal(operation.intendedOutcome.requested.sourceRevision, sourceRevision);
  registerFixtureProviderRequest(f, operation);
  await markDispatching(f.store, f.workItemId, operation.id);
  const pr = { ...prIdentity(), sourceRevision, targetRevision, prId: 'PR-39', state: 'active',
    url: 'https://example.invalid/repository/pull/39', evidenceRef: 'fixture:provider-search' };
  const observedResult = registerFixtureProviderResult(f, operation, {
    providerResultId: pr.prId,
    result: { prId: pr.prId, sourceRef: pr.sourceRef, targetRef: pr.targetRef, sourceRevision,
      targetRevision, draft: pr.draft, sourceRepositoryURL: effect.sourceRepositoryURL,
      targetRepositoryURL: effect.remoteRepositoryURL },
  });
  async function readPr(state, previousObservationKey) {
    f.clock.advance(1);
    const { result } = f.providerResults.get(operation.id).observation;
    const { provider, connection, repositoryRef, remoteRepositoryURL } = repositoryObservation;
    const observedAt = new Date(f.clock.now()).toISOString();
    const evidenceRef = `fixture:provider-read:${state}`;
    const adapterObservation = { pullRequestRef: result.prId, observedAt };
    f.store.verifyPullRequest = request => {
      assert.deepEqual(request, { provider, adapterObservation,
        localRepositoryPath: f.repo, remoteRepositoryURL });
      return { canonicalLocalRepositoryPath: f.repo, verifiedRemoteRepositoryURL: remoteRepositoryURL,
        verifiedProvider: provider, verifiedConnection: connection, verifiedRepositoryRef: repositoryRef,
        verifiedPullRequestRef: result.prId, verifiedSourceRepositoryURL: result.sourceRepositoryURL,
        verifiedSourceBranchRef: result.sourceRef, verifiedTargetBranchRef: result.targetRef,
        verifiedSourceRevision: result.sourceRevision, verifiedTargetRevision: result.targetRevision,
        verifiedState: state, verifiedObservedAt: observedAt, verifiedEvidenceRef: evidenceRef };
    };
    return (await adoptPr(f.store, { workItemId: f.workItemId, adapterObservation, previousObservationKey,
      observation: { repositoryId: 'primary', localRepositoryPath: f.repo, remoteRepositoryURL,
        provider, connection, repositoryRef, pullRequestRef: pr.prId, sourceRepositoryURL: effect.sourceRepositoryURL,
        sourceBranchRef: pr.sourceRef, targetBranchRef: pr.targetRef, sourceRevision, targetRevision,
        state, observedAt, evidenceRef } })).observation;
  }
  const active = await readPr('active');
  assert.equal((await preparePr(f.store, { ...input, matches: [pr] })).action, 'reconcile-before-create');
  const terminal = await recordOperation(f.store, {
    workItemId: f.workItemId, operationId: operation.id, status: 'succeeded', observedResult,
  });
  assert.equal(terminal.status, 'succeeded');
  // Leave the intent prepared, as if interrupted before adoption of the create result.
  const description = { body: 'Purpose: separately authorized draft with coverage metadata.' };
  const { binding } = await preparePrDescription(f.store, {
    workItemId: f.workItemId, repositoryId: 'primary', sourceRevision, class: 'pr-create',
    draft: true, ...description,
  });
  await grant(f, 'pr-publication', { ...effect, publicationAction: 'pr-create', sourceRevision,
    ...binding, scope: { repositoryIds: ['primary'], actions: ['pr-create'] } },
  { prepared: true, input: 'Create the draft with the exact proposed description.' });
  const request = { ...input, class: 'pr-create', description };
  const reuse = await preparePr(f.store, { ...request, matches: [pr] });
  await readPr('closed', active.id);
  const closed = await preparePr(f.store, request);
  assert.equal(closed.action, 'reconcile-before-create', 'The closed, completed draft must not be created again');
  assert.equal(closed.intent.id, prepared.intent.id);
  assert.equal(reuse.action, 'reuse');
  assert.equal(reuse.intent?.id, prepared.intent.id);

  await handleHook(f.store, 'agentStop', { sessionId: f.sessionId, cwd: f.repo });
  assert.ok(!(await f.store.records(f.workItemId)).some(record => record.id === operation.id));
  const { operation: duplicate } = await prepareCreate(2);
  registerFixtureProviderRequest(f, duplicate);
  await assert.rejects(markDispatching(f.store, f.workItemId, duplicate.id),
    { code: 'UNCERTAIN', message: /reconcile the recorded PR publication/iu });
  const records = await f.store.records(f.workItemId);
  assert.deepEqual(records.filter(record => record.type === 'pr-intent'), [prepared.intent]);
  assert.equal(records.find(record => record.id === duplicate.id).dispatchBound, false);
}

test('T-32 completed descriptionless draft creation blocks duplicate publication before adoption',
  t => recoverDescriptionlessDraft(t, { earlyDraft: true }));

test('T-32 completed interactive draft with an inferred source revision blocks duplicate publication',
  t => recoverDescriptionlessDraft(t));

test('T-32 completed interactive draft with an explicit null source revision blocks duplicate publication',
  t => recoverDescriptionlessDraft(t, { nullRevision: true }));

test('T-32 once-scoped PR publication authority cannot publish a second PR operation', async t => {
  const f = await fixture(t);
  await reviewedCoding(f);
  const { effect } = await publicationFixture(f, {
    scope: { actions: ['pr-create'] }, lifetime: { kind: 'once' },
  });
  await grant(f, 'pr-publication', effect);
  const action = await prCreateAction(f, effect);
  const firstRequest = { toolName: 'fixture_create_pr', toolArgs: { attempt: 1 }, cwd: f.repo };
  const first = await prepareOperation(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    action, request: firstRequest, correlationKey: 'once-pr-1', intent: 'Use the once-only PR publication grant' });
  registerFixtureProviderRequest(f, first.operation);
  await markDispatching(f.store, f.workItemId, first.operation.id);
  const observedResult = registerFixtureProviderResult(f, first.operation, {
    providerResultId: 'PR-1',
    result: { prId: 'PR-1', sourceRef: action.sourceRef, targetRef: action.targetRef,
      sourceRevision: action.sourceRevision, targetRevision: action.targetRevision,
      draft: true, sourceRepositoryURL: action.sourceRepositoryURL,
      targetRepositoryURL: action.remoteRepositoryURL },
  });
  await recordOperation(f.store, { workItemId: f.workItemId, operationId: first.operation.id,
    status: 'succeeded', observedResult });
  await assert.rejects(prepareOperation(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    action, request: { toolName: 'fixture_create_pr', toolArgs: { attempt: 2 }, cwd: f.repo },
    correlationKey: 'once-pr-2', intent: 'Attempt a second PR publication' }), { code: 'GATE' });
});

test('T-32 prerequisite push does not consume once-only PR publication authority', async t => {
  const f = await fixture(t);
  await reviewedCoding(f);
  const { effect, repositoryObservation } = await publicationFixture(f, {
    lifetime: { kind: 'once' },
  });
  const publication = await grant(f, 'pr-publication', effect);
  await grantPush(f, undefined, { repositoryObservation });
  await prepareOperation(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    action: await pushAction(f),
    request: { toolName: 'bash', toolArgs: { command: 'git push --no-follow-tags --no-recurse-submodules origin refs/heads/feature/fixture:refs/heads/feature/fixture' }, cwd: f.repo },
    correlationKey: 'prerequisite-push', intent: 'Publish the source branch before creating the PR' });
  assert.ok(!(await f.store.records(f.workItemId)).some(record =>
    record.type === 'reservation' && record.eventId === publication.event.id));
  await prepareOperation(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    action: await prCreateAction(f, effect),
    request: { toolName: 'fixture_create_pr', toolArgs: { attempt: 1 }, cwd: f.repo },
    correlationKey: 'once-pr-after-push', intent: 'Create the PR with its unconsumed once-only authority' });
  assert.ok((await f.store.records(f.workItemId)).some(record =>
    record.type === 'reservation' && record.eventId === publication.event.id));
});

test('T-32 once-only PR authority is consumed by an early document push', async t => {
  const f = await fixture(t);
  await f.runGit('commit', '--allow-empty', '-qm', 'Create early push target');
  const targetRevision = await f.runGit('rev-parse', 'HEAD');
  await f.runGit('update-ref', 'refs/remotes/origin/trunk', targetRevision);
  await f.runGit('add', '.sdlc');
  await f.runGit('commit', '-qm', 'Commit early document manifest');
  const { effect, repositoryObservation } = await publicationFixture(f, {
    lifetime: { kind: 'once' },
  });
  const publication = await grant(f, 'pr-publication', effect);
  const command = 'git push --no-follow-tags --no-recurse-submodules origin refs/heads/feature/fixture:refs/heads/feature/fixture';
  const push = await grantPush(f, command, { repositoryObservation });
  await observeHostedBase(f, repositoryObservation, 'refs/heads/trunk', targetRevision);
  const action = { ...push.action, earlyDraft: true, draft: true,
    baseRef: 'refs/heads/trunk', targetRevision,
    paths: [`.sdlc/work-items/${f.workItemId}.json`] };
  const first = await prepareOperation(f.store, { workItemId: f.workItemId,
    sessionId: f.sessionId, action,
    request: { toolName: 'bash', toolArgs: { command }, cwd: f.repo },
    correlationKey: 'early-push-once-1', intent: 'Use once-only PR authority for the early document push' });
  registerFixtureProviderRequest(f, first.operation);
  assert.ok((await f.store.records(f.workItemId)).some(record =>
    record.type === 'reservation' && record.eventId === publication.event.id));
  await markDispatching(f.store, f.workItemId, first.operation.id);
  const observedResult = registerFixtureProviderResult(f, first.operation, {
    providerResultId: `origin:${action.targetRef}`,
    result: { destination: action.target, ref: action.targetRef,
      revision: action.sourceRevision, published: true,
      remoteRepositoryURL: action.remoteRepositoryURL,
      remoteUrlDigest: action.remoteUrlDigest },
  });
  await recordOperation(f.store, { workItemId: f.workItemId, operationId: first.operation.id,
    status: 'succeeded', observedResult });
  await assert.rejects(prepareOperation(f.store, { workItemId: f.workItemId,
    sessionId: f.sessionId, action,
    request: { toolName: 'bash', toolArgs: { command, attempt: 2 }, cwd: f.repo },
    correlationKey: 'early-push-once-2', intent: 'Attempt to reuse early publication authority' }), { code: 'GATE' });
});
