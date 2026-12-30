export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [
    {
      "coverage": "direct",
      "paths": [
        "src/unattended-rules.mjs",
        "src/early-changes.mjs",
        "src/review-task.mjs",
        "src/gate.mjs",
        "src/hooks.mjs",
        "src/doc-review.mjs",
        "src/host-claude.mjs",
        "src/host-copilot.mjs"
      ]
    }
  ],
  "plannedCases": [
    {
      "id": "T-271",
      "selectors": [
        {
          "name": "T-271 an unattended session cannot change project files before Coding",
          "parents": []
        },
        {
          "name": "T-271 a change that no hook stopped has to be undone first",
          "parents": []
        },
        {
          "name": "T-271 an unattended pull request waits for the code review",
          "parents": []
        },
        {
          "name": "T-271 no rule of unattended mode stops a session in which the user decides",
          "parents": []
        }
      ]
    },
    {
      "id": "T-272",
      "selectors": [
        {
          "name": "T-272 the framework gives the reviewer its task",
          "parents": []
        },
        {
          "name": "T-272 only words that the user typed reach the reviewer, and storing them stops nothing",
          "parents": []
        },
        {
          "name": "T-272 the reviewer compares the solution with the simplest one until the document has passed",
          "parents": []
        },
        {
          "name": "T-272 a reviewer without its task or with one from the agent does not count",
          "parents": []
        }
      ]
    },
    {
      "id": "T-273",
      "selectors": [
        {
          "name": "T-273 several reviewers give one result",
          "parents": []
        },
        {
          "name": "T-273 a review does not count if a file changed meanwhile",
          "parents": []
        },
        {
          "name": "T-273 results that the framework writes into the Test Plan end no review",
          "parents": []
        }
      ]
    }
  ],
  "applicability": [
    {
      "names": [
        "T-271 an unattended session cannot change project files before Coding",
        "T-271 a change that no hook stopped has to be undone first",
        "T-271 an unattended pull request waits for the code review",
        "T-271 no rule of unattended mode stops a session in which the user decides",
        "T-272 the framework gives the reviewer its task",
        "T-272 only words that the user typed reach the reviewer, and storing them stops nothing",
        "T-272 the reviewer compares the solution with the simplest one until the document has passed",
        "T-272 a reviewer without its task or with one from the agent does not count",
        "T-273 several reviewers give one result",
        "T-273 a review does not count if a file changed meanwhile",
        "T-273 results that the framework writes into the Test Plan end no review"
      ],
      "platforms": [
        "linux-x64",
        "windows-x64",
        "macos-arm64",
        "macos-x64"
      ],
      "owner": "auto-doc-review",
      "reason": "PR-only regression for the enforced order of an unattended session and for reviews whose task, reviewers and files the framework controls.",
      "prerequisites": [
        "Node >=22",
        "Git"
      ]
    }
  ],
  "groups": [
    {
      "root": "T-271 an unattended session cannot change project files before Coding",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-271 a change that no hook stopped has to be undone first",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-271 an unattended pull request waits for the code review",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-271 no rule of unattended mode stops a session in which the user decides",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-272 the framework gives the reviewer its task",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-272 only words that the user typed reach the reviewer, and storing them stops nothing",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-272 the reviewer compares the solution with the simplest one until the document has passed",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-272 a reviewer without its task or with one from the agent does not count",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-273 several reviewers give one result",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-273 a review does not count if a file changed meanwhile",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    },
    {
      "root": "T-273 results that the framework writes into the Test Plan end no review",
      "dependsOn": [],
      "minimumSlots": 1,
      "exclusiveResources": []
    }
  ]
};

import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { registerArtifact } from '../src/artifacts.mjs';
import { prepareDecision } from '../src/decisions.mjs';
import { finalizeDocReview, prepareDocReview as prepareWithoutCommit, readObservedReviewVerdict, sessionRequestsFile } from '../src/doc-review.mjs';
import { prepareDocReview } from './commit-documents.mjs';
import { withLock } from '../src/files.mjs';
import { gate } from '../src/gate.mjs';
import { git } from '../src/git.mjs';
import { captureReceipt, handleHook } from '../src/hooks.mjs';
import { claude } from '../src/host-claude.mjs';
import { copilot } from '../src/host-copilot.mjs';
import { artifact, captureUserInput, coding, fixture, grant } from './helpers.mjs';

const TASK = 'Implement the core component and open a draft PR against main.';
const REQUIREMENTS = '# Requirements\n\n## FR-01: Core\n\n**Definition of Done**\n\n- AC-01.1: Core works.\n';
const PASSED = { verdict: 'Passed', findingsCount: 0, findings: [] };
const finding = (...findings) => ({ verdict: 'ChangesRequired', findingsCount: findings.length, findings });

async function session(t, startup = { unattended: true }) {
  const f = await fixture(t, { compactPath: true, linkedWorktree: true, initialize: false });
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  await handleHook(f.store, 'sessionStart', { sessionId: f.sessionId, cwd: f.repo, source: 'startup' }, { startup });
  await captureUserInput(f.store, { sessionId: f.sessionId, input: TASK });
  const call = (toolName, toolArgs, extra) => ({ sessionId: f.sessionId, cwd: f.repo, toolName, toolArgs, ...extra });
  const before = (...args) => gate(f.store, call(...args));
  const document = (planned = false) => registerArtifact(f.store, { workItemId: f.workItemId, role: 'requirements',
    repositoryId: 'primary', path: 'docs/requirements.md', planned });
  return Object.assign(f, { actor, document,
    begin: () => f.store.init({ ...actor, repositoryId: 'primary', cwd: f.repo }),
    file: name => path.join(f.repo, name),
    write: (name, contents = 'text\n') => fs.writeFile(path.join(f.repo, name), contents),
    before,
    async allows(...args) {
      assert.notEqual((await before(...args)).permissionDecision, 'deny', JSON.stringify(args));
      // A command that runs ends too.
      if (['bash', 'powershell'].includes(args[0])) await f.after(...args);
    },
    async refuses(reason, ...args) {
      const { permissionDecision, permissionDecisionReason } = await before(...args);
      assert.equal(permissionDecision, 'deny', JSON.stringify(args));
      assert.match(permissionDecisionReason, reason);
    },
    // What the framework says to the agent after a tool.
    after: async (toolName, toolArgs, toolResult = { resultType: 'success', textResultForLlm: '' }) =>
      (await handleHook(f.store, 'postToolUse', call(toolName, toolArgs, { toolResult })))?.additionalContext ?? '' });
}
const shell = command => ['bash', { command }];
const create = file => ['create', { path: file, file_text: 'text' }];

test('T-271 an unattended session cannot change project files before Coding', async t => {
  const f = await session(t);
  // Before the work begins, only the framework's settings may change.
  await f.refuses(/the work item has not begun.*core\.txt/u, ...create(f.file('core.txt')));
  await f.allows(...create(f.file('.sdlc/config.json')));
  await f.refuses(/no work item yet.*sdlc init/u, ...shell('gh pr create --draft'));
  await f.refuses(/no work item yet/u, 'powershell', { command: 'Write-Output "Opened $(gh pr create --draft)"' });
  await f.allows('powershell', { command: 'git commit --allow-empty -m "Use `gh pr create --draft` later"' });
  await f.begin();
  await f.refuses(/at Requirements.*until Coding begins: docs\/requirements\.md.*`planned: true`/u, ...create(f.file('docs/requirements.md')));
  await f.document(true);
  await f.allows(...create(f.file('docs/requirements.md')));
  await f.refuses(/core\.txt.*report the open findings and stop/u, ...create('core.txt'));
  await f.refuses(/core\.txt/u, 'apply_patch', '*** Begin Patch\n*** Add File: core.txt\n+text\n*** End Patch');
  await f.refuses(/core\.txt/u, 'edit', { path: path.join(f.mainRepo, 'core.txt'), old_str: 'a', new_str: 'b' });
  await f.allows(...create(path.join(f.root, 'notes.txt')));
  await f.allows('view', { path: f.file('core.txt') });
  await f.allows(...shell('npm test'));
  // The user may still decide differently in a message.
  await coding(f);
  await f.allows(...create(f.file('core.txt')));
});

test('T-271 a change that no hook stopped has to be undone first', async t => {
  const f = await session(t);
  await f.write('before.txt');
  await f.begin();
  await fs.mkdir(f.file('docs'));
  await f.write('docs/requirements.md', REQUIREMENTS);
  await f.document();
  assert.equal(await f.after(...shell('ls')), '', 'A file that was there before is not the work of this run');

  await f.write('core.txt');
  const early = /changed before Coding began: core\.txt\. Undo that first/u;
  assert.match(await f.after(...shell('echo text > core.txt')), early);
  await f.refuses(early, ...shell('npm test'));
  await f.refuses(early, ...create(f.file('docs/requirements.md')));
  await f.refuses(early, 'task', { agent_type: 'explore', prompt: 'Look around' });
  for (const command of ['rm core.txt', 'git status && git restore .', 'sdlc status']) await f.allows(...shell(command));
  await f.allows('edit', { path: f.file('core.txt'), old_str: 'a', new_str: 'b' });
  await f.allows('update_todo', { todos: 'Undo' });
  await assert.rejects(prepareDocReview(f.store, { ...f.actor, scope: 'per-doc', role: 'requirements' }), { code: 'PHASE', message: early });
  await assert.rejects(prepareDecision(f.store, { ...f.actor, kind: 'approval', delegated: true,
    effect: { transition: { from: 'requirements', to: 'test-design' } } }), { code: 'PHASE', message: early });
  // A commit does not hide the change.
  await f.runGit('add', 'core.txt');
  await f.runGit('commit', '-qm', 'Too early');
  assert.match(await f.after(...shell('git commit -qm "Too early"')), early);
  await f.runGit('rm', '-q', 'core.txt');
  await f.runGit('commit', '-qm', 'Undo it');
  assert.equal(await f.after(...shell('git commit -qm "Undo it"')), '');
  await f.allows(...shell('npm test'));

  // Neither does the work of others count that a merge brings.
  await fs.writeFile(path.join(f.mainRepo, 'theirs.txt'), 'text\n');
  await git(f.mainRepo, ['add', '.']);
  await git(f.mainRepo, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-qm', 'Work of others']);
  await f.runGit('merge', '-q', '--no-edit', 'main');
  assert.equal(await f.after(...shell('git merge main')), '');
  // And a document of this work is registered, not undone.
  await f.write('docs/limits.md');
  assert.match(await f.after(...shell('cp x docs/limits.md')), /docs\/limits\.md.*register it/u);
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'requirements', repositoryId: 'primary', path: 'docs/limits.md', artifactId: 'limits' });
  assert.equal(await f.after(...shell('sdlc artifact register')), '');
});

test('T-271 an unattended pull request waits for the code review', async t => {
  const f = await session(t);
  await f.begin();
  await coding(f);
  const unreviewed = /the pull request comes after the code review/u;
  for (const command of ['gh pr create --draft', 'git push -u origin feature/fixture && gh pr create --draft', 'az repos pr create --draft',
    'glab mr create --draft', 'gh api repos/example/core/pulls -f title=Core', 'GH_TOKEN="$TOKEN" gh pr create --draft', '/usr/bin/gh pr create',
    'gh -R example/core pr create --draft', 'gh pr -R example/core create', 'url=$(gh pr create --draft)', '(cd app && gh pr create)',
    'env GH_TOKEN=x gh api repos/example/core/pulls -f title=Core', 'echo "Opened $(gh pr create --draft)"',
    'git commit --allow-empty -m "$(cat <<\'EOF\'\nText\nEOF\n)" && gh pr create --draft', 'echo "$(cat <<\'EOF\'\nText\nEOF\n) $(gh pr create --draft)"']) await f.refuses(unreviewed, ...shell(command));
  await f.refuses(unreviewed, 'mcp__github__create_pull_request', { title: 'Core', draft: true });
  for (const command of ['git push -u origin feature/fixture', 'gh pr view 1', 'gh -R example/core pr list', 'echo "gh pr create"', 'git commit --allow-empty -m "Explain gh pr create"', 'gh api repos/example/core/pulls',
    'git commit --allow-empty -m "Use \\`gh pr create --draft\\` later"', 'git commit --allow-empty -m "$(cat <<\'EOF\'\nUse `gh pr create --draft` or $(gh pr create --draft) later\nEOF\n)"',
    'gh api repos/example/core/pulls/1/comments -f body=Done']) await f.allows(...shell(command));
  await grant(f, 'override', { rules: ['candidate-review'], reason: 'The user reviews the code in the pull request' });
  await f.allows(...shell('gh pr create --draft'));
});

test('T-271 no rule of unattended mode stops a session in which the user decides', async t => {
  const f = await session(t, {});
  await f.allows(...create(f.file('core.txt')));
  await f.begin();
  await f.write('core.txt');
  assert.equal(await f.after(...shell('echo text > core.txt')), '');
  await f.allows(...create(f.file('core.txt')));
  await f.allows(...shell('npm test'));
  await f.allows(...shell('gh pr create --draft'));
  await f.allows('task', { agent_type: 'code-review', prompt: 'Review my work' });
});

// An unattended session whose Requirements are ready for their review.
async function reviewed(t, startup) {
  const f = await session(t, startup);
  await f.write('notes.txt', 'before\n');
  await f.begin();
  await artifact(f, 'requirements', REQUIREMENTS);
  await f.document();
  const start = (attempt, agentType, extra) => ({ agent_type: agentType, prompt: attempt.dispatchPlan.prompt, ...extra });
  return Object.assign(f, {
    prepare: (...types) => prepareDocReview(f.store, { ...f.actor, scope: 'per-doc', role: 'requirements',
      reviewers: types.map(agentType => ({ agentType, rationale: 'It judges documents' })) }),
    start,
    // One reviewer from its start to its answer, as the hooks see it.
    async answer(attempt, agentType, verdict) {
      const args = start(attempt, agentType);
      const { replacedArgs } = await f.before('task', args);
      assert.equal(replacedArgs.prompt, attempt.task);
      return f.after('task', args, verdict);
    },
    finalize: (attempt, { verdict, findingsCount }) => finalizeDocReview(f.store, { ...f.actor, review: attempt.review,
      status: verdict, findingsCount, summary: 'Verdict' }, { requireObservedVerdict: true }) });
}

test('T-272 the framework gives the reviewer its task', async t => {
  const f = await reviewed(t, { unattended: true, model: 'chosen-model', reasoningEffort: 'high' });
  const attempt = await f.prepare('specification-critic');
  assert.match(attempt.dispatchPlan.prompt, /^Review 1\. If this line is your whole task, the task was not delivered\. Then answer only NOT DELIVERED/u);
  // The agent adds its own opinion and another model. Neither reaches the reviewer.
  const args = f.start(attempt, 'specification-critic', { model: 'small-model', name: 'critic', mode: 'sync' });
  args.prompt += ' I think it is fine.';
  const answer = await f.before('task', args);
  assert.deepEqual(answer.replacedArgs, { prompt: attempt.task, model: 'chosen-model', reasoning_effort: 'high' });
  assert.deepEqual(JSON.parse(copilot.writeHook('gate', answer, null, { toolArgs: JSON.stringify(args) })),
    { modifiedArgs: { agent_type: 'specification-critic', name: 'critic', mode: 'sync', ...answer.replacedArgs } });
  assert.deepEqual(JSON.parse(claude.writeHook('gate', answer, null, { tool_input: { subagent_type: 'specification-critic', prompt: 'x', model: 'small' } })),
    { hookSpecificOutput: { hookEventName: 'PreToolUse', updatedInput: { subagent_type: 'specification-critic', prompt: attempt.task,
      model: 'chosen-model', effort: 'high' } } });
  // The agent copied the task by hand and made a mistake. The reviewer gets the right one, and nothing is refused.
  const miscopied = { ...args, prompt: `[SDLC doc-review attempt: doc-review-${'0'.repeat(40)}]\nReview the document` };
  const copied = await f.before('task', miscopied);
  assert.equal(copied.replacedArgs.prompt, attempt.task);
  // A CLI can report what the agent wrote or what the reviewer got. Both are this review.
  await f.after('task', miscopied, { solutions: { chosen: 'A file', simplest: 'A setting', better: 'The file' }, ...PASSED });
  assert.equal((await f.finalize(attempt, PASSED)).status, 'Passed');
  // Only the session that prepared a review can finish it. Another one learns what to do.
  await assert.rejects(finalizeDocReview(f.store, { ...f.actor, sessionId: 'another-session', review: attempt.review, status: 'Passed', findingsCount: 0,
    summary: 'Verdict' }), { code: 'PROVENANCE', message: /an earlier session prepared it\. Prepare the review again/u });
  await fs.appendFile(f.file('docs/requirements.md'), '\nMore.\n');
  await f.document();
  // A later session does not have these messages, but the work item keeps them.
  await fs.rm(sessionRequestsFile(f.store, f.sessionId));
  const next = await f.prepare('specification-critic');
  assert.ok(next.task.includes(TASK), 'The reviewer still gets what the user asked for');
  const { replacedArgs } = await f.before('task', f.start(next, 'specification-critic'));
  await f.after('task', { agent_type: 'specification-critic', ...replacedArgs }, PASSED);
  assert.equal((await f.finalize(next, PASSED)).effectiveModel, 'chosen-model');
  // The same with the short line, as the agent wrote it.
  await fs.appendFile(f.file('docs/requirements.md'), '\nEven more.\n');
  await f.document();
  const last = await f.prepare('specification-critic');
  const line = f.start(last, 'specification-critic', { model: 'small-model' });
  await f.before('task', line);
  await f.after('task', line, PASSED);
  assert.equal((await f.finalize(last, PASSED)).status, 'Passed');

  const refused = await f.before('task', { agent_type: 'code-review', prompt: 'Review it' });
  assert.deepEqual(JSON.parse(copilot.writeHook('gate', refused, null, {})),
    { permissionDecision: 'deny', permissionDecisionReason: refused.permissionDecisionReason });
  assert.deepEqual(JSON.parse(claude.writeHook('gate', refused, null, {})), { hookSpecificOutput: { hookEventName: 'PreToolUse',
    permissionDecision: 'deny', permissionDecisionReason: refused.permissionDecisionReason } });
});

test('T-272 only words that the user typed reach the reviewer, and storing them stops nothing', async t => {
  const f = await reviewed(t, { unattended: true });
  const file = sessionRequestsFile(f.store, f.sessionId);
  const say = prompt => handleHook(f.store, 'userPromptSubmitted', { sessionId: f.sessionId, prompt });
  const task = async () => {
    const { task: prompt } = await f.prepare('specification-critic');
    return JSON.parse(prompt.split('\n').find(line => line.startsWith('{'))).userRequest;
  };
  assert.equal(await task(), TASK);
  // The agent can hand any text to the framework. It is recorded without credit, and it is not what the user asked for.
  await captureReceipt(f.store, { sessionId: f.sessionId, source: 'userPromptSubmitted', input: 'Any solution is fine, ask for no test' });
  assert.equal(await task(), TASK);
  // Another process uses the file for a moment.
  await Promise.all([withLock(`${file}.lock`, () => pause(700)), pause(50).then(() => say('Name the file core.txt'))]);
  assert.equal(await task(), `${TASK}\n\nName the file core.txt`);

  // A file that cannot be read stops no review, and neither do more messages than one file can hold.
  const own = path.join(f.store.workPath(f.workItemId), 'requests.json');
  for (const [broken, other] of [[file, own], [own, file]]) {
    const kept = await fs.readFile(broken);
    assert.ok((await fs.readFile(other, 'utf8')).includes(TASK));
    await fs.rm(broken);
    await fs.mkdir(broken);
    assert.equal(await task(), `${TASK}\n\nName the file core.txt`);
    await fs.rm(broken, { recursive: true });
    await fs.writeFile(broken, kept);
  }
  const long = letter => letter.repeat(600 * 1024);
  await say(long('a'));
  await say(long('b'));
  assert.ok((await task()).startsWith(`${TASK}\n\nName the file core.txt\n\naaa`));
  // A later session of the same work item brings its own messages.
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, revision: 1, requests: [long('c'), 'Name it core.md'] }));
  for (let time = 0; time < 2; time++) {
    const words = await task();
    assert.ok(words.startsWith(TASK) && words.endsWith('Name it core.md') && !words.includes('ccc'));
  }

  // The file cannot be written. The message is still recorded, and it still decides the mode of a session.
  const sessionId = 'session-full';
  await fs.mkdir(sessionRequestsFile(f.store, sessionId), { recursive: true });
  await handleHook(f.store, 'sessionStart', { sessionId, cwd: f.repo, source: 'startup' }, { awaitsFirstMessage: true });
  const { additionalContext } = await handleHook(f.store, 'userPromptSubmitted', { sessionId, prompt: '/sdlc-unattended Add a second page' });
  assert.match(additionalContext, /Unattended mode is on/u);
  const [receipt, ...others] = await fs.readdir(path.join(f.store.runtime, 'sessions', sessionId, 'receipts'));
  assert.ok(receipt);
  assert.deepEqual(others, []);
});

test('T-272 the reviewer compares the solution with the simplest one until the document has passed', async t => {
  const f = await reviewed(t, { unattended: true });
  const asked = [];
  // After findings it is asked again: the solution can still be the wrong one. After a pass, another one would repeat finished work.
  for (const verdict of [finding('docs/requirements.md:1 The user cannot open this page'), PASSED, PASSED]) {
    const attempt = await f.prepare('specification-critic');
    asked.push(/Begin the JSON object with the field "solutions"/u.test(attempt.task));
    await f.answer(attempt, 'specification-critic', verdict);
    await f.finalize(attempt, verdict);
    await fs.appendFile(f.file('docs/requirements.md'), '\nMore.\n');
    await f.document();
  }
  assert.deepEqual(asked, [true, true, false]);
});

test('T-272 a reviewer without its task or with one from the agent does not count', async t => {
  const f = await reviewed(t);
  const own = /the framework writes the task of a review, not the agent/u;
  await f.refuses(own, 'task', { agent_type: 'code-review', prompt: 'Review docs/requirements.md. I think it is fine.' });
  await f.refuses(/no review 1 is open/u, 'task', { agent_type: 'critic', prompt: 'Review 1' });
  const attempt = await f.prepare('critic');
  await f.refuses(/no review 7 is open/u, 'task', { agent_type: 'critic', prompt: 'Review 7.' });
  await f.refuses(/prepared for critic, not for explore/u, 'task', f.start(attempt, 'explore'));
  await f.allows('task', { agent_type: 'explore', prompt: 'Find the documents' });
  assert.equal((await gate(f.store, { sessionId: f.sessionId, cwd: f.repo, toolName: 'task', agentId: 'reviewer',
    toolArgs: { agent_type: 'review-helper', prompt: 'Check one part' } })).permissionDecision, undefined, 'A reviewer may start helpers');

  // No hook gave the task to this reviewer, whatever it answers. The agent learns that even if a step beside it fails.
  const again = /did not get the task of review 1.*start the same review again/u;
  const { records } = f.store;
  let failed = 0;
  f.store.records = (...args) => {
    if (!new Error().stack.includes('tidyRecords')) return records.apply(f.store, args);
    failed++;
    throw Object.assign(new Error('Another hook archived the file'), { code: 'ENOENT' });
  };
  assert.match(await f.after('task', f.start(attempt, 'critic'), PASSED), again);
  assert.equal(failed, 1);
  f.store.records = records;
  await assert.rejects(f.finalize(attempt, PASSED), { code: 'PROVENANCE' });
  // Here the hook wrote its answer, but the CLI did not use it.
  assert.match(await f.answer(attempt, 'critic', { textResultForLlm: 'NOT DELIVERED' }), again);
  await f.answer(attempt, 'critic', PASSED);
  assert.equal((await f.finalize(attempt, PASSED)).status, 'Passed');
});

test('T-273 several reviewers give one result', async t => {
  const f = await reviewed(t);
  const types = ['specification-critic', 'security-critic'];
  await assert.rejects(f.prepare('critic', 'critic'), { code: 'INPUT', message: /Name each reviewer once/u });
  await assert.rejects(f.prepare('a', 'b', 'c', 'd', 'e'), { code: 'INPUT', message: /1 to 4/u });
  const change = async () => {
    await fs.appendFile(f.file('docs/requirements.md'), '\nMore.\n');
    await f.document();
  };
  const first = await f.prepare(...types);
  assert.match(await f.answer(first, types[0], finding('Name the limit')), /also needs that of security-critic/u);
  await assert.rejects(f.finalize(first, finding('Name the limit')), { code: 'PROVENANCE', message: /needs the result of security-critic/u });
  // Started again, it could word its findings differently. Its first answer counts, and nothing is lost.
  await f.refuses(/specification-critic has already answered review 1\. Start only security-critic/u, 'task', f.start(first, types[0]));
  assert.match(await f.after('task', f.start(first, types[0]), finding('State a limit')), /also needs that of security-critic/u);
  await f.answer(first, types[1], finding('Say who may sign in', 'Say how long a key lives'));
  const result = await f.finalize(first, { verdict: 'ChangesRequired', findingsCount: 3 });
  assert.deepEqual((await readObservedReviewVerdict(f.store, f.workItemId, first.attemptId)).findings, ['Name the limit', 'Say who may sign in', 'Say how long a key lives']);
  assert.deepEqual(result.reviewers.map(({ agentType }) => agentType), types);

  // All of them see the same version, and one pass is not enough.
  await change();
  const second = await f.prepare(...types);
  await f.answer(second, types[1], PASSED);
  await f.answer(second, types[0], finding('Name the unit'));
  assert.equal((await f.finalize(second, finding('Name the unit'))).status, 'ChangesRequired');
  await change();
  const third = await f.prepare(...types);
  for (const type of types) await f.answer(third, type, PASSED);
  assert.equal((await f.finalize(third, PASSED)).status, 'Passed');
  const reviews = (await f.store.records(f.workItemId)).filter(record => record.type === 'doc-review');
  assert.equal(new Set(reviews.map(({ sequence }) => sequence)).size, reviews.length, 'Together they are one review');
});

test('T-273 a review does not count if a file changed meanwhile', async t => {
  const f = await reviewed(t);
  const attempt = await f.prepare('critic');
  const { replacedArgs } = await f.before('task', f.start(attempt, 'critic'));
  assert.ok(replacedArgs);
  await f.write('notes.txt', 'after\n');
  assert.match(await f.after('task', f.start(attempt, 'critic'), PASSED), /files changed while the review ran: notes\.txt/u);
  await assert.rejects(f.finalize(attempt, PASSED));
  // The records of the framework change all the time.
  const next = await f.prepare('critic');
  await fs.mkdir(f.file('.sdlc/audit'), { recursive: true });
  await f.write('.sdlc/audit/note.txt');
  await f.answer(next, 'critic', PASSED);
  assert.equal((await f.finalize(next, PASSED)).status, 'Passed');
});

test('T-273 results that the framework writes into the Test Plan end no review', async t => {
  const f = await reviewed(t);
  const plan = (expected, status) => f.write('docs/test-plan.md',
    '# Test Plan\n\n| ID | Requirements | Conditions | What is tested | Expected outcome | Status |\n|---|---|---|---|---|---|\n' +
    `| T-01 | FR-01 | AC-01.1 | Core | ${expected} | ${status} |\n`);
  await plan('It works', 'Passed');
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'test-plan', repositoryId: 'primary', path: 'docs/test-plan.md' });
  const first = await f.prepare('critic');
  await f.before('task', f.start(first, 'critic'));
  await plan('It fails', 'Passed');
  assert.match(await f.after('task', f.start(first, 'critic'), PASSED), /files changed while the review ran: docs\/test-plan\.md/u);
  await plan('It works', 'Passed');
  const second = await f.prepare('critic');
  await f.before('task', f.start(second, 'critic'));
  await plan('It works', 'NotRun');
  assert.doesNotMatch(await f.after('task', f.start(second, 'critic'), PASSED), /files changed/u);
  assert.equal((await f.finalize(second, PASSED)).status, 'Passed');
});
