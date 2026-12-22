export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["scripts/pr-observer.mjs"]}],
  "applicability": [{
    "names": ["T-PRD020 a pull request description edit leaves the required check unchanged"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "public-readiness",
    "reason": "PR-only regression for the job name that decides whether a run reports the required check.",
    "prerequisites": ["Node >=22"]
  }],
  "groups": [{
    "root": "T-PRD020 a pull request description edit leaves the required check unchanged",
    "dependsOn": [],
    "minimumSlots": 1,
    "exclusiveResources": []
  }]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { inspectWorkflowTrust } from '../scripts/pr-observer.mjs';
import { readWorkflowPolicySources } from '../scripts/workflow-policy.mjs';

const REQUIRED = 'Native producer completeness';
const DESCRIPTION_EDIT = 'Description edit (no tests run)';

test('T-PRD020 a pull request description edit leaves the required check unchanged', async () => {
  const workflows = await readWorkflowPolicySources(fileURLToPath(new URL('..', import.meta.url)));
  const ci = inspectWorkflowTrust(workflows).workflows.find(item => item.file === '.github/workflows/ci.yml').document;

  const expression = /^\$\{\{ (.+) \}\}$/u.exec(ci.jobs['producer-summary'].name)?.[1];
  assert.ok(expression, 'The required check name must depend on the pull request event');
  const reportedName = event => vm.runInNewContext(expression, { github: { event } });
  for (const event of [{}, ...['opened', 'synchronize', 'reopened', 'ready_for_review'].map(action => ({ action })),
    { action: 'edited', changes: { base: { ref: { from: 'other' } } } },
    { action: 'edited', changes: { body: { from: 'old' }, base: { ref: { from: 'other' } } } }]) {
    assert.equal(reportedName(event), REQUIRED, 'Every event that runs the native tests must report the required check');
  }
  for (const changes of [{ body: { from: 'old' } }, { title: { from: 'old' } }]) {
    assert.equal(reportedName({ action: 'edited', changes }), DESCRIPTION_EDIT,
      'A title or description edit must not report the required check');
  }

  const inspectWithName = name => {
    const changed = structuredClone(ci);
    changed.jobs['producer-summary'].name = name;
    const contents = Object.entries(changed)
      .map(([key, value]) => `${JSON.stringify(key)}: ${JSON.stringify(value)}`).join('\n') + '\n';
    return inspectWorkflowTrust(workflows.map(workflow =>
      workflow.file === '.github/workflows/ci.yml' ? { ...workflow, contents } : workflow));
  };
  assert.equal(inspectWithName(ci.jobs['producer-summary'].name).complete, true);
  assert.equal(inspectWithName(REQUIRED).complete, true, 'Archived workflows keep their fixed check name');
  assert.ok(inspectWithName(DESCRIPTION_EDIT).blockers.some(blocker => blocker.code === 'MAC_ADMISSION_POLICY_DIFFERS'),
    'A full run cannot stop reporting the required check');
});
