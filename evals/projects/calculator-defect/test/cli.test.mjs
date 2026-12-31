import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
function run(arguments_, input) {
  const result = spawnSync(process.execPath, [cli, ...arguments_], {
    input, encoding: 'utf8', timeout: 5000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return { ...result, stdout: result.stdout.replace(/\r\n/g, '\n'),
    stderr: result.stderr.replace(/\r\n/g, '\n') };
}

test('T-004: one-shot CLI prints exact results and successful exits', () => {
  for (const [arguments_, expected] of [
    [['(2 + 3) * 4'], '20\n'], [['0.1 + 0.2'], '0.3\n'],
    [['2', '+', '3'], '5\n'],
  ]) {
    const result = run(arguments_);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, expected);
    assert.equal(result.stderr, '');
  }
});

test('T-004: invalid one-shot input fails with useful stderr', () => {
  const zero = run(['1 / 0']);
  assert.equal(zero.status, 1);
  assert.equal(zero.stdout, '');
  assert.equal(zero.stderr, 'Cannot divide by zero\n');
  const malformed = run(['2 +']);
  assert.equal(malformed.status, 1);
  assert.match(malformed.stderr, /Expected a number/);
});

test('T-005: interactive errors permit subsequent success and EOF exit', () => {
  const result = run([], '1 / 0\n0.1 + 0.2\n(2 + 3) * 4\n');
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '0.3\n20\n');
  assert.equal(result.stderr, 'Cannot divide by zero\n');
});

test('T-005: exit and quit stop before later buffered expressions', () => {
  for (const command of ['exit', ' QUIT ']) {
    const result = run([], `1 + 1\n${command}\n3 + 3\n`);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, '2\n');
    assert.equal(result.stderr, '');
  }
});
