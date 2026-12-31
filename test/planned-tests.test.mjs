export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/planned-tests.mjs", "src/test-results.mjs", "src/cli.mjs", "src/cli-arguments.mjs", "src/artifacts.mjs", "src/validation.mjs"
  ]}],
  "plannedCases": [{"id": "T-241", "selectors": [{
    "name": "T-241 planned tests run with their reviewed commands, unit tests first, and record the outcome",
    "parents": []
  }, {
    "name": "T-241 a failed test is recorded with its output and stops the tests that depend on it",
    "parents": []
  }, {
    "name": "T-241 a run refuses results that the reviewed plan and frozen candidate do not support",
    "parents": []
  }, {
    "name": "T-241 a run stops its processes on a timeout or interrupt and does not wait for leftovers",
    "parents": []
  }, {
    "name": "T-241 a post-review runtime test records the exact file that it ran",
    "parents": []
  }]}, {"id": "T-269", "selectors": [{
    "name": "T-269 a Test Plan without commands gets its results from the names of the tests",
    "parents": []
  }, {
    "name": "T-269 only a complete pass of every named test counts",
    "parents": []
  }, {
    "name": "T-269 a test moves behind the code review without a change of the Test Plan",
    "parents": []
  }, {
    "name": "T-269 a run changes how a test runs only if it should",
    "parents": []
  }]}, {"id": "T-270", "selectors": [{
    "name": "T-270 results are read from the reports of common test tools",
    "parents": []
  }]}],
  "applicability": [{
    "names": ["T-241 planned tests run with their reviewed commands, unit tests first, and record the outcome",
      "T-241 a failed test is recorded with its output and stops the tests that depend on it",
      "T-241 a run refuses results that the reviewed plan and frozen candidate do not support",
      "T-241 a run stops its processes on a timeout or interrupt and does not wait for leftovers",
      "T-241 a post-review runtime test records the exact file that it ran",
      "T-270 results are read from the reports of common test tools"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression for running planned commands through each platform's shell, stopping whole process trees and admitting only observed results.",
    "prerequisites": ["Node >=22", "Git"]
  }, {
    "names": ["T-269 a Test Plan without commands gets its results from the names of the tests",
      "T-269 only a complete pass of every named test counts",
      "T-269 a test moves behind the code review without a change of the Test Plan",
      "T-269 a run changes how a test runs only if it should"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "core-framework",
    "reason": "PR-only regression for a Test Plan that says only what is tested, with results that the framework reads by the names of the tests.",
    "prerequisites": ["Node >=22", "Git"]
  }]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { registerArtifact } from '../src/artifacts.mjs';
import { currentCycle, stagePassed } from '../src/authority.mjs';
import { digest } from '../src/core.mjs';
import { runPlannedTests } from '../src/planned-tests.mjs';
import { plannedTestOf, readTestResults } from '../src/test-results.mjs';
import { moveTestsAfterReview, recordObservedTest, startCycle } from '../src/validation.mjs';
import { readTestEvidence } from '../src/validation-evidence.mjs';
import { artifact, cli, coding, completeReview, fixture } from './helpers.mjs';
import { ownedReservationPreload } from './fixtures/owned-reservations.mjs';

const BEHAVIOR = '# Plan\n| ID | Requirements | Conditions | What is tested | Expected outcome | Status |\n| --- | --- | --- | --- | --- | --- |\n';
const behavior = (id, tested) => `| ${id} | FR-001 | AC-001.1 | ${tested} | It works | NotRun |\n`;
const HEADER = '# Plan\n| ID | Requirements | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Command | Status |\n' +
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n';
const row = (id, command, { level = 'unit', checkpoint = 'pre-review', mode = 'automated', owner = 'agent',
  location = 'local', conditions = 'FR-001 AC-001.1', implementation = `checks/${id}.mjs` } = {}) =>
  `| ${id} | ${conditions} | local | ${level} | ${checkpoint} | ${mode} | ${owner} | ${location} | It works | ${implementation} | ${command} | NotRun |\n`;

// Every check adds its arguments to a log outside the repository, so the log shows what really ran.
async function project(t, rows, checks = {}, header = HEADER) {
  const f = await fixture(t);
  const log = path.join(f.root, 'runs.log');
  const write = (name, body) => fs.writeFile(path.join(f.repo, 'checks', `${name}.mjs`),
    `import fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' ') + '\\n');\n${body}\n`);
  await fs.mkdir(path.join(f.repo, 'checks'));
  for (const [name, body] of Object.entries({ pass: '', ...checks })) await write(name, body);
  await coding(f, { testPlan: header + rows.join('') });
  Object.assign(f, {
    write,
    start: async input => {
      f.clock.advance(1);
      return (await startCycle(f.store, { workItemId: f.workItemId, cause: 'Candidate', ...input })).cycle;
    },
    replan: async (...replacement) => registerArtifact(f.store, { workItemId: f.workItemId, role: 'test-plan',
      repositoryId: 'primary', path: await artifact(f, 'test-plan', HEADER + replacement.join('')) }),
    run: async (input = {}, options) => (await runPlannedTests(f.store, { workItemId: f.workItemId, ...input }, options)).result,
    ran: async () => (await fs.readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean),
    evidence: async testId => {
      const state = await f.store.load(f.workItemId);
      return readTestEvidence(f.store, { workItemId: f.workItemId, testId,
        cycleId: currentCycle(state.records, state.checkpoint).id });
    },
    statuses: async () => Object.fromEntries((await fs.readFile(path.join(f.repo, 'docs', 'test-plan.md'), 'utf8'))
      .split('\n').filter(line => line.startsWith('| T-')).map(line => {
        const cells = line.split('|').map(cell => cell.trim());
        return [cells[1], cells.at(-2)];
      })),
  });
  await f.start();
  return f;
}
// The installed command uses the real clock, so the fixture catches up with it.
async function installed(f, ...args) {
  const input = typeof args.at(-1) === 'object' ? args.pop() : undefined;
  const execution = await cli(f, [...args, '--work-item', f.workItemId], input);
  f.clock.value = Date.now();
  return execution;
}

test('T-241 planned tests run with their reviewed commands, unit tests first, and record the outcome', async t => {
  const f = await project(t, [
    row('T-flow', 'node checks/pass.mjs "integration test"', { level: 'integration' }),
    row('T-one', '`node checks/pass.mjs units`'), row('T-two', 'node checks/pass.mjs units'),
    row('T-later', 'node checks/pass.mjs workflow', { level: 'workflow', checkpoint: 'post-review' }),
  ]);
  const { code, json } = await installed(f, 'test', 'run', '--timeout-minutes', '5');
  assert.equal(code, 0, JSON.stringify(json));
  assert.equal(json.status, 'Passed');
  assert.deepEqual(json.remaining, []);
  assert.deepEqual(json.runs.map(({ testIds, status, exitCode }) => ({ testIds, status, exitCode })),
    [{ testIds: ['T-one', 'T-two'], status: 'Passed', exitCode: 0 }, { testIds: ['T-flow'], status: 'Passed', exitCode: 0 }]);
  assert.deepEqual(await f.ran(), ['units', 'integration test'], 'Tests that share a command share its run');
  assert.deepEqual(await f.statuses(), { 'T-flow': 'Passed', 'T-one': 'Passed', 'T-two': 'Passed', 'T-later': 'NotRun' });
  const { status, observations: [observation] } = await f.evidence('T-flow');
  assert.equal(status, 'Passed');
  assert.equal(observation.owner, 'agent');

  assert.deepEqual((await f.run()).runs, [], 'A passed test does not run again');
  assert.deepEqual((await f.run({ testIds: ['T-one'] })).runs.map(run => run.testIds), [['T-one']]);
  assert.deepEqual(await f.ran(), ['units', 'integration test', 'units']);
});

test('T-241 a failed test is recorded with its output and stops the tests that depend on it', async t => {
  // Test runners print objects and quotes, and a command may contain them too.
  const f = await project(t, [row('T-sum', `node checks/sum.mjs "sum {token: 'x'}"`,
    { implementation: "checks/sum.mjs :: token: {'a': 1}" }), row('T-other', 'node checks/pass.mjs other'),
    row('T-flow', 'node checks/pass.mjs flow', { level: 'integration' })],
  { sum: `console.log('x'.repeat(100) + '\\n' + 'earlier line\\n'.repeat(1000));
console.log("\\u001b[31mexpected 4, got 5\\u001b[0m\\n{\\n  code: 'ERR_ASSERTION',\\n  actual: { sum: '5' }\\n}");
console.log("API_TOKEN=abcdef0123456789\\n{ api_token: 'abcdef0123456789' }\\nlast line");
process.exitCode = 3;` });
  const { code, json } = await installed(f, 'test', 'run');
  assert.equal(code, 1);
  assert.equal(json.status, 'Failed');
  assert.match(json.nextAction, /sdlc cycle start/u);
  assert.deepEqual(json.remaining, [{ testId: 'T-flow', reason: 'All local unit tests must pass first' }]);
  const failed = json.runs.find(run => run.testIds.includes('T-sum'));
  assert.equal(failed.exitCode, 3);
  assert.match(failed.output, /^\[Earlier output is not shown\]\nearlier line\n/u);
  assert.match(failed.output, /\nexpected 4, got 5\n\{\n {2}code: 'ERR_ASSERTION',\n {2}actual: \{ sum: '5' \}\n\}\nAPI_TOKEN=\[redacted/u);
  assert.match(failed.output, /\n\[line withheld: it may contain a secret\]\nlast line$/u);
  assert.doesNotMatch(JSON.stringify(json), /abcdef0123456789/u);
  assert.deepEqual(await f.ran(), ["sum {token: 'x'}", 'other'], 'Every unit test runs, so one round shows every failure');
  assert.deepEqual(await f.statuses(), { 'T-sum': 'Failed', 'T-other': 'Passed', 'T-flow': 'NotRun' });
  assert.equal((await f.evidence('T-sum')).status, 'Failed');

  // The fix is a new candidate, so every test runs again.
  await f.write('sum', '');
  await assert.rejects(f.run(), { code: 'STALE', message: /The candidate changed/u });
  await f.start();
  assert.equal((await f.run()).status, 'Passed');
  assert.deepEqual((await f.ran()).slice(2), ["sum {token: 'x'}", 'other', 'flow']);
});

test('T-241 a run refuses results that the reviewed plan and frozen candidate do not support', async t => {
  const rows = [row('T-unit', 'node checks/pass.mjs unit'), row('T-silent', ''),
    row('T-person', 'node checks/pass.mjs person', { mode: 'manual', owner: 'user' }),
    row('T-remote', 'node checks/pass.mjs remote', { location: 'build-farm' }),
    row('T-untraced', 'node checks/pass.mjs untraced', { conditions: 'FR-001' }),
    row('T-crash', 'no-such-command-anywhere', { level: 'integration' })];
  const f = await project(t, rows, { write: "fs.writeFileSync('generated.txt', String(process.pid));" });
  const blocked = await installed(f, 'test', 'run');
  assert.equal(blocked.code, 2);
  assert.equal(blocked.json.status, 'NotRun');
  assert.deepEqual(Object.fromEntries(blocked.json.remaining.map(item => [item.testId, item.reason])), {
    'T-silent': 'Its row in the Test Plan has no Command', 'T-person': 'It is manual and belongs to the user',
    'T-remote': 'Its Location is build-farm, not local',
    'T-untraced': 'Its row in the Test Plan names no acceptance condition by its ID, for example AC-001.1',
    'T-crash': 'All local unit tests must pass first',
  });
  assert.deepEqual(await f.ran(), ['unit']);
  await assert.rejects(f.run({ testIds: ['T-silent'] }), { code: 'INPUT', message: /T-silent: .* no Command/u });
  await assert.rejects(f.run({ testIds: ['T-unknown'] }), { code: 'INPUT' });
  await assert.rejects(f.run({ artifact: 'checks/pass.mjs' }), { code: 'INPUT' });
  await assert.rejects(f.run({ timeoutMinutes: 0 }), { code: 'INPUT' });
  const inline = await installed(f, 'status', '--test', 'T-unit');
  assert.equal(inline.json.error.code, 'INPUT');

  // The agent cannot swap a command after the reviewed plan was selected.
  await f.replan(row('T-unit', 'exit 0'));
  await assert.rejects(f.run(), { code: 'STALE', message: /The Test Plan changed/u });

  // An unknown command is a failure, and a result never survives a candidate that its test changed.
  await f.replan(row('T-unit', 'node checks/pass.mjs unit'), rows.at(-1));
  await f.start();
  const crashed = await f.run();
  assert.deepEqual(crashed.runs.map(run => run.status), ['Passed', 'Failed']);
  assert.notEqual(crashed.runs[1].exitCode, 0);
  await f.replan(row('T-write', 'node checks/write.mjs write'));
  await f.start();
  await assert.rejects(f.run(), { code: 'STALE', message: /T-write changed files of the candidate/u });
  await fs.rm(path.join(f.repo, 'generated.txt'));
  assert.equal((await f.evidence('T-write')).status, 'NotRun');
  await f.start({ configDigest: 'configuration-revision' });
  await assert.rejects(f.run(), { code: 'INPUT', message: /configDigest/u });
});

const running = pid => {
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw error; }
};
async function eventually(condition) {
  for (const deadline = Date.now() + 120_000; Date.now() < deadline; await delay(50)) {
    const value = await condition();
    if (value) return value;
  }
  return false;
}

test('T-241 a run stops its processes on a timeout or interrupt and does not wait for leftovers', async t => {
  const f = await project(t, [row('T-hang', 'node checks/helper.mjs hang'), row('T-leave', 'node checks/helper.mjs leave')], { helper: `
import { spawn } from 'node:child_process';
import os from 'node:os';
const leave = process.argv[2] === 'leave';
// Windows cannot remove the project while the leftover process has its working directory there.
const helper = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120_000)'],
  { stdio: 'inherit', detached: leave, windowsHide: true, ...(leave ? { cwd: os.tmpdir() } : {}) });
fs.writeFileSync('../helper.pid', String(helper.pid));
if (leave) helper.unref();` });
  const pidFile = path.join(f.root, 'helper.pid');
  const helper = async () => Number(await fs.readFile(pidFile, 'utf8').catch(() => 0));

  const { runs: [stopped] } = await f.run({ testIds: ['T-hang'] }, { timeoutMs: 8000 });
  assert.equal(stopped.status, 'Failed');
  assert.equal(stopped.timedOut, true);
  assert.equal(stopped.exitCode, undefined, 'A stopped test has no exit code of its own');
  const hung = await helper();
  assert.ok(hung > 0, 'The test must have started its helper process');
  assert.ok(await eventually(() => !running(hung)), 'The helper must stop with its test');
  assert.equal((await f.evidence('T-hang')).status, 'Failed');

  const { runs: [left] } = await f.run({ testIds: ['T-leave'] });
  const leftover = await helper();
  try {
    assert.equal(left.status, 'Passed');
    assert.ok(left.durationMs < 60_000, 'A leftover process that holds the output must not hold the run');
    assert.ok(running(leftover));
  } finally { process.kill(leftover); }
  assert.ok(await eventually(() => !running(leftover)), 'The leftover process must end before its project is removed');

  // Windows cannot deliver a termination signal to another process.
  if (process.platform === 'win32') return;
  await fs.rm(pidFile);
  const child = spawn(process.execPath, [...ownedReservationPreload, path.resolve('bin/sdlc.mjs'), 'test', 'run',
    '--work-item', f.workItemId, '--test', 'T-hang'], { cwd: f.repo, stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, COPILOT_HOME: f.home } });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  const closed = new Promise(resolve => { child.once('close', resolve); });
  const interrupted = await eventually(helper);
  child.kill('SIGTERM');
  assert.ok(interrupted, 'The run must have started its test before it is interrupted');
  assert.equal(await closed, 4);
  assert.equal(JSON.parse(output).error.code, 'INTERRUPTED');
  assert.ok(await eventually(() => !running(interrupted)));
  f.clock.value = Date.now();
  assert.equal((await f.evidence('T-hang')).observations.length, 1, 'An interrupted run records nothing');
});

test('T-241 a post-review runtime test records the exact file that it ran', async t => {
  const f = await project(t, [row('T-unit', 'node checks/pass.mjs unit'),
    row('T-live', 'node dist/app.mjs', { level: 'runtime', checkpoint: 'post-review' })]);
  const app = path.join(f.repo, 'dist', 'app.mjs');
  await fs.writeFile(path.join(f.repo, '.gitignore'), 'dist/\n');
  await fs.mkdir(path.dirname(app));
  await fs.writeFile(app, "console.log('ready');\n");
  const cycle = await f.start();
  assert.equal((await f.run()).status, 'Passed');
  await completeReview(f, cycle);
  const live = { testIds: ['T-live'], artifact: 'dist/app.mjs' };
  await assert.rejects(f.run({ ...live, artifact: 'dist/missing.mjs' }), { code: 'INPUT' });
  await assert.rejects(f.run({ ...live, testIds: ['T-unit'] }), { code: 'INPUT' });
  f.clock.advance(1);
  const { runs: [run] } = await f.run(live);
  assert.equal(run.status, 'Passed');
  assert.equal(run.artifactSha256, digest(await fs.readFile(app)));
  const { observations: [{ runtimeIdentity }] } = await f.evidence('T-live');
  assert.equal(runtimeIdentity.artifactSha256, run.artifactSha256);
  assert.equal(runtimeIdentity.target, 'local');

  await fs.writeFile(app, "import fs from 'node:fs';\nfs.appendFileSync('dist/app.mjs', '// changed');\n");
  await assert.rejects(f.run(live), { code: 'STALE', message: /changed dist\/app\.mjs/u });
});

// A test tool that writes TAP. Each result is a name, or `[name, line that follows "not"]`.
const tool = (...results) => `const results = ${JSON.stringify(results)};
console.log('TAP version 13');
for (const [index, item] of results.entries()) {
  const [name, error] = [item].flat();
  console.log((error ? 'not ok ' : 'ok ') + (index + 1) + ' - ' + name + (error ? '\\n  ---\\n  error: ' + JSON.stringify(error) + '\\n  ...' : ''));
  if (error) process.exitCode = 1;
}`;
const named = { unit: { kind: 'unit', command: 'node checks/unit.mjs' }, flow: { command: 'node checks/flow.mjs' } };

test('T-269 a Test Plan without commands gets its results from the names of the tests', async t => {
  const f = await project(t, [behavior('T-01', 'The history keeps 20 entries'), behavior('T-02', 'Division'), behavior('T-03', 'The page shows the result')],
    { unit: tool('T-01: the history keeps only the last 20 entries', 'T-02: 6/3 gives 2', 'T-02: 5/0 shows an error', 'a helper test'),
      flow: tool('T-01: the history keeps only the last 20 entries', 'T-03: the page shows the result') }, BEHAVIOR);
  await assert.rejects(f.run(), { code: 'INPUT', message: /Name the command that runs the tests/u });
  await assert.rejects(f.run(named.flow), { code: 'UNIT_FIRST', message: /with --kind unit/u });
  assert.deepEqual(await f.ran(), [], 'A refused run starts nothing');

  const { code, json } = await installed(f, 'test', 'run', '--kind', 'unit', '--command', 'node checks/unit.mjs units');
  assert.equal(code, 0, JSON.stringify(json));
  assert.deepEqual([json.status, json.passed, json.passedWithoutId, json.failed, json.waiting], ['Passed', 2, 1, undefined, ['T-03']]);
  assert.equal(json.output, undefined, 'A run whose tests pass costs no output');
  assert.match(json.nextAction, /sdlc test later/u);
  assert.deepEqual(await f.statuses(), { 'T-01': 'Passed', 'T-02': 'Passed', 'T-03': 'NotRun' });

  const flow = await f.run(named.flow);
  assert.deepEqual([flow.status, flow.passed, flow.waiting], ['Passed', 2, undefined]);
  assert.deepEqual(await f.statuses(), { 'T-01': 'Passed', 'T-02': 'Passed', 'T-03': 'Passed' });
  assert.equal((await f.evidence('T-03')).status, 'Passed');

  // The decision how a test runs holds for the next candidate too, and the Test Plan never changed.
  await f.write('pass', '// changed');
  await f.start();
  await assert.rejects(f.run(named.flow), { code: 'UNIT_FIRST', message: /No pass yet: T-01, T-02$/u });
  assert.equal((await f.run(named.unit)).status, 'Passed');
  assert.equal((await f.run(named.flow)).status, 'Passed');
});

test('T-269 only a complete pass of every named test counts', async t => {
  const f = await project(t, ['T-01', 'T-02', 'T-03', 'T-04'].map(id => behavior(id, 'Something')),
    { unit: tool('T-01: adds', 'T-02', 'T-03: divides # SKIP not here'), broken: tool('T-01: adds', ['T-02: subtracts', 'expected 1, got 2'], ['a helper', 'boom']),
      silent: 'console.log("done")', crash: `${tool('T-01: adds')}\nconsole.log('out of memory'); process.exit(7);`,
      lie: "console.log('not ok 1 - T-01: adds')" }, BEHAVIOR);
  const first = await f.run(named.unit);
  assert.deepEqual([first.status, first.passed], ['NotRun', 1]);
  assert.deepEqual(first.missing.map(item => item.testId), ['T-02', 'T-03']);
  assert.match(first.missing[0].reason, /only the ID/u);
  assert.match(first.missing[1].reason, /skipped/u);
  assert.deepEqual(await f.statuses(), { 'T-01': 'Passed', 'T-02': 'NotRun', 'T-03': 'NotRun', 'T-04': 'NotRun' });
  assert.deepEqual((await f.run({ ...named.unit, testIds: ['T-04'] })).missing,
    [{ testId: 'T-04', reason: 'No result has this ID at the beginning of its name' }]);

  const silent = await f.run({ kind: 'unit', command: 'node checks/silent.mjs' });
  assert.equal(silent.status, 'NotRun');
  assert.match(silent.missing[0].reason, /No test result could be read.*JUnit XML or TAP/u);
  assert.equal(silent.output, 'done');
  const crash = await f.run({ kind: 'unit', command: 'node checks/crash.mjs' });
  assert.deepEqual([crash.status, crash.exitCode], ['Failed', 7]);
  assert.match(crash.output, /out of memory/u);

  const broken = await f.run({ kind: 'unit', command: 'node checks/broken.mjs' });
  assert.equal(broken.status, 'Failed');
  assert.deepEqual(broken.failed, [{ name: 'T-02: subtracts', error: 'expected 1, got 2' }, { name: 'a helper', error: 'boom' }]);
  assert.equal(broken.output, undefined);
  assert.equal((await f.statuses())['T-02'], 'Failed');
  // A tool that ends with 0 although a test failed cannot hide it.
  assert.equal((await f.run({ kind: 'unit', command: 'node checks/lie.mjs' })).status, 'Failed');
  assert.equal((await f.statuses())['T-01'], 'Failed');
  await assert.rejects(moveTestsAfterReview(f.store, { workItemId: f.workItemId, kind: 'DEV', testIds: ['T-02'] }),
    { code: 'EVIDENCE', message: /T-02 failed on this candidate/u });
});

test('T-269 a test moves behind the code review without a change of the Test Plan', async t => {
  const f = await project(t, ['T-01', 'T-02', 'T-03', 'T-04'].map(id => behavior(id, 'Something')),
    { unit: tool('T-01: adds'), app: tool('T-02: the built package starts', 'T-01: adds') }, BEHAVIOR);
  await f.run(named.unit);
  const plan = await fs.readFile(path.join(f.repo, 'docs', 'test-plan.md'), 'utf8');
  const moved = await installed(f, 'test', 'later', '--kind', 'runtime', '--test', 'T-02');
  assert.equal(moved.code, 0, JSON.stringify(moved.json));
  await moveTestsAfterReview(f.store, { workItemId: f.workItemId, kind: 'DEV', testIds: ['T-03'] });
  await recordObservedTest(f.store, { workItemId: f.workItemId, testId: 'T-04', status: 'Passed',
    did: 'Looked at the printed page', saw: 'Every line is there' });
  assert.equal(await fs.readFile(path.join(f.repo, 'docs', 'test-plan.md'), 'utf8'),
    plan.replace(/(\| T-04 .*)NotRun/u, '$1Passed'), 'Only the result changes');
  const state = await f.store.load(f.workItemId);
  const cycle = currentCycle(state.records, state.checkpoint);
  assert.deepEqual(cycle.testKinds, { unit: ['T-01'], runtime: ['T-02'], DEV: ['T-03'], observed: ['T-04'] });
  assert.equal(stagePassed(cycle, state.records, 'local', f.clock), true, 'The code review can start');

  const artifactFile = path.join('dist', 'app.txt');
  await fs.mkdir(path.join(f.repo, 'dist'));
  await fs.writeFile(path.join(f.repo, artifactFile), 'the built package');
  await f.start();
  await f.run(named.unit);
  const runtime = await f.run({ kind: 'runtime', command: 'node checks/app.mjs', artifact: artifactFile });
  assert.deepEqual([runtime.status, runtime.passed, runtime.artifactSha256], ['Passed', 1, digest(Buffer.from('the built package'))]);
  assert.equal((await f.evidence('T-02')).status, 'Passed');
  assert.equal((await f.evidence('T-04')).status, 'NotRun', 'A new candidate needs a new look');
});

test('T-269 a run changes how a test runs only if it should', async t => {
  const f = await project(t, ['T-01', 'T-02', 'T-03'].map(id => behavior(id, 'Something')),
    { unit: tool('T-01: adds'), all: tool('T-01: adds', ['T-02: the application starts', 'it does not run']), look: tool('T-03: the page is complete') }, BEHAVIOR);
  const kinds = async () => {
    const state = await f.store.load(f.workItemId);
    return currentCycle(state.records, state.checkpoint);
  };
  await moveTestsAfterReview(f.store, { workItemId: f.workItemId, kind: 'runtime', testIds: ['T-02'] });
  const all = await f.run({ kind: 'unit', command: 'node checks/all.mjs' });
  assert.equal(all.status, 'Failed');
  assert.match(all.nextAction, /^T-02 failed, but runs only after the code review\. Leave it out/u);
  assert.deepEqual([(await kinds()).testKinds, (await f.statuses())['T-02']], [{ runtime: ['T-02'], unit: ['T-01'] }, 'NotRun']);
  await f.run(named.unit);

  // The command itself reads what was done and seen.
  const seen = await installed(f, 'test', 'record', { testId: 'T-03', status: 'Passed', did: 'Looked at the page', saw: 'Every line' });
  assert.equal(seen.code, 0, JSON.stringify(seen.json));
  assert.deepEqual((await kinds()).testKinds, { unit: ['T-01'], runtime: ['T-02'], observed: ['T-03'] });
  // As soon as the test is automated, it is no longer one that somebody only observed.
  assert.equal((await f.run({ command: 'node checks/look.mjs' })).status, 'Passed');
  assert.deepEqual((await kinds()).testKinds, { unit: ['T-01'], runtime: ['T-02'], local: ['T-03'] });
  assert.equal((await f.statuses())['T-03'], 'Passed');

  // The configuration says who tests STAGING, also after it changed.
  const configure = (owner, location) => fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), JSON.stringify({ schemaVersion: 1,
    environments: { STAGING: { target: 'staging-target', configDigest: digest('staging'),
      allowedStages: ['STAGING'], execution: { owner, locations: [location] } } } }));
  await configure('user', 'office');
  await f.start();
  const later = () => moveTestsAfterReview(f.store, { workItemId: f.workItemId, kind: 'STAGING', testIds: ['T-02'] });
  await later();
  assert.deepEqual((await kinds()).stagingExecution, { owner: 'user', location: 'office' });
  await configure('agent', 'local');
  await later();
  assert.deepEqual((await kinds()).stagingExecution, { owner: 'agent', location: 'local' });
  await configure('provider', 'build-farm');
  await f.start();
  assert.deepEqual((await kinds()).stagingExecution, { owner: 'provider', location: 'build-farm' });
});

test('T-270 results are read from the reports of common test tools', async t => {
  const ids = ['T-01', 'T-02', 'T-1'];
  const read = (...reports) => reports.flatMap(readTestResults)
    .map(result => [plannedTestOf(result, ids)?.testId ?? null, result.status, result.error]);
  // pytest
  assert.deepEqual(read(`<?xml version="1.0" encoding="utf-8"?><testsuites><testsuite name="pytest" errors="0" failures="1" skipped="1" tests="3">
<testcase classname="test_calc" name="test_T_01_history_keeps_only_the_last_20" time="0.001" />
<testcase classname="test_calc" name="test_t_02_divides[6/3-2]" time="0.001"><failure message="assert 1 == 2">def test():
&gt;       assert 1 == 2</failure></testcase>
<testcase classname="test_calc" name="test_T_1_on_windows"><skipped type="pytest.skip" message="no &quot;Windows&quot;">x</skipped></testcase></testsuite></testsuites>`),
  [['T-01', 'Passed', ''], ['T-02', 'Failed', 'assert 1 == 2\ndef test():\n>       assert 1 == 2'], ['T-1', 'Skipped', '']]);
  // Jest and Playwright put the names of the groups before the name of the test.
  assert.deepEqual(read(`<testsuites><testsuite name="history"><testcase classname="history T-01: keeps &gt; 20" name="history T-01: keeps &gt; 20"/></testsuite>
<testsuite name="a.spec.ts"><testcase name="division › T-02: 6/3" classname="a.spec.ts"><error message="timed out"><![CDATA[at <page>]]></error></testcase></testsuite></testsuites>`),
  [['T-01', 'Passed', ''], ['T-02', 'Failed', 'timed out\nat <page>']]);
  // Node.js: the tests of a group whose name has the ID belong to it.
  const tap = readTestResults(`TAP version 13
# Subtest: T-01: division
    # Subtest: 6/3 gives 2
    ok 1 - 6/3 gives 2
      ---
      duration_ms: 1
      ...
    # Subtest: 5/0 \\# shows an error
    not ok 2 - 5/0 \\# shows an error
      ---
      error: |-
        Expected values to be equal:

        1 !== 2
      code: 'ERR_ASSERTION'
      ...
    1..2
not ok 1 - T-01: division
  ---
  error: '1 subtest failed'
  ...
ok 2 - T-02: adds # SKIP later
1..2`);
  assert.deepEqual(tap.map(result => [result.name, plannedTestOf(result, ids).testId, result.status, Boolean(result.failedInside)]),
    [['6/3 gives 2', 'T-01', 'Passed', false], ['5/0 # shows an error', 'T-01', 'Failed', false],
      ['T-01: division', 'T-01', 'Failed', true], ['T-02: adds', 'T-02', 'Skipped', false]]);
  assert.equal(tap[1].error, 'Expected values to be equal:\n\n1 !== 2');
  // Vitest opens a group before its tests.
  const vitest = readTestResults(`TAP version 13
1..1
not ok 1 - a.test.js # time=8.96ms {
    1..3
    not ok 1 - T-01: history # time=6.95ms {
        1..3
        ok 1 - keeps 20 # time=1.17ms
        ok 2 - survives a restart # SKIP
        not ok 3 - shows them # time=5.27ms
            ---
            error:
                name: "AssertionError"
                message: "expected 1 to be 2"
            at: "a.test.js:2:120"
            ...
    }
    ok 2 - T-02: keyboard # time=0.47ms {
        1..1
        ok 1 - uses enter # time=0.15ms
    }
    ok 3 - T-1: starts with {  # time=0.07ms
}`);
  assert.deepEqual(vitest.map(result => [result.name, plannedTestOf(result, ids)?.testId ?? null, result.status, Boolean(result.failedInside)]),
    [['a.test.js', null, 'Failed', true], ['T-01: history', 'T-01', 'Failed', true], ['keeps 20', 'T-01', 'Passed', false],
      ['survives a restart', 'T-01', 'Skipped', false], ['shows them', 'T-01', 'Failed', false], ['T-02: keyboard', 'T-02', 'Passed', false],
      ['uses enter', 'T-02', 'Passed', false], ['T-1: starts with {', 'T-1', 'Passed', false]]);
  assert.equal(vitest[4].error, 'expected 1 to be 2');
  for (const [name, expected] of [['T-012: other', null], ['T-01.2: other', null], ['unlike T-01, this adds', null], ['TestT_01_Adds', 'T-01'],
    ['test_T_01_3_items', 'T-01'], ['calc_test.py::test_T_02_adds', 'T-02'], ['T-1: one', 'T-1']]) {
    assert.equal(plannedTestOf({ name, groups: [] }, ids)?.testId ?? null, expected, name);
  }
});
