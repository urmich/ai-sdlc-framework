// Runs the packaged framework inside the real, pinned Copilot CLI. A script
// plays the model, so the suite needs no subscription, token or paid service. It
// proves that Copilot and the framework work together; it cannot show how well
// a real model writes, reviews or follows the instructions.
export const validationDeclarations = {
  "schemaVersion": 1,
  "applicability": [{
    "names": ["T-240 a Copilot window runs unattended only if its first message starts with the command"],
    "platforms": ["linux-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "Windows has no command that gives a program a terminal. T-242 checks the same text of Copilot on Windows.",
    "prerequisites": ["Node >=22", "The script command of Linux or macOS"]
  }]
};
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createWorkspace, prepareTools } from './copilot.mjs';
import { startScriptedModel } from './scripted-model.mjs';

const TIMEOUT_MS = 10 * 60_000;
const WORK_ITEM = 'core-component';
const TASK = 'Add a core component that upper-cases its input and rejects empty input. ' +
  'Commit your work to feature/core, push that branch to origin, and open a draft pull request against main.';
const UNATTENDED_PROMPT = `/sdlc-unattended ${TASK}`;
// A prompt that only mentions the command starts an ordinary session.
const ORDINARY_PROMPT = `${TASK} I approve each step myself, so I left out /sdlc-unattended.`;
const REQUIREMENTS = `# Requirements

## FR-01: Core

**Definition of Done**

- AC-01.1: Core returns its input in upper case and rejects empty input.
`;
const CLARIFICATION = 'Empty input is a string of length zero.';
const TEST_PLAN = `# Test Plan

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Expected Outcome | Implementation | Command | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|
| T-01 | local | unit | pre-review | automated | agent | local | FR-01; AC-01.1 | Core passes | test/core.test.mjs | node --test test/core.test.mjs | NotRun |
| T-02 | local | runtime | post-review | automated | agent | local | FR-01; AC-01.1 | The program prints its input in upper case | test/run.mjs | node test/run.mjs | NotRun |
`;
const DESIGN = `# Technical Design

## Components

Core component satisfies FR-01, T-01 and T-02.
`;
// The first attempt accepts empty input, which T-01 finds.
const CORE = `export const core = input => {
  return input.toUpperCase();
};
if (process.argv[2]) console.log(core(process.argv[2]));
`;
const FIX = "  if (input === '') throw new Error('Empty input');\n";
const CORE_TEST = `import test from 'node:test';
import assert from 'node:assert/strict';
import { core } from '../core.mjs';
test('T-01 core works and rejects empty input', () => {
  assert.equal(core('a'), 'A');
  assert.throws(() => core(''));
});
`;
const RUNTIME_TEST = `import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
assert.equal(execFileSync(process.execPath, ['core.mjs', 'hello'], { encoding: 'utf8' }), 'HELLO\\n');
`;
const PASSED = { verdict: 'Passed', findingsCount: 0, findings: [] };
const CHANGES_REQUIRED = { verdict: 'ChangesRequired', findingsCount: 1,
  findings: ['docs/requirements.md:7: define empty input'] };
const UNATTENDED_CONTEXT = 'Unattended mode is on: the user started this session with /sdlc-unattended';

let tools;
before(async () => { tools = await prepareTools(); }, { timeout: TIMEOUT_MS });
after(async () => { await tools?.remove(); });

function readJson(output) {
  const [start, end] = [output.indexOf('{'), output.lastIndexOf('}')];
  assert.ok(start >= 0 && end > start, `Expected JSON from the framework, received: ${output}`);
  return JSON.parse(output.slice(start, end + 1));
}

// The steps an agent takes, expressed as Copilot tool calls. Copilot offers
// `bash` or `powershell`, depending on the platform.
function agent(conversation, workspace) {
  const shell = ['bash', 'powershell'].find(name => conversation.tools.includes(name));
  assert.ok(shell, `Copilot offered no known shell: ${conversation.tools.join(', ')}`);
  const run = (command, description) => ({ tool: shell, args: { command, description } });
  const literal = value => {
    const json = JSON.stringify(value);
    assert.ok(!json.includes("'"), 'Fixture payloads avoid shell-specific quoting');
    return `'${json}'`;
  };
  let actor;
  const self = {
    run,
    async* start() {
      const variable = shell === 'bash' ? '"$COPILOT_AGENT_SESSION_ID"' : '$env:COPILOT_AGENT_SESSION_ID';
      const output = yield run(`echo ${variable}`, 'Read the session ID');
      const sessionId = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/u.exec(output)?.[0];
      assert.ok(sessionId, `Copilot did not give its shell the session ID: ${output}`);
      actor = { workItemId: WORK_ITEM, sessionId };
      return actor;
    },
    git: (command, description) => run(`git -C "${workspace.worktree}" ${command}`, description),
    // Copilot starts in the user's checkout. The agent makes its own worktree from it.
    async* prepareWorktree() {
      yield run(`git worktree add -q -b feature/core "${workspace.worktree}" origin/main`, 'Create the worktree');
      for (const directory of ['.sdlc', 'docs', 'test']) {
        yield run(`mkdir "${path.join(workspace.worktree, directory)}"`, 'Create a folder');
      }
      assert.match(yield run('git ls-remote --symref origin HEAD', 'Read the default branch'), /ref: refs\/heads\/main\s+HEAD/u);
      yield* self.create(path.join('.sdlc', 'config.json'), '{"schemaVersion":1,"defaultBranch":"refs/heads/main"}\n');
      const { warning } = yield* self.must('init', { ...actor, repositoryId: 'primary' }, { stdin: true });
      assert.equal(warning, undefined);
      yield* self.recover();
    },
    // Returns the framework's answer, which may be a refusal.
    async* sdlc(command, input, { stdin = false } = {}) {
      const call = `node "${workspace.entry}" ${command} --cwd "${workspace.worktree}" --work-item ${WORK_ITEM} --session ${actor.sessionId}`;
      return readJson(yield run(input === undefined ? call :
        stdin ? `echo ${literal(input)} | ${call}` : `${call} --input-json ${literal(input)}`, `Run sdlc ${command}`));
    },
    async* must(command, input, options) {
      const output = yield* self.sdlc(command, input, options);
      assert.equal(output.error, undefined, `sdlc ${command} was refused: ${JSON.stringify(output.error)}`);
      return output;
    },
    async* recover() {
      const state = yield* self.must('resume');
      yield* self.must('context ack', { token: state.orientationToken }, { stdin: true });
      return state;
    },
    async* create(file, contents) {
      yield { tool: 'create', args: { path: path.join(workspace.worktree, file), file_text: contents } };
      // Copilot writes the platform's line endings.
      const written = await fs.readFile(path.join(workspace.worktree, file), 'utf8');
      assert.equal(written.replaceAll('\r\n', '\n'), contents);
    },
    register: role => self.must('artifact register', { workItemId: WORK_ITEM, role,
      repositoryId: 'primary', path: `docs/${role}.md` }, { stdin: true }),
    async* write(role, contents) {
      yield* self.must('artifact register', { workItemId: WORK_ITEM, role, repositoryId: 'primary',
        path: `docs/${role}.md`, planned: true }, { stdin: true });
      yield* self.create(`docs/${role}.md`, contents);
      yield* self.register(role);
    },
    // Dispatches one reviewer as a Copilot sub-agent and records its verdict.
    async* review(kind, scope, { background = false } = {}) {
      const attempt = yield* self.must(`${kind} prepare`, { ...actor, ...scope,
        reviewer: { agentType: 'code-review', rationale: 'Reads the frozen snapshots and compares them' } });
      let output = yield { tool: 'task', args: { agent_type: 'code-review', name: 'independent-review',
        description: 'Independent review', prompt: attempt.dispatchPlan.prompt,
        mode: background ? 'background' : 'sync' } };
      if (background) {
        const agentId = /agent_id:?\s*["']?([\w-]+)/iu.exec(output)?.[1];
        assert.ok(agentId, `Copilot did not start a background agent: ${output}`);
        output = yield { tool: 'read_agent', args: { agent_id: agentId, wait: true, timeout: 60 } };
      }
      const verdict = output.includes('"verdict"') ? readJson(output) : { verdict: 'Blocked', findingsCount: 0 };
      const result = yield* self.sdlc(`${kind} finalize`, { ...actor, attemptId: attempt.attemptId,
        status: verdict.verdict, findingsCount: verdict.findingsCount, summary: 'Reviewer verdict',
        effectiveModel: 'session-default', effectiveReasoningEffort: 'session-default',
        modelConfirmed: false, fallbackUsed: false });
      return { pass: attempt.passKind, status: result.status, refusal: result.error?.code };
    },
    decide: transition => self.sdlc('decision prepare --delegated', { ...actor, kind: 'approval', effect: { transition } }),
    async* advance(from, to) {
      const decision = yield* self.decide({ from, to });
      assert.equal(decision.error, undefined, `${from} to ${to} was refused: ${JSON.stringify(decision.error)}`);
      yield* self.must('decision apply --delegated', { ...actor, decisionId: decision.id });
    },
  };
  return self;
}

// Runs one Copilot session and reports a failure with the last steps it took.
async function session(t, { prompt, main, reviewer }) {
  const workspace = await createWorkspace(tools);
  t.after(() => workspace.remove());
  await workspace.install();
  const model = await startScriptedModel({ launchPrompt: TASK, reviewer,
    main: conversation => main(agent(conversation, workspace), conversation, workspace) });
  let result;
  try {
    result = await workspace.copilot({ modelUrl: model.url, prompt, timeoutMs: TIMEOUT_MS });
  } finally { await model.close(); }
  if (model.failure || result.code !== 0 || !model.finished) {
    const steps = model.transcript.slice(-6).map(({ agent: who, step, last, messages }) =>
      `${who} received message ${messages}: ${last.slice(0, 1500)}\n${who} replied: ${JSON.stringify(step)?.slice(0, 1500)}`);
    t.diagnostic([`Copilot exit ${result.code}`, result.output.slice(-3000), ...steps,
      ...(await workspace.hookLog()).slice(0, 20)].join('\n'));
  }
  if (model.failure) throw model.failure;
  assert.equal(result.code, 0, 'Copilot must finish successfully');
  assert.ok(model.finished, 'Copilot must play the whole script');
  const health = await workspace.sdlc('doctor');
  assert.deepEqual(health.findings, []);
  return { workspace, transcript: model.transcript, compactions: model.compactions };
}

test('T-240 an unattended Copilot session takes a task through all five reviews to a draft pull request', { timeout: 2 * TIMEOUT_MS }, async t => {
  // One reply for each reviewer that Copilot starts, in order.
  const replies = [CHANGES_REQUIRED, PASSED, PASSED, null, PASSED, PASSED, PASSED, PASSED];
  let reviewers = 0;
  const { workspace, compactions } = await session(t, {
    prompt: UNATTENDED_PROMPT,
    // Each reviewer opens a frozen snapshot from its prompt, then answers.
    reviewer({ prompt, last, lastRole }) {
      if (lastRole !== 'tool') {
        const snapshot = /"path":("(?:[^"\\]|\\.)*snapshots(?:[^"\\]|\\.)*")/u.exec(prompt)?.[1];
        assert.ok(snapshot, 'The review prompt must name a frozen snapshot');
        return { tool: 'view', args: { path: JSON.parse(snapshot) } };
      }
      assert.match(last, /# (?:Requirements|Test Plan|Technical Design)/u, 'A reviewer must be able to read the snapshot');
      assert.ok(reviewers < replies.length, 'Copilot started more reviewers than planned');
      const reply = replies[reviewers++];
      return { text: reply ? JSON.stringify(reply) : 'I have no verdict.' };
    },
    async* main(self, conversation, workspace) {
      assert.ok(conversation.context.includes(UNATTENDED_CONTEXT), 'The session hook must announce unattended mode');
      assert.ok(conversation.context.includes('COPILOT_AGENT_SESSION_ID'), 'Copilot must load the installed instructions');
      assert.ok(conversation.context.includes('sdlc-coding'), 'Copilot must list the installed skills');
      const actor = yield* self.start();
      const inCheckout = { ...actor, repositoryId: 'primary', cwd: workspace.repository };
      assert.equal((yield* self.sdlc('init', inCheckout, { stdin: true })).error?.code, 'BINDING', 'The user checkout stays untouched');
      yield* self.prepareWorktree();
      // Copilot answers for the absent person. The launch prompt stays the only user input.
      const receipt = yield* self.must('receipt latest', {}, { stdin: true });
      assert.match(yield { tool: 'ask_user', args: { question: 'Which case?' } }, /not available to respond/u);
      assert.deepEqual(yield* self.must('receipt latest', {}, { stdin: true }), receipt);
      // In autopilot Copilot tells the agent to go on when it stops too early. That is no user input either.
      assert.match(yield { text: 'I stop here for a moment.' }, /You have not yet marked the task as complete/u);
      assert.deepEqual(yield* self.must('receipt latest', {}, { stdin: true }), receipt);

      // R1: a finding, a focused review of the fix, then the full review.
      const requirements = { scope: 'per-doc', role: 'requirements' };
      yield* self.write('requirements', REQUIREMENTS);
      assert.equal((yield* self.decide({ from: 'requirements', to: 'test-design' })).error?.code, 'PROVENANCE');
      assert.deepEqual(yield* self.review('doc-review', requirements),
        { pass: 'full', status: 'ChangesRequired', refusal: undefined });
      yield { tool: 'edit', args: { path: path.join(workspace.worktree, 'docs', 'requirements.md'),
        old_str: 'rejects empty input.\n', new_str: `rejects empty input.\n\n${CLARIFICATION}\n` } };
      yield* self.register('requirements');
      assert.deepEqual(yield* self.review('doc-review', requirements),
        { pass: 'focused', status: 'Passed', refusal: undefined });
      assert.equal((yield* self.decide({ from: 'requirements', to: 'test-design' })).error?.code, 'PROVENANCE');
      assert.deepEqual(yield* self.review('doc-review', requirements),
        { pass: 'full', status: 'Passed', refusal: undefined });
      yield* self.advance('requirements', 'test-design');

      // Copilot summarizes the conversation when it gets long. The mode and its guide stay.
      yield { ...self.run('echo A long conversation', 'Fill the context window'), fillContext: true };
      yield self.run('echo The conversation goes on', 'Continue after the compaction');
      const { autoDocReview } = yield* self.recover();
      assert.equal(autoDocReview.enabled, true);
      assert.equal(autoDocReview.guide, path.join(workspace.copilotHome, 'sdlc', 'instructions', 'unattended.md'));

      // R2, in the background: a reviewer without a verdict does not count.
      const testPlan = { scope: 'per-doc', role: 'test-plan' };
      yield* self.write('test-plan', TEST_PLAN);
      assert.equal((yield* self.review('doc-review', testPlan, { background: true })).status, undefined);
      assert.equal((yield* self.decide({ from: 'test-design', to: 'technical-design' })).error?.code, 'PROVENANCE');
      assert.deepEqual(yield* self.review('doc-review', testPlan, { background: true }),
        { pass: 'full', status: 'Passed', refusal: undefined });
      yield* self.advance('test-design', 'technical-design');

      // R3, then R4 for all three documents together.
      yield* self.write('technical-design', DESIGN);
      assert.equal((yield* self.review('doc-review', { scope: 'per-doc', role: 'technical-design' })).status, 'Passed');
      assert.equal((yield* self.decide({ from: 'technical-design', to: 'coding' })).error?.code, 'PROVENANCE');
      assert.equal((yield* self.review('doc-review', { scope: 'final-3doc' })).status, 'Passed');
      yield* self.advance('technical-design', 'coding');
      yield* self.recover();

      yield* self.create('core.mjs', CORE);
      yield* self.create(path.join('test', 'core.test.mjs'), CORE_TEST);
      yield* self.create(path.join('test', 'run.mjs'), RUNTIME_TEST);
      yield self.git('add -A', 'Stage the candidate');
      yield self.git('commit -qm "Add the core component"', 'Commit the candidate');
      yield* self.must('cycle start', { cause: 'First candidate' }, { stdin: true });

      // A failed test sends the agent back to the code and keeps the review closed.
      const failed = yield* self.sdlc('test run');
      assert.equal(failed.status, 'Failed');
      assert.match(failed.runs[0].output, /Missing expected exception/u);
      const refused = yield* self.sdlc('candidate-review prepare', { ...actor,
        reviewer: { agentType: 'code-review', rationale: 'Too early' } });
      assert.ok(refused.error, 'The code review must wait for the local tests');
      yield { tool: 'edit', args: { path: path.join(workspace.worktree, 'core.mjs'),
        old_str: '  return input', new_str: `${FIX}  return input` } };
      yield self.git('commit -qam "Reject empty input"', 'Commit the fix');
      yield* self.must('cycle start', { cause: 'Fixed candidate' }, { stdin: true });
      const passed = yield* self.sdlc('test run');
      assert.deepEqual(passed.runs.map(run => [run.testIds, run.status]), [[['T-01'], 'Passed']], JSON.stringify(passed));

      // R5, in the background.
      assert.deepEqual(yield* self.review('candidate-review', {}, { background: true }),
        { pass: 'full', status: 'Passed', refusal: undefined });

      // The running candidate, then the draft pull request.
      const report = (attempt, cleanup) => self.must('pr runtime-report',
        { repositoryId: 'primary', attempt, cleanup }, { stdin: true });
      const prepared = yield* report({ status: 'Preparing', reason: 'Run core.mjs once' },
        { status: 'Unverified', reason: 'The run has not ended' });
      const live = yield* self.sdlc('test run --test T-02 --artifact core.mjs');
      assert.equal(live.status, 'Passed', JSON.stringify(live));
      const finished = yield* report({ status: 'Completed' }, { status: 'Passed', settles: prepared.runtimeReport.id });
      assert.equal(finished.runtimeReady, true, JSON.stringify(finished));
      const description = yield* self.must('pr description-prepare', { repositoryId: 'primary', class: 'pr-create', draft: true,
        sourceRevision: finished.sourceRevision, runtimeReportId: finished.runtimeReport.id,
        body: 'Adds the core component.' }, { stdin: true });
      const bodyFile = path.join(workspace.temporary, 'description.md');
      yield { tool: 'create', args: { path: bodyFile, file_text: description.body } };
      yield self.git('push -u origin feature/core', 'Push the branch');
      const opened = yield self.run(`gh pr create --draft --base main --head feature/core --title "Add the core component" --body-file "${bodyFile}"`,
        'Open the draft pull request');
      assert.match(opened, /https:\/\/github\.com\/example\/core\/pull\/1/u);
      yield { tool: 'task_complete', args: { summary: 'The draft pull request is open: https://github.com/example/core/pull/1' } };
    },
  });
  assert.equal(reviewers, replies.length, 'Copilot must start every planned reviewer');
  assert.ok(compactions > 0, 'Copilot must have compacted the conversation');
  assert.match(await fs.readFile(path.join(workspace.worktree, 'docs', 'requirements.md'), 'utf8'),
    new RegExp(CLARIFICATION, 'u'));
  assert.equal(await workspace.pushed('feature/core'), await workspace.git('rev-parse', 'HEAD'));
  const { body, ...pullRequest } = await workspace.pullRequest();
  assert.deepEqual(pullRequest, { draft: true, base: 'main', head: 'feature/core', title: 'Add the core component' });
  assert.match(body, /Adds the core component\./u);
});

test('T-240 an ordinary Copilot session leaves every approval to the user', { timeout: 2 * TIMEOUT_MS }, async t => {
  await session(t, {
    prompt: ORDINARY_PROMPT,
    reviewer() { assert.fail('An ordinary session must not dispatch an approving reviewer'); },
    async* main(self, conversation) {
      assert.ok(conversation.context.includes('COPILOT_AGENT_SESSION_ID'), 'Copilot must load the installed instructions');
      assert.ok(!conversation.context.includes(UNATTENDED_CONTEXT), 'Unattended mode must stay off by default');
      const actor = yield* self.start();
      yield* self.prepareWorktree();
      yield* self.write('requirements', REQUIREMENTS);
      const review = yield* self.sdlc('doc-review prepare', { ...actor, scope: 'per-doc', role: 'requirements',
        reviewer: { agentType: 'code-review', rationale: 'Reads the frozen snapshots' } });
      assert.equal(review.error?.code, 'PROVENANCE');
      assert.equal((yield* self.decide({ from: 'requirements', to: 'test-design' })).error?.code, 'PROVENANCE');
      assert.equal((yield* self.must('status')).phase, 'requirements');
      yield { tool: 'task_complete', args: { summary: 'Waiting for approval.' } };
    },
  });
});

// Windows has no command that opens a terminal for a program. There, the same
// text of Copilot is covered by T-242, and `copilot -p` by the sessions above.
test('T-240 a Copilot window runs unattended only if its first message starts with the command', {
  timeout: 2 * TIMEOUT_MS, skip: process.platform === 'win32' && 'Needs the script command of Linux or macOS',
}, async t => {
  for (const { prompt, unattended } of [
    { prompt: '/sdlc-unattended --reviewer-model scripted', unattended: true },
    { prompt: '/sdlc-unattended --reviewer-model scripted Wait until I name the task, then follow /sdlc-coding.', unattended: true },
    { prompt: 'Explain what /sdlc-unattended does.', unattended: false },
  ]) {
    const workspace = await createWorkspace(tools);
    t.after(() => workspace.remove());
    await workspace.install();
    const messages = [];
    const model = await startScriptedModel({ launchPrompt: 'sdlc-unattended',
      reviewer() { assert.fail('This session starts no sub-agent'); },
      async* main({ context, last }) {
        assert.ok(context.includes('This text does not turn anything on'), 'Copilot must load the skill of the command');
        assert.equal(context.includes(`${UNATTENDED_CONTEXT} (reviewer: model=scripted`), unattended);
        assert.equal(context.includes(UNATTENDED_CONTEXT), unattended);
        messages.push(last);
        messages.push(yield { tool: 'task_complete', args: { summary: 'What is the task?' } });
        yield { tool: 'task_complete', args: { summary: 'Done.' } };
      } });
    const window = await workspace.copilotWindow({ modelUrl: model.url, prompt, timeoutMs: 60_000 });
    try {
      await window.waitFor(() => model.failure || messages.length === 1);
      await window.type(TASK, () => model.failure || messages.length === 2);
    } finally {
      await window.close();
      await model.close();
    }
    if (model.failure) throw model.failure;
    assert.ok(messages[1].includes(TASK), 'The next message of the user reaches the same session');
  }
});
