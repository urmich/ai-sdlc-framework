export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/planned-tests.mjs", "src/cli.mjs", "src/cli-arguments.mjs", "src/artifacts.mjs", "src/validation.mjs"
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
  }]}],
  "applicability": [{
    "names": ["T-241 planned tests run with their reviewed commands, unit tests first, and record the outcome",
      "T-241 a failed test is recorded with its output and stops the tests that depend on it",
      "T-241 a run refuses results that the reviewed plan and frozen candidate do not support",
      "T-241 a run stops its processes on a timeout or interrupt and does not wait for leftovers",
      "T-241 a post-review runtime test records the exact file that it ran"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression for running planned commands through each platform's shell, stopping whole process trees and admitting only observed results.",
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
import { currentCycle } from '../src/authority.mjs';
import { digest } from '../src/core.mjs';
import { runPlannedTests } from '../src/planned-tests.mjs';
import { startCycle } from '../src/validation.mjs';
import { readTestEvidence } from '../src/validation-evidence.mjs';
import { artifact, cli, coding, completeReview, fixture } from './helpers.mjs';
import { ownedReservationPreload } from './fixtures/owned-reservations.mjs';

const HEADER = '# Plan\n| ID | Requirements | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Command | Status |\n' +
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |\n';
const row = (id, command, { level = 'unit', checkpoint = 'pre-review', mode = 'automated', owner = 'agent',
  location = 'local', conditions = 'FR-001 AC-001.1', implementation = `checks/${id}.mjs` } = {}) =>
  `| ${id} | ${conditions} | local | ${level} | ${checkpoint} | ${mode} | ${owner} | ${location} | It works | ${implementation} | ${command} | NotRun |\n`;

// Every check adds its arguments to a log outside the repository, so the log shows what really ran.
async function project(t, rows, checks = {}) {
  const f = await fixture(t);
  const log = path.join(f.root, 'runs.log');
  const write = (name, body) => fs.writeFile(path.join(f.repo, 'checks', `${name}.mjs`),
    `import fs from 'node:fs';\nfs.appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(' ') + '\\n');\n${body}\n`);
  await fs.mkdir(path.join(f.repo, 'checks'));
  for (const [name, body] of Object.entries({ pass: '', ...checks })) await write(name, body);
  await coding(f, { testPlan: HEADER + rows.join('') });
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
  const execution = await cli(f, [...args, '--work-item', f.workItemId]);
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
