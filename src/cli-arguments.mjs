import { requireThat } from './core.mjs';

export function parseArguments(argv) {
  const flags = {}, words = [];
  const valued = new Set(['home', 'cwd', 'session', 'work-item', 'repository', 'token', 'operation', 'commit', 'input-file', 'input-json', 'evidence-file', 'source-root', 'offset', 'limit', 'finding', 'scope', 'role']);
  const boolean = new Set(['json', 'human', 'help', 'adopt', 'purge', 'purge-existing', 'delegated']);
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (!argument.startsWith('--')) { words.push(argument); continue; }
    const name = argument.slice(2);
    requireThat(!Object.hasOwn(flags, name), 'INPUT', `Duplicate option --${name}`);
    if (boolean.has(name)) flags[name] = true;
    else {
      requireThat(valued.has(name) && argv[index + 1] && !argv[index + 1].startsWith('--'), 'INPUT', `Unknown option or missing value: --${name}`);
      flags[name] = argv[++index];
    }
  }
  return { flags, words };
}

export function validateReviewOptions({ flags, words: [command, subcommand] }) {
  requireThat(!flags.delegated || command === 'decision', 'INPUT',
    '--delegated is supported only with decision');
  requireThat((flags.scope === undefined && flags.role === undefined) || command === 'doc-review', 'INPUT',
    '--scope and --role are supported only with doc-review');
  requireThat(flags['input-json'] === undefined || (flags['input-file'] === undefined &&
    ((['doc-review', 'candidate-review'].includes(command) && ['prepare', 'finalize'].includes(subcommand)) ||
      (command === 'decision' && flags.delegated && ['prepare', 'apply'].includes(subcommand)))),
  'INPUT', '--input-json is exclusive to automatic review and delegated decision inputs and cannot be combined with --input-file');
}
