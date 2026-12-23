export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/hosts.mjs", "src/host-claude.mjs", "src/host-copilot.mjs", "src/install.mjs", "src/cli.mjs", "src/store.mjs"
  ]}],
  "plannedCases": [{"id": "T-250", "selectors": [{
    "name": "T-250 an installation contains no word about another agent CLI",
    "parents": []
  }, {
    "name": "T-250 an installation works and answers without another agent CLI",
    "parents": []
  }, {
    "name": "T-250 the adapters do not know each other and the shared code knows neither",
    "parents": []
  }, {
    "name": "T-250 a guide gives each reader only its own parts",
    "parents": []
  }, {
    "name": "T-250 the installation guides cover the same topics",
    "parents": []
  }, {
    "name": "T-250 a further agent CLI needs only an adapter of its own",
    "parents": []
  }]}],
  "applicability": [{
    "names": ["T-250 an installation contains no word about another agent CLI",
      "T-250 an installation works and answers without another agent CLI",
      "T-250 the adapters do not know each other and the shared code knows neither",
      "T-250 a guide gives each reader only its own parts",
      "T-250 the installation guides cover the same topics",
      "T-250 a further agent CLI needs only an adapter of its own"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "claude-code-support",
    "reason": "PR-only regression with owned homes, without starting an agent CLI.",
    "prerequisites": ["Node >=22", "Git"]
  }]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_HOST, guideFor, HOSTS, selectHost } from '../src/hosts.mjs';
import { distribution, install } from '../src/install.mjs';
import { Store } from '../src/store.mjs';
import { fixture } from './helpers.mjs';

// The names, files, variables, tools and commands that belong to one agent CLI.
const WORDS = {
  copilot: /copilot|autopilot|\bask_user\b|task_complete|--yolo|(?<!code)(?<![\w.-])\/review\b/iu,
  claude: /claude|anthropic|AskUserQuestion|ExitPlanMode|\/code-review|run_in_background/iu,
};
// Runs a command for a user who has set no variable of an agent CLI.
const run = (entry, args, { cwd, user, input = '' }) => new Promise((resolve, reject) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:COPILOT|CLAUDE|SDLC)_/iu.test(name)));
  const child = spawn(process.execPath, [entry, ...args], { cwd, env: { ...env, HOME: user, USERPROFILE: user } });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  child.on('error', reject);
  child.on('close', () => resolve(output));
  child.stdin.end(input);
});
const others = id => Object.keys(HOSTS).filter(other => other !== id);
const hosts = Object.values(HOSTS);

function assertSpeaksOnlyOf(id, text, where) {
  for (const other of others(id)) {
    const line = text.split('\n').find(value => WORDS[other].test(value));
    assert.equal(line, undefined, `${where}, installed for ${id}, speaks of ${other}`);
  }
}

test('T-250 an installation contains no word about another agent CLI', async t => {
  const f = await fixture(t, { initialize: false });
  assert.deepEqual(Object.keys(WORDS).sort(), Object.keys(HOSTS).sort(), 'Every agent CLI needs its words here');
  for (const host of hosts) {
    const { files, block } = await distribution(path.join(f.root, 'home'), undefined, host);
    // The program is the same for all; the test of the code below covers it.
    const readable = [[host.instructionsFile, Buffer.from(block)], ...files].filter(([name]) => !/^sdlc\/(?:src|bin)\//u.test(name));
    assert.ok(readable.length > 45, 'The guides, instructions, skills, templates and settings are covered');
    for (const [name, content] of readable) {
      const text = content.toString('utf8').replaceAll(JSON.stringify(f.root).slice(1, -1), '').replaceAll(f.root, '');
      assertSpeaksOnlyOf(host.id, text, name);
      assert.doesNotMatch(text, /\{\{[A-Z]|^<!-- (?:for\b|end -->)/mu, `${name} is unfinished`);
    }
    assert.ok(files.has(`sdlc/docs/${host.guide}`), 'The own guide is installed');
    // A command to copy works with the own home: only the default host needs no option.
    const commands = readable.filter(([name]) => name.endsWith('.md')).flatMap(([name, content]) =>
      [...content.toString('utf8').matchAll(/(?:ai-sdlc-framework@latest|\.tgz sdlc|node bin\/sdlc\.mjs) [a-z][^`\n]*/gu)].map(([command]) => [name, command]));
    assert.ok(commands.length > 8);
    const option = host === DEFAULT_HOST ? undefined : host.id;
    for (const [name, command] of commands) assert.equal(/--host (\w+)/u.exec(command)?.[1], option, `${name}: ${command}`);
    for (const other of others(host.id)) assert.ok(!files.has(`sdlc/docs/${HOSTS[other].guide}`));
  }
});

test('T-250 an installation works and answers without another agent CLI', async t => {
  const f = await fixture(t, { initialize: false });
  await Promise.all(hosts.map(async host => {
    // The user has this agent CLI only.
    const user = path.join(f.root, `user of ${host.id}`);
    const home = path.join(user, host.homeDirectory);
    await fs.mkdir(user);
    await install(new Store(home, { host }));
    const sdlc = (args, input) => run(path.join(home, 'sdlc', 'bin', 'sdlc.mjs'), args, { cwd: f.repo, user, input });
    const answers = async () => {
      const outputs = await Promise.all([['help'], ['doctor'], ['worktree', 'list'], ['status', '--work-item', 'missing'],
        ['receipt', 'latest', '--session', 'missing']].map(args => sdlc(args)));
      outputs.push(await sdlc(['hook', 'sessionStart', ...(host.settings ? ['--host', host.id] : [])],
        JSON.stringify({ session_id: 'session-1', sessionId: 'session-1', cwd: f.repo, source: 'startup' })));
      for (const output of outputs) {
        assert.ok(output.trim());
        assertSpeaksOnlyOf(host.id, output.replaceAll(JSON.stringify(f.root).slice(1, -1), ''), 'The answer of a command');
      }
      return outputs;
    };
    assert.equal(JSON.parse((await answers())[1]).home, await fs.realpath(home));
    assert.equal((await new Store(home).ready()).host, host, 'A program that opens the home learns its agent CLI');
    // Without its manifest the installed copy still does not turn to another home.
    await fs.writeFile(path.join(home, 'sdlc', 'install-manifest.json'), '{ damaged');
    await answers();
    assert.equal((await selectHost({ home })).host, host);
    const other = hosts.find(candidate => candidate !== host);
    await assert.rejects(install(new Store(home, { host: other })), { code: 'HOST_MISMATCH' });
    // In a folder of its own, the installed copy uses that folder without an option.
    const chosen = path.join(user, 'chosen folder');
    await install(new Store(chosen, { host }));
    const health = JSON.parse(await run(path.join(chosen, 'sdlc', 'bin', 'sdlc.mjs'), ['doctor'], { cwd: f.repo, user }));
    assert.deepEqual([health.home, health.installed, health.findings], [await fs.realpath(chosen), true, []]);
    // Other programs that run here, such as PowerShell, can add folders of their own.
    const created = await fs.readdir(user);
    for (const other of others(host.id)) assert.ok(!created.includes(HOSTS[other].homeDirectory), `${host.id} created the home of ${other}`);
  }));
});

test('T-250 the adapters do not know each other and the shared code knows neither', async () => {
  const root = new URL('../src/', import.meta.url);
  const adapters = { 'host-copilot.mjs': 'copilot', 'host-claude.mjs': 'claude', 'claude-settings.mjs': 'claude' };
  // These two list what exists: the registry, and the files that an installation needs.
  const lists = { 'hosts.mjs': /^import \{ \w+ \} from '\.\/host-\w+\.mjs';$|^export const (?:HOSTS|DEFAULT_HOST) = /u,
    'install.mjs': /^ +(?:\.\.\.\[)?'[\w', -]+$/u };
  const modules = (await fs.readdir(root, { recursive: true })).filter(name => name.endsWith('.mjs'));
  assert.ok(modules.length > 50);
  for (const name of modules) {
    const text = (await fs.readFile(new URL(name.replaceAll('\\', '/'), root), 'utf8')).split('\n')
      .filter(line => !lists[name]?.test(line)).join('\n')
      // The framework's own names for a question to the user, whichever agent CLI asks it.
      .replaceAll(/\bask_?user(?:question)?\b/gu, '');
    if (adapters[name]) assertSpeaksOnlyOf(adapters[name], text, name);
    else for (const id of Object.keys(WORDS)) assertSpeaksOnlyOf(id, text, name);
  }
});

test('T-250 a guide gives each reader only its own parts', () => {
  const guide = ['Before', '', '<!-- for copilot -->', 'One', '<!-- end -->', '', '<!-- for claude -->', 'Two', '<!-- end -->', '',
    '<!-- for repository -->', 'Both', '<!-- end -->', '', 'After', ''].join('\n');
  assert.equal(guideFor(HOSTS.copilot, guide), 'Before\n\nOne\n\nAfter\n');
  assert.equal(guideFor(HOSTS.claude, guide), 'Before\n\nTwo\n\nAfter\n');
  for (const broken of ['<!-- for claude -->\nTwo\n', 'Two\n<!-- end -->\n', '<!-- for nobody -->\nTwo\n<!-- end -->\n',
    '<!-- for claude -->\n<!-- for copilot -->\nTwo\n<!-- end -->\n<!-- end -->\n']) {
    assert.throws(() => guideFor(HOSTS.claude, broken), { code: 'INSTALL' }, broken);
  }
});

test('T-250 the installation guides cover the same topics', async () => {
  const topics = await Promise.all(hosts.map(async host => (await fs.readFile(new URL(`../docs/${host.guide}`, import.meta.url), 'utf8'))
    .split(/\r?\n/u).filter(line => /^##+ /u.test(line)
      // The archives for a computer without npm exist for the default host only.
      && !(host === DEFAULT_HOST && line === '## Install without npm'))));
  assert.ok(topics[0].length > 20);
  for (const other of topics.slice(1)) assert.deepEqual(other, topics[0]);
});

test('T-250 a further agent CLI needs only an adapter of its own', async t => {
  const f = await fixture(t, { initialize: false });
  const source = path.join(f.root, 'framework');
  const root = path.resolve(import.meta.dirname, '..');
  const { files } = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  for (const name of [...files.filter(file => !file.startsWith('!')), 'package.json', 'LICENSE']) {
    await fs.cp(path.join(root, name), path.join(source, name), { recursive: true });
  }
  // Every text of the adapter is its own, so a text that another adapter lends is noticed.
  const own = (value, name) => typeof value === 'string' ? `Third ${name}` : value;
  const words = Object.fromEntries(Object.entries(DEFAULT_HOST.words).map(([name, value]) => [name, own(value, name)]));
  const adapter = { ...Object.fromEntries(Object.entries(DEFAULT_HOST).filter(([, value]) => typeof value !== 'function')
    .map(([name, value]) => [name, own(value, name)])), id: 'third', homeVariable: 'THIRD_HOME', homeDirectory: '.third',
  instructionsFile: 'THIRD.md', guide: 'installation/third.md', words };
  await fs.writeFile(path.join(source, 'src', 'host-third.mjs'), `export const third = Object.freeze({ ...${JSON.stringify(adapter)},
  typedMessage: message => message, isOwnMessage: () => false, isOwnAnswer: () => false,
  readHook: (event, payload) => ({ event, payload, options: {} }), writeHook: (event, result) => JSON.stringify(result) });\n`);
  const registry = path.join(source, 'src', 'hosts.mjs');
  const listed = (await fs.readFile(registry, 'utf8')).replace(/^import \{ claude \}/mu, "import { third } from './host-third.mjs';\n$&")
    .replace('Object.freeze({ copilot, claude })', 'Object.freeze({ copilot, claude, third })');
  await fs.writeFile(registry, listed);
  await fs.writeFile(path.join(source, 'docs', 'installation', 'third.md'), '# Third: install\n');
  const overview = path.join(source, 'docs', 'installation', 'README.md');
  await fs.writeFile(overview, (await fs.readFile(overview, 'utf8')).replace(/^<!-- for claude -->$/mu,
    '<!-- for third -->\n- [Third](third.md)\n<!-- end -->\n$&'));

  const user = path.join(f.root, 'user');
  const home = path.join(user, 'chosen folder');
  await fs.mkdir(user);
  const sdlc = (entry, ...args) => run(path.join(entry, 'bin', 'sdlc.mjs'), args, { cwd: f.repo, user });
  const installed = JSON.parse(await sdlc(source, 'install', '--host', 'third', '--home', home));
  assert.equal(installed.installed, true, JSON.stringify(installed));
  const copy = path.join(home, 'sdlc');
  const health = await sdlc(copy, 'doctor');
  assert.deepEqual([JSON.parse(health).home, JSON.parse(health).installed, JSON.parse(health).findings], [await fs.realpath(home), true, []]);
  const names = (await fs.readdir(home, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile())
    .map(entry => path.join(entry.parentPath, entry.name)).filter(file => !['src', 'bin'].some(name => file.startsWith(path.join(copy, name))));
  assert.ok(names.length > 45);
  for (const [where, text] of [['doctor', health], ...await Promise.all(names.map(async file => [file, await fs.readFile(file, 'utf8')]))]) {
    // The program is the same for all, and the manifest lists its files.
    assertSpeaksOnlyOf('third', text.replaceAll(JSON.stringify(f.root).slice(1, -1), '').replaceAll(f.root, '')
      .replaceAll(/"sdlc\/src\/[\w/-]+\.mjs":/gu, ''), path.relative(home, where));
  }
  assert.ok(names.includes(path.join(copy, 'docs', 'installation', 'third.md')));
  assert.equal(JSON.parse(await sdlc(source, 'install', '--host', 'claude', '--home', home)).error.code, 'HOST_MISMATCH');
  assert.equal(JSON.parse(await sdlc(copy, 'uninstall')).error, undefined);
  const created = await fs.readdir(user);
  assert.ok(created.includes('chosen folder'));
  for (const unwanted of [adapter.homeDirectory, ...hosts.map(host => host.homeDirectory)]) {
    assert.ok(!created.includes(unwanted), `Only the chosen folder is used, not ${unwanted}`);
  }
});
