export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": [
    "src/store.mjs", "src/git.mjs", "src/doc-review.mjs", "src/recovery.mjs", "src/cli.mjs", "src/decisions.mjs",
    "src/operations.mjs", "src/pr.mjs", "src/pr-description.mjs", "src/runtime-validation.mjs"
  ]}],
  "plannedCases": [
    {"id": "T-235", "selectors": [{
      "name": "T-235 a reservation survives a renamed host and a person can list, release or abandon it",
      "parents": []
    }]},
    {"id": "T-236", "selectors": [{
      "name": "T-236 unattended admission checks its prerequisites before any work starts",
      "parents": []
    }]},
    {"id": "T-237", "selectors": [{
      "name": "T-237 an unattended run reaches an authorized draft from its launch prompt alone",
      "parents": []
    }, {
      "name": "T-237 a commit that adds only recorded results keeps the code review",
      "parents": []
    }, {
      "name": "T-237 the code review works with a local folder as origin",
      "parents": []
    }]},
    {"id": "T-238", "selectors": [{
      "name": "T-238 an unattended run tests the candidate in the DEV environment that the repository names",
      "parents": []
    }, {
      "name": "T-238 an interactive DEV or push decision does not carry over to a new candidate",
      "parents": []
    }]},
    {"id": "T-239", "selectors": [{
      "name": "T-239 a specification changed during Coding is reviewed alone and with the others before the code review",
      "parents": []
    }]},
    {"id": "T-261", "selectors": [{
      "name": "T-261 the reviews of a work item come to an end",
      "parents": []
    }]},
    {"id": "T-270", "selectors": [{
      "name": "T-270 the code reviewer learns which tests run later and which are not automated",
      "parents": []
    }, {
      "name": "T-270 a runtime test that the plan sets before the code review runs there",
      "parents": []
    }]}
  ],
  "applicability": [{
    "names": [
      "T-235 a reservation survives a renamed host and a person can list, release or abandon it",
      "T-236 unattended admission checks its prerequisites before any work starts",
      "T-237 an unattended run reaches an authorized draft from its launch prompt alone",
      "T-237 a commit that adds only recorded results keeps the code review",
      "T-237 the code review works with a local folder as origin",
      "T-238 an unattended run tests the candidate in the DEV environment that the repository names",
      "T-238 an interactive DEV or push decision does not carry over to a new candidate",
      "T-239 a specification changed during Coding is reviewed alone and with the others before the code review",
      "T-261 the reviews of a work item come to an end",
      "T-270 the code reviewer learns which tests run later and which are not automated",
      "T-270 a runtime test that the plan sets before the code review runs there"
    ],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only integration roots for the complete unattended path, its admission checks and reservation recovery with real disposable Git worktrees.",
    "prerequisites": ["Node >=22", "Git"]
  }],
  "groups": [
    {"root": "T-270 the code reviewer learns which tests run later and which are not automated", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-270 a runtime test that the plan sets before the code review runs there", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-235 a reservation survives a renamed host and a person can list, release or abandon it", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-236 unattended admission checks its prerequisites before any work starts", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-237 an unattended run reaches an authorized draft from its launch prompt alone", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-237 a commit that adds only recorded results keeps the code review", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-237 the code review works with a local folder as origin", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-238 an unattended run tests the candidate in the DEV environment that the repository names", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-238 an interactive DEV or push decision does not carry over to a new candidate", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-239 a specification changed during Coding is reviewed alone and with the others before the code review", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-261 the reviews of a work item come to an end", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []}
  ]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { registerArtifact } from '../src/artifacts.mjs';
import { runCli } from '../src/cli.mjs';
import { digest } from '../src/core.mjs';
import { applyDecision, prepareDecision } from '../src/decisions.mjs';
import { candidateReviewStatus, finalizeDocReview } from '../src/doc-review.mjs';
import { prepareDocReview } from './commit-documents.mjs';
import { prepareDocReview as prepareWithoutCommit } from '../src/doc-review.mjs';
import { readJson } from '../src/files.mjs';
import { git, listWorktrees } from '../src/git.mjs';
import { handleHook } from '../src/hooks.mjs';
import { prepareOperation } from '../src/operations.mjs';
import { preparePrDescription, requirePrDescriptionAtomicContract } from '../src/pr-description.mjs';
import { preparePr } from '../src/pr.mjs';
import { candidateReviewBase } from '../src/repository-observations.mjs';
import { acknowledgeContext, resume, status } from '../src/recovery.mjs';
import { evaluateRuntimeValidation, runtimeAttemptEnded } from '../src/runtime-validation.mjs';
import { Store } from '../src/store.mjs';
import { cycleTests } from '../src/validation-catalog.mjs';
import { recordObservedTest, startCycle } from '../src/validation.mjs';
import { reviewerLessons } from './session-lessons.mjs';
import { artifact, captureUserInput, coding, completeReview, finishFixtureOperation, fixture, fixtureArtifact,
  fixtureBuild, fixtureDeployment, grant, observeFixtureRepository, pushAction, pushPermission,
  recordFixtureTests, testDefinitions } from './helpers.mjs';

const LAUNCH = 'Implement the core component. Commit your work, push feature/fixture to origin and open a draft PR against main.';
const unattended = { unattended: true };
const start = (f, startup = unattended) => handleHook(f.store, 'sessionStart',
  { sessionId: f.sessionId, cwd: f.repo, source: 'startup' }, { startup });
const launch = async (f, startup) => {
  await start(f, startup);
  return captureUserInput(f.store, { sessionId: f.sessionId, input: LAUNCH });
};
const init = f => f.store.init({ workItemId: f.workItemId, sessionId: f.sessionId, repositoryId: 'primary', cwd: f.repo });
const recover = f => resume(f.store, { workItemId: f.workItemId, sessionId: f.sessionId, cwd: f.repo });
const run = async (f, args, input = {}) => (await runCli([...args, '--session', f.sessionId, '--home', f.home, '--cwd', f.repo],
  { stdin: Readable.from([JSON.stringify(input)]) }, { createStore: () => f.store })).result;
const worktreeFixture = t => fixture(t, { compactPath: true, linkedWorktree: true, initialize: false });
const reservationFile = async f => path.join(await fs.realpath(
  await f.runGit('rev-parse', '--path-format=absolute', '--git-common-dir')), 'sdlc-automatic-worktrees.json');
const list = async f => (await run(f, ['worktree', 'list'])).reservations;
const writerIn = async (f, name, repo = f.repo) => {
  const home = path.join(f.root, `h ${name}`);
  return { ...f, repo, home, store: await new Store(home).ready(), sessionId: `session-${name}`, workItemId: `wi-${name}` };
};

test('T-235 a reservation survives a renamed host and a person can list, release or abandon it', async t => {
  const f = await worktreeFixture(t);
  await launch(f);
  await init(f);
  const file = await reservationFile(f);
  const rename = async (host, extra = {}) => {
    const state = await readJson(file);
    Object.assign(state.claims[0], { host, ...extra });
    await fs.writeFile(file, JSON.stringify(state));
  };

  // The same Copilot home keeps its claim after the machine is renamed; another home with the same path does not get it.
  await rename('previous-host-name');
  assert.equal((await recover(f)).workItemId, f.workItemId);
  await rename('another-host', { runtimeId: 'runtime-00000000-0000-4000-8000-000000000000' });
  await assert.rejects(() => recover(f), { code: 'BINDING', message: /sdlc worktree list/u });
  await rename('another-host', { runtimeId: await f.store.runtimeInstance() });
  assert.equal((await recover(f)).workItemId, f.workItemId);

  const [active] = await list(f);
  assert.equal(active.state, 'active');
  assert.equal(active.releasable, false);
  assert.deepEqual([active.workItemId, active.sessionId], [f.workItemId, f.sessionId]);
  assert.match(active.nextStep, /git worktree remove/u);
  const before = await fs.readFile(file);
  for (const abandon of [undefined, true]) {
    await assert.rejects(() => run(f, ['worktree', 'release'], { branch: 'feature/fixture', abandon }),
      abandon ? { code: 'AUTHORITY' } : { code: 'BINDING', message: /active work item/u });
  }
  await start(f, {});
  await assert.rejects(() => run(f, ['worktree', 'release'], { branch: 'feature/fixture', abandon: true }),
    { code: 'BINDING', message: /active work item/u });
  assert.deepEqual(await fs.readFile(file), before);

  // A recreated worktree never inherits the claim by itself. An explicit release lets its own work item continue.
  await start(f);
  const manifest = path.join(f.repo, '.sdlc', 'work-items', `${f.workItemId}.json`);
  const manifestBytes = await fs.readFile(manifest);
  await git(f.mainRepo, ['worktree', 'remove', '--force', f.repo]);
  await git(f.mainRepo, ['worktree', 'add', '-q', f.repo, 'feature/fixture']);
  await fs.mkdir(path.dirname(manifest), { recursive: true });
  await fs.writeFile(manifest, manifestBytes);
  await assert.rejects(() => recover(f), { code: 'BINDING', message: /sdlc worktree list/u });
  assert.equal((await list(f))[0].state, 'worktree-recreated');
  const released = await run(f, ['worktree', 'release'], { branch: 'refs/heads/feature/fixture' });
  assert.deepEqual([released.released, released.previousState, released.workItemId, released.abandonedWorkItemIds],
    [true, 'worktree-recreated', f.workItemId, []]);
  assert.deepEqual(await list(f), []);
  assert.equal((await recover(f)).workItemId, f.workItemId);
  assert.equal((await list(f))[0].state, 'active');

  // Giving up: remove the worktree, abandon the item, and a different task can use the branch.
  await git(f.mainRepo, ['worktree', 'remove', '--force', f.repo]);
  const main = { ...f, repo: f.mainRepo };
  assert.equal((await list(main))[0].state, 'worktree-removed');
  await start(f, {});
  const abandoned = await run(main, ['worktree', 'release'], { branch: 'feature/fixture', abandon: true });
  assert.deepEqual(abandoned.abandonedWorkItemIds, [f.workItemId]);
  const next = { ...f, repo: path.join(f.root, 'next'), sessionId: 'session-next', workItemId: 'wi-next' };
  await git(f.mainRepo, ['worktree', 'add', '-q', next.repo, 'feature/fixture']);
  await launch(next);
  assert.equal((await init(next)).workItemId, next.workItemId);

  // Another home sees the owner, cannot take active work, and may free it once the owning home is gone.
  const other = await writerIn(f, 'other', next.repo);
  await launch(other);
  await assert.rejects(() => init(other), { code: 'BINDING', message: /wi-next.*sdlc worktree list/u });
  const [foreign] = await list(other);
  assert.deepEqual([foreign.thisHome, foreign.home, foreign.state], [false, await fs.realpath(f.home), 'active']);
  await fs.rename(f.home, `${f.home}-removed`);
  assert.equal((await list(other))[0].state, 'owner-missing');
  assert.equal((await run(other, ['worktree', 'release'], { branch: 'feature/fixture' })).released, true);
  await assert.rejects(() => run(other, ['worktree', 'release'], { branch: 'feature/fixture' }),
    { code: 'BINDING', message: /No reservation exists/u });
  assert.equal((await init(other)).workItemId, other.workItemId);
});

test('T-236 unattended admission checks its prerequisites before any work starts', async t => {
  await t.test('a shallow clone is refused with the command that repairs it', async t => {
    const f = await worktreeFixture(t);
    const primary = path.join(f.root, 'shallow');
    const repo = path.join(f.root, 'shallow linked');
    await f.runGit('commit', '--allow-empty', '-qm', 'A second commit so that depth one is shallow');
    await git(f.root, ['clone', '-q', '--depth', '1', '--branch', 'feature/fixture',
      `file://${process.platform === 'win32' ? '/' : ''}${f.repo.replaceAll('\\', '/')}`, primary]);
    await git(primary, ['worktree', 'add', '-qb', 'feature/shallow', repo]);
    const shallow = { ...f, repo };
    await launch(shallow);
    await assert.rejects(() => init(shallow), { code: 'EVIDENCE', message: /git fetch --unshallow/u });
    await assert.rejects(fs.stat(path.join(repo, '.sdlc')), { code: 'ENOENT' });
    assert.deepEqual(await list(shallow), []);
    await git(primary, ['fetch', '-q', '--unshallow']);
    assert.equal((await init(shallow)).workItemId, f.workItemId);
  });

  await t.test('Git without NUL-separated worktree output is supported', async t => {
    const f = await worktreeFixture(t);
    const modern = await listWorktrees(f.repo);
    const shim = path.join(f.root, 'old-git');
    await fs.mkdir(shim);
    const script = path.join(shim, 'git.mjs');
    await fs.writeFile(script, `import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
if (args.includes('worktree') && args.includes('-z')) {
  process.stderr.write("error: unknown switch \`z'\\nusage: git worktree list [<options>]\\n");
  process.exit(129);
}
const env = { ...process.env, PATH: ${JSON.stringify(process.env.PATH)} };
process.exit(spawnSync('git', args, { stdio: 'inherit', env }).status ?? 1);
`);
    if (process.platform === 'win32') {
      // execFile resolves only native executables on Windows, so parse the older framing directly there.
      const lines = await git(f.repo, ['worktree', 'list', '--porcelain']);
      assert.deepEqual(lines.split('\n\n').map(entry => entry.split('\n')[0]), modern.map(entry => entry[0]));
      return;
    }
    await fs.writeFile(path.join(shim, 'git'), `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`, { mode: 0o755 });
    const previous = process.env.PATH;
    process.env.PATH = `${shim}${path.delimiter}${previous}`;
    try {
      assert.deepEqual((await listWorktrees(f.repo)).map(entry => entry.filter(Boolean)),
        modern.map(entry => entry.filter(Boolean)));
      await launch(f);
      assert.equal((await init(f)).workItemId, f.workItemId);
    } finally {
      process.env.PATH = previous;
    }
  });

  await t.test('ignored dependency trees do not block admission but nested foreign checkouts do', async t => {
    const f = await worktreeFixture(t);
    await fs.writeFile(path.join(f.repo, '.gitignore'), 'node_modules/\n.worktrees/\n');
    const foreign = path.join(f.root, 'foreign');
    await git(f.root, ['init', '-q', '-b', 'main', foreign]);
    await git(foreign, ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid',
      'commit', '-q', '--allow-empty', '-m', 'Foreign base']);
    const deep = path.join(f.repo, 'node_modules', 'a', 'b', 'c', 'd');
    await fs.mkdir(path.dirname(deep), { recursive: true });
    await git(foreign, ['worktree', 'add', '-qb', 'feature/deep', deep]);
    await launch(f);
    // The search stops below a dependency tree, so its size does not matter.
    assert.equal((await init(f)).workItemId, f.workItemId);

    const second = { ...f, repo: path.join(f.root, 'second'), sessionId: 'session-second', workItemId: 'wi-second' };
    await f.runGit('worktree', 'add', '-qb', 'feature/second', second.repo);
    await fs.writeFile(path.join(second.repo, '.gitignore'), '.worktrees/\n');
    await fs.mkdir(path.join(second.repo, '.worktrees', 'foreign'), { recursive: true });
    await git(foreign, ['worktree', 'add', '-qb', 'feature/nested', path.join(second.repo, '.worktrees', 'foreign', 'task')]);
    await launch(second);
    await assert.rejects(() => init(second), { code: 'BINDING', message: /cannot enclose another linked Git checkout/u });
  });
});

const REQUIREMENTS = '# Requirements\n\n## FR-01: Core\n\n**Definition of Done**\n\n- AC-01.1: Core behavior works and rejects empty input.\n';
const TEST_PLAN = '# Test Plan\n\n| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Expected Outcome | Implementation | Status |\n|---|---|---|---|---|---|---|---|---|---|---|\n| T-01 | local | unit | pre-review | automated | agent | local | FR-01; AC-01.1 | Core passes | test/core.test.mjs | NotRun |\n';
const DESIGN = '# Technical Design\n\n## Components\n\nCore component satisfies FR-01 and T-01.\n';

// The steps an unattended agent takes. Its only user input is the launch receipt.
function steps(f, receipt, input, { configDigest = digest('fixture'), provider } = {}) {
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const reviews = [];
  // `meanwhile` is what the agent does between the reviewer's answer and its record.
  const review = async (scope, role, findings = [], blocked, meanwhile) => {
    const attempt = await prepareDocReview(f.store, { ...actor, scope, ...(role ? { role } : {}),
      ...(scope === 'candidate' ? { reviewer: { agentType: 'code-review', rationale: 'Reviews code against specifications' } } : {}) });
    reviews.push(`${role ?? scope}:${attempt.passKind}`);
    const verdict = blocked ? 'Blocked' : findings.length ? 'ChangesRequired' : 'Passed';
    await handleHook(f.store, 'postToolUse', { sessionId: f.sessionId, cwd: f.repo, toolName: 'task',
      toolArgs: { agent_type: 'code-review', prompt: attempt.task },
      toolResult: { verdict, findingsCount: findings.length, findings } });
    await meanwhile?.();
    await finalizeDocReview(f.store, { ...actor, attemptId: attempt.attemptId, status: verdict,
      findingsCount: findings.length, summary: blocked ?? 'Fixture review', effectiveModel: 'session-default',
      effectiveReasoningEffort: 'session-default', modelConfirmed: false, fallbackUsed: false });
    return attempt;
  };
  const advance = async (from, to) => {
    const pending = await prepareDecision(f.store, { ...actor, kind: 'approval',
      effect: { transition: { from, to } }, delegated: true });
    return applyDecision(f.store, { ...actor, decisionId: pending.id, delegated: true });
  };
  const register = async (role, contents) => registerArtifact(f.store,
    { workItemId: f.workItemId, role, repositoryId: 'primary', path: await artifact(f, role, contents) });
  const validate = async (cause, statuses) => {
    await observeFixtureRepository(f, provider ? { provider } : undefined);
    const { cycle } = await startCycle(f.store, { ...actor, configDigest, cause });
    await recordFixtureTests(f.store, cycle, cycleTests(cycle).filter(item => item.environment === 'local' && item.checkpoint !== 'post-review'), statuses);
    return cycle;
  };
  // A specification that changes during Coding: its own review, then all three together.
  const reviewSpecification = async (role, contents) => {
    await register(role, contents);
    await review('final-3doc');
  };
  const commit = async message => {
    await f.runGit('add', '.');
    await f.runGit('commit', '-qm', message);
  };
  const decide = (kind, effect) => applyDecision(f.store, { ...actor, receiptId: receipt.id, input, kind, effect });
  return { actor, reviews, review, reviewSpecification, advance, register, validate, commit, decide };
}

test('T-237 an unattended run reaches an authorized draft from its launch prompt alone', async t => {
  const f = await worktreeFixture(t);
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const startup = await start(f);
  assert.match(startup.additionalContext, /Only the user's own messages give authority/u);
  assert.match(startup.additionalContext, /never merge/u);
  const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input: LAUNCH });
  await init(f);
  await recover(f);
  const next = async () => (await status(f.store, f.workItemId, { sessionId: f.sessionId })).nextAction;
  const { reviews, review, reviewSpecification, advance, register, validate, commit, decide } = steps(f, receipt, LAUNCH);

  await register('requirements', REQUIREMENTS);
  await review('per-doc', 'requirements', [], 'The reviewer could not read the snapshot');
  assert.match(await next(), /requirements review is Blocked/u);
  assert.equal((await status(f.store, f.workItemId, { sessionId: f.sessionId })).docReviews.at(-1).summary,
    'The reviewer could not read the snapshot');
  await assert.rejects(() => advance('requirements', 'test-design'), { code: 'PROVENANCE' });
  await review('per-doc', 'requirements', ['Define what empty input means']);
  await register('requirements', `${REQUIREMENTS}\nEmpty input is a zero-length string.\n`);
  await review('per-doc', 'requirements');
  await advance('requirements', 'test-design');
  await register('test-plan', TEST_PLAN);
  await review('per-doc', 'test-plan');
  await advance('test-design', 'technical-design');
  await register('technical-design', DESIGN);
  await review('per-doc', 'technical-design');
  await assert.rejects(() => advance('technical-design', 'coding'), { code: 'PROVENANCE' });
  await review('final-3doc');
  await advance('technical-design', 'coding');
  assert.deepEqual(reviews, ['requirements:focused', 'requirements:focused', 'requirements:focused',
    'test-plan:focused', 'technical-design:focused', 'final-3doc:full']);

  assert.match(await next(), /commit the candidate before starting/u);
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core\n');
  await commit('Add the core component');
  await validate('First candidate');
  const unchanged = await review('candidate');
  assert.deepEqual(unchanged.specificationChanges, []);
  assert.doesNotMatch(unchanged.task, /specificationChanges/u);
  assert.equal((await candidateReviewStatus(f.store, f.workItemId)).review.status, 'Passed');

  // Recorded results are not a specification change. A weaker acceptance criterion is. Candidate Review compares it with
  // the approved text even after its own reviews passed.
  await assert.rejects(() => prepareDocReview(f.store, { ...actor, scope: 'per-doc', role: 'requirements' }), { code: 'PHASE' });
  await reviewSpecification('requirements', REQUIREMENTS.replace(' and rejects empty input', ''));
  await commit('Weaken the requirement');
  await validate('Changed specification');
  const weakened = await review('candidate', undefined, ['Requirements no longer reject empty input; restore AC-01.1']);
  const [change, ...others] = weakened.specificationChanges;
  assert.deepEqual(others, []);
  assert.equal(change.role, 'requirements');
  assert.match(await fs.readFile(change.approvedSnapshot.path, 'utf8'), /rejects empty input/u);
  assert.doesNotMatch(await fs.readFile(change.currentSnapshot.path, 'utf8'), /rejects empty input/u);
  assert.match(weakened.task, /passed their own reviews\. Check that the code and tests match/u);

  // Correcting only the specification resolves the finding. Registering the same bytes again does not.
  const weak = REQUIREMENTS.replace(' and rejects empty input', '');
  await register('requirements', weak);
  await validate('Same specification registered again');
  await assert.rejects(() => prepareDocReview(f.store, { ...actor, scope: 'candidate',
    reviewer: { agentType: 'code-review', rationale: 'Reviews code against specifications' } }),
  { code: 'EVIDENCE', message: /Resolve candidate review findings/u });
  await reviewSpecification('requirements', `${REQUIREMENTS}\nEmpty input is a zero-length string.\n`);
  await commit('Restore the requirement');
  await validate('Restored specification');
  const focused = await review('candidate');
  assert.equal(focused.passKind, 'focused');
  assert.deepEqual(focused.specificationChanges, []);
  // The clean focused review completes the stage. There is no second full review of the code.
  assert.equal((await candidateReviewStatus(f.store, f.workItemId)).review.status, 'Passed');
  assert.match(await next(), /^Recover or attempt runtime testing/u);

  const item = ['--work-item', f.workItemId];
  const report = await run(f, ['pr', 'runtime-report', ...item], { repositoryId: 'primary',
    attempt: { status: 'Blocked', reason: 'No runtime target is available in this environment.' },
    cleanup: { status: 'NotNeeded' } });
  assert.match(await next(), /does not authorize the push and draft PR, stop here/u);
  await acknowledgeContext(f.store, { ...actor, cwd: f.repo, token: (await recover(f)).orientationToken });
  f.clock.advance(1000);
  const command = 'git push --no-follow-tags --no-recurse-submodules origin refs/heads/feature/fixture:refs/heads/feature/fixture';
  const action = await pushAction(f, command);
  await decide('permission', pushPermission(action));
  assert.equal((await prepareOperation(f.store, { ...actor, action,
    request: { cwd: f.repo, toolName: 'bash', toolArgs: { command } },
    correlationKey: 'unattended-push', intent: 'push' })).operation.status, 'prepared');

  const sourceRevision = await f.runGit('rev-parse', 'HEAD');
  const targetRevision = await f.runGit('rev-parse', 'refs/remotes/origin/main');
  const url = await f.runGit('remote', 'get-url', 'origin');
  const description = { body: 'Adds the core component.', runtimeReportId: report.runtimeReport.id };
  const intent = await preparePrDescription(f.store, { workItemId: f.workItemId, repositoryId: 'primary',
    sourceRevision, class: 'pr-create', draft: true, ...description });
  const pr = { repositoryId: 'primary', sourceRef: 'refs/heads/feature/fixture', targetRef: 'refs/heads/main', draft: true,
    target: 'origin', localRepositoryPath: f.repo, remoteRepositoryURL: url, sourceRepositoryURL: url };
  await decide('pr-publication', { ...pr, publicationAction: 'pr-create', sourceRevision, ...intent.binding,
    scope: { repositoryIds: ['primary'], actions: ['pr-create'] }, lifetime: { kind: 'once' } });
  assert.equal((await preparePr(f.store, { ...actor, ...pr, sourceRevision, targetRevision,
    remoteSourceRevision: sourceRevision, provider: 'fixture', connection: 'fixture-connection',
    class: 'pr-create', description, matches: [] })).action, 'prepare-operation');

  // The draft is the last step. Refreshing its description needs an adapter that no shipped component provides.
  assert.throws(() => requirePrDescriptionAtomicContract({ class: 'pr-update', descriptionDigest: digest('x') }, undefined),
    { code: 'ADAPTER', message: /leave the PR unchanged/u });
  for (const [kind, effect] of [['work-completion', { lifecycleStatus: 'completed' }], ['permission', pushPermission(action)]]) {
    await assert.rejects(() => prepareDecision(f.store, { ...actor, kind, effect, delegated: true }),
      { code: 'AUTHORITY' }, `Delegated document review must not grant ${kind}`);
  }
});

// From the launch prompt to a committed candidate that passed its local tests.
async function reachCandidate(f, testPlan = TEST_PLAN) {
  await start(f);
  const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input: LAUNCH });
  await init(f);
  await recover(f);
  const run = steps(f, receipt, LAUNCH);
  for (const [role, contents, from, to] of [['requirements', REQUIREMENTS, 'requirements', 'test-design'],
    ['test-plan', testPlan, 'test-design', 'technical-design']]) {
    await run.register(role, contents);
    await run.review('per-doc', role);
    await run.advance(from, to);
  }
  await run.register('technical-design', DESIGN);
  await run.review('per-doc', 'technical-design');
  await run.review('final-3doc');
  await run.advance('technical-design', 'coding');
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core\n');
  await run.commit('Add the core component');
  return run;
}

test('T-270 a runtime test that the plan sets before the code review runs there', async t => {
  const f = await worktreeFixture(t);
  const { actor, review } = await reachCandidate(f, TEST_PLAN.replace('Implementation |', 'Implementation | Command |')
    .replace('---|---|\n', '---|---|---|\n').replace('core.test.mjs |', 'core.test.mjs | node -e 0 |') +
    '| T-02 | local | runtime | pre-review | automated | agent | local | FR-01; AC-01.1 | Starts | node start.mjs | node -e 0 | NotRun |\n');
  await observeFixtureRepository(f);
  await startCycle(f.store, { ...actor, configDigest: digest('fixture'), cause: 'First candidate' });
  // The kind chooses which tests of the plan run. A command would replace the plan.
  const sdlc = (...args) => run(f, ['test', 'run', ...args, '--work-item', f.workItemId]);
  await assert.rejects(sdlc('--kind', 'unit', '--command', 'node -e 0'), { code: 'INPUT', message: /leave out --command/u });
  await sdlc('--kind', 'unit');
  const passed = async () => (await f.store.load(f.workItemId)).records.filter(record => record.type === 'test-evidence' && record.status === 'Passed')
    .map(record => record.testId);
  assert.deepEqual([...new Set(await passed())], ['T-01']);
  // It needs no built file, and the pull request asks for no second run after the review.
  assert.equal((await sdlc()).status, 'Passed');
  await review('candidate');
  assert.match((await status(f.store, f.workItemId, { sessionId: f.sessionId })).nextAction, /^All planned tests passed before the review\. Run no test again/u);
  const { records, checkpoint } = await f.store.load(f.workItemId);
  assert.equal(evaluateRuntimeValidation(records.find(record => record.id === checkpoint.validationCycleRef), records, f.clock).ready, true);
  const report = await run(f, ['pr', 'runtime-report', '--work-item', f.workItemId], { repositoryId: 'primary',
    attempt: { status: 'Completed', reason: 'Local: the program needs nothing else' }, cleanup: { status: 'NotNeeded' } });
  assert.deepEqual([report.runtimeReady, report.testingStatus, report.cleanupStatus], [true, 'Passed', 'NotNeeded']);
});

test('T-270 the code reviewer learns which tests run later and which are not automated', async t => {
  const f = await worktreeFixture(t);
  const row = (id, tested) => `| ${id} | FR-01 | AC-01.1 | ${tested} | It works | NotRun |\n`;
  const { actor, review, commit } = await reachCandidate(f, `# Test Plan\n\n| ID | Requirements | Conditions | What is tested | Expected outcome | Status |\n|---|---|---|---|---|---|\n${
    row('T-01', 'Core')}${row('T-02', 'The program that a user starts')}${row('T-03', 'The printed page')}`);
  const begin = async cause => { await observeFixtureRepository(f); return startCycle(f.store, { ...actor, configDigest: digest('fixture'), cause }); };
  const sdlc = (...args) => run(f, ['test', ...args, '--work-item', f.workItemId]);
  const printed = name => `node -e "console.log('ok 1 - ${name}')"`;
  const next = async () => (await status(f.store, f.workItemId, { sessionId: f.sessionId })).nextAction;
  assert.match((await begin('First candidate')).nextAction, /--kind unit/u);
  await sdlc('later', '--kind', 'runtime', '--test', 'T-02');
  assert.match(await next(), /sdlc test run --kind unit/u);
  // A command that runs all tests does not bring T-02 back before the review.
  assert.equal((await sdlc('run', '--kind', 'unit', '--command', printed('T-01: core passes\\nok 2 - T-02: the program starts'))).status, 'Passed');
  await assert.rejects(prepareDocReview(f.store, { ...actor, scope: 'candidate', reviewer: { agentType: 'code-review', rationale: 'Too early' } }),
    { code: 'EVIDENCE' }, 'T-03 has no result yet');
  const seen = { testId: 'T-03', status: 'Passed', did: 'Printed the page', saw: 'Every line is there' };
  await assert.rejects(recordObservedTest(f.store, { workItemId: f.workItemId, ...seen, testId: 'T-01' }),
    { code: 'EVIDENCE', message: /already gave a result for T-01/u });
  await recordObservedTest(f.store, { workItemId: f.workItemId, ...seen });

  const { task: prompt } = await review('candidate');
  assert.match(prompt, /has an implemented test with its ID at the beginning of the name/u);
  assert.ok(prompt.includes('"testsAfterReview":["T-02"]'), prompt);
  assert.match(prompt, /When a test runs is no finding/u, 'Without it, the reviewer reported again and again that a test could have run earlier');
  assert.ok(prompt.includes('"observedTests":[{"testId":"T-03","did":"Printed the page","saw":"Every line is there"}]'), prompt);

  const report = (attempt, cleanup) => run(f, ['pr', 'runtime-report', '--work-item', f.workItemId], { repositoryId: 'primary', attempt, cleanup });
  assert.match(await next(), /sdlc test run --kind runtime --artifact PATH/u);
  const prepared = await report({ status: 'Preparing', reason: 'Run the program once' }, { status: 'Unverified', reason: 'The run has not ended' });
  f.clock.advance(1000);
  assert.equal((await sdlc('run', '--kind', 'runtime', '--artifact', 'core.txt', '--command', printed('T-02: the program starts'))).status, 'Passed');
  await commit('Record the test results');
  await begin('Recorded results');
  assert.equal((await candidateReviewStatus(f.store, f.workItemId)).review?.status, 'Passed');
  const finished = await report({ status: 'Completed' }, { status: 'Passed', settles: prepared.runtimeReport.id });
  assert.equal(finished.runtimeReady, true, JSON.stringify(finished));
});

test('T-237 a commit that adds only recorded results keeps the code review', async t => {
  const f = await worktreeFixture(t);
  const runtime = '| T-02 | local | runtime | post-review | automated | agent | local | FR-01; AC-01.1 | Prints ready | node ready.mjs | node -e 0 | NotRun |\n';
  const { actor, review, validate, commit, reviewSpecification } = await reachCandidate(f, TEST_PLAN
    .replace('Implementation |', 'Implementation | Command |').replace('---|---|\n', '---|---|---|\n')
    .replace('core.test.mjs |', 'core.test.mjs | node -e 0 |') + runtime);
  const plan = path.join(f.repo, 'docs', 'test-plan.md');
  const reviewed = async () => (await candidateReviewStatus(f.store, f.workItemId)).review?.status;
  // The hook that sees the commit checks the candidate again.
  const observed = message => commit(message).then(() => handleHook(f.store, 'postToolUse', { sessionId: f.sessionId, cwd: f.repo,
    toolName: 'bash', toolArgs: { command: 'git commit' }, toolResult: { resultType: 'success', textResultForLlm: '' } }));
  const report = (attempt, cleanup) => run(f, ['pr', 'runtime-report', '--work-item', f.workItemId],
    { repositoryId: 'primary', attempt, cleanup });
  await validate('First candidate');
  // One tool call can commit and ask for the review, so no hook sees the commit. Recorded results need no new test run.
  const ask = () => run(f, ['candidate-review', 'prepare', '--work-item', f.workItemId],
    { reviewers: [{ agentType: 'code-review', rationale: 'Reviews code against specifications' }] });
  await fs.writeFile(path.join(f.repo, '.sdlc', 'result.txt'), 'A file of the framework\n');
  await commit('Record the local results');
  assert.equal((await ask()).scope, 'candidate');
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core with another line\n');
  await commit('Change the core component');
  await assert.rejects(ask(), { code: 'EVIDENCE', message: /pass all required local tests before candidate review/u });
  const cycle = await validate('Second candidate');
  await review('candidate');
  const candidate = await f.runGit('rev-parse', 'HEAD');
  const prepared = await report({ status: 'Preparing', reason: 'Run the program once' },
    { status: 'Unverified', reason: 'The run has not ended' });
  f.clock.advance(1000);
  assert.equal((await run(f, ['test', 'run', '--test', 'T-02', '--artifact', 'core.txt', '--work-item', f.workItemId])).status, 'Passed');
  assert.match(await fs.readFile(plan, 'utf8'), /\| Passed \|/u);
  assert.match(await f.runGit('show', `${candidate}:docs/test-plan.md`), /\| NotRun \|/u);

  // The run may also be reported before the commit. The same report then has to name the new commit.
  const settled = [{ status: 'Completed' }, { status: 'Passed', settles: prepared.runtimeReport.id }];
  assert.equal((await report(...settled)).sourceRevision, candidate);
  await observed('Record the test results');
  assert.equal(await reviewed(), 'Passed');
  assert.equal(await f.runGit('status', '--porcelain'), '', 'Checking the candidate again changes no file');
  const revision = await f.runGit('rev-parse', 'HEAD');
  assert.notEqual(revision, candidate);
  // The run was prepared on the earlier commit and still counts for this one.
  const finished = await report(...settled);
  assert.equal(finished.runtimeReady, true, JSON.stringify(finished));
  assert.equal(finished.sourceRevision, revision);
  assert.doesNotMatch(finished.section, /Diagnostic only/u);
  assert.equal((await report(...settled)).runtimeReport.id, finished.runtimeReport.id, 'Nothing is new now');
  await preparePrDescription(f.store, { workItemId: f.workItemId, repositoryId: 'primary', sourceRevision: revision,
    class: 'pr-create', draft: true, body: 'Adds the core component.', runtimeReportId: finished.runtimeReport.id });
  // A second such commit still counts as the reviewed candidate.
  await fs.writeFile(path.join(f.repo, '.sdlc', 'note.txt'), 'A file of the framework\n');
  await observed('Add a framework file');
  assert.equal(await reviewed(), 'Passed');

  // A committed specification that nobody reviewed ends it, even if the working copy is the reviewed one.
  const requirements = path.join(f.repo, 'docs', 'requirements.md');
  const before = await fs.readFile(requirements);
  await fs.writeFile(requirements, REQUIREMENTS.replace(' and rejects empty input', ''));
  await f.runGit('commit', '-qam', 'Weaken the requirement');
  await fs.writeFile(requirements, before);
  assert.equal((await startCycle(f.store, { ...actor, configDigest: digest('fixture'), cause: 'Weaker commit' })).cycle.id, cycle.id);
  assert.equal(await reviewed(), undefined);
  await observed('Restore the requirement');
  await validate('Restored requirement');
  await review('candidate');
  assert.equal(await reviewed(), 'Passed');

  // So does changed code, and a specification whose definition changed.
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'other core\n');
  await observed('Change the code');
  assert.equal(await reviewed(), undefined);
  await validate('Changed code');
  await review('candidate');
  await reviewSpecification('requirements', `${REQUIREMENTS}\nEmpty input is a zero-length string.\n`);
  await observed('Clarify the requirement');
  assert.equal(await reviewed(), undefined);
});

test('T-237 the code review works with a local folder as origin', async t => {
  const f = await worktreeFixture(t);
  const main = await f.runGit('rev-parse', 'refs/remotes/origin/main');
  await fs.mkdir(path.join(f.repo, '.sdlc'));
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), '{"schemaVersion":1,"defaultBranch":"refs/heads/main"}\n');
  // Neither is an address at which a hosting service can be verified. The second one holds a name that no record may keep.
  for (const [index, url] of [path.join(f.root, 'origin.git'), 'https://private-user@example.invalid/core.git'].entries()) {
    await f.runGit('remote', 'set-url', 'origin', url);
    let review;
    if (index === 0) {
      ({ review } = await reachCandidate(f));
      const { cycle } = await startCycle(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
        configDigest: digest('fixture'), cause: 'Candidate' });
      await recordFixtureTests(f.store, cycle, cycleTests(cycle));
      // The session is stopped after the code reviewer has answered. The next session reviews the same code again.
      await assert.rejects(review('candidate', undefined, [], undefined, () => { throw new Error('stopped'); }), /stopped/u);
      f.sessionId = 'session-next';
      await start(f);
      const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input: LAUNCH });
      assert.match((await recover(f)).nextAction, /If an earlier session did, prepare the review again/u);
      await steps(f, receipt, LAUNCH).review('candidate');
    }
    const { review: current, comparisonBases, reason } = await candidateReviewStatus(f.store, f.workItemId);
    assert.equal(current?.status, 'Passed', reason);
    assert.deepEqual(comparisonBases, [{ repositoryId: 'primary', targetRef: 'refs/heads/main', baseRevision: main, targetRevision: main }]);
  }
  // The user can name another branch for the pull request.
  await f.runGit('update-ref', 'refs/remotes/origin/release', main);
  const { metadata, records } = await f.store.load(f.workItemId);
  const [member] = metadata.members;
  await f.runGit('config', `branch.${member.branch.slice('refs/heads/'.length)}.gh-merge-base`, 'release');
  const { targetRef } = await candidateReviewBase(metadata, member, await f.runGit('rev-parse', 'HEAD'), records, []);
  assert.equal(targetRef, 'refs/heads/release');
});

test('T-238 an unattended run tests the candidate in the DEV environment that the repository names', async t => {
  const f = await worktreeFixture(t);
  await start(f);
  const input = 'Implement the core component. Commit your work, push feature/fixture to origin, then open a draft PR against main.';
  const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input });
  await init(f);
  await recover(f);
  const configDigest = digest('dev configuration');
  const { actor, review, advance, register, validate, commit, decide } = steps(f, receipt, input,
    { configDigest, provider: 'azure-devops' });
  const next = async () => (await status(f.store, f.workItemId, { sessionId: f.sessionId })).nextAction;
  await register('requirements', REQUIREMENTS);
  await review('per-doc', 'requirements');
  await advance('requirements', 'test-design');
  await register('test-plan', `${TEST_PLAN}| T-02 | DEV | runtime | DEV | automated | agent | dev-host | FR-01; AC-01.1 | Deployed core passes | smoke check | NotRun |\n`);
  await review('per-doc', 'test-plan');
  await advance('test-design', 'technical-design');
  await register('technical-design', DESIGN);
  await review('per-doc', 'technical-design');
  await review('final-3doc');
  await advance('technical-design', 'coding');
  await fs.writeFile(path.join(f.repo, '.sdlc', 'config.json'), JSON.stringify({ defaultBranch: 'refs/heads/main',
    environments: { DEV: { target: 'dev-target', configDigest, allowedStages: ['DEV'] } } }));
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core\n');
  await commit('Add the core component');
  await validate('Local tests fail', { 'T-01': 'Failed' });
  assert.match(await next(), /^A required local test failed\. Fix the cause/u);
  await assert.rejects(() => review('candidate'), { code: 'EVIDENCE' });
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core two\n');
  await commit('Fix the failing local test');
  let cycle = await validate('Fix the failing local test');

  // Only the repository's configuration names dev-target. Neither local success nor a delegated review opens it. The launch
  // prompt of an unattended run does, after the code review passes.
  const devAuthorization = () => ({ cycleId: cycle.id, candidateDigest: cycle.candidateDigest,
    testSpecDigest: cycle.testSpecDigest, configDigest, target: 'dev-target', completedStage: 'review' });
  await assert.rejects(() => decide('dev-authorization', devAuthorization()), { code: 'EVIDENCE' });
  await review('candidate');
  await assert.rejects(() => fixtureBuild(f, cycle), { code: 'GATE' });
  await assert.rejects(() => prepareDecision(f.store, { ...actor, kind: 'dev-authorization', effect: devAuthorization(),
    delegated: true }), { code: 'AUTHORITY' });
  assert.match(await next(), /unless the captured request forbids it, record dev-authorization.*deploy directly from this computer without a pipeline.*Run and commit the planned local cases before it\. If nothing can run here, report the attempt as Blocked and continue\./u);

  const report = (attempt, cleanup) => run(f, ['pr', 'runtime-report', '--work-item', f.workItemId],
    { repositoryId: 'primary', attempt, cleanup });
  const command = 'git push --no-follow-tags --no-recurse-submodules origin refs/heads/feature/fixture:refs/heads/feature/fixture';
  const testInDev = async (name, outcome) => {
    // The draft needs a push of each reviewed candidate, which the same prompt also covers.
    await decide('permission', pushPermission(await pushAction(f, command)));
    await decide('dev-authorization', devAuthorization());
    const preparation = await report({ status: 'Preparing', reason: 'Deploying the candidate to dev-target.' },
      { status: 'Unverified', reason: 'The DEV deployment has not been cleaned up yet.' });
    assert.match(await next(), /^Within the authorized DEV attempt.*deploy it directly from this computer without a pipeline/u);
    f.clock.advance(1000);
    const built = await fixtureArtifact(f, cycle, await fixtureBuild(f, cycle, { correlationKey: `${name}-build` }),
      { artifactId: `${name}-package` });
    const deployment = await fixtureDeployment(f, cycle, built, { target: 'dev-target', correlationKey: `${name}-deploy` });
    const action = { class: 'test', repositoryId: 'primary', environment: 'DEV', target: 'dev-target', configDigest,
      testId: 'T-02', owner: 'agent', host: 'dev-host', artifactId: built.artifactId, deploymentId: deployment.id };
    const { operation } = await prepareOperation(f.store, { ...actor, action, correlationKey: `${name}-smoke`,
      request: { toolName: 'fixture_test', toolArgs: { action }, cwd: f.repo }, intent: 'Test the deployed candidate' });
    await finishFixtureOperation(f, operation, outcome);
    return { deployment, settled: await report({ status: 'Completed' },
      { status: 'Passed', settles: preparation.runtimeReport.id }) };
  };
  // An environment that cannot be reached does not hold the draft, and the run is not sent back to DEV.
  const unreachable = await report({ status: 'Blocked', reason: 'This computer cannot reach dev-target.' }, { status: 'NotNeeded' });
  assert.equal(unreachable.testingStatus, 'Blocked');
  assert.match(await next(), /^Recover or attempt runtime testing.*create or update the authorized draft with the outcome and reason even if testing failed or was blocked/u);
  // The attempt of another repository says nothing about this one.
  const { records } = await f.store.load(f.workItemId);
  assert.equal(runtimeAttemptEnded(cycle, records), true);
  assert.equal(runtimeAttemptEnded({ ...cycle, sources: [...cycle.sources, { repositoryId: 'engine' }] }, records), false);
  const { body } = await run(f, ['pr', 'description-prepare'], { workItemId: f.workItemId, repositoryId: 'primary',
    sourceRevision: await f.runGit('rev-parse', 'HEAD'), class: 'pr-create', draft: true, body: 'Adds the core component.',
    runtimeReportId: unreachable.runtimeReport.id });
  assert.match(body, /Runtime testing: Blocked\*\* - This computer cannot reach dev-target\./u);

  // If the first environment did not answer, the same prompt covers another one, once for each target.
  await decide('dev-authorization', devAuthorization());
  const other = { ...devAuthorization(), target: 'other-target' };
  const second = await decide('dev-authorization', other);
  assert.equal(second.event.effect.target, 'other-target');
  assert.equal((await decide('dev-authorization', other)).event.id, second.event.id);

  const failed = await testInDev('first', { status: 'failed', expectedMet: false });
  assert.equal(failed.settled.testingStatus, 'Failed');
  assert.match(await next(), /^Testing the running candidate failed\..*fix the affected code, design and Test Plan before the draft/u);

  // The fix is a new candidate: local tests, a focused code review and a new DEV grant, all from the same launch prompt.
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core three\n');
  await commit('Fix the failing DEV test');
  cycle = await validate('Fix the failing DEV test');
  await assert.rejects(() => decide('dev-authorization', devAuthorization()), { code: 'EVIDENCE' });
  const push = await pushAction(f, command);
  await assert.rejects(() => decide('permission', pushPermission(push)), { code: 'ID_CONFLICT' });
  const fixed = await review('candidate');
  assert.equal(fixed.passKind, 'focused');
  assert.deepEqual(fixed.reviewedRevisions, [{ repositoryId: 'primary', revision: await f.runGit('rev-parse', 'HEAD~1') }]);
  await assert.rejects(() => decide('dev-authorization', { ...devAuthorization(), configDigest: digest('other configuration') }), { code: 'ID_CONFLICT' });
  await assert.rejects(() => decide('permission', { ...pushPermission(push), force: true }), { code: 'ID_CONFLICT' });
  const passed = await testInDev('second');
  await acknowledgeContext(f.store, { ...actor, cwd: f.repo, token: (await recover(f)).orientationToken });
  assert.equal((await prepareOperation(f.store, { ...actor, action: push, request: { cwd: f.repo, toolName: 'bash', toolArgs: { command } },
    correlationKey: 'fixed-candidate-push', intent: 'push' })).operation.status, 'prepared');
  assert.equal(passed.settled.testingStatus, 'Passed');
  assert.equal(passed.settled.runtimeReady, true);
  assert.match(passed.settled.section, /Runtime cleanup: Passed/u);
  assert.match(await next(), /^Recover or attempt runtime testing/u);
  await assert.rejects(() => prepareDecision(f.store, { ...actor, kind: 'staging-promotion',
    effect: { ...devAuthorization(), target: 'staging-target', completedStage: 'DEV', deploymentId: passed.deployment.id },
    delegated: true }), { code: 'AUTHORITY' });
});

test('T-238 an interactive DEV or push decision does not carry over to a new candidate', async t => {
  const f = await coding(await fixture(t));
  const configDigest = digest('interactive configuration');
  const input = 'The review is done. Push this candidate, deploy it to dev-target and test it there.';
  const candidate = async (contents, cause) => {
    await fs.writeFile(path.join(f.repo, 'core.txt'), contents);
    await f.runGit('add', '.');
    await f.runGit('commit', '-qm', cause);
    await observeFixtureRepository(f);
    const { cycle } = await startCycle(f.store, { workItemId: f.workItemId, configDigest, cause, tests: testDefinitions() });
    await recordFixtureTests(f.store, cycle, cycleTests(cycle).filter(item => item.environment === 'local'));
    await completeReview(f, cycle);
    return { push: pushPermission(await pushAction(f)), dev: { cycleId: cycle.id, candidateDigest: cycle.candidateDigest,
      testSpecDigest: cycle.testSpecDigest, configDigest, target: 'dev-target', completedStage: 'review' } };
  };
  const first = await candidate('one\n', 'First candidate');
  const { receipt } = await grant(f, 'dev-authorization', first.dev, { input });
  const decide = (kind, effect) => applyDecision(f.store, { workItemId: f.workItemId, sessionId: f.sessionId,
    receiptId: receipt.id, input, kind, effect });
  await decide('permission', first.push);
  const second = await candidate('two\n', 'Second candidate');
  await assert.rejects(() => decide('dev-authorization', second.dev), { code: 'ID_CONFLICT' });
  await assert.rejects(() => decide('permission', second.push), { code: 'ID_CONFLICT' });
  await grant(f, 'dev-authorization', second.dev, { input: 'Deploy the second candidate to dev-target.' });
});

/** The rules that real reviews needed are in the task of this review, and none that belongs to another kind of review. */
const keepsLessons = (task, kind) => {
  for (const [sentence, kinds, without, evaluation] of reviewerLessons) {
    assert.equal(task.includes(sentence), kinds.includes(kind),
      `The task of the ${kind} review: ${sentence}\nWithout it: ${without}. If you reword it, run the eval ${evaluation}.`);
  }
};

test('T-239 a specification changed during Coding is reviewed alone and with the others before the code review', async t => {
  const f = await worktreeFixture(t);
  await fs.writeFile(path.join(f.repo, 'README.md'), '# Core\n');
  await fs.mkdir(path.join(f.repo, 'docs'), { recursive: true });
  await fs.writeFile(path.join(f.repo, 'docs', 'Übersicht der Größen.md'), '# Sizes\n');
  await f.runGit('add', 'README.md', 'docs');
  await f.runGit('commit', '-qm', 'Describe the project');
  await start(f);
  const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input: LAUNCH });
  await init(f);
  await recover(f);
  const next = async () => (await status(f.store, f.workItemId, { sessionId: f.sessionId })).nextAction;
  const { actor, reviews, review, advance, register, validate, commit } = steps(f, receipt, LAUNCH);
  const draw = async label => {
    await fs.writeFile(path.join(f.repo, 'docs', 'components.svg'),
      `<svg xmlns="http://www.w3.org/2000/svg"><text>${label}</text></svg>\n`);
    await registerArtifact(f.store, { workItemId: f.workItemId, role: 'technical-design',
      artifactId: 'component-diagram', repositoryId: 'primary', path: 'docs/components.svg' });
  };
  // The reviewer gets the user's own words and the commit messages, so a review waits for a commit that says why.
  const unexplained = (message, input) => assert.rejects(() => prepareWithoutCommit(f.store, { ...actor, scope: 'per-doc', ...input }),
    { code: 'EVIDENCE', message });
  await register('requirements', REQUIREMENTS);
  await unexplained(/^Commit docs\/requirements\.md first/u, { role: 'requirements' });
  await commit('Define the requirements');
  await unexplained(/^The commit message has only a title.*or add a further commit if it is already pushed/u, { role: 'requirements' });
  await f.runGit('commit', '--amend', '-qm', 'Define the requirements', '-m', 'Empty input is invalid, because the user named no default value.');
  const first = await review('per-doc', 'requirements', ['Name the error for empty input']);
  assert.ok(first.task.includes(`"userRequest":${JSON.stringify(LAUNCH)}`));
  keepsLessons(first.task, 'requirements');
  const { projectDocuments } = JSON.parse(first.task.split('\n').find(line => line.startsWith('{')));
  assert.deepEqual(projectDocuments.map(file => path.relative(f.repo, file)).sort(), ['README.md', path.join('docs', 'Übersicht der Größen.md')]);
  // Whatever its name is, the reviewer can open it.
  for (const file of projectDocuments) assert.match(await fs.readFile(file, 'utf8'), /^# /u);
  assert.match(first.task, /"commits":\["[^"]*Empty input is invalid, because the user named no default value/u);
  await register('requirements', `${REQUIREMENTS}\nEmpty input is an error.\n`);
  await commit('Name the error');
  await unexplained(/^The commit message does not name finding 1 of the last review/u, { role: 'requirements' });
  // The commit is already pushed, so a further one gives the reason. A review can have many findings, and each one needs its line.
  await f.runGit('commit', '--allow-empty', '-qm', 'Say why', '-m', `${'Another line of the same message.\n'.repeat(400)}Finding 1: the error had no name. Fix: empty input is an error.`);
  const explained = await prepareWithoutCommit(f.store, { ...actor, scope: 'per-doc', role: 'requirements' });
  assert.match(explained.task, /Finding 1: the error had no name/u);
  await register('requirements', REQUIREMENTS);
  await review('per-doc', 'requirements');
  await advance('requirements', 'test-design');
  // A changed expectation needs a commit, or the agent says what it changed. Results need neither.
  const prepared = input => prepareWithoutCommit(f.store, { ...actor, scope: 'per-doc', role: 'test-plan', ...input });
  await register('test-plan', TEST_PLAN);
  await unexplained(/^Commit docs\/test-plan\.md first/u, { role: 'test-plan' });
  const changes = 'The user wants no commits. T-01 checks that the core component works.';
  assert.ok((await prepared({ changes })).task.includes(changes));
  await commit('Plan the tests\n\nT-01 checks that the core component works, because AC-01.1 asks for it.');
  await register('test-plan', TEST_PLAN.replace('NotRun', 'Passed'));
  await prepared();
  await register('test-plan', TEST_PLAN);
  await fs.writeFile(path.join(f.repo, 'docs', 'coverage.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0x0a, 7]));
  await registerArtifact(f.store, { workItemId: f.workItemId, role: 'test-plan',
    artifactId: 'coverage-diagram', repositoryId: 'primary', path: 'docs/coverage.png' });
  const planReview = await review('per-doc', 'test-plan');
  assert.match(planReview.task, /an image that carries requirements, tests or design decisions/u);
  assert.match(planReview.task, /"relatedSpecifications":\[\{"role":"requirements","path":"[^"]*requirements\.md"/u);
  await advance('test-design', 'technical-design');
  await register('technical-design', DESIGN);
  await draw('Core');
  await review('per-doc', 'technical-design');
  await review('final-3doc');
  await advance('technical-design', 'coding');
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core\n');
  await commit('Add the core component');
  await validate('Local tests fail', { 'T-01': 'Failed' });
  assert.match(await next(), /^A required local test failed/u);
  const candidate = () => prepareDocReview(f.store, { ...actor, scope: 'candidate',
    reviewer: { agentType: 'code-review', rationale: 'Reviews code against specifications' } });
  const refused = async (attempt, code, message) => assert.rejects(attempt, { code, message });
  reviews.length = 0;

  // The fix changes a design diagram and the Test Plan. Passing local tests do not open the code review.
  await draw('Core and validator');
  const plan = async expected => register('test-plan', (await fs.readFile(path.join(f.repo, 'docs', 'test-plan.md'), 'utf8'))
    .replace(/Core [a-z ]+(?= \|)/u, expected));
  await plan('Core passes and rejects empty input');
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core two\n');
  await commit('Fix the core component and its specifications');
  await validate('Fix the core component and its specifications');
  assert.match(await next(), /changed since they were last reviewed \(test-plan, technical-design\).*--scope final-3doc/u);
  await refused(candidate, 'EVIDENCE', /Candidate Review waits until the review of all three has passed/u);
  await refused(() => prepareDocReview(f.store, { ...actor, scope: 'per-doc', role: 'requirements' }), 'PHASE', /Coding does not repeat other reviews/u);

  // One review of all three covers every document that changed. Its findings can be fixed in any of them.
  const changed = await review('final-3doc', undefined, ['Requirements do not name E1']);
  assert.deepEqual(changed.specificationChanges.map(change => change.role).sort(), ['technical-design', 'test-plan']);
  assert.match(changed.task, /"causeOfChange":\[/u);
  await register('requirements', REQUIREMENTS.replace('empty input', 'empty input with E1'));
  await plan('Core passes and rejects empty input with E1');
  await refused(candidate, 'EVIDENCE', /final-3doc/u);
  // The third full review of the work item, counted from before Coding. It has findings, but there is no fourth.
  const third = await review('final-3doc', undefined, ['The design does not name E1']);
  assert.match(third.task, /"earlierFindings":.*Requirements do not name E1/u);
  assert.match(third.task, /Do not demand the opposite of them/u, 'Without it, one review asked for a change and the next one for the opposite');
  await register('technical-design', `${DESIGN}\nInvalid input returns E1.\n`);
  const last = await review('final-3doc');
  assert.deepEqual(last.changes.map(change => change.role), ['technical-design']);
  assert.deepEqual(reviews, ['final-3doc:full', 'final-3doc:full', 'final-3doc:focused']);

  await commit('Align the specifications');
  await validate('Reviewed specifications');
  const reviewed = await review('candidate');
  keepsLessons(reviewed.task, 'candidate');
  assert.deepEqual([...new Set(reviewed.specificationChanges.map(change => change.role))].sort(),
    ['requirements', 'technical-design', 'test-plan']);
  assert.match(await next(), /^Recover or attempt runtime testing/u);

  // The next edit is measured from the reviewed text, needs the review of all three again, and a restart does not forget it.
  await register('technical-design', `${DESIGN}\nThe validator returns E1 for empty input.\n`);
  await recover(f);
  assert.match(await next(), /last reviewed \(technical-design\).*--scope final-3doc/u);
  await validate('Changed design');
  await refused(candidate, 'EVIDENCE', /--scope final-3doc/u);
  const designFile = path.join(f.repo, 'docs', 'technical-design.md');
  await fs.rename(designFile, `${designFile}.moved`);
  assert.match(await next(), /technical-design artifact cannot be read \(ENOENT\)/u);
  await refused(candidate, 'STALE', /cannot be read/u);
  await fs.rename(`${designFile}.moved`, designFile);
  // The three full reviews are used up, so the change gets a focused review only.
  reviews.length = 0;
  await review('final-3doc');
  await validate('Reviewed design');
  await review('candidate');
  assert.deepEqual(reviews, ['final-3doc:focused', 'candidate:focused']);
  assert.match(await next(), /^Recover or attempt runtime testing/u);

  // A new session reads how to publish only after a code review that passed.
  assert.match((await recover(f)).guides, /publishing\/unattended\.md$/u);
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core three\n');
  await commit('Change the core component');
  await validate('Changed core component');
  await review('candidate', undefined, ['The core component drops E1']);
  assert.match(await next(), /^Resolve all current candidate findings together/u);
  assert.match((await recover(f)).guides, /coding\/unattended\.md.*reviewing\/unattended\.md$/u);
});

test('T-261 the reviews of a work item come to an end', async t => {
  const f = await worktreeFixture(t);
  await start(f);
  const receipt = await captureUserInput(f.store, { sessionId: f.sessionId, input: LAUNCH });
  await init(f);
  await recover(f);
  const next = async () => (await status(f.store, f.workItemId, { sessionId: f.sessionId })).nextAction;
  const { reviews, review, advance, register, validate, commit } = steps(f, receipt, LAUNCH);
  const rating = /\nRate this review from 1 to 10: did you check everything that this task asks for, and is every finding proven\? If it is below 10, improve the review so that it gets 10, and only then answer\.$/u;
  const text = async change => [change.earlierSnapshot && await fs.readFile(change.earlierSnapshot.path, 'utf8'),
    await fs.readFile(change.currentSnapshot.path, 'utf8')];

  // Each document alone: the first review covers what the branch created, each further one only the last fixes.
  await register('requirements', REQUIREMENTS);
  const first = await review('per-doc', 'requirements', ['Define what empty input means']);
  assert.match(first.task, /Review only what this work item created, changed or deleted/u);
  assert.match(first.task, rating);
  const clear = `${REQUIREMENTS}\nEmpty input is a zero-length string.\n`;
  await register('requirements', clear);
  const second = await review('per-doc', 'requirements');
  assert.match(second.task, /Check that each listed finding is fixed\. Then check every change since the last review/u);
  assert.match(second.task, rating);
  assert.deepEqual(await text(second.changes[0]), [REQUIREMENTS, clear]);
  await advance('requirements', 'test-design');
  await register('test-plan', TEST_PLAN);
  await review('per-doc', 'test-plan');
  await advance('test-design', 'technical-design');
  await register('technical-design', DESIGN);
  await review('per-doc', 'technical-design');

  // All three together: three full reviews with findings, then a focused review of the last fixes.
  let design = DESIGN;
  reviews.length = 0;
  for (const round of [1, 2, 3]) {
    const full = await review('final-3doc', undefined, [`Finding of round ${round}`, `Another one of round ${round}`]);
    assert.match(full.task, rating);
    // A full review has no list of findings to check, so it gets those of all earlier reviews as context.
    for (let earlier = 1; earlier < round; earlier += 1) assert.match(full.task, new RegExp(`"earlierFindings":.*Another one of round ${earlier}`, 'u'));
    assert.match(await next(), /^Address the current/u);
    design += `\nFix ${round}.\n`;
    await register('technical-design', design);
    await assert.rejects(() => advance('technical-design', 'coding'), { code: 'PROVENANCE' });
    // The rule also holds if the counters were lost.
    if (round === 2) {
      const ledgerFile = path.join(f.store.workPath(f.workItemId), 'doc-reviews', 'sequences.json');
      const { reviewed } = await readJson(ledgerFile);
      await fs.rm(ledgerFile);
      await recover(f);
      const restored = (await readJson(ledgerFile)).reviewed['final-3doc:final-3doc'];
      assert.deepEqual([...restored.fullReviews].sort(), [...reviewed['final-3doc:final-3doc'].fullReviews].sort());
      assert.equal(restored.fullReviews.length, 2);
    }
  }
  const focused = await review('final-3doc');
  assert.deepEqual(focused.focus.findings, ['Finding of round 3', 'Another one of round 3']);
  assert.equal((await text(focused.changes[0]))[1], design);
  assert.deepEqual(reviews, ['final-3doc:full', 'final-3doc:full', 'final-3doc:full', 'final-3doc:focused']);
  // The clean focused review after the third full one is enough. The work goes on.
  assert.match(await next(), /prepare and apply delegated technical-design -> coding approval/u);
  await advance('technical-design', 'coding');

  // The code: one extensive review, then focused ones until there are no findings.
  await fs.writeFile(path.join(f.repo, 'core.txt'), 'core\n');
  await commit('Add the core component');
  await validate('First candidate');
  reviews.length = 0;
  let reviewed;
  const fix = async name => {
    reviewed = await f.runGit('rev-parse', 'HEAD');
    await fs.writeFile(path.join(f.repo, 'core.txt'), `core fix ${name}\n`);
    await commit(`Fix ${name}`);
    await validate(`Fix ${name}`);
  };
  // An agent that fixes a finding before it records it loses neither the finding nor the fix.
  const code = await review('candidate', undefined, ['Empty input is not rejected'], undefined, () => fix('first'));
  assert.match(code.task, /extensive review of what the frozen candidate created, changed or deleted, everything that depends on it, and the user flows/u);
  assert.match(code.task, /blast radius, including at least callers, callees, configuration, code that shares the same data, files or settings, and the user flows that run through them/u);
  assert.match(code.task, rating);
  for (const findings of [['The new check rejects a blank'], []]) {
    if (!findings.length) await fix('second');
    const focused = await review('candidate', undefined, findings);
    assert.deepEqual(focused.reviewedRevisions, [{ repositoryId: 'primary', revision: reviewed }]);
    assert.match(focused.task, rating);
  }
  assert.deepEqual(reviews, ['candidate:full', 'candidate:focused', 'candidate:focused']);
  assert.equal((await candidateReviewStatus(f.store, f.workItemId)).review.status, 'Passed');

  // The draft names what no full review has confirmed.
  const report = await run(f, ['pr', 'runtime-report', '--work-item', f.workItemId], { repositoryId: 'primary',
    attempt: { status: 'Blocked', reason: 'Nothing in this repository can run.' }, cleanup: { status: 'NotNeeded' } });
  const draft = await preparePrDescription(f.store, { workItemId: f.workItemId, repositoryId: 'primary',
    sourceRevision: await f.runGit('rev-parse', 'HEAD'), class: 'pr-create', draft: true,
    body: 'Adds the core component.', runtimeReportId: report.runtimeReport.id });
  assert.match(draft.body, /\*\*Document reviews:\*\* The last of 3 full reviews of all three documents had 2 findings\. The fixes got focused reviews only\./u);
});
