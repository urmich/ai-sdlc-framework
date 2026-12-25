// The rules for the workflow and the download of a real agent CLI.
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readWorkflowPolicySources, validateWorkflowPolicy } from '../../scripts/workflow-policy.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

/** Every system, one pinned version, no credentials. */
export async function assertLanes({ job, packageName }) {
  const workflow = `.github/workflows/${job}.yml`;
  const sources = await readWorkflowPolicySources(root);
  const { workflows } = validateWorkflowPolicy(sources);
  const { session } = workflows.find(item => item.file === workflow).document.jobs;
  const native = workflows.find(item => item.file === '.github/workflows/ci.yml').document.jobs;
  assert.equal(native[job].uses, `./${workflow}`);
  assert.ok(native['all-tests-passed'].needs.includes(job));
  const runners = new Map(Object.values(native).filter(item => item.with?.target)
    .map(item => [item.with.target, item.with.runner]));
  assert.deepEqual(new Map(session.strategy.matrix.include.map(row => [row.target, row.os])), runners);
  assert.equal(runners.size, 4);
  assert.equal(session.if, undefined);
  assert.equal(session['continue-on-error'], undefined);
  assert.equal(session.steps.at(-1).run, 'node --test session.test.mjs');
  assert.doesNotMatch(sources.find(item => item.file === workflow).contents, /secrets\.|github\.token/u);

  const readJson = async file => JSON.parse(await fs.readFile(new URL(`../${job}/${file}`, import.meta.url), 'utf8'));
  const version = (await readJson('package.json')).devDependencies[packageName];
  assert.match(version, /^\d+\.\d+\.\d+$/u);
  const { packages } = await readJson('package-lock.json');
  for (const target of ['linux-x64', 'win32-x64', 'darwin-arm64', 'darwin-x64']) {
    assert.equal(packages[`node_modules/${packageName}-${target}`]?.version, version);
  }
  for (const [name, entry] of Object.entries(packages).filter(([name]) => name)) {
    assert.match(entry.resolved, /^https:\/\/registry\.npmjs\.org\//u, name);
    assert.match(entry.integrity, /^sha512-/u, name);
  }
  return version;
}
