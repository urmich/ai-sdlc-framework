export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["scripts/workflow-policy.mjs"]}],
  "applicability": [{
    "names": ["T-240 the Copilot CLI sessions run on all four lanes with a pinned version and no credentials"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression: the independent Copilot CLI project needs its own lanes, because the shared lanes have no Copilot CLI.",
    "prerequisites": ["Node >=22"]
  }],
  "projects": [{
    "root": "test/copilot-cli",
    "files": ["test/copilot-cli/session.test.mjs"],
    "coverage": "fixture-only",
    "owner": "auto-doc-review",
    "reason": "Runs the packaged framework inside the real Copilot CLI with a scripted model. Needs an integrity-pinned download, so it runs in the Copilot CLI workflow and not in the shared lanes.",
    "command": ["node", "--test", "session.test.mjs"],
    "prerequisites": ["npm registry access for the locked Copilot CLI packages", "Git"]
  }],
  "groups": [{
    "root": "T-240 the Copilot CLI sessions run on all four lanes with a pinned version and no credentials",
    "dependsOn": [],
    "minimumSlots": 1,
    "exclusiveResources": []
  }]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readWorkflowPolicySources, validateWorkflowPolicy } from '../scripts/workflow-policy.mjs';

const WORKFLOW = '.github/workflows/copilot-cli.yml';
const root = fileURLToPath(new URL('..', import.meta.url));
const readJson = async file => JSON.parse(await fs.readFile(new URL(file, import.meta.url), 'utf8'));

test('T-240 the Copilot CLI sessions run on all four lanes with a pinned version and no credentials', async () => {
  const sources = await readWorkflowPolicySources(root);
  const { document } = validateWorkflowPolicy(sources).workflows.find(item => item.file === WORKFLOW);
  const { session } = document.jobs;
  const native = validateWorkflowPolicy(sources).workflows
    .find(item => item.file === '.github/workflows/ci.yml').document.jobs;
  assert.equal(native['copilot-cli'].uses, `./${WORKFLOW}`);
  assert.ok(native['all-tests-passed'].needs.includes('copilot-cli'));
  const runners = new Map(Object.values(native).filter(job => job.with?.target)
    .map(job => [job.with.target, job.with.runner]));
  assert.deepEqual(new Map(session.strategy.matrix.include.map(row => [row.target, row.os])), runners);
  assert.equal(runners.size, 4);
  assert.equal(session.if, undefined);
  assert.equal(session['continue-on-error'], undefined);
  assert.equal(session.steps.at(-1).run, 'node --test session.test.mjs');
  assert.doesNotMatch(sources.find(item => item.file === WORKFLOW).contents, /secrets\.|github\.token/u);

  const manifest = await readJson('copilot-cli/package.json');
  const lock = await readJson('copilot-cli/package-lock.json');
  const version = manifest.devDependencies['@github/copilot'];
  assert.match(version, /^\d+\.\d+\.\d+$/u);
  const packages = Object.entries(lock.packages).filter(([name]) => name);
  for (const target of ['linux-x64', 'win32-x64', 'darwin-arm64', 'darwin-x64']) {
    assert.equal(lock.packages[`node_modules/@github/copilot-${target}`]?.version, version);
  }
  for (const [name, entry] of packages) {
    assert.match(entry.resolved, /^https:\/\/registry\.npmjs\.org\//u, name);
    assert.match(entry.integrity, /^sha512-/u, name);
  }
});
