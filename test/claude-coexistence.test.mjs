export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "process", "paths": ["src/hosts.mjs"]}, {"coverage": "direct", "paths": ["src/plan-ownership.mjs", "packaging/standalone/runtime.mjs"]}],
  "plannedCases": [{"id": "T-CCS03", "selectors": [{"name": "T-CCS03 coexistence, session isolation, and Copilot non-regression", "parents": []}, {"name": "T-CCS03 verified legacy binding repair retains Copilot history", "parents": []}]}]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { artifact, captureUserInput, fixture, grant } from './helpers.mjs';
import { Store } from '../src/store.mjs';
import { install, uninstall } from '../src/install.mjs';
import { planDestination, readPlanClaim } from '../src/plan-ownership.mjs';
import { registerArtifact } from '../src/artifacts.mjs';
import { applyDecision, prepareDecision } from '../src/decisions.mjs';
import { digest } from '../src/core.mjs';
import { writeJson } from '../src/files.mjs';
import { dueMonitors } from '../src/monitors.mjs';
import { main as standalone } from '../packaging/standalone/runtime.mjs';

test('T-CCS03 coexistence, session isolation, and Copilot non-regression', async t => {
  const copilot = await fixture(t);
  const { repo, sessionId, root, clock } = copilot;
  const claudeHome = path.join(root, 'separate Claude home');
  const claude = { ...copilot, home: claudeHome, workItemId: 'wi-claude',
    store: new Store(claudeHome, { cliHost: 'claude', clock }) };
  await captureUserInput(claude.store, { sessionId, input: 'Create a separate work item for the Claude fixture.' });
  await assert.rejects(claude.store.init({ workItemId: copilot.workItemId, repositoryId: 'primary', cwd: repo, sessionId }),
    { code: 'HOST_MISMATCH' });
  await claude.store.init({ workItemId: claude.workItemId, repositoryId: 'primary', cwd: repo, sessionId });
  for (const [local, foreign] of [[copilot, claude], [claude, copilot]]) {
    assert.equal((await local.store.resolve(repo, sessionId)).workItemId, local.workItemId);
    await assert.rejects(local.store.resolve(repo, sessionId, foreign.workItemId), { code: 'HOST_MISMATCH' });
    await assert.rejects(dueMonitors(new Store(local.home, { cliHost: foreign.store.cliHost })), { code: 'HOST_MISMATCH' });
  }

  const plan = await artifact(copilot, 'test-plan',
    '# Shared Test Plan\n\nThis is an ordinary repository document.\n');
  const destination = await planDestination(path.join(repo, plan));
  const register = ({ store, workItemId }) => registerArtifact(store, {
    workItemId, repositoryId: 'primary', role: 'test-plan', path: plan,
  });
  await register(copilot);
  const original = await readPlanClaim(destination);
  await assert.rejects(register(claude), { code: 'CONFLICT' });
  assert.deepEqual(await readPlanClaim(destination), original);
  const ownership = await prepareDecision(claude.store, {
    workItemId: claude.workItemId, sessionId, kind: 'test-plan-ownership',
    effect: { action: 'reclaim-owner' }, ownershipTarget: { kind: 'git', path: plan },
  });
  const input = 'I confirm transferring the shared Test Plan claim to the Claude work item.';
  clock.advance(1);
  const receipt = await captureUserInput(claude.store, { sessionId, input });
  await applyDecision(claude.store, { workItemId: claude.workItemId, sessionId,
    kind: ownership.kind, effect: ownership.effect, decisionId: ownership.id, receiptId: receipt.id, input });
  await register(claude);
  await assert.rejects(register(copilot), { code: 'CONFLICT' });
  assert.equal(await fs.readFile(path.join(repo, plan), 'utf8'),
    '# Shared Test Plan\n\nThis is an ordinary repository document.\n');

  const temp = process.env.SDLC_TEST_OUTSIDE_GIT_TMPDIR || os.tmpdir();
  const externalRoot = await fs.mkdtemp(path.join(temp, 'sdlc-claude-plan-'));
  t.after(async () => {
    await fs.rm(externalRoot, { recursive: true });
    await assert.rejects(fs.lstat(externalRoot), { code: 'ENOENT' });
  });
  const externalPath = path.join(externalRoot, 'external-plan.md');
  await fs.writeFile(externalPath, '# External plan\n');
  const external = await planDestination(externalPath);
  assert.equal(external.gitDir, null);
  assert.equal(path.dirname(external.lock), await fs.realpath(externalRoot));
  const { event } = await grant(claude, 'permission', { grant: 'artifact-location', target: externalPath });
  await registerArtifact(claude.store, { workItemId: claude.workItemId, role: 'test-plan', repositoryId: 'primary',
    externalPath, artifactId: 'external', authorizationId: event.id });

  await install(copilot.store);
  await install(claude.store);
  const snapshot = async work => Promise.all([
    work.store.sessionPath(sessionId),
    path.join(work.home, work.store.cliHost === 'claude' ? 'settings.json' : 'hooks/sdlc.json'),
    path.join(work.store.runtime, 'host.json'),
  ].map(file => fs.readFile(file)));
  const beforeClaude = await snapshot(claude);
  await install(copilot.store);
  await uninstall(copilot.store);
  assert.deepEqual(await snapshot(claude), beforeClaude);
  await install(copilot.store);
  const beforeCopilot = await snapshot(copilot);
  await install(claude.store);
  await uninstall(claude.store, { purge: true });
  assert.deepEqual(await snapshot(copilot), beforeCopilot);
  assert.equal((await copilot.store.resolve(repo, sessionId)).workItemId, copilot.workItemId);

  const channel = path.join(root, 'standalone channel');
  const source = path.join(root, 'standalone source');
  await fs.mkdir(source);
  for (const host of [['--host', 'claude'], ['--host=claude']]) {
    for (const tail of [['launch', 'doctor'], ['install-channel', 'install', '--channel-only', '--channel-root', channel]]) {
      const [action, ...args] = tail;
      await assert.rejects(standalone([action, '--root', source, '--node', process.execPath, '--',
        ...args, '--home', claudeHome, ...host]), /supports GitHub Copilot CLI only/u);
    }
  }
  await assert.rejects(fs.lstat(channel), { code: 'ENOENT' });
});

test('T-CCS03 verified legacy binding repair retains Copilot history', async t => {
  const f = await fixture(t, { legacyCopilot: true });
  const { store, workItemId, repo, sessionId } = f;
  const metadata = await store.metadata(workItemId);
  const directory = store.workPath(workItemId);
  const binding = path.join(directory, 'binding.json');
  const { event } = await grant(f, 'permission', { grant: 'artifact-location', target: path.join(f.root, 'plan.md') });
  const record = store.recordPath(workItemId, event.id);
  const historicalBytes = await fs.readFile(record);
  await fs.unlink(binding);

  const outsider = new Store(path.join(f.root, 'another Copilot home'), { clock: f.clock });
  const init = { workItemId, repositoryId: 'primary', cwd: repo, sessionId };
  const input = 'Recover the isolated legacy Copilot work-item binding.';
  await captureUserInput(outsider, { sessionId, input });
  await assert.rejects(outsider.init(init), { code: 'BINDING' });
  await assert.rejects(store.resolve(repo, sessionId, workItemId), { code: 'BINDING' });
  await captureUserInput(store, { sessionId, input });
  await store.init(init);
  assert.equal((await store.resolve(repo, sessionId)).workItemId, workItemId);
  assert.deepEqual(await store.metadata(workItemId), metadata);
  assert.deepEqual(await fs.readFile(record), historicalBytes);

  const { digest: originalDigest, ...content } = event;
  const foreign = { ...content, cliHost: 'claude', workItemInstanceId: 'inst-foreign' };
  await writeJson(path.join(directory, 'evidence', `${event.id}.json`), { ...foreign, digest: digest(foreign) });
  await assert.rejects(store.load(workItemId), { code: 'HOST_MISMATCH' });
});
