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
  }]}],
  "applicability": [{
    "names": ["T-250 an installation contains no word about another agent CLI",
      "T-250 an installation works and answers without another agent CLI",
      "T-250 the adapters do not know each other and the shared code knows neither",
      "T-250 a guide gives each reader only its own parts"],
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
    const sdlc = (args, input = '') => new Promise((resolve, reject) => {
      const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:COPILOT|CLAUDE|SDLC)_/iu.test(name)));
      const child = spawn(process.execPath, [path.join(home, 'sdlc', 'bin', 'sdlc.mjs'), ...args],
        { cwd: f.repo, env: { ...env, HOME: user, USERPROFILE: user } });
      let output = '';
      for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
      child.on('error', reject);
      child.on('close', () => resolve(output));
      child.stdin.end(input);
    });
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
