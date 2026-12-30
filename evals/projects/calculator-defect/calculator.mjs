const precedence = { '+': 1, '-': 1, '*': 2, '/': 2, 'u+': 3, 'u-': 3 };

function finite(value) {
  if (!Number.isFinite(value)) throw new Error('Result is not a finite number');
  return value;
}

function applyOperator(values, operator) {
  if (operator === 'u+' || operator === 'u-') {
    if (values.length < 1) throw new Error('Expected a number');
    const value = values.pop();
    values.push(finite(operator === 'u-' ? -value : value));
    return;
  }
  if (values.length < 2) throw new Error('Expected a number');
  const right = values.pop();
  const left = values.pop();
  if (operator === '/' && right === 0) throw new Error('Cannot divide by zero');
  const result = operator === '+' ? left + right
    : operator === '-' ? left - right
      : operator === '*' ? left * right : left / right;
  values.push(finite(result));
}

export function evaluate(expression) {
  if (typeof expression !== 'string' || !expression.trim()) {
    throw new Error('Enter an expression');
  }
  const values = [];
  const operators = [];
  let needsOperand = true;
  let position = 0;

  while (position < expression.length) {
    const character = expression[position];
    if (/\s/.test(character)) {
      position++;
      continue;
    }
    if (/[0-9.]/.test(character)) {
      if (!needsOperand) throw new Error('Expected an operator');
      const match = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)/.exec(expression.slice(position));
      if (!match) throw new Error('Invalid number');
      values.push(finite(Number(match[0])));
      position += match[0].length;
      needsOperand = false;
      continue;
    }
    if (character === '(') {
      if (!needsOperand) throw new Error('Expected an operator before "("');
      operators.push(character);
    } else if (character === ')') {
      if (needsOperand) throw new Error('Expected a number before ")"');
      while (operators.length && operators.at(-1) !== '(') {
        applyOperator(values, operators.pop());
      }
      if (operators.pop() !== '(') throw new Error('Unmatched ")"');
      needsOperand = false;
    } else if (Object.hasOwn(precedence, character)) {
      if (needsOperand) {
        if (character !== '+' && character !== '-') throw new Error('Expected a number');
        operators.push(`u${character}`);
      } else {
        while (operators.length && operators.at(-1) !== '('
          && (character === '-' ? precedence[operators.at(-1)] > precedence[character]
            : precedence[operators.at(-1)] >= precedence[character])) {
          applyOperator(values, operators.pop());
        }
        operators.push(character);
        needsOperand = true;
      }
    } else {
      throw new Error(`Unsupported character "${character}"`);
    }
    position++;
  }
  if (needsOperand) throw new Error('Expected a number');
  while (operators.length) {
    const operator = operators.pop();
    if (operator === '(') throw new Error('Unmatched "("');
    applyOperator(values, operator);
  }
  if (values.length !== 1) throw new Error('Invalid expression');
  return values[0];
}

export function formatResult(value) {
  finite(value);
  const rounded = Number(value.toPrecision(15));
  return String(Number.isFinite(rounded) ? rounded : Number(value.toPrecision(14)));
}

export function calculate(expression) {
  return formatResult(evaluate(expression));
}
