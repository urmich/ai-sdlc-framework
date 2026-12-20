export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["src/artifacts.mjs"]}],
  "groups": [
    {"root": "T-45 managed status synchronization preserves escaped definitions and specification identity", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-45 multiple Test Plans combine and synchronize without changing legacy identity", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []}
  ],
  "plannedCases": [
    {"id": "T-45", "selectors": [
      {"name": "T-45 managed status synchronization preserves escaped definitions and specification identity", "parents": []},
      {"name": "T-45 multiple Test Plans combine and synchronize without changing legacy identity", "parents": []}
    ]}
  ]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { artifact, coding, fixture, grant, captureUserInput,
  recordFixtureTest as recordTest } from './helpers.mjs';
import {
  artifactPath,
  currentTestSpecification,
  registerArtifact,
  resolveTestSpecification,
  snapshots,
  synchronizeTestPlan,
  testSpecificationDigest,
} from '../src/artifacts.mjs';
import { check } from '../src/checks.mjs';
import { applyDecision, prepareDecision } from '../src/decisions.mjs';
import { currentCycle } from '../src/authority.mjs';
import { resume, status } from '../src/recovery.mjs';
import { recordReadiness, startCycle } from '../src/validation.mjs';
import { evaluateReadiness, normalizeExecutionReport,
  validationInventoryDigest } from '../src/validation-readiness.mjs';
import { validateManifest } from '../src/schemas.mjs';
import { byteSize, digest, LIMITS } from '../src/core.mjs';
import { formatEvents, parseEvents } from '../src/audit.mjs';
import { pathToFileURL } from 'node:url';
import { retainTestEvidence, readTestEvidence } from '../src/validation-evidence.mjs';
import { readValidationObject } from '../src/validation-catalog.mjs';

const execute = promisify(execFile);

test('T-PRD045 canonical relocation preserves IDs, snapshot bytes and original approval locators', async t => {
  const f = await fixture(t);
  const migrated = [];
  for (const [artifactId, prefix, requirementId, testId] of [
    ['core-framework', 'docs', 'FR-901', 'T-core'],
    ['github-integration', 'docs/github-integration', 'FR-902', 'T-feature'],
  ]) for (const [role, contents] of [
    ['requirements', requirement(requirementId, `${artifactId} preserves history`)],
    ['test-plan', plan(testId, requirementId, 'actual unit assertion preserves state')],
    ['technical-design', '# Design\nUse [Requirements](requirements.md) and [Test Plan](test-plan.md).\n'],
  ]) {
    const original = await document(f.repo, `${prefix}/${role}.md`, contents);
    await registerArtifact(f.store, { workItemId: f.workItemId, role,
      repositoryId: 'primary', artifactId, path: original });
    migrated.push({ role, artifactId, original,
      current: `docs/sdlc/${artifactId}/${role}.md` });
  }
  const approvals = [];
  const phases = ['requirements', 'test-design', 'technical-design', 'coding'];
  for (let index = 0; index < 3; index++) approvals.push(await grant(f, 'approval', {
    transition: { from: phases[index], to: phases[index + 1] },
  }, { prepared: true }));
  const originalDecisions = new Map(await Promise.all(approvals.map(async approval =>
    [approval.event.id, await fs.readFile(f.store.recordPath(f.workItemId, approval.event.id))])));
  const approvedSnapshots = approvals.flatMap(approval => structuredClone(approval.event.snapshots));
  assert.deepEqual(new Set(approvedSnapshots.map(item => item.role)),
    new Set(['requirements', 'test-plan', 'technical-design']));
  const originalSnapshotBytes = new Map(await Promise.all(approvedSnapshots.map(async snapshot =>
    [snapshot.digest, await fs.readFile(path.join(f.store.workPath(f.workItemId), 'snapshots', snapshot.digest))])));

  const selector = await document(f.repo, 'test/T-core.mjs',
    'import assert from "node:assert/strict"; assert.equal(2+2,4); console.log(JSON.stringify({case:"T-core",result:"actual child assertion passed"}));\n');
  const { cycle } = await startCycle(f.store, { workItemId: f.workItemId,
    configDigest: digest('migration-configuration'), cause: 'before relocation' });
  const definition = cycle.tests.find(item => item.id === 'T-core');
  const specification = { schemaVersion: 1, profile: 'canonical-relocation',
    cases: [{
      id: definition.id, conditions: ['AC-901.1'], expectedDigest: digest(definition.expected),
      executionId: 'original-child', mode: definition.mode, owner: definition.owner,
      location: definition.location, checkpoint: definition.checkpoint,
      assertions: [{ id: 'preserved-state', selector: {
        implementation: selector, commandDigest: digest([process.execPath, path.join(f.repo, selector)]),
      } }],
    }] };
  const context = {
    candidateDigest: cycle.candidateDigest, testSpecDigest: cycle.testSpecDigest,
    configDigest: cycle.configDigest, inventoryDigest: validationInventoryDigest(specification),
    sources: cycle.sources, profile: specification.profile,
    environment: definition.environment, location: definition.location,
    mode: definition.mode, owner: definition.owner,
    native: { kind: 'fixture', platform: process.platform, architecture: process.arch,
      image: 'owned-node-process', toolchain: { node: process.version } },
    producer: { provider: 'fixture', connection: 'owned-node-host', scopeRef: f.workItemId,
      definitionRef: selector, executionRef: cycle.id, attemptKind: 'known', attemptRef: '1' },
    attemptCapability: 'distinct', jobRef: 'original-child', artifacts: [],
  };
  const startedAt = new Date(f.clock.now()).toISOString();
  const started = performance.now();
  const execution = await execute(process.execPath, [path.join(f.repo, selector)], { cwd: f.repo });
  const durationMs = performance.now() - started;
  f.clock.advance(Math.max(1, Math.ceil(durationMs)));
  const finishedAt = new Date(f.clock.now()).toISOString();
  assert.deepEqual(JSON.parse(execution.stdout),
    { case: definition.id, result: 'actual child assertion passed' });
  const facts = { verifierId: 'owned-node-process-v1', reportDigest: digest(Buffer.from(execution.stdout)),
    context: structuredClone(context), sourceTime: finishedAt, sourceSequence: 1 };
  const normalized = normalizeExecutionReport(execution.stdout, context, {
    id: facts.verifierId,
    normalize: output => ({
      schemaVersion: 1, kind: 'test-execution', context,
      startedAt, finishedAt, observedAt: finishedAt, sequence: 1, complete: true, exitCode: 0,
      results: [{
        testId: output.case, assertionId: 'preserved-state',
        selector: specification.cases[0].assertions[0].selector,
        status: 'Passed', expectedMet: true, expectedDigest: digest(definition.expected),
        checkpoint: definition.checkpoint, observedAt: finishedAt, sourceSequence: 1,
        durationMs, exitCode: 0,
      }],
    }),
    verify: input => input.reportDigest === facts.reportDigest ? facts : null,
  });
  const evaluation = evaluateReadiness(specification, [normalized], {
    profile: specification.profile, executions: [{ id: 'original-child', context }],
    now: finishedAt, policy: { maxAgeMs: null, revisionPolicy: 'content',
      verifierIds: [facts.verifierId] }, barriers: [],
  });
  const report = path.join(f.root, 'original-execution.json');
  await fs.writeFile(report, execution.stdout);
  const retained = await retainTestEvidence(f.store, {
    workItemId: f.workItemId, evidenceRef: pathToFileURL(report).href,
  });
  const retainedPath = path.join(f.store.workPath(f.workItemId),
    'validation', 'objects', `${retained.ref.sha256}.json`);
  const retainedBytes = await fs.readFile(retainedPath);
  const recorded = (await recordReadiness(f.store, { workItemId: f.workItemId,
    cycleId: cycle.id, evaluation })).evidence[0];
  assert.equal((await readTestEvidence(f.store, {
    workItemId: f.workItemId, cycleId: cycle.id, testId: 'T-core',
  })).status, 'Passed');
  const oldSpecification = (await resolveTestSpecification(f.store, f.workItemId)).digest;
  const oldLocators = structuredClone((await f.store.manifest(f.workItemId)).manifest.artifacts);
  for (const item of migrated) {
    const oldPath = path.join(f.repo, item.original);
    const newPath = path.join(f.repo, item.current);
    const bytes = await fs.readFile(oldPath);
    await fs.mkdir(path.dirname(newPath), { recursive: true });
    await fs.rename(oldPath, newPath);
    assert.deepEqual(await fs.readFile(newPath), bytes);
    await registerArtifact(f.store, { workItemId: f.workItemId, role: item.role,
      repositoryId: 'primary', artifactId: item.artifactId, path: item.current });
    await assert.rejects(fs.stat(oldPath), { code: 'ENOENT' });
  }
  for (const locator of oldLocators) {
    await assert.rejects(artifactPath(f.store, f.workItemId, locator,
      (await f.store.manifest(f.workItemId)).metadata).then(file => fs.readFile(file)), { code: 'ENOENT' });
  }
  const changedPlan = path.join(f.repo, 'docs/sdlc/core-framework/test-plan.md');
  const priorPlan = await fs.readFile(changedPlan, 'utf8');
  await fs.writeFile(changedPlan, priorPlan.replace('actual unit assertion preserves state',
    'actual unit assertion preserves state [guide](../../usage/README.md)'));
  await document(f.repo, 'docs/usage/README.md', '# Canonical migration guide\n');
  assert.notEqual((await resolveTestSpecification(f.store, f.workItemId)).digest, oldSpecification);
  const replacement = await startCycle(f.store, { workItemId: f.workItemId,
    configDigest: digest('migration-configuration'), cause: 'link/specification relocation' });
  assert.equal(replacement.reset, true);
  assert.notEqual(replacement.cycle.id, cycle.id);
  assert.equal((await readTestEvidence(f.store, { workItemId: f.workItemId,
    cycleId: replacement.cycle.id, testId: 'T-core' })).status, 'NotRun');
  const historical = await readTestEvidence(f.store, {
    workItemId: f.workItemId, cycleId: cycle.id, testId: 'T-core',
  });
  assert.equal(historical.historicalOnly, true);
  assert.equal(historical.status, 'NotRun');
  assert.ok(historical.observations.some(item => item.id === recorded.id && item.status === 'Passed'));
  assert.deepEqual(await fs.readFile(retainedPath), retainedBytes);
  assert.ok(await readValidationObject(f.store, f.workItemId, retained.ref));
  for (const [id, bytes] of originalDecisions) {
    assert.deepEqual(await fs.readFile(f.store.recordPath(f.workItemId, id)), bytes);
  }
  for (const [hash, bytes] of originalSnapshotBytes) {
    const current = await fs.readFile(path.join(f.store.workPath(f.workItemId), 'snapshots', hash));
    assert.deepEqual(current, bytes);
    assert.equal(digest(current), hash);
  }
  assert.equal((await f.store.manifest(f.workItemId)).manifest.artifacts.length, 6);
});

async function member(f, repositoryId) {
  const root = path.join(f.root, `repository ${repositoryId}`);
  await fs.mkdir(root);
  await execute('git', ['init', '-q', '-b', `feature/${repositoryId}`], { cwd: root });
  await f.store.bindMember({
    workItemId: f.workItemId,
    repositoryId,
    cwd: root,
    sessionId: `session-${repositoryId}`,
  });
  return root;
}

async function document(root, relative, contents) {
  const file = path.join(root, relative);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, contents);
  return relative;
}

function requirement(id, outcome) {
  return `# Requirements\n#### ${id} - ${outcome}\n**Definition of Done**\n- AC-${id.slice(3)}.1: ${outcome} is observable.\n`;
}

function plan(testId, requirementId, expected) {
  return `# Test Plan
| ID | Requirements | Conditions | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ${testId} | ${requirementId} | AC-${requirementId.slice(3)}.1 | local | unit | pre-review | Automated | agent | local | ${expected} | test/${testId}.mjs | NotRun |
`;
}

test('T-45 managed status synchronization preserves escaped definitions and specification identity', async t => {
  const f = await coding(await fixture(t));
  const original = plan('T-escaped', 'FR-001',
    String.raw`Original \| replacement bytes at C:\fixture remain unchanged`)
    .replace('test/T-escaped.mjs', String.raw`test/owned.mjs#before\|after\\suffix`)
    .replace('| T-escaped |', '| `T-escaped` |') +
    '| T-ordinary | FR-001 | AC-001.1 | local | unit | pre-review | Automated | agent | local | Ordinary definitions remain unchanged | test/ordinary.mjs | NotRun |\n';
  const alternate = [
    '# Another table layout',
    '| Property | Status |',
    '| --- | --- |',
    '| build | unchanged |',
    '',
    '  | `ID` | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Implementation | `Status` | Observe or assert | Evidence |',
    '  | :--- | ---: | :---: | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    String.raw`  | T-alternate | local | unit | pre-review | Automated | agent | local | FR-001; AC-001.1 | test/alternate.mjs#left\|right | NotRun | Preserve \| and \\\| with \\ and \q | authored\|evidence |`,
    '',
  ].join('\r\n');
  await artifact(f, 'test-plan', original);
  await document(f.repo, 'docs/test-plan-alternate.md', alternate);
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'test-plan',
    repositoryId: 'primary', artifactId: 'alternate', path: 'docs/test-plan-alternate.md' });
  const before = await resolveTestSpecification(f.store, f.workItemId);
  assert.deepEqual(before.tests.find(test => test.id === 'T-escaped'), {
    id: 'T-escaped', environment: 'local', level: 'unit', checkpoint: 'pre-review',
    mode: 'automated', owner: 'agent', location: 'local',
    expected: String.raw`Original | replacement bytes at C:\fixture remain unchanged`,
    implementation: String.raw`test/owned.mjs#before|after\\suffix`,
  });
  assert.deepEqual((await resolveTestSpecification(f.store, f.workItemId, before.tests)).tests,
    before.tests);
  const { cycle } = await startCycle(f.store, { workItemId: f.workItemId,
    configDigest: digest('escaped-definitions-v1'), cause: 'RUN-02 regression' });
  assert.deepEqual(cycle.tests, before.tests);
  assert.equal(cycle.testSpecDigest, before.digest);
  for (const [testId, status] of [['T-escaped', 'Passed'], ['T-alternate', 'Failed']]) {
    await recordTest(f.store, { workItemId: f.workItemId, cycleId: cycle.id,
      testId, status, expectedMet: status === 'Passed',
      evidenceRef: `fixture:${testId}`, owner: 'agent', host: 'local' });
  }
  const projected = original.replace(
    String.raw`test/owned.mjs#before\|after\\suffix | NotRun |`,
    String.raw`test/owned.mjs#before\|after\\suffix | Passed |`);
  const alternateProjected = alternate.replace(
    String.raw`test/alternate.mjs#left\|right | NotRun |`,
    String.raw`test/alternate.mjs#left\|right | Failed |`);
  assert.equal(await fs.readFile(path.join(f.repo, 'docs/test-plan.md'), 'utf8'), projected);
  assert.equal(await fs.readFile(path.join(f.repo, 'docs/test-plan-alternate.md'), 'utf8'),
    alternateProjected);
  assert.equal(testSpecificationDigest(projected), testSpecificationDigest(original));
  assert.equal(testSpecificationDigest(alternateProjected), testSpecificationDigest(alternate));
  const after = await resolveTestSpecification(f.store, f.workItemId, before.tests);
  assert.deepEqual(after.tests, before.tests);
  assert.equal(after.digest, before.digest);
  assert.deepEqual(await synchronizeTestPlan(f.store, f.workItemId),
    { synchronized: true, changed: false });
  assert.deepEqual((await readTestEvidence(f.store, { workItemId: f.workItemId,
    cycleId: cycle.id, testId: 'T-escaped' })).status, 'Passed');
  assert.equal((await readTestEvidence(f.store, { workItemId: f.workItemId,
    cycleId: cycle.id, testId: 'T-alternate' })).status, 'Failed');
});

test('T-45 same-role artifacts are retained and replaced per repository', async t => {
  assert.doesNotThrow(() => validateManifest({
    schemaVersion: 1,
    revision: 0,
    workItemId: 'wi-legacy',
    coordinatorId: 'primary',
    repositoryIds: ['primary'],
    artifacts: [{
      role: 'requirements',
      kind: 'external-file',
      locatorId: 'locator-requirements',
      digest: 'a'.repeat(64),
    }],
    historyStartsAt: null,
  }));
  const f = await fixture(t);
  const beta = await member(f, 'beta');
  const gamma = await member(f, 'gamma');
  const registrations = [
    ['primary', f.repo, 'FR-101'],
    ['beta', beta, 'FR-102'],
    ['gamma', gamma, 'FR-103'],
  ];
  for (const [repositoryId, root, requirementId] of registrations) {
    const relative = await document(root, 'docs/requirements.md',
      requirement(requirementId, `${repositoryId} outcome`));
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'requirements',
      repositoryId,
      path: relative,
    });
  }

  let manifest = (await f.store.manifest(f.workItemId)).manifest;
  assert.deepEqual(manifest.artifacts.map(locator =>
    [locator.role, locator.repositoryId, locator.path]), [
    ['requirements', 'beta', 'docs/requirements.md'],
    ['requirements', 'gamma', 'docs/requirements.md'],
    ['requirements', 'primary', 'docs/requirements.md'],
  ]);
  assert.equal((await snapshots(f.store, f.workItemId, ['requirements'])).length, 3);
  for (const [artifactId, requirementId] of [
    ['api', 'FR-104'],
    ['security', 'FR-105'],
  ]) {
    await document(f.repo, `docs/requirements-${artifactId}.md`,
      requirement(requirementId, `${artifactId} requirements`));
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'requirements',
      repositoryId: 'primary',
      artifactId,
      path: `docs/requirements-${artifactId}.md`,
    });
  }
  assert.equal((await snapshots(f.store, f.workItemId, ['requirements'])).length, 5);
  assert.equal((await check(f.store, f.workItemId, 'artifacts')).exitCode, 0);
  await document(f.repo, 'docs/requirements-api-v2.md',
    requirement('FR-104', 'api replacement'));
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    artifactId: 'api',
    path: 'docs/requirements-api-v2.md',
  });
  manifest = (await f.store.manifest(f.workItemId)).manifest;
  assert.equal(manifest.artifacts.find(locator =>
    locator.repositoryId === 'primary' &&
    locator.artifactId === 'api').path, 'docs/requirements-api-v2.md');
  assert.equal(manifest.artifacts.find(locator =>
    locator.repositoryId === 'primary' &&
    locator.artifactId === 'security').path,
  'docs/requirements-security.md');

  const replacement = await document(beta, 'docs/requirements-v2.md',
    requirement('FR-102', 'beta replacement'));
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'beta',
    path: replacement,
  });
  manifest = (await f.store.manifest(f.workItemId)).manifest;
  assert.equal(manifest.artifacts.find(locator =>
    locator.repositoryId === 'beta').path, replacement);
  assert.equal(manifest.artifacts.find(locator =>
    locator.repositoryId === 'primary' && !locator.artifactId).path,
  'docs/requirements.md');
  assert.equal(manifest.artifacts.find(locator =>
    locator.repositoryId === 'gamma').path, 'docs/requirements.md');

  const beforeDuplicate = structuredClone(manifest.artifacts);
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'beta',
    path: replacement,
  });
  assert.deepEqual((await f.store.manifest(f.workItemId)).manifest.artifacts,
    beforeDuplicate);
  await assert.rejects(registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'test-plan',
    repositoryId: 'beta',
    artifactId: 'duplicate-path',
    path: replacement,
  }), { code: 'ARTIFACT' });

  const currentStatus = await status(f.store, f.workItemId);
  assert.equal(currentStatus.artifacts.filter(locator =>
    locator.role === 'requirements').length, 5);
  assert.ok(currentStatus.artifacts.every(locator => locator.repositoryId));
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'gamma',
    artifactId: 'planned',
    path: 'docs/requirements-planned.md',
    planned: true,
  });
  const resumed = await resume(f.store, {
    cwd: f.repo,
    sessionId: f.sessionId,
    workItemId: f.workItemId,
  });
  assert.equal(resumed.artifacts.filter(locator =>
    locator.role === 'requirements').length, 6);
  assert.ok(resumed.artifacts.some(locator =>
    locator.repositoryId === 'gamma' &&
    locator.artifactId === 'planned' &&
    locator.state === 'pending' &&
    locator.planned === true));
  assert.equal(new Set(resumed.artifacts.map(locator =>
    locator.repositoryId)).size, 3);
});

test('T-45 approvals snapshot every repository artifact and external rebinding', async t => {
  const f = await fixture(t);
  const beta = await member(f, 'beta');
  await document(f.repo, 'docs/requirements.md',
    requirement('FR-201', 'primary approval'));
  await document(beta, 'docs/requirements.md',
    requirement('FR-202', 'beta approval'));
  for (const [repositoryId, root] of [['primary', f.repo], ['beta', beta]]) {
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'requirements',
      repositoryId,
      path: path.relative(root, path.join(root, 'docs/requirements.md')),
    });
  }
  await document(f.repo, 'docs/requirements-domain.md',
    requirement('FR-204', 'primary domain approval'));
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    artifactId: 'domain',
    path: 'docs/requirements-domain.md',
  });
  const pending = await prepareDecision(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    kind: 'approval',
    effect: { transition: { from: 'requirements', to: 'test-design' } },
  });
  assert.equal(pending.snapshots.length, 3);
  assert.deepEqual(pending.snapshots.map(snapshot => snapshot.locator).sort(),
    ['beta:docs/requirements.md', 'primary:docs/requirements.md',
      'primary:domain:docs/requirements-domain.md']);

  await fs.writeFile(path.join(beta, 'docs/requirements.md'),
    requirement('FR-202', 'changed beta approval'));
  const receipt = await captureUserInput(f.store, {
    sessionId: f.sessionId,
    source: 'userPromptSubmitted',
    input: 'Approve the multi-repository Requirements.',
  });
  await assert.rejects(applyDecision(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    decisionId: pending.id,
    receiptId: receipt.id,
    input: 'Approve the multi-repository Requirements.',
  }), { code: 'STALE' });

  const externalOne = path.join(f.root, 'external one.md');
  const externalTwo = path.join(f.root, 'external two.md');
  await fs.writeFile(externalOne, requirement('FR-203', 'external approval'));
  await fs.writeFile(externalTwo, requirement('FR-203', 'external approval'));
  const permissionOne = await grant(f, 'permission', {
    grant: 'artifact-location',
    target: externalOne,
  });
  const permissionTwo = await grant(f, 'permission', {
    grant: 'artifact-location',
    target: externalTwo,
  });
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    externalPath: externalOne,
    authorizationId: permissionOne.event.id,
  });
  const externalPending = await prepareDecision(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    id: 'decision-external-rebind',
    kind: 'approval',
    effect: { transition: { from: 'requirements', to: 'test-design' } },
  });
  await assert.rejects(registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    externalPath: externalTwo,
    authorizationId: permissionTwo.event.id,
  }, {
    fault: async stage => {
      if (stage === 'before-manifest') throw new Error('interrupted external replacement');
    },
  }), /interrupted external replacement/u);
  const beforeReplacement = await f.store.manifest(f.workItemId);
  const primaryExternal = beforeReplacement.manifest.artifacts.find(locator =>
    locator.role === 'requirements' &&
    locator.repositoryId === 'primary' &&
    locator.kind === 'external-file');
  assert.equal(await artifactPath(f.store, f.workItemId, primaryExternal,
    beforeReplacement.metadata), externalOne);
  assert.equal((await f.store.records(f.workItemId))
    .filter(record => record.type === 'locator').length, 1);
  await assert.rejects(registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    externalPath: externalTwo,
    authorizationId: permissionTwo.event.id,
  }, {
    fault: async stage => {
      if (stage === 'after-manifest') throw new Error('manifest committed before response');
    },
  }), /manifest committed before response/u);
  const committedReplacement = await f.store.manifest(f.workItemId);
  const committedExternal = committedReplacement.manifest.artifacts.find(locator =>
    locator.role === 'requirements' &&
    locator.repositoryId === 'primary' &&
    locator.kind === 'external-file');
  assert.equal(await artifactPath(f.store, f.workItemId, committedExternal,
    committedReplacement.metadata), externalTwo);
  assert.equal((await f.store.records(f.workItemId))
    .filter(record => record.type === 'locator').length, 2);
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    externalPath: externalTwo,
    authorizationId: permissionTwo.event.id,
  });
  assert.equal((await f.store.records(f.workItemId))
    .filter(record => record.type === 'locator').length, 1);
  const externalReceipt = await captureUserInput(f.store, {
    sessionId: f.sessionId,
    source: 'userPromptSubmitted',
    input: 'Approve the external Requirements binding.',
  });
  await assert.rejects(applyDecision(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    decisionId: externalPending.id,
    receiptId: externalReceipt.id,
    input: 'Approve the external Requirements binding.',
  }), { code: 'STALE' });

  const repoAB = await member(f, 'a-b');
  const repoA = await member(f, 'a');
  void repoAB;
  void repoA;
  const collisionOne = path.join(f.root, 'collision one.md');
  const collisionTwo = path.join(f.root, 'collision two.md');
  await fs.writeFile(collisionOne, '# Design one\n');
  await fs.writeFile(collisionTwo, '# Design two\n');
  const collisionPermissionOne = await grant(f, 'permission', {
    grant: 'artifact-location',
    target: collisionOne,
  });
  const collisionPermissionTwo = await grant(f, 'permission', {
    grant: 'artifact-location',
    target: collisionTwo,
  });
  const firstCollision = await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'technical-design',
    repositoryId: 'a-b',
    artifactId: 'c',
    externalPath: collisionOne,
    authorizationId: collisionPermissionOne.event.id,
  });
  const secondCollision = await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'technical-design',
    repositoryId: 'a',
    artifactId: 'b-c',
    externalPath: collisionTwo,
    authorizationId: collisionPermissionTwo.event.id,
  });
  assert.notEqual(firstCollision.locatorId, secondCollision.locatorId);
  const collisionManifest = await f.store.manifest(f.workItemId);
  assert.equal(await artifactPath(f.store, f.workItemId, firstCollision,
    collisionManifest.metadata), collisionOne);
  assert.equal(await artifactPath(f.store, f.workItemId, secondCollision,
    collisionManifest.metadata), collisionTwo);
});

test('T-45 multiple Test Plans combine and synchronize without changing legacy identity', async t => {
  const legacy = await coding(await fixture(t));
  const first = await startCycle(legacy.store, {
    workItemId: legacy.workItemId,
    configDigest: digest('legacy-v1'),
    cause: 'single-plan compatibility',
  });
  const legacyContents = await fs.readFile(path.join(legacy.repo,
    'docs/test-plan.md'), 'utf8');
  assert.equal(first.cycle.testSpecDigest, digest({
    tests: testSpecificationDigest(first.cycle.tests),
    plan: testSpecificationDigest(legacyContents),
  }));
  assert.equal(await currentTestSpecification(legacy.store, legacy.workItemId),
    first.cycle.testSpecDigest);
  assert.deepEqual((await snapshots(legacy.store, legacy.workItemId,
    ['requirements', 'test-plan', 'technical-design']))
    .map(snapshot => snapshot.role),
  ['requirements', 'test-plan', 'technical-design']);
  await recordTest(legacy.store, {
    workItemId: legacy.workItemId,
    cycleId: first.cycle.id,
    testId: 'T-unit',
    status: 'Passed',
    expectedMet: true,
    evidenceRef: 'fixture:legacy-unit',
    owner: 'agent',
    host: 'local',
  });
  const legacyBeta = await member(legacy, 'legacy-beta');
  await registerArtifact(legacy.store, {
    workItemId: legacy.workItemId,
    role: 'test-plan',
    repositoryId: 'legacy-beta',
    path: 'docs/test-plan.md',
    planned: true,
  });
  const pendingPlanResume = await resume(legacy.store, {
    cwd: legacy.repo,
    sessionId: legacy.sessionId,
    workItemId: legacy.workItemId,
  });
  assert.ok(pendingPlanResume.artifacts.some(item =>
    item.repositoryId === 'legacy-beta' &&
    item.role === 'test-plan' &&
    (item.digest === 'pending' || item.state === 'pending')));
  let pendingPlanState = await legacy.store.load(legacy.workItemId);
  assert.equal(currentCycle(pendingPlanState.records,
    pendingPlanState.checkpoint).id, first.cycle.id);
  assert.equal(currentCycle(pendingPlanState.records,
    pendingPlanState.checkpoint).assuranceInvalidated, true);
  await document(legacyBeta, 'docs/test-plan.md',
    plan('T-legacy-beta', 'FR-001', 'Secondary legacy behavior passes'));
  await registerArtifact(legacy.store, {
    workItemId: legacy.workItemId,
    role: 'test-plan',
    repositoryId: 'legacy-beta',
    path: 'docs/test-plan.md',
  });
  await resume(legacy.store, {
    cwd: legacy.repo,
    sessionId: legacy.sessionId,
    workItemId: legacy.workItemId,
  });
  const expandedLegacy = await legacy.store.load(legacy.workItemId);
  const expandedCycle = currentCycle(expandedLegacy.records,
    expandedLegacy.checkpoint);
  assert.notEqual(expandedCycle.id, first.cycle.id);
  assert.deepEqual(expandedCycle.tests.map(item => item.id).sort(),
    ['T-dev', 'T-integration', 'T-legacy-beta', 'T-staging', 'T-unit']);
  assert.equal(expandedCycle.results['T-unit'], undefined);

  const f = await fixture(t);
  const beta = await member(f, 'beta');
  for (const [repositoryId, root, requirementId] of [
    ['primary', f.repo, 'FR-301'],
    ['beta', beta, 'FR-302'],
  ]) {
    await document(root, 'docs/requirements.md',
      requirement(requirementId, `${repositoryId} combined plan`));
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'requirements',
      repositoryId,
      path: 'docs/requirements.md',
    });
  }
  await grant(f, 'approval', {
    transition: { from: 'requirements', to: 'test-design' },
  }, { prepared: true });
  await document(f.repo, 'docs/test-plan.md',
    plan('T-primary', 'FR-301', 'Primary behavior passes'));
  await document(beta, 'docs/test-plan.md',
    plan('T-beta', 'FR-302', 'Beta behavior passes'));
  for (const [repositoryId] of [['primary'], ['beta']]) {
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'test-plan',
      repositoryId,
      path: 'docs/test-plan.md',
    });
  }
  await document(f.repo, 'docs/test-plan-integration.md',
    plan('T-primary-integration', 'FR-301',
      'Primary integration behavior passes'));
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'test-plan',
    repositoryId: 'primary',
    artifactId: 'integration',
    path: 'docs/test-plan-integration.md',
  });
  assert.equal((await check(f.store, f.workItemId, 'artifacts')).exitCode, 0);
  const specification = await resolveTestSpecification(f.store, f.workItemId);
  assert.deepEqual(specification.tests.map(item => item.id).sort(),
    ['T-beta', 'T-primary', 'T-primary-integration']);
  assert.equal(specification.plans.length, 3);

  const testDesignPending = await prepareDecision(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    kind: 'approval',
    effect: { transition: { from: 'test-design', to: 'technical-design' } },
  });
  assert.equal(testDesignPending.snapshots.filter(snapshot =>
    snapshot.role === 'test-plan').length, 3);
  await grant(f, 'approval', {
    transition: { from: 'test-design', to: 'technical-design' },
  }, { prepared: true });
  for (const [repositoryId, root] of [['primary', f.repo], ['beta', beta]]) {
    await document(root, 'docs/technical-design.md',
      `# Technical Design\nDesign for ${repositoryId}.\n`);
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'technical-design',
      repositoryId,
      path: 'docs/technical-design.md',
    });
  }
  await document(f.repo, 'docs/technical-design-security.md',
    '# Technical Design\nSecurity design for primary.\n');
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'technical-design',
    repositoryId: 'primary',
    artifactId: 'security',
    path: 'docs/technical-design-security.md',
  });
  const technicalPending = await prepareDecision(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    kind: 'approval',
    effect: { transition: { from: 'technical-design', to: 'coding' } },
  });
  assert.equal(technicalPending.snapshots.filter(snapshot =>
    snapshot.role === 'technical-design').length, 3);
  await grant(f, 'approval', {
    transition: { from: 'technical-design', to: 'coding' },
  }, { prepared: true });
  assert.equal((await check(f.store, f.workItemId, 'artifacts')).exitCode, 0);
  const { cycle } = await startCycle(f.store, {
    workItemId: f.workItemId,
    configDigest: digest('combined-v1'),
    cause: 'combined member plans',
  });
  assert.deepEqual(cycle.tests.map(item => item.id).sort(),
    ['T-beta', 'T-primary', 'T-primary-integration']);
  await recordTest(f.store, {
    workItemId: f.workItemId,
    cycleId: cycle.id,
    testId: 'T-primary',
    status: 'Passed',
    expectedMet: true,
    evidenceRef: 'fixture:primary',
    owner: 'agent',
    host: 'local',
  });
  assert.match(await fs.readFile(path.join(f.repo, 'docs/test-plan.md'), 'utf8'),
    /T-primary.*Passed/u);
  assert.match(await fs.readFile(path.join(beta, 'docs/test-plan.md'), 'utf8'),
    /T-beta.*NotRun/u);
  assert.match(await fs.readFile(path.join(f.repo,
    'docs/test-plan-integration.md'), 'utf8'),
  /T-primary-integration.*NotRun/u);
  const multiResume = await resume(f.store, {
    cwd: f.repo,
    sessionId: f.sessionId,
    workItemId: f.workItemId,
  });
  const listedArtifacts = [];
  for (let offset = 0; offset !== null;) {
    const page = await status(f.store, f.workItemId, { offset, limit: 100 });
    listedArtifacts.push(...page.items.filter(item => item.kind === 'artifacts'));
    offset = page.nextOffset;
  }
  assert.equal(listedArtifacts.length, 8);
  assert.deepEqual(listedArtifacts.map(({ role, repositoryId, artifactId, locator }) =>
    [role, repositoryId, artifactId, locator]), [
    ['requirements', 'beta', 'default', 'beta:docs/requirements.md'],
    ['requirements', 'primary', 'default', 'primary:docs/requirements.md'],
    ['test-plan', 'beta', 'default', 'beta:docs/test-plan.md'],
    ['test-plan', 'primary', 'default', 'primary:docs/test-plan.md'],
    ['test-plan', 'primary', 'integration', 'primary:integration:docs/test-plan-integration.md'],
    ['technical-design', 'beta', 'default', 'beta:docs/technical-design.md'],
    ['technical-design', 'primary', 'default', 'primary:docs/technical-design.md'],
    ['technical-design', 'primary', 'security', 'primary:security:docs/technical-design-security.md'],
  ]);
  assert.ok(byteSize(multiResume) + 1 <= LIMITS.context);
  if (Array.isArray(multiResume.artifacts)) {
    assert.equal(multiResume.artifacts.length, 8);
    assert.deepEqual(multiResume.artifacts.map(({ role, repositoryId, artifactId }) =>
      [role, repositoryId, artifactId]),
    listedArtifacts.map(({ role, repositoryId, artifactId }) =>
      [role, repositoryId, artifactId]));
  } else {
    assert.equal(multiResume.artifacts, undefined);
    assert.deepEqual(multiResume.artifactSummary, {
      count: 8, pending: 0,
      byRole: { requirements: 2, 'test-plan': 3, 'technical-design': 3 },
      inventoryDigest: digest(listedArtifacts.map(({ kind, ...artifact }) => artifact)),
    });
  }
});

test('T-45 external Test Plan status refresh keeps specification identity and bounded mappings', async t => {
  const f = await fixture(t);
  await document(f.repo, 'docs/requirements.md',
    requirement('FR-401', 'external plan requirements'));
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    path: 'docs/requirements.md',
  });
  await grant(f, 'approval', {
    transition: { from: 'requirements', to: 'test-design' },
  }, { prepared: true });

  const externalRepo = path.join(f.root, 'external plans');
  await fs.mkdir(externalRepo);
  await f.runGit('-C', externalRepo, 'init', '-q', '-b', 'feature/plans');
  const externalA = path.join(externalRepo, 'external plan a.md');
  const externalB = path.join(externalRepo, 'external plan b.md');
  await fs.writeFile(externalA,
    plan('T-external-a', 'FR-401', 'External A passes'));
  await fs.writeFile(externalB,
    plan('T-external-b', 'FR-401', 'External B passes'));
  const permissionA = await grant(f, 'permission', {
    grant: 'artifact-location',
    target: externalA,
  });
  const permissionB = await grant(f, 'permission', {
    grant: 'artifact-location',
    target: externalB,
  });
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'test-plan',
    repositoryId: 'primary',
    artifactId: 'external-a',
    externalPath: externalA,
    authorizationId: permissionA.event.id,
  });
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'test-plan',
    repositoryId: 'primary',
    artifactId: 'external-b',
    externalPath: externalB,
    authorizationId: permissionB.event.id,
  });
  const before = await resolveTestSpecification(f.store, f.workItemId);
  await fs.writeFile(externalA, (await fs.readFile(externalA, 'utf8'))
    .replace('NotRun', 'Passed'));
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'test-plan',
    repositoryId: 'primary',
    artifactId: 'external-a',
    externalPath: externalA,
    authorizationId: permissionA.event.id,
  });
  const after = await resolveTestSpecification(f.store, f.workItemId);
  assert.equal(after.digest, before.digest);
  assert.equal((await f.store.records(f.workItemId))
    .filter(record => record.type === 'locator').length, 2);
});

test('T-45 compact resume groups large valid artifact inventories without blocking recovery', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 12; index++) {
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'requirements',
      repositoryId: 'primary',
      artifactId: `planned-${index}`,
      path: `docs/requirements-${index}.md`,
      planned: true,
    });
  }
  const result = await resume(f.store, {
    cwd: f.repo,
    sessionId: f.sessionId,
    workItemId: f.workItemId,
  });
  assert.equal(result.artifacts, undefined);
  assert.equal(result.artifactSummary.count, 12);
  assert.equal(result.artifactSummary.pending, 12);
  assert.match(result.artifactSummary.inventoryDigest, /^[a-f0-9]{64}$/u);
  assert.equal((await f.store.load(f.workItemId)).recoveryRequired, false);
});

test('T-45 snapshot-bearing approvals support multiple documents beyond 4 KiB', async t => {
  const f = await fixture(t);
  for (let index = 0; index < 4; index++) {
    await document(f.repo, `docs/requirements-${index}.md`,
      requirement(`FR-5${index}1`, `requirements ${index}`));
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'requirements',
      repositoryId: 'primary',
      artifactId: `requirements-${index}`,
      path: `docs/requirements-${index}.md`,
    });
  }
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Commit multiple Requirements documents');
  await grant(f, 'approval', {
    transition: { from: 'requirements', to: 'test-design' },
  }, { prepared: true });
  for (let index = 0; index < 4; index++) {
    await document(f.repo, `docs/test-plan-${index}.md`,
      plan(`T-plan-${index}`, `FR-5${index}1`, `Plan ${index} passes`));
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'test-plan',
      repositoryId: 'primary',
      artifactId: `plan-${index}`,
      path: `docs/test-plan-${index}.md`,
    });
  }
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Commit multiple Test Plan documents');
  await grant(f, 'approval', {
    transition: { from: 'test-design', to: 'technical-design' },
  }, { prepared: true });
  for (let index = 0; index < 4; index++) {
    await document(f.repo, `docs/technical-design-${index}.md`,
      `# Technical Design\nDesign ${index}.\n`);
    await registerArtifact(f.store, {
      workItemId: f.workItemId,
      role: 'technical-design',
      repositoryId: 'primary',
      artifactId: `design-${index}`,
      path: `docs/technical-design-${index}.md`,
    });
  }
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Commit multiple Technical Design documents');
  const pending = await prepareDecision(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    kind: 'approval',
    effect: { transition: { from: 'technical-design', to: 'coding' } },
  });
  assert.equal(pending.snapshots.length, 12);
  assert.ok(byteSize(pending) > 4096);
  const approval = await grant(f, 'approval', {
    transition: { from: 'technical-design', to: 'coding' },
  }, { prepared: true });
  const trailers = formatEvents([approval.event]);
  assert.deepEqual(parseEvents(trailers, f.workItemId)
    .map(event => event.id), [approval.event.id]);
  assert.equal((await f.store.load(f.workItemId)).checkpoint.phase, 'coding');
});
