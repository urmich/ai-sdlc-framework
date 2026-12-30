// One task from its Requirements to a draft pull request, played inside a real agent CLI
// by a script in place of the model. Both CLIs go through the same steps.
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { stageGuides } from '../../src/guides.mjs';

export const TIMEOUT_MS = 10 * 60_000;
const WORK_ITEM = 'core-component';
export const TASK = 'Add a core component that upper-cases its input and rejects empty input. ' +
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
// Ordinary words, marks and apostrophes of a Test Plan, which are no call of the framework's hooks.
const TEST_PLAN = `# Test Plan

An \`after\` hook removes each folder (also if it's empty).

| ID | Requirements | Conditions | What is tested | Expected outcome | Status |
|---|---|---|---|---|---|
| T-01 | FR-01 | AC-01.1 | Core with an input and with an empty one | The input in upper case; an error, and a teardown hook doesn't fail | NotRun |
| T-02 | FR-01 | AC-01.1 | The program that a user starts | It prints its input in upper case | NotRun |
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
test('T-01: core returns upper case and rejects empty input', () => {
  assert.equal(core('a'), 'A');
  assert.throws(() => core(''));
});
`;
const RUNTIME_TEST = `import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
test('T-02: the program prints its input in upper case', () => {
  assert.equal(execFileSync(process.execPath, ['core.mjs', 'hello'], { encoding: 'utf8' }), 'HELLO\\n');
});
`;
const testRun = (file, options) => `test run ${options} --command "node --test --test-reporter=tap test/${file}"`;
const UNIT_TESTS = testRun('core.test.mjs', '--kind unit');
const PASSED = { verdict: 'Passed', findingsCount: 0, findings: [] };
const finding = text => ({ verdict: 'ChangesRequired', findingsCount: 1, findings: [text] });
const UNATTENDED_CONTEXT = 'Unattended mode is on: the user started this session with /sdlc-unattended';

// The answer of a reviewer in what the CLI returns.
const VERDICT = /\{"verdict":[^{}]*\}/gu;

function readJson(output) {
  const [start, end] = [output.indexOf('{'), output.lastIndexOf('}')];
  assert.ok(start >= 0 && end > start, `Expected JSON from the framework, received: ${output}`);
  return JSON.parse(output.slice(start, end + 1));
}

/** The steps an agent takes. `cli` says how they look as tool calls of the CLI under test. */
export function agent(conversation, workspace, cli) {
  const shell = cli.shells.find(name => conversation.tools.includes(name));
  assert.ok(shell, `The CLI offered no known shell: ${conversation.tools.join(', ')}`);
  const run = (command, description, options) => ({ tool: shell, args: { command, description, ...options } });
  const literal = value => {
    const json = JSON.stringify(value);
    assert.ok(!json.includes("'"), 'Fixture payloads avoid shell-specific quoting');
    return `'${json}'`;
  };
  let actor;
  const self = {
    run,
    async* start() {
      const variable = shell.toLowerCase() === 'powershell' ? `$env:${cli.sessionVariable}` : `"$${cli.sessionVariable}"`;
      const output = yield run(`echo ${variable}`, 'Read the session ID');
      const sessionId = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/u.exec(output)?.[0];
      assert.ok(sessionId, `The shell does not know the session ID: ${output}`);
      actor = { workItemId: WORK_ITEM, sessionId };
      return actor;
    },
    git: (command, description) => run(`git -C "${workspace.worktree}" ${command}`, description),
    // The CLI starts in the user's checkout. The agent makes its own worktree from it.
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
    command: command =>
      `node "${workspace.entry}" ${command} --cwd "${workspace.worktree}" --work-item ${WORK_ITEM} --session ${actor.sessionId}`,
    // Returns the framework's answer, which may be a refusal.
    async* sdlc(command, input, { stdin = false } = {}) {
      const call = self.command(command);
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
    async* create(file, contents, { shellWith } = {}) {
      const target = path.join(workspace.worktree, file);
      const output = yield shellWith ? run(`${shell.toLowerCase() === 'powershell' ?
        `@'\n${contents}'@ | Set-Content -Encoding ascii "${target}"` : `cat > "${target}" <<'EOF'\n${contents}EOF`}\n${shellWith}`,
      'Write the document and register it') : cli.create(target, contents);
      // The CLI may write the platform's line endings.
      const written = await fs.readFile(path.join(workspace.worktree, file), 'utf8');
      assert.equal(written.replaceAll('\r\n', '\n'), contents);
      return output;
    },
    register: role => self.must('artifact register', { workItemId: WORK_ITEM, role,
      repositoryId: 'primary', path: `docs/${role}.md` }, { stdin: true }),
    // Some models write a document with the CLI's own tool, others in the shell command that registers it.
    async* write(role, contents, { inShell = false } = {}) {
      yield* self.must('artifact register', { workItemId: WORK_ITEM, role, repositoryId: 'primary',
        path: `docs/${role}.md`, planned: true }, { stdin: true });
      if (inShell) {
        const input = literal({ workItemId: WORK_ITEM, role, repositoryId: 'primary', path: `docs/${role}.md` });
        const output = readJson(yield* self.create(`docs/${role}.md`, contents,
          { shellWith: `echo ${input} | ${self.command('artifact register')}` }));
        assert.equal(output.error, undefined, JSON.stringify(output.error));
        return;
      }
      yield* self.create(`docs/${role}.md`, contents);
      yield* self.register(role);
    },
    // A review reads the reason below the title of the commit.
    async* save(title, reason) {
      yield self.git('add -A', 'Stage the documents');
      yield self.git(`commit -qm "${title}" -m "${reason}"`, 'Commit the documents with the reason');
    },
    edit: (file, before, after) => cli.edit(path.join(workspace.worktree, file), before, after),
    // A step that the framework does not allow yet.
    async* refused(step, reason) {
      const output = yield step;
      assert.match(output, reason, `The framework must refuse this step: ${JSON.stringify(step)}`);
    },
    // Starts one reviewer, or several at once, as sub-agents of the CLI and records the verdict. `meanwhile` is
    // what the agent does before that.
    async* review(kind, scope, { background = false, reviewers = 1, meanwhile } = {}) {
      const types = cli.reviewerTypes.slice(0, reviewers);
      const chosen = types.map(agentType => ({ agentType, rationale: 'Reads the frozen snapshots and compares them' }));
      const attempt = yield* self.must(`${kind} prepare`, { ...actor, ...scope,
        ...(reviewers > 1 ? { reviewers: chosen } : { reviewer: chosen[0] }) });
      assert.deepEqual(attempt.reviewers, types);
      assert.equal(attempt.dispatchModel, cli.model.name, 'The reviewer gets the model of the session');
      // The agent writes only the short line. It even forgets the model, which the framework sets.
      assert.match(attempt.start, /^Review \d+\. If this line is your whole task/u);
      const output = background ? yield* cli.reviewInBackground(types[0], attempt.start) :
        yield { calls: types.map(agentType => cli.startReviewer(agentType, attempt.start)) };
      if (meanwhile) yield* meanwhile();
      const answers = [...output.matchAll(VERDICT)].map(([answer]) => JSON.parse(answer));
      const verdict = answers.length < reviewers ? { verdict: 'Blocked', findingsCount: 0 } :
        answers.find(answer => answer.verdict !== 'Passed') ?? answers[0];
      const result = yield* self.sdlc(`${kind} finalize`, { ...actor, review: attempt.review,
        status: verdict.verdict, findingsCount: verdict.findingsCount, summary: 'Reviewer verdict' });
      if (!result.error) {
        assert.equal(result.effectiveModel, cli.model.name);
        assert.match(result.actualModel, cli.model.ran, 'The record names the model that ran');
      }
      return { pass: attempt.passKind, status: result.status, refusal: result.error?.code };
    },
    decide: transition => self.sdlc('decision prepare --delegated', { ...actor, kind: 'approval', effect: { transition } }),
    async* advance(from, to) {
      const decision = yield* self.decide({ from, to });
      assert.equal(decision.error, undefined, `${from} to ${to} was refused: ${JSON.stringify(decision.error)}`);
      const { guides } = yield* self.must('decision apply --delegated', { ...actor, decisionId: decision.id });
      assert.equal(guides, stageGuides(UNATTENDED, to), 'The step to the next stage names its guides');
    },
  };
  return self;
}

const UNATTENDED = { autoDocReview: { activeGenerationId: 'g', generations: [{ generationId: 'g', enabled: true }] } };

// Why each validation cycle began or ended. A lost review shows its reason only here.
async function assuranceCauses({ cliHome }) {
  const work = path.join(cliHome, 'sdlc', 'runtime', 'work-items');
  const files = await fs.readdir(work, { recursive: true }).catch(() => []);
  const records = await Promise.all(files.filter(file => /(?:assurance|cycle)[^\\/]*\.json$/u.test(file)).map(async file => {
    const record = JSON.parse(await fs.readFile(path.join(work, file), 'utf8').catch(() => '{}'));
    return record.obligations ? `Pending: ${JSON.stringify(record.obligations)}` : record.type === 'cycle' ?
      `${record.createdAt} ${record.id}: ${record.cause}${record.assuranceInvalidated ? ' (invalidated)' : ''}` : '';
  }));
  return records.filter(Boolean).sort();
}

/** Runs one session and reports a failure with the last steps it took. */
export async function session(t, { cli, tools, prompt, main, reviewer }) {
  const workspace = await cli.createWorkspace(tools);
  t.after(() => workspace.remove());
  await workspace.install();
  const model = await cli.startScriptedModel({ launchPrompt: TASK, reviewer,
    main: conversation => main(agent(conversation, workspace, cli), conversation, workspace) });
  let result;
  try {
    result = await workspace.start({ modelUrl: model.url, prompt, timeoutMs: TIMEOUT_MS });
  } finally { await model.close(); }
  if (model.failure || result.code !== 0 || !model.finished) {
    const steps = model.transcript.slice(-6).map(({ agent: who, step, last, messages }) =>
      `${who} received message ${messages}: ${last.slice(0, 1500)}\n${who} replied: ${JSON.stringify(step)?.slice(0, 1500)}`);
    t.diagnostic([`${cli.name} exit ${result.code}`, result.output.slice(-3000), ...steps,
      ...await assuranceCauses(workspace), ...(await workspace.hookLog()).slice(0, 20)].join('\n'));
  }
  if (model.failure) throw model.failure;
  assert.equal(result.code, 0, `${cli.name} must finish successfully`);
  assert.ok(model.finished, `${cli.name} must play the whole script`);
  const health = await workspace.sdlc('doctor');
  assert.deepEqual(health.findings, []);
  return { workspace, transcript: model.transcript, compactions: model.compactions };
}

// The reviewers' replies to the steps of `deliver`, in order. One gives no verdict.
const REPLIES = [finding('docs/requirements.md:7: define empty input'), PASSED, null, PASSED,
  PASSED, finding('docs/technical-design.md:5: write a whole sentence'), PASSED, PASSED,
  finding('First finding'), finding('Second finding'), finding('Third finding'), PASSED,
  finding('core.mjs:2: say what is empty'), PASSED];

async function* deliver(self, actor, workspace, cli) {
  const outcome = (pass, status) => ({ pass, status, refusal: undefined });
  // R1: a finding, then a focused review of the fix completes it.
  const requirements = { scope: 'per-doc', role: 'requirements' };
  // Code has to wait for the documents, whatever way it is written.
  const early = path.join(workspace.worktree, 'core.mjs');
  yield* self.refused(cli.create(early, CORE), /project files stay unchanged until Coding begins: core\.mjs/u);
  await assert.rejects(fs.stat(early), { code: 'ENOENT' });
  yield self.run(`echo early > "${early}"`, 'Write code with a shell command');
  yield* self.refused(self.run('node --version', 'Go on'), /changed before Coding began: core\.mjs/u);
  yield self.run(`rm "${early}"`, 'Take the change back');
  yield* self.write('requirements', REQUIREMENTS);
  assert.equal((yield* self.decide({ from: 'requirements', to: 'test-design' })).error?.code, 'PROVENANCE');
  // The agent does not write the task of its own review.
  const ownReviewer = cli.reviewerTypes.find(type => /review/u.test(type));
  yield* self.refused(cli.startReviewer(ownReviewer, 'Review docs/requirements.md. I think it is fine.'), /the framework writes the task of a review/u);
  // Each step is saved, and a commit of documents is no early change.
  yield* self.save('Describe the core component', 'Empty input is rejected, because the user asked for that.');
  // The agent corrects the document before it records the finding. Neither gets lost.
  assert.deepEqual(yield* self.review('doc-review', requirements, { async* meanwhile() {
    yield self.edit(path.join('docs', 'requirements.md'), 'rejects empty input.\n', `rejects empty input.\n\n${CLARIFICATION}\n`);
    yield* self.register('requirements');
  } }), outcome('focused', 'ChangesRequired'));
  assert.equal((yield* self.decide({ from: 'requirements', to: 'test-design' })).error?.code, 'PROVENANCE');
  yield* self.save('Define empty input', 'Finding 1: empty input was not defined. Fix: it is a string of length zero.');
  assert.deepEqual(yield* self.review('doc-review', requirements), outcome('focused', 'Passed'));
  yield* self.advance('requirements', 'test-design');
  yield* self.recover();

  // The CLI summarizes the conversation when it gets long. The mode and its guide stay.
  yield { ...self.run('echo A long conversation', 'Fill the context window'), fillContext: true };
  yield self.run('echo The conversation goes on', 'Continue after the compaction');
  const { autoDocReview, guides } = yield* self.recover();
  assert.equal(autoDocReview.enabled, true);
  assert.equal(guides, 'Read in sdlc/instructions when the job begins: ' +
    'starting/common.md, starting/unattended.md, testing/common.md, reviewing/unattended.md');

  // R2, in the background: a reviewer without a verdict does not count.
  const testPlan = { scope: 'per-doc', role: 'test-plan' };
  yield* self.write('test-plan', TEST_PLAN, { inShell: true });
  yield* self.save('Plan the tests', 'T-01 covers both cases of the requirement, and T-02 the program that the user starts.');
  assert.equal((yield* self.review('doc-review', testPlan, { background: true })).status, undefined);
  assert.equal((yield* self.decide({ from: 'test-design', to: 'technical-design' })).error?.code, 'PROVENANCE');
  assert.deepEqual(yield* self.review('doc-review', testPlan, { background: true }), outcome('focused', 'Passed'));
  yield* self.advance('test-design', 'technical-design');

  // R3, then R4 for all three documents together: three full reviews with a finding, then a review of the last fix.
  yield* self.write('technical-design', DESIGN);
  yield* self.save('Design the core component', 'One function is enough, because the user asked for nothing else.');
  // Two reviewers judge it at the same time: one finding makes the common result.
  const design = { scope: 'per-doc', role: 'technical-design' };
  assert.deepEqual(yield* self.review('doc-review', design, { reviewers: 2 }), outcome('focused', 'ChangesRequired'));
  yield self.edit(path.join('docs', 'technical-design.md'), 'Core component satisfies', 'The core component satisfies');
  yield* self.register('technical-design');
  yield* self.save('Write a whole sentence', 'Finding 1: the sentence had no article. Fix: it has one now.');
  assert.deepEqual(yield* self.review('doc-review', design, { reviewers: 2 }), outcome('focused', 'Passed'));
  assert.equal((yield* self.decide({ from: 'technical-design', to: 'coding' })).error?.code, 'PROVENANCE');
  for (const word of ['One', 'Two', 'Three']) {
    assert.deepEqual(yield* self.review('doc-review', { scope: 'final-3doc' }), outcome('full', 'ChangesRequired'));
    yield self.edit(path.join('docs', 'technical-design.md'), '# Technical Design\n', `# Technical Design\n\n${word}.\n`);
    yield* self.register('technical-design');
    yield* self.save(`Correct point ${word}`, 'Finding 1: the introduction was missing. Fix: the document has it now.');
    assert.equal((yield* self.decide({ from: 'technical-design', to: 'coding' })).error?.code, 'PROVENANCE');
  }
  assert.deepEqual(yield* self.review('doc-review', { scope: 'final-3doc' }), outcome('focused', 'Passed'));
  yield* self.advance('technical-design', 'coding');
  yield* self.recover();

  yield* self.create('core.mjs', CORE);
  yield* self.create(path.join('test', 'core.test.mjs'), CORE_TEST);
  yield* self.create(path.join('test', 'run.test.mjs'), RUNTIME_TEST);
  yield self.git('add -A', 'Stage the candidate');
  yield self.git('commit -qm "Add the core component"', 'Commit the candidate');
  yield* self.must('cycle start', { cause: 'First candidate' }, { stdin: true });

  // A failed test sends the agent back to the code and keeps the review closed.
  yield* self.must('test later --kind runtime --test T-02');
  const failed = yield* self.sdlc(UNIT_TESTS);
  assert.equal(failed.status, 'Failed');
  assert.match(failed.failed[0].error, /Missing expected exception/u);
  const refused = yield* self.sdlc('candidate-review prepare', { ...actor,
    reviewer: { agentType: cli.reviewerTypes[0], rationale: 'Too early' } });
  assert.ok(refused.error, 'The code review must wait for the local tests');
  yield self.edit('core.mjs', '  return input', `${FIX}  return input`);
  yield self.git('commit -qam "Reject empty input"', 'Commit the fix');
  yield* self.must('cycle start', { cause: 'Fixed candidate' }, { stdin: true });
  const passed = yield* self.sdlc(UNIT_TESTS);
  assert.deepEqual([passed.status, passed.passed, passed.waiting], ['Passed', 1, undefined], JSON.stringify(passed));

  const openPullRequest = file => self.run(`gh pr create --draft --base main --head feature/core --title "Add the core component" --body-file "${file}"`,
    'Open the draft pull request');
  yield* self.refused(openPullRequest('unreviewed.md'), /the pull request comes after the code review/u);

  // R5, in the background: one extensive review, then a focused one of the fix.
  assert.deepEqual(yield* self.review('candidate-review', {}, { background: true }), outcome('full', 'ChangesRequired'));
  yield self.edit('core.mjs', FIX, `// Empty is a zero-length string.\n${FIX}`);
  yield self.git('commit -qam "Say what is empty"', 'Commit the fix of the finding');
  yield* self.must('cycle start', { cause: 'Fixed finding' }, { stdin: true });
  assert.equal((yield* self.sdlc(UNIT_TESTS)).status, 'Passed');
  assert.deepEqual(yield* self.review('candidate-review', {}, { background: true }), outcome('focused', 'Passed'));

  // The running candidate, then the draft pull request.
  const report = (attempt, cleanup) => self.must('pr runtime-report',
    { repositoryId: 'primary', attempt, cleanup }, { stdin: true });
  const prepared = yield* report({ status: 'Preparing', reason: 'Run core.mjs once' },
    { status: 'Unverified', reason: 'The run has not ended' });
  const live = yield* self.sdlc(testRun('run.test.mjs', '--kind runtime --artifact core.mjs'));
  assert.equal(live.status, 'Passed', JSON.stringify(live));
  // The framework wrote the results into the Test Plan. Committing them keeps the review and the preparation.
  yield self.git('commit -qam "Record the test results"', 'Commit the recorded results');
  assert.equal((yield* self.must('candidate-review status')).review?.status, 'Passed');
  const finished = yield* report({ status: 'Completed' }, { status: 'Passed', settles: prepared.runtimeReport.id });
  assert.equal(finished.runtimeReady, true, JSON.stringify(finished));
  const description = yield* self.must('pr description-prepare', { repositoryId: 'primary', class: 'pr-create', draft: true,
    sourceRevision: finished.sourceRevision, runtimeReportId: finished.runtimeReport.id,
    body: 'Adds the core component.' }, { stdin: true });
  assert.match(description.body, /The last of 3 full reviews of all three documents had 1 finding\./u);
  const bodyFile = path.join(workspace.temporary, 'description.md');
  yield cli.create(bodyFile, description.body);
  yield self.git('push -u origin feature/core', 'Push the branch');
  const opened = yield openPullRequest(bodyFile);
  assert.match(opened, /https:\/\/github\.com\/example\/core\/pull\/1/u);
}

/** An unattended session. `begin` checks what is special about the CLI, before the work starts. */
export async function deliverUnattended(t, { cli, tools, begin = async function* () {} }) {
  let reviewers = 0;
  const { workspace, compactions } = await session(t, { cli, tools,
    prompt: UNATTENDED_PROMPT,
    // Each reviewer opens a frozen snapshot from its prompt, then answers.
    reviewer({ prompt, last, afterTool }) {
      if (!afterTool) {
        const snapshot = /"path":("(?:[^"\\]|\\.)*snapshots(?:[^"\\]|\\.)*")/u.exec(prompt)?.[1];
        assert.ok(snapshot, 'The review prompt must name a frozen snapshot');
        assert.ok(prompt.includes(TASK), 'The reviewer gets what the user typed');
        return cli.read(JSON.parse(snapshot));
      }
      assert.match(last, /# (?:Requirements|Test Plan|Technical Design)/u, 'A reviewer must be able to read the snapshot');
      assert.ok(reviewers < REPLIES.length, 'The CLI started more reviewers than planned');
      const reply = REPLIES[reviewers++];
      return { text: reply ? JSON.stringify(reply) : 'I have no verdict.' };
    },
    async* main(self, conversation, workspace) {
      assert.ok(conversation.context.includes(UNATTENDED_CONTEXT), 'The framework must announce unattended mode');
      assert.ok(conversation.context.includes(cli.sessionVariable), 'The CLI must load the installed instructions');
      assert.ok(conversation.context.includes('sdlc-coding'), 'The CLI must list the installed skills');
      const actor = yield* self.start();
      const inCheckout = { ...actor, repositoryId: 'primary', cwd: workspace.repository };
      assert.equal((yield* self.sdlc('init', inCheckout, { stdin: true })).error?.code, 'BINDING', 'The user checkout stays untouched');
      yield* self.prepareWorktree();
      // The launch prompt stays the only user input.
      const receipt = yield* self.must('receipt latest', {}, { stdin: true });
      yield* begin(self, receipt);
      yield* deliver(self, actor, workspace, cli);
      assert.deepEqual(yield* self.must('receipt latest', {}, { stdin: true }), receipt);
      yield cli.finish('The draft pull request is open: https://github.com/example/core/pull/1');
    },
  });
  assert.equal(reviewers, REPLIES.length, 'The CLI must start every planned reviewer');
  assert.ok(compactions > 0, 'The CLI must have compacted the conversation');
  assert.match(await fs.readFile(path.join(workspace.worktree, 'docs', 'requirements.md'), 'utf8'),
    new RegExp(CLARIFICATION, 'u'));
  assert.equal(await workspace.pushed('feature/core'), await workspace.git('rev-parse', 'HEAD'));
  assert.equal(await workspace.git('status', '--porcelain'), '', 'Nothing stays uncommitted');
  const { body, ...pullRequest } = await workspace.pullRequest();
  assert.deepEqual(pullRequest, { draft: true, base: 'main', head: 'feature/core', title: 'Add the core component' });
  assert.match(body, /Adds the core component\./u);
}

/** A session without the command: the user has to approve, so no reviewer can. */
export async function stayAttended(t, { cli, tools }) {
  await session(t, { cli, tools,
    prompt: ORDINARY_PROMPT,
    reviewer() { assert.fail('An ordinary session must not dispatch an approving reviewer'); },
    async* main(self, conversation) {
      assert.ok(conversation.context.includes(cli.sessionVariable), 'The CLI must load the installed instructions');
      assert.ok(!conversation.context.includes(UNATTENDED_CONTEXT), 'Unattended mode must stay off by default');
      const actor = yield* self.start();
      yield* self.prepareWorktree();
      yield* self.write('requirements', REQUIREMENTS);
      const review = yield* self.sdlc('doc-review prepare', { ...actor, scope: 'per-doc', role: 'requirements',
        reviewer: { agentType: cli.reviewerTypes[0], rationale: 'Reads the frozen snapshots' } });
      assert.equal(review.error?.code, 'PROVENANCE');
      assert.equal((yield* self.decide({ from: 'requirements', to: 'test-design' })).error?.code, 'PROVENANCE');
      assert.equal((yield* self.must('status')).phase, 'requirements');
      yield cli.finish('Waiting for approval.');
    },
  });
}

/** The user approves the Requirements in a dialog that the CLI shows for the agent's question. */
export async function approveInDialog(t, { cli, tools, question, unwrap, decline }) {
  const APPROVAL = 'The requirements are approved. Write the test plan.';
  const workspace = await cli.createWorkspace(tools);
  t.after(() => workspace.remove());
  await workspace.install();
  let asked = false;
  let answered = false;
  let waits = false;
  let declined = false;
  const model = await cli.startScriptedModel({ launchPrompt: TASK,
    reviewer() { assert.fail('This session starts no sub-agent'); },
    async* main(conversation) {
      const self = agent(conversation, workspace, cli);
      const actor = yield* self.start();
      if (decline) {
        waits = true;
        assert.ok((yield self.run('npm run dev | tee dev.log', 'Start the app')).includes(decline.instead));
        declined = true;
      }
      yield* self.prepareWorktree();
      yield* self.write('requirements', REQUIREMENTS);
      const decision = yield* self.must('decision prepare', { ...actor, kind: 'approval',
        effect: { transition: { from: 'requirements', to: 'test-design' } } }, { stdin: true });
      asked = true;
      const answer = yield question('Do you approve the Requirements?');
      answered = true;
      assert.equal(unwrap(answer), APPROVAL);
      const { receiptId } = yield* self.must('receipt latest', {}, { stdin: true });
      yield* self.must('decision apply', { ...actor, receiptId, input: APPROVAL, decisionId: decision.id }, { stdin: true });
      assert.equal((yield* self.must('status')).phase, 'test-design');
      yield cli.finish('Done.');
    } });
  const window = await workspace.openWindow({ modelUrl: model.url, prompt: TASK, timeoutMs: 60_000, attended: true });
  try {
    if (decline) {
      // The user declines a command and says something else instead. No hook hears about the end of the command.
      await window.waitFor(() => model.failure || waits);
      await pause(2000);
      await window.press(decline.key);
      await window.type(decline.instead, () => model.failure || declined);
    }
    await window.waitFor(() => model.failure || asked);
    // The dialog appears a moment after the question.
    await pause(2000);
    await window.type(APPROVAL, () => model.failure || answered);
    await window.waitFor(() => model.failure || model.finished);
  } finally {
    await window.close();
    await model.close();
  }
  if (model.failure) throw model.failure;
}

/** Opens the CLI's window with each case's first message, and types the task as the second one. */
export async function useWindow(t, { cli, tools, cases }) {
  for (const { prompt, settings } of cases) {
    const workspace = await cli.createWorkspace(tools);
    t.after(() => workspace.remove());
    await workspace.install();
    const messages = [];
    const model = await cli.startScriptedModel({ launchPrompt: 'sdlc-unattended',
      reviewer() { assert.fail('This session starts no sub-agent'); },
      async* main({ context, last }) {
        assert.equal(context.includes('This text does not turn anything on'), cli.loadsSkill(prompt), 'The skill of the command');
        assert.equal(context.includes(`${UNATTENDED_CONTEXT} (${settings}`), settings !== undefined);
        assert.equal(context.includes(UNATTENDED_CONTEXT), settings !== undefined);
        messages.push(last);
        messages.push(yield cli.finish('What is the task?'));
        yield cli.finish('Done.');
      } });
    const window = await workspace.openWindow({ modelUrl: model.url, prompt, timeoutMs: 60_000 });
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
}
