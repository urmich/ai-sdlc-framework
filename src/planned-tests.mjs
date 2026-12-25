import { execFile, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify, stripVTControlCharacters } from 'node:util';
import { assurancePending, currentCycle, currentTestEvidence, testCheckpoint } from './authority.mjs';
import { resolveTestSpecification } from './artifacts.mjs';
import { SdlcError, digest, id, newId, now, object, requireThat, text } from './core.mjs';
import { safePath } from './files.mjs';
import { candidateSnapshot, recordReadiness } from './validation.mjs';
import { cycleTests } from './validation-catalog.mjs';
import { readableExecutionLog, validateRetainedPayload } from './validation-evidence.mjs';
import { evaluateReadiness, normalizeExecutionReport, validationInventoryDigest } from './validation-readiness.mjs';

const VERIFIER = 'sdlc-test-run';
const DEFAULT_TIMEOUT_MINUTES = 30;
const MAX_TIMEOUT_MINUTES = 24 * 60;
const OUTPUT_BYTES = 4000;
const STOP_GRACE_MS = 5000;
const INTERRUPTS = ['SIGINT', 'SIGTERM', 'SIGHUP'];
const NEW_CYCLE = 'start a new validation cycle with `sdlc cycle start`';

async function stopProcessTree(child) {
  if (process.platform === 'win32') {
    await promisify(execFile)('taskkill', ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true })
      .catch(() => child.kill());
    return;
  }
  // False once the group is gone. macOS reports EPERM while its last member is being reaped.
  const signalGroup = signal => {
    try { process.kill(-child.pid, signal); return true; }
    catch (error) {
      if (!['ESRCH', 'EPERM'].includes(error.code)) throw error;
      return false;
    }
  };
  // Give the test a chance to clean up after itself.
  const deadline = Date.now() + STOP_GRACE_MS;
  for (let running = signalGroup('SIGTERM'); running && Date.now() < deadline; running = signalGroup(0)) await delay(50);
  signalGroup('SIGKILL');
}

function recordedExit(code, signal) {
  const actual = code ?? 128 + (os.constants.signals[signal] ?? 0);
  // Windows reports a crash as a 32-bit status, which the evidence format does not hold.
  return actual >= -128 && actual <= 255 ? actual : 1;
}

// Output goes to a file, so a process that the test leaves behind cannot hold
// the run open, and a talkative test cannot exhaust memory.
async function runCommand(command, { cwd, timeoutMs }) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'sdlc-test-'));
  const output = await fs.open(path.join(directory, 'output'), 'w+');
  let stopping;
  let stopped;
  let child;
  const stop = reason => {
    stopped ??= reason;
    stopping ??= stopProcessTree(child);
  };
  const interrupts = INTERRUPTS.map(name => [name, () => stop(name)]);
  let timer;
  try {
    // Before the test starts: an interrupt must never end this process and leave the test running.
    for (const [name, handler] of interrupts) process.on(name, handler);
    // The platform shell runs the command, as npm does for a package script.
    child = spawn(command, { cwd, shell: true, windowsHide: true, detached: process.platform !== 'win32',
      stdio: ['ignore', output.fd, output.fd] });
    const exited = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code, signal) => resolve(recordedExit(code, signal)));
    });
    timer = setTimeout(() => stop('timeout'), timeoutMs);
    const exitCode = await exited;
    await stopping;
    requireThat(!stopped || stopped === 'timeout', 'INTERRUPTED',
      'The run was interrupted, so the result of the running test was not recorded. Run `sdlc test run` again.');
    const { size } = await output.stat();
    const tail = Buffer.alloc(Math.min(size, OUTPUT_BYTES));
    await output.read(tail, 0, tail.length, size - tail.length);
    return { exitCode, timedOut: stopped === 'timeout', output: readableOutput(tail, size > tail.length) };
  } finally {
    clearTimeout(timer);
    for (const [name, handler] of interrupts) process.off(name, handler);
    await output.close();
    // Windows keeps the file while a process that the test left behind has it open.
    await fs.rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {});
  }
}

function readableOutput(bytes, truncated) {
  let contents = stripVTControlCharacters(new TextDecoder().decode(bytes)).replace(/\r\n?/gu, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, '').trim();
  // The first line of a cut-off output is incomplete.
  if (truncated) contents = `[Earlier output is not shown]\n${contents.slice(contents.indexOf('\n') + 1)}`;
  return readableExecutionLog(contents);
}

// Retained evidence has stricter content rules than what the agent gets to read.
function retainable(contents) {
  try { validateRetainedPayload(contents); return true; }
  catch (error) {
    if (!(error instanceof SdlcError)) throw error;
    return false;
  }
}

async function fileDigest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

function blocker(test, plan, artifact, automatic) {
  if (test.environment !== 'local' || !['pre-review', 'post-review'].includes(testCheckpoint(test))) {
    return `It belongs to the ${testCheckpoint(test)} checkpoint, not to a local test run`;
  }
  if (test.mode !== 'automated' || test.owner !== 'agent') return `It is ${test.mode} and belongs to the ${test.owner}`;
  if (!/^local$/iu.test(test.location)) return `Its Location is ${test.location}, not local`;
  if (!plan?.command) return 'Its row in the Test Plan has no Command';
  if (!plan.conditions.length) return 'Its row in the Test Plan names no acceptance condition by its ID, for example AC-001.1';
  if (test.level === 'runtime' && automatic && !artifact) {
    return 'Name the file that it runs with --artifact, for example the built package';
  }
  if (test.level === 'runtime' && !retainable(test.implementation)) {
    return 'Its Implementation cannot be kept as evidence: name the test without braces or anything that looks like a secret';
  }
  return null;
}

async function currentSelection(store, workItemId) {
  const state = await store.load(workItemId);
  const cycle = currentCycle(state.records, state.checkpoint);
  requireThat(cycle && state.checkpoint.phase === 'coding', 'STALE',
    `There is no current validation cycle: ${NEW_CYCLE} during Coding`);
  requireThat(!assurancePending(cycle, state.records), 'STALE',
    `Something changed since this validation cycle started: ${NEW_CYCLE}`);
  const specification = await resolveTestSpecification(store, workItemId);
  requireThat(specification.digest === cycle.testSpecDigest, 'STALE', `The Test Plan changed: ${NEW_CYCLE}`);
  requireThat(digest(await candidateSnapshot(state.metadata, state.manifest)) === digest(cycle.sources), 'STALE',
    `The candidate changed: ${NEW_CYCLE}`);
  requireThat(/^[a-f0-9]{64}$/u.test(cycle.configDigest), 'INPUT',
    `The configDigest of this validation cycle is not a SHA-256 digest: leave it out and ${NEW_CYCLE}`);
  return { state, cycle, specification };
}

async function execute(store, { cycle, group, conditions, timeoutMs, scope }) {
  const { tests, command, cwd, artifact } = group;
  const [{ environment, location, mode, owner }] = tests;
  const executionId = newId('run');
  const file = artifact ? await safePath(cwd, artifact) : null;
  requireThat(!file || (await fs.stat(file).catch(() => null))?.isFile(), 'INPUT', `${artifact} is not a file in the repository`);
  const sha256 = file ? await fileDigest(file) : null;
  // The Test Plan keeps the original text of both, which might not meet the rules for retained evidence.
  const commandSha256 = digest(command);
  const assertion = test => ({ id: 'command-exits-with-0', selector: { commandSha256,
    ...(retainable(test.implementation) ? { implementation: test.implementation } :
      { implementationSha256: digest(test.implementation) }) } });
  const spec = { schemaVersion: 1, profile: 'local-test-run', cases: tests.map(test => ({
    id: test.id, conditions: conditions.get(test.id), expectedDigest: digest(test.expected), executionId,
    mode, owner, location, checkpoint: testCheckpoint(test), assertions: [assertion(test)] })) };
  const context = { candidateDigest: cycle.candidateDigest, testSpecDigest: cycle.testSpecDigest,
    configDigest: cycle.configDigest, inventoryDigest: validationInventoryDigest(spec), sources: cycle.sources,
    profile: spec.profile, environment, location, mode, owner,
    native: { kind: 'native', platform: process.platform, architecture: process.arch,
      image: `${os.type()} ${os.release()}`, toolchain: { node: process.version } },
    producer: { provider: VERIFIER, connection: 'local', scopeRef: 'local', executionRef: executionId,
      attemptKind: 'known', attemptRef: '1' },
    attemptCapability: 'distinct', jobRef: executionId, artifacts: file ? [{ name: artifact, sha256 }] : [] };
  const startedAt = now(store.clock);
  const started = performance.now();
  const run = await runCommand(command, { cwd, timeoutMs });
  const durationMs = Math.round(performance.now() - started);
  const finishedAt = now(store.clock);
  const names = tests.map(test => test.id).join(', ');
  requireThat(digest(await scope.snapshot()) === digest(cycle.sources), 'STALE',
    `Running ${names} changed files of the candidate, so its result was not recorded. ` +
    `Let the test write to a path that Git ignores, restore the files, then ${NEW_CYCLE}`);
  requireThat(!file || await fileDigest(file) === sha256, 'STALE',
    `Running ${names} changed ${artifact}, so its result was not recorded`);
  const passed = run.exitCode === 0 && !run.timedOut;
  const sequence = (await scope.lastSequence()) + 1;
  const detail = run.output && retainable(run.output) ? { detail: run.output } : {};
  const bytes = Buffer.from(JSON.stringify({ commandSha256, exitCode: run.exitCode, timedOut: run.timedOut,
    startedAt, finishedAt, ...detail }));
  const report = normalizeExecutionReport(bytes, context, {
    id: VERIFIER,
    // A test that had to be stopped never reported an exit code of its own.
    normalize: () => ({ schemaVersion: 1, kind: 'test-execution', context, startedAt, finishedAt, observedAt: finishedAt,
      sequence, complete: !run.timedOut, exitCode: run.timedOut ? null : run.exitCode,
      results: tests.map(test => ({ testId: test.id, assertionId: assertion(test).id, selector: assertion(test).selector,
        expectedDigest: digest(test.expected), checkpoint: testCheckpoint(test), status: passed ? 'Passed' : 'Failed',
        expectedMet: passed, observedAt: finishedAt, sourceSequence: sequence, durationMs,
        exitCode: run.timedOut ? null : run.exitCode, ...detail })) }),
    verify: ({ sourceTime, sourceSequence }) => ({ verifierId: VERIFIER, reportDigest: digest(bytes), context,
      sourceTime, sourceSequence }),
  });
  const evaluation = evaluateReadiness(spec, [report], { profile: spec.profile, executions: [{ id: executionId, context }],
    now: finishedAt, policy: { maxAgeMs: null, revisionPolicy: 'content', verifierIds: [VERIFIER] }, barriers: [] });
  const { evidence } = await recordReadiness(store, { workItemId: cycle.workItemId, cycleId: cycle.id, evaluation,
    ...(file ? { bindings: tests.map(test => ({ testId: test.id,
      runtimeIdentity: { artifactSha256: sha256, instanceId: executionId, target: 'local' } })) } : {}) });
  return { testIds: evidence.map(item => item.testId),
    status: evidence.every(item => item.status === 'Passed') ? 'Passed' : 'Failed', command,
    ...(run.timedOut ? { timedOut: true } : { exitCode: run.exitCode }), durationMs,
    ...(file ? { artifact, artifactSha256: sha256 } : {}), ...(run.output ? { output: run.output } : {}) };
}

/**
 * Runs planned local tests with the commands of the reviewed Test Plan and records what happened.
 * Nothing about a result comes from the caller: it chooses tests, never a command or an outcome.
 */
export async function runPlannedTests(store, input, { timeoutMs } = {}) {
  object(input, ['workItemId', 'testIds', 'artifact', 'timeoutMinutes'], ['workItemId']);
  const minutes = input.timeoutMinutes ?? DEFAULT_TIMEOUT_MINUTES;
  requireThat(Number.isSafeInteger(minutes) && minutes >= 1 && minutes <= MAX_TIMEOUT_MINUTES, 'INPUT',
    `Allow between 1 and ${MAX_TIMEOUT_MINUTES} minutes for each command`);
  if (input.artifact !== undefined) text(input.artifact, 'artifact path');
  const { state, cycle, specification } = await currentSelection(store, input.workItemId);
  const planned = cycleTests(cycle);
  const conditions = new Map(specification.traceability.map(row => [row.testId, row.conditions]));
  const commands = new Map(specification.commands.map(row => [row.testId, row]));
  const blockerFor = test => blocker(test, { ...commands.get(test.id), conditions: conditions.get(test.id) ?? [] },
    input.artifact, cycle.automaticReview);
  const passed = new Set(planned.filter(test =>
    currentTestEvidence(cycle, state.records, test, store.clock)?.status === 'Passed').map(test => test.id));
  let selected;
  if (input.testIds) {
    for (const testId of input.testIds) requireThat(planned.some(test => test.id === id(testId, 'test ID')), 'INPUT',
      `${testId} is not in the current Test Plan`);
    selected = planned.filter(test => input.testIds.includes(test.id));
    const reasons = selected.map(test => [test.id, blockerFor(test)]).filter(([, reason]) => reason);
    requireThat(!reasons.length, 'INPUT', reasons.map(([testId, reason]) => `${testId}: ${reason}`).join('. '));
  } else selected = planned.filter(test => testCheckpoint(test) === 'pre-review' && !passed.has(test.id));
  requireThat(!input.artifact || selected.length && selected.every(test => test.level === 'runtime' &&
    testCheckpoint(test) === 'post-review'), 'INPUT', '--artifact belongs to post-review runtime tests named with --test');

  const remaining = [];
  const groups = new Map();
  for (const test of selected) {
    const reason = blockerFor(test);
    if (reason) { remaining.push({ testId: test.id, reason }); continue; }
    const { command, repositoryId } = commands.get(test.id);
    const unitFirst = testCheckpoint(test) === 'pre-review' && test.level !== 'unit';
    // Tests that name the same command share one run of it.
    const key = digest([repositoryId, command, unitFirst, testCheckpoint(test), test.location]);
    const group = groups.get(key) ?? { tests: [], command: text(command, `Command of ${test.id}`, 2000), unitFirst,
      cwd: state.metadata.members.find(member => member.repositoryId === repositoryId).root, artifact: input.artifact };
    group.tests.push(test);
    groups.set(key, group);
  }
  const units = planned.filter(test => testCheckpoint(test) === 'pre-review' && test.level === 'unit');
  const scope = {
    snapshot: () => candidateSnapshot(state.metadata, state.manifest),
    lastSequence: async () => (await store.load(input.workItemId)).records
      .find(record => record.id === cycle.id)?.lastEvidenceSequence ?? 0,
  };
  const runs = [];
  for (const group of [...groups.values()].sort((left, right) => Number(left.unitFirst) - Number(right.unitFirst))) {
    if (group.unitFirst && !units.every(test => passed.has(test.id))) {
      remaining.push(...group.tests.map(test => ({ testId: test.id, reason: 'All local unit tests must pass first' })));
      continue;
    }
    const run = await execute(store, { cycle, group, conditions, timeoutMs: timeoutMs ?? minutes * 60_000, scope });
    for (const testId of run.testIds) passed[run.status === 'Passed' ? 'add' : 'delete'](testId);
    runs.push(run);
  }
  const failed = runs.some(run => run.status !== 'Passed');
  return { exitCode: failed ? 1 : remaining.length ? 2 : 0, result: {
    cycleId: cycle.id, status: failed ? 'Failed' : remaining.length ? 'NotRun' : 'Passed', runs, remaining,
    nextAction: failed ? `Fix the cause, commit the fix if you may commit, then ${NEW_CYCLE} and run the tests again.` :
      remaining.length ? 'Resolve each remaining test. A changed Test Plan needs its reviews again.' :
        'Run `sdlc status` for the next step.' } };
}
