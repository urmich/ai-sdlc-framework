import test from 'node:test';
import assert from 'node:assert/strict';
import { calculate, evaluate, formatResult } from '../calculator.mjs';

test('T-001: arithmetic respects precedence, grouping, decimals and signs', () => {
  for (const [expression, expected] of [
    ['2 + 3 * 4', '14'], ['(2 + 3) * 4', '20'],
    ['8 / 4 / 2', '1'],
    [' (2 + (3 - 1)) / 2 ', '2'], ['-1.5 + .5', '-1'],
    ['5. * 2', '10'], ['1 + -2', '-1'], ['--2', '2'],
    ['-(2 + 3) * -2', '10'], ['2 / - -2', '1'],
    ['+(-(-2))', '2'], ['1\t+\n2', '3'], ['2 * -3 + 4', '-2'],
  ]) assert.equal(calculate(expression), expected, expression);
});

test('T-010: subtraction chains evaluate left to right without changing grouping or signs', () => {
  for (const [expression, expected] of [
    ['8 - 3 - 2', '3'], ['8 - 3 + 2', '7'], ['8 + 3 - 2', '9'],
    ['8 - (3 - 2)', '7'], ['8 - 3 * 2 - 1', '1'],
    ['8 - -3 - 2', '9'], ['-8 - 3 - 2', '-13'],
  ]) assert.equal(calculate(expression), expected, expression);
});

test('T-002: malformed expressions and unsupported syntax fail clearly', () => {
  for (const expression of [
    '', ' ', '1 +', '(1 + 2', '1 + 2)', '()', '1 2', '2(3)', '(2)3',
    '1..2', '.', '*2', '2/*3', '1e2', '0xff', '[2]', 'Math.random()',
    '1; alert(1)', '**2',
  ]) assert.throws(() => calculate(expression), Error, expression);
  for (const expression of [null, undefined, 42, {}]) {
    assert.throws(() => evaluate(expression), /Enter an expression/);
  }
  const large = `1${'0'.repeat(308)}`;
  assert.throws(() => calculate(`${large} * 10`), /finite/);
  assert.throws(() => calculate(`${large}0`), /finite/);
  assert.throws(() => formatResult(Infinity), /finite/);
});

test('T-002: every zero divisor produces the exact requested error', () => {
  for (const expression of ['1 / 0', '0 / 0', '1 / -0', '2 / (3 - 3)']) {
    assert.throws(() => calculate(expression), { message: 'Cannot divide by zero' });
  }
});

test('T-003: displayed results suppress noise without losing nonzero extremes', () => {
  assert.equal(calculate('0.1 + 0.2'), '0.3');
  assert.equal(calculate('0.3 - 0.1'), '0.2');
  assert.equal(calculate('1 / 3'), '0.333333333333333');
  assert.equal(calculate('-0'), '0');
  assert.equal(calculate('0.00000000000000001'), '1e-17');
  assert.equal(formatResult(Number.MIN_VALUE), '5e-324');
  assert.equal(formatResult(Number.MAX_VALUE), '1.7976931348623e+308');
  assert.equal(formatResult(-Number.MAX_VALUE), '-1.7976931348623e+308');
});

test('T-001: deeply nested expressions do not depend on the call stack', () => {
  assert.equal(calculate(`${'('.repeat(10000)}1${')'.repeat(10000)}`), '1');
});
