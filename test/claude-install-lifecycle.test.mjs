export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["src/claude-settings.mjs", "src/install.mjs"]}, {"coverage": "process", "paths": ["src/claude-settings.mjs", "src/hosts.mjs"]}],
  "plannedCases": [{"id": "T-CCS02", "selectors": [
    {"name": "T-CCS02 single-host lifecycle and boundaries", "parents": []},
    {"name": "T-CCS02 clean replacement preserves Copilot runtime when shared modules are missing", "parents": []},
    {"name": "T-CCS02 clean replacement recovers a stale lock without following a Copilot runtime redirect", "parents": []}
  ]}]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fixture } from './helpers.mjs';
import { cleanInstall, doctor, install, uninstall } from '../src/install.mjs';
import { Store } from '../src/store.mjs';

async function runHandler(handler, input) {
  const child = spawn(handler.command, handler.args, { stdio: ['pipe', 'pipe', 'pipe'] });
  const completed = new Promise((resolve, reject) => {
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', (code, signal) => resolve({ stdout, stderr, code, signal }));
  });
  child.stdin.end(input);
  return completed;
}

test('T-CCS02 single-host lifecycle and boundaries', async t => {
  const { root, repo } = await fixture(t, { initialize: false });
  const home = path.join(root, 'Claude config with spaces');
  await fs.mkdir(path.join(home, 'projects'), { recursive: true });
  const settings = path.join(home, 'settings.json');
  const instructions = path.join(home, 'CLAUDE.md');
  const nativeSession = path.join(home, 'projects', 'session.jsonl');
  const customer = { env: { LOCAL_TEST_OPTION: 'preserve' }, hooks: {
    SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'user-local-command' }] }],
    PreCompact: [],
  } };
  const writeSettings = data => fs.writeFile(settings, JSON.stringify(data, null, 2));
  const readSettings = async () => JSON.parse(await fs.readFile(settings, 'utf8'));
  await writeSettings(customer);
  await fs.writeFile(instructions, '# Personal guidance\n\nKeep this paragraph.\n');
  await fs.writeFile(nativeSession, 'Native session placeholder\n');
  const store = new Store(home, { cliHost: 'claude' });
  const entry = path.join(home, 'sdlc', 'bin', 'sdlc.mjs');
  const manifest = path.join(home, 'sdlc', 'install-manifest.json');

  const original = await fs.readFile(settings);
  await assert.rejects(install(store, { fault: relative => {
    if (relative === 'sdlc/install-manifest.json') throw new Error('Injected final write failure');
  } }), { code: 'INSTALL_FAILED' });
  assert.deepEqual(await fs.readFile(settings), original);
  assert.equal(await fs.readFile(instructions, 'utf8'), '# Personal guidance\n\nKeep this paragraph.\n');
  await assert.rejects(fs.lstat(manifest), { code: 'ENOENT' });

  const installation = await install(store);
  assert.equal(installation.entry, entry);
  assert.deepEqual((await install(store)).changedFiles, []);
  const healthy = await doctor(store);
  assert.deepEqual(healthy.findings, []);
  const installed = await readSettings();
  const starts = installed.hooks.SessionStart;
  starts[0].hooks.push(...starts.pop().hooks);
  assert.deepEqual(starts[0].hooks[0], customer.hooks.SessionStart[0].hooks[0]);
  const definitions = healthy.adapter.events;
  for (const event of definitions) {
    const handlers = installed.hooks[event].flatMap(group => group.hooks)
      .filter(handler => handler.args?.[0] === entry);
    assert.equal(handlers.length, 1, event);
    const [handler] = handlers;
    assert.equal(handler.command, process.execPath);
    assert.equal(handler.onFailure, 'continue');
    assert.deepEqual(handler.args.slice(-4), ['--host', 'claude', '--home', home]);
    if (event === 'SessionStart') continue; // The temporary narrowed matcher is checked below.
    const input = { session_id: 'native-adapter', cwd: repo, hook_event_name: event,
      ...(event === 'PreToolUse' ? { tool_name: 'Read', tool_input: { file_path: instructions } } : {}),
      ...(event === 'UserPromptSubmit' ? { prompt: 'Explain this fixture.' } : {}) };
    const result = await runHandler(handler, JSON.stringify(input));
    assert.equal(result.code, 0, `${event}: ${result.stderr}`);
    assert.deepEqual(JSON.parse(result.stdout), {}, event);
  }
  const start = starts[0].hooks.pop();
  await writeSettings({ ...installed, disableAllHooks: true, allowManagedHooksOnly: true,
    hooks: { ...installed.hooks, SessionStart: [{ ...starts[0], hooks: [...starts[0].hooks, start] }] } });
  const drift = await fs.readFile(settings);
  await assert.rejects(install(store), { code: 'INSTALL_CONFLICT' });
  assert.deepEqual(await fs.readFile(settings), drift);
  const findings = (await doctor(store)).findings;
  for (const phrase of ['disableAllHooks', 'allowManagedHooksOnly', 'SessionStart']) {
    assert.ok(findings.some(finding => finding.includes(phrase)), phrase);
  }

  installed.hooks.SessionStart.push({ hooks: [start] });
  await writeSettings(installed);
  const startResult = await runHandler(start,
    JSON.stringify({ session_id: 'native-adapter', cwd: repo, hook_event_name: 'SessionStart', source: 'startup' }));
  assert.equal(startResult.code, 0);
  assert.equal(JSON.parse(startResult.stdout).hookSpecificOutput.hookEventName, 'SessionStart');
  assert.deepEqual(await runHandler(start, '{invalid input'), { code: 0, signal: null, stdout: '{}\n', stderr: '' });
  assert.equal((await uninstall(store)).uninstalled, true);
  assert.deepEqual(await readSettings(), customer);
  assert.equal((await fs.stat(store.sessionPath('native-adapter'))).isFile(), true);

  await install(store);
  await fs.writeFile(settings, '{not-json');
  await assert.rejects(cleanInstall(store), { code: 'SETTINGS_INVALID' });
  assert.equal((await fs.stat(entry)).isFile(), true);
  await writeSettings(installed);
  const replaced = await cleanInstall(store);
  assert.equal(replaced.purgedExisting, true);
  await assert.rejects(fs.lstat(store.sessionPath('native-adapter')), { code: 'ENOENT' });
  assert.deepEqual((await doctor(store)).findings, []);
  await uninstall(store, { purge: true });
  assert.deepEqual(await readSettings(), customer);
  assert.equal(await fs.readFile(nativeSession, 'utf8'), 'Native session placeholder\n');
  await assert.rejects(fs.lstat(store.runtime), { code: 'ENOENT' });
  await assert.rejects(fs.lstat(path.join(home, 'hooks', 'sdlc.json')), { code: 'ENOENT' });
});

test('T-CCS02 clean replacement preserves Copilot runtime when shared modules are missing', async t => {
  const f = await fixture(t, { initialize: false });
  await install(f.store);
  const oldRuntime = path.join(f.store.runtime, 'work-items', 'old', 'private-state.json');
  await fs.mkdir(path.dirname(oldRuntime), { recursive: true });
  await fs.writeFile(oldRuntime, '{"old":true}\n');
  const sourceRoot = path.join(f.root, 'incomplete-package');
  await fs.mkdir(sourceRoot);
  for (const relative of ['assets', 'bin', 'docs', 'src', 'package.json', 'README.md',
    'CONTRIBUTING.md', 'SUPPORT.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md',
    'OWNERSHIP.md', 'RELEASING.md', 'CHANGELOG.md', 'LICENSE']) {
    await fs.cp(path.resolve(relative), path.join(sourceRoot, relative), { recursive: true });
  }
  for (const moduleName of ['claude-review.mjs', 'plan-ownership.mjs']) {
    const missing = path.join(sourceRoot, 'src', moduleName);
    await fs.unlink(missing);
    await assert.rejects(cleanInstall(f.store, { sourceRoot }),
      error => error.code === 'INSTALL' && error.message.includes(`sdlc/src/${moduleName}`));
    assert.equal(await fs.readFile(oldRuntime, 'utf8'), '{"old":true}\n');
    await fs.copyFile(path.resolve('src', moduleName), missing);
  }
});

test('T-CCS02 clean replacement recovers a stale lock without following a Copilot runtime redirect', async t => {
  const f = await fixture(t, { initialize: false });
  await install(f.store);
  const claude = new Store(path.join(f.root, 'separate Claude home'), { cliHost: 'claude' });
  await install(claude);
  const owner = path.join(claude.runtime, 'host.json');
  const ownerBytes = await fs.readFile(owner);
  assert.equal(JSON.parse(ownerBytes).host, 'claude');
  await fs.writeFile(path.join(claude.runtime, 'keep.json'), '{"keep":true}\n');
  await fs.rm(f.store.runtime, { recursive: true });
  await fs.symlink(claude.runtime, f.store.runtime);
  const externalLock = path.join(f.home, '.ai-sdlc-framework.install.lock');
  await fs.writeFile(externalLock, 'x'.repeat(4096));
  const stale = new Date(Date.now() - 5000);
  await fs.utimes(externalLock, stale, stale);

  assert.equal((await cleanInstall(f.store)).purgedExisting, true);
  assert.equal((await fs.lstat(f.store.runtime)).isSymbolicLink(), false);
  assert.deepEqual(await fs.readFile(owner), ownerBytes);
  assert.equal(await fs.readFile(path.join(claude.runtime, 'keep.json'), 'utf8'), '{"keep":true}\n');
});
