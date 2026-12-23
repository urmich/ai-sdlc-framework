// Runs the packaged framework inside the real, pinned Claude Code. A script plays
// the model, so the suite needs no subscription, key or paid service. It proves
// that Claude Code and the framework work together; it cannot show how well a real
// model writes, reviews or follows the instructions.
export const validationDeclarations = {
  "schemaVersion": 1,
  "applicability": [{
    "names": ["T-248 a Claude Code window runs unattended only if its first message starts with the command"],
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
  reviewerType: 'general-purpose',
  create: (file, contents) => ({ tool: 'Write', args: { file_path: file, content: contents } }),
  edit: (file, before, after) => ({ tool: 'Edit', args: { file_path: file, old_string: before, new_string: after } }),
  read: file => ({ tool: 'Read', args: { file_path: file } }),
  loadsSkill: prompt => prompt.startsWith('/'),
  finish: summary => ({ text: summary, done: true }),
  async* review(prompt, { background }) {
    const output = yield { tool: 'Agent', args: { subagent_type: 'general-purpose', description: 'Independent review',
      prompt, run_in_background: background } };
    if (!background) return { output };
    const agentId = /agentId:\s*([\w-]+)/u.exec(output)?.[1];
    assert.ok(agentId, `Claude Code did not start a background agent: ${output}`);
    // A quick reviewer has already reported when the agent learns that it was started.
    const report = notificationOf(agentId, output.includes('<task-notification>') ? output : yield { text: 'I wait for the reviewer.' });
    return { output: unescape(/<result>([\s\S]*)<\/result>/u.exec(report)?.[1] ?? '') };
  },
};

let tools;
before(async () => { tools = await prepareTools(); }, { timeout: TIMEOUT_MS });
after(async () => { await tools?.remove(); });

test('T-248 an unattended Claude Code session takes a task through all five reviews to a draft pull request', { timeout: 2 * TIMEOUT_MS }, t =>
  deliverUnattended(t, { cli, tools }));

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
      const receivedFrom = async function* (input) {
        const { sessionId, receiptId } = yield* self.must('receipt latest', {}, { stdin: true });
        const receipt = JSON.parse(await fs.readFile(path.join(workspace.cliHome, 'sdlc', 'runtime', 'sessions', sessionId,
          'receipts', `${receiptId}.json`), 'utf8'));
        assert.equal(receipt.inputDigest, digest(input), `Expected the receipt of: ${input}`);
        assert.equal(receipt.captureProvenance, 'supported-input-hook');
      };
      yield* self.start();
      yield* receivedFrom(TASK);
      // The user approves while a command still runs in the background.
      const started = yield self.run(until('approved'), 'Work', { run_in_background: true });
      typed.push(APPROVAL);
      assert.ok((yield { text: 'Do you approve the Requirements?' }).includes(APPROVAL));
      yield* receivedFrom(APPROVAL);
      await fs.writeFile(signal('approved'), '');
      const ended = notificationOf(/ID: ([\w-]+)/u.exec(started)?.[1], yield { text: 'I wait for the command.' });
      assert.match(ended, /<status>completed<\/status>/u);
      yield* receivedFrom(APPROVAL);
      // The user writes during a turn.
      typed.push(INTERJECTION);
      yield self.run(until('interjected'), 'Work');
      yield self.run('echo Next', 'Go on');
      yield* receivedFrom(INTERJECTION);
      // Claude Code reports no end of a command that it refuses or that the user interrupts.
      assert.match(yield self.run('echo Forbidden', 'Try'), /denied/u);
      typed.push(AFTER_REFUSAL);
      assert.ok((yield { text: 'That was refused.' }).includes(AFTER_REFUSAL));
      yield* receivedFrom(AFTER_REFUSAL);
      typed.push(AFTER_INTERRUPTION);
      assert.doesNotMatch(yield self.run(until('stopped'), 'Work'), /Approved by nobody/u);
      yield* receivedFrom(AFTER_INTERRUPTION);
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
test('T-248 a Claude Code window runs unattended only if its first message starts with the command', {
  timeout: 2 * TIMEOUT_MS, skip: process.platform === 'win32' && 'Needs the script command of Linux or macOS',
}, t => useWindow(t, { cli, tools, cases: [
  { prompt: '/sdlc-unattended --reviewer-model haiku', settings: 'reviewer: model=haiku' },
  { prompt: 'Explain what /sdlc-unattended does.' },
] }));
