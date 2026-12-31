import { calculate } from './calculator.mjs';

export function initializeCalculator(document) {
  const form = document.querySelector('#calculator');
  const expression = document.querySelector('#expression');
  const feedback = document.querySelector('#feedback');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    try {
      feedback.textContent = calculate(expression.value);
      feedback.classList.remove('error');
    } catch (error) {
      feedback.textContent = error.message;
      feedback.classList.add('error');
    }
  });
}

if (typeof document !== 'undefined') initializeCalculator(document);
