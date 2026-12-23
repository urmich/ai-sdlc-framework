export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/hosts.mjs", "src/claude-settings.mjs", "src/install.mjs", "src/cli.mjs", "packaging/standalone/runtime.mjs"
  ]}],
  "plannedCases": [{"id": "T-243", "selectors": [{
    "name": "T-243 the installation for Claude Code changes only what it owns",
    "parents": []
  }, {
    "name": "T-243 settings.json keeps the user's content through install, repair and uninstall",
    "parents": []
  }, {
    "name": "T-243 installations for Copilot and Claude Code do not touch each other",
    "parents": []
  }]}, {"id": "T-247", "selectors": [{
    "name": "T-247 the installed instructions speak of their own host only",
    "parents": []
  }, {
    "name": "T-247 two hosts respect each other's worktrees in one repository",
    "parents": []
  }]}, {"id": "T-249", "selectors": [{
    "name": "T-249 the standalone launcher leaves Claude Code to npm",
    "parents": []
  }]}],
  "applicability": [{
    "names": ["T-243 the installation for Claude Code changes only what it owns",
      "T-243 settings.json keeps the user's content through install, repair and uninstall",
      "T-243 installations for Copilot and Claude Code do not touch each other",
      "T-247 the installed instructions speak of their own host only",
      "T-247 two hosts respect each other's worktrees in one repository",
      "T-249 the standalone launcher leaves Claude Code to npm"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "claude-code-support",
    "reason": "PR-only regression with owned Claude Code and Copilot homes, without starting either CLI.",
    "prerequisites": ["Node >=22", "Git"]
  }]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { requireCopilot } from '../packaging/standalone/runtime.mjs';
import { settingsWithHooks, settingsWithoutHooks } from '../src/claude-settings.mjs';
import { CLAUDE_HOOKS, HOSTS, selectHost } from '../src/hosts.mjs';
import { cleanInstall, distribution, doctor, install, uninstall } from '../src/install.mjs';
import { resume } from '../src/recovery.mjs';
import { Store } from '../src/store.mjs';
import { captureUserInput, fixture } from './helpers.mjs';

const GUIDANCE = '# Personal guidance\n\nKeep this paragraph.\n';
const HOOKS = { Stop: [{ hooks: [{ type: 'command', command: 'say done' }] }],
  SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'user-command' }] }] };
const SETTINGS = { permissions: { allow: ['Bash(npm test)'] }, hooks: HOOKS, model: 'opus' };

const claudeHome = (f, name = 'Claude config with spaces') => {
  const home = path.join(f.root, name);
  return { home, store: new Store(home, { host: HOSTS.claude }), entry: path.join(home, 'sdlc', 'bin', 'sdlc.mjs'),
    settings: path.join(home, 'settings.json'), instructions: path.join(home, 'CLAUDE.md') };
};
// Every file below a folder with its content, without the framework's own records and locks.
async function contents(root) {
  const files = await fs.readdir(root, { recursive: true, withFileTypes: true });
  return Object.fromEntries(await Promise.all(files.filter(file => file.isFile()).map(async file => {
    const name = path.join(file.parentPath, file.name);
    return [path.relative(root, name), (await fs.readFile(name)).toString('base64')];
  }).sort()));
}
const run = (command, args, { cwd, env = {}, input = '' }) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { cwd, env: { ...process.env, COPILOT_HOME: '', CLAUDE_CONFIG_DIR: '', ...env } });
  let stdout = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.on('error', reject);
  child.on('close', code => resolve({ code, stdout }));
  child.stdin.end(input);
});

test('T-243 the installation for Claude Code changes only what it owns', async t => {
  const f = await fixture(t, { initialize: false });
  const { home, store, entry, settings, instructions } = claudeHome(f);
  await fs.mkdir(path.join(home, 'projects'), { recursive: true });
  await fs.writeFile(settings, `${JSON.stringify(SETTINGS, null, 4)}\n`);
  await fs.writeFile(instructions, GUIDANCE);
  await fs.writeFile(path.join(home, 'projects', 'session.jsonl'), 'A session of Claude Code\n');
  const before = await contents(home);

  // The settings are the last file before the manifest. If that cannot be written, everything is restored.
  const manifest = path.join(home, 'sdlc', 'install-manifest.json');
  await assert.rejects(install(store, { fault: async relative => {
    if (relative === 'settings.json') await fs.mkdir(path.join(manifest, 'blocked'), { recursive: true });
  } }), { code: 'INSTALL_FAILED' });
  await fs.rm(manifest, { recursive: true });
  assert.equal(await fs.readFile(settings, 'utf8'), `${JSON.stringify(SETTINGS, null, 4)}\n`);
  assert.equal(await fs.readFile(instructions, 'utf8'), GUIDANCE);

  const result = await install(store);
  assert.deepEqual([result.entry, result.nextAction.includes('Restart Claude Code')], [entry, true]);
  assert.deepEqual((await install(store)).changedFiles, []);
  const health = await doctor(store);
  assert.deepEqual(health.findings, []);
  assert.match(health.adapter.contract, /Claude Code \d/u);
  await assert.rejects(fs.lstat(path.join(home, 'hooks')), { code: 'ENOENT' });

  // Claude Code starts these commands without a shell. Broken input never stops it.
  const { hooks } = JSON.parse(await fs.readFile(settings, 'utf8'));
  for (const [event] of CLAUDE_HOOKS) {
    const { command, args } = hooks[event].at(-1).hooks[0];
    const call = input => run(command, args, { cwd: f.repo, input });
    const { code, stdout } = await call(JSON.stringify({ session_id: 'native', cwd: f.repo, hook_event_name: event,
      ...(event === 'SessionStart' ? { source: 'startup' } : {}), ...(event === 'UserPromptSubmit' ? { prompt: 'Explain this.' } : {}),
      ...(event.includes('Tool') ? { tool_name: 'Read', tool_input: { file_path: instructions } } : {}) }));
    assert.equal(code, 0, event);
    assert.equal(JSON.parse(stdout).hookSpecificOutput?.hookEventName, event === 'SessionStart' ? event : undefined, event);
    if (event === 'PreToolUse') assert.deepEqual(await call('{broken'), { code: 0, stdout: '{}\n' });
  }

  // The agent runs the installed copy without options.
  const receipt = JSON.parse((await run(process.execPath, [entry, 'receipt', 'latest'],
    { cwd: f.repo, env: { CLAUDE_CODE_SESSION_ID: 'native' } })).stdout);
  assert.equal(receipt.sessionId, 'native', JSON.stringify(receipt));
  assert.equal((await fs.stat(store.sessionPath('native'))).isFile(), true);

  assert.equal((await uninstall(store)).uninstalled, true);
  assert.deepEqual(JSON.parse(await fs.readFile(settings, 'utf8')), SETTINGS);
  assert.equal((await fs.stat(store.sessionPath('native'))).isFile(), true, 'Records survive an uninstall');
  await install(store);
  await uninstall(store, { purge: true });
  // Like in Copilot's file, the blank line before the block stays.
  assert.equal((await fs.readFile(instructions, 'utf8')).trimEnd(), GUIDANCE.trimEnd());
  await fs.writeFile(instructions, GUIDANCE);
  assert.deepEqual(await contents(home), before);
});

test('T-243 settings.json keeps the user\'s content through install, repair and uninstall', async t => {
  const f = await fixture(t, { initialize: false });
  const { home, store, entry, settings, instructions } = claudeHome(f);
  const read = async () => JSON.parse(await fs.readFile(settings, 'utf8'));
  const write = value => fs.writeFile(settings, typeof value === 'string' ? value : JSON.stringify(value));

  // Order and indentation stay, and the framework's own groups come last.
  const tabs = Buffer.from(JSON.stringify(SETTINGS, null, '\t'));
  const added = settingsWithHooks(home, tabs);
  assert.match(added.toString(), /^\{\n\t"permissions"/u);
  assert.deepEqual(Object.keys(JSON.parse(added)), ['permissions', 'hooks', 'model']);
  assert.deepEqual(JSON.parse(added).hooks.SessionStart[0], HOOKS.SessionStart[0]);
  assert.equal(settingsWithHooks(home, added), added);
  assert.equal(settingsWithoutHooks(home, added).toString(), `${tabs}\n`);
  // Another home on this machine keeps its hooks.
  const both = settingsWithHooks(path.join(f.root, 'other'), added);
  assert.equal(settingsWithoutHooks(path.join(f.root, 'other'), both).toString(), added.toString());

  // A file that only the framework needed disappears with it.
  await install(store);
  await uninstall(store);
  await assert.rejects(fs.lstat(settings), { code: 'ENOENT' });
  await assert.rejects(fs.lstat(instructions), { code: 'ENOENT' });

  // Unreadable settings, or an instruction block that the user changed, stop the installation first.
  for (const broken of ['{"hooks": ', '[]', '{"hooks":[]}', '{"hooks":{"Stop":{}}}', '{"hooks":{"Stop":[{"hooks":{}}]}}']) {
    await write(broken);
    await assert.rejects(install(store), { code: 'SETTINGS_INVALID' }, broken);
    assert.equal(await fs.readFile(settings, 'utf8'), broken);
    await assert.rejects(fs.lstat(entry), { code: 'ENOENT' });
  }

  // The user moves one of our hooks into their own group, removes one, changes one and turns all hooks off.
  await write(SETTINGS);
  await install(store);
  const changed = await read();
  changed.hooks.SessionStart[0].hooks.push(...changed.hooks.SessionStart.pop().hooks);
  delete changed.hooks.PreCompact;
  changed.hooks.PostToolUse[0].hooks[0].timeout = 600;
  await write({ ...changed, disableAllHooks: true });
  const { findings } = await doctor(store);
  assert.equal(findings.length, 4, findings.join('\n'));
  for (const phrase of ['Changed hook in settings.json: SessionStart', 'Missing hook in settings.json: PreCompact',
    'Changed hook in settings.json: PostToolUse', 'disableAllHooks']) {
    assert.ok(findings.some(finding => finding.includes(phrase)), phrase);
  }
  assert.deepEqual((await install(store)).changedFiles, ['settings.json']);
  assert.equal((await doctor(store)).findings.length, 1, 'The framework does not turn the hooks on by itself');
  await write({ ...await read(), disableAllHooks: false });
  await fs.writeFile(instructions, (await fs.readFile(instructions, 'utf8')).replace('user-governed', 'agent-governed'));
  const drifted = await fs.readFile(settings, 'utf8');
  await assert.rejects(install(store), { code: 'INSTALL_CONFLICT' });
  assert.equal(await fs.readFile(settings, 'utf8'), drifted);

  // A clean installation starts over, and keeps what is not ours.
  assert.equal((await cleanInstall(store)).purgedExisting, true);
  assert.deepEqual((await doctor(store)).findings, []);
  await uninstall(store, { purge: true });
  assert.deepEqual(await read(), { ...SETTINGS, disableAllHooks: false });
});

test('T-243 installations for Copilot and Claude Code do not touch each other', async t => {
  const f = await fixture(t, { initialize: false });
  const claude = claudeHome(f);
  await install(f.store);
  const copilot = await contents(f.home);
  const manifest = JSON.parse(await fs.readFile(path.join(f.home, 'sdlc', 'install-manifest.json'), 'utf8'));
  assert.deepEqual(Object.keys(manifest).sort(),
    ['files', 'instructionsBlock', 'instructionsOriginallyExisted', 'owner', 'schemaVersion', 'version']);
  await install(claude.store);
  await uninstall(claude.store);
  assert.deepEqual(await contents(f.home), copilot);
  await install(claude.store);
  const installed = await contents(claude.home);
  await uninstall(f.store);
  assert.deepEqual(await contents(claude.home), installed);

  // A home belongs to one host. With `--home` alone, its manifest says which one.
  const wrong = new Store(claude.home);
  for (const operation of [install, uninstall]) await assert.rejects(operation(wrong), { code: 'HOST_MISMATCH' });
  await assert.rejects(selectHost({ host: 'copilot', home: claude.home }), { code: 'HOST_MISMATCH', message: /--host claude/u });
  assert.equal((await selectHost({ home: claude.home })).host, HOSTS.claude);
  assert.equal((await selectHost({ home: path.join(f.root, 'new') })).host, HOSTS.copilot);
  assert.deepEqual(await selectHost({}, { executingCopy: path.dirname(path.dirname(claude.entry)) }),
    { host: HOSTS.claude, home: claude.home });
  await assert.rejects(selectHost({ host: 'other' }), { code: 'INPUT' });

  // Without a home, the variable of the host decides.
  const { stdout } = await run(process.execPath, [path.resolve('bin/sdlc.mjs'), 'doctor', '--host', 'claude'],
    { cwd: f.repo, env: { CLAUDE_CONFIG_DIR: claude.home, COPILOT_HOME: f.home } });
  assert.deepEqual([JSON.parse(stdout).home, JSON.parse(stdout).installed], [claude.home, true]);
});

test('T-247 the installed instructions speak of their own host only', async t => {
  const f = await fixture(t, { initialize: false });
  const guidance = async host => {
    const { files, block } = await distribution(path.join(f.root, host.id), undefined, host);
    const own = [...files].filter(([name]) => /^skills\/|^sdlc\/(?:instructions|templates)\/|^sdlc\/lifecycle-intent\.md$/u.test(name));
    assert.ok(own.length > 12);
    return new Map([...own.map(([name, content]) => [name, content.toString('utf8')]), [host.instructionsFile, block]]);
  };
  const [claude, copilot] = [await guidance(HOSTS.claude), await guidance(HOSTS.copilot)];
  const foreign = {
    claude: /copilot|\bask_user\b|autopilot|task_complete|(?<!code)(?<![\w-])\/review\b/iu,
    copilot: /claude|AskUserQuestion|\/code-review|run_in_background/iu,
  };
  for (const [id, files] of Object.entries({ claude, copilot })) {
    for (const [name, text] of files) {
      // Projects may keep their own guidance in these files, whichever agent works on them.
      const own = text.replaceAll('`.github/copilot-instructions.md`', '').replaceAll('`CLAUDE.md`', '');
      assert.doesNotMatch(own, foreign[id], `${id}: ${name}`);
      assert.doesNotMatch(own, /\{\{/u, `${id}: ${name} has an open placeholder`);
    }
  }
  assert.match(claude.get('CLAUDE.md'), /Claude Code `\/code-review`[\s\S]*claude-code:\/code-review/u);
  assert.match(claude.get('CLAUDE.md'), /`CLAUDE_CODE_SESSION_ID`/u);
  assert.match(copilot.get('copilot-instructions.md'), /GitHub Copilot CLI `\/review`/u);
  assert.match(copilot.get('copilot-instructions.md'), /`COPILOT_AGENT_SESSION_ID`/u);
});

test('T-247 two hosts respect each other\'s worktrees in one repository', async t => {
  const f = await fixture(t, { initialize: false, linkedWorktree: true, compactPath: true });
  const claude = claudeHome(f, 'c');
  await claude.store.ready();
  const begin = async (store, sessionId, workItemId) => {
    await captureUserInput(store, { sessionId, input: 'Add the component' });
    return store.init({ workItemId, sessionId, repositoryId: 'primary', cwd: f.repo });
  };
  const { handleHook } = await import('../src/hooks.mjs');
  await handleHook(claude.store, 'sessionStart', { sessionId: 'claude-1', cwd: f.repo, source: 'startup' }, { startup: { unattended: true } });
  await begin(claude.store, 'claude-1', 'wi-claude');
  await assert.rejects(() => begin(f.store, 'copilot-1', 'wi-copilot'), { code: 'BINDING', message: /sdlc worktree list/u });
  const { reservations } = await f.store.listReservations(f.repo);
  assert.deepEqual(reservations.map(({ workItemId, home, thisHome }) => [workItemId, home, thisHome]),
    [['wi-claude', claude.store.home, false]]);
  // The records of the work item stay in the home that made them.
  await assert.rejects(() => resume(f.store, { cwd: f.repo, sessionId: 'copilot-1' }),
    { code: 'BINDING', message: /no records of work item wi-claude.*another agent CLI/u });
  assert.equal((await claude.store.load('wi-claude')).checkpoint.workItemId, 'wi-claude');
});

test('T-249 the standalone launcher leaves Claude Code to npm', async t => {
  const f = await fixture(t, { initialize: false });
  const claude = claudeHome(f);
  await assert.rejects(requireCopilot({ host: 'claude' }), /npx ai-sdlc-framework@latest install --host claude/u);
  await requireCopilot({ home: claude.home });
  await install(claude.store);
  await assert.rejects(requireCopilot({ home: claude.home }), { code: 'HOST_MISMATCH' });
});
