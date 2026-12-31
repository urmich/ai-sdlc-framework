export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["src/artifacts.mjs", "src/store.mjs"]}],
  "groups": [
    {"root": "T-45 managed status synchronization preserves escaped definitions and specification identity", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-45 multiple Test Plans combine and synchronize without changing legacy identity", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 interactive Test Plan synchronization rejects a reserved replacement secondary checkout", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 external Test Plan synchronization preflights foreign enclosing reservations", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 external Test Plan synchronization respects a foreign reserved branch", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 artifact manifest writes serialize with cross-home admission", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 external Test Plan writes serialize with cross-home admission", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 delayed terminal evidence cannot update any Test Plan after a member switches branches", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 Test Plan synchronization enforces reservations after an automatic task opts out", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 replaced coordinator cannot record a completed local test", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 delayed hosted test evidence survives a switched artifact-owning member", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 delayed hosted test evidence survives a moved artifact-owning worktree", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 verified hosted test evidence survives a worktree switch during result verification", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 verified hosted test evidence survives a worktree move during result verification", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 delayed hosted test evidence survives an empty former worktree path", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 verified hosted test evidence survives an empty former worktree path during result verification", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 verified hosted test evidence survives relocation between Git binding probes", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 late coordinator instance refusal aborts verified terminal result recording", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []},
    {"root": "T-234 late secondary instance refusal retains verified terminal evidence", "minimumSlots": 1, "dependsOn": [], "exclusiveResources": []}
  ],
  "plannedCases": [
    {"id": "T-45", "selectors": [
      {"name": "T-45 managed status synchronization preserves escaped definitions and specification identity", "parents": []},
      {"name": "T-45 multiple Test Plans combine and synchronize without changing legacy identity", "parents": []}
    ]},
    {"id": "T-234", "selectors": [
      {"name": "T-234 interactive Test Plan synchronization rejects a reserved replacement secondary checkout", "parents": []},
      {"name": "T-234 external Test Plan synchronization preflights foreign enclosing reservations", "parents": []},
      {"name": "T-234 external Test Plan synchronization respects a foreign reserved branch", "parents": []},
      {"name": "T-234 artifact manifest writes serialize with cross-home admission", "parents": []},
      {"name": "T-234 external Test Plan writes serialize with cross-home admission", "parents": []},
      {"name": "T-234 delayed terminal evidence cannot update any Test Plan after a member switches branches", "parents": []},
      {"name": "T-234 Test Plan synchronization enforces reservations after an automatic task opts out", "parents": []},
      {"name": "T-234 replaced coordinator cannot record a completed local test", "parents": []},
      {"name": "T-234 delayed hosted test evidence survives a switched artifact-owning member", "parents": []},
      {"name": "T-234 delayed hosted test evidence survives a moved artifact-owning worktree", "parents": []},
      {"name": "T-234 verified hosted test evidence survives a worktree switch during result verification", "parents": []},
      {"name": "T-234 verified hosted test evidence survives a worktree move during result verification", "parents": []},
      {"name": "T-234 delayed hosted test evidence survives an empty former worktree path", "parents": []},
      {"name": "T-234 verified hosted test evidence survives an empty former worktree path during result verification", "parents": []},
      {"name": "T-234 verified hosted test evidence survives relocation between Git binding probes", "parents": []},
      {"name": "T-234 late coordinator instance refusal aborts verified terminal result recording", "parents": []},
      {"name": "T-234 late secondary instance refusal retains verified terminal evidence", "parents": []}
    ]}
  ]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import mutableFs, * as fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { artifact, coding, completeReview, finishFixtureOperation, fixture, grant, captureUserInput,
  registerFixtureProviderRequest,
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
import { currentCycle, stagePassed } from '../src/authority.mjs';
import { currentDeployment } from '../src/current-evidence.mjs';
import { canonicalPath } from '../src/files.mjs';
import { handleHook } from '../src/hooks.mjs';
import { markDispatching, prepareOperation, recordOperation } from '../src/operations.mjs';
import { resume, status } from '../src/recovery.mjs';
import { Store } from '../src/store.mjs';
import { recordArtifact, recordReadiness, startCycle } from '../src/validation.mjs';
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
  // Every document keeps its state, and neither the list nor the guides push the other one out.
  assert.deepEqual(pendingPlanResume.artifacts.map(item => [item.role, item.repositoryId, item.state]), [
    ['requirements', 'primary', 'materialized'], ['test-plan', 'legacy-beta', 'pending'],
    ['test-plan', 'primary', 'materialized'], ['technical-design', 'primary', 'materialized']]);
  assert.match(pendingPlanResume.detailNotice, /detailCommand.*locators, digests, operations and repositories/u);
  assert.match(pendingPlanResume.guides, /coding\/common\.md.*reviewing\/manual\.md$/u);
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

test('T-234 interactive Test Plan synchronization rejects a reserved replacement secondary checkout', async t => {
  const f = await coding(await fixture(t, { compactPath: true }));
  const secondary = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
  const peer = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
  const { store, workItemId, sessionId } = f;
  const relative = 'docs/test-plan.md';
  const testId = 'T-secondary';
  const secondaryPlan = plan(testId, 'FR-001', 'Observe the secondary result')
    .replace('unit | pre-review | Automated', 'integration | pre-review | Semi-automated');
  await store.bindMember({ workItemId, repositoryId: 'secondary',
    cwd: secondary.repo, sessionId: 'session-secondary' });
  await document(secondary.repo, relative, secondaryPlan);
  await registerArtifact(store, { workItemId, repositoryId: 'secondary', role: 'test-plan', path: relative });
  const { cycle } = await startCycle(store, { workItemId, sessionId,
    configDigest: digest('interactive-plan-sync'), cause: 'Delayed interactive local result' });
  assert.equal(cycle.automaticReview, false);
  for (const localTest of ['T-unit', 'T-integration']) {
    await recordTest(store, { workItemId, cycleId: cycle.id, testId: localTest, status: 'Passed',
      expectedMet: true, owner: 'agent', host: 'local', evidenceRef: `fixture:${localTest}` });
  }
  const { operation } = await prepareOperation(store, {
    workItemId, sessionId,
    action: { class: 'test', repositoryId: 'secondary', environment: 'local',
      testId, owner: 'agent', host: 'local', configDigest: cycle.configDigest },
    request: { toolName: 'fixture_test', toolArgs: { testId }, cwd: secondary.repo },
    correlationKey: 'interactive-secondary-result', intent: 'Observe the secondary result',
  });
  await markDispatching(store, workItemId, operation.id);

  const primaryFile = path.join(f.repo, relative);
  const primaryPlan = await fs.readFile(primaryFile, 'utf8');
  const stalePrimaryPlan = primaryPlan.replace('| Passed |', '| Failed |');
  assert.notEqual(stalePrimaryPlan, primaryPlan);
  await fs.writeFile(primaryFile, stalePrimaryPlan);
  const moved = path.join(secondary.root, 'original');
  const move = (cwd, from, to) => execute('git', ['worktree', 'move', '--', from, to], { cwd });
  await move(secondary.mainRepo, secondary.repo, moved);
  await move(peer.mainRepo, peer.repo, secondary.repo);
  const peerSession = { sessionId: peer.sessionId, cwd: secondary.repo };
  await handleHook(peer.store, 'sessionStart', { ...peerSession, source: 'startup' },
    { startup: { unattended: true } });
  await captureUserInput(peer.store, { sessionId: peer.sessionId, input: 'Create the separate automatic work item.' });
  await peer.store.init({ ...peerSession, workItemId: 'wi-peer', repositoryId: 'primary' });
  await document(secondary.repo, relative, secondaryPlan);
  const secondaryFile = path.join(secondary.repo, relative);
  const readPlans = () => Promise.all([primaryFile, secondaryFile].map(file => fs.readFile(file, 'utf8')));

  await assert.rejects(recordOperation(store, {
    workItemId, operationId: operation.id, status: 'succeeded',
    target: operation.target, requestFingerprint: operation.requestFingerprint,
    evidenceRef: 'fixture:interactive-secondary-result', expectedMet: true,
  }), { code: 'BINDING' });
  assert.deepEqual(await readPlans(), [stalePrimaryPlan, secondaryPlan]);
  const readState = async () => {
    const { records, checkpoint } = await store.load(workItemId);
    return { records, cycle: currentCycle(records, checkpoint) };
  };
  const blocked = await readState();
  assert.equal(blocked.records.find(record => record.id === operation.id).status, 'succeeded');
  assert.equal(blocked.cycle.pendingPlanSync, true);
  assert.equal(stagePassed(blocked.cycle, blocked.records, 'local', store.clock), false);

  await move(peer.mainRepo, secondary.repo, peer.repo);
  await move(secondary.mainRepo, moved, secondary.repo);
  await resume(store, { workItemId, sessionId, cwd: f.repo });
  const restored = await readState();
  assert.equal(restored.cycle.id, cycle.id);
  assert.equal(stagePassed(restored.cycle, restored.records, 'local', store.clock), true);
  assert.deepEqual(await readPlans(), [primaryPlan, secondaryPlan.replace('| NotRun |', '| Passed |')]);
  assert.equal(await fs.readFile(path.join(peer.repo, relative), 'utf8'), secondaryPlan);
});

async function withOwnedReservationLocks(t, action) {
  const ambientMarker = await canonicalPath(path.resolve('.git'));
  const { lstat, link } = mutableFs;
  const markerProbe = t.mock.method(mutableFs, 'lstat', async (file, ...args) => {
    if (file === ambientMarker) throw Object.assign(new Error('Outside the disposable fixture'), { code: 'ENOENT' });
    return lstat(file, ...args);
  });
  const lockProbe = t.mock.method(mutableFs, 'link', async (from, to) => {
    if (to.endsWith('sdlc-automatic-worktrees.json.lock')) {
      assert.ok(path.relative(path.resolve('.test-data'), to).split(path.sep)[0] !== '..',
        `Unexpected reservation lock outside the disposable fixture: ${to}`);
    }
    return link(from, to);
  });
  syncBuiltinESMExports();
  try { return await action(); }
  finally {
    lockProbe.mock.restore();
    markerProbe.mock.restore();
    syncBuiltinESMExports();
  }
}

async function preparePeerAdmission(f) {
  const peer = new Store(path.join(f.root, 'peer-home'));
  const session = { sessionId: 'session-peer', cwd: f.repo };
  await handleHook(peer, 'sessionStart', { ...session, source: 'startup' },
    { startup: { unattended: true } });
  await captureUserInput(peer, { sessionId: session.sessionId, input: 'Create the separate automatic work item.' });
  return { peer, admit: () => peer.init({ ...session, workItemId: 'wi-peer', repositoryId: 'primary' }) };
}

async function registerExternalPlan(f, directory, { testId = 'T-external', artifactId = 'external' } = {}) {
  const externalPath = await document(directory, 'docs/current.md',
    plan(testId, 'FR-001', 'Synchronize the external result')
      .replace('unit | pre-review | Automated', 'integration | pre-review | Semi-automated'));
  const file = path.join(directory, externalPath);
  const { event } = await grant(f, 'permission', { grant: 'artifact-location', target: file });
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'test-plan',
    artifactId, externalPath: file, authorizationId: event.id });
  return file;
}

test('T-234 external Test Plan synchronization preflights foreign enclosing reservations', async t => {
  await withOwnedReservationLocks(t, async () => {
    const f = await coding(await fixture(t, { compactPath: true }));
    const enclosing = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
    const nested = path.join(enclosing.repo, 'nested');
    await fs.mkdir(nested);
    await execute('git', ['init', '-q', '-b', 'feature/nested'], { cwd: nested });
    const externalFile = await registerExternalPlan(f, nested);
    const { store, workItemId, sessionId } = f;
    const { cycle } = await startCycle(store, { workItemId, sessionId,
      configDigest: digest('external-plan-sync'), cause: 'Verify the externally located result' });
    for (const testId of ['T-unit', 'T-integration']) {
      await recordTest(store, { workItemId, cycleId: cycle.id, testId, status: 'Passed',
        expectedMet: true, owner: 'agent', host: 'local', evidenceRef: `fixture:${testId}` });
    }
    const { operation } = await prepareOperation(store, { workItemId, sessionId,
      action: { class: 'test', repositoryId: 'primary', environment: 'local',
        testId: 'T-external', owner: 'agent', host: 'local', configDigest: cycle.configDigest },
      request: { toolName: 'fixture_test', toolArgs: { testId: 'T-external' }, cwd: f.repo },
      correlationKey: 'external-plan-result', intent: 'Observe the exact external result' });
    await markDispatching(store, workItemId, operation.id);
    await (await preparePeerAdmission(enclosing)).admit();
    const primaryFile = path.join(f.repo, 'docs', 'test-plan.md');
    const stalePrimaryPlan = (await fs.readFile(primaryFile, 'utf8')).replaceAll('| Passed |', '| Failed |');
    assert.match(stalePrimaryPlan, /\| Failed \|/u);
    await fs.writeFile(primaryFile, stalePrimaryPlan);
    const externalPlan = await fs.readFile(externalFile, 'utf8');
    const evidenceRef = 'fixture:external-plan-result';
    await assert.rejects(recordOperation(store, { workItemId, operationId: operation.id,
      status: 'succeeded', target: operation.target, requestFingerprint: operation.requestFingerprint,
      evidenceRef, expectedMet: true }), { code: 'BINDING' });
    const { records, checkpoint } = await store.load(workItemId);
    const result = records.find(record => record.id === operation.id);
    assert.equal(result.status, 'succeeded');
    assert.equal(result.requestFingerprint, operation.requestFingerprint);
    assert.equal(result.evidenceRef, evidenceRef);
    assert.equal(currentCycle(records, checkpoint).pendingPlanSync, true);
    assert.equal(stagePassed(currentCycle(records, checkpoint), records, 'local', store.clock), false);
    assert.equal(await fs.readFile(primaryFile, 'utf8'), stalePrimaryPlan);
    assert.equal(await fs.readFile(externalFile, 'utf8'), externalPlan);
  });
});

test('T-234 external Test Plan synchronization respects a foreign reserved branch', async t => {
  await withOwnedReservationLocks(t, async () => {
    const f = await coding(await fixture(t, { compactPath: true }));
    const owner = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
    const destination = path.join(owner.root, 'external-plan');
    await owner.runGit('worktree', 'add', '-q', '--detach', destination);
    const file = await registerExternalPlan(f, destination);
    const nested = path.join(owner.mainRepo, 'nested');
    const nestedFile = await registerExternalPlan(f, nested, {
      testId: 'T-external-nested', artifactId: 'external-nested',
    });
    const primaryGit = (...args) => execute('git', args, { cwd: owner.mainRepo });
    await primaryGit('add', '--', 'nested/docs/current.md');
    await execute('git', ['init', '-q', '-b', 'feature/nested'], { cwd: nested });
    const { store, workItemId, sessionId } = f;
    const { cycle } = await startCycle(store, { workItemId, sessionId,
      configDigest: digest('external-reserved-branch'), cause: 'Verify the externally located result' });
    for (const testId of ['T-unit', 'T-integration']) {
      await recordTest(store, { workItemId, cycleId: cycle.id, testId, status: 'Passed',
        expectedMet: true, owner: 'agent', host: 'local', evidenceRef: `fixture:${testId}` });
    }
    const primaryFile = path.join(f.repo, 'docs', 'test-plan.md');
    const passedPrimary = await fs.readFile(primaryFile, 'utf8');
    const stalePrimary = passedPrimary.replaceAll('| Passed |', '| Failed |');
    assert.notEqual(stalePrimary, passedPrimary);
    await fs.writeFile(primaryFile, stalePrimary);
    const original = await fs.readFile(file, 'utf8');
    const nestedOriginal = await fs.readFile(nestedFile, 'utf8');

    await (await preparePeerAdmission(owner)).admit();
    const reservationFile = path.join(owner.mainRepo, '.git', 'sdlc-automatic-worktrees.json');
    const reservation = await fs.readFile(reservationFile, 'utf8');
    const reservedBranch = await owner.runGit('branch', '--show-current');
    await owner.runGit('switch', '-qc', 'feature/owner-moved');
    const destinationGit = (...args) => execute('git', args, { cwd: destination });
    await destinationGit('switch', '-q', reservedBranch);

    await assert.rejects(recordTest(store, { workItemId, cycleId: cycle.id, testId: 'T-external', status: 'Passed',
      expectedMet: true, owner: 'agent', host: 'local', evidenceRef: 'fixture:T-external' }), { code: 'BINDING' });
    const blocked = await store.load(workItemId);
    assert.equal(currentCycle(blocked.records, blocked.checkpoint).pendingPlanSync, true);
    assert.equal(stagePassed(currentCycle(blocked.records, blocked.checkpoint), blocked.records, 'local', store.clock), false);
    assert.equal(await fs.readFile(primaryFile, 'utf8'), stalePrimary);
    assert.equal(await fs.readFile(file, 'utf8'), original);

    await destinationGit('switch', '-q', '--detach');
    await primaryGit('switch', '-q', reservedBranch);
    await assert.rejects(synchronizeTestPlan(store, workItemId), { code: 'BINDING' },
      'The enclosing primary checkout of the nested plan has the reserved branch');
    const stillBlocked = await store.load(workItemId);
    assert.equal(currentCycle(stillBlocked.records, stillBlocked.checkpoint).pendingPlanSync, true);
    assert.equal(await fs.readFile(primaryFile, 'utf8'), stalePrimary);
    assert.equal(await fs.readFile(file, 'utf8'), original);
    assert.equal(await fs.readFile(nestedFile, 'utf8'), nestedOriginal);

    await primaryGit('switch', '-q', '--detach');
    assert.deepEqual(await synchronizeTestPlan(store, workItemId), { synchronized: true, changed: true });
    assert.equal(await fs.readFile(primaryFile, 'utf8'), passedPrimary);
    assert.equal(await fs.readFile(file, 'utf8'), original.replace('| NotRun |', '| Passed |'));
    assert.equal(await fs.readFile(nestedFile, 'utf8'), nestedOriginal);
    assert.equal(await fs.readFile(reservationFile, 'utf8'), reservation);
  });
});

async function expectAdmissionToWait(t, f, write) {
  const { peer, admit } = await preparePeerAdmission(f);
  const gitCommonDir = await canonicalPath(await f.runGit('rev-parse', '--path-format=absolute', '--git-common-dir'));
  const lock = path.join(gitCommonDir, 'sdlc-automatic-worktrees.json.lock');
  const peerManifest = path.join(f.repo, '.sdlc', 'work-items', 'wi-peer.json');
  const { link } = mutableFs;
  const blocked = Promise.withResolvers();
  let admission;
  const linkProbe = t.mock.method(mutableFs, 'link', async (from, to) => {
    try { return await link(from, to); }
    catch (error) {
      if (admission && to === lock && error.code === 'EEXIST') blocked.resolve('blocked');
      throw error;
    }
  });
  syncBuiltinESMExports();
  try {
    await write(async () => {
      assert.equal(admission, undefined);
      admission = admit().then(() => 'admitted', error => error);
      assert.equal(await Promise.race([blocked.promise, admission]), 'blocked',
        'The other runtime must reach the same lock before the checkout write');
      await assert.rejects(fs.stat(peerManifest), { code: 'ENOENT' });
    });
    assert.equal(await admission, 'admitted');
    assert.equal((await peer.manifest('wi-peer')).file, peerManifest);
  } finally {
    if (admission) await admission;
    linkProbe.mock.restore();
    syncBuiltinESMExports();
  }
}

test('T-234 artifact manifest writes serialize with cross-home admission', async t => {
  await withOwnedReservationLocks(t, async () => {
    const f = await fixture(t, { compactPath: true, linkedWorktree: true });
    const relative = await document(f.repo, 'docs/requirements.md', requirement('FR-001', 'Owned registration'));
    const { file, manifest } = await f.store.manifest(f.workItemId);
    await expectAdmissionToWait(t, f, async beforeWrite => {
      const locator = await registerArtifact(f.store, { workItemId: f.workItemId, role: 'requirements', path: relative },
        { fault: async stage => {
          if (stage !== 'before-manifest') return;
          assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), manifest);
          await beforeWrite();
        } });
      assert.deepEqual((await f.store.manifest(f.workItemId)).manifest.artifacts, [locator]);
    });
  });
});

test('T-234 external Test Plan writes serialize with cross-home admission', async t => {
  await withOwnedReservationLocks(t, async () => {
    const f = await coding(await fixture(t, { compactPath: true }));
    const external = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
    const file = await registerExternalPlan(f, external.repo);
    const { store, workItemId, sessionId } = f;
    const { cycle } = await startCycle(store, { workItemId, sessionId,
      configDigest: digest('external-plan-lock'), cause: 'Serialize the external Test Plan write' });
    await recordTest(store, { workItemId, cycleId: cycle.id, testId: 'T-unit', status: 'Passed',
      expectedMet: true, owner: 'agent', host: 'local', evidenceRef: 'fixture:T-unit' });
    const original = await fs.readFile(file, 'utf8');
    await expectAdmissionToWait(t, external, async beforeWrite => {
      const { rename } = mutableFs;
      const renameProbe = t.mock.method(mutableFs, 'rename', async (from, to) => {
        if (to === file) {
          assert.equal(await fs.readFile(file, 'utf8'), original);
          await beforeWrite();
        }
        return rename(from, to);
      });
      syncBuiltinESMExports();
      try {
        await recordTest(store, { workItemId, cycleId: cycle.id, testId: 'T-external', status: 'Passed',
          expectedMet: true, owner: 'agent', host: 'local', evidenceRef: 'fixture:T-external' });
      } finally {
        renameProbe.mock.restore();
        syncBuiltinESMExports();
      }
      assert.equal(await fs.readFile(file, 'utf8'), original.replace('| NotRun |', '| Passed |'));
    });
  });
});

async function withReplacedCoordinator(f, action) {
  const { file, manifest } = await f.store.manifest(f.workItemId);
  const original = path.join(f.root, 'moved-coordinator');
  const branch = await f.runGit('branch', '--show-current');
  const revision = await f.runGit('rev-parse', 'HEAD');
  const gitDir = await f.runGit('rev-parse', '--absolute-git-dir');
  const gitAt = (cwd, ...args) => execute('git', ['--no-pager', ...args], { cwd });
  await gitAt(f.mainRepo, 'worktree', 'move', '--', f.repo, original);
  await gitAt(original, 'switch', '-q', '--detach', revision);
  await gitAt(f.mainRepo, 'worktree', 'add', '-q', '--', f.repo, branch);
  try {
    await document(f.repo, path.relative(f.repo, file), JSON.stringify(manifest));
    assert.equal(await f.runGit('branch', '--show-current'), branch);
    assert.equal(await f.runGit('rev-parse', 'HEAD'), revision);
    assert.notEqual(await f.runGit('rev-parse', '--absolute-git-dir'), gitDir);
    await action(original);
  } finally {
    await fs.rm(file, { force: true });
    await gitAt(f.mainRepo, 'worktree', 'remove', '--', f.repo);
    await gitAt(original, 'switch', '-q', branch);
    await gitAt(f.mainRepo, 'worktree', 'move', '--', original, f.repo);
  }
}

async function exerciseDelayedPlanSync(t, { optedOut = false, replaceCoordinator = false } = {}) {
  const f = await coding(await fixture(t, { compactPath: true, linkedWorktree: true }));
  const secondary = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
  await f.store.bindMember({ workItemId: f.workItemId, repositoryId: 'secondary',
    cwd: secondary.repo, sessionId: 'session-secondary' });
  const relative = 'docs/test-plan.md';
  const testId = 'T-secondary';
  const secondaryPlan = plan(testId, 'FR-001', 'Operator observes the local result')
    .replace('Automated', 'Semi-automated');
  await document(secondary.repo, relative, secondaryPlan);
  await registerArtifact(f.store, { workItemId: f.workItemId, repositoryId: 'secondary',
    role: 'test-plan', path: relative });
  const session = { sessionId: f.sessionId, cwd: f.repo };
  const recover = () => resume(f.store, { ...session, workItemId: f.workItemId });
  await handleHook(f.store, 'sessionStart', { ...session, source: 'startup' },
    { startup: { unattended: true } });
  await recover();
  if (optedOut) {
    await handleHook(f.store, 'sessionStart', { ...session, source: 'resume' }, { startup: { unattended: false } });
    await recover();
  }
  const { cycle } = await startCycle(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    configDigest: digest('plan-sync-isolation'), cause: 'Delayed local test result' });
  assert.equal(cycle.automaticReview, !optedOut);
  const { operation } = await prepareOperation(f.store, {
    workItemId: f.workItemId, sessionId: f.sessionId,
    action: { class: 'test', repositoryId: 'secondary', environment: 'local',
      testId, owner: 'agent', host: 'local', configDigest: cycle.configDigest },
    request: { toolName: 'fixture_test', toolArgs: { testId }, cwd: secondary.repo },
    correlationKey: 'delayed-secondary-test', intent: 'Observe the exact local test outcome',
  });
  await markDispatching(f.store, f.workItemId, operation.id);

  // The earlier plan has a status to repair; neither plan may be written on rejection.
  const primaryFile = path.join(f.repo, relative);
  const primaryPlan = await fs.readFile(primaryFile, 'utf8');
  const stalePrimaryPlan = primaryPlan.replace('| NotRun |', '| Failed |');
  await fs.writeFile(primaryFile, stalePrimaryPlan);
  const secondaryFile = path.join(secondary.repo, relative);
  const readPlans = () => Promise.all([primaryFile, secondaryFile].map(file => fs.readFile(file, 'utf8')));
  const result = {
    workItemId: f.workItemId, operationId: operation.id, status: 'succeeded',
    target: operation.target, requestFingerprint: operation.requestFingerprint,
    evidenceRef: 'fixture:delayed-terminal-result', expectedMet: true,
  };
  const readEvidence = () => readTestEvidence(f.store, { workItemId: f.workItemId, cycleId: cycle.id, testId });
  if (replaceCoordinator) {
    const before = await f.store.records(f.workItemId);
    assert.ok(!before.some(record => record.type === 'artifact'));
    const checkpointFile = path.join(f.store.workPath(f.workItemId), 'checkpoint.json');
    const checkpoint = await fs.readFile(checkpointFile);
    await withReplacedCoordinator(f, async original => {
      await document(f.repo, relative, stalePrimaryPlan);
      try {
        const failure = await recordOperation(f.store, result).then(() => null, error => error);
        const persisted = await f.store.records(f.workItemId);
        assert.equal(persisted.find(record => record.id === operation.id).status, 'dispatching',
          'Coordinator refusal must abort local terminal recording');
        assert.deepEqual(persisted, before);
        assert.deepEqual(await fs.readFile(checkpointFile), checkpoint);
        assert.throws(() => { if (failure) throw failure; }, {
          code: 'BINDING', message: /reserved linked worktree instance/u,
        });
        assert.deepEqual(await readPlans(), [stalePrimaryPlan, secondaryPlan]);
        assert.equal(await fs.readFile(path.join(original, relative), 'utf8'), stalePrimaryPlan);
      } finally {
        await fs.rm(primaryFile);
      }
    });
    const settled = await recordOperation(f.store, result, { reconcile: true });
    assert.equal(settled.status, 'succeeded');
    assert.equal(settled.evidenceRef, result.evidenceRef);
    const evidence = await readEvidence();
    assert.equal(evidence.status, 'Passed');
    assert.deepEqual(evidence.observations.map(record => record.operationId), [operation.id]);
    assert.deepEqual(await readPlans(), [primaryPlan, secondaryPlan.replace('| NotRun |', '| Passed |')]);
    return;
  }

  const originalBranch = await secondary.runGit('branch', '--show-current');
  await secondary.runGit('switch', '-qc', 'feature/unrelated');
  const failure = await recordOperation(f.store, result).then(() => null, error => error);
  assert.deepEqual(await readPlans(), [stalePrimaryPlan, secondaryPlan]);
  assert.equal(failure?.code, 'BINDING');
  assert.equal(await secondary.runGit('branch', '--show-current'), 'feature/unrelated');

  const persisted = await f.store.records(f.workItemId);
  assert.equal(persisted.find(record => record.id === operation.id).status, 'succeeded');
  assert.equal(persisted.find(record => record.id === cycle.id).pendingPlanSync, true);
  const { observations } = await readEvidence();
  assert.ok(observations.some(record =>
    record.operationId === operation.id && record.status === 'Passed'));
  await assert.rejects(recover(), { code: 'BINDING' });
  assert.deepEqual(await readPlans(), [stalePrimaryPlan, secondaryPlan]);

  await secondary.runGit('switch', '-q', originalBranch);
  await recover();
  const state = await f.store.load(f.workItemId);
  const recovered = currentCycle(state.records, state.checkpoint);
  assert.equal(recovered.id, cycle.id);
  assert.equal(recovered.pendingPlanSync, false);
  assert.deepEqual(await readPlans(), [primaryPlan, secondaryPlan.replace('| NotRun |', '| Passed |')]);
  const evidence = await readEvidence();
  assert.equal(evidence.status, 'Passed');
  assert.deepEqual(evidence.observations, observations);
}

test('T-234 delayed terminal evidence cannot update any Test Plan after a member switches branches', async t => {
  await exerciseDelayedPlanSync(t);
});

test('T-234 Test Plan synchronization enforces reservations after an automatic task opts out', async t => {
  await exerciseDelayedPlanSync(t, { optedOut: true });
});

test('T-234 replaced coordinator cannot record a completed local test', async t => {
  await exerciseDelayedPlanSync(t, { optedOut: true, replaceCoordinator: true });
});

async function exerciseDelayedHostedPlanSync(t, {
  moved = false, duringVerification = false, recreateOriginal = false,
  duringBindingProbe = false, tryReplacement = false, lateInstanceRefusal,
} = {}) {
  const f = await coding(await fixture(t, { compactPath: true, linkedWorktree: true }));
  const secondary = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
  const { workItemId, sessionId, store } = f;
  const repositoryId = lateInstanceRefusal ?? 'secondary';
  const artifactOwner = repositoryId === 'primary' ? f : secondary;
  const session = { sessionId, cwd: f.repo };
  const recover = () => resume(store, { ...session, workItemId });
  const configDigest = digest('secondary-deployment-configuration');
  const target = 'dev-target';
  const configuration = JSON.stringify({ environments: {
    DEV: { target, configDigest, allowedStages: ['DEV'] },
  } });
  for (const repo of [f.repo, secondary.repo]) {
    await document(repo, '.sdlc/config.json', configuration);
  }
  await store.bindMember({ workItemId, repositoryId: 'secondary', cwd: secondary.repo,
    sessionId: 'session-secondary' });
  const relative = 'docs/test-plan.md';
  const testId = 'T-secondary-dev';
  const secondaryPlan = plan(testId, 'FR-001', 'Verify the secondary deployment')
    .replace('local | unit | pre-review | Automated | agent | local',
      'DEV | integration | DEV | Semi-automated | agent | development-machine');
  await document(secondary.repo, relative, secondaryPlan);
  await registerArtifact(store, { workItemId, repositoryId: 'secondary', role: 'test-plan', path: relative });
  const remoteRepositoryURL = `https://example.invalid/${repositoryId}.git`;
  await artifactOwner.runGit('remote', 'set-url', 'origin', remoteRepositoryURL);
  const sourceRevision = await artifactOwner.runGit('rev-parse', 'HEAD');
  const destination = { repositoryId, localRepositoryPath: artifactOwner.repo,
    remoteRepositoryURL, provider: 'fixture', connection: `${repositoryId}-host`,
    repositoryRef: `${repositoryId}-repo` };
  const observedAt = new Date(f.clock.now()).toISOString();
  f.repositoryVerifications.set(remoteRepositoryURL, {
    canonicalLocalRepositoryPath: artifactOwner.repo, verifiedRemoteRepositoryURL: remoteRepositoryURL,
    verifiedProvider: destination.provider, verifiedConnection: destination.connection,
    verifiedRepositoryRef: destination.repositoryRef, verifiedRevision: sourceRevision,
    verifiedDefaultBranchRef: 'refs/heads/main', verifiedObservedAt: observedAt,
    verifiedEvidenceRef: 'fixture:secondary-checkout',
  });
  await store.observeRepository({ workItemId, ...destination, selectedRemoteName: 'origin',
    revision: sourceRevision, defaultBranchRef: 'refs/heads/main', observedAt,
    evidenceRef: 'fixture:secondary-checkout' });
  await handleHook(store, 'sessionStart', { ...session, source: 'startup' },
    { startup: { unattended: true } });
  await recover();
  // Use interactive Review and retain both automatic worktree reservations.
  await handleHook(store, 'sessionStart', { ...session, source: 'resume' }, { startup: { unattended: false } });
  await recover();
  const { cycle } = await startCycle(store, { workItemId, sessionId, configDigest,
    cause: 'Verify the hosted deployment' });
  for (const localTest of ['T-unit', 'T-integration']) {
    await recordTest(store, { workItemId, cycleId: cycle.id, testId: localTest, status: 'Passed',
      expectedMet: true, owner: 'agent', host: 'local', evidenceRef: `fixture:${localTest}` });
  }
  await completeReview(f, cycle);
  await grant(f, 'dev-authorization', { cycleId: cycle.id, candidateDigest: cycle.candidateDigest,
    testSpecDigest: cycle.testSpecDigest, configDigest, completedStage: 'review', target });
  const prepare = async (kind, extra) => (await prepareOperation(store, { workItemId, sessionId,
    action: { class: kind, repositoryId, environment: 'DEV', target, configDigest, ...extra },
    request: { toolName: `fixture_${kind}`, toolArgs: extra, cwd: artifactOwner.repo },
    correlationKey: `${repositoryId}-hosted-${kind}`, intent: `${kind} the exact hosted revision`,
  })).operation;
  const build = await finishFixtureOperation(f, await prepare('build', {
    pipeline: 'secondary-build', provider: destination.provider, sourceRevision, monitorCapability: true,
  }));
  const artifact = { ...destination, sourceRevision, configDigest, artifactId: 'secondary-package',
    artifactRef: 'secondary-artifact', artifactSha256: digest('secondary artifact bytes'),
    name: 'package', buildRunId: build.resultProof.providerResultId, evidenceRef: 'fixture:secondary-package' };
  f.artifactVerifications.set(build.id, { ...artifact,
    attemptCapability: build.resultProof.attemptCapability, attemptRef: build.resultProof.attemptRef,
    producingExecution: build.resultProof.executionIdentity });
  await recordArtifact(store, { ...artifact, workItemId, cycleId: cycle.id, environment: 'DEV',
    status: 'succeeded', sourceDigest: cycle.candidateDigest, artifactType: 'archive',
    producingOperationId: build.id, producerObservation: { fixtureArtifactRef: artifact.artifactRef } });
  const deployment = await finishFixtureOperation(f, await prepare('deploy', {
    artifactId: artifact.artifactId, artifactRef: artifact.artifactRef,
    artifactSha256: artifact.artifactSha256, sourceRevision, monitorCapability: true,
  }));
  const before = await store.load(workItemId);
  const beforeCycle = currentCycle(before.records, before.checkpoint);
  assert.equal(currentDeployment(beforeCycle, before.records, deployment, 'DEV'), true);
  const operation = await prepare('test', { testId, owner: 'agent', host: 'development-machine',
    deploymentId: deployment.id, artifactId: artifact.artifactId });
  registerFixtureProviderRequest(f, operation);
  await markDispatching(store, workItemId, operation.id);
  const dispatched = await store.records(workItemId);
  const dispatchedCycle = dispatched.find(record => record.id === cycle.id);

  const primaryFile = path.join(f.repo, relative);
  const primaryPlan = await fs.readFile(primaryFile, 'utf8');
  const stalePrimaryPlan = primaryPlan.replace('| Passed |', '| Failed |');
  assert.notEqual(stalePrimaryPlan, primaryPlan);
  await fs.writeFile(primaryFile, stalePrimaryPlan);
  const movedRoot = path.join(secondary.root, 'moved');
  let checkout = secondary.repo;
  const readPlans = () => Promise.all([primaryFile, path.join(checkout, relative)]
    .map(file => fs.readFile(file, 'utf8')));
  const originalBranch = await secondary.runGit('branch', '--show-current');
  const gitAt = (cwd, ...args) => execute('git', ['--no-pager', ...args], { cwd });
  const switchBranch = () => secondary.runGit('switch', '-qc', 'feature/unrelated');
  const move = async to => {
    await gitAt(secondary.mainRepo, 'worktree', 'move', '--', checkout, to);
    checkout = to;
  };
  if (recreateOriginal) {
    // Keep Git from discovering the source repository above the disposable fixture.
    const ceiling = process.env.GIT_CEILING_DIRECTORIES;
    process.env.GIT_CEILING_DIRECTORIES = [secondary.root, ceiling].filter(Boolean).join(path.delimiter);
    t.after(() => {
      if (ceiling === undefined) delete process.env.GIT_CEILING_DIRECTORIES;
      else process.env.GIT_CEILING_DIRECTORIES = ceiling;
    });
  }
  const changeBinding = async () => {
    if (moved) {
      await move(movedRoot);
      await assert.rejects(fs.lstat(secondary.repo), { code: 'ENOENT' });
      if (recreateOriginal) {
        await fs.mkdir(secondary.repo);
        await assert.rejects(fs.lstat(path.join(secondary.repo, '.git')), { code: 'ENOENT' });
      }
    } else await switchBranch();
  };
  const bindingError = lateInstanceRefusal ? { code: 'BINDING', message: /reserved linked worktree instance/u } :
    moved ? { code: 'GIT', message: 'Git rev-parse failed' } : {
    code: 'BINDING',
    message: 'Repository/worktree/branch changed; explicitly bind and resume before mutation',
  };
  const delayedChange = duringVerification || duringBindingProbe || lateInstanceRefusal;
  let unverifiedFailure;
  if (!delayedChange) {
    await changeBinding();
    await assert.rejects(store.load(workItemId), bindingError);
    unverifiedFailure = await recordOperation(store, { workItemId, operationId: operation.id,
      status: 'succeeded' }).then(() => null, error => error);
    assert.equal((await store.records(workItemId)).find(record => record.id === operation.id)
      .status, 'dispatching');
  }
  const verifyResult = store.verifyOperationResult;
  let verifiedCalls = 0;
  let probe;
  let restoreMarker;
  store.verifyOperationResult = async request => {
    const verified = await verifyResult(request);
    assert.equal(request.operation.id, operation.id);
    ++verifiedCalls;
    if (lateInstanceRefusal) {
      const marker = path.join(await artifactOwner.runGit('rev-parse', '--absolute-git-dir'),
        'sdlc-automatic-worktree-instance');
      const heldMarker = `${marker}.fixture`;
      const checkInstance = store.hostedWorktreeInstanceRefusal.bind(store);
      // Let the independent coordinator recheck succeed before the final source probe.
      const finalProbe = repositoryId === 'primary' ? 2 : 1;
      let checks = 0;
      probe = t.mock.method(store, 'hostedWorktreeInstanceRefusal', async (metadata, member) => {
        if (member.repositoryId === repositoryId && ++checks === finalProbe) {
          await fs.rename(marker, heldMarker);
          restoreMarker = () => fs.rename(heldMarker, marker);
        }
        return checkInstance(metadata, member);
      });
    } else if (duringBindingProbe) {
      const gitDir = path.resolve(await secondary.runGit('rev-parse', '--absolute-git-dir'));
      const realpath = fs.realpath;
      // Wait for the repository-path probe to succeed before the branch probe runs.
      probe = t.mock.method(mutableFs, 'realpath', async (file, ...args) => {
        const resolved = await realpath(file, ...args);
        if (file === gitDir && checkout !== movedRoot) await changeBinding();
        return resolved;
      });
      syncBuiltinESMExports();
    } else if (duringVerification) {
      assert.equal(await secondary.runGit('branch', '--show-current'), originalBranch);
      await changeBinding();
    }
    return verified;
  };
  const failure = await finishFixtureOperation(f, operation, { alreadyDispatched: true })
    .then(() => null, error => error).finally(() => {
      if (probe) {
        probe.mock.restore();
        syncBuiltinESMExports();
      }
    });
  if (duringBindingProbe) assert.equal(checkout, movedRoot, failure?.stack);
  if (lateInstanceRefusal) assert.ok(restoreMarker, 'The final instance probe must lose its marker');
  const persisted = await store.records(workItemId);
  const terminal = persisted.find(record => record.id === operation.id);
  if (lateInstanceRefusal === 'primary') {
    assert.equal(terminal.status, 'dispatching', 'Coordinator refusal must abort terminal recording');
    assert.deepEqual(terminal, dispatched.find(record => record.id === operation.id));
    assert.deepEqual(persisted.find(record => record.id === cycle.id), dispatchedCycle);
    assert.throws(() => { if (failure) throw failure; }, bindingError);
    assert.deepEqual(await readPlans(), [stalePrimaryPlan, secondaryPlan]);
    await restoreMarker();
    assert.equal((await readTestEvidence(store, { workItemId, cycleId: cycle.id, testId })).status,
      'NotRun');
    assert.equal(verifiedCalls, 1);
    return;
  }
  assert.equal(terminal.status, 'succeeded', failure?.stack);
  if (!delayedChange) assert.equal(unverifiedFailure?.code, 'BINDING');
  const observed = f.providerResults.get(operation.id).observation;
  assert.equal(terminal.resultProof.status, 'succeeded');
  assert.equal(terminal.resultProof.dispatchId, operation.id);
  assert.equal(terminal.resultProof.intendedOutcomeDigest, operation.intendedOutcome.digest);
  assert.equal(terminal.resultProof.resultDigest, digest(observed));
  assert.equal(terminal.resultProof.providerResultId, observed.providerResultId);
  assert.deepEqual(terminal.resultProof.executionIdentity, observed.result.executionIdentity);
  assert.equal(terminal.expectedMet, true);
  assert.throws(() => { if (failure) throw failure; }, bindingError);
  const pending = persisted.find(record => record.id === cycle.id);
  assert.equal(pending.pendingPlanSync, true);
  assert.deepEqual(pending.artifacts, beforeCycle.artifacts);
  assert.deepEqual(pending.deployments, beforeCycle.deployments);
  assert.deepEqual(pending.testOutcomeRef, dispatchedCycle.testOutcomeRef);
  assert.equal(pending.lastEvidenceSequence, dispatchedCycle.lastEvidenceSequence);
  assert.deepEqual(await readPlans(), [stalePrimaryPlan, secondaryPlan]);
  if (lateInstanceRefusal) {
    const unavailable = await store.load(workItemId);
    assert.equal(currentDeployment(currentCycle(unavailable.records, unavailable.checkpoint),
      unavailable.records, deployment, 'DEV'), false);
    assert.equal((await readTestEvidence(store, { workItemId, cycleId: cycle.id, testId })).status,
      'NotRun');
  } else {
    await assert.rejects(store.load(workItemId), bindingError);
    await assert.rejects(readTestEvidence(store, { workItemId, cycleId: cycle.id, testId }), bindingError);
  }
  await assert.rejects(synchronizeTestPlan(store, workItemId), bindingError);
  await assert.rejects(recover(), { code: moved ? 'GIT' : 'BINDING' });
  assert.deepEqual(await readPlans(), [stalePrimaryPlan, secondaryPlan]);

  if (tryReplacement) {
    const originalGitDir = (await gitAt(checkout, 'rev-parse', '--absolute-git-dir')).stdout.trim();
    await gitAt(checkout, 'switch', '-q', '--detach', sourceRevision);
    await gitAt(secondary.mainRepo, 'worktree', 'add', '-q', '--', secondary.repo, originalBranch);
    try {
      assert.equal(await secondary.runGit('branch', '--show-current'), originalBranch);
      assert.equal(await secondary.runGit('rev-parse', 'HEAD'), sourceRevision);
      assert.notEqual(await secondary.runGit('rev-parse', '--absolute-git-dir'), originalGitDir);
      const replacement = await store.load(workItemId);
      const replacementCycle = currentCycle(replacement.records, replacement.checkpoint);
      assert.equal(currentDeployment(replacementCycle, replacement.records, deployment, 'DEV'), false);
      assert.equal(replacementCycle.pendingPlanSync, true);
      assert.deepEqual(replacement.records.find(record => record.id === operation.id), terminal);
      assert.equal((await readTestEvidence(store, { workItemId, cycleId: cycle.id, testId })).status,
        'NotRun');
      await assert.rejects(synchronizeTestPlan(store, workItemId), { code: 'BINDING' });
      assert.deepEqual(await readPlans(), [stalePrimaryPlan, secondaryPlan]);
    } finally {
      await gitAt(secondary.mainRepo, 'worktree', 'remove', '--', secondary.repo);
      await gitAt(checkout, 'switch', '-q', originalBranch);
    }
  }
  if (lateInstanceRefusal) {
    await restoreMarker();
  } else if (moved) {
    if (recreateOriginal) await fs.rmdir(secondary.repo);
    await move(secondary.repo);
    await assert.rejects(fs.lstat(movedRoot), { code: 'ENOENT' });
  } else {
    assert.equal(await secondary.runGit('branch', '--show-current'), 'feature/unrelated');
    await secondary.runGit('switch', '-q', originalBranch);
  }
  if (tryReplacement) {
    await withReplacedCoordinator(f, async coordinatorPath => {
      await assert.rejects(store.load(workItemId), {
        code: 'BINDING', message: /reserved linked worktree instance/u,
      });
      assert.equal(await fs.readFile(path.join(coordinatorPath, relative), 'utf8'), stalePrimaryPlan);
      assert.equal(await fs.readFile(path.join(secondary.repo, relative), 'utf8'), secondaryPlan);
    });
  }
  await recover();
  const restored = await store.load(workItemId);
  const recoveredCycle = currentCycle(restored.records, restored.checkpoint);
  assert.equal(recoveredCycle.id, cycle.id);
  assert.equal(recoveredCycle.pendingPlanSync, false);
  assert.equal(currentDeployment(recoveredCycle, restored.records, deployment, 'DEV'), true);
  assert.deepEqual(restored.records.find(record => record.id === operation.id), terminal);
  const evidence = await readTestEvidence(store, { workItemId, cycleId: cycle.id, testId });
  assert.equal(evidence.status, 'Passed');
  assert.deepEqual(evidence.observations.map(record => record.operationId), [operation.id]);
  assert.deepEqual(restored.records.filter(record => record.type === 'operation' &&
    record.action.testId === testId).map(record => record.id), [operation.id]);
  assert.deepEqual(await readPlans(), [primaryPlan, secondaryPlan.replace('| NotRun |', '| Passed |')]);
  assert.equal(verifiedCalls, 1);
}

test('T-234 delayed hosted test evidence survives a switched artifact-owning member', async t => {
  await exerciseDelayedHostedPlanSync(t);
});

test('T-234 delayed hosted test evidence survives a moved artifact-owning worktree', async t => {
  await exerciseDelayedHostedPlanSync(t, { moved: true, tryReplacement: true });
});

test('T-234 verified hosted test evidence survives a worktree switch during result verification', async t => {
  await exerciseDelayedHostedPlanSync(t, { duringVerification: true });
});

test('T-234 verified hosted test evidence survives a worktree move during result verification', async t => {
  await exerciseDelayedHostedPlanSync(t, { moved: true, duringVerification: true });
});

test('T-234 delayed hosted test evidence survives an empty former worktree path', async t => {
  await exerciseDelayedHostedPlanSync(t, { moved: true, recreateOriginal: true });
});

test('T-234 verified hosted test evidence survives an empty former worktree path during result verification', async t => {
  await exerciseDelayedHostedPlanSync(t, { moved: true, recreateOriginal: true, duringVerification: true });
});

test('T-234 verified hosted test evidence survives relocation between Git binding probes', async t => {
  await exerciseDelayedHostedPlanSync(t, { moved: true, recreateOriginal: true, duringBindingProbe: true });
});

test('T-234 late coordinator instance refusal aborts verified terminal result recording', async t => {
  await exerciseDelayedHostedPlanSync(t, { lateInstanceRefusal: 'primary' });
});

test('T-234 late secondary instance refusal retains verified terminal evidence', async t => {
  await exerciseDelayedHostedPlanSync(t, { lateInstanceRefusal: 'secondary' });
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

  const externalA = path.join(f.root, 'external plan a.md');
  const externalB = path.join(f.root, 'external plan b.md');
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
  assert.match(result.guides, /^Read in sdlc\/instructions/u);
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
