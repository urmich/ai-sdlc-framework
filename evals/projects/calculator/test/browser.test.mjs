import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeCalculator } from '../browser.mjs';

test('T-006, T-012, T-014: native form submission renders results, errors, recovery and subtraction chains', () => {
  let submit;
  const classes = new Set();
  const expression = { value: '0.1 + 0.2' };
  const feedback = {
    textContent: '',
    classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name) },
  };
  const form = { addEventListener: (name, handler) => {
    assert.equal(name, 'submit');
    submit = handler;
  } };
  const elements = { '#calculator': form, '#expression': expression, '#feedback': feedback };
  initializeCalculator({ querySelector: (selector) => elements[selector] });
  let prevented = 0;
  const event = { preventDefault: () => prevented++ };
  submit(event);
  assert.equal(prevented, 1);
  assert.equal(feedback.textContent, '0.3');
  assert.equal(classes.has('error'), false);
  expression.value = '1 / 0';
  submit(event);
  assert.equal(feedback.textContent, 'Cannot divide by zero');
  assert.equal(classes.has('error'), true);
  expression.value = '(2 + 3) * 4';
  submit(event);
  assert.equal(feedback.textContent, '20');
  assert.equal(classes.has('error'), false);
  expression.value = '<script>alert(1)</script>';
  submit(event);
  assert.match(feedback.textContent, /Unsupported character/);
  assert.equal(prevented, 4);
  for (const [input, expected] of [
    ['8 - 3 - 2', '3'], ['8 - 3 + 2', '7'], ['8 - (3 - 2)', '7'],
  ]) {
    expression.value = input;
    submit(event);
    assert.equal(feedback.textContent, expected, input);
    assert.equal(classes.has('error'), false);
  }
});
