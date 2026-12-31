export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/runtime-validation.mjs", "src/validation.mjs", "src/schemas.mjs", "src/cli.mjs", "src/pr.mjs",
    "src/pr-description.mjs", "src/operations.mjs", "src/policy.mjs"
  ]}],
  "plannedCases": [{"id": "T-231", "selectors": [{
    "name": "T-231 current runtime evidence and authorization for automatic PR sign-off",
    "parents": []
  }, {
    "name": "a replacement or renewed PR cannot inherit Review from a different verified fork",
    "parents": [
      "T-231 current runtime evidence and authorization for automatic PR sign-off",
      "a real local CLI must pass with current retained artifact, instance and target proof"
    ]
  }, {
    "name": "T-231 hosted preflight refuses a revoked runtime grant",
    "parents": []
  }, {
    "name": "a verified source identity change at the same URL invalidates the reviewed PR",
    "parents": [
      "T-231 current runtime evidence and authorization for automatic PR sign-off",
      "a real local CLI must pass with current retained artifact, instance and target proof"
    ]
  }]}],
  "applicability": [{
    "names": ["T-231 current runtime evidence and authorization for automatic PR sign-off",
      "T-231 hosted preflight refuses a revoked runtime grant"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression for runtime evidence, exact PR source and target comparison, environment authority, and disclosure of unresolved cleanup across automatic attempts, cycles and repository members.",
    "prerequisites": ["Node >=22", "Git"]
  }],
  "groups": [{
    "root": "T-231 current runtime evidence and authorization for automatic PR sign-off",
    "dependsOn": [],
    "minimumSlots": 1,
    "exclusiveResources": []
  }, {
    "root": "T-231 hosted preflight refuses a revoked runtime grant",
    "dependsOn": [],
    "minimumSlots": 1,
    "exclusiveResources": []
  }]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as pause } from 'node:timers/promises';
import { promisify } from 'node:util';
import { registerArtifact } from '../src/artifacts.mjs';
import { currentCycle } from '../src/authority.mjs';
import { runCli } from '../src/cli.mjs';
import { digest } from '../src/core.mjs';
import { readJson, writeJson } from '../src/files.mjs';
import { finalizeDocReview, pendingSpecificationReview,
  readDocReviewSequences } from '../src/doc-review.mjs';
import { commitDocuments, prepareDocReview } from './commit-documents.mjs';
import { gate } from '../src/gate.mjs';
import { handleHook } from '../src/hooks.mjs';
import { monitorAssociationKey } from '../src/monitors.mjs';
import { prepareOperation } from '../src/operations.mjs';
import { preparePrDescription } from '../src/pr-description.mjs';
import { adoptPr, evaluateReadiness as evaluatePrReadiness } from '../src/pr.mjs';
import { resume } from '../src/recovery.mjs';
import { evaluateRuntimeValidation, recordRuntimeDraftReport, renderRuntimeDraftReport } from '../src/runtime-validation.mjs';
import { cycleTests } from '../src/validation-catalog.mjs';
import { readTestEvidence } from '../src/validation-evidence.mjs';
import { evaluateReadiness, normalizeExecutionReport, validationInventoryDigest } from '../src/validation-readiness.mjs';
import { recordReadiness, recordTest, startCycle } from '../src/validation.mjs';
import { artifact, cli, coding, completeReview, finishFixtureOperation, fixture, fixtureArtifact,
  fixtureBuild, fixtureDeployment, grant, observeFixtureRepository, recordFixtureTests } from './helpers.mjs';

const execute = promisify(execFile);
const runtimePath = 'runtime-cli.mjs';
const runtimeTarget = 'local-standalone-cli';
const configDigest = digest('runtime validation fixture configuration');
// recordFixtureTests() adds real time to the clock, so this must outlast a slow machine. It stays
// below the 60 seconds after which the observed pull requests of this test expire.
const evidenceMaxAgeMs = 30_000;
const planHeader = '# Plan\n| ID | Requirements | Conditions | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Status |\n' +
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n';
const unitRow = '| T-unit | FR-001 | AC-001.1 | local | unit | pre-review | automated | agent | local | Unit passes | node --test | NotRun |\n';
const localRow = '| T-runtime | FR-001 | AC-001.1 | local | runtime | post-review | automated | agent | local | Installed CLI reports ready | node runtime-cli.mjs | NotRun |\n';
const devRow = '| T-runtime | FR-001 | AC-001.1 | DEV | runtime | DEV | automated | agent | dev-host | Deployed candidate reports ready | Runtime smoke check | NotRun |\n';

async function setPlan(f, ...rows) {
  const relative = await artifact(f, 'test-plan', planHeader + rows.join(''));
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'test-plan',
    repositoryId: 'primary', path: relative });
  await commitDocuments(f.store, f.workItemId);
}

async function start(f, cause) {
  await startCycle(f.store, { workItemId: f.workItemId, sessionId: f.sessionId, configDigest, cause });
  const state = await f.store.load(f.workItemId);
  return currentCycle(state.records, state.checkpoint);
}

async function readiness(f) {
  const state = await f.store.load(f.workItemId);
  return evaluateRuntimeValidation(currentCycle(state.records, state.checkpoint), state.records, f.clock);
}

async function draftReport(f, input) {
  const state = await f.store.load(f.workItemId);
  return renderRuntimeDraftReport(currentCycle(state.records, state.checkpoint), state.records, input, f.clock);
}

async function completeAutomaticReview(f, cycle) {
  await recordFixtureTests(f.store, cycle, cycleTests(cycle).filter(test => test.level === 'unit'));
  // setPlan() replaces the approved Test Plan, so the review of all three comes first.
  const { records, checkpoint } = await f.store.load(f.workItemId);
  const changed = await pendingSpecificationReview(f.store, f.workItemId, records, checkpoint,
    await readDocReviewSequences(f.store, f.workItemId));
  if (changed) {
    assert.deepEqual(changed.next, { scope: 'final-3doc', roleKey: 'final-3doc' });
    await passReview(f, { scope: 'final-3doc' });
  }
  await passReview(f, { scope: 'candidate' });
}

// The agent can record the result while the hook of another tool still runs in another process.
async function whileAnotherHookRuns(f, action) {
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  try {
    const token = await f.store.markAssurancePending(f.workItemId, 'Recheck candidate after postToolUse:view');
    const file = f.store.assurancePath(f.workItemId);
    const marker = await readJson(file);
    for (const item of marker.obligations) item.owner.pid = other.pid;
    await writeJson(file, marker);
    f.store.waitsForRechecks = true;
    const [result] = await Promise.all([action(), pause(700).then(() => f.store.clearAssurancePending(f.workItemId, token))]);
    return result;
  } finally {
    f.store.waitsForRechecks = false;
    other.kill();
  }
}

async function passReview(f, scope) {
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const agentType = 'implementation-review-fixture';
  const { attemptId, task } = await prepareDocReview(f.store, { ...actor, ...scope,
    reviewer: { agentType, rationale: 'Independently review the runtime fixture and specs' } });
  const hook = { cwd: f.repo, sessionId: f.sessionId, toolName: 'task',
    toolArgs: { agent_type: agentType, prompt: task } };
  assert.equal(Boolean((await gate(f.store, hook)).unmanaged), false);
  await handleHook(f.store, 'postToolUse', { ...hook,
    toolResult: { verdict: 'Passed', findingsCount: 0, findings: [] } });
  await whileAnotherHookRuns(f, () => finalizeDocReview(f.store, { ...actor, attemptId, status: 'Passed', findingsCount: 0,
    summary: 'The fixture candidate is ready for runtime validation', effectiveModel: 'session-default',
    effectiveReasoningEffort: 'session-default', modelConfirmed: false, fallbackUsed: false }));
  f.clock.advance(1);
}

async function executeOwnedRuntime(f, argument) {
  const owned = await fs.mkdtemp(path.join(f.root, 'runtime-'));
  const resource = path.join(owned, 'instance-owner.txt');
  let observation;
  try {
    const invocation = execute(process.execPath, [runtimePath, argument, resource],
      { cwd: f.repo, timeout: 15_000 });
    const { pid } = invocation.child;
    const result = await invocation.then(value => ({ ...value, code: 0 }), error => {
      if (error.code !== 1) throw error;
      return error;
    });
    const output = JSON.parse(result.stdout);
    assert.equal(output.pid, pid);
    assert.equal(output.result === 'ready', result.code === 0);
    assert.equal(await fs.readFile(resource, 'utf8'), String(pid));
    observation = { result, instanceId: `node-${pid}` };
  } finally {
    await fs.rm(resource, { force: true });
    await assert.rejects(fs.lstat(resource), { code: 'ENOENT' });
    await fs.rmdir(owned);
    await assert.rejects(fs.lstat(owned), { code: 'ENOENT' });
  }
  return { ...observation, cleanup: { status: 'Passed' } };
}

async function runLocalRuntime(f, cycle, argument, { nativeKind = 'native', implementation } = {}) {
  const test = cycleTests(cycle).find(item => item.id === 'T-runtime');
  const startedAt = new Date(f.clock.now()).toISOString();
  const artifactSha256 = digest(await fs.readFile(path.join(f.repo, runtimePath)));
  const { result, instanceId, cleanup } = await executeOwnedRuntime(f, argument);
  f.clock.advance(10);
  const finishedAt = new Date(f.clock.now()).toISOString();
  const profile = 'local-runtime';
  const expectedDigest = digest(test.expected);
  const selector = { implementation: implementation ?? test.implementation, assertion: 'The running CLI emits ready' };
  const spec = { schemaVersion: 1, profile, cases: [{
    id: test.id, conditions: ['AC-001.1'], expectedDigest, executionId: 'local-runtime-cli',
    mode: test.mode, owner: test.owner, location: test.location, checkpoint: test.checkpoint,
    assertions: [{ id: 'cli-ready', selector }],
  }] };
  const context = {
    candidateDigest: cycle.candidateDigest, testSpecDigest: cycle.testSpecDigest,
    configDigest: cycle.configDigest, inventoryDigest: validationInventoryDigest(spec),
    sources: cycle.sources, profile, environment: test.environment, location: test.location,
    mode: test.mode, owner: test.owner,
    native: { kind: nativeKind, platform: process.platform, architecture: process.arch,
      image: 'owned-host', toolchain: { node: process.version } },
    producer: { provider: 'local-node', connection: 'owned-node-host', scopeRef: runtimeTarget,
      definitionRef: 'node-cli', executionRef: instanceId, attemptKind: 'not-applicable' },
    attemptCapability: 'none', jobRef: 'cli-smoke',
    artifacts: [{ name: runtimePath, sha256: artifactSha256 }],
  };
  const bytes = Buffer.from(result.stdout);
  const sequence = (cycle.lastEvidenceSequence ?? 0) + 1;
  const facts = { verifierId: 'actual-node-process', reportDigest: digest(bytes),
    context: structuredClone(context), sourceTime: finishedAt, sourceSequence: sequence };
  const report = normalizeExecutionReport(bytes, context, {
    id: facts.verifierId,
    verify: request => request.reportDigest === facts.reportDigest ? facts : null,
    normalize: observed => {
      const passed = observed.result === 'ready';
      return { schemaVersion: 1, kind: 'test-execution', context,
        startedAt, finishedAt, observedAt: finishedAt, sequence, complete: true, exitCode: result.code,
        results: [{ testId: test.id, assertionId: 'cli-ready', selector, expectedDigest,
          checkpoint: test.checkpoint, status: passed ? 'Passed' : 'Failed',
          expectedMet: passed, observedAt: finishedAt, sourceSequence: sequence,
          durationMs: 10, exitCode: result.code }],
      };
    },
  });
  const proof = {
    workItemId: f.workItemId, cycleId: cycle.id,
    evaluation: evaluateReadiness(spec, [report], { profile,
      executions: [{ id: 'local-runtime-cli', context }], now: finishedAt,
      policy: { maxAgeMs: evidenceMaxAgeMs, revisionPolicy: 'content', verifierIds: [facts.verifierId] },
      barriers: [] }),
    bindings: [{ testId: test.id, runtimeIdentity: { artifactSha256, instanceId, target: runtimeTarget } }],
  };
  return { proof, cleanup };
}

test('T-231 current runtime evidence and authorization for automatic PR sign-off', async t => {
  await t.test('interactive runtime procedures do not need to claim automatic runtime proof', async t => {
    const f = await coding(await fixture(t, { compactPath: true }));
    await setPlan(f, unitRow,
      localRow.replace('| T-runtime |', '| T-manual-runtime |').replace('| automated | agent |', '| manual | user |'),
      localRow.replace('| automated |', '| semi-automated |'));
    const cycle = await start(f, 'Interactive runtime candidate');
    assert.notEqual(cycle.automaticReview, true);
    const result = { workItemId: f.workItemId, cycleId: cycle.id, host: 'local',
      status: 'Passed', expectedMet: true, evidenceRef: 'fixture:runtime-observation' };
    for (const [testId, owner] of [['T-manual-runtime', 'user'], ['T-runtime', 'agent']]) {
      const observation = await recordTest(f.store, { ...result, testId, owner });
      assert.equal(observation.status, 'Passed');
      assert.equal((await readTestEvidence(f.store, { workItemId: f.workItemId,
        cycleId: cycle.id, testId })).status, 'Passed');
      await assert.rejects(recordTest(f.store, { ...result, testId, owner,
        runtimeIdentity: { artifactSha256: digest('unverified'), instanceId: 'unverified', target: runtimeTarget },
      }), { code: 'EVIDENCE' });
    }
    assert.deepEqual((await readiness(f)).gaps.map(gap => gap.code),
      ['RUNTIME_PROOF_MISSING', 'RUNTIME_PROOF_MISSING']);
  });

  await t.test('a real local CLI must pass with current retained artifact, instance and target proof', async t => {
    const f = await coding(await fixture(t, { compactPath: true, linkedWorktree: true }));
    const secondary = await fixture(t, { initialize: false, compactPath: true, linkedWorktree: true });
    const targetBranchRef = 'refs/heads/main';
    const targetRevision = await secondary.runGit('rev-parse', 'refs/remotes/origin/main');
    const remoteRepositoryURL = 'https://example.invalid/secondary.git';
    const sourceRepositoryURL = 'https://example.invalid/fork/secondary.git';
    await secondary.runGit('remote', 'set-url', 'origin', remoteRepositoryURL);
    await secondary.runGit('remote', 'set-url', '--push', 'origin', sourceRepositoryURL);
    await secondary.runGit('commit', '--allow-empty', '-qm', 'Independent publishing member');
    await f.store.bindMember({
      workItemId: f.workItemId, repositoryId: 'secondary', cwd: secondary.repo, sessionId: 'secondary-session',
    });
    const primaryTarget = await f.runGit('rev-parse', 'refs/remotes/origin/main');
    await observeFixtureRepository(f, { revision: primaryTarget,
      verifiedBranch: { branchRef: targetBranchRef, revision: primaryTarget } });
    const secondaryHost = {
      repositoryId: 'secondary', localRepositoryPath: secondary.repo, remoteRepositoryURL,
      provider: 'fixture', connection: 'secondary-host', repositoryRef: 'secondary-repo',
      revision: targetRevision, defaultBranchRef: targetBranchRef,
      verifiedBranch: { branchRef: targetBranchRef, revision: targetRevision },
      observedAt: new Date(f.clock.now()).toISOString(), evidenceRef: 'fixture:secondary-target',
    };
    f.repositoryVerifications.set(remoteRepositoryURL, {
      canonicalLocalRepositoryPath: secondary.repo, verifiedRemoteRepositoryURL: remoteRepositoryURL,
      verifiedProvider: secondaryHost.provider, verifiedConnection: secondaryHost.connection,
      verifiedRepositoryRef: secondaryHost.repositoryRef, verifiedRevision: targetRevision,
      verifiedDefaultBranchRef: targetBranchRef, verifiedBranch: secondaryHost.verifiedBranch,
      verifiedObservedAt: secondaryHost.observedAt, verifiedEvidenceRef: secondaryHost.evidenceRef,
    });
    await f.store.observeRepository({ ...secondaryHost, workItemId: f.workItemId, selectedRemoteName: 'origin' });
    const sourceRepositoryRef = 'secondary-fork';
    const secondarySource = {
      ...secondaryHost, remoteRepositoryURL: sourceRepositoryURL, repositoryRef: sourceRepositoryRef,
      evidenceRef: 'fixture:secondary-source',
    };
    f.repositoryVerifications.set(sourceRepositoryURL, {
      ...f.repositoryVerifications.get(remoteRepositoryURL),
      verifiedRemoteRepositoryURL: sourceRepositoryURL, verifiedRepositoryRef: sourceRepositoryRef,
      verifiedEvidenceRef: secondarySource.evidenceRef,
    });
    await f.store.observeRepository({ ...secondarySource, workItemId: f.workItemId,
      selectedRemoteName: 'origin', pushURL: true });
    await handleHook(f.store, 'sessionStart', { sessionId: f.sessionId, cwd: f.repo, source: 'startup' },
      { startup: { unattended: true } });
    await resume(f.store, { workItemId: f.workItemId, sessionId: f.sessionId, cwd: f.repo });
    await setPlan(f, unitRow);
    assert.equal(evaluateRuntimeValidation(null, [], f.clock).gaps[0].code, 'RUNTIME_CYCLE_MISSING');
    await start(f, 'No runtime is declared');
    assert.equal((await readiness(f)).gaps[0].code, 'RUNTIME_CONTEXT_MISSING');
    await setPlan(f, unitRow, localRow);
    const adjacent = path.join(f.root, 'not-owned-by-runtime.txt');
    await fs.writeFile(adjacent, 'leave untouched', { flag: 'wx' });
    await fs.writeFile(path.join(f.repo, runtimePath),
      `import { writeFileSync } from 'node:fs';\n` +
      `const [command, resource] = process.argv.slice(2);\n` +
      `writeFileSync(resource, String(process.pid), { flag: 'wx' });\n` +
      `const ready = command === 'smoke';\n` +
      `console.log(JSON.stringify({ pid: process.pid, result: ready ? 'ready' : 'not-ready' }));\n` +
      `process.exitCode = ready ? 0 : 1;\n`);
    await f.runGit('add', '.');
    await f.runGit('commit', '-qm', 'Owned local runtime candidate');
    const sourceRevision = await f.runGit('rev-parse', 'HEAD');
    const cycle = await start(f, 'Actual CLI candidate');
    assert.equal(cycle.automaticReview, true);
    assert.equal((await readiness(f)).gaps[0].code, 'RUNTIME_EVIDENCE_MISSING');
    const completed = { status: 'Completed' };
    const notNeeded = { status: 'NotNeeded' };
    const preparing = { status: 'Preparing', reason: 'Run candidate CLI smoke in the isolated runtime.' };
    const cleanupPending = { status: 'Unverified', reason: 'Teardown for the interrupted fixture marker is pending.' };
    const reportCLI = input => cli(f, ['pr', 'runtime-report', '--work-item', f.workItemId], {
      repositoryId: 'primary', ...input,
    });
    const earlyPreparation = await reportCLI({ attempt: preparing, cleanup: cleanupPending });
    assert.equal(earlyPreparation.json.error?.code, 'EVIDENCE');
    const reportInput = { sourceRevision, candidateCurrent: true, attempt: completed, cleanup: notNeeded };
    const missing = await draftReport(f, reportInput);
    assert.equal(missing.testingStatus, 'Unverified');
    assert.equal(missing.runtimeReady, false);
    assert.match(missing.section, /no current verified runtime evidence/iu);

    const blockedAttempt = { status: 'Blocked', reason: 'The runtime host did not permit access to the test target.' };
    const blocked = await cli(f, ['pr', 'runtime-report', '--work-item', f.workItemId], {
      repositoryId: 'primary', attempt: blockedAttempt, cleanup: notNeeded,
    });
    assert.equal(blocked.code, 0, blocked.stderr || blocked.stdout);
    assert.equal(blocked.json.sourceRevision, sourceRevision);
    assert.equal(blocked.json.testingStatus, 'Blocked');
    assert.equal(blocked.json.cleanupStatus, 'NotNeeded');
    assert.equal(blocked.json.runtimeReady, false);
    assert.equal(blocked.json.runtimeReport.reviewId, undefined);
    assert.match(blocked.json.section, /^## Runtime validation$/mu);
    assert.match(blocked.json.section, /\*\*Runtime testing: Blocked\*\*/u);
    assert.match(blocked.json.section, /\*\*Runtime cleanup: Not needed\*\*/u);
    assert.ok(blocked.json.section.includes(blockedAttempt.reason));
    assert.match(blocked.json.section, /\*\*Diagnostic only:\*\*.*cannot be published/u);
    const blockedSignOff = await cli(f, ['pr', 'evaluate', '--work-item', f.workItemId], {
      purpose: 'sign-off', repositoryId: 'primary', sourceRevision, runtimeReport: blocked.json.runtimeReport,
    });
    assert.equal(blockedSignOff.code, 0, blockedSignOff.stderr || blockedSignOff.stdout);
    assert.ok(blockedSignOff.json.gaps.includes('RUNTIME_ATTEMPT_BLOCKED'));

    const { proof: preReview } = await runLocalRuntime(f, cycle, 'smoke');
    await recordReadiness(f.store, preReview);
    assert.equal((await readiness(f)).gaps[0].code, 'RUNTIME_REVIEW_ORDER');
    await completeAutomaticReview(f, cycle);
    assert.equal((await readiness(f)).gaps[0].code, 'RUNTIME_REVIEW_ORDER');
    const persistReport = (attempt, cleanup, repositoryId = 'primary') => recordRuntimeDraftReport(f.store, {
      workItemId: f.workItemId, sessionId: f.sessionId, repositoryId, attempt, cleanup,
    });
    const { proof: failed, cleanup: failureCleanup } = await runLocalRuntime(f, cycle, 'unsupported-command');
    await recordReadiness(f.store, failed);
    assert.deepEqual((await readiness(f)).gaps.map(gap => [gap.testId, gap.code]),
      [['T-runtime', 'RUNTIME_FAILED']]);
    const failedAttempt = { status: 'Failed', reason: 'The candidate CLI exited 1 instead of reporting ready.' };
    const failedReport = await persistReport(failedAttempt, failureCleanup);
    assert.equal(failedReport.testingStatus, 'Failed');
    assert.equal(failedReport.cleanupStatus, 'Passed');
    assert.equal(failedReport.runtimeReady, false);
    assert.ok(failedReport.runtimeReport.reviewId);
    assert.ok(failedReport.section.includes(failedAttempt.reason));
    const reportedFailure = await draftReport(f, { ...reportInput, cleanup: failureCleanup });
    assert.equal(reportedFailure.testingStatus, 'Failed');
    assert.match(reportedFailure.section, /did not meet its expected outcome/iu);
    assert.equal(await fs.readFile(adjacent, 'utf8'), 'leave untouched');
    const { proof: fixtureOnly } = await runLocalRuntime(f, cycle, 'smoke', { nativeKind: 'fixture' });
    await assert.rejects(recordReadiness(f.store, fixtureOnly), { code: 'EVIDENCE' });
    const { proof: differentScenario } = await runLocalRuntime(f, cycle, 'smoke', { implementation: 'unrelated check' });
    await assert.rejects(recordReadiness(f.store, differentScenario), { code: 'EVIDENCE' });
    const { proof: succeeded, cleanup: successCleanup } = await runLocalRuntime(f, cycle, 'smoke');
    await assert.rejects(recordReadiness(f.store, { ...succeeded, bindings: [] }), { code: 'EVIDENCE' });
    const { runtimeIdentity } = succeeded.bindings[0];
    await assert.rejects(recordReadiness(f.store, { ...succeeded, bindings: [{
      testId: 'T-runtime', runtimeIdentity: { ...runtimeIdentity, artifactSha256: digest('unrelated artifact') },
    }] }), { code: 'EVIDENCE' });
    await assert.rejects(recordReadiness(f.store, { ...succeeded, bindings: [{
      testId: 'T-runtime', runtimeIdentity: { ...runtimeIdentity, instanceId: 'unrelated-launch' },
    }] }), { code: 'EVIDENCE' });
    const unattested = { workItemId: f.workItemId, cycleId: cycle.id, testId: 'T-runtime',
      status: 'Passed', expectedMet: true, owner: 'agent', host: 'local', runtimeIdentity };
    await assert.rejects(recordTest(f.store, { ...unattested, evidenceRef: 'claim:no-independent-proof' }),
      { code: 'EVIDENCE' });

    const { evidence: [result] } = await recordReadiness(f.store, succeeded);
    assert.deepEqual(result.runtimeIdentity, runtimeIdentity);
    const replay = { ...unattested, evidenceRef: result.evidenceRef };
    await assert.rejects(recordTest(f.store, { ...replay,
      runtimeIdentity: { ...runtimeIdentity, target: 'unrelated-target' } }), { code: 'EVIDENCE' });
    assert.equal((await recordTest(f.store, replay)).id, result.id);
    assert.equal((await readiness(f)).ready, true);
    const state = await f.store.load(f.workItemId);
    const reviewCycle = currentCycle(state.records, state.checkpoint);
    const focused = state.records.map(record =>
      record.type === 'doc-review' && record.candidateCycleId === reviewCycle.id ?
        { ...record, passKind: 'focused' } : record);
    assert.equal(evaluateRuntimeValidation(reviewCycle, focused, f.clock).gaps[0].code,
      'RUNTIME_REVIEW_ORDER', 'Runtime execution after only a focused pass cannot qualify');
    // Without a provider adapter a DEV case has no proof. The draft then still says which local case passed.
    const withDev = { ...reviewCycle, tests: [...cycleTests(reviewCycle), { ...cycleTests(reviewCycle)
      .find(test => test.id === 'T-runtime'), id: 'T-dev', environment: 'DEV', checkpoint: 'DEV', location: 'dev-host' }] };
    const unconfirmed = renderRuntimeDraftReport(withDev, state.records, { repositoryId: 'primary', sourceRevision,
      candidateCurrent: true, attempt: { status: 'Completed', reason: 'The candidate also answered in reports-dev.' },
      cleanup: { status: 'Passed' } }, f.clock);
    assert.equal(unconfirmed.runtimeReady, false);
    assert.match(unconfirmed.section, /^\*\*Runtime testing: Unverified\*\* - Passed: T-runtime; T-dev: .*The candidate also answered in reports-dev\.$/mu);
    const passed = await persistReport(completed, successCleanup);
    assert.equal(passed.sourceRevision, sourceRevision);
    assert.equal(passed.testingStatus, 'Passed');
    assert.equal(passed.cleanupStatus, 'Passed');
    assert.equal(passed.runtimeReady, true);
    assert.ok(passed.runtimeReport.reviewId);
    assert.equal(await fs.readFile(adjacent, 'utf8'), 'leave untouched');
    const signOffGaps = async (runtimeReport, revision = sourceRevision) => {
      const state = await f.store.load(f.workItemId);
      return evaluatePrReadiness(state.records, {
        purpose: 'sign-off', repositoryId: 'primary', sourceRevision: revision,
        ...(runtimeReport ? { runtimeReport } : {}),
      }, { cycle: currentCycle(state.records, state.checkpoint), clock: f.clock })
        .gaps.filter(gap => gap.startsWith('RUNTIME_'));
    };
    assert.deepEqual(await signOffGaps(passed.runtimeReport), []);
    assert.deepEqual(await signOffGaps(), ['RUNTIME_REPORT_MISSING']);
    assert.equal((await persistReport(completed, successCleanup)).runtimeReport.id, passed.runtimeReport.id);
    assert.equal(passed.unresolvedCleanupReportId, undefined);

    const unexecuted = await persistReport(preparing, cleanupPending);
    const unexecutedRetry = await persistReport(completed, { ...notNeeded, settles: unexecuted.runtimeReport.id });
    assert.equal(unexecutedRetry.testingStatus, 'Unverified');
    assert.equal(unexecutedRetry.runtimeReady, false);
    assert.equal(unexecutedRetry.runtimeReport.runtimeEvidenceDigest, undefined);
    assert.match(unexecutedRetry.section, /after the current runtime preparation/u);
    assert.deepEqual(await signOffGaps(unexecutedRetry.runtimeReport), ['RUNTIME_REPORT_STALE']);
    const unlinked = await persistReport(completed, notNeeded);
    assert.equal(unlinked.testingStatus, 'Unverified');
    assert.equal(unlinked.runtimeReport.runtimeEvidenceDigest, undefined);

    const assurance = await f.store.markAssurancePending(f.workItemId, 'Runtime assurance is being rechecked.');
    try {
      const pending = await persistReport(completed, notNeeded);
      assert.equal(pending.runtimeReport.reviewId, undefined);
      assert.equal(pending.runtimeReady, false);
    } finally {
      assert.equal(await f.store.clearAssurancePending(f.workItemId, assurance), true);
    }
    const resumedRetry = await persistReport(completed, notNeeded);
    assert.equal(resumedRetry.runtimeReport.reviewId, unlinked.runtimeReport.reviewId);
    assert.equal(resumedRetry.testingStatus, 'Unverified');
    assert.match(resumedRetry.section, /after the current runtime preparation/u);
    assert.deepEqual(await signOffGaps(resumedRetry.runtimeReport), ['RUNTIME_REPORT_STALE']);

    // The same code, but the commit holds a Requirements text that nobody reviewed.
    const requirements = path.join(f.repo, 'docs', 'requirements.md');
    const reviewedRequirements = await fs.readFile(requirements);
    await fs.appendFile(requirements, 'Not reviewed.\n');
    await f.runGit('commit', '-qam', 'Owned alternate revision with identical code');
    await fs.writeFile(requirements, reviewedRequirements);
    const alternateRevision = await f.runGit('rev-parse', 'HEAD');
    assert.notEqual(alternateRevision, sourceRevision);
    try {
      assert.equal((await start(f, 'Record alternate source revision')).id, cycle.id);
      const diagnostic = await persistReport(completed, notNeeded);
      assert.equal(diagnostic.sourceRevision, alternateRevision);
      assert.equal(diagnostic.runtimeReport.reviewId, undefined);
      assert.equal(diagnostic.runtimeReady, false);
      assert.match(diagnostic.section, /Diagnostic only/u);
    } finally {
      await f.runGit('reset', '-q', sourceRevision);
    }
    assert.equal((await start(f, 'Return to the exact reviewed revision')).id, cycle.id);
    const restoredRetry = await persistReport(completed, notNeeded);
    assert.equal(restoredRetry.runtimeReport.reviewId, resumedRetry.runtimeReport.reviewId);
    assert.equal(restoredRetry.testingStatus, 'Unverified');
    assert.match(restoredRetry.section, /after the current runtime preparation/u);
    assert.deepEqual(await signOffGaps(restoredRetry.runtimeReport), ['RUNTIME_REPORT_STALE']);

    // Stop after actual setup, before reporting any outcome, then recover
    // the persisted obligation through a new CLI process.
    const preparation = await persistReport(preparing, cleanupPending);
    const pendingReport = preparation.runtimeReport;
    assert.equal(preparation.unresolvedCleanupReportId, pendingReport.id);
    const interruptedDirectory = path.join(f.root, 'interrupted-runtime');
    const interruption = path.join(interruptedDirectory, 'instance-owner.txt');
    const prepareDraft = (runtimeReportId, revision = sourceRevision) => preparePrDescription(f.store, { workItemId: f.workItemId,
      repositoryId: 'primary', sourceRevision: revision, runtimeReportId, class: 'pr-create', draft: true, body: 'Existing notes.',
    });
    try {
      await fs.mkdir(interruptedDirectory);
      const { stdout } = await execute(process.execPath, [runtimePath, 'smoke', interruption],
        { cwd: f.repo, timeout: 15_000 });
      assert.equal(await fs.readFile(interruption, 'utf8'), String(JSON.parse(stdout).pid));
      const recovered = await reportCLI({});
      assert.equal(recovered.code, 0, recovered.stderr || recovered.stdout);
      assert.deepEqual(recovered.json, { runtimeReport: pendingReport, unresolvedCleanupReportId: pendingReport.id });
      assert.deepEqual(await signOffGaps(pendingReport), ['RUNTIME_ATTEMPT_PREPARING', 'RUNTIME_CLEANUP_UNVERIFIED']);
      await assert.rejects(prepareDraft(pendingReport.id), { code: 'EVIDENCE', message: /teardown outcome/u });

      const interruptedAttempt = {
        status: 'Blocked', reason: 'Runtime setup was interrupted before the outcome could be verified.',
      };
      const missingSettlement = { code: 'EVIDENCE', message: /teardown outcome with cleanup\.settles/u };
      await assert.rejects(persistReport(interruptedAttempt, notNeeded), missingSettlement);
      await assert.rejects(persistReport(preparing, cleanupPending), missingSettlement);
      assert.deepEqual((await reportCLI({})).json, recovered.json);
      await assert.rejects(fs.rmdir(interruptedDirectory), { code: 'ENOTEMPTY' });
      const originalFailure = 'The interrupted runtime directory was not empty during teardown.';
      const interruptedOutcome = await persistReport(interruptedAttempt,
        { status: 'Failed', reason: originalFailure, settles: pendingReport.id });
      const originalCleanup = interruptedOutcome.unresolvedCleanupReportId;
      assert.equal(originalCleanup, interruptedOutcome.runtimeReport.id);
      const interruptedDraft = await prepareDraft(interruptedOutcome.runtimeReport.id);
      assert.match(interruptedDraft.body, /\*\*Runtime testing: Blocked\*\*/u);
      assert.match(interruptedDraft.body, /\*\*Runtime cleanup: Failed\*\*/u);
      assert.ok(interruptedDraft.body.includes(originalFailure));
      const retryPreparation = await persistReport(preparing, {
        status: 'Unverified', reason: 'Teardown of the separate retry fixture is pending.',
      });
      f.clock.advance(1);
      const laterRuntime = await runLocalRuntime(f, cycle, 'smoke');
      await recordReadiness(f.store, laterRuntime.proof);
      await assert.rejects(persistReport(completed, { ...laterRuntime.cleanup, settles: pendingReport.id }),
        { code: 'STALE' });
      const retryCleanup = { ...laterRuntime.cleanup, settles: retryPreparation.unresolvedCleanupReportId };
      const laterReport = await persistReport(completed, retryCleanup);
      assert.equal(laterReport.testingStatus, 'Passed');
      assert.equal(laterReport.unresolvedCleanupReportId, originalCleanup);
      assert.deepEqual(await persistReport(completed, retryCleanup), laterReport);
      assert.deepEqual(await signOffGaps(laterReport.runtimeReport), ['RUNTIME_CLEANUP_FAILED']);
      const { body } = await prepareDraft(laterReport.runtimeReport.id);
      assert.match(body, /\*\*Runtime cleanup: Failed\*\*/u);
      assert.ok(body.includes(originalFailure));
      assert.ok(body.includes(`Earlier cleanup reference: \`${originalCleanup}\``));
      assert.doesNotMatch(body, /separate retry fixture is pending/u);
      assert.ok(body.includes('Existing notes.'));
      await fs.unlink(interruption);
      await fs.rmdir(interruptedDirectory);
      await assert.rejects(fs.lstat(interruptedDirectory), { code: 'ENOENT' });
      const reconciled = await persistReport(completed, { status: 'Passed', resolves: originalCleanup });
      assert.equal(reconciled.unresolvedCleanupReportId, undefined);
      assert.deepEqual(await signOffGaps(reconciled.runtimeReport), []);
    } finally {
      await fs.rm(interruption, { force: true });
      await fs.rmdir(interruptedDirectory).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }

    const archivedReport = async id => JSON.parse(await fs.readFile(
      path.join(f.store.workPath(f.workItemId), 'evidence', `${id}.json`), 'utf8')).runtimeReport;
    const residue = { status: 'Failed', reason: 'The owned runtime marker could not be removed.' };
    const residueReport = await persistReport(completed, residue);
    assert.equal(residueReport.testingStatus, 'Passed');
    assert.equal(residueReport.cleanupStatus, 'Failed');
    assert.equal(residueReport.runtimeReady, false);
    assert.equal(residueReport.unresolvedCleanupReportId, residueReport.runtimeReport.id);
    assert.ok(residueReport.section.includes(residue.reason));
    assert.deepEqual(await persistReport(completed, residue), residueReport);
    assert.deepEqual(await signOffGaps(residueReport.runtimeReport), ['RUNTIME_CLEANUP_FAILED']);
    assert.deepEqual(await signOffGaps(passed.runtimeReport), ['RUNTIME_REPORT_STALE']);

    // Supply otherwise qualifying provider facts for the other member. The
    // real CLI sign-off must fail solely on the original member's residue.
    const secondaryRevision = await secondary.runGit('rev-parse', 'HEAD');
    const secondaryBranch = await secondary.runGit('symbolic-ref', 'HEAD');
    const providerReads = new Map();
    f.store.verifyPullRequest = ({ adapterObservation }) => providerReads.get(adapterObservation);
    const observeSignOffPr = async (changes = {}, predecessor, adapterSource = {}) => {
      f.clock.advance(1);
      const observation = {
        repositoryId: 'secondary', localRepositoryPath: secondary.repo, remoteRepositoryURL,
        provider: secondaryHost.provider, connection: secondaryHost.connection, repositoryRef: secondaryHost.repositoryRef,
        pullRequestRef: '83', sourceRepositoryURL, sourceBranchRef: secondaryBranch, targetBranchRef,
        sourceRevision: secondaryRevision, targetRevision, state: 'active',
        observedAt: new Date(f.clock.now()).toISOString(),
        evidenceRef: `fixture:secondary-pr:${f.clock.now()}`, ...changes,
      };
      providerReads.set(observation.evidenceRef, {
        canonicalLocalRepositoryPath: secondary.repo, verifiedRemoteRepositoryURL: remoteRepositoryURL,
        ...Object.fromEntries(['provider', 'connection', 'repositoryRef', 'pullRequestRef',
          'sourceRepositoryURL', 'sourceBranchRef', 'targetBranchRef', 'sourceRevision', 'targetRevision',
          'state', 'observedAt', 'evidenceRef'].map(field =>
          [`verified${field[0].toUpperCase()}${field.slice(1)}`, observation[field]])),
        verifiedSourceRepositoryRef: observation.sourceRepositoryURL === sourceRepositoryURL ?
          sourceRepositoryRef : 'other-secondary-fork',
        ...adapterSource,
      });
      const { observation: pr } = await adoptPr(f.store, {
        workItemId: f.workItemId, observation, adapterObservation: observation.evidenceRef,
        ...(predecessor ? { previousObservationKey: predecessor.id } : {}),
      });
      const check = {
        id: 'secondary-unit', requiredCheckRef: 'test-policy', checkResultRef: 'test-result',
        producerRef: 'test-runner', runKey: 'secondary-unit-run', status: 'succeeded',
        sourceRevision: pr.sourceRevision, testedRevision: pr.sourceRevision,
        targetRevision: pr.targetRevision, evidenceRef: 'fixture:secondary-check',
      };
      await f.store.transaction(f.workItemId, tx => tx.put({
        type: 'pr-facts', id: `facts-${pr.id}`, workItemId: f.workItemId, prRecordId: pr.id,
        policyVersion: 'current', sourceRevision: pr.sourceRevision,
        targetRevision: pr.targetRevision, requiredChecks: [check.requiredCheckRef],
        checks: [check], providerEvidenceRef: 'fixture:secondary-policy', observedAt: pr.observedAt,
        runMonitorRefs: [monitorAssociationKey({
          runKey: check.runKey, workItemId: f.workItemId, prRecordId: pr.id, prObservationKey: pr.id,
          checkId: check.id, requiredCheckRef: check.requiredCheckRef,
          checkResultRef: check.checkResultRef, producerRef: check.producerRef,
        })],
      }));
      return pr;
    };
    let observation = await observeSignOffPr();
    const signOffSecondary = async (runtimeReport, pr = observation) => {
      const { result, exitCode } = await runCli(['pr', 'evaluate', '--work-item', f.workItemId,
        '--session', f.sessionId, '--home', f.home, '--cwd', secondary.repo], {
        stdin: Readable.from([JSON.stringify({
          purpose: 'sign-off', repositoryId: 'secondary', prRecordId: pr.id, prId: pr.pullRequestRef,
          localRepositoryPath: pr.localRepositoryPath, remoteRepositoryURL: pr.remoteRepositoryURL,
          sourceRevision: pr.sourceRevision, targetRevision: pr.targetRevision,
          policyVersion: 'current', runtimeReport,
        })]),
      }, { createStore: () => f.store });
      assert.equal(exitCode, 0);
      return result;
    };
    const secondaryPass = await persistReport(completed, successCleanup, 'secondary');
    assert.equal(secondaryPass.sourceRevision, observation.sourceRevision);
    assert.equal(secondaryPass.testingStatus, 'Passed');
    assert.equal(secondaryPass.cleanupStatus, 'Passed');
    assert.equal(secondaryPass.runtimeReady, false);
    assert.equal(secondaryPass.unresolvedCleanupReportId, undefined);
    assert.match(secondaryPass.section, /\*\*Runtime cleanup: Passed\*\*/u);
    assert.match(secondaryPass.section, /Other work-item members' runtime cleanup is unresolved:\*\*\n- Failed: `primary`/u);
    assert.match(secondaryPass.section, /merge sign-off is blocked/u);
    assert.ok(!secondaryPass.section.includes(residue.reason), 'Cross-member disclosure contains no peer diagnostics');
    assert.deepEqual((await signOffSecondary(secondaryPass.runtimeReport)).gaps, ['RUNTIME_CLEANUP_FAILED:primary']);
    assert.deepEqual((await signOffSecondary(residueReport.runtimeReport)).gaps,
      ['RUNTIME_REPORT_STALE', 'RUNTIME_CLEANUP_FAILED:primary']);
    await assert.rejects(persistReport(completed,
      { status: 'Passed', resolves: residueReport.unresolvedCleanupReportId }, 'secondary'), { code: 'STALE' });
    const secondaryNoop = await persistReport(completed, notNeeded, 'secondary');
    assert.equal(secondaryNoop.cleanupStatus, 'NotNeeded');
    assert.equal(secondaryNoop.runtimeReady, false);
    assert.deepEqual((await signOffSecondary(secondaryNoop.runtimeReport)).gaps, ['RUNTIME_CLEANUP_FAILED:primary']);

    const unrelatedPass = await persistReport(completed, successCleanup);
    assert.equal(unrelatedPass.testingStatus, 'Passed');
    assert.equal(unrelatedPass.cleanupStatus, 'Failed');
    assert.equal(unrelatedPass.runtimeReady, false);
    assert.equal(unrelatedPass.unresolvedCleanupReportId, residueReport.runtimeReport.id);
    assert.deepEqual(unrelatedPass.runtimeReport.cleanup, successCleanup);
    assert.ok(unrelatedPass.section.includes(residue.reason));
    assert.match(unrelatedPass.section, /This attempt's reported cleanup: Passed\. Earlier cleanup remains unresolved\./u);
    assert.deepEqual(await signOffGaps(unrelatedPass.runtimeReport), ['RUNTIME_CLEANUP_FAILED']);
    const subsequent = await persistReport(blockedAttempt, notNeeded);
    assert.equal(subsequent.cleanupStatus, 'Failed');
    assert.deepEqual(subsequent.runtimeReport.cleanup, notNeeded);
    assert.equal(subsequent.unresolvedCleanupReportId, residueReport.runtimeReport.id);
    assert.deepEqual(await signOffGaps(subsequent.runtimeReport), ['RUNTIME_ATTEMPT_BLOCKED', 'RUNTIME_CLEANUP_FAILED']);
    const uncertain = { status: 'Unverified', reason: 'Removal after partial setup could not be confirmed.' };
    const uncertainReport = await persistReport(completed, uncertain);
    assert.equal(uncertainReport.unresolvedCleanupReportId, uncertainReport.runtimeReport.id);
    assert.notEqual(uncertainReport.unresolvedCleanupReportId, residueReport.unresolvedCleanupReportId);
    assert.match(uncertainReport.section, /Earlier cleanup also remains unresolved\./u);
    assert.equal(uncertainReport.runtimeReport.priorCleanup.reportId, residueReport.runtimeReport.id);
    assert.deepEqual(await archivedReport(residueReport.runtimeReport.id), residueReport.runtimeReport);
    const afterUnverified = await persistReport(completed, successCleanup);
    assert.equal(afterUnverified.unresolvedCleanupReportId, uncertainReport.runtimeReport.id);
    assert.ok(afterUnverified.section.includes(uncertain.reason));
    assert.deepEqual(await signOffGaps(afterUnverified.runtimeReport), ['RUNTIME_CLEANUP_UNVERIFIED']);
    const resolve = id => ({ status: 'Passed', resolves: id });
    for (const staleId of [residueReport.runtimeReport.id, subsequent.runtimeReport.id, afterUnverified.runtimeReport.id]) {
      await assert.rejects(persistReport(completed, resolve(staleId)), { code: 'STALE' });
    }
    const resolution = resolve(afterUnverified.unresolvedCleanupReportId);
    await assert.rejects(persistReport(completed, { ...resolution, status: 'NotNeeded' }), { code: 'INPUT' });
    const [resolved, retried] = await Promise.all([
      persistReport(completed, resolution), persistReport(completed, resolution),
    ]);
    assert.notEqual(resolved.runtimeReport.id, passed.runtimeReport.id);
    assert.equal(retried.runtimeReport.id, resolved.runtimeReport.id);
    assert.equal(resolved.runtimeReady, true);
    assert.equal(resolved.unresolvedCleanupReportId, undefined);
    assert.deepEqual(resolved.runtimeReport.cleanup, resolution);
    assert.match(resolved.section, /The test owner attests that all outstanding cleanup for this member was verified\./u);
    assert.deepEqual(await archivedReport(residueReport.runtimeReport.id), residueReport.runtimeReport);
    assert.deepEqual(await archivedReport(uncertainReport.runtimeReport.id), uncertainReport.runtimeReport);
    assert.deepEqual(await signOffGaps(resolved.runtimeReport), []);
    const readyAcrossMembers = await signOffSecondary(secondaryNoop.runtimeReport);
    assert.equal(readyAcrossMembers.ready, true);
    assert.deepEqual(readyAcrossMembers.gaps, []);
    const targetTree = await secondary.runGit('rev-parse', `${targetRevision}^{tree}`);
    const otherTargetRevision = await secondary.runGit('commit-tree', targetTree, '-p', targetRevision,
      '-m', 'Advance the target without changing the feature merge base');
    const wrongPr = await observeSignOffPr({
      pullRequestRef: '84', sourceBranchRef: 'refs/heads/other-feature',
      targetBranchRef: 'refs/heads/release', targetRevision: otherTargetRevision,
    });
    const wrongSignOff = await signOffSecondary(secondaryNoop.runtimeReport, wrongPr);
    assert.equal(wrongSignOff.ready, false, 'The same source commit does not transfer Review to another PR');
    assert.deepEqual(wrongSignOff.gaps, ['automatic-pr-source-unverified', 'automatic-pr-target-unverified']);
    const advancedTarget = await observeSignOffPr({ targetRevision: otherTargetRevision }, observation);
    const targetSignOff = await signOffSecondary(secondaryNoop.runtimeReport, advancedTarget);
    assert.equal(targetSignOff.ready, false, 'A newer observed target is not the reviewed target commit');
    assert.ok(targetSignOff.gaps.includes('automatic-pr-target-unverified'));
    observation = await observeSignOffPr({}, advancedTarget);
    assert.equal((await signOffSecondary(secondaryNoop.runtimeReport)).ready, true);
    await t.test('a verified source identity change at the same URL invalidates the reviewed PR', async () => {
      for (const adapterSource of [
        { verifiedSourceRepositoryRef: 'different-secondary-fork' },
        { verifiedSourceRepositoryConnection: 'different-source-connection' },
        { verifiedSourceRepositoryProvider: 'different-source-provider' },
        { verifiedSourceRepositoryRef: undefined },
      ]) {
        const changed = await observeSignOffPr({}, observation, adapterSource);
        const result = await signOffSecondary(secondaryNoop.runtimeReport, changed);
        assert.equal(result.ready, false, JSON.stringify(adapterSource));
        assert.ok(result.gaps.includes('automatic-candidate-inputs-unverified'));
        assert.ok(result.gaps.includes('automatic-pr-source-unverified'));
        observation = changed;
      }
      observation = await observeSignOffPr({}, observation);
      assert.equal((await signOffSecondary(secondaryNoop.runtimeReport)).ready, true);
    });
    await t.test('a replacement or renewed PR cannot inherit Review from a different verified fork', async () => {
      const otherSource = 'https://example.invalid/other-fork/secondary.git';
      const closed = await observeSignOffPr({ state: 'closed' }, observation);
      const replacement = await observeSignOffPr({ pullRequestRef: '85', sourceRepositoryURL: otherSource });
      const replacementSignOff = await signOffSecondary(secondaryNoop.runtimeReport, replacement);
      await observeSignOffPr({ pullRequestRef: replacement.pullRequestRef,
        sourceRepositoryURL: otherSource, state: 'closed' }, replacement);
      const renewed = await observeSignOffPr({ sourceRepositoryURL: otherSource }, closed);
      const renewedSignOff = await signOffSecondary(secondaryNoop.runtimeReport, renewed);
      observation = await observeSignOffPr({}, renewed);
      for (const result of [replacementSignOff, renewedSignOff]) {
        assert.equal(result.ready, false);
        assert.ok(result.gaps.includes('automatic-candidate-inputs-unverified'));
        assert.ok(result.gaps.includes('automatic-pr-source-unverified'));
      }
      assert.equal((await signOffSecondary(secondaryNoop.runtimeReport)).ready, true);
    });
    for (const staleReport of [
      { sourceRevision: '0'.repeat(sourceRevision.length) }, { cycleId: 'superseded-cycle' },
      { runtimeEvidenceDigest: digest('superseded evidence') },
    ]) {
      assert.deepEqual(await signOffGaps({ ...resolved.runtimeReport, ...staleReport }), ['RUNTIME_REPORT_STALE']);
    }
    const wrongCandidate = await draftReport(f, { ...reportInput, candidateCurrent: false, cleanup: successCleanup });
    assert.equal(wrongCandidate.testingStatus, 'Unverified');
    assert.equal(wrongCandidate.runtimeReady, false);
    for (const invalid of [
      { attempt: { status: 'Failed' } },
      { attempt: { status: 'Blocked', reason: 'Denied.\n## Misleading heading' } },
      { cleanup: { status: 'Failed' } },
      { cleanup: { status: 'Unverified', reason: 'Unknown.\n## Misleading heading' } },
    ]) {
      await assert.rejects(draftReport(f, { ...reportInput, ...invalid }));
    }
    const beforeFix = await readTestEvidence(f.store, { workItemId: f.workItemId, cycleId: cycle.id, testId: 'T-runtime' });
    assert.deepEqual(beforeFix.observations.map(item => item.status).sort(), ['Failed', 'Passed', 'Passed', 'Passed']);
    f.clock.advance(evidenceMaxAgeMs + 1);
    assert.equal((await readiness(f)).gaps[0].code, 'RUNTIME_EVIDENCE_STALE');
    const stale = await draftReport(f, { ...reportInput, cleanup: successCleanup });
    assert.equal(stale.testingStatus, 'Unverified');
    assert.equal(stale.runtimeReady, false);
    assert.match(stale.section, /stale or no longer verifiable/iu);
    const priorCandidateCleanup = await persistReport(blockedAttempt, uncertain);
    assert.equal(priorCandidateCleanup.runtimeReport.priorCleanup, undefined, 'The old chain was resolved');
    await assert.rejects(persistReport(completed, resolution), { code: 'STALE' });
    await fs.appendFile(path.join(f.repo, runtimePath), '\nexport const cliVersion = 2;\n');
    const next = await start(f, 'Changed CLI candidate');
    assert.notEqual(next.candidateDigest, cycle.candidateDigest);
    assert.equal((await readiness(f)).ready, false);
    await assert.rejects(persistReport(blockedAttempt, notNeeded), { code: 'STALE' });
    await assert.rejects(recordTest(f.store, replay), { code: 'STALE' });
    const historical = await readTestEvidence(f.store, { workItemId: f.workItemId, cycleId: cycle.id, testId: 'T-runtime' });
    assert.equal(historical.historicalOnly, true);
    assert.deepEqual(historical.observations.map(item => [item.id, item.status]).sort(),
      beforeFix.observations.map(item => [item.id, item.status]).sort());
    await f.runGit('add', runtimePath);
    await f.runGit('commit', '-qm', 'Owned changed runtime candidate');
    const preparedRevision = await f.runGit('rev-parse', 'HEAD');
    const preparedCycle = await start(f, 'Committed candidate with pending runtime setup');
    await completeAutomaticReview(f, preparedCycle);
    const latePreparation = await persistReport(preparing, cleanupPending);
    const settlingDirectory = path.join(f.root, 'late-settlement');
    const settlingMarker = path.join(settlingDirectory, 'instance-owner.txt');
    await fs.mkdir(settlingDirectory);
    const setup = await execute(process.execPath, [runtimePath, 'smoke', settlingMarker],
      { cwd: f.repo, timeout: 15_000 });
    assert.equal(await fs.readFile(settlingMarker, 'utf8'), String(JSON.parse(setup.stdout).pid));

    await fs.appendFile(path.join(f.repo, runtimePath), '\nexport const cliBuild = 3;\n');
    await f.runGit('add', runtimePath);
    await f.runGit('commit', '-qm', 'Candidate reviewed while prior teardown is pending');
    const nextRevision = await f.runGit('rev-parse', 'HEAD');
    const committedCycle = await start(f, 'Committed changed CLI candidate');
    await completeAutomaticReview(f, committedCycle);
    assert.notEqual(nextRevision, preparedRevision);
    assert.notEqual(committedCycle.id, preparedCycle.id);
    await assert.rejects(fs.rmdir(settlingDirectory), { code: 'ENOTEMPTY' });
    const lateSettlement = await persistReport({
      status: 'Blocked', reason: 'The candidate changed before this runtime attempt could be validated.',
    }, {
      status: 'Failed', reason: 'The original runtime directory still contains its owned marker.',
      settles: latePreparation.runtimeReport.id,
    });
    const { runtimeReport: settled, unresolvedCleanupReportId: settledRef } = lateSettlement;
    assert.equal(settled.sourceRevision, preparedRevision,
      'The linked teardown must retain the preparation source even after the new candidate passes Review');
    assert.equal(settled.cycleId, preparedCycle.id);
    assert.equal(settled.reviewId, undefined);
    assert.equal(settled.runtimeEvidenceDigest, undefined);
    assert.equal(lateSettlement.runtimeReady, false);
    assert.equal(settledRef, settled.id);
    assert.match(lateSettlement.section, /Diagnostic only.*cannot be published/u);
    await assert.rejects(prepareDraft(settled.id, nextRevision), { code: 'STALE' });

    const blockedCurrent = await persistReport({
      status: 'Blocked', reason: 'The new candidate runtime was not started while earlier teardown remained unresolved.',
    }, notNeeded);
    assert.equal(blockedCurrent.runtimeReport.cycleId, committedCycle.id);
    assert.equal(blockedCurrent.unresolvedCleanupReportId, settledRef);
    const currentDraft = await prepareDraft(blockedCurrent.runtimeReport.id, nextRevision);
    assert.match(currentDraft.body, /\*\*Runtime testing: Blocked\*\*/u);
    for (const reference of [settledRef, priorCandidateCleanup.runtimeReport.id]) {
      assert.ok(currentDraft.body.includes(`\`${reference}\``));
    }
    const { proof: freshRuntime, cleanup: freshCleanup } = await runLocalRuntime(f, committedCycle, 'smoke');
    await recordReadiness(f.store, freshRuntime);
    const currentReport = await persistReport(completed, freshCleanup);
    assert.equal(currentReport.runtimeReport.cycleId, committedCycle.id);
    assert.equal(currentReport.sourceRevision, nextRevision);
    assert.equal(currentReport.testingStatus, 'Passed');
    assert.equal(currentReport.cleanupStatus, 'Failed');
    assert.equal(currentReport.runtimeReady, false);
    assert.equal(currentReport.unresolvedCleanupReportId, settledRef);
    assert.deepEqual(await archivedReport(priorCandidateCleanup.runtimeReport.id), priorCandidateCleanup.runtimeReport);
    const currentSecondary = await persistReport(completed, notNeeded, 'secondary');
    assert.match(currentSecondary.section, /Other work-item members' runtime cleanup is unresolved:\*\*\n- Failed: `primary`/u);
    assert.deepEqual((await signOffSecondary(currentSecondary.runtimeReport)).gaps, ['RUNTIME_CLEANUP_FAILED:primary']);
    await fs.unlink(settlingMarker);
    await fs.rmdir(settlingDirectory);
    const currentResolution = await persistReport(completed, resolve(currentReport.unresolvedCleanupReportId));
    assert.equal(currentResolution.runtimeReady, true);
    assert.equal(currentResolution.unresolvedCleanupReportId, undefined);
    const refreshedSecondary = await persistReport(completed, notNeeded, 'secondary');
    assert.notEqual(refreshedSecondary.runtimeReport.id, currentSecondary.runtimeReport.id);
    assert.equal(refreshedSecondary.runtimeReady, true);
    assert.doesNotMatch(refreshedSecondary.section, /Other work-item members|merge sign-off is blocked/u);
    assert.equal((await signOffSecondary(refreshedSecondary.runtimeReport)).ready, true);

    const ownedBeforeOptOut = path.join(f.root, 'runtime-owned-before-opt-out.txt');
    try {
      await fs.writeFile(ownedBeforeOptOut, 'runtime fixture owner', { flag: 'wx' });
      const beforeOptOut = await persistReport(completed, uncertain);
      const cleanupResolution = resolve(beforeOptOut.unresolvedCleanupReportId);
      await handleHook(f.store, 'sessionStart', { cwd: f.repo, sessionId: f.sessionId, source: 'resume' },
        { startup: { unattended: false } });
      const interactiveCycle = await start(f, 'Resume interactively with earlier runtime cleanup pending');
      assert.notEqual(interactiveCycle.automaticReview, true);
      const peerSignOff = await signOffSecondary();
      assert.equal(peerSignOff.ready, false);
      assert.deepEqual(peerSignOff.gaps, ['RUNTIME_CLEANUP_UNVERIFIED:primary']);
      assert.deepEqual(await signOffGaps(undefined, nextRevision), ['RUNTIME_CLEANUP_UNVERIFIED']);
      const resolveOnly = repositoryId => recordRuntimeDraftReport(f.store, {
        workItemId: f.workItemId, sessionId: f.sessionId, repositoryId, cleanup: cleanupResolution,
      });
      await assert.rejects(resolveOnly('secondary'), { code: 'STALE' });
      await fs.unlink(ownedBeforeOptOut);
      await assert.rejects(fs.lstat(ownedBeforeOptOut), { code: 'ENOENT' });
      const cleanupOnly = await resolveOnly('primary');
      assert.equal(cleanupOnly.unresolvedCleanupReportId, undefined);
      assert.equal(cleanupOnly.runtimeReady, false);
      assert.equal(cleanupOnly.runtimeReport.reviewId, undefined);
      assert.deepEqual(await archivedReport(beforeOptOut.runtimeReport.id), beforeOptOut.runtimeReport);
      assert.equal((await signOffSecondary()).ready, true);
      assert.deepEqual(await signOffGaps(undefined, nextRevision), []);
    } finally {
      await fs.rm(ownedBeforeOptOut, { force: true });
    }
  });

});

test('T-231 hosted preflight refuses a revoked runtime grant', async t => {
  const f = await coding(await fixture(t, { compactPath: true }));
  await setPlan(f, unitRow, devRow);
  await fs.mkdir(path.join(f.repo, '.sdlc'), { recursive: true });
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), JSON.stringify({
    defaultBranch: 'refs/heads/main',
    environments: { DEV: { target: 'dev-target', configDigest, allowedStages: ['DEV'] } },
  }));
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Owned candidate');
  await observeFixtureRepository(f, { provider: 'azure-devops' });
  const cycle = await start(f, 'DEV runtime candidate');
  assert.equal((await readiness(f)).gaps[0].code, 'RUNTIME_DEPLOYMENT_MISSING');
  await recordFixtureTests(f.store, cycle, cycleTests(cycle).filter(item => item.level === 'unit'));
  await completeReview(f, cycle);
  const authorization = await grant(f, 'dev-authorization', {
    cycleId: cycle.id, candidateDigest: cycle.candidateDigest, testSpecDigest: cycle.testSpecDigest,
    configDigest, target: 'dev-target', completedStage: 'review',
  });
  const build = await fixtureBuild(f, cycle);
  const artifact = await fixtureArtifact(f, cycle, build);
  const deployment = await fixtureDeployment(f, cycle, artifact, { target: 'dev-target' });
  assert.equal((await readiness(f)).gaps[0].code, 'RUNTIME_EVIDENCE_MISSING');
  const action = { class: 'test', repositoryId: 'primary', environment: 'DEV',
    target: 'dev-target', configDigest, testId: 'T-runtime', owner: 'agent', host: 'dev-host',
    artifactId: artifact.artifactId, deploymentId: deployment.id };
  const prepareRuntime = correlationKey => prepareOperation(f.store, { workItemId: f.workItemId,
    sessionId: f.sessionId, action, request: { toolName: 'fixture_test',
      toolArgs: { action }, cwd: f.repo }, correlationKey,
    intent: 'Observe the exact deployed candidate in the isolated authority fixture',
  });
  const { operation } = await prepareRuntime('runtime-dev-proof');
  await finishFixtureOperation(f, operation);
  assert.equal((await readiness(f)).ready, true);
  await grant(f, 'revocation', { revokes: [authorization.event.id] });
  assert.deepEqual((await readiness(f)).gaps.map(gap => [gap.environment, gap.code]),
    [['DEV', 'RUNTIME_AUTHORITY_MISSING']]);
  const beforeDeniedAttempt = await f.store.records(f.workItemId);
  await assert.rejects(() => prepareRuntime('runtime-denied-before-dispatch'), error =>
    error.code === 'GATE' && error.details.some(finding =>
      finding.rule === 'dev-authorization' && finding.verdict === 'violation'));
  assert.deepEqual(await f.store.records(f.workItemId), beforeDeniedAttempt,
    'Denied preflight must leave no operation to dispatch against the deployment');
});
