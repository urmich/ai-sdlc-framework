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
import { SdlcError, choice, digest, id, newId, now, object, requireThat, text } from './core.mjs';
import { safePath } from './files.mjs';
import { plannedTestOf, readTestResults } from './test-results.mjs';
import { candidateSnapshot, decideTestKind, recordReadiness } from './validation.mjs';
import { UNDECIDED, cycleTests, testKind } from './validation-catalog.mjs';
import { readableExecutionLog, validateRetainedPayload } from './validation-evidence.mjs';
import { evaluateReadiness, normalizeExecutionReport, validationInventoryDigest } from './validation-readiness.mjs';

const VERIFIER = 'sdlc-test-run';
const DEFAULT_TIMEOUT_MINUTES = 30;
const MAX_TIMEOUT_MINUTES = 24 * 60;
const OUTPUT_BYTES = 4000;
const RESULT_BYTES = 32 * 1024 * 1024;
const SHOWN_FAILURES = 20;
const SHOWN_TESTS = 50;
const ERROR_LENGTH = 600;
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
async function runCommand(command, { cwd, timeoutMs, complete = false }) {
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
    let contents = '';
    if (complete) {
      requireThat(size <= RESULT_BYTES, 'CAPACITY',
        'The command printed more than 32 MiB. Let the test tool write its results into a file and name it with --results');
      const all = Buffer.alloc(size);
      await output.read(all, 0, size, 0);
      contents = stripVTControlCharacters(all.toString('utf8'));
    }
    return { exitCode, timedOut: stopped === 'timeout', output: readableOutput(tail, size > tail.length), contents };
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
  if (test.level === 'runtime' && testCheckpoint(test) === 'post-review' && automatic && !artifact) {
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

/** Runs one command and refuses its outcome if it changed the candidate or the file under test. */
async function observe(store, { cycle, command, cwd, artifact, timeoutMs, scope, names, complete }) {
  const file = artifact ? await safePath(cwd, artifact) : null;
  requireThat(!file || (await fs.stat(file).catch(() => null))?.isFile(), 'INPUT', `${artifact} is not a file in the repository`);
  const sha256 = file ? await fileDigest(file) : null;
  const startedAt = now(store.clock);
  const started = performance.now();
  const run = await runCommand(command, { cwd, timeoutMs, complete });
  const durationMs = Math.round(performance.now() - started);
  const finishedAt = now(store.clock);
  requireThat(digest(await scope.snapshot()) === digest(cycle.sources), 'STALE',
    `Running ${names} changed files of the candidate, so its result was not recorded. ` +
    `Let the test write to a path that Git ignores, restore the files, then ${NEW_CYCLE}`);
  requireThat(!file || await fileDigest(file) === sha256, 'STALE',
    `Running ${names} changed ${artifact}, so its result was not recorded`);
  return { ...run, startedAt, finishedAt, durationMs, artifact, sha256 };
}

/** Records what the framework saw. `outcome` gives the status, the assertion and the detail of each test. */
async function record(store, { cycle, tests, conditions, command, run, scope, outcome }) {
  const [{ environment, location, mode, owner }] = tests;
  const executionId = newId('run');
  const { startedAt, finishedAt, artifact, sha256 } = run;
  const outcomes = new Map(tests.map(test => [test.id, outcome(test)]));
  const spec = { schemaVersion: 1, profile: 'local-test-run', cases: tests.map(test => ({
    id: test.id, conditions: conditions.get(test.id), expectedDigest: digest(test.expected), executionId,
    mode, owner, location, checkpoint: testCheckpoint(test), assertions: [outcomes.get(test.id).assertion] })) };
  const context = { candidateDigest: cycle.candidateDigest, testSpecDigest: cycle.testSpecDigest,
    configDigest: cycle.configDigest, inventoryDigest: validationInventoryDigest(spec), sources: cycle.sources,
    profile: spec.profile, environment, location, mode, owner,
    native: { kind: 'native', platform: process.platform, architecture: process.arch,
      image: `${os.type()} ${os.release()}`, toolchain: { node: process.version } },
    producer: { provider: VERIFIER, connection: 'local', scopeRef: 'local', executionRef: executionId,
      attemptKind: 'known', attemptRef: '1' },
    attemptCapability: 'distinct', jobRef: executionId, artifacts: sha256 ? [{ name: artifact, sha256 }] : [] };
  const sequence = (await scope.lastSequence()) + 1;
  const keep = detail => detail && retainable(detail) ? { detail } : {};
  const bytes = Buffer.from(JSON.stringify({ commandSha256: digest(command), exitCode: run.exitCode, timedOut: run.timedOut,
    startedAt, finishedAt, ...keep(run.output) }));
  // A test that had to be stopped never reported an exit code of its own.
  const exitCode = run.timedOut ? null : run.exitCode;
  const report = normalizeExecutionReport(bytes, context, {
    id: VERIFIER,
    normalize: () => ({ schemaVersion: 1, kind: 'test-execution', context, startedAt, finishedAt, observedAt: finishedAt,
      sequence, complete: !run.timedOut, exitCode,
      results: tests.map(test => {
        const { status, assertion, detail } = outcomes.get(test.id);
        return { testId: test.id, assertionId: assertion.id, selector: assertion.selector,
          expectedDigest: digest(test.expected), checkpoint: testCheckpoint(test), status, expectedMet: status === 'Passed',
          observedAt: finishedAt, sourceSequence: sequence, durationMs: run.durationMs, exitCode, ...keep(detail) };
      }) }),
    verify: ({ sourceTime, sourceSequence }) => ({ verifierId: VERIFIER, reportDigest: digest(bytes), context,
      sourceTime, sourceSequence }),
  });
  const evaluation = evaluateReadiness(spec, [report], { profile: spec.profile, executions: [{ id: executionId, context }],
    now: finishedAt, policy: { maxAgeMs: null, revisionPolicy: 'content', verifierIds: [VERIFIER] }, barriers: [] });
  return (await recordReadiness(store, { workItemId: cycle.workItemId, cycleId: cycle.id, evaluation,
    ...(sha256 ? { bindings: tests.map(test => ({ testId: test.id,
      runtimeIdentity: { artifactSha256: sha256, instanceId: executionId, target: 'local' } })) } : {}) })).evidence;
}

async function execute(store, { cycle, group, conditions, timeoutMs, scope }) {
  const { tests, command, cwd, artifact } = group;
  const run = await observe(store, { cycle, command, cwd, artifact, timeoutMs, scope, names: tests.map(test => test.id).join(', ') });
  const passed = run.exitCode === 0 && !run.timedOut;
  // The Test Plan keeps the original text of both, which might not meet the rules for retained evidence.
  const evidence = await record(store, { cycle, tests, conditions, command, run, scope, outcome: test => ({
    status: passed ? 'Passed' : 'Failed', detail: run.output,
    assertion: { id: 'command-exits-with-0', selector: { commandSha256: digest(command),
      ...(retainable(test.implementation) ? { implementation: test.implementation } :
        { implementationSha256: digest(test.implementation) }) } } }) });
  return { testIds: evidence.map(item => item.testId),
    status: evidence.every(item => item.status === 'Passed') ? 'Passed' : 'Failed', command,
    ...(run.timedOut ? { timedOut: true } : { exitCode: run.exitCode }), durationMs: run.durationMs,
    ...(run.sha256 ? { artifact, artifactSha256: run.sha256 } : {}), ...(run.output ? { output: run.output } : {}) };
}

/** The result files under a path, each with what shows that a run wrote it again. */
async function resultFiles(target) {
  const stat = await fs.stat(target).catch(() => null);
  if (!stat) return new Map();
  const files = stat.isDirectory() ?
    (await fs.readdir(target)).filter(name => /\.(?:xml|tap)$/iu.test(name)).sort().map(name => path.join(target, name)) : [target];
  return new Map(await Promise.all(files.map(async file => {
    const { mtimeNs, ctimeNs, size } = await fs.stat(file, { bigint: true });
    return [file, `${mtimeNs}:${ctimeNs}:${size}`];
  })));
}
async function writtenResults(target, before) {
  const written = [...await resultFiles(target)].filter(([file, state]) => before.get(file) !== state).map(([file]) => file);
  let size = 0;
  const contents = [];
  for (const file of written) {
    size += (await fs.stat(file)).size;
    requireThat(size <= RESULT_BYTES, 'CAPACITY', 'The result files are larger than 32 MiB. Run fewer tests at once');
    contents.push(await fs.readFile(file, 'utf8'));
  }
  return { written, contents };
}

const short = (value, length = ERROR_LENGTH) => {
  const readable = readableExecutionLog(value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, '').trim());
  return readable.length > length ? `${readable.slice(0, length)} [shortened]` : readable;
};
const listed = testIds => testIds.length > SHOWN_TESTS ?
  [...testIds.slice(0, SHOWN_TESTS), `and ${testIds.length - SHOWN_TESTS} more`] : testIds;

/** The status that the results give one planned test: every one of them has to pass. */
function judge(results) {
  if (results.some(({ result }) => result.status === 'Failed')) return { status: 'Failed' };
  if (results.some(({ result }) => result.status === 'Skipped')) return { reason: 'At least one of its tests was skipped' };
  if (!results.some(({ explained }) => explained)) return { reason: 'The name of its test is only the ID. Say in the name what it tests' };
  return { status: 'Passed' };
}

/**
 * Runs a command of the agent and reads the results by the names of the tests. The Test Plan does not
 * say how its tests run, and the caller says no outcome: only a result with the ID of the test counts.
 */
async function runNamedTests(store, input, { state, cycle, specification, scope, timeoutMs }) {
  const command = text(input.command, 'command', 2000);
  if (input.kind !== undefined) choice(input.kind, ['unit', 'local', 'runtime'], 'kind of test');
  const { kind } = input;
  const conditions = new Map(specification.traceability.map(row => [row.testId, row.conditions]));
  const undecided = specification.tests.filter(test => test.level === UNDECIDED).map(test => test.id);
  const kindOf = testId => testKind(cycle, testId);
  const passed = tests => new Set(tests.filter(test =>
    currentTestEvidence(cycle, state.records, test, store.clock)?.status === 'Passed').map(test => test.id));
  const before = passed(cycleTests(cycle));
  for (const testId of input.testIds ?? []) requireThat(undecided.includes(testId), 'INPUT',
    `${testId} is not a test of the current Test Plan that a command can run`);
  requireThat(!input.artifact || kind === 'runtime', 'INPUT', '--artifact belongs to --kind runtime');
  if (kind === 'runtime') {
    requireThat(input.artifact || !cycle.automaticReview, 'INPUT',
      'Name the file that the tests run with --artifact, for example the built package');
    requireThat(undecided.some(testId => kindOf(testId) === 'runtime'), 'INPUT',
      'No planned test is set to run after the code review: name it with `sdlc test later --kind runtime --test ID` before that review');
  } else if (kind !== 'unit') {
    const units = undecided.filter(testId => kindOf(testId) === 'unit');
    requireThat(units.length && units.every(testId => before.has(testId)), 'UNIT_FIRST', units.length ?
      `Run the unit tests first. No pass yet: ${listed(units.filter(testId => !before.has(testId))).join(', ')}` :
      'Run the unit tests first, with --kind unit. If the project has no separate unit tests, use it for the fastest tests');
  }
  const member = state.metadata.members.find(item => item.repositoryId === (input.repositoryId ?? state.metadata.coordinatorId));
  requireThat(member, 'INPUT', `${input.repositoryId} is not a repository of this work item`);
  const target = input.results === undefined ? null : path.resolve(member.root, text(input.results, 'results path'));
  const earlier = target ? await resultFiles(target) : null;
  const run = await observe(store, { cycle, command, cwd: member.root, artifact: input.artifact, timeoutMs, scope,
    names: 'the tests', complete: !target });
  const { written, contents } = target ? await writtenResults(target, earlier) : { written: null, contents: [run.contents] };
  const all = contents.flatMap(readTestResults);
  const leaves = all.filter(result => !result.failedInside);

  const found = new Map();
  const apart = new Set();
  for (const result of all) {
    const planned = plannedTestOf(result, undecided);
    if (!planned || (input.testIds && !input.testIds.includes(planned.testId))) continue;
    if (kind === 'runtime' && kindOf(planned.testId) !== 'runtime') continue;
    // A test that was set apart stays apart, unless this run names it and its new kind.
    if (kind !== 'runtime' && ['runtime', 'DEV', 'STAGING'].includes(kindOf(planned.testId)) && !(kind && input.testIds)) {
      if (result.status === 'Failed') apart.add(planned.testId);
      continue;
    }
    found.set(planned.testId, [...(found.get(planned.testId) ?? []), { result, explained: planned.explained }]);
  }
  const missing = (input.testIds ?? []).filter(testId => !found.has(testId))
    .map(testId => ({ testId, reason: 'No result has this ID at the beginning of its name' }));
  const outcomes = new Map();
  for (const [testId, results] of found) {
    const { status, reason } = conditions.get(testId)?.length ? judge(results) :
      { reason: 'Its row in the Test Plan names no acceptance condition by its ID, for example AC-001.1' };
    if (reason) missing.push({ testId, reason });
    else outcomes.set(testId, { status, results });
  }
  const failures = leaves.filter(result => result.status === 'Failed');
  const succeeded = run.exitCode === 0 && !run.timedOut;
  const failed = !succeeded || failures.length > 0;
  // A command that failed may have stopped early, so nothing that it reported counts as a pass.
  const recorded = [...outcomes].filter(([testId, { status }]) => status === 'Failed' ||
    succeeded && !(kind === undefined && kindOf(testId) === 'unit')).map(([testId]) => testId);
  const deciding = [...outcomes.keys()].filter(testId => kind !== undefined || [null, 'observed'].includes(kindOf(testId)));
  if (deciding.length && kind !== 'runtime') {
    await decideTestKind(store, { workItemId: cycle.workItemId, cycleId: cycle.id, kind: kind ?? 'local', testIds: deciding });
  }
  const refreshed = await store.load(cycle.workItemId);
  const current = currentCycle(refreshed.records, refreshed.checkpoint);
  if (recorded.length) await record(store, { cycle: current, conditions, command, run, scope,
    tests: cycleTests(current).filter(test => recorded.includes(test.id)),
    outcome: test => ({ status: outcomes.get(test.id).status,
      detail: short(outcomes.get(test.id).results.map(({ result }) => result.error).find(Boolean) ?? ''),
      assertion: { id: 'named-test', selector: { implementation: test.implementation, commandSha256: digest(command) } } }) });

  const after = await store.load(cycle.workItemId);
  const latest = currentCycle(after.records, after.checkpoint);
  const waiting = cycleTests(latest).filter(test => testCheckpoint(test) === 'pre-review' &&
    currentTestEvidence(latest, after.records, test, store.clock)?.status !== 'Passed').map(test => test.id);
  const passing = [...outcomes.values()].filter(({ status }) => status === 'Passed').length;
  const others = leaves.filter(result => result.status === 'Passed' && !plannedTestOf(result, undecided)).length;
  const unread = !all.length ? target && !written.length ? `The command wrote no result file at ${input.results}. ` :
    'No test result could be read. ' : '';
  if (unread || (!failed && !outcomes.size && !missing.length)) missing.push({ reason: unread ?
    `${unread}Let the test tool write JUnit XML or TAP, to its output or to a file that you name with --results` :
    'No result has the ID of a planned test at the beginning of its name, for example "T-01: the list keeps its order"' });
  const status = failed ? 'Failed' : missing.length ? 'NotRun' : 'Passed';
  return { exitCode: failed ? 1 : missing.length ? 2 : 0, result: {
    cycleId: cycle.id, status, ...(run.timedOut ? { timedOut: true } : { exitCode: run.exitCode }), durationMs: run.durationMs,
    passed: passing, ...(others ? { passedWithoutId: others } : {}),
    ...(failures.length ? { failed: [
      ...failures.slice(0, SHOWN_FAILURES).map(result => ({ name: short(result.name, 200), error: short(result.error) })),
      ...(failures.length > SHOWN_FAILURES ? [{ name: `and ${failures.length - SHOWN_FAILURES} more` }] : [])] } : {}),
    ...(missing.length ? { missing } : {}),
    // The output helps only where no result explains what happened.
    ...((unread || !succeeded && !failures.length) && run.output ? { output: run.output } : {}),
    ...(run.sha256 ? { artifact: input.artifact, artifactSha256: run.sha256 } : {}),
    ...(waiting.length ? { waiting: listed(waiting) } : {}),
    nextAction: apart.size ? `${listed([...apart]).join(', ')} failed, but runs only after the code review. Leave it out of this command, then run the command again.` :
      failed ? `Fix the cause, commit the fix if you may commit, then ${NEW_CYCLE} and run the tests again, unit tests first.` :
      missing.length ? 'Correct what is missing, then run these tests again.' :
        waiting.length ? 'Run the tests that still wait for a pass. For a test that needs the reviewed application while it runs: `sdlc test later`.' :
          'Run `sdlc status` for the next step.' } };
}

/**
 * Runs planned local tests and records what happened. No outcome ever comes from the caller.
 * A Test Plan of an older version names a command for each test; then the caller names none.
 */
export async function runPlannedTests(store, input, { timeoutMs } = {}) {
  object(input, ['workItemId', 'testIds', 'kind', 'command', 'results', 'repositoryId', 'artifact', 'timeoutMinutes'], ['workItemId']);
  const minutes = input.timeoutMinutes ?? DEFAULT_TIMEOUT_MINUTES;
  requireThat(Number.isSafeInteger(minutes) && minutes >= 1 && minutes <= MAX_TIMEOUT_MINUTES, 'INPUT',
    `Allow between 1 and ${MAX_TIMEOUT_MINUTES} minutes for each command`);
  if (input.artifact !== undefined) text(input.artifact, 'artifact path');
  const { state, cycle, specification } = await currentSelection(store, input.workItemId);
  const scope = {
    snapshot: () => candidateSnapshot(state.metadata, state.manifest),
    lastSequence: async () => (await store.load(input.workItemId)).records
      .find(record => record.id === cycle.id)?.lastEvidenceSequence ?? 0,
  };
  const named = specification.tests.some(test => test.level === UNDECIDED);
  requireThat(named || ['command', 'results', 'repositoryId'].every(name => input[name] === undefined), 'INPUT',
    'This Test Plan names the command of each test itself, so leave out --command, --results and --repository');
  if (!named && input.kind !== undefined) choice(input.kind, ['unit', 'local', 'runtime'], 'kind of test');
  requireThat(input.command !== undefined || specification.tests.some(test => test.level !== UNDECIDED), 'INPUT',
    'Name the command that runs the tests, for example `sdlc test run --kind unit --command "npm test"`');
  if (input.command !== undefined) {
    return runNamedTests(store, input, { state, cycle, specification, scope, timeoutMs: timeoutMs ?? minutes * 60_000 });
  }
  const planned = cycleTests(cycle).filter(test => test.level !== UNDECIDED && testKind(cycle, test.id) === null);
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
  } else {
    const kindOf = test => ['unit', 'runtime'].includes(test.level) ? test.level : 'local';
    selected = planned.filter(test => testCheckpoint(test) === 'pre-review' && !passed.has(test.id) &&
      (input.kind === undefined || kindOf(test) === input.kind));
  }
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
