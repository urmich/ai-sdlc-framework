export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/pr.mjs", "src/pr-description.mjs", "src/operations.mjs", "src/host-invocations.mjs", "src/gate.mjs",
    "src/policy.mjs", "src/tool-arguments.mjs", "src/external-results.mjs",
    "src/decisions.mjs", "src/schemas.mjs", "src/cli.mjs", "src/runtime-validation.mjs"
  ]}],
  "plannedCases": [{"id": "T-231", "selectors": [{
    "name": "T-231 authorized draft descriptions publish current runtime and cleanup failures without changing human content",
    "parents": []
  }]}],
  "applicability": [{
    "names": ["T-231 authorized draft descriptions publish current runtime and cleanup failures without changing human content"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression for atomic draft-state publication bound to current Review and runtime outcomes or persisted own and peer cleanup after opting out.",
    "prerequisites": ["Node >=22", "Git"]
  }, {
    "names": ["T-PRD084 direct managed description updates require a pinned atomic provider condition"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression for exact provider capability and no fallback to untrusted managed dispatch.",
    "prerequisites": ["Node >=22", "Git"]
  }],
  "groups": [{
    "root": "T-231 authorized draft descriptions publish current runtime and cleanup failures without changing human content",
    "dependsOn": [],
    "minimumSlots": 1,
    "exclusiveResources": []
  }]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { fixture, grant, observeFixtureRepository, orient, recordFixtureTests } from './helpers.mjs';
import { install } from '../src/install.mjs';
import { digest } from '../src/core.mjs';
import { git } from '../src/git.mjs';

const requirementPath = 'docs/sdlc/wallet/requirements.md';
const planPath = 'docs/sdlc/wallet/test-plan.md';
const requirements = `# Independent wallet requirements
### FR-815: Keep the starting balance safe
**Definition of Done**
- AC-815.1: A rejected withdrawal does not change the balance.
`;
const plan = `# Independent wallet Test Plan
| ID | Requirements | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-WALLET-SAFE | FR-815; AC-815.1 | local | unit | pre-review | automated | agent | local | A rejected withdrawal preserves the original balance | python -m unittest wallet_tests | NotRun |
`;
const legacyContract = {
  adapterId: 'wallet-pr-host', propagatesUniqueCallId: true,
  dispatchIdField: 'dispatch.hostCallId', resultIdField: 'observation.causalProof.hostCallId',
};
const contract = { ...legacyContract, supportsAtomicPrDescriptionDraft: true };
const actionFields = ['sourceRevision', 'targetRevision', 'prId', 'draft',
  'descriptionDigest', 'coverageDigest', 'previousDescriptionDigest', 'descriptionVersion'];

async function repositoryFiles(root, prefix = '') {
  const entries = [];
  for (const entry of await fs.readdir(path.join(root, prefix), { withFileTypes: true })) {
    if (entry.name === '.git') continue;
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory()) entries.push(...await repositoryFiles(root, relative));
    else entries.push(relative);
  }
  return entries.sort();
}

async function installedConsumer(t, { remoteURL, linkedWorktree = false, previousConnection } = {}) {
  const f = await fixture(t, { compactPath: true, linkedWorktree });
  // Production Git inherits host configuration; both invocation paths must match the LF fixture bytes.
  await f.runGit('config', 'core.autocrlf', 'false');
  await f.runGit('config', 'core.eol', 'lf');
  if (remoteURL) await f.runGit('remote', 'set-url', 'origin', remoteURL);
  await install(f.store, { sourceRoot: path.resolve('.') });
  const installed = name => import(pathToFileURL(
    path.join(f.home, 'sdlc', 'src', `${name}.mjs`)).href);
  const [pr, operations, artifacts, { Store }, coverage, { runCli }, validation, { handleHook },
    docReview, { gate, evaluateGate }, { cycleTests }] = await Promise.all([
    installed('pr'), installed('operations'), installed('artifacts'),
    installed('store'), installed('coverage'), installed('cli'),
    installed('validation'), installed('hooks'), installed('doc-review'), installed('gate'),
    installed('validation-catalog'),
  ]);
  const verifier = f.store.verifyRepository;
  const results = new Map();
  f.store = await new Store(f.home, {
    clock: f.clock, verifyRepository: verifier,
    verifyOperationResult: ({ operation, observedResult }) => {
      const captured = results.get(observedResult?.capture);
      assert.ok(captured, 'Only an actual controlled provider acquisition is accepted');
      assert.equal(captured.dispatch.id, operation.id);
      return structuredClone(captured);
    },
  }).ready();
  await fs.mkdir(path.dirname(path.join(f.repo, requirementPath)), { recursive: true });
  await fs.mkdir(path.join(f.repo, '.github', 'workflows'), { recursive: true });
  const ciPath = path.join(f.repo, '.github', 'workflows', 'consumer.yml');
  const ci = 'name: Existing consumer policy\non: push\n';
  await fs.writeFile(ciPath, ci);
  await fs.writeFile(path.join(f.repo, 'wallet_tests.py'),
    'import unittest\n\ndef withdraw(balance, amount):\n' +
    '    if amount < 0 or amount > balance:\n        raise ValueError("invalid withdrawal")\n' +
    '    return balance - amount\n\nclass Wallet(unittest.TestCase):\n' +
    '    def test_safe(self):\n        balance = 100\n' +
    '        with self.assertRaises(ValueError):\n            withdraw(balance, 101)\n' +
    '        self.assertEqual(balance, 100)\n        self.assertEqual(withdraw(balance, 25), 75)\n');
  for (const [role, relative, contents] of [
    ['requirements', requirementPath, requirements], ['test-plan', planPath, plan],
    ['technical-design', 'docs/sdlc/wallet/technical-design.md',
      '# Wallet technical design\nUse the existing Python runner and provider.\n'],
  ]) {
    await fs.writeFile(path.join(f.repo, relative), contents);
    await artifacts.registerArtifact(f.store, {
      workItemId: f.workItemId, repositoryId: 'primary', artifactId: 'wallet', role, path: relative,
    });
  }
  const remote = await f.runGit('remote', 'get-url', 'origin');
  const destination = {
    provider: 'fixture', repositoryId: 'primary', target: 'origin',
    localRepositoryPath: f.repo, remoteRepositoryURL: remote, sourceRepositoryURL: remote,
    sourceRef: 'refs/heads/feature/fixture', targetRef: 'refs/heads/main',
  };
  const toolAdapters = ['pr-create', 'pr-update'].map(actionClass => ({
    toolName: actionClass === 'pr-create' ? 'wallet_pr_create' : 'wallet_pr_update',
    action: { class: actionClass, ...destination },
    arguments: Object.fromEntries(actionFields
      .filter(field => actionClass === 'pr-update' ||
        !['prId', 'previousDescriptionDigest', 'descriptionVersion'].includes(field))
      .map(field => [field, { type: field === 'draft' ? 'boolean' : 'string', required: true, actionField: field }])),
  }));
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), JSON.stringify({
    schemaVersion: 1, defaultBranch: 'refs/heads/main', remote: 'origin', toolAdapters,
  }));
  for (const [from, to] of [['requirements', 'test-design'],
    ['test-design', 'technical-design'], ['technical-design', 'coding']]) {
    await grant(f, 'approval', { transition: { from, to } }, { prepared: true });
  }
  await grant(f, 'override', {
    rules: ['local-validation', 'candidate-review', 'review-completion'],
    reason: 'Isolated provider fixture tests the publication boundary, not executed Python/review evidence',
    scope: { repositoryIds: ['primary'], actions: ['pr-create', 'pr-update'] },
  });
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Independent consumer definitions and pre-existing CI');
  if (!linkedWorktree) await f.runGit('branch', 'main');
  if (previousConnection) {
    await observeFixtureRepository(f, { connection: previousConnection });
    f.clock.advance(1);
  }
  await observeFixtureRepository(f, { defaultBranchRef: 'refs/heads/main' });
  const sourceRevision = await f.runGit('rev-parse', 'HEAD');
  const targetRevision = await f.runGit('rev-parse', 'refs/heads/main');
  const identity = { ...destination, connection: 'fixture-connection',
    sourceRevision, targetRevision, draft: true };
  const legacy = await pr.adoptPr(f.store, {
    workItemId: f.workItemId, pr: {
      provider: 'fixture', connection: 'historical', repositoryId: 'primary',
      sourceRef: 'refs/heads/legacy', targetRef: 'refs/heads/main',
      sourceRevision: 'legacy-source', targetRevision: 'legacy-target',
      draft: false, prId: 'historic-4', url: 'https://example.invalid/pull/historic-4',
      state: 'closed', evidenceRef: 'fixture:retained-legacy-pr',
    },
  });
  const history = (await f.store.records(f.workItemId)).filter(record =>
    record.type === 'event' || record.id === legacy.pr.id);
  const initialFiles = await repositoryFiles(f.repo);
  const provider = {
    live: null, writes: [], attempts: 0, reads: 0,
    loseResponse: false, raceBeforeRead: false, raceBeforeWrite: false, promoteBeforeWrite: false,
  };
  let serial = 0;

  async function observe({ includeDescription = false, localRepositoryPath = f.repo } = {}) {
    assert.ok(provider.live);
    f.clock.advance(1);
    const live = provider.live.pr;
    const observation = {
      repositoryId: 'primary', localRepositoryPath, remoteRepositoryURL: remote,
      provider: 'fixture', connection: 'fixture-connection', repositoryRef: `repository-${digest(remote).slice(0, 16)}`,
      pullRequestRef: live.prId, sourceRepositoryURL: remote,
      sourceBranchRef: live.sourceRef, targetBranchRef: live.targetRef,
      sourceRevision: live.sourceRevision, targetRevision: live.targetRevision,
      state: live.state, observedAt: new Date(f.clock.now()).toISOString(),
      evidenceRef: `fixture:read-pr:${++serial}`,
    };
    f.store.verifyPullRequest = () => ({
      canonicalLocalRepositoryPath: localRepositoryPath, verifiedRemoteRepositoryURL: remote,
      verifiedProvider: observation.provider, verifiedConnection: observation.connection,
      verifiedRepositoryRef: observation.repositoryRef, verifiedPullRequestRef: live.prId,
      verifiedSourceRepositoryURL: remote,
      verifiedSourceBranchRef: live.sourceRef, verifiedTargetBranchRef: live.targetRef,
      verifiedSourceRevision: live.sourceRevision, verifiedTargetRevision: live.targetRevision,
      verifiedState: observation.state, verifiedObservedAt: observation.observedAt,
      verifiedEvidenceRef: observation.evidenceRef,
      ...(includeDescription && live.draft ? { verifiedDraftDescriptionDigest: digest(provider.live.body) } : {}),
    });
    const previous = (await f.store.records(f.workItemId)).filter(record =>
      record.type === 'pr-observation' && record.localRepositoryPath === localRepositoryPath &&
      record.pullRequestRef === live.prId).at(-1);
    await pr.adoptPr(f.store, {
      workItemId: f.workItemId, observation,
      ...(previous ? { previousObservationKey: previous.id } : {}),
    });
  }

  const search = () => provider.live ? [{
    ...provider.live.pr, url: `https://example.invalid/pull/${provider.live.pr.prId}`,
    evidenceRef: 'fixture:searched-pr',
  }].map(({ localRepositoryPath, remoteRepositoryURL, sourceRepositoryURL, target, ...match }) => match) : [];

  function effectFor(actionClass, description) {
    return {
      repositoryId: 'primary', sourceRef: identity.sourceRef, targetRef: identity.targetRef,
      draft: identity.draft, target: 'origin', localRepositoryPath: f.repo,
      remoteRepositoryURL: remote, sourceRepositoryURL: remote,
      publicationAction: actionClass, sourceRevision: identity.sourceRevision,
      ...(actionClass === 'pr-update' ? { prId: provider.live.pr.prId } : {}),
      ...description.binding, scope: { repositoryIds: ['primary'], actions: [actionClass] },
      lifetime: { kind: 'once' },
    };
  }

  function captureProviderResult(operation, hostCallId, result, status = 'succeeded') {
    const capture = `provider-capture-${operation.id}`;
    const providerResultId = status === 'succeeded' ? result.prId : result.failureRef;
    results.set(capture, {
      dispatch: { id: operation.id, hostCallId, hostCallSupported: true },
      observation: {
        status, family: 'pull-request', target: operation.intendedOutcome.target,
        intendedOutcomeDigest: operation.intendedOutcome.digest,
        providerStatus: status, providerVerified: true, providerResultId,
        causalProof: { kind: 'host-call', dispatchId: operation.id,
          resultId: providerResultId, hostCallId, supported: true },
        result, evidence: { ref: `fixture:${capture}`, verified: true, sha256: digest(result) },
        ...(status === 'failed' ?
          { failure: { terminal: true, providerVerified: true, noEffect: true } } : {}),
      },
    });
    return { capture };
  }

  async function prepare(actionClass, {
    consent = true, body, effectMutation, runtimeReportId, removeRuntimeSection,
  } = {}) {
    const currentBody = body ?? (actionClass === 'pr-update' ?
      provider.live.body : `Purpose: preserve human text.\n${'A large human description. '.repeat(200)}\nEnd of human purpose.`);
    const descriptionInput = {
      body: currentBody,
      ...(actionClass === 'pr-update' ?
        { descriptionVersion: provider.live.descriptionVersion } : {}),
      ...(runtimeReportId === undefined ? {} : { runtimeReportId }),
      ...(removeRuntimeSection === undefined ? {} : { removeRuntimeSection }),
    };
    const prepared = await pr.preparePrDescription(f.store, {
      workItemId: f.workItemId, repositoryId: 'primary', sourceRevision: identity.sourceRevision,
      class: actionClass, draft: identity.draft, ...descriptionInput,
    });
    let authorization;
    if (consent) {
      const effect = effectFor(actionClass, prepared);
      effectMutation?.(effect);
      authorization = await grant(f, 'pr-publication', effect, { prepared: true });
    }
    const publication = await pr.preparePr(f.store, {
      workItemId: f.workItemId, ...identity, class: actionClass,
      ...(actionClass === 'pr-update' ? { prId: provider.live.pr.prId } : {}),
      remoteSourceRevision: identity.sourceRevision,
      description: descriptionInput, matches: search(),
    });
    assert.equal(publication.action, 'prepare-operation');
    assert.equal(publication.description.body, prepared.body);
    const action = {
      class: actionClass, ...destination, draft: identity.draft, sourceRevision: identity.sourceRevision,
      targetRevision: identity.targetRevision, ...prepared.binding,
      ...(actionClass === 'pr-update' ? { prId: provider.live.pr.prId } : {}),
    };
    const toolName = actionClass === 'pr-create' ? 'wallet_pr_create' : 'wallet_pr_update';
    const toolArgs = Object.fromEntries(actionFields
      .filter(field => action[field] !== undefined).map(field => [field, action[field]]));
    const request = { toolName, toolArgs, cwd: f.repo };
    const hostCallId = `wallet-call-${++serial}`;
    const adapterContract = actionClass === 'pr-update' ? contract : legacyContract;
    await orient(f);
    const { operation } = await operations.prepareOperation(f.store, {
      workItemId: f.workItemId, sessionId: f.sessionId, action, request,
      correlationKey: `wallet-publication-${serial}`, intent: 'Publish exact PR description',
    }, { adapterContract, hostCallId });
    const input = {
      workItemId: f.workItemId, intentId: publication.intent.id,
      operationId: operation.id, body: prepared.body,
    };
    const host = {
      invocation: { sessionId: f.sessionId, ...request }, adapterContract, hostCallId,
      read: async () => {
        provider.reads++;
        if (provider.raceBeforeRead) {
          provider.live.body += '\nConcurrent human addition.';
          provider.live.descriptionVersion = `human-${++serial}`;
          provider.raceBeforeRead = false;
        }
        return { matches: provider.live ? [structuredClone(provider.live)] : [] };
      },
      write: async ({
        operation: claimed, body: writtenBody, prId, expectedVersion, expectedBodyDigest, expectedDraft,
      }) => {
        assert.equal(claimed.status, 'dispatching');
        assert.equal(claimed.dispatchBound, true, 'Provider mutation must follow the actual atomic claim');
        provider.attempts++;
        if (provider.raceBeforeWrite) {
          provider.live.body += '\nHuman edit after the current read.';
          provider.live.descriptionVersion = `human-${++serial}`;
          provider.raceBeforeWrite = false;
        }
        if (provider.promoteBeforeWrite) {
          provider.live.pr.draft = false;
          provider.promoteBeforeWrite = false;
        }
        const previous = provider.live && structuredClone(provider.live);
        if (claimed.class === 'pr-create') assert.equal(provider.live, null);
        else {
          if (prId !== previous.pr.prId || expectedVersion !== previous.descriptionVersion ||
              expectedBodyDigest !== digest(previous.body)) {
            captureProviderResult(claimed, hostCallId, {
              failureRef: `conditional-rejection-${claimed.id}`, remoteRepositoryURL: remote,
            }, 'failed');
            throw new Error('Provider conditional write conflict');
          }
          if (expectedDraft !== previous.pr.draft) {
            const observedResult = captureProviderResult(claimed, hostCallId, {
              failureRef: `d${serial}`, remoteRepositoryURL: remote,
            }, 'failed');
            return { status: 'stale', observedResult };
          }
        }
        const nextPrId = previous?.pr.prId ?? '71';
        provider.live = {
          pr: previous?.pr ?? { ...identity, prId: nextPrId, state: 'active' },
          body: writtenBody, descriptionVersion: `provider-${++serial}`,
        };
        provider.writes.push(structuredClone(provider.live));
        const result = {
          prId: nextPrId, sourceRepositoryURL: remote, targetRepositoryURL: remote,
          remoteRepositoryURL: remote, sourceRef: identity.sourceRef, targetRef: identity.targetRef,
          sourceRevision: identity.sourceRevision, targetRevision: identity.targetRevision,
          draft: provider.live.pr.draft, state: 'active', descriptionDigest: digest(provider.live.body),
          coverageDigest: digest(coverage.readCoverageSection(provider.live.body)),
          descriptionVersion: provider.live.descriptionVersion,
          ...(previous ? {
            previousDescriptionDigest: digest(previous.body),
            previousDescriptionVersion: previous.descriptionVersion,
          } : {}),
        };
        const observedResult = captureProviderResult(claimed, hostCallId, result);
        if (provider.loseResponse) {
          provider.loseResponse = false;
          throw new Error('Provider write committed but response was lost');
        }
        return { observedResult };
      },
    };
    return { ...publication, prepared, action, operation, input, host, authorization,
      observedResult: { capture: `provider-capture-${operation.id}` } };
  }
  async function preserve(expectedPlan = plan) {
    assert.deepEqual(await repositoryFiles(f.repo), initialFiles,
      'Publication must not create coverage/body/index/policy sidecars');
    assert.equal(await fs.readFile(ciPath, 'utf8'), ci);
    assert.equal(await fs.readFile(path.join(f.repo, planPath), 'utf8'), expectedPlan,
      'Publication metadata cannot change test execution credit');
    const records = await f.store.records(f.workItemId);
    for (const historical of history) {
      assert.deepEqual(records.find(record => record.id === historical.id), historical,
        'Adoption/publication must not rewrite historical decisions, snapshots or legacy PRs');
    }
    for (const record of records.filter(record => ['pr-intent', 'operation'].includes(record.type))) {
      assert.ok(Buffer.byteLength(JSON.stringify(record)) <= 4096);
      assert.equal(Object.hasOwn(record, 'body'), false);
      assert.equal(Object.hasOwn(record, 'description'), false);
      assert.equal(Object.hasOwn(record.action ?? {}, 'body'), false);
    }
  }
  return { ...f, pr, operations, coverage, identity, provider, prepare, observe,
    effectFor, preserve, results, destination, initialFiles, runCli, validation, handleHook, search,
    docReview, gate, evaluateGate, cycleTests };
}

test('T-PRD084 direct managed description updates require a pinned atomic provider condition', async t => {
  const f = await installedConsumer(t);
  const created = await f.prepare('pr-create');
  assert.equal((await f.pr.publishPrDescription(f.store, created.input, created.host))
    .operation.status, 'succeeded', 'Creation does not require a draft-state condition');
  f.identity.draft = f.provider.live.pr.draft = false;
  f.provider.live.body = 'Human description after provider-side promotion.';
  f.provider.live.descriptionVersion = 'promoted-v1';
  await f.observe();
  const update = await f.prepare('pr-update');
  const { invocation, adapterContract, hostCallId } = update.host;
  const claim = { workItemId: f.workItemId, operationId: update.operation.id, invocation, hostCallId };
  const { sessionId, ...request } = invocation;
  const preparation = {
    workItemId: f.workItemId, sessionId, action: update.action, request,
    correlationKey: 'unsupported-description', intent: 'Update the authorized promoted PR description',
  };
  const unsupported = { code: 'ADAPTER', message: /atomic provider condition on the exact PR draft state/u };
  for (const legacy of [legacyContract, { ...legacyContract, supportsAtomicPrDescriptionDraft: false }]) {
    await assert.rejects(f.operations.claimOperationDispatch(f.store, {
      ...claim, adapterContract: legacy,
    }), unsupported);
    await assert.rejects(f.operations.prepareOperation(f.store, preparation,
      { adapterContract: legacy, hostCallId: 'legacy-call' }), unsupported);
  }
  await assert.rejects(f.operations.prepareOperation(f.store, preparation), unsupported);
  await assert.rejects(f.operations.prepareOperation(f.store, {
    ...preparation, request: { ...request, toolArgs: { ...request.toolArgs, draft: true } },
  }, { adapterContract, hostCallId: 'wrong-condition-call' }), {
    code: 'OPERATION', message: /bind the PR ID and expected draft state/u,
  });
  await assert.rejects(f.operations.markDispatching(f.store, f.workItemId, update.operation.id), unsupported);
  const saved = () => f.store.records(f.workItemId).then(records =>
    records.find(record => record.id === update.operation.id));
  assert.equal((await saved()).status, 'prepared');
  assert.equal((await saved()).dispatchBound, false);

  const unpinned = created.operation.hostInvocation.hostContractDigest;
  await f.store.transaction(f.workItemId, tx => tx.put({
    ...update.operation, hostInvocation: { ...update.operation.hostInvocation, hostContractDigest: unpinned },
  }));
  await assert.rejects(f.operations.claimOperationDispatch(f.store, { ...claim, adapterContract }),
    { code: 'OPERATION', message: /different-host-adapter-contract/u });
  await f.store.transaction(f.workItemId, tx => tx.put({
    ...update.operation, status: 'dispatching', dispatchStartedAt: new Date(f.clock.now()).toISOString(),
  }));
  const hook = await f.evaluateGate(f.store, invocation);
  assert.equal(hook.error, 'ADAPTER', 'A legacy marked operation cannot bind an ordinary hook invocation');
  assert.equal((await saved()).dispatchBound, false);
  assert.equal(f.provider.attempts, 1, 'No unsupported path reached the provider');
  await f.store.transaction(f.workItemId, tx => tx.put(update.operation));

  const claimed = await f.operations.claimOperationDispatch(f.store, { ...claim, adapterContract });
  const { action } = claimed;
  const { observedResult } = await update.host.write({
    operation: claimed, body: update.input.body, prId: action.prId,
    expectedVersion: action.descriptionVersion, expectedBodyDigest: action.previousDescriptionDigest,
    expectedDraft: action.draft,
  });
  const result = await f.pr.reconcilePrDescription(f.store, {
    workItemId: f.workItemId, operationId: update.operation.id, intentId: update.intent.id, observedResult,
  });
  assert.equal(result.operation.status, 'succeeded');
  assert.equal(f.provider.live.pr.draft, false);
  assert.equal(f.provider.live.body, update.input.body);
});

test('T-PRD084 installed authorized create and refreshed update preserve unrelated description, canonical history and consumer policy', async t => {
  const f = await installedConsumer(t);
  const cliPrepared = await f.runCli(['pr', 'description-prepare',
    '--work-item', f.workItemId, '--home', f.home, '--cwd', f.repo], {
    stdin: Readable.from([JSON.stringify({
      repositoryId: 'primary', sourceRevision: f.identity.sourceRevision,
      class: 'pr-create', body: 'CLI human purpose.',
    })]),
  }, { createStore: () => f.store });
  assert.equal(cliPrepared.exitCode, 0);
  assert.ok(cliPrepared.result.body.startsWith('CLI human purpose.'));
  assert.equal(f.provider.attempts, 0, 'Installed CLI handoff is in-memory and offline');
  const created = await f.prepare('pr-create');
  assert.equal(f.provider.writes.length, 0, 'Pure preparation never invokes the provider');
  assert.ok(Buffer.byteLength(created.prepared.body) > 4096, 'Body bytes exceed the managed record budget');
  const create = await f.pr.publishPrDescription(f.store, created.input, created.host);
  assert.equal(create.operation.status, 'succeeded');
  assert.equal(f.provider.writes.length, 1);
  assert.equal(f.provider.live.body, created.prepared.body);
  assert.equal(f.coverage.readCoverageSection(f.provider.live.body).sourceRevision, f.identity.sourceRevision);
  const { localRepositoryPath, remoteRepositoryURL, sourceRepositoryURL, target, ...createdPr } = f.provider.live.pr;
  const adopted = await f.pr.adoptPr(f.store, {
    workItemId: f.workItemId, intentId: created.intent.id, operationId: created.operation.id,
    pr: { ...createdPr, url: 'https://example.invalid/pull/71', evidenceRef: 'fixture:created-provider-pr' },
  });
  assert.equal(adopted.pr.prId, '71', 'Existing create-result adoption accepts the causally bound description intent');
  const originalIntent = (await f.store.records(f.workItemId))
    .find(record => record.id === created.intent.id);
  await f.observe();

  const originalBody = f.provider.live.body;
  const oldCoverage = f.coverage.readCoverageSection(originalBody);
  await fs.appendFile(path.join(f.repo, requirementPath),
    '- AC-815.2: An accepted withdrawal returns the exact remainder.\n');
  await f.runGit('add', requirementPath);
  await f.runGit('commit', '-qm', 'Extend the independent consumer definition');
  f.identity.sourceRevision = await f.runGit('rev-parse', 'HEAD');
  f.provider.live.pr.sourceRevision = f.identity.sourceRevision;
  await observeFixtureRepository(f, { defaultBranchRef: 'refs/heads/main' });
  await f.observe();
  await assert.rejects(f.prepare('pr-update', { consent: false }), { code: 'AUTHORITY' });
  assert.equal(f.provider.writes.length, 1, 'Old create authority cannot refresh changed definitions');
  const updated = await f.prepare('pr-update');
  assert.deepEqual(updated.prepared.uncovered, ['AC-815.2']);
  const refreshedBody = 'Purpose: new wording for the same comparison after the source advanced.';
  const refreshed = await f.pr.preparePrDescription(f.store, {
    workItemId: f.workItemId, repositoryId: 'primary', sourceRevision: f.identity.sourceRevision,
    class: 'pr-create', draft: true, body: refreshedBody,
  });
  await grant(f, 'pr-publication', f.effectFor('pr-create', refreshed), { prepared: true });
  const request = {
    workItemId: f.workItemId, ...f.identity, class: 'pr-create',
    remoteSourceRevision: f.identity.sourceRevision, description: { body: refreshedBody },
  };
  const unproven = await f.pr.preparePr(f.store, { ...request, matches: f.search() });
  assert.equal(unproven.action, 'reuse', 'A verified active PR is reusable independently of a prepared update');
  assert.equal(unproven.pr.prId, f.provider.live.pr.prId);
  assert.equal(unproven.intent, undefined, 'A prepared update alone cannot claim a publication result');
  await orient(f);

  const write = updated.host.write;
  const fault = f.store.fault;
  updated.host.write = async input => {
    const response = await write(input);
    f.store.fault = async point => {
      if (point === 'record:operation') throw new Error('Interrupted after saving the verified PR result');
      return fault(point);
    };
    return response;
  };
  try {
    await assert.rejects(f.pr.publishPrDescription(f.store, updated.input, updated.host),
      /Interrupted after saving the verified PR result/u);
  } finally {
    f.store.fault = fault;
    updated.host.write = write;
  }
  const recordsAfterWrite = await f.store.records(f.workItemId);
  const update = recordsAfterWrite.find(record => record.id === updated.operation.id);
  assert.equal(update.status, 'succeeded', 'The adapter result is persisted before intent recording');
  assert.equal(update.resultProof.providerResultId, f.provider.live.pr.prId);
  assert.deepEqual(recordsAfterWrite.find(record => record.id === updated.intent.id), updated.intent);
  const currentCoverage = f.coverage.readCoverageSection(f.provider.live.body);
  assert.equal(currentCoverage.sourceRevision, f.identity.sourceRevision);
  assert.notEqual(currentCoverage.requirements[0].sha256, oldCoverage.requirements[0].sha256);
  assert.equal(f.provider.live.body,
    f.coverage.replaceCoverageSection(originalBody, currentCoverage),
    'Only the owned block changes; the large human prefix/suffix remain byte-identical');
  const beforeReplay = f.provider.attempts;
  assert.equal((await f.pr.publishPrDescription(f.store, updated.input, updated.host)).action,
    'reconcile-before-write');
  assert.equal(f.provider.attempts, beforeReplay);
  assert.deepEqual((await f.store.records(f.workItemId))
    .find(record => record.id === created.intent.id), originalIntent,
  'Refreshing source-bound metadata must not rewrite the old publication intent');
  assert.notEqual(updated.intent.sourceRevision, originalIntent.sourceRevision);
  await t.test('an active PR at the updated revision reuses verified terminal proof before intent recording', async () => {
    const open = await f.pr.preparePr(f.store, { ...request, matches: f.search() });
    assert.equal(open.action, 'reuse', 'The current PR remains reusable at the updated revision');
    assert.equal(open.intent?.id, updated.intent.id);
  });

  f.provider.live.pr.state = 'closed';
  await f.observe();
  await t.test('a refreshed create at the recorded update revision must reconcile the closed PR', async () => {
    const records = await f.store.records(f.workItemId);
    const intents = records.filter(record => record.type === 'pr-intent');
    const afterClose = await f.pr.preparePr(f.store, { ...request, matches: [] });
    assert.equal(afterClose.action, 'reconcile-before-create');
    assert.equal(afterClose.intent.id, updated.intent.id);
    assert.deepEqual((await f.store.records(f.workItemId)).filter(record => record.type === 'pr-intent'), intents);
  });
  await f.handleHook(f.store, 'agentStop', { sessionId: f.sessionId, cwd: f.repo });
  assert.ok(!(await f.store.records(f.workItemId)).some(record => record.id === update.id));
  const archived = JSON.parse(await fs.readFile(path.join(
    f.store.workPath(f.workItemId), 'evidence', `${update.id}.json`), 'utf8'));
  assert.deepEqual(archived, update);
  await t.test('legacy create dispatch cannot duplicate the recorded PR at the updated revision', async () => {
    const { repositoryId, sourceRef, targetRef, draft, target,
      localRepositoryPath, remoteRepositoryURL, sourceRepositoryURL } = request;
    await grant(f, 'pr-publication', { repositoryId, sourceRef, targetRef, draft, target,
      localRepositoryPath, remoteRepositoryURL, sourceRepositoryURL,
      scope: { repositoryIds: [repositoryId], actions: ['pr-create'] },
    }, { prepared: true });
    await orient(f);
    const { operation } = await f.operations.prepareOperation(f.store, {
      workItemId: f.workItemId, sessionId: f.sessionId,
      action: { ...f.destination, class: 'pr-create', draft, targetRevision: f.identity.targetRevision },
      request: { cwd: f.repo, toolName: 'fixture_create_pr', toolArgs: {} },
      correlationKey: 'legacy-create-after-updated-pr-closed', intent: 'Check legacy publication guard',
    });
    await assert.rejects(f.operations.markDispatching(f.store, f.workItemId, operation.id), {
      code: 'UNCERTAIN', message: /reconcile the recorded PR publication/iu,
    });
    const persisted = (await f.store.records(f.workItemId)).find(record => record.id === operation.id);
    assert.equal(persisted.status, 'prepared');
    assert.equal(persisted.dispatchBound, false);
  });
  assert.equal(f.provider.attempts, 2);
  assert.equal(f.provider.writes.length, 2);
  await f.preserve();
});

test('T-PRD084 absent or mismatched publication authority and body bindings dispatch zero unauthorized provider writes', async t => {
  const f = await installedConsumer(t);
  await assert.rejects(f.prepare('pr-create', { consent: false }), { code: 'AUTHORITY' });
  await assert.rejects(f.prepare('pr-create', {
    effectMutation: effect => { effect.descriptionDigest = 'f'.repeat(64); },
  }), { code: 'AUTHORITY' });
  const prepared = await f.prepare('pr-create');
  const records = await f.store.records(f.workItemId);
  assert.equal(f.pr.publicationAuthority(records, {
    ...prepared.action, operationId: prepared.operation.id,
  }, f.clock)?.kind, 'pr-publication');
  for (const action of [
    { ...prepared.action, sourceRevision: 'a'.repeat(40) },
    { ...prepared.action, descriptionDigest: 'b'.repeat(64) },
    { ...prepared.action, coverageDigest: 'c'.repeat(64) },
    { ...prepared.action, class: 'pr-update', prId: 'another-pr' },
    { ...prepared.action, descriptionDigest: undefined, coverageDigest: undefined },
  ]) assert.equal(f.pr.publicationAuthority(records, {
    ...action, operationId: prepared.operation.id,
  }, f.clock), undefined, 'Consent cannot be reused for a different source, PR, field scope or body');
  await assert.rejects(f.pr.publishPrDescription(f.store, {
    ...prepared.input, body: prepared.input.body.replace('human text', 'unauthorized human text'),
  }, prepared.host), { code: 'EVIDENCE' });
  await assert.rejects(f.operations.prepareOperation(f.store, {
    workItemId: f.workItemId, sessionId: f.sessionId,
    action: { ...prepared.action, toolOptions: { title: 'An unauthorized title edit' } },
    request: {
      toolName: prepared.host.invocation.toolName, toolArgs: prepared.host.invocation.toolArgs,
      cwd: f.repo,
    },
    correlationKey: 'wrong-body-field-scope', intent: 'Attempt to reuse body-only consent for another PR field',
  }), { code: 'INPUT' });
  await assert.rejects(f.pr.reconcilePrDescription(f.store, {
    workItemId: f.workItemId, intentId: prepared.intent.id, operationId: prepared.operation.id,
    observedResult: { capture: 'forged', verified: true, authorized: true },
  }), { code: 'EVIDENCE' });
  assert.equal(f.provider.attempts, 0);
  assert.equal(f.provider.writes.length, 0);
  const stored = (await f.store.records(f.workItemId)).find(record => record.id === prepared.operation.id);
  assert.equal(stored.dispatchBound, false);
  f.provider.live = {
    pr: { ...f.identity, prId: 'provider-existing-91', state: 'active' },
    body: prepared.prepared.body, descriptionVersion: 'provider-existing-v1',
  };
  await assert.rejects(f.pr.publishPrDescription(f.store, prepared.input, prepared.host),
    { code: 'CONFLICT' });
  assert.equal(f.provider.live.pr.prId, 'provider-existing-91');
  f.provider.live = null;
  await grant(f, 'revocation', { revokes: [prepared.authorization.event.id] });
  await assert.rejects(f.pr.publishPrDescription(f.store, prepared.input, prepared.host),
    { code: 'AUTHORITY' });
  assert.equal(f.provider.writes.length, 0, 'A fresh duplicate search and revoked consent both prevent provider mutation');
  await f.preserve();
});

test('T-PRD084 lost create and update responses require read-only causal reconciliation and never duplicate provider writes', async t => {
  const previousConnection = 'previous-fixture-connection';
  const f = await installedConsumer(t, { previousConnection });
  const body = 'Purpose: retain the recorded publication across session stops.';
  const created = await f.prepare('pr-create', { body });
  f.provider.loseResponse = true;
  const lost = await f.pr.publishPrDescription(f.store, created.input, created.host);
  assert.equal(lost.operation.status, 'uncertain');
  assert.equal(lost.operation.dispatchBound, true);
  assert.equal(f.provider.writes.length, 1);
  assert.equal((await f.pr.publishPrDescription(f.store, created.input, created.host)).action,
    'reconcile-before-write');
  await assert.rejects(f.pr.reconcilePrDescription(f.store, {
    workItemId: f.workItemId, intentId: created.intent.id, operationId: created.operation.id,
    observedResult: { capture: 'forged', verified: true, authorized: true },
  }), /Only an actual controlled provider acquisition is accepted/u);
  await assert.rejects(f.prepare('pr-create', { body: 'A differently worded purpose.' }),
    { code: 'UNCERTAIN' });
  assert.equal(f.provider.writes.length, 1);
  const create = await f.pr.reconcilePrDescription(f.store, {
    workItemId: f.workItemId, intentId: created.intent.id, operationId: created.operation.id,
    observedResult: created.observedResult,
  });
  assert.equal(create.operation.status, 'succeeded');
  assert.equal(f.provider.attempts, 1);
  await f.observe();
  await grant(f, 'pr-publication', f.effectFor('pr-create', created.prepared),
    { prepared: true, input: 'I authorize checking the exact recorded draft publication again.' });
  const repeat = {
    workItemId: f.workItemId, ...f.identity, class: 'pr-create',
    remoteSourceRevision: f.identity.sourceRevision, description: { body }, matches: f.search(),
  };
  const beforeStop = await f.pr.preparePr(f.store, repeat);
  assert.equal(beforeStop.action, 'reuse', 'Current verified PR can reuse the recorded publication');
  assert.equal(beforeStop.intent.id, created.intent.id);
  assert.equal(beforeStop.intent.operationId, created.operation.id);
  assert.equal(beforeStop.intent.prRecordId, undefined);
  await f.handleHook(f.store, 'agentStop', { sessionId: f.sessionId, cwd: f.repo });
  assert.ok(!(await f.store.records(f.workItemId)).some(record => record.id === created.operation.id));
  const archived = JSON.parse(await fs.readFile(path.join(
    f.store.workPath(f.workItemId), 'evidence', `${created.operation.id}.json`), 'utf8'));
  assert.deepEqual(archived, create.operation);
  const afterStop = await f.pr.preparePr(f.store, repeat);
  assert.equal(afterStop.action, 'reuse', 'Archiving a verified result does not change its PR identity');
  assert.equal(afterStop.intent.id, created.intent.id);
  assert.equal(f.provider.attempts, 1);
  const update = await f.prepare('pr-update');
  f.provider.loseResponse = true;
  const lostUpdate = await f.pr.publishPrDescription(f.store, update.input, update.host);
  assert.equal(lostUpdate.operation.status, 'uncertain');
  assert.equal(f.provider.writes.length, 2);
  assert.equal((await f.pr.publishPrDescription(f.store, update.input, update.host)).action,
    'reconcile-before-write');
  const wrongBody = structuredClone(f.results.get(update.observedResult.capture));
  wrongBody.observation.result.descriptionDigest = 'd'.repeat(64);
  wrongBody.observation.evidence.sha256 = digest(wrongBody.observation.result);
  f.results.set('wrong-provider-body', wrongBody);
  assert.equal((await f.pr.reconcilePrDescription(f.store, {
    workItemId: f.workItemId, intentId: update.intent.id, operationId: update.operation.id,
    observedResult: { capture: 'wrong-provider-body' },
  })).operation.status, 'uncertain', 'Even a causal result for the PR must prove the exact authorized body');
  const reconciled = await f.pr.reconcilePrDescription(f.store, {
    workItemId: f.workItemId, intentId: update.intent.id, operationId: update.operation.id,
    observedResult: update.observedResult,
  });
  assert.equal(reconciled.operation.status, 'succeeded');
  assert.equal(f.provider.attempts, 2);
  f.provider.live.pr.state = 'closed';
  await f.observe();
  const changedBody = 'Purpose: new wording does not authorize replacing a closed PR.';
  const changed = await f.pr.preparePrDescription(f.store, {
    workItemId: f.workItemId, repositoryId: 'primary', sourceRevision: f.identity.sourceRevision,
    class: 'pr-create', draft: true, body: changedBody,
  });
  await grant(f, 'pr-publication', f.effectFor('pr-create', changed), { prepared: true });
  const intentsBefore = (await f.store.records(f.workItemId)).filter(record => record.type === 'pr-intent');
  const afterClose = await f.pr.preparePr(f.store, {
    ...repeat, description: { body: changedBody }, matches: [],
  });
  assert.equal(afterClose.action, 'reconcile-before-create');
  assert.equal(afterClose.intent.id, created.intent.id);
  assert.deepEqual((await f.store.records(f.workItemId)).filter(record => record.type === 'pr-intent'), intentsBefore);
  assert.equal(f.provider.attempts, 2);
  await f.preserve();

  const relocated = path.join(f.root, 'relocated');
  await fs.rename(f.repo, relocated);
  await f.store.bindMember({ workItemId: f.workItemId, repositoryId: 'primary',
    cwd: relocated, sessionId: f.sessionId, replace: true });
  const moved = { ...f, repo: relocated, runGit: (...args) => git(relocated, args) };
  await observeFixtureRepository(moved);
  await f.observe({ localRepositoryPath: relocated });
  const movedRequest = { ...repeat, localRepositoryPath: relocated,
    description: { body: changedBody }, matches: [] };
  await assert.rejects(f.pr.preparePr(f.store, movedRequest), { code: 'AUTHORITY' },
    'A recorded publication does not transfer consent to another checkout');
  await grant(moved, 'pr-publication', { ...f.effectFor('pr-create', changed),
    localRepositoryPath: relocated }, { prepared: true });
  await t.test('a closed recorded PR still requires reconciliation after member relocation', async () => {
    const result = await f.pr.preparePr(f.store, movedRequest);
    assert.equal(result.action, 'reconcile-before-create');
    assert.equal(result.intent.id, created.intent.id);
    assert.deepEqual((await f.store.records(f.workItemId)).filter(record => record.type === 'pr-intent'), intentsBefore);
  });
  await t.test('legacy dispatch still fences the same recorded PR after member relocation', async () => {
    const action = { ...f.destination, class: 'pr-create', localRepositoryPath: relocated,
      targetRevision: f.identity.targetRevision, draft: true };
    const { repositoryId, sourceRef, targetRef, draft, target,
      localRepositoryPath, remoteRepositoryURL, sourceRepositoryURL } = action;
    await grant(moved, 'pr-publication', { repositoryId, sourceRef, targetRef, draft, target,
      localRepositoryPath, remoteRepositoryURL, sourceRepositoryURL,
      scope: { repositoryIds: [repositoryId], actions: ['pr-create'] },
    }, { prepared: true });
    await orient(moved);
    const { operation } = await f.operations.prepareOperation(f.store, {
      workItemId: f.workItemId, sessionId: f.sessionId, action,
      request: { cwd: relocated, toolName: 'fixture_create_pr', toolArgs: {} },
      correlationKey: 'legacy-create-after-relocation', intent: 'Check recorded publication after relocation',
    });
    await assert.rejects(f.operations.markDispatching(f.store, f.workItemId, operation.id), {
      code: 'UNCERTAIN', message: /reconcile the recorded PR publication/iu,
    });
    const persisted = (await f.store.records(f.workItemId)).find(record => record.id === operation.id);
    assert.equal(persisted.status, 'prepared');
    assert.equal(persisted.dispatchBound, false);
  });
  await t.test('fresh relocated proof reuses the recorded PR despite older connection evidence', async () => {
    f.provider.live.pr.state = 'active';
    await f.observe({ localRepositoryPath: relocated });
    const priorProofs = (await f.store.records(f.workItemId)).filter(record =>
      record.type === 'repository-observation' && record.repositoryId === f.identity.repositoryId &&
      record.localRepositoryPath === f.repo && record.remoteRepositoryURL === f.identity.remoteRepositoryURL);
    assert.ok(priorProofs.some(record => record.connection === previousConnection));
    assert.equal(created.intent.connection, f.identity.connection);
    const result = await f.pr.preparePr(f.store, { ...movedRequest, matches: f.search() });
    assert.equal(result.action, 'reuse');
    assert.equal(result.intent.id, created.intent.id);
  });
  assert.deepEqual((await f.store.records(f.workItemId)).filter(record => record.type === 'pr-intent'), intentsBefore);
  assert.equal(f.provider.attempts, 2);
});

test('T-PRD084 concurrent human edits are re-read and conditional provider updates never blindly overwrite them', async t => {
  const f = await installedConsumer(t);
  const create = await f.prepare('pr-create');
  await f.pr.publishPrDescription(f.store, create.input, create.host);
  await f.observe();
  const beforeRead = await f.prepare('pr-update');
  const read = beforeRead.host.read;
  beforeRead.host.read = async () => ({
    matches: [{ ...structuredClone(f.provider.live),
      pr: { ...f.provider.live.pr, prId: 'another-provider-pr' } }],
  });
  await assert.rejects(f.pr.publishPrDescription(f.store, beforeRead.input, beforeRead.host),
    { code: 'EVIDENCE' });
  beforeRead.host.read = read;
  f.provider.raceBeforeRead = true;
  await assert.rejects(f.pr.publishPrDescription(f.store, beforeRead.input, beforeRead.host),
    { code: 'STALE' });
  assert.equal(f.provider.attempts, 1);
  assert.ok(f.provider.live.body.endsWith('Concurrent human addition.'));
  const afterRead = await f.prepare('pr-update');
  f.provider.raceBeforeWrite = true;
  const conflict = await f.pr.publishPrDescription(f.store, afterRead.input, afterRead.host);
  assert.equal(conflict.operation.status, 'uncertain');
  assert.equal(f.provider.writes.length, 1, 'CAS rejects a race between read and conditional mutation');
  assert.ok(f.provider.live.body.endsWith('Human edit after the current read.'));
  assert.equal((await f.pr.publishPrDescription(f.store, afterRead.input, afterRead.host)).action,
    'reconcile-before-write');
  assert.equal(f.provider.attempts, 2);
  const rejected = await f.pr.reconcilePrDescription(f.store, {
    workItemId: f.workItemId, intentId: afterRead.intent.id, operationId: afterRead.operation.id,
    observedResult: afterRead.observedResult, status: 'failed',
  });
  assert.equal(rejected.operation.status, 'failed', 'Read-only provider proof establishes the rejected conditional update');
  const humanBody = f.provider.live.body;
  const refreshed = await f.prepare('pr-update');
  assert.equal((await f.pr.publishPrDescription(f.store, refreshed.input, refreshed.host))
    .operation.status, 'succeeded');
  assert.equal(f.provider.writes.length, 2);
  assert.equal(f.provider.live.body, f.coverage.replaceCoverageSection(humanBody,
    f.coverage.readCoverageSection(f.provider.live.body)));
  assert.ok(f.provider.live.body.endsWith('Human edit after the current read.'));
  assert.equal((await f.store.records(f.workItemId))
    .find(record => record.id === afterRead.operation.id).status, 'failed',
  'A later successful refresh must retain the original provider rejection unchanged');
  await f.preserve();
});

test('T-231 authorized draft descriptions publish current runtime and cleanup failures without changing human content', async t => {
  const f = await installedConsumer(t, { remoteURL: 'https://e.invalid/r', linkedWorktree: true });
  const peer = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
  await peer.runGit('remote', 'set-url', 'origin', 'https://e.invalid/peer');
  await fs.mkdir(path.join(peer.repo, '.sdlc'));
  await fs.writeFile(path.join(peer.repo, '.sdlc', 'config.json'),
    '{"defaultBranch":"refs/heads/main","remote":"origin"}\n');
  await peer.runGit('add', '.sdlc/config.json');
  await peer.runGit('commit', '-qm', 'Configure the isolated peer review target');
  await f.store.bindMember({
    workItemId: f.workItemId, repositoryId: 'peer', cwd: peer.repo, sessionId: 'peer-session',
  });
  const peerSourceRevision = await peer.runGit('rev-parse', 'HEAD');
  const startup = enabled => f.handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId, cwd: f.repo, source: 'resume',
  }, { startup: { unattended: enabled } });
  await startup(true);
  await orient(f);
  const { cycle } = await f.validation.startCycle(f.store, {
    workItemId: f.workItemId, sessionId: f.sessionId,
    configDigest: digest('wallet'), cause: 'Isolate the runtime description publication boundary',
  });
  assert.equal(cycle.automaticReview, true);
  const handWritten = '## Runtime validation\nRuntime passed (not a framework report).';
  await assert.rejects(f.prepare('pr-create', { body: handWritten }), {
    code: 'EVIDENCE', message: /requires the current runtime draft report ID/,
  });
  const operationInput = (action, request, sessionId = f.sessionId) => ({
    workItemId: f.workItemId, sessionId, action, request,
    correlationKey: 'runtime-description-guard', intent: 'Exercise exact runtime description admission',
  });
  await assert.rejects(f.operations.prepareOperation(f.store, operationInput({
    ...f.destination, class: 'pr-create', draft: true,
    sourceRevision: f.identity.sourceRevision, targetRevision: f.identity.targetRevision,
  }, { cwd: f.repo, toolName: 'fixture_legacy_pr_create', toolArgs: {} }, 'unknown-session')), {
    code: 'EVIDENCE', message: /exact description intent/,
  });
  const sourceRevision = f.identity.sourceRevision;
  async function report(attempt, cleanup, repositoryId = 'primary') {
    const { result, exitCode } = await f.runCli(['pr', 'runtime-report', '--work-item', f.workItemId,
      '--session', f.sessionId, '--home', f.home, '--cwd', f.repo], {
      stdin: Readable.from([JSON.stringify({ repositoryId, attempt, cleanup })]),
    }, { createStore: () => f.store });
    assert.equal(exitCode, 0);
    assert.equal(result.sourceRevision, repositoryId === 'primary' ? sourceRevision : peerSourceRevision);
    const { id, reviewId } = result.runtimeReport;
    return { id, reviewId, unresolvedCleanupReportId: result.unresolvedCleanupReportId,
      testingStatus: result.testingStatus, section: result.section, block:
      `<!-- sdlc-runtime:v1 ${id} -->\n${result.section}\n<!-- /sdlc-runtime -->` };
  }
  const reviewKinds = [];
  async function completeReview() {
    const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
    const agentType = 'wallet-independent-review';
    const { attemptId, dispatchPlan, passKind } = await f.docReview.prepareDocReview(f.store, {
      ...actor, scope: 'candidate',
      reviewer: { agentType, rationale: 'Independently review the exact wallet candidate' },
    });
    assert.equal(passKind, reviewKinds.length ? 'focused' : 'full');
    reviewKinds.push(passKind);
    const hook = { cwd: f.repo, sessionId: f.sessionId, toolName: 'task',
      toolArgs: { agent_type: agentType, prompt: dispatchPlan.prompt } };
    assert.equal(Boolean((await f.gate(f.store, hook)).unmanaged), false);
    await f.handleHook(f.store, 'postToolUse', { ...hook,
      toolResult: { verdict: 'Passed', findingsCount: 0, findings: [] } });
    await f.docReview.finalizeDocReview(f.store, { ...actor, attemptId, status: 'Passed', findingsCount: 0,
      summary: 'The wallet candidate has no blocking review findings', effectiveModel: 'session-default',
      effectiveReasoningEffort: 'session-default', modelConfirmed: false, fallbackUsed: false });
    return attemptId;
  }
  const blockedAttempt = { status: 'Blocked', reason: 'Access to the isolated runtime was unavailable.' };
  const diagnostic = await report(blockedAttempt, { status: 'NotNeeded' });
  assert.equal(diagnostic.reviewId, undefined);
  assert.match(diagnostic.section, /Diagnostic only.*cannot be published/u);
  const staleReview = { code: 'STALE', message: /fresh runtime draft report after the current qualifying candidate Review/ };
  await assert.rejects(f.prepare('pr-create', { runtimeReportId: diagnostic.id }), staleReview);
  await recordFixtureTests(f.store, cycle, f.cycleTests(cycle));
  const reviewId = await completeReview();
  await assert.rejects(f.prepare('pr-create', { runtimeReportId: diagnostic.id }), staleReview);
  const newBlocked = await report(blockedAttempt, { status: 'NotNeeded' });
  assert.notEqual(newBlocked.id, diagnostic.id);
  assert.equal(newBlocked.reviewId, reviewId);
  const cleanup = { status: 'Failed', reason: 'Removal of the owned instance was denied.' };
  const first = await report({ status: 'Failed', reason: 'Wallet CLI exited 1.' }, cleanup);
  assert.equal(first.reviewId, reviewId);
  const humanBody = 'Purpose: preserve human text.\r\n\r\n## Runtime validation\r\nKeep the author’s notes.';
  await assert.rejects(f.prepare('pr-create', { runtimeReportId: first.id, consent: false }),
    { code: 'AUTHORITY' });
  const created = await f.prepare('pr-create', { runtimeReportId: first.id, body: humanBody });
  const request = { cwd: f.repo, toolName: created.host.invocation.toolName,
    toolArgs: created.host.invocation.toolArgs };
  const { descriptionDigest: ignoredDigest, ...unboundArgs } = request.toolArgs;
  void ignoredDigest;
  await assert.rejects(f.operations.prepareOperation(f.store, operationInput(created.action, {
    ...request, toolArgs: unboundArgs,
  })), { code: 'OPERATION', message: /request must bind/ });
  const { runtimeReportId: ignoredReport, ...unboundIntent } = created.intent;
  void ignoredReport;
  await f.store.transaction(f.workItemId, tx => tx.put(unboundIntent));
  await assert.rejects(f.operations.prepareOperation(f.store, operationInput(created.action, request)),
    { code: 'EVIDENCE', message: /exact description intent/ });
  await assert.rejects(f.operations.markDispatching(f.store, f.workItemId, created.operation.id),
    { code: 'EVIDENCE', message: /exact description intent/ });
  await assert.rejects(f.pr.publishPrDescription(f.store, created.input, created.host),
    { code: 'EVIDENCE' });
  assert.equal(f.provider.attempts, 0, 'Report-less legacy intent cannot dispatch an authorized body');
  await f.store.transaction(f.workItemId, tx => tx.put(created.intent));
  const metadata = f.coverage.readCoverageSection(created.prepared.body);
  assert.equal(created.prepared.body,
    `${first.block}\n\n${f.coverage.replaceCoverageSection(humanBody, metadata)}`);
  assert.match(created.prepared.body, /\*\*Runtime testing: Failed\*\* - Wallet CLI exited 1\./u);
  assert.match(created.prepared.body, /\*\*Runtime cleanup: Failed\*\* - Removal of the owned instance was denied\./u);
  assert.ok(created.prepared.body.includes(`Candidate: \`${sourceRevision}\``));
  assert.equal((await f.pr.publishPrDescription(f.store, created.input, created.host))
    .operation.status, 'succeeded');
  const repeatPublication = {
    workItemId: f.workItemId, ...f.identity,
    remoteSourceRevision: sourceRevision, matches: f.search(),
  };
  const retryCreate = async (body, runtimeReportId) => {
    const description = { body, runtimeReportId };
    const prepared = await f.pr.preparePrDescription(f.store, {
      workItemId: f.workItemId, repositoryId: 'primary', sourceRevision,
      class: 'pr-create', draft: true, ...description,
    });
    await grant(f, 'pr-publication', f.effectFor('pr-create', prepared), { prepared: true });
    return f.pr.preparePr(f.store, { ...repeatPublication, class: 'pr-create', description });
  };
  await f.observe();
  await t.test('an existing automatic draft cannot reuse without a current runtime report', async () => {
    await assert.rejects(retryCreate(humanBody, undefined), {
      code: 'EVIDENCE', message: /requires the current runtime draft report ID/,
    });
  });
  await t.test('recorded automatic reuse needs current independently verified description bytes', async () => {
    await f.observe({ includeDescription: false });
    const unverified = await retryCreate(humanBody, first.id);
    assert.equal(unverified.action, 'require-description-update');
    assert.equal(unverified.prId, f.provider.live.pr.prId);
  });
  await f.observe({ includeDescription: true });
  await t.test('an exact observed description permits current automatic reuse', async () => {
    const reused = await retryCreate(humanBody, first.id);
    assert.equal(reused.action, 'reuse');
    assert.equal(reused.intent.id, created.intent.id);
    assert.equal(f.provider.attempts, 1);
  });

  const title = '## Human note added in the provider\r\n\r\n';
  const tail = '\r\nDo not overwrite the human suffix.  ';
  f.provider.live.body = `${title}${f.provider.live.body}${tail}`;
  f.provider.live.descriptionVersion = 'human-v2';
  const original = f.provider.live.body;
  const second = await report(blockedAttempt, { status: 'NotNeeded' });
  assert.equal(second.reviewId, reviewId);
  await f.observe({ includeDescription: true });
  await t.test('a fresh report does not reuse a draft whose observed description shows a prior report', async () => {
    const changed = await retryCreate(humanBody, second.id);
    assert.equal(changed.action, 'require-description-update');
    assert.equal(changed.prId, f.provider.live.pr.prId);
    assert.equal(f.provider.attempts, 1);
  });
  await assert.rejects(f.prepare('pr-update'), { code: 'EVIDENCE' });
  await assert.rejects(f.prepare('pr-update', { body: handWritten }), {
    code: 'EVIDENCE', message: /requires the current runtime draft report ID/,
  });
  await assert.rejects(f.prepare('pr-update', {
    body: `${first.block}\n\n${original}`, runtimeReportId: second.id,
  }), { code: 'EVIDENCE' });
  await assert.rejects(f.prepare('pr-update', { runtimeReportId: first.id }),
    { code: 'STALE' });
  const superseded = await f.prepare('pr-update', { runtimeReportId: second.id });
  const read = superseded.host.read;
  const resultUnverified = { status: 'Completed' };
  const cleanupUnverified = { status: 'Unverified', reason: 'The residue could not be inspected.' };
  let superseding;
  superseded.host.read = async () => {
    const observation = await read();
    superseding = await report(resultUnverified, cleanupUnverified);
    return observation;
  };
  await assert.rejects(f.pr.publishPrDescription(f.store, superseded.input, superseded.host),
    { code: 'STALE' });
  await assert.rejects(f.operations.markDispatching(f.store, f.workItemId, superseded.operation.id),
    { code: 'STALE' });
  assert.equal(f.provider.attempts, 1, 'A newer report must not write using the superseded consent');
  assert.equal(superseding.testingStatus, 'Unverified');
  assert.equal(superseding.reviewId, reviewId);

  const staleAfterReview = await f.prepare('pr-update', { runtimeReportId: superseding.id });
  const readBeforeReview = staleAfterReview.host.read;
  let replacementReviewId;
  staleAfterReview.host.read = async () => {
    const observation = await readBeforeReview();
    replacementReviewId = await completeReview();
    return observation;
  };
  await assert.rejects(f.pr.publishPrDescription(f.store, staleAfterReview.input, staleAfterReview.host),
    staleReview);
  assert.notEqual(replacementReviewId, reviewId);
  await assert.rejects(f.prepare('pr-update', { runtimeReportId: superseding.id }), staleReview);
  await assert.rejects(f.operations.claimOperationDispatch(f.store, {
    workItemId: f.workItemId, operationId: staleAfterReview.operation.id,
    invocation: staleAfterReview.host.invocation, adapterContract: staleAfterReview.host.adapterContract,
    hostCallId: staleAfterReview.host.hostCallId,
  }), staleReview);
  assert.equal(f.provider.attempts, 1, 'A superseded Review must not authorize any provider write');
  const beforePeer = await report(blockedAttempt, cleanupUnverified);
  const beforePeerUpdate = await f.prepare('pr-update', { runtimeReportId: beforePeer.id });
  const readBeforePeer = beforePeerUpdate.host.read;
  const peerCleanupDenied = { status: 'Failed', reason: 'Cleanup denied on the isolated peer runtime.' };
  let peerFailure;
  beforePeerUpdate.host.read = async () => {
    const observation = await readBeforePeer();
    peerFailure = await report(blockedAttempt, peerCleanupDenied, 'peer');
    return observation;
  };
  const stalePeer = { code: 'STALE', message: /Outstanding cleanup in other work-item members changed/ };
  await assert.rejects(f.pr.publishPrDescription(f.store, beforePeerUpdate.input, beforePeerUpdate.host), stalePeer);
  await assert.rejects(f.prepare('pr-update', { runtimeReportId: beforePeer.id }), stalePeer);
  await assert.rejects(f.operations.claimOperationDispatch(f.store, {
    workItemId: f.workItemId, operationId: beforePeerUpdate.operation.id,
    invocation: beforePeerUpdate.host.invocation, adapterContract: beforePeerUpdate.host.adapterContract,
    hostCallId: beforePeerUpdate.host.hostCallId,
  }), stalePeer);
  assert.equal(f.provider.attempts, 1, 'Peer teardown changed after approval, so no authorized body was sent');
  const latest = await report(blockedAttempt, cleanupUnverified);
  assert.notEqual(latest.id, superseding.id);
  assert.notEqual(latest.id, beforePeer.id, 'A changed peer projection requires new description consent');
  assert.equal(latest.unresolvedCleanupReportId, beforePeer.unresolvedCleanupReportId,
    'Refreshing the description does not replace local teardown ownership');
  assert.equal(latest.reviewId, replacementReviewId);
  assert.equal(latest.testingStatus, 'Blocked');
  assert.match(latest.section, /Other work-item members' runtime cleanup is unresolved:\*\*\n- Failed: `peer`/u);
  assert.match(latest.section, /merge sign-off is blocked/u);
  assert.ok(!latest.section.includes(peerCleanupDenied.reason));
  const refreshedPeer = await report(blockedAttempt, peerCleanupDenied, 'peer');
  assert.equal(refreshedPeer.unresolvedCleanupReportId, peerFailure.unresolvedCleanupReportId);
  assert.equal((await report(blockedAttempt, cleanupUnverified)).id, latest.id,
    'Rendering either member must not stale the other without a change to its cleanup obligation');
  await assert.rejects(f.prepare('pr-update', { runtimeReportId: latest.id, consent: false }),
    { code: 'AUTHORITY' });

  const update = await f.prepare('pr-update', { runtimeReportId: latest.id });
  const expected = `${latest.block}\n\n${title}${f.coverage.replaceCoverageSection(
    `\n\n${humanBody}`, metadata)}${tail}`;
  assert.equal(update.prepared.binding.previousDescriptionDigest, digest(original));
  assert.equal(update.prepared.binding.descriptionVersion, 'human-v2');
  assert.equal(update.prepared.body, expected);
  f.provider.live.pr.draft = false;
  await assert.rejects(f.pr.publishPrDescription(f.store, update.input, update.host), {
    code: 'EVIDENCE', message: /belongs to another PR or source/,
  });
  assert.equal(f.provider.attempts, 1, 'Promotion is a different provider state, even if body and version match');
  f.provider.live.pr.draft = true;
  const expectedPlan = await fs.readFile(path.join(f.repo, planPath), 'utf8');
  const published = await f.pr.publishPrDescription(f.store, update.input, update.host);
  assert.equal(published.operation.status, 'succeeded');
  assert.equal(f.provider.live.body, expected);
  assert.equal(f.provider.attempts, 2);

  const retry = await report({ ...blockedAttempt, reason: 'Access is still unavailable after retry.' },
    { status: 'NotNeeded' });
  const racedUpdate = await f.prepare('pr-update', { runtimeReportId: retry.id });
  const beforePromotion = structuredClone(f.provider.live);
  assert.notEqual(racedUpdate.input.body, beforePromotion.body);
  const legacyHost = { ...racedUpdate.host, adapterContract: { ...racedUpdate.host.adapterContract } };
  delete legacyHost.adapterContract.supportsAtomicPrDescriptionDraft;
  const readsBeforeRace = f.provider.reads;
  await assert.rejects(f.pr.publishPrDescription(f.store, racedUpdate.input, legacyHost), {
    code: 'ADAPTER', message: /atomic provider condition on the exact PR draft state/,
  });
  assert.equal(f.provider.attempts, 2, 'An adapter with no draft-state guarantee cannot dispatch');
  assert.equal((await f.store.records(f.workItemId))
    .find(record => record.id === racedUpdate.operation.id).dispatchBound, false);
  f.provider.promoteBeforeWrite = true;
  const conflict = await f.pr.publishPrDescription(f.store, racedUpdate.input, racedUpdate.host);
  assert.equal(f.provider.reads, readsBeforeRace + 1, 'Only the capable adapter reads; no read can replace its CAS');
  assert.equal(f.provider.writes.length, 2, 'Promotion alone must make the conditional description update a no-op');
  assert.deepEqual(f.provider.live, { ...beforePromotion, pr: { ...beforePromotion.pr, draft: false } });
  assert.equal(conflict.action, 'stale');
  assert.equal(conflict.operation.status, 'failed');
  assert.equal(conflict.operation.resultProof.status, 'failed');
  const racedIntent = (await f.store.records(f.workItemId)).find(record => record.id === racedUpdate.intent.id);
  assert.equal(racedIntent.status, racedUpdate.intent.status, 'The stale update cannot receive publication credit');

  f.identity.draft = false;
  await f.observe();
  await report(blockedAttempt, { status: 'Passed', resolves: peerFailure.unresolvedCleanupReportId }, 'peer');
  await assert.rejects(f.prepare('pr-update', { runtimeReportId: latest.id }), { code: 'EVIDENCE' });
  const preserved = await f.prepare('pr-update');
  assert.equal(preserved.intent.runtimeReportId, undefined);
  assert.equal(preserved.prepared.body, expected);
  const forged = expected.replace('The residue could not be inspected.', 'Testing passed.');
  assert.notEqual(forged, expected);
  await assert.rejects(f.pr.publishPrDescription(f.store, {
    ...preserved.input, body: forged,
  }, preserved.host), { code: 'EVIDENCE' });
  f.provider.live.body = forged;
  await assert.rejects(f.pr.publishPrDescription(f.store, preserved.input, preserved.host),
    { code: 'STALE' });
  f.provider.live.body = expected;
  assert.equal((await f.pr.publishPrDescription(f.store, preserved.input, preserved.host))
    .operation.status, 'succeeded');
  await f.observe();
  const removed = await f.prepare('pr-update', { removeRuntimeSection: true });
  assert.equal(removed.intent.runtimeReportId, undefined);
  assert.equal(removed.prepared.binding.previousDescriptionDigest, digest(expected));
  assert.equal(removed.prepared.body, expected.slice(latest.block.length + 2));
  assert.equal((await f.pr.publishPrDescription(f.store, removed.input, removed.host))
    .operation.status, 'succeeded');
  assert.equal(f.provider.live.body, removed.prepared.body);
  assert.equal(f.provider.attempts, 5);
  await f.preserve(expectedPlan);

  const renewedPeer = await report(blockedAttempt, peerCleanupDenied, 'peer');
  const uncertainPeer = await report(blockedAttempt, {
    status: 'Unverified', reason: 'Removal of the separate peer retry resource could not be confirmed.',
  }, 'peer');
  const latestPeer = await report(blockedAttempt, {
    status: 'Failed', reason: 'Teardown failed for a third isolated peer resource.',
  }, 'peer');
  const ownRef = latest.unresolvedCleanupReportId;
  const peerRef = latestPeer.unresolvedCleanupReportId;
  const ownCleanup = [
    { status: 'Failed', reportId: first.unresolvedCleanupReportId },
    { status: 'Unverified', reportId: superseding.unresolvedCleanupReportId },
    { status: 'Unverified', reportId: ownRef },
  ].map(entry => ({ repositoryId: 'primary', ...entry }));
  const peerCleanup = [
    { status: 'Failed', reportId: renewedPeer.unresolvedCleanupReportId },
    { status: 'Unverified', reportId: uncertainPeer.unresolvedCleanupReportId },
    { status: 'Failed', reportId: peerRef },
  ].map(entry => ({ repositoryId: 'peer', ...entry }));
  const unresolved = [...ownCleanup, ...peerCleanup];
  assert.ok(unresolved.every(({ reportId }) => reportId));
  assert.equal(new Set(unresolved.map(({ reportId }) => reportId)).size, 6);
  const cleanupDigest = entries => digest([...entries].sort((a, b) =>
    a.repositoryId.localeCompare(b.repositoryId, 'en') || a.reportId.localeCompare(b.reportId, 'en')));
  f.identity.draft = f.provider.live.pr.draft = true;
  await f.runGit('commit', '--allow-empty', '-qm', 'New SHA with the same source files');
  f.identity.sourceRevision = await f.runGit('rev-parse', 'HEAD');
  await assert.rejects(f.prepare('pr-update', { runtimeReportId: latest.id }),
    { code: 'STALE' });
  await startup(false);
  await orient(f);
  const { cycle: interactiveCycle } = await f.validation.startCycle(f.store, {
    workItemId: f.workItemId, sessionId: f.sessionId,
    configDigest: cycle.configDigest, cause: 'Credit opt-out with outstanding cleanup in both members',
  });
  assert.notEqual(interactiveCycle.id, cycle.id);
  assert.notEqual(interactiveCycle.automaticReview, true);
  f.provider.live = null;
  const providerAttempts = f.provider.attempts;
  const interactiveBody = 'Purpose: continue interactively without claiming a new runtime result.';
  async function describeDraft(body) {
    const { result, exitCode } = await f.runCli(['pr', 'description-prepare',
      '--work-item', f.workItemId, '--session', f.sessionId, '--home', f.home, '--cwd', f.repo], {
      stdin: Readable.from([JSON.stringify({
        repositoryId: 'primary', sourceRevision: f.identity.sourceRevision, class: 'pr-create', draft: true, body,
      })]),
    }, { createStore: () => f.store });
    assert.equal(exitCode, 0);
    return result;
  }
  function assertCleanup(body, repositoryId, status, reference) {
    assert.ok(body.split(/\r?\n/u).some(line =>
      line.includes(`\`${repositoryId}\``) && line.includes(status) && line.includes(`\`${reference}\``)),
    `Interactive draft must disclose ${repositoryId}'s ${status} cleanup and exact reference ${reference}`);
  }

  const described = await describeDraft(interactiveBody);
  assertCleanup(described.body, 'peer', 'Failed', peerRef);
  assertCleanup(described.body, 'primary', 'Unverified', ownRef);
  assert.match(described.body, /^- 2 more; .*retained runtime reports\.$/mu,
    'The third outstanding teardown for each owner must count even when its reference is not displayed');
  const listedPeers = described.body.match(/^- `peer`: .*$/gmu);
  assert.equal(listedPeers?.length, 2);
  assert.ok(listedPeers[0].includes(`\`${peerRef}\``), 'Show the current peer reference first');
  assert.ok(described.body.includes(`Complete cleanup digest: \`${cleanupDigest(unresolved)}\``),
    'Bind each retained owner, status and reference exactly once, including omitted entries');
  assert.ok(described.body.includes(interactiveBody));
  assert.ok(!described.body.includes(peerCleanupDenied.reason), 'Peer diagnostics remain private');
  assert.doesNotMatch(described.body, /^\*\*Runtime testing:/mu);
  await assert.rejects(f.prepare('pr-create', { body: interactiveBody, consent: false }), { code: 'AUTHORITY' });
  async function prepareReuse(body = interactiveBody) {
    await grant(f, 'pr-publication', f.effectFor('pr-create', await describeDraft(body)), { prepared: true });
    return f.pr.preparePr(f.store, {
      workItemId: f.workItemId, sessionId: f.sessionId, ...f.identity, class: 'pr-create',
      remoteSourceRevision: f.identity.sourceRevision, description: { body }, matches: f.search(),
    });
  }
  await t.test('unrecorded interactive draft reuse cannot credit a verified body with stale cleanup', async () => {
    f.provider.live = {
      pr: { ...f.identity, prId: 'preexisting-B', state: 'active' },
      body: interactiveBody, descriptionVersion: 'preexisting-v1',
    };
    try {
      await f.observe({ includeDescription: true });
      const result = await prepareReuse();
      assert.equal(result.action, 'require-description-update');
      assert.equal(result.prId, 'preexisting-B');
      await assert.rejects(f.prepare('pr-update', { consent: false }), { code: 'AUTHORITY' });
      assert.equal(f.provider.attempts, providerAttempts);
    } finally {
      f.provider.live.pr.state = 'closed';
      await f.observe();
      f.provider.live = null;
    }
  });

  const barePublication = {
    workItemId: f.workItemId, sessionId: f.sessionId, ...f.identity,
    remoteSourceRevision: f.identity.sourceRevision, matches: [],
  };
  const bareAction = { class: 'pr-create', ...f.destination, draft: true,
    sourceRevision: f.identity.sourceRevision, targetRevision: f.identity.targetRevision };
  const bareEffect = f.effectFor('pr-create', { binding: {} });
  delete bareEffect.publicationAction;
  delete bareEffect.sourceRevision;
  await grant(f, 'pr-publication', bareEffect, { prepared: true });
  const missingCleanup = error => error.code === 'EVIDENCE' && /cleanup/iu.test(error.message);
  await assert.rejects(f.pr.preparePr(f.store, barePublication), missingCleanup);
  await assert.rejects(f.operations.prepareOperation(f.store, operationInput(bareAction, {
    cwd: f.repo, toolName: 'fixture_legacy_pr_create', toolArgs: {},
  })), missingCleanup);

  const exact = await f.prepare('pr-create', { body: interactiveBody });
  assert.equal(exact.prepared.body, described.body);
  async function resolveCleanup(repositoryId, resolves) {
    const { result, exitCode } = await f.runCli(['pr', 'runtime-report', '--work-item', f.workItemId,
      '--session', f.sessionId, '--home', f.home, '--cwd', f.repo], {
      stdin: Readable.from([JSON.stringify({ repositoryId, cleanup: { status: 'Passed', resolves } })]),
    }, { createStore: () => f.store });
    assert.equal(exitCode, 0);
    assert.equal(result.unresolvedCleanupReportId, undefined);
  }
  const readBeforeResolution = exact.host.read;
  exact.host.read = async () => {
    const observed = await readBeforeResolution();
    await resolveCleanup('peer', peerRef);
    return observed;
  };
  const staleCleanup = error => error.code === 'STALE' && /cleanup/iu.test(error.message);
  await assert.rejects(f.pr.publishPrDescription(f.store, exact.input, exact.host), staleCleanup);
  const { invocation, adapterContract, hostCallId } = exact.host;
  await assert.rejects(f.operations.prepareOperation(f.store, operationInput(exact.action, {
    cwd: invocation.cwd, toolName: invocation.toolName, toolArgs: invocation.toolArgs,
  })), staleCleanup);
  await assert.rejects(f.operations.markDispatching(f.store, f.workItemId, exact.operation.id), staleCleanup);
  await assert.rejects(f.operations.claimOperationDispatch(f.store, {
    workItemId: f.workItemId, operationId: exact.operation.id, invocation, adapterContract, hostCallId,
  }), staleCleanup);
  assert.equal(f.provider.attempts, providerAttempts, 'An authorized but stale body must not reach the provider');
  await assert.rejects(f.prepare('pr-create', { body: interactiveBody, consent: false }), { code: 'AUTHORITY' });
  const refreshed = await f.prepare('pr-create', { body: interactiveBody });
  assertCleanup(refreshed.prepared.body, 'primary', 'Unverified', ownRef);
  for (const { reportId } of peerCleanup) assert.ok(!refreshed.prepared.body.includes(reportId));
  assert.match(refreshed.prepared.body, /^- 1 more; .*retained runtime reports\.$/mu);
  assert.ok(refreshed.prepared.body.includes(`Complete cleanup digest: \`${cleanupDigest(ownCleanup)}\``),
    "Resolving the peer chain does not change any of the publishing member's obligations");
  assert.notEqual(refreshed.prepared.binding.descriptionDigest, described.binding.descriptionDigest);
  assert.equal((await f.pr.publishPrDescription(f.store, refreshed.input, refreshed.host))
    .operation.status, 'succeeded');
  assert.equal(f.provider.attempts, providerAttempts + 1);
  assert.equal(f.provider.live.body, refreshed.prepared.body);

  await t.test('recorded interactive draft reuse requires provider verification of the current cleanup body', async () => {
    await f.observe();
    const result = await prepareReuse();
    assert.equal(result.action, 'require-description-update');
    assert.equal(result.prId, f.provider.live.pr.prId);
  });
  await f.observe({ includeDescription: true });
  assert.equal((await prepareReuse()).action, 'reuse');
  await resolveCleanup('primary', ownRef);
  const ordinaryBody = 'Ordinary interactive description.';
  const ordinary = await describeDraft(ordinaryBody);
  assert.equal(ordinary.body, f.coverage.replaceCoverageSection(ordinaryBody,
    f.coverage.readCoverageSection(ordinary.body)));
  await f.observe();
  assert.equal((await prepareReuse(ordinaryBody)).action, 'reuse');
  await f.preserve();
});
