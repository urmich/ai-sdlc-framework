import { createInterface } from 'node:readline';
import { calculate } from './calculator.mjs';

const arguments_ = process.argv.slice(2);
if (arguments_.length) {
  try {
    console.log(calculate(arguments_.join(' ')));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
} else {
  const terminal = Boolean(process.stdin.isTTY && process.stdout.isTTY);
  const input = createInterface({ input: process.stdin, output: process.stdout, terminal });
  let closed = false;
  input.on('close', () => { closed = true; });
  if (terminal) {
    console.log('Calculator. Type exit or quit to finish.');
    input.setPrompt('> ');
    input.prompt();
  }
  input.on('line', (line) => {
    if (closed) return;
    if (['exit', 'quit'].includes(line.trim().toLowerCase())) {
      input.close();
      return;
    }
    try {
      console.log(calculate(line));
    } catch (error) {
      console.error(error.message);
    }
    if (terminal) input.prompt();
  });
  input.on('SIGINT', () => input.close());
}
