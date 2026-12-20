export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["src/hosts.mjs", "src/claude-review.mjs"]}],
  "plannedCases": [{"id": "T-CCS01", "selectors": [{"name": "T-CCS01 Claude host, hook adapter, and review scope unit contract", "parents": []}]}]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fixture, captureUserInput } from './helpers.mjs';
import { parseArguments } from '../src/cli-arguments.mjs';
import { CLAUDE_HOOK_EVENTS, formatHookOutput, resolveSessionId, validateCliHost } from '../src/hosts.mjs';
import { gate, normalizeHook } from '../src/gate.mjs';
import { handleHook, normalizeStopBackgroundTaskIds } from '../src/hooks.mjs';
import { validateClaudeReviewScope } from '../src/claude-review.mjs';

test('T-CCS01 Claude host, hook adapter, and review scope unit contract', async t => {
  const env = { CLAUDE_CODE_SESSION_ID: 'claude-native', SDLC_SESSION_ID: 'explicit-env' };
  assert.equal(validateCliHost(parseArguments(['status']).flags.host), 'copilot');
  assert.equal(validateCliHost(parseArguments(['status', '--host', 'claude']).flags.host), 'claude');
  assert.throws(() => validateCliHost('other'), { code: 'INPUT' });
  assert.throws(() => parseArguments(['status', '--host=claude', '--host', 'copilot']), { code: 'INPUT' });
  assert.equal(resolveSessionId({}, 'copilot', { CLAUDE_CODE_SESSION_ID: 'claude-native' }), undefined);
  assert.equal(resolveSessionId({}, 'claude', { CLAUDE_CODE_SESSION_ID: 'claude-native' }), 'claude-native');
  assert.equal(resolveSessionId({}, 'claude', env), 'explicit-env');
  assert.equal(resolveSessionId({ session: 'explicit' }, 'claude', env), 'explicit');
  for (const [name, tool] of [['Bash', 'bash'], ['PowerShell', 'powershell'], ['Read', 'view'],
    ['Write', 'create'], ['Edit', 'edit'], ['MultiEdit', 'edit'], ['NotebookEdit', 'edit'],
    ['AskUserQuestion', 'ask_user'], ['Monitor', 'Monitor']]) {
    assert.equal(normalizeHook({ tool_name: name, toolName: 'ignored' }, { cliHost: 'claude' }).toolName, tool);
  }
  assert.equal(normalizeHook({ tool_name: 'NotebookEdit', tool_input: { notebook_path: 'a.ipynb' } },
    { cliHost: 'claude' }).toolArgs.notebook_path, 'a.ipynb');
  assert.deepEqual(JSON.parse(formatHookOutput('claude', 'gate', 'gate', {
    advisory: true, advisoryReason: 'Requires context', permissionDecision: 'deny',
  })), {
    systemMessage: 'AI SDLC advisory: Requires context',
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: 'AI SDLC advisory: Requires context' },
  });

  const f = await fixture(t, { cliHost: 'claude', initialize: false });
  const { store, sessionId } = f;
  const payload = (event, extra = {}) => ({ hook_event_name: event, session_id: sessionId, cwd: f.repo, ...extra });
  const fire = (event, extra) => event === 'PreToolUse' ? gate(store, payload(event, extra)) :
    handleHook(store, event, payload(event, extra));
  const receiptId = async () => JSON.parse(await fs.readFile(store.sessionPath(sessionId), 'utf8')).lastReceiptId;
  const prompt = 'Explain the local test workflow.';
  const first = await captureUserInput(store, { sessionId, input: prompt });
  assert.equal(first.captureProvenance, 'supported-input-hook');
  for (const extra of [{ agent_id: 'worker' }, { is_synthetic: true }, { task_id: 'task' }, { origin: 'automation' }]) {
    await assert.rejects(fire('UserPromptSubmit', { prompt, ...extra }), { code: 'PROVENANCE' });
    assert.equal(await receiptId(), first.id);
  }
  await assert.rejects(fire('UserPromptSubmit', { prompt, hook_event_name: 'Stop' }), { code: 'HOOK' });
  await fire('PostToolUse', { tool_name: 'AskUserQuestion', tool_response: { answers: { question: 'Answer' } } });
  assert.equal(await receiptId(), first.id);

  const command = { tool_name: 'Bash', tool_input: { command: 'git status' }, tool_use_id: 'request-one' };
  await fire('PreToolUse', command);
  await fire('UserPromptSubmit', { prompt: 'While the shell is active.' });
  assert.equal(await receiptId(), first.id);
  await fire('PostToolUse', { ...command, tool_response: {} });
  await fire('Stop', { background_tasks: [{ id: '' }] });
  await fire('UserPromptSubmit', { prompt: 'The task inventory was not authoritative.' });
  assert.equal(await receiptId(), first.id);
  await fire('Stop', { background_tasks: [] });
  await fire('UserPromptSubmit', { prompt: 'The shell has stopped.', agent_type: 'named-main-agent' });
  assert.notEqual(await receiptId(), first.id);
  const second = await receiptId();
  await fire('PreToolUse', { ...command, tool_use_id: 'request-two' });
  await fire('PostToolUseFailure', { ...command, tool_use_id: 'other-request' });
  await fire('UserPromptSubmit', { prompt: 'Unrelated completion.' });
  assert.equal(await receiptId(), second);
  await fire('PermissionDenied', { ...command, tool_use_id: 'request-two' });
  await fire('UserPromptSubmit', { prompt: 'The shell was not started.' });
  assert.notEqual(await receiptId(), second);

  const beforeInterruptedTransition = await receiptId();
  const interrupted = { ...command, tool_use_id: 'interrupted-request' };
  const originalFault = store.fault;
  store.fault = async point => {
    if (point === 'input-guard:journal') throw new Error('Injected after guard journal publication');
  };
  try {
    await assert.rejects(fire('PreToolUse', interrupted), /after guard journal publication/u);
  } finally {
    store.fault = originalFault;
  }
  await fire('UserPromptSubmit', { prompt: 'The interrupted transition must still block receipt credit.' });
  assert.equal(await receiptId(), beforeInterruptedTransition);
  await fire('PostToolUseFailure', interrupted);
  await fire('UserPromptSubmit', { prompt: 'The exact interrupted shell call has ended.' });
  assert.notEqual(await receiptId(), beforeInterruptedTransition);

  for (const event of ['PreCompact', 'SessionStart', 'SessionEnd']) await fire(event);
  assert.equal(Object.keys(CLAUDE_HOOK_EVENTS).length, 9);
  assert.equal(normalizeStopBackgroundTaskIds(undefined).authoritative, false);

  const blocked = { status: 'Blocked', blockingFindings: [], reviewScope: {
    cliHost: 'claude', command: '/code-review', provenance: 'native-review-unavailable',
    reason: 'Native Review is not installed.',
  } };
  validateClaudeReviewScope(blocked);
  assert.throws(() => validateClaudeReviewScope({ ...blocked, blockingFindings: ['unexpected'] }), { code: 'EVIDENCE' });
  assert.throws(() => validateClaudeReviewScope({ ...blocked, reviewScope: {
    ...blocked.reviewScope, reason: 'x'.repeat(601),
  } }), { code: 'INPUT' });
});
