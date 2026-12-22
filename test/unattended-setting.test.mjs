export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/unattended.mjs", "src/hooks.mjs", "src/cli.mjs", "src/cli-arguments.mjs", "src/store.mjs"
  ]}],
  "plannedCases": [{"id": "T-242", "selectors": [{
    "name": "T-242 only a person can save the unattended setting, and it is validated when it is saved",
    "parents": []
  }, {
    "name": "T-242 the saved setting applies only to sessions that start without a person",
    "parents": []
  }, {
    "name": "T-242 the hook recognizes a Copilot process that was started without a person",
    "parents": []
  }, {
    "name": "T-242 an automatic answer to ask_user is not recorded as user input",
    "parents": []
  }, {
    "name": "T-242 initialization names a missing default branch before any work",
    "parents": []
  }]}],
  "applicability": [{
    "names": ["T-242 only a person can save the unattended setting, and it is validated when it is saved",
      "T-242 the saved setting applies only to sessions that start without a person",
      "T-242 the hook recognizes a Copilot process that was started without a person",
      "T-242 an automatic answer to ask_user is not recorded as user input",
      "T-242 initialization names a missing default branch before any work"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression for the saved user setting and for reading each platform's process list, without starting Copilot.",
    "prerequisites": ["Node >=22", "Git"]
  }]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { activeStartupGeneration } from '../src/doc-review.mjs';
import { exists, readJson } from '../src/files.mjs';
import { handleHook } from '../src/hooks.mjs';
import { startedUnattended, unattendedCommand, unattendedStartup } from '../src/unattended.mjs';
import { captureUserInput, cli, fixture } from './helpers.mjs';

const execute = promisify(execFile);
// These tests may themselves run in an agent's shell.
delete process.env.COPILOT_AGENT_SESSION_ID;
const settingsFile = f => path.join(f.home, 'sdlc', 'runtime', 'settings.json');
const PROMPT = 'Add CSV export and explain the -p option of copilot -p';

// The setting belongs to an installed framework.
async function installed(t, options) {
  const f = await fixture(t, { initialize: false, ...options });
  await fs.mkdir(path.join(f.home, 'sdlc'), { recursive: true });
  await fs.writeFile(path.join(f.home, 'sdlc', 'install-manifest.json'), '{}\n');
  return f;
}
const generation = async (f, sessionId = f.sessionId) =>
  activeStartupGeneration(await readJson(f.store.sessionPath(sessionId), { optional: true }));
const on = (f, reviewer) => unattendedCommand(f.store, 'on', reviewer, {});

test('T-242 only a person can save the unattended setting, and it is validated when it is saved', async t => {
  const f = await fixture(t, { initialize: false });
  const run = async (...args) => (await cli(f, ['unattended', ...args, '--home', f.home])).json;
  assert.deepEqual(await run('status'), { unattended: false });
  assert.equal((await run('on')).error.code, 'INSTALL', 'A wrong home cannot silently keep the setting');
  await fs.writeFile(path.join(f.home, 'sdlc', 'install-manifest.json'), '{}\n');

  assert.deepEqual(await run('on', '--model', 'gpt-6.3-astra', '--reasoning-effort', 'HIGH'),
    { unattended: true, model: 'gpt-6.3-astra', reasoningEffort: 'high' });
  assert.deepEqual(await run(), { unattended: true, model: 'gpt-6.3-astra', reasoningEffort: 'high' });
  assert.deepEqual(await run('on'), { unattended: true }, 'Switching it on again without a reviewer clears the old one');
  const saved = await fs.readFile(settingsFile(f), 'utf8');
  for (const args of [['on', '--model', 'not a model'], ['on', '--reasoning-effort', 'extreme'], ['maybe'],
    ['off', '--model', 'gpt-6.3-astra']]) {
    assert.equal((await run(...args)).error.code, 'INPUT', args.join(' '));
  }
  assert.equal((await cli(f, ['status', '--model', 'gpt-6.3-astra', '--home', f.home])).json.error.code, 'INPUT');

  // Copilot marks the shell of its agent. The agent may look there, but not change the setting.
  process.env.COPILOT_AGENT_SESSION_ID = 'agent-session';
  try {
    for (const value of ['on', 'off']) assert.equal((await run(value)).error.code, 'AUTHORITY');
    assert.deepEqual(await run('status'), { unattended: true });
  } finally { delete process.env.COPILOT_AGENT_SESSION_ID; }
  assert.equal(await fs.readFile(settingsFile(f), 'utf8'), saved);
  assert.deepEqual(await run('off'), { unattended: false });
});

test('T-242 the saved setting applies only to sessions that start without a person', async t => {
  const f = await installed(t);
  const start = async (sessionId, payload) => {
    const { additionalContext } = await handleHook(f.store, 'sessionStart', { sessionId, cwd: f.repo, source: 'startup', ...payload });
    return { additionalContext, enabled: (await generation(f, sessionId)).enabled };
  };
  assert.equal((await start('off-without-person', { attended: false })).enabled, false);
  assert.equal(await exists(settingsFile(f)), false, 'A session never creates the setting');

  await on(f, { model: 'gpt-6.3-astra' });
  const unattended = await start('without-person', { attended: false });
  assert.equal(unattended.enabled, true);
  assert.ok(unattended.additionalContext.includes(path.join(f.home, 'sdlc', 'instructions', 'unattended.md')));
  assert.match(unattended.additionalContext, /model=gpt-6\.3-astra/u);
  const attended = await start('with-person', { attended: true });
  assert.equal(attended.enabled, false);
  assert.doesNotMatch(attended.additionalContext, /unattended/iu);

  // A person who resumes the session takes the approvals back; the next run without one continues.
  assert.equal((await start('without-person', { source: 'resume', attended: true })).enabled, false);
  assert.equal((await start('without-person', { source: 'resume', attended: false })).enabled, true);
  await unattendedCommand(f.store, 'off', {}, {});
  assert.equal((await generation(f, 'without-person')).enabled, true, 'A running session keeps the mode it started with');

  // Nothing but an explicit answer or a recognized process counts.
  await on(f);
  for (const commandLines of [() => [], () => ['/usr/bin/other-agent -p task'], () => { throw new Error('no process list'); }]) {
    assert.deepEqual(await unattendedStartup(f.store, { attended: 'no' }, { commandLines }),
      { settings: { unattended: false }, undetermined: true });
  }
  assert.deepEqual(await unattendedStartup(f.store, {}, { commandLines: () => ['/bin/copilot -p task'] }),
    { settings: { unattended: true }, undetermined: false });
});

test('T-242 the hook recognizes a Copilot process that was started without a person', async t => {
  for (const [command, expected] of [
    [`/opt/node_modules/@github/copilot-linux-x64/copilot -p ${PROMPT} --allow-all`, true],
    [`/home/me/My Tools/copilot -C ../app --prompt=${PROMPT}`, true],
    ['"C:\\Program Files\\copilot\\copilot.exe" --autopilot --yolo -p "Add CSV export"', true],
    ['node C:\\npm\\node_modules\\@github\\copilot\\npm-loader.js -sp "Add CSV export"', true],
    [`copilot -i ${PROMPT}`, false],
    [`copilot --interactive ${PROMPT}`, false],
    ['copilot --resume', false],
    ['copilot', false],
    ['copilot --prompt-cache on', false],
    ['node /home/me/.copilot/sdlc/bin/sdlc.mjs hook sessionStart -p x', null],
    ['/bin/bash -c ./copilot-helper -p x', null],
  ]) assert.equal(startedUnattended([command]), expected, command);
  assert.equal(startedUnattended(['sh -c hook', 'copilot -i outer question', 'copilot -p further out']), false,
    'The nearest Copilot process decides');

  // A real process called copilot starts the installed hook command, as Copilot does.
  const f = await installed(t);
  await on(f);
  const copilot = path.join(f.root, process.platform === 'win32' ? 'copilot.exe' : 'copilot');
  if (process.platform === 'win32') await fs.copyFile(process.execPath, copilot);
  else await fs.symlink(process.execPath, copilot);
  const host = path.join(f.root, 'host.mjs');
  await fs.writeFile(host, `import { spawnSync } from 'node:child_process';
const sessionId = process.argv.at(-1);
const result = spawnSync(${JSON.stringify(process.execPath)}, [${JSON.stringify(path.resolve('bin/sdlc.mjs'))},
  'hook', 'sessionStart', '--home', ${JSON.stringify(f.home)}],
{ input: JSON.stringify({ sessionId, cwd: ${JSON.stringify(f.repo)}, source: 'new' }), encoding: 'utf8' });
process.stdout.write(result.stdout + result.stderr);
`);
  for (const [option, expected] of [['-p', true], ['-i', false]]) {
    const sessionId = `session${option}`;
    const { stdout } = await execute(copilot, [host, option, PROMPT, sessionId], { cwd: f.repo });
    assert.equal((await generation(f, sessionId))?.enabled, expected, stdout);
    assert.equal(stdout.includes('Unattended mode is on'), expected);
    assert.doesNotMatch(stdout, /could not tell/u);
  }
});

test('T-242 an automatic answer to ask_user is not recorded as user input', async t => {
  const f = await installed(t);
  await on(f);
  const answer = async (sessionId, textResultForLlm) => {
    await handleHook(f.store, 'postToolUse', { sessionId, cwd: f.repo, toolName: 'ask_user',
      toolArgs: { question: 'Which format?' }, toolResult: { resultType: 'success', textResultForLlm } });
    return (await readJson(f.store.sessionPath(sessionId))).lastReceiptId;
  };
  const start = async (sessionId, attended) => {
    await handleHook(f.store, 'sessionStart', { sessionId, cwd: f.repo, source: 'startup', attended });
    await handleHook(f.store, 'userPromptSubmitted', { sessionId, cwd: f.repo, prompt: 'Add CSV export' });
    return (await readJson(f.store.sessionPath(sessionId))).lastReceiptId;
  };
  const automatic = 'User responded: The user is not available to respond and will review your work later.';
  const prompt = await start('without-person', false);
  assert.equal(await answer('without-person', automatic), prompt);
  assert.equal(await answer('without-person', 'User responded: yes'), prompt, 'No person can answer in this session');
  const attended = await start('with-person', true);
  assert.equal(await answer('with-person', automatic), attended);
  assert.notEqual(await answer('with-person', 'User responded: Use semicolons'), attended, 'A person\'s answer still counts');
});

test('T-242 initialization names a missing default branch before any work', async t => {
  const f = await installed(t, { linkedWorktree: true });
  await on(f);
  await handleHook(f.store, 'sessionStart', { sessionId: f.sessionId, cwd: f.repo, source: 'startup', attended: false });
  await captureUserInput(f.store, { sessionId: f.sessionId, input: PROMPT });
  const init = () => f.store.init({ workItemId: f.workItemId, sessionId: f.sessionId, repositoryId: 'primary', cwd: f.repo });
  assert.match((await init()).warning, /git ls-remote --symref origin HEAD[\s\S]*"defaultBranch":"refs\/heads\/main"/u);
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), '{"schemaVersion":1,"defaultBranch":"refs/heads/main"}\n');
  assert.equal((await init()).warning, undefined);
});
