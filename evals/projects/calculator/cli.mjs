import { createInterface } from 'node:readline';
import { calculate } from './calculator.mjs';

function reportError(error) {
  const useColor = process.stderr.isTTY && process.stderr.hasColors(8)
    && process.env.NO_COLOR === undefined && process.env.NODE_DISABLE_COLORS === undefined;
  console.error(useColor ? `\x1b[31m${error.message}\x1b[39m` : error.message);
}

const arguments_ = process.argv.slice(2);
if (arguments_.length) {
  try {
    console.log(calculate(arguments_.join(' ')));
  } catch (error) {
    reportError(error);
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
      reportError(error);
    }
    if (terminal) input.prompt();
  });
  input.on('SIGINT', () => input.close());
}
