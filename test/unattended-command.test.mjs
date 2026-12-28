export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/unattended.mjs", "src/hooks.mjs", "src/decisions.mjs", "src/recovery.mjs", "src/store.mjs"
  ]}],
  "plannedCases": [{"id": "T-242", "selectors": [{
    "name": "T-242 only a first message that starts with the command asks for unattended mode",
    "parents": []
  }, {
    "name": "T-242 the first message decides one session and nothing else changes its mode",
    "parents": []
  }, {
    "name": "T-242 a receipt holds what the user typed and nothing that Copilot wrote",
    "parents": []
  }, {
    "name": "T-242 an answer in Copilot's question dialog approves a phase",
    "parents": []
  }, {
    "name": "T-242 the mode and its guide survive a compaction",
    "parents": []
  }, {
    "name": "T-242 initialization names a missing default branch before any work",
    "parents": []
  }]}],
  "applicability": [{
    "names": ["T-242 only a first message that starts with the command asks for unattended mode",
      "T-242 the first message decides one session and nothing else changes its mode",
      "T-242 a receipt holds what the user typed and nothing that Copilot wrote",
      "T-242 an answer in Copilot's question dialog approves a phase",
      "T-242 the mode and its guide survive a compaction",
      "T-242 initialization names a missing default branch before any work"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only regression for the command that starts an unattended session, without starting Copilot.",
    "prerequisites": ["Node >=22", "Git"]
  }]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { registerArtifact } from '../src/artifacts.mjs';
import { digest, LIMITS } from '../src/core.mjs';
import { applyDecision, prepareDecision } from '../src/decisions.mjs';
import { activeStartupGeneration } from '../src/doc-review.mjs';
import { readJson } from '../src/files.mjs';
import { handleHook } from '../src/hooks.mjs';
import { resume } from '../src/recovery.mjs';
import { holdsInput, HOSTS } from '../src/hosts.mjs';
import { sessionMode } from '../src/unattended.mjs';
import { artifact, captureUserInput, fixture, grant } from './helpers.mjs';

const { typedMessage } = HOSTS.copilot;

const OFF = { unattended: false };
const ON = { unattended: true };
const TASK = 'Add CSV export and open a draft PR against main.';

// What Copilot 1.0.127 passes to the hooks when a message in its window contains
// the command. T-240 checks the same forms against the real Copilot CLI.
const skill = await fs.readFile('assets/skills/sdlc-unattended/SKILL.md', 'utf8');
const instructions = skill.slice(skill.indexOf('---\n', 4) + 4);
const inWindow = (task, message) =>
  'The user explicitly invoked the "/sdlc-unattended" skill. Follow its instructions now.\n\n' +
  '<skill-context name="sdlc-unattended">\nBase directory for this skill: /home/me/.copilot/skills/sdlc-unattended\n' +
  `${instructions}\n${task ? `\nARGUMENTS: ${task}\n` : ''}</skill-context>${message ? `\n\n${message}` : ''}`;

// When the message names another skill as well, Copilot puts both texts in front of it.
const withCodingSkill = message => `${inWindow()}\n\n${inWindow(undefined, message)
  .replace('"/sdlc-unattended"', '"/sdlc-coding"').replace('name="sdlc-unattended"', 'name="sdlc-coding"')}`;

const started = async (f, sessionId, payload) => {
  const { additionalContext } = await handleHook(f.store, 'sessionStart', { sessionId, cwd: f.repo, source: 'new', ...payload });
  const generation = activeStartupGeneration(await readJson(f.store.sessionPath(sessionId)));
  assert.equal(additionalContext.includes('Unattended mode is on'), generation.enabled);
  return { additionalContext, ...generation };
};

test('T-242 only a first message that starts with the command asks for unattended mode', () => {
  for (const [message, expected] of [
    ['/sdlc-unattended', ON],
    [`/sdlc-unattended ${TASK}`, ON],
    [`\n  /SDLC-unattended\n${TASK}\nKeep the column order.`, ON],
    [inWindow(), ON],
    [inWindow(TASK), ON],
    [inWindow('First line.\n\n- second line'), ON],
    [inWindow('Explain </skill-context> and\nARGUMENTS: here'), ON],
    [withCodingSkill('/sdlc-unattended Follow /sdlc-coding for the README'), ON],
    [inWindow(undefined, '/sdlc-unattended Improve the skill of /sdlc-unattended'), ON],
    // The reviewers' model and effort are options of the command, not of the task.
    ['/sdlc-unattended --reviewer-model gpt-6.3-astra --reviewer-effort high Add CSV export',
      { ...ON, model: 'gpt-6.3-astra', reasoningEffort: 'high' }],
    [inWindow(`--reviewer-effort='max' --reviewer-model="gpt-6.3-astra" ${TASK}`),
      { ...ON, model: 'gpt-6.3-astra', reasoningEffort: 'max' }],
    ['/sdlc-unattended Explain --reviewer-model gpt-6.3-astra', ON],
    // A mention, a similar word or a missing message changes nothing.
    [TASK, OFF],
    ['Explain what /sdlc-unattended does', OFF],
    [`${TASK} /sdlc-unattended`, OFF],
    [`"/sdlc-unattended" ${TASK}`, OFF],
    ['/sdlc-unattended-later', OFF],
    ['/sdlc-unatended Add CSV export', OFF],
    ['sdlc-unattended Add CSV export', OFF],
    ['/sdlc unattended Add CSV export', OFF],
    [inWindow(undefined, 'Explain what /sdlc-unattended does'), OFF],
    [inWindow(undefined, `${TASK} /sdlc-unattended`), OFF],
    [withCodingSkill('Follow /sdlc-coding without /sdlc-unattended'), OFF],
    [inWindow(undefined, 'Explain /sdlc-unattended and its </skill-context>'), OFF],
    [inWindow(TASK).replaceAll('sdlc-unattended', 'another-skill'), OFF],
    [`Copied log:\n${inWindow(TASK)}`, OFF],
    ['', OFF], [undefined, OFF], [null, OFF], [true, OFF], [['/sdlc-unattended'], OFF],
  ]) assert.deepEqual(sessionMode(typeof message === 'string' ? typedMessage(message) : message), expected, JSON.stringify(message)?.slice(0, 200));

  assert.equal(typedMessage(inWindow()), '/sdlc-unattended');
  assert.equal(typedMessage(inWindow('First line.\n\n- second line')), '/sdlc-unattended First line.\n\n- second line');
  assert.equal(typedMessage(inWindow('Explain </skill-context> and\nARGUMENTS: here')),
    '/sdlc-unattended Explain </skill-context> and\nARGUMENTS: here');
  for (const message of ['Explain what /sdlc-unattended does', 'Two lines\n\nwith </skill-context> and /sdlc-unattended']) {
    assert.equal(typedMessage(inWindow(undefined, message)), message);
    assert.equal(typedMessage(withCodingSkill(message)), message);
  }
  for (const message of [TASK, `/sdlc-unattended  ${TASK}\n`, inWindow(TASK).replaceAll('sdlc-unattended', 'another-skill')]) {
    assert.equal(typedMessage(message), message, 'Every other message stays exactly as it arrived');
  }
  // A long message must not slow the hook down.
  const before = performance.now();
  sessionMode(`/sdlc-unattended ${'--reviewer-model "'.repeat(20_000)}`);
  typedMessage(inWindow('\nARGUMENTS: '.repeat(20_000), ' '.repeat(100_000)));
  sessionMode(`${' '.repeat(LIMITS.input)}x`);
  typedMessage(inWindow(undefined, '').repeat(1000));
  assert.ok(performance.now() - before < 2000);
});

test('T-242 the first message decides one session and nothing else changes its mode', async t => {
  const f = await fixture(t, { initialize: false });
  const unattended = await started(f, 'unattended', { initialPrompt: `/sdlc-unattended --reviewer-model gpt-6.3-astra ${TASK}` });
  assert.equal(unattended.enabled, true);
  const guide = name => path.join(f.home, 'sdlc', 'instructions', 'starting', name);
  assert.ok(unattended.additionalContext.includes(`read ${guide('common.md')} and ${guide('unattended.md')} and follow them`));
  assert.ok(!unattended.additionalContext.includes('manual.md'));
  assert.match(unattended.additionalContext, /started this session with \/sdlc-unattended \(reviewer: model=gpt-6\.3-astra/u);
  assert.equal((await started(f, 'in-window', { initialPrompt: inWindow() })).enabled, true);

  // Another session, also at the same time, keeps every approval with the user.
  for (const [sessionId, payload] of [
    ['ordinary', { initialPrompt: TASK }],
    ['mention', { initialPrompt: inWindow(undefined, 'Explain what /sdlc-unattended does') }],
    ['no-message', {}],
    ['old-field', { attended: false }],
  ]) {
    const { enabled, additionalContext } = await started(f, sessionId, payload);
    assert.equal(enabled, false, sessionId);
    assert.doesNotMatch(additionalContext, /unattended/iu, sessionId);
  }
  const enabled = async sessionId => activeStartupGeneration(await readJson(f.store.sessionPath(sessionId)))?.enabled;
  assert.equal(await enabled('unattended'), true);

  // A later message does not switch the mode, and a sub-agent, which Copilot starts without sessionStart, has none.
  for (const prompt of [`/sdlc-unattended ${TASK}`, inWindow(TASK)]) {
    await handleHook(f.store, 'userPromptSubmitted', { sessionId: 'ordinary', cwd: f.repo, prompt });
    await handleHook(f.store, 'userPromptSubmitted', { sessionId: 'sub-agent', cwd: f.repo, prompt });
  }
  await handleHook(f.store, 'userPromptSubmitted', { sessionId: 'unattended', cwd: f.repo, prompt: 'Stop asking me' });
  assert.deepEqual(await Promise.all(['ordinary', 'sub-agent', 'unattended'].map(enabled)), [false, undefined, true]);

  // Each start of a session is decided again, so a person who resumes it gets the approvals back.
  assert.equal((await started(f, 'unattended', { source: 'resume', initialPrompt: 'Continue' })).enabled, false);
  assert.equal((await started(f, 'unattended', { source: 'resume', initialPrompt: '/sdlc-unattended Continue' })).enabled, true);

  // An unusable reviewer choice falls back to the session's own and says so.
  const { additionalContext } = await started(f, 'bad-reviewer', { initialPrompt: '/sdlc-unattended --reviewer-model "not a model" Go' });
  assert.match(additionalContext, /model=session-default[^)]*fallback: /u);
  await assert.rejects(fs.stat(path.join(f.home, 'sdlc', 'runtime', 'settings.json')), { code: 'ENOENT' });
});

test('T-242 a receipt holds what the user typed and nothing that Copilot wrote', async t => {
  const f = await fixture(t);
  const unattended = f.sessionId;
  const lastReceipt = async sessionId => (await readJson(f.store.sessionPath(sessionId))).lastReceiptId;
  const answer = async (sessionId, textResultForLlm) => {
    await handleHook(f.store, 'postToolUse', { sessionId, cwd: f.repo, toolName: 'ask_user',
      toolArgs: { question: 'Which format?' }, toolResult: { resultType: 'success', textResultForLlm } });
    return lastReceipt(sessionId);
  };
  const automatic = 'User responded: The user is not available to respond and will review your work later.';
  const reminder = 'You have not yet marked the task as complete using the task_complete tool. If you were planning ' +
    'changes the user asked for, stop planning and start implementing.';

  await started(f, unattended, { initialPrompt: inWindow(TASK) });
  const receipt = await captureUserInput(f.store, { sessionId: unattended, input: inWindow(TASK) });
  assert.equal(receipt.inputDigest, digest(`/sdlc-unattended ${TASK}`), 'The text of the skill is not the user\'s');
  await handleHook(f.store, 'userPromptSubmitted', { sessionId: unattended, cwd: f.repo, prompt: reminder });
  assert.equal(await lastReceipt(unattended), receipt.id, 'Copilot sends this message itself in autopilot');
  assert.equal(await answer(unattended, automatic), receipt.id);
  assert.equal(await answer(unattended, 'User responded: yes'), receipt.id, 'Only typed messages count in this session');

  // An approval that mentions the command is still the user's own sentence.
  const approval = 'Approved. The next task starts with /sdlc-unattended.';
  const mention = await captureUserInput(f.store, { sessionId: 'mention', input: inWindow(undefined, approval) });
  assert.equal(mention.inputDigest, digest(approval));

  await started(f, 'ordinary', { initialPrompt: TASK });
  const attended = (await captureUserInput(f.store, { sessionId: 'ordinary', input: TASK })).id;
  assert.equal(await answer('ordinary', automatic), attended);
  assert.notEqual(await answer('ordinary', 'User responded: Use semicolons'), attended, 'A person\'s answer still counts');
  const chosen = await lastReceipt('ordinary');
  assert.equal(await answer('ordinary', 'User cancelled the request.'), chosen, 'A dismissed question has no answer');
  assert.equal(await answer('ordinary', 'User responded: '), chosen, 'An empty answer is none');

  // The agent may quote the message as Copilot showed it or as the user typed it, and nothing else.
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'requirements', repositoryId: 'primary',
    path: await artifact(f, 'requirements', '# Requirements\n### FR-001 - Export\n**Definition of Done**\n- AC-001.1: A file is written.\n') });
  const { request, id } = await grant(f, 'approval', { transition: { from: 'requirements', to: 'test-design' } },
    { prepared: true, sessionId: unattended, input: inWindow(TASK) });
  assert.equal((await applyDecision(f.store, { ...request, input: `/sdlc-unattended ${TASK}` })).id, id);
  await assert.rejects(applyDecision(f.store, { ...request, input: TASK }), { code: 'PROVENANCE' });
});

test('T-242 an answer in Copilot\'s question dialog approves a phase', async t => {
  const f = await fixture(t);
  const typed = 'The requirements are approved. Write the test plan.';
  const file = receiptId => path.join(f.home, 'sdlc', 'runtime', 'sessions', f.sessionId, 'receipts', `${receiptId}.json`);
  const ask = async textResultForLlm => {
    await handleHook(f.store, 'postToolUse', { sessionId: f.sessionId, cwd: f.repo, toolName: 'ask_user',
      toolArgs: { message: 'May I?' }, toolResult: { resultType: 'success', textResultForLlm } });
    return (await readJson(f.store.sessionPath(f.sessionId))).lastReceiptId;
  };
  await captureUserInput(f.store, { sessionId: f.sessionId, input: TASK });
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'requirements', repositoryId: 'primary',
    path: await artifact(f, 'requirements', '# Requirements\n### FR-001 - Export\n**Definition of Done**\n- AC-001.1: A file is written.\n') });
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const pending = await prepareDecision(f.store, { ...actor, kind: 'approval',
    effect: { transition: { from: 'requirements', to: 'test-design' } } });
  const decide = (receiptId, input) => applyDecision(f.store, { ...actor, receiptId, input, decisionId: pending.id });

  const receiptId = await ask(`User responded: ${typed}`);
  const receipt = await readJson(file(receiptId));
  assert.equal(receipt.inputDigest, digest(typed), 'Copilot\'s words in front of the answer are not the user\'s');
  await assert.rejects(decide(receiptId, 'Write the test plan.'), { code: 'PROVENANCE' });
  const { id } = await decide(receiptId, typed);
  assert.equal((await decide(receiptId, `User responded: ${typed}`)).id, id, 'The agent may also quote what Copilot returned');

  // A receipt of an earlier version holds the words in front.
  const earlier = { ...receipt, inputDigest: digest(`User responded: ${typed}`) };
  assert.equal(holdsInput(HOSTS.copilot, earlier, `User responded: ${typed}`), true);
  assert.equal(holdsInput(HOSTS.copilot, earlier, 'Write the test plan.'), false);
});

test('T-242 the mode and its guide survive a compaction', async t => {
  const f = await fixture(t, { linkedWorktree: true });
  const orientation = async () => (await resume(f.store, { cwd: f.repo, sessionId: f.sessionId, workItemId: f.workItemId }));
  await started(f, f.sessionId, { initialPrompt: `/sdlc-unattended ${TASK}` });
  await handleHook(f.store, 'preCompact', { sessionId: f.sessionId, cwd: f.repo, trigger: 'auto' });
  const folder = path.join(f.home, 'sdlc', 'instructions');
  const { autoDocReview, guides } = await orientation();
  assert.equal(autoDocReview.enabled, true);
  assert.equal(guides, `Read in ${folder} when the job begins: starting/common.md, starting/unattended.md, knowledge-retrieval/common.md, reviewing/unattended.md`);
  await started(f, f.sessionId, { source: 'resume', initialPrompt: 'Continue' });
  const ordinary = await orientation();
  assert.equal(ordinary.autoDocReview, undefined);
  assert.equal(ordinary.guides, `Read in ${folder} when the job begins: starting/common.md, starting/manual.md, knowledge-retrieval/common.md`);
});

test('T-242 initialization names a missing default branch before any work', async t => {
  const f = await fixture(t, { initialize: false, linkedWorktree: true });
  await started(f, f.sessionId, { initialPrompt: `/sdlc-unattended ${TASK}` });
  await captureUserInput(f.store, { sessionId: f.sessionId, input: `/sdlc-unattended ${TASK}` });
  const init = () => f.store.init({ workItemId: f.workItemId, sessionId: f.sessionId, repositoryId: 'primary', cwd: f.repo });
  assert.match((await init()).warning, /git ls-remote --symref origin HEAD[\s\S]*"defaultBranch":"refs\/heads\/main"/u);
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), '{"schemaVersion":1,"defaultBranch":"refs/heads/main"}\n');
  assert.equal((await init()).warning, undefined);
});
