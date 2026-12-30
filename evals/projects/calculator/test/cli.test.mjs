import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
function run(arguments_, input, { terminal = false, colors = true, noColor = false,
  forceColor = false } = {}) {
  const env = { ...process.env };
  for (const key of ['FORCE_COLOR', 'NO_COLOR', 'NODE_DISABLE_COLORS']) delete env[key];
  env.TERM = 'xterm';
  if (noColor) env.NO_COLOR = '1';
  if (forceColor) env.FORCE_COLOR = '1';
  const command = terminal ? ['--input-type=module', '-e', `
    import { pathToFileURL } from 'node:url';
    process.stderr.isTTY = true;
    process.stderr.hasColors = () => ${colors};
    process.argv = ${JSON.stringify([process.execPath, cli, ...arguments_])};
    await import(pathToFileURL(${JSON.stringify(cli)}).href);
  `] : [cli, ...arguments_];
  const result = spawnSync(process.execPath, command, {
    input, env, encoding: 'utf8', timeout: 5000,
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

test('T-011: one-shot and interactive CLI preserve subtraction associativity', () => {
  for (const [expression, expected] of [
    ['8 - 3 - 2', '3\n'], ['8 - 3 + 2', '7\n'], ['8 - (3 - 2)', '7\n'],
  ]) {
    const result = run([expression]);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, expected, expression);
    assert.equal(result.stderr, '');
  }
  const interactive = run([], '8 - 3 - 2\n');
  assert.equal(interactive.status, 0);
  assert.equal(interactive.stdout, '3\n');
  assert.equal(interactive.stderr, '');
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

test('T-013: color-capable terminal errors are red and reset in both CLI modes', () => {
  for (const [expression, message] of [
    ['1 / 0', 'Cannot divide by zero'], ['2 +', 'Expected a number'],
  ]) {
    const result = run([expression], undefined, { terminal: true });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, `\x1b[31m${message}\x1b[39m\n`);
  }
  const interactive = run([], '1 / 0\n2 +\n8 - 3 - 2\nquit\n', { terminal: true });
  assert.equal(interactive.status, 0);
  assert.equal(interactive.stderr,
    '\x1b[31mCannot divide by zero\x1b[39m\n\x1b[31mExpected a number\x1b[39m\n');
  assert.equal(interactive.stdout, '3\n');
});

test('T-013: piped, color-disabled and no-color terminal errors remain plain', () => {
  for (const options of [
    {}, { forceColor: true }, { terminal: true, colors: false },
    { terminal: true, noColor: true },
  ]) {
    const result = run(['1 / 0'], undefined, options);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.equal(result.stderr, 'Cannot divide by zero\n');
    const interactive = run([], '1 / 0\n8 - 3 - 2\n', options);
    assert.equal(interactive.status, 0);
    assert.equal(interactive.stderr, 'Cannot divide by zero\n');
    assert.equal(interactive.stdout, '3\n');
  }
});
