// What a session did must reach its records, in the order and at the moments of real sessions.
export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/hooks.mjs", "src/decisions.mjs", "src/authority.mjs", "src/validation.mjs", "src/recovery.mjs",
    "src/doc-review.mjs", "src/host-copilot.mjs", "src/host-claude.mjs"
  ]}],
  "plannedCases": [{"id": "T-262", "selectors": [{
    "name": "T-262 a Copilot reviewer gets the model and effort of the session, and the record says which model ran",
    "parents": []
  }, {
    "name": "T-262 a Claude Code reviewer gets the model and effort of the session, and the record says which model ran",
    "parents": []
  }, {
    "name": "T-262 the result of a review counts for the version that the reviewer read",
    "parents": []
  }, {
    "name": "T-262 a blocked review that version 0.6.0 recorded does not lock the work item",
    "parents": []
  }]}, {"id": "T-263", "selectors": [{
    "name": "T-263 a command without a reported end does not cost the user a later answer",
    "parents": []
  }]}, {"id": "T-264", "selectors": [{
    "name": "T-264 a decision that cannot be recorded is refused at once with the way out",
    "parents": []
  }, {
    "name": "T-264 every rule that a check asks for can be overridden",
    "parents": []
  }]}, {"id": "T-265", "selectors": [{
    "name": "T-265 restoring a work item keeps passed tests while other tools run",
    "parents": []
  }, {
    "name": "T-265 a command waits for the hook of another tool",
    "parents": []
  }]}, {"id": "T-266", "selectors": [{
    "name": "T-266 a commit without a recorded review result gives one reminder",
    "parents": []
  }]}, {"id": "T-267", "selectors": [{
    "name": "T-267 a work item from another computer starts again without its approvals",
    "parents": []
  }]}, {"id": "T-268", "selectors": [{
    "name": "T-268 a long turn without a break does not fill the records of the work item",
    "parents": []
  }]}],
  "applicability": [{
    "names": ["T-262 a Copilot reviewer gets the model and effort of the session, and the record says which model ran",
      "T-262 a Claude Code reviewer gets the model and effort of the session, and the record says which model ran",
      "T-262 the result of a review counts for the version that the reviewer read",
      "T-262 a blocked review that version 0.6.0 recorded does not lock the work item",
      "T-263 a command without a reported end does not cost the user a later answer",
      "T-264 a decision that cannot be recorded is refused at once with the way out",
      "T-264 every rule that a check asks for can be overridden",
      "T-265 restoring a work item keeps passed tests while other tools run",
      "T-265 a command waits for the hook of another tool",
      "T-266 a commit without a recorded review result gives one reminder",
      "T-267 a work item from another computer starts again without its approvals",
      "T-268 a long turn without a break does not fill the records of the work item"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "recorded-work",
    "reason": "PR-only regression for results that real sessions lost, without starting a CLI or a model.",
    "prerequisites": ["Node >=22", "Git"]
  }]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { setTimeout as pause } from 'node:timers/promises';
import { registerArtifact } from '../src/artifacts.mjs';
import { currentCycle, OVERRIDE_RULE_FAMILIES, OVERRIDE_RULES } from '../src/authority.mjs';
import { runCli } from '../src/cli.mjs';
import { byteSize, digest, LIMITS, SdlcError, text } from '../src/core.mjs';
import { formatAudit } from '../src/audit.mjs';
import { applyDecision, prepareDecision } from '../src/decisions.mjs';
import { finalizeDocReview } from '../src/doc-review.mjs';
import { prepareDocReview } from './commit-documents.mjs';
import { readJson, withLock, writeJson } from '../src/files.mjs';
import { HOSTS } from '../src/hosts.mjs';
import { pruneWork } from '../src/operations.mjs';
import { resume } from '../src/recovery.mjs';
import { cycleTests } from '../src/validation-catalog.mjs';
import { Store } from '../src/store.mjs';
import { startCycle } from '../src/validation.mjs';
import { artifact, captureUserInput, cli, coding, completeReview, fixture, grant, observeFixtureRepository, recordFixtureTests } from './helpers.mjs';

const TASK = 'Add CSV export and open a draft PR against main.';
const PASSED = JSON.stringify({ verdict: 'Passed', findingsCount: 0, findings: [] });
const FINDING = JSON.stringify({ verdict: 'ChangesRequired', findingsCount: 1, findings: ['docs/requirements.md:7: no error case'] });

// Calls the hooks with what each CLI passes to them.
function play(f, name) {
  f.store.host = HOSTS[name];
  const call = async (event, payload) => {
    f.clock.advance(1);
    const { output } = await runCli([...(event === 'gate' ? ['gate'] : ['hook', event]), '--host', name, '--home', f.home],
      { stdin: Readable.from([JSON.stringify(payload)]) }, { createStore: () => f.store });
    const result = JSON.parse(output.split('\n').at(-1));
    return result.additionalContext ?? result.hookSpecificOutput?.additionalContext ?? '';
  };
  const receipts = async submit => {
    await submit();
    const { lastReceiptId } = await readJson(f.store.sessionPath(f.sessionId));
    return readJson(path.join(f.store.runtime, 'sessions', f.sessionId, 'receipts', `${lastReceiptId}.json`));
  };
  const actor = { sessionId: f.sessionId, cwd: f.repo };
  if (name === 'copilot') {
    const events = path.join(f.home, 'session-state', f.sessionId, 'events.jsonl');
    const log = async (...entries) => {
      await fs.mkdir(path.dirname(events), { recursive: true });
      await fs.appendFile(events, entries.map(entry => `${JSON.stringify(entry)}\n`).join(''));
    };
    return { call, receipts, log,
      start: async prompt => {
        await call('sessionStart', { ...actor, source: 'new', initialPrompt: prompt });
        return call('userPromptSubmitted', { ...actor, prompt });
      },
      submit: prompt => call('userPromptSubmitted', { ...actor, prompt }),
      endTurn: agent => call('agentStop', { ...actor, ...agent }),
      shell: (event, command, toolCallId) => call(event, { ...actor, toolCallId, toolName: 'bash', toolArgs: { command },
        ...(event === 'gate' ? {} : { toolResult: { resultType: 'success', textResultForLlm: '' } }) }),
      session: ({ model, effort }) => log({ type: 'session.model_change', data: { newModel: model, reasoningEffort: effort } }),
      review: async ({ prompt, model, effort, ran = model, output, toolCallId = 'call_1' }) => {
        if (ran) await log({ type: 'subagent.started', agentId: 'a1', data: { toolCallId, model: ran } });
        return call('postToolUse', { ...actor, toolCallId, toolName: 'task', toolArgs: { agent_type: 'code-review', prompt,
          ...(model ? { model } : {}), ...(effort ? { reasoning_effort: effort } : {}) },
        toolResult: { resultType: 'success', textResultForLlm: output } });
      } };
  }
  const claude = { session_id: f.sessionId, cwd: f.repo };
  let current = {};
  const tool = (event, tool_name, tool_input, extra) => call(event, { ...claude, ...current, tool_name, tool_input, ...extra });
  return { call, receipts,
    start: async prompt => { await call('sessionStart', { ...claude, source: 'startup' }); return call('userPromptSubmitted', { ...claude, prompt }); },
    submit: prompt => call('userPromptSubmitted', { ...claude, prompt }),
    endTurn: () => call('agentStop', claude),
    shell: (event, command) => tool(event, 'Bash', { command }, event === 'gate' ? {} : { tool_response: { stdout: '', stderr: '' } }),
    session: async ({ model, effort }) => {
      current = { model, effort: { level: effort } };
      await tool('gate', 'Read', { file_path: path.join(f.repo, 'README.md') });
      // A sub-agent has a model of its own.
      await tool('gate', 'Read', { file_path: path.join(f.repo, 'README.md') },
        { model: 'claude-haiku-5-5', effort: { level: 'low' }, agent_id: 'a7', agent_type: 'Explore' });
    },
    review: ({ prompt, model, effort, ran, output }) => tool('postToolUse', 'Agent', { description: 'Review',
      subagent_type: 'code-reviewer', prompt, ...(model ? { model } : {}), ...(effort ? { effort } : {}) },
    { tool_response: { status: 'completed', agentId: 'a1', content: [{ type: 'text', text: output }],
      ...(ran ? { resolvedModel: ran } : {}) } }) };
}

async function requirementsReview(t, name, command = '/sdlc-unattended') {
  const f = await fixture(t, { compactPath: true, linkedWorktree: true, initialize: false });
  const host = play(f, name);
  await host.start(`${command} ${TASK}`);
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  await f.store.init({ ...actor, repositoryId: 'primary', cwd: f.repo });
  const write = async condition => registerArtifact(f.store, { workItemId: f.workItemId, role: 'requirements', repositoryId: 'primary',
    path: await artifact(f, 'requirements', `# Requirements\n\n## FR-01: Core\n\n**Definition of Done**\n\n- AC-01.1: ${condition}\n`) });
  await write('Core works.');
  const reviewer = { agentType: name === 'copilot' ? 'code-review' : 'code-reviewer', rationale: 'Reads the frozen snapshot' };
  return { ...f, host, write, reviewer,
    prepare: () => prepareDocReview(f.store, { ...actor, scope: 'per-doc', role: 'requirements', reviewer }),
    finalize: (attempt, extra) => finalizeDocReview(f.store, { ...actor, attemptId: attempt.attemptId, summary: 'Verdict',
      status: 'Passed', findingsCount: 0, ...extra }, { requireObservedVerdict: true }) };
}

async function followsSessionModel(t, name, session, planned, others) {
  const f = await requirementsReview(t, name);
  const { host } = f;
  // The user changed the model during the session.
  await host.session({ model: others[0], effort: 'low' });
  await host.session(session);
  let attempt = await f.prepare();
  const { task: prompt, dispatchPlan: { dispatchModel: model, dispatchReasoningEffort: effort } } = attempt;
  assert.deepEqual([model, effort], [planned, 'high']);
  const full = name === 'claude' ? 'claude-opus-5-6' : planned;
  assert.equal(await host.review({ prompt, model, effort, ran: full, output: FINDING }), '');
  let result = await f.finalize(attempt, { status: 'ChangesRequired', findingsCount: 1 });
  assert.deepEqual([result.effectiveModel, result.actualModel, result.effectiveReasoningEffort, result.modelConfirmed],
    [planned, full, 'high', true]);

  // Another model ran, although the agent followed the plan. The review counts, and the record says so.
  await f.write('Core works without input.');
  attempt = await f.prepare();
  assert.match(await host.review({ prompt: attempt.task, model, effort, ran: others[1], output: FINDING }),
    new RegExp(`ran on ${others[1]} instead of ${planned}\\. The record says so`, 'u'));
  result = await f.finalize(attempt, { status: 'ChangesRequired', findingsCount: 1 });
  assert.deepEqual([result.effectiveModel, result.actualModel], [others[1], others[1]]);

  // The agent left out the model. That is fine if the session's own ran, and not if another one did.
  await f.write('Core works without input and twice.');
  attempt = await f.prepare();
  assert.match(await host.review({ prompt: attempt.task, ran: others[1], output: PASSED }),
    new RegExp(`without model=${planned} and ran on ${others[1]}`, 'u'));
  await assert.rejects(() => f.finalize(attempt), { code: 'STALE' });
  attempt = await f.prepare();
  await host.review({ prompt: attempt.task, ran: full, output: PASSED });
  result = await f.finalize(attempt);
  assert.deepEqual([result.status, result.actualModel], ['Passed', full]);
}

test('T-262 a Copilot reviewer gets the model and effort of the session, and the record says which model ran', t =>
  followsSessionModel(t, 'copilot', { model: 'gpt-6.2-sol', effort: 'high' }, 'gpt-6.2-sol', ['claude-haiku-5-5', 'gemini-4-neon']));

test('T-262 a Claude Code reviewer gets the model and effort of the session, and the record says which model ran', t =>
  followsSessionModel(t, 'claude', { model: 'claude-opus-5-6[1m]', effort: 'high' }, 'opus', ['claude-haiku-5-5', 'claude-sonnet-5-6']));

test('T-262 the result of a review counts for the version that the reviewer read', async t => {
  const f = await requirementsReview(t, 'copilot', '/sdlc-unattended --reviewer-model gpt-6.2-sol --reviewer-effort high');
  const { host } = f;
  const started = { model: 'gpt-6.2-sol', effort: 'high' };

  // The agent corrects the document before it records the findings. Copilot writes its log a little late.
  let attempt = await f.prepare();
  await host.log({ type: 'session.start', data: {} });
  await Promise.all([host.review({ prompt: attempt.task, ...started, ran: null, output: FINDING }),
    pause(400).then(() => host.log({ type: 'subagent.started', agentId: 'a1', data: { toolCallId: 'call_1', model: 'gpt-6.2-sol' } }))]);
  await f.write('Core works, and an error is reported.');
  await assert.rejects(() => f.finalize(attempt), { message: /ChangesRequired/u });
  await assert.rejects(() => f.finalize(attempt, { status: 'ChangesRequired', findingsCount: 1, modelConfirmed: false }),
    { code: 'PROVENANCE', message: /modelConfirmed is true, not false.*Leave these fields out/u });
  const corrected = await f.finalize(attempt, { status: 'ChangesRequired', findingsCount: 1 });
  assert.equal(corrected.status, 'ChangesRequired');
  assert.equal(corrected.actualModel, 'gpt-6.2-sol');

  // A pass says nothing about a version that the reviewer has not read.
  attempt = await f.prepare();
  await host.review({ prompt: attempt.task, ...started, output: PASSED });
  await f.write('Core works, and an error is reported at once.');
  await assert.rejects(() => f.finalize(attempt), { code: 'STALE' });

  // Another prompt, model, effort or agent does not count, and the agent hears why.
  attempt = await f.prepare();
  const { task: prompt } = attempt;
  for (const [change, reason] of [[{ prompt: `${prompt}\nBe quick.` }, 'its prompt differs'],
    [{ model: 'gpt-6-nano' }, 'its model is gpt-6-nano, planned was gpt-6.2-sol'],
    [{ effort: 'low' }, 'its reasoning effort is low, planned was high']]) {
    assert.match(await host.review({ prompt, ...started, ...change, output: PASSED }), new RegExp(`does not count .*${reason}`, 'u'));
    await assert.rejects(() => f.finalize(attempt), { code: 'PROVENANCE', message: new RegExp(`A reviewer was started, but .*${reason}`, 'u') });
  }

  // Copilot can end a background agent once it has answered. The answer still counts.
  const actor = { sessionId: f.sessionId, cwd: f.repo };
  const read = text => host.call('postToolUse', { ...actor, toolName: 'read_agent', toolArgs: { agent_id: 'b1' },
    toolResult: { resultType: 'success', textResultForLlm: text } });
  await host.call('postToolUse', { ...actor, toolName: 'task', toolArgs: { agent_type: 'code-review', prompt, mode: 'background',
    model: started.model, reasoning_effort: started.effort },
  toolResult: { resultType: 'success', textResultForLlm: "Agent started in background with agent_id: b1. You'll be notified when it completes." } });
  await assert.rejects(() => f.finalize(attempt), { code: 'PROVENANCE' });
  await read('Agent was retired after completing its turn to free memory and cannot receive follow-up messages. agent_id: b1, ' +
    `agent_type: code-review, status: completed, description: Review, elapsed: 9s, total_turns: 1, model: gpt-6.2-sol\n\n[Turn 0]\n${PASSED}`);
  assert.equal((await f.finalize(attempt)).status, 'Passed');
});

test('T-262 a blocked review that version 0.6.0 recorded does not lock the work item', async t => {
  const f = await requirementsReview(t, 'copilot');
  const file = path.join(f.store.workPath(f.workItemId), 'doc-reviews', 'sequences.json');
  const reasons = JSON.stringify({ verdict: 'Blocked', findingsCount: 1, findings: ['The snapshot could not be read'] });
  const review = async (output, result) => {
    const attempt = await f.prepare();
    const { task: prompt, dispatchPlan: { dispatchModel: model, dispatchReasoningEffort: effort } } = attempt;
    await f.host.review({ prompt, model, effort, output });
    return f.finalize(attempt, result);
  };
  const blocked = await review(reasons, { status: 'Blocked', findingsCount: 1 });
  const loops = { 'per-doc:requirements:0': { findingReviewId: blocked.id, findingSequence: blocked.sequence,
    findingStatus: 'Blocked', findingsCount: 1, findingObservationDigest: digest('0.6.0') } };
  await writeJson(file, { ...await readJson(file), reviewLoops: loops });
  assert.equal((await review(PASSED)).status, 'Passed');

  // The same after its list of reviews was lost, if the last review refers to the blocked one.
  const last = await review(reasons, { status: 'Blocked', findingsCount: 1 });
  await writeJson(f.store.recordPath(f.workItemId, last.id), { ...last, findingReviewId: blocked.id });
  for (const reviewLoops of [{}, { 'per-doc:requirements:0': { findingReviewId: blocked.id, findingSequence: last.sequence,
    recoveryReviewId: last.id } }]) {
    await writeJson(file, { ...await readJson(file), reviewLoops });
    await f.prepare();
    assert.deepEqual((await readJson(file)).reviewLoops, {});
  }
  assert.equal((await review(PASSED)).status, 'Passed');
});

test('T-263 a command without a reported end does not cost the user a later answer', async t => {
  const f = await fixture(t);
  const host = play(f, 'copilot');
  const answer = async input => (await host.receipts(() => host.submit(input))).captureProvenance;
  await host.shell('gate', 'npm run dev | tee dev.log');
  assert.equal(await answer('Approve Requirements'), 'direct-uncredited');
  const { lastReceiptId } = await readJson(f.store.sessionPath(f.sessionId));
  await assert.rejects(() => applyDecision(f.store, { workItemId: f.workItemId, sessionId: f.sessionId, receiptId: lastReceiptId,
    input: 'Approve Requirements', kind: 'work-completion', effect: { lifecycleStatus: 'paused' } }),
  { code: 'PROVENANCE', message: /End the turn, let the user answer again/u });
  // A sub-agent that ends does not end the turn.
  await host.endTurn({ agentId: 'a1', agentType: 'explore', parentAgentId: f.sessionId });
  assert.equal(await answer('Approve Requirements, please'), 'direct-uncredited');
  await host.endTurn();
  assert.equal(await answer('Approve Requirements now'), 'supported-input-hook');

  // Copilot calls no hook for a command that the user declines, but its log shows the end.
  const ends = toolCallId => host.log({ type: 'tool.execution_complete', data: { toolCallId, success: false, error: { code: 'rejected' } } });
  await host.shell('gate', 'npm run dev | tee dev.log', 'call_8');
  await host.shell('gate', 'npm run watch | tee watch.log', 'call_9');
  await ends('call_8');
  assert.equal(await answer('Approve Test Design'), 'direct-uncredited');
  await ends('call_9');
  assert.equal(await answer('Approve Test Design now'), 'supported-input-hook');
  // If the log cannot be read or the session is in use, the words of the user are still kept.
  await host.shell('gate', 'npm run dev | tee dev.log', 'call_11');
  const known = f.store.host;
  f.store.host = { ...known, endedCalls: async () => { throw new SdlcError('LOCK_BUSY', 'The session is in use'); } };
  assert.equal(await answer('Approve Coding'), 'direct-uncredited');
  f.store.host = known;
  await ends('call_11');
  await host.shell('gate', 'npm run dev | tee dev.log', 'call_10');
  await ends('call_10');
  const selected = await host.receipts(() => host.call('postToolUse', { sessionId: f.sessionId, cwd: f.repo, toolName: 'ask_user',
    toolArgs: { message: 'Do you approve the Technical Design?' },
    toolResult: { resultType: 'success', textResultForLlm: 'User responded: I approve' } }));
  assert.deepEqual([selected.source, selected.captureProvenance], ['ask_user', 'supported-input-hook']);
});

test('T-264 a decision that cannot be recorded is refused at once with the way out', async t => {
  const f = await coding(await fixture(t));
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const push = { grant: 'push', target: 'origin' };
  const publication = { repositoryId: 'primary', sourceRef: 'refs/heads/feature/fixture', targetRef: 'refs/heads/main', draft: false };
  // Without a trusted host nothing can observe the hosted repository, whatever the agent sends.
  for (const [kind, effect] of [['permission', push], ['pr-publication', publication]]) {
    const refusal = { code: 'ADAPTER', message: /cannot be recorded.*Do not try again.*message of the user is the permission/u };
    await assert.rejects(() => prepareDecision(f.store, { ...actor, kind, effect }), refusal);
    await assert.rejects(() => grant(f, kind, effect), refusal);
  }
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Candidate');
  await observeFixtureRepository(f);
  await assert.rejects(() => grant(f, 'permission', push), { code: 'INPUT',
    message: /also needs remoteUrlDigest, sourceRef, targetRef, sourceRevision, force, delete, localRepositoryPath, remoteRepositoryURL\./u });
  await assert.rejects(() => grant(f, 'pr-publication', publication), { code: 'INPUT',
    message: /also needs target, localRepositoryPath, remoteRepositoryURL, sourceRepositoryURL\. The target is the name of the Git remote/u });

  // The rule of a skipped stage is called "phase". Any other name left the next stage without authority.
  const skip = (rules, from = 'coding', to = 'coding') => grant(f, 'override', { rules, reason: 'The user skips the design', transition: { from, to } });
  await assert.rejects(() => skip(['phase-order']), { code: 'INPUT', message: /phase-order would have no effect.*use the rule "phase"/u });
  await assert.rejects(() => skip(['local-validation']), { code: 'INPUT', message: /needs the rule "phase"/u });
  await assert.rejects(() => grant(f, 'override', { rules: ['unit-tests-first'], reason: 'Not now' }), { code: 'INPUT', message: /Use one of: .*unit-first/u });

  // A step that does not start at the current stage is refused before anybody asks the user.
  const wrongStep = { code: 'TRANSITION', message: /is in coding, so the transition from requirements .* from coding to it/u };
  await assert.rejects(() => prepareDecision(f.store, { ...actor, kind: 'approval',
    effect: { transition: { from: 'requirements', to: 'test-design' } } }), wrongStep);
  await skip(['phase'], 'coding', 'technical-design');
  await skip(['phase'], 'technical-design', 'coding');
  assert.equal((await startCycle(f.store, { ...actor, cause: 'Coding without a design' })).reset, true);
});

test('T-264 every rule that a check asks for can be overridden', async () => {
  const names = new Set();
  // These protect facts and the limits of others. An override of them has no effect.
  const FIXED = ['external-permission', 'publication-destination', 'staging-execution-policy', 'checker'];
  for (const file of (await fs.readdir('src')).filter(file => file.endsWith('.mjs'))) {
    const source = await fs.readFile(path.join('src', file), 'utf8');
    for (const [, name] of source.matchAll(/(?:\b(?:rule|report|waive)\(\s*|applicableOverride\([^,]+(?:\([^)]*\))?,\s*|\brule: )['`]([a-z][\w-]*:?)/gu)) names.add(name);
  }
  for (const operation of ['push', 'merge', 'auto-merge', 'policy-bypass', 'dev-authorization', 'staging-authorization',
    'out-of-scope-execution', 'out-of-scope-documentation']) names.add(operation);
  for (const name of FIXED) assert.ok(names.delete(name), name);
  assert.deepEqual([...names].filter(name => !name.endsWith(':')).sort(), [...OVERRIDE_RULES].sort());
  assert.deepEqual([...names].filter(name => name.endsWith(':')).sort(), OVERRIDE_RULE_FAMILIES.map(name => `${name}:`).sort());
});

test('T-265 restoring a work item keeps passed tests while other tools run', async t => {
  const f = await coding(await fixture(t));
  f.clock.now = Date.now;
  const host = play(f, 'copilot');
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const { cycle } = await startCycle(f.store, { ...actor, cause: 'Validate the candidate' });
  await recordFixtureTests(f.store, cycle, cycleTests(cycle).filter(item => item.environment === 'local' && item.checkpoint === 'pre-review'));
  await completeReview(f, cycle);
  const kept = async message => {
    const { records, checkpoint, assurancePending } = await f.store.load(f.workItemId);
    const now = currentCycle(records, checkpoint);
    assert.deepEqual([now.id, Boolean(now.assuranceInvalidated), Boolean(now.reviewRef), assurancePending], [cycle.id, false, true, false], message);
    assert.ok(Object.keys(now.results).length > 0, message);
    assert.deepEqual(now.results, results, message);
  };
  const { records, checkpoint } = await f.store.load(f.workItemId);
  const { results } = currentCycle(records, checkpoint);
  const restore = () => resume(f.store, { cwd: f.repo, ...actor });
  const read = () => host.shell('postToolUse', 'git status');

  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => other.kill());
  const byOther = async file => {
    const marker = await readJson(file);
    for (const item of [marker, ...(marker.obligations ?? [])]) if (item.owner) item.owner.pid = other.pid;
    await writeJson(file, marker);
  };

  // A tool ends while another process restores the work item. Its hook waits.
  const token = await f.store.beginRecovery(f.workItemId);
  await byOther(f.store.recoveryPath(f.workItemId));
  const [message] = await Promise.all([read(), pause(700).then(() => f.store.completeRecovery(f.workItemId, token))]);
  assert.equal(message, '');
  await kept('The hook must wait for the other process');

  // The work item is restored while the hook of a tool still runs in another process.
  const running = await f.store.markAssurancePending(f.workItemId, 'Recheck candidate after postToolUse:bash');
  await byOther(f.store.assurancePath(f.workItemId));
  await restore();
  assert.deepEqual((await readJson(f.store.assurancePath(f.workItemId))).obligations.map(item => item.token), [running]);
  await f.store.clearAssurancePending(f.workItemId, running);
  await kept('The running hook settles its own recheck');

  // The user stopped the command that restored the work item, so nobody finishes it.
  await f.store.beginRecovery(f.workItemId);
  assert.match(await read(), /not restored yet\. Previous results are kept\. Run sdlc resume/u);
  await restore();
  await kept('An unfinished recheck of unchanged files');

  // Another command holds the work item when a deployment ends. The reset of DEV and STAGING is not forgotten.
  const { transaction } = f.store;
  f.store.transaction = async () => {
    f.store.transaction = transaction;
    throw new SdlcError('LOCK_BUSY', 'The work item is in use');
  };
  assert.match(await host.shell('postToolUse', './deploy.sh'), /in use\. Previous results are kept\. Run sdlc resume/u);
  await restore();
  await kept('The local results do not depend on a deployment');
  const reset = await f.store.load(f.workItemId);
  assert.deepEqual(currentCycle(reset.records, reset.checkpoint).invalidatedEnvironments, ['DEV', 'STAGING']);

  // Another process starts to restore the work item just before the hook writes the Test Plan.
  const interrupt = async () => {
    f.store.transaction = async function (...args) {
      const outcome = await transaction.apply(this, args);
      if (outcome?.reset !== undefined) {
        f.store.transaction = transaction;
        const recovery = await f.store.beginRecovery(f.workItemId);
        await byOther(f.store.recoveryPath(f.workItemId));
        restored = pause(700).then(() => f.store.completeRecovery(f.workItemId, recovery));
      }
      return outcome;
    };
    const answer = await read();
    await restored;
    return answer;
  };
  let restored;
  assert.equal(await interrupt(), '');
  await kept('A Test Plan that is written later costs no results');

  // `resume` waits for a hook that holds the work item.
  f.store.lockOptions = {};
  await Promise.all([withLock(path.join(f.store.workPath(f.workItemId), '.lock'), () => pause(1_000)),
    pause(100).then(() => runCli(['resume', '--home', f.home, '--cwd', f.repo, '--session', f.sessionId,
      '--work-item', f.workItemId], process, { createStore: () => f.store }))]);
  await kept('Restored after the wait');

  // The real programs side by side. On a busy computer a hook may give up, but it keeps the results and says so.
  const hook = () => cli(f, ['hook', 'postToolUse', '--home', f.home], { sessionId: f.sessionId, cwd: f.repo,
    toolName: 'bash', toolArgs: { command: 'git status' }, toolResult: { resultType: 'success', textResultForLlm: '' } });
  const outcomes = await Promise.all([hook(), cli(f, ['resume', '--home', f.home, '--work-item', f.workItemId]), hook(), hook()]);
  for (const { code, json, stderr } of outcomes) {
    assert.equal(code, 0, stderr || JSON.stringify(json));
    assert.match(json?.additionalContext ?? '', /^$|Previous results are kept/u);
  }
  await restore();
  await kept('Real processes');

  // A changed file still starts over, and the next command writes the Test Plan.
  await fs.writeFile(path.join(f.repo, 'changed.mjs'), 'export const changed = true;\n');
  assert.match(await interrupt(), /tests reset to NotRun/u);
  const waiting = async () => {
    const state = await f.store.load(f.workItemId);
    return currentCycle(state.records, state.checkpoint).pendingPlanSync;
  };
  assert.equal(await waiting(), true);
  await restore();
  assert.equal(await waiting(), false);
});

test('T-266 a commit without a recorded review result gives one reminder', async t => {
  const f = await coding(await fixture(t));
  const host = play(f, 'copilot');
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const commit = () => host.shell('postToolUse', 'git commit -m "Add the export"');
  assert.equal(await commit(), '');
  const { cycle } = await startCycle(f.store, { ...actor, cause: 'Validate the candidate' });
  assert.equal(await commit(), '', 'The local tests come first');
  await recordFixtureTests(f.store, cycle, cycleTests(cycle).filter(item => item.environment === 'local' && item.checkpoint === 'pre-review'));
  assert.equal(await host.shell('postToolUse', 'git status'), '');
  // Even if the framework cannot remember that it said so.
  await withLock(`${f.store.sessionPath(f.sessionId)}.lock`, async () => {
    assert.match(await commit(), /No result of/u);
  });
  assert.match(await commit(), /No result of .*\/review is recorded.*ask the user .* review-result/u);
  assert.equal(await host.shell('postToolUse', 'git push origin HEAD'), '', 'It says so once');

  await fs.writeFile(path.join(f.repo, 'changed.mjs'), 'export const changed = true;\n');
  const { cycle: next } = await startCycle(f.store, { ...actor, cause: 'Validate the changed candidate' });
  assert.notEqual(next.id, cycle.id);
  await recordFixtureTests(f.store, next, cycleTests(next).filter(item => item.environment === 'local' && item.checkpoint === 'pre-review'));
  await completeReview(f, next);
  assert.equal(await commit(), '', 'The result is recorded');
});

test('T-267 a work item from another computer starts again without its approvals', async t => {
  const f = await coding(await fixture(t));
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Approve the documents', '-m', (await formatAudit(f.store, f.workItemId)).trailers);
  const { workItemId } = f;
  // The same branch, but a home that has never seen the work item.
  const { store } = await fixture(t, { initialize: false });
  const actor = { workItemId, sessionId: 'session-b' };
  await captureUserInput(store, { sessionId: actor.sessionId, input: 'Continue the work.' });
  const unknown = { code: 'BINDING', message: /has no records of work item wi-test\. .*start it again here with `sdlc init`: approvals and reviews do not carry over/u };
  await assert.rejects(() => resume(store, { cwd: f.repo, sessionId: actor.sessionId }), unknown);
  await assert.rejects(() => prepareDecision(store, { ...actor, kind: 'approval',
    effect: { transition: { from: 'requirements', to: 'test-design' } } }), unknown);

  const started = await store.init({ ...actor, repositoryId: 'primary', cwd: f.repo });
  assert.match(started.warning, /started with another agent CLI, home or computer\. Its approvals and reviews do not count here/u);
  const restored = await resume(store, { cwd: f.repo, sessionId: actor.sessionId });
  assert.equal(restored.phase, 'requirements');
  assert.deepEqual((await store.records(workItemId)).filter(record => record.type === 'event'), []);
  assert.equal((await store.init({ ...actor, repositoryId: 'primary', cwd: f.repo })).warning, undefined, 'Only the first start is a new one');
  await grant({ ...f, store, sessionId: actor.sessionId }, 'approval',
    { transition: { from: 'requirements', to: 'test-design' } }, { prepared: true });
  assert.deepEqual((await store.records(workItemId)).filter(record => record.type === 'event').map(event => event.sequence), [4],
    'The history already holds three decisions');

  // The first computer gets both kinds with the branch, and keeps its own state.
  await f.runGit('add', '.');
  await f.runGit('commit', '-qm', 'Approve again', '-m', (await formatAudit(store, workItemId)).trailers);
  await resume(store, { cwd: f.repo, sessionId: actor.sessionId });
  assert.equal((await store.load(workItemId)).checkpoint.phase, 'test-design');

  // Lost records of the same home still come back from the history.
  await fs.rm(path.join(f.store.workPath(workItemId), 'checkpoint.json'));
  await assert.rejects(() => f.store.init({ workItemId, sessionId: f.sessionId, repositoryId: 'primary', cwd: f.repo }),
    { code: 'RECOVERY', message: /run sdlc resume/u });
});

test('T-265 a command waits for the hook of another tool', async t => {
  const f = await coding(await fixture(t));
  f.clock.now = Date.now;
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const { cycle } = await startCycle(f.store, { ...actor, cause: 'Validate the candidate' });
  await recordFixtureTests(f.store, cycle, cycleTests(cycle).filter(item => item.environment === 'local' && item.checkpoint === 'pre-review'));
  await completeReview(f, cycle);
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => other.kill());
  const command = (...words) => runCli([...words, '--home', f.home, '--cwd', f.repo, '--session', f.sessionId, '--work-item', f.workItemId],
    process, { createStore: () => new Store(f.home, { clock: f.clock }) });

  // The hook of another tool is still checking the files. A command that does not wait finds no valid tests and no review.
  const token = await f.store.markAssurancePending(f.workItemId, 'Recheck candidate after postToolUse:bash');
  const marker = await readJson(f.store.assurancePath(f.workItemId));
  for (const item of [marker, ...marker.obligations]) if (item.owner) item.owner.pid = other.pid;
  await writeJson(f.store.assurancePath(f.workItemId), marker);
  // Never with the lock: the hook needs it to finish its check.
  const holder = new Store(f.home, { clock: f.clock });
  holder.waitsForRechecks = true;
  assert.equal((await Promise.race([holder.holding(() => holder.load(f.workItemId)), pause(5_000, 'It waits', { ref: false })])).assurancePending, true);
  const [{ result }] = await Promise.all([command('status'), pause(700).then(() => f.store.clearAssurancePending(f.workItemId, token))]);
  const { records, checkpoint, assurancePending } = await f.store.load(f.workItemId);
  const now = currentCycle(records, checkpoint);
  assert.deepEqual([now.id, Boolean(now.assuranceInvalidated), Boolean(now.reviewRef), assurancePending], [cycle.id, false, true, false]);
  assert.equal(result.nextAction, (await command('status')).result.nextAction);

  // Another process holds the work item for longer than the usual quarter of a second.
  const started = Date.now();
  await Promise.all([withLock(path.join(f.store.workPath(f.workItemId), '.lock'), () => pause(1_500)), pause(100).then(() => command('prune'))]);
  assert.ok(Date.now() - started >= 1_400);

  // Without a word, `check` checks everything.
  assert.deepEqual((await command('check')).result, (await command('check', 'all')).result);
  // A refusal of a text that is too long names both lengths, so the agent does not have to guess.
  assert.throws(() => text('x'.repeat(301), 'review capability rationale', 300), /it has 301 characters, at most 300 are allowed/u);
});

test('T-268 a long turn without a break does not fill the records of the work item', async t => {
  const rows = Array.from({ length: 40 }, (_, index) => `| T-${index} | FR-001 | AC-001.1 | local | unit | pre-review | automated | agent | local | ${
    'The export contains every row in its order. '.repeat(12)} | test/unit.mjs | NotRun |`);
  const f = await coding(await fixture(t), { testPlan: ['# Plan',
    '| ID | Requirements | Conditions | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Status |',
    `|${' --- |'.repeat(12)}`, ...rows].join('\n') });
  const host = play(f, 'copilot');
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const size = async () => byteSize(await f.store.records(f.workItemId));
  let last;
  const validate = async round => {
    await fs.writeFile(path.join(f.repo, 'core.mjs'), `export const round = ${round};\n`);
    ({ cycle: last } = await startCycle(f.store, { ...actor, cause: 'Validate the candidate' }));
  };
  let rounds = 0;
  while (await size() < LIMITS.workingSet / 2) await validate(rounds++);
  await recordFixtureTests(f.store, last, cycleTests(last));
  // The agent never ends its turn. The hook after a tool archives what is finished.
  assert.equal(await host.shell('postToolUse', 'git status'), '');
  const { records, checkpoint } = await f.store.load(f.workItemId);
  assert.equal(records.filter(record => record.type === 'cycle').length, 1);
  assert.equal(currentCycle(records, checkpoint).id, last.id);
  assert.equal(Object.keys(currentCycle(records, checkpoint).results).length, 40, 'The current results stay');

  // Without a hook, the refusal names the way out.
  await assert.rejects(async () => { for (;;) await validate(rounds++); }, { code: 'CAPACITY', message: /Run `sdlc prune`/u });
  await pruneWork(f.store, f.workItemId);
  await validate(rounds++);

  // The commands of the agent make room by themselves, also several in one script.
  for (let index = 0; index < 12; index++) {
    await fs.writeFile(path.join(f.repo, 'core.mjs'), `export const round = ${rounds++};\n`);
    const { code, json } = await cli(f, ['cycle', 'start', '--input-json', JSON.stringify({ ...actor, cause: 'Validate the candidate' })]);
    assert.equal(code, 0, JSON.stringify(json));
  }
});
