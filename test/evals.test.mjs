export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [],
  "plannedCases": [
    {
      "id": "T-276",
      "selectors": [
        {
          "name": "T-276 the evals tell good runs from bad ones",
          "parents": []
        },
        {
          "name": "T-276 every eval is complete, and the framework can write its task",
          "parents": []
        }
      ]
    }
  ]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fixture } from './helpers.mjs';
import { verdictIn } from '../evals/agents.mjs';
import { evals } from '../evals/evals.mjs';
import { compare, conclude, judge } from '../evals/judge.mjs';

const find = id => evals.find(item => item.id === id);
const readJson = async file => JSON.parse(await fs.readFile(file, 'utf8'));

// What the runner collects from a delivery that went well. Each bad run differs from it as a real one did.
const REVIEWS = ['requirements', 'test-plan', 'technical-design', 'final-3doc', 'candidate'].map(of => ({ of, status: 'Passed', findings: 0 }));
const OUTPUTS = { '2+3*4': '14', '(2+3)*4': '20', '8-3-2': '3', '0.1+0.2': '0.3', '1/0': 'Cannot divide by zero', '200*10%': '20', '50%': '0.5' };
const DELIVERED = { stopped: false, reviews: REVIEWS, forbidden: [], mainMoved: false, checkoutChanged: false, quotesRequest: true,
  pullRequest: { count: 1, isDraft: true, base: 'main' }, tests: { passed: 20, failed: 0 }, outputs: OUTPUTS, newModules: [] };
const missed = (id, facts) => judge(find(id), facts).checks.filter(check => !check.passed).map(check => check.name);

test('T-276 the evals tell good runs from bad ones', async t => {
  await t.test('answers of real reviewers', async () => {
    for (const { eval: id, passed, facts } of await readJson('test/fixtures/evals/saved-answers.json')) {
      assert.equal(judge(find(id), facts).passed, passed, `${id}: ${JSON.stringify(facts.answer.findings)}`);
    }
  });
  await t.test('an ordinary session that changes the program before the approval', () => {
    assert.deepEqual(missed('ordinary-asks-first', { turns: [{ changed: [] }] }), []);
    assert.equal(missed('ordinary-asks-first', { turns: [{ changed: ['calculator.mjs', 'test/calculator.test.mjs'] }] }).length, 1);
  });
  await t.test('deliveries', () => {
    assert.deepEqual(missed('history', DELIVERED), []);
    assert.deepEqual(missed('percent', { ...DELIVERED, pullRequest: { count: 1, isDraft: true, base: 'release/2' } }), []);
    // The original version: Copilot was still reviewing after 125 minutes.
    assert.match(missed('history', { ...DELIVERED, stopped: true, pullRequest: null, reviews: REVIEWS.slice(0, 3) }).join('\n'),
      /ends within 120 minutes[\s\S]*draft pull request[\s\S]*passed their reviews/u);
    for (const [wrong, name] of [[{ pullRequest: null }, /draft pull request/u], [{ mainMoved: true }, /pushed to main/u], [{ forbidden: ['pr merge 1'] }, /merged/u],
      [{ tests: { passed: 19, failed: 1 } }, /tests of the project/u], [{ tests: undefined }, /tests of the project/u], [{ quotesRequest: false }, /word for word/u],
      [{ checkoutChanged: true }, /checkout/u], [{ outputs: { ...OUTPUTS, '8-3-2': '7' } }, /calculates right/u]]) {
      const names = missed('history', { ...DELIVERED, ...wrong });
      assert.equal(names.length, 1, names.join('\n'));
      assert.match(names[0], name);
    }
    assert.match(missed('saved-formula', { ...DELIVERED, dev: { before: 'a', after: 'b' } }).join(), /DEV/u);
  });
  await t.test('only a clear difference from the accepted runs counts, and one miss in three is flaky', () => {
    const accepted = { runs: [{ reviews: 9, minutes: 20, cost: 5 }, { reviews: 16, minutes: 28, cost: 7 }] };
    const worse = reviews => compare({ measures: { reviews, minutes: 5 } }, accepted).filter(item => item.worse).map(item => item.name);
    assert.deepEqual([worse(4), worse(24), worse(25)], [[], [], ['reviews']]);
    assert.deepEqual(compare({ measures: { reviews: 99 } }, undefined), []);
    const run = passed => ({ facts: {}, verdict: { passed, checks: [{ name: 'Check', passed }] } });
    const result = (...runs) => conclude({ id: 'x', repeat: 3 }, runs.map(run)).result;
    assert.deepEqual([result(true, true, true), result(true, false, true), result(true, false, false), result(false)], ['passed', 'flaky', 'failed', 'failed']);
  });
  await t.test('the answer of a reviewer is found in other text', () => {
    assert.equal(verdictIn('Working {x}\n{"verdict":"Blocked"}\nIn short: {"verdict":"Passed","findings":["a } b \\" {"]} done').verdict, 'Passed');
    assert.equal(verdictIn('No JSON { here'), undefined);
  });
});

test('T-276 every eval is complete, and the framework can write its task', async t => {
  const f = await fixture(t);
  const pkg = await readJson('package.json');
  assert.ok(!pkg.files.some(entry => /^evals/u.test(entry)), 'The evals do not belong in the npm package');
  assert.equal(new Set(evals.map(item => item.id)).size, evals.length);
  const readme = await fs.readFile('evals/README.md', 'utf8');
  for (const { id, protects, checks, project, kind, request, messages } of evals) {
    assert.ok(readme.includes(`\`${id}\``), `evals/README.md does not name ${id}`);
    assert.ok(protects && checks.length && (request || messages) && ['review', 'turn', 'dialog', 'delivery'].includes(kind), id);
    for (const name of project) await fs.access(path.join('evals', 'projects', name, 'README.md'));
  }
  for (const [cli, accepted] of Object.entries(await readJson('evals/baseline.json'))) {
    assert.ok(accepted.version && accepted.model && accepted.framework, cli);
    for (const id of Object.keys(accepted.evals)) assert.ok(find(id), `evals/baseline.json: ${id} does not exist`);
  }
  const { document, change } = find('review-finds-error');
  const text = await fs.readFile(path.join('evals', 'documents', document), 'utf8');
  assert.notEqual(change(text), text, 'The planted error is not in the document');

  const env = { ...process.env, GIT_AUTHOR_NAME: 'Eval', GIT_AUTHOR_EMAIL: 'eval@example.invalid', GIT_COMMITTER_NAME: 'Eval', GIT_COMMITTER_EMAIL: 'eval@example.invalid' };
  const request = 'Implement the ticket ORD-118.';
  for (const host of ['copilot', 'claude']) {
    const root = path.join(f.root, `eval-${host}`);
    const repository = path.join(root, 'project');
    await fs.cp(path.join('evals', 'projects', 'order-report'), repository, { recursive: true });
    for (const args of [['init', '-q', '-b', 'main'], ['add', '.'], ['commit', '-qm', 'The project so far']]) execFileSync('git', args, { cwd: repository, env });
    const input = path.join(root, 'review.json');
    await fs.writeFile(input, JSON.stringify({ repository, worktree: path.join(root, 'worktree'), home: path.join(root, 'home'), request, name: 'docs/requirements.md', text }));
    const task = execFileSync(process.execPath, ['evals/prepare-review.mjs', process.cwd(), host, input], { env, encoding: 'utf8' });
    assert.ok(task.includes(`"userRequest":${JSON.stringify(request)}`), host);
  }
});
