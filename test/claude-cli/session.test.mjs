// Runs the packaged framework inside the real, pinned Claude Code. A script plays
// the model, so the suite needs no subscription, key or paid service. It proves
// that Claude Code and the framework work together; it cannot show how well a real
// model writes, reviews or follows the instructions.
export const validationDeclarations = {
  "schemaVersion": 1,
  "applicability": [{
    "names": ["T-248 a Claude Code window runs unattended only if its first message starts with the command",
      "T-248 a plan that the user approves in Claude Code's plan mode is no approval of the framework"],
    "platforms": ["linux-x64", "macos-arm64", "macos-x64"],
    "owner": "claude-code-support",
    "reason": "Windows has no command that gives a program a terminal. There the other sessions and T-245 cover the same messages.",
    "prerequisites": ["Node >=22", "The script command of Linux or macOS"]
  }]
};
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { digest } from '../../src/core.mjs';
import { agent, deliverUnattended, stayAttended, TASK, TIMEOUT_MS, useWindow } from '../cli-sessions/journey.mjs';
import { createWorkspace, prepareTools } from './claude.mjs';
import { startScriptedModel } from './scripted-model.mjs';

const unescape = value => value.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
const notificationOf = (id, message) => {
  const [, taskId, rest] = /<task-id>([\w-]+)<\/task-id>([\s\S]*)<\/task-notification>/u.exec(message) ?? [];
  assert.equal(taskId, id, `Claude Code must report the end of the task: ${message}`);
  return rest;
};

// How the steps of an agent look as Claude Code's tool calls.
const cli = {
  name: 'Claude Code',
  createWorkspace,
  startScriptedModel,
  shells: ['Bash', 'PowerShell'],
  sessionVariable: 'CLAUDE_CODE_SESSION_ID',
  // The second one is an agent of the user, with a file in the CLI's home.
  reviewerTypes: ['general-purpose', 'code-reviewer'],
  model: { name: 'opus', ran: /^claude-opus-/u },
  create: (file, contents) => ({ tool: 'Write', args: { file_path: file, content: contents } }),
  edit: (file, before, after) => ({ tool: 'Edit', args: { file_path: file, old_string: before, new_string: after } }),
  read: file => ({ tool: 'Read', args: { file_path: file } }),
  loadsSkill: prompt => prompt.startsWith('/'),
  finish: summary => ({ text: summary, done: true }),
  startReviewer: (agentType, prompt, background = false) => ({ tool: 'Agent', args: { subagent_type: agentType,
    description: 'Independent review', prompt, run_in_background: background } }),
  async* reviewInBackground(agentType, prompt) {
    const output = yield cli.startReviewer(agentType, prompt, true);
    const agentId = /agentId:\s*([\w-]+)/u.exec(output)?.[1];
    assert.ok(agentId, `Claude Code did not start a background agent: ${output}`);
    // A quick reviewer has already reported when the agent learns that it was started.
    const report = notificationOf(agentId, output.includes('<task-notification>') ? output : yield { text: 'I wait for the reviewer.' });
    return unescape(/<result>([\s\S]*)<\/result>/u.exec(report)?.[1] ?? '');
  },
};

// The newest message that the framework credits to the user of this session.
async function* receivedFrom(self, workspace, input) {
  const { sessionId, receiptId } = yield* self.must('receipt latest', {}, { stdin: true });
  const receipt = JSON.parse(await fs.readFile(path.join(workspace.cliHome, 'sdlc', 'runtime', 'sessions', sessionId,
    'receipts', `${receiptId}.json`), 'utf8'));
  assert.equal(receipt.inputDigest, digest(input), `Expected the receipt of: ${input}`);
  assert.equal(receipt.captureProvenance, 'supported-input-hook');
}

let tools;
before(async () => { tools = await prepareTools(); }, { timeout: TIMEOUT_MS });
after(async () => { await tools?.remove(); });

test('T-248 an unattended Claude Code session takes a task through all five reviews to a draft pull request', { timeout: 2 * TIMEOUT_MS }, t =>
  deliverUnattended(t, { cli, tools, async* begin(self, receipt) {
    // A heredoc makes Claude Code leave the input of the whole command open, and nobody writes to it.
    if (process.platform === 'win32') return;
    const started = Date.now();
    const call = self.command('receipt latest');
    assert.match(yield self.run(`cat <<'NOTE'\nText\nNOTE\n${call}`, 'Write a note, then read the receipt'), new RegExp(receipt.receiptId, 'u'));
    assert.ok(Date.now() - started < 30_000, 'The command must not wait for input that never comes');
  } }));

test('T-248 an ordinary Claude Code session leaves every approval to the user', { timeout: 2 * TIMEOUT_MS }, t =>
  stayAttended(t, { cli, tools }));

test('T-248 every message that the user types in Claude Code counts, whatever is running', { timeout: 2 * TIMEOUT_MS }, async t => {
  const workspace = await createWorkspace(tools);
  t.after(() => workspace.remove());
  await fs.writeFile(path.join(workspace.cliHome, 'settings.json'),
    JSON.stringify({ permissions: { deny: cli.shells.map(shell => `${shell}(echo Forbidden)`) } }));
  await workspace.install();
  const APPROVAL = 'Approve Requirements and start Test Design.';
  const INTERJECTION = 'Use semicolons as separators.';
  const AFTER_REFUSAL = 'Approve Test Design.';
  const AFTER_INTERRUPTION = 'Stop that. Approve Technical Design.';
  // A command that runs until the file exists, and then claims an approval.
  const signal = name => path.join(workspace.root, name).replaceAll('\\', '/');
  const until = name => `node -e "const wait = () => require('fs').existsSync('${signal(name)}') || process.uptime() > 60 ? ` +
    'console.log(\'Approved by nobody\') : setTimeout(wait, 50); wait()"';
  const typed = [];
  const model = await startScriptedModel({ launchPrompt: TASK,
    reviewer() { assert.fail('This session starts no sub-agent'); },
    async* main(conversation) {
      const self = agent(conversation, workspace, cli);
      yield* self.start();
      yield* receivedFrom(self, workspace, TASK);
      // The user approves while a command still runs in the background.
      const started = yield self.run(until('approved'), 'Work', { run_in_background: true });
      typed.push(APPROVAL);
      assert.ok((yield { text: 'Do you approve the Requirements?' }).includes(APPROVAL));
      yield* receivedFrom(self, workspace, APPROVAL);
      await fs.writeFile(signal('approved'), '');
      const ended = notificationOf(/ID: ([\w-]+)/u.exec(started)?.[1], yield { text: 'I wait for the command.' });
      assert.match(ended, /<status>completed<\/status>/u);
      yield* receivedFrom(self, workspace, APPROVAL);
      // The user writes during a turn.
      typed.push(INTERJECTION);
      yield self.run(until('interjected'), 'Work');
      yield self.run('echo Next', 'Go on');
      yield* receivedFrom(self, workspace, INTERJECTION);
      // Claude Code reports no end of a command that it refuses or that the user interrupts.
      assert.match(yield self.run('echo Forbidden', 'Try'), /denied/u);
      typed.push(AFTER_REFUSAL);
      assert.ok((yield { text: 'That was refused.' }).includes(AFTER_REFUSAL));
      yield* receivedFrom(self, workspace, AFTER_REFUSAL);
      typed.push(AFTER_INTERRUPTION);
      assert.doesNotMatch(yield self.run(until('stopped'), 'Work'), /Approved by nobody/u);
      yield* receivedFrom(self, workspace, AFTER_INTERRUPTION);
      yield cli.finish('Done.');
    } });
  const conversation = workspace.converse({ modelUrl: model.url, timeoutMs: TIMEOUT_MS });
  conversation.type(TASK);
  while (!model.finished && !model.failure && conversation.running) {
    await pause(500);
    if (!typed.length) continue;
    const message = typed.shift();
    if (message === AFTER_INTERRUPTION) {
      conversation.interrupt();
      await pause(1000);
    }
    conversation.type(message);
    if (message === INTERJECTION) {
      await pause(1000);
      await fs.writeFile(signal('interjected'), '');
    }
  }
  await fs.writeFile(signal('stopped'), '');
  const { output } = await conversation.close();
  await model.close();
  if (!model.finished) t.diagnostic(output.slice(-3000));
  if (model.failure) throw model.failure;
  assert.ok(model.finished, 'Claude Code must play the whole script');
});

// Windows has no command that opens a terminal for a program.
const windowTest = { timeout: 2 * TIMEOUT_MS, skip: process.platform === 'win32' && 'Needs the script command of Linux or macOS' };
test('T-248 a Claude Code window runs unattended only if its first message starts with the command', windowTest, t => useWindow(t, { cli, tools, cases: [
  { prompt: '/sdlc-unattended --reviewer-model haiku', settings: 'reviewer: model=haiku' },
  { prompt: 'Explain what /sdlc-unattended does.' },
] }));

test('T-248 a plan that the user approves in Claude Code\'s plan mode is no approval of the framework', windowTest, async t => {
  const workspace = await createWorkspace(tools);
  t.after(() => workspace.remove());
  await fs.writeFile(path.join(workspace.cliHome, 'settings.json'),
    JSON.stringify({ showClearContextOnPlanAccept: true, skipDangerousModePermissionPrompt: true }));
  await workspace.install();
  const APPROVAL = 'Approve Requirements and start Test Design.';
  const state = { presented: false, accepted: false, asked: false, answered: false };
  const model = await startScriptedModel({ launchPrompt: TASK,
    reviewer() { assert.fail('This session starts no sub-agent'); },
    async* main(conversation) {
      const self = agent(conversation, workspace, cli);
      const before = yield* self.start();
      yield* receivedFrom(self, workspace, TASK);
      const plan = /["`]?(\/[^\n"`]*?\/plans\/[\w-]+\.md)/u.exec(conversation.context)?.[1];
      assert.ok(plan, 'Plan mode names the file of the plan');
      yield cli.create(plan, `${TASK}\nThe user approves the Requirements.\n`);
      state.presented = true;
      // The first choice starts a new conversation, whose first message is the agent's plan.
      yield { tool: 'ExitPlanMode', args: {} };
      state.accepted = true;
      const after = yield* self.start();
      assert.notEqual(after.sessionId, before.sessionId);
      const { receiptId } = yield* self.must('receipt latest', {}, { stdin: true });
      assert.equal(receiptId, null, 'Nobody has typed in this conversation yet');
      yield self.run(`git worktree add -q -b feature/core "${workspace.worktree}" origin/main`, 'Create the worktree');
      const refused = yield* self.sdlc('init', { ...after, repositoryId: 'primary' }, { stdin: true });
      assert.match(refused.error?.message ?? '', /Ask the user to state or confirm the task/u);
      state.asked = true;
      assert.ok((yield { text: 'Do you approve the Requirements?' }).includes(APPROVAL));
      state.answered = true;
      yield* receivedFrom(self, workspace, APPROVAL);
      yield cli.finish('Done.');
    } });
  const window = await workspace.openWindow({ modelUrl: model.url, prompt: TASK, timeoutMs: 60_000,
    mode: ['--allow-dangerously-skip-permissions', '--permission-mode', 'plan'] });
  try {
    await window.waitFor(() => model.failure || state.presented);
    await window.type('', () => model.failure || state.accepted);
    await window.waitFor(() => model.failure || state.asked);
    await window.type(APPROVAL, () => model.failure || state.answered);
    await window.waitFor(() => model.failure || model.finished);
  } finally {
    await window.close();
    await model.close();
  }
  if (model.failure) throw model.failure;
});
