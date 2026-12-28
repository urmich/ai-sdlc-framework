// Runs the packaged framework inside the real, pinned Copilot CLI. A script
// plays the model, so the suite needs no subscription, token or paid service. It
// proves that Copilot and the framework work together; it cannot show how well
// a real model writes, reviews or follows the instructions.
export const validationDeclarations = {
  "schemaVersion": 1,
  "applicability": [{
    "names": [
      "T-240 a Copilot window runs unattended only if its first message starts with the command",
      "T-240 an approval that the user types into Copilot's question dialog counts"
    ],
    "platforms": ["linux-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "Windows has no command that gives a program a terminal. T-242 checks the same text of Copilot on Windows.",
    "prerequisites": ["Node >=22", "The script command of Linux or macOS"]
  }]
};
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { approveInDialog, deliverUnattended, stayAttended, TIMEOUT_MS, useWindow } from '../cli-sessions/journey.mjs';
import { createWorkspace, prepareTools } from './copilot.mjs';
import { startScriptedModel } from './scripted-model.mjs';

// How the steps of an agent look as Copilot's tool calls.
const cli = {
  name: 'Copilot',
  createWorkspace,
  startScriptedModel,
  shells: ['bash', 'powershell'],
  sessionVariable: 'COPILOT_AGENT_SESSION_ID',
  reviewerTypes: ['code-review', 'general-purpose'],
  model: { name: 'scripted', ran: /^scripted$/u },
  create: (file, contents) => ({ tool: 'create', args: { path: file, file_text: contents } }),
  edit: (file, before, after) => ({ tool: 'edit', args: { path: file, old_str: before, new_str: after } }),
  read: file => ({ tool: 'view', args: { path: file } }),
  loadsSkill: () => true,
  finish: summary => ({ tool: 'task_complete', args: { summary }, done: true }),
  startReviewer: (agentType, prompt, background = false) => ({ tool: 'task', args: { agent_type: agentType, name: `independent-${agentType}`,
    description: 'Independent review', prompt, mode: background ? 'background' : 'sync' } }),
  async* reviewInBackground(agentType, prompt) {
    const output = yield cli.startReviewer(agentType, prompt, true);
    const agentId = /agent_id:?\s*["']?([\w-]+)/iu.exec(output)?.[1];
    assert.ok(agentId, `Copilot did not start a background agent: ${output}`);
    return yield { tool: 'read_agent', args: { agent_id: agentId, wait: true, timeout: 60 } };
  },
};

let tools;
before(async () => { tools = await prepareTools(); }, { timeout: TIMEOUT_MS });
after(async () => { await tools?.remove(); });

test('T-240 an unattended Copilot session takes a task through all five reviews to a draft pull request', { timeout: 2 * TIMEOUT_MS }, t =>
  deliverUnattended(t, { cli, tools, async* begin(self, receipt) {
    // Copilot answers for the absent person. That is no user input.
    assert.match(yield { tool: 'ask_user', args: { question: 'Which case?' } }, /not available to respond/u);
    assert.deepEqual(yield* self.must('receipt latest', {}, { stdin: true }), receipt);
    // In autopilot Copilot tells the agent to go on when it stops too early. That is no user input either.
    assert.match(yield { text: 'I stop here for a moment.' }, /You have not yet marked the task as complete/u);
    assert.deepEqual(yield* self.must('receipt latest', {}, { stdin: true }), receipt);
  } }));

test('T-240 an ordinary Copilot session leaves every approval to the user', { timeout: 2 * TIMEOUT_MS }, t =>
  stayAttended(t, { cli, tools }));

// Windows has no command that opens a terminal for a program. There, the same
// text of Copilot is covered by T-242, and `copilot -p` by the sessions above.
test('T-240 a Copilot window runs unattended only if its first message starts with the command', {
  timeout: 2 * TIMEOUT_MS, skip: process.platform === 'win32' && 'Needs the script command of Linux or macOS',
}, t => useWindow(t, { cli, tools, cases: [
  { prompt: '/sdlc-unattended --reviewer-model scripted', settings: 'reviewer: model=scripted' },
  { prompt: '/sdlc-unattended --reviewer-model scripted Wait until I name the task, then follow /sdlc-coding.',
    settings: 'reviewer: model=scripted' },
  { prompt: 'Explain what /sdlc-unattended does.' },
] }));

test('T-240 an approval that the user types into Copilot\'s question dialog counts', {
  timeout: 2 * TIMEOUT_MS, skip: process.platform === 'win32' && 'Needs the script command of Linux or macOS',
}, t => approveInDialog(t, { cli, tools, decline: { key: '3', instead: 'Do not start the app.' },
  question: message => ({ tool: 'ask_user', args: { message, requestedSchema: { type: 'object',
    properties: { answer: { type: 'string', title: 'Your answer' } }, required: ['answer'] } } }),
  unwrap: answer => /^User responded: (.*)$/u.exec(answer.trim())?.[1] }));
