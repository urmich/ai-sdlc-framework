export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "process", "paths": ["src/hosts.mjs", "src/cli.mjs"]}],
  "plannedCases": [{"id": "T-CCS05", "selectors": [{"name": "T-CCS05 CLI guides and documented commands", "parents": []}]}]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { checkDocumentation } from '../scripts/check-docs.mjs';
import { installedClaudeCommand } from '../src/core.mjs';
import { checkPackagedDocumentation } from '../src/documentation-links.mjs';
import { distribution } from '../src/install.mjs';
import { fixture } from './helpers.mjs';

const execute = promisify(execFile);

test('T-CCS05 CLI guides and documented commands', async t => {
  const { root, repo } = await fixture(t, { initialize: false });
  const docs = await checkDocumentation();
  assert.deepEqual(docs.diagnostics, []);
  const guide = await fs.readFile(path.join('docs', 'installation', 'claude-code.md'), 'utf8');
  const examples = [...guide.matchAll(process.platform === 'win32' ?
    /^```powershell\n([\s\S]*?)^```/gmu : /^```sh\n([\s\S]*?)^```/gmu)].map(match => match[1]).join('\n');
  assert.match(guide, /2\.1\.295/u);
  assert.match(guide, /#safe-first-use/u);
  assert.match(guide, /user-attested, not vendor-authenticated/u);
  for (const page of ['hooks', 'code-mode', 'settings', 'env-vars', 'memory', 'skills', 'code-review-local', 'tools-reference']) {
    assert.ok(guide.includes(`https://code.claude.com/docs/en/${page}`), page);
  }
  for (const command of ['install', 'doctor', 'update', 'uninstall', 'uninstall --purge', 'install --purge-existing']) {
    assert.ok(examples.includes(` ${command} --host claude --home `), command);
  }
  const checkout = path.resolve('bin', 'sdlc.mjs');
  const run = async (entry, args, env) => {
    const { stdout, stderr } = await execute(process.execPath, [entry, ...args], { cwd: repo, env });
    assert.equal(stderr, '');
    return JSON.parse(stdout);
  };
  const copilot = path.join(root, 'Copilot config');
  const claude = path.join(root, 'Copilot {{NODE_EXECUTABLE}} {{SDLC_HOME}}');
  const env = { ...process.env, COPILOT_HOME: copilot, CLAUDE_CONFIG_DIR: claude };
  for (const [host, home] of [['copilot', copilot], ['claude', claude]]) {
    const flags = host === 'claude' ? ['--host', 'claude', '--home', home] : [];
    const installed = path.join(home, 'sdlc', 'bin', 'sdlc.mjs');
    const payload = await distribution(home, undefined, { cliHost: host });
    assert.match(payload.block, host === 'claude' ? /--host claude/u : /restart Copilot/u);
    if (host === 'claude') {
      assert.ok(payload.block.includes(`--host claude --home ${JSON.stringify(home)}`),
        'A literal marker and host name in the config path must survive rendering');
      assert.ok(payload.block.includes(`\`${installedClaudeCommand('doctor', home)}\``));
      assert.ok(payload.block.includes(`- CLI entry: \`${JSON.stringify(installed)}\``),
        'A substituted entry path must not be scanned for another marker');
    }
    const instructionsFile = host === 'claude' ? 'CLAUDE.md' : 'copilot-instructions.md';
    const packaged = await checkPackagedDocumentation(payload.files, {
      managedInstructions: payload.block, instructionsFile,
    });
    assert.deepEqual(packaged.diagnostics, [], `${host} installed documentation`);
    assert.ok(packaged.edges.has(instructionsFile));
    assert.equal((await run(checkout, ['install', ...flags], env)).installed, true);
    const { stdout: help, stderr: helpError } = await execute(process.execPath,
      [installed, 'help', ...flags], { cwd: repo, env });
    const [selectedHome, otherHome] = host === 'claude' ?
      ['CLAUDE_CONFIG_DIR', 'COPILOT_HOME'] : ['COPILOT_HOME', 'CLAUDE_CONFIG_DIR'];
    assert.equal(helpError, '');
    assert.ok(help.includes(`installed: <${selectedHome}>/sdlc/cli.md`));
    assert.ok(!help.includes(`<${otherHome}>/sdlc/cli.md`));
    const inspection = await run(installed, ['doctor', ...flags], env);
    assert.equal(inspection.home, home);
    assert.deepEqual(inspection.findings, []);
    assert.deepEqual((await run(checkout, ['update', ...flags], env)).changedFiles, []);
    assert.equal((await run(installed, ['uninstall', ...flags], env)).uninstalled, true);
    await assert.rejects(fs.lstat(installed), { code: 'ENOENT' });
  }
});
