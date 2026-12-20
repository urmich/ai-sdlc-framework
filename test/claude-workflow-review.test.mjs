export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "process", "paths": ["src/claude-review.mjs", "src/hosts.mjs"]}],
  "plannedCases": [{"id": "T-CCS04", "selectors": [{"name": "T-CCS04 offline lifecycle and Review boundary", "parents": []}]}]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { captureUserInput, cli, coding, fixture, recordFixtureTest } from './helpers.mjs';
import { applyDecision, prepareDecision } from '../src/decisions.mjs';
import { startCycle } from '../src/validation.mjs';
import { currentCycle, reviewPassed } from '../src/authority.mjs';
import { evaluateLiveReviewCurrentness } from '../src/claude-review.mjs';
import { formatEvents, replayAudit } from '../src/audit.mjs';
import { distribution } from '../src/install.mjs';
import { digest } from '../src/core.mjs';

test('T-CCS04 offline lifecycle and Review boundary', async t => {
  const f = await fixture(t, { cliHost: 'claude' });
  const { store, sessionId, workItemId, repo } = f;
  const options = ['--host', 'claude', '--home', f.home];
  const tracked = 'source file.txt', renamed = 'renamed file.txt', deleted = 'obsolete.txt';
  const committed = 'committed.txt', added = 'new file.txt';
  const hooks = await distribution(f.home, undefined, { cliHost: 'claude' });
  const baseline = await distribution(f.home, undefined, { cliHost: 'copilot' });
  for (const rendered of [hooks.block, baseline.block]) {
    assert.match(rendered, /information-only/iu);
    assert.match(rendered, /delivery goal.*“go”|“Go,”.*“start,”/isu);
    assert.match(rendered, /unmistakable lifecycle\s+language/iu);
  }
  assert.match(hooks.block, /Run Claude Code|Claude Code/u);
  assert.doesNotMatch(baseline.block, /--host claude/u);

  const informational = await cli(f, ['hook', 'userPromptSubmitted', ...options], {
    hook_event_name: 'UserPromptSubmit', session_id: 'info-session', cwd: repo,
    prompt: 'Where are the existing instructions?',
  });
  assert.equal(informational.code, 0);
  assert.equal(informational.stdout, '{}\n');
  const infoSession = JSON.parse(await fs.readFile(store.sessionPath('info-session'), 'utf8'));
  assert.equal(infoSession.workItemId, undefined);

  await coding(f);
  const context = { workItemId, sessionId };
  for (const file of [tracked, deleted]) await fs.writeFile(path.join(repo, file), `${file}\n`);
  await f.runGit('add', '--', tracked, deleted);
  await f.runGit('commit', '-m', 'Add initial source');
  const base = await f.runGit('rev-parse', 'HEAD');
  await fs.writeFile(path.join(repo, committed), 'committed change\n');
  await f.runGit('add', '--', committed);
  const approvals = (await store.records(workItemId)).filter(record => record.kind === 'approval' && record.type === 'event');
  await f.runGit('commit', '-m', 'Add candidate source', '-m', formatEvents(approvals));
  assert.deepEqual((await replayAudit(store, workItemId)).events.map(event => event.id),
    approvals.sort((a, b) => a.sequence - b.sequence).map(event => event.id));
  await f.runGit('mv', tracked, renamed);
  await f.runGit('rm', '--', deleted);
  await fs.appendFile(path.join(repo, renamed), 'unstaged addition\n');
  await fs.writeFile(path.join(repo, added), 'untracked addition\n');

  const begin = await startCycle(store, { workItemId, configDigest: digest({ primary: {} }), cause: 'Review the combined change set' });
  const state = await store.load(workItemId);
  const cycle = currentCycle(state.records, state.checkpoint);
  assert.equal(begin.cycle.id, cycle.id);
  for (const testId of ['T-unit', 'T-integration']) await recordFixtureTest(store, {
    workItemId, cycleId: cycle.id, testId, status: 'Passed', owner: 'agent', host: 'local',
    expectedMet: true, evidenceRef: `fixture:${testId}`,
  });
  const effect = { cycleId: cycle.id, candidateDigest: cycle.candidateDigest, testSpecDigest: cycle.testSpecDigest,
    configDigest: cycle.configDigest, status: 'Passed', evidenceRef: 'claude-code:/code-review/fixture',
    summary: 'The native review found a nonblocking nit.', blockingFindings: [], completedStage: 'review' };
  const review = { command: '/review', attestation: 'user-confirmed', comparisonBases: { primary: base },
    reviewedPaths: [committed, tracked, renamed, deleted, added], findings: [
      { severity: 'Nit', summary: 'Name the fixture more specifically.', path: renamed },
    ] };
  const prepare = (draft, outcome = effect) => prepareDecision(store, {
    ...context, kind: 'review-result', effect: outcome, review: draft,
  });
  await assert.rejects(prepare({ ...review, reviewedPaths: review.reviewedPaths.filter(file => file !== added) }),
    { code: 'EVIDENCE' });
  await assert.rejects(prepare({ ...review, comparisonBases: { primary: base.slice(0, 12) } }), { code: 'EVIDENCE' });
  await assert.rejects(prepare({ ...review, findings: [{ severity: 'Important', summary: 'Must block', blocking: false }] }),
    { code: 'EVIDENCE' });

  async function apply(pending, input) {
    f.clock.advance(1);
    const receipt = await captureUserInput(store, { sessionId, input });
    return applyDecision(store, { ...context, kind: pending.kind, effect: pending.effect,
      decisionId: pending.id, receiptId: receipt.id, input });
  }
  const { completedStage, ...incomplete } = effect;
  const blocked = await prepare({ command: '/code-review', attestation: 'user-confirmed', unavailableReason: 'Unavailable in this fixture.' },
    { ...incomplete, status: 'Blocked' });
  await apply(blocked, 'Confirm that native Claude Code Review could not run for this fixture.');
  assert.equal((await evaluateLiveReviewCurrentness(store, await store.load(workItemId))).current, false);

  const prepared = await prepare(review);
  assert.equal(prepared.effect.reviewScope.comparisonBases.primary, base);
  assert.equal(prepared.effect.reviewScope.reviewedPathCount, 5);
  assert.equal(prepared.effect.reviewScope.untrackedPathCount, 1);
  assert.equal(prepared.effect.reviewScope.nitCount, 1);
  const accepted = await apply(prepared, 'I confirm the native Claude Code Review compared all listed paths and found no blockers.');
  async function current() {
    const loaded = await store.load(workItemId);
    const currentness = await evaluateLiveReviewCurrentness(store, loaded);
    return { currentness, passed: reviewPassed(currentCycle(loaded.records, loaded.checkpoint), loaded.records,
      f.clock, currentness) };
  }
  assert.deepEqual(await current(), { currentness: { current: true, eventId: accepted.event.id }, passed: true });
  await f.runGit('add', '-A');
  assert.equal((await current()).passed, true, 'staging identical content does not stale the Review');
  await f.runGit('commit', '-m', 'Commit the reviewed source');
  assert.equal((await current()).passed, true, 'committing identical content does not stale the Review');
  await fs.appendFile(path.join(repo, renamed), 'not reviewed\n');
  await f.runGit('add', '--', renamed);
  const stale = await current();
  assert.equal(stale.passed, false);
  assert.equal(stale.currentness.reason, 'candidate-content-drifted');
});
