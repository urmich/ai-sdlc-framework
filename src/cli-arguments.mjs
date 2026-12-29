import { requireThat } from './core.mjs';

export function parseArguments(argv) {
  const flags = {}, words = [];
  const valued = new Set(['host', 'home', 'cwd', 'session', 'work-item', 'repository', 'token', 'operation', 'commit', 'input-file', 'input-json', 'evidence-file', 'source-root', 'offset', 'limit', 'finding', 'scope', 'role', 'artifact', 'timeout-minutes', 'kind', 'command', 'results']);
  const boolean = new Set(['json', 'human', 'help', 'adopt', 'purge', 'purge-existing', 'delegated']);
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (!argument.startsWith('--')) { words.push(argument); continue; }
    const name = argument.slice(2);
    if (name === 'test' && argv[index + 1] && !argv[index + 1].startsWith('--')) {
      (flags.test ??= []).push(argv[++index]);
      continue;
    }
    requireThat(!Object.hasOwn(flags, name), 'INPUT', `Duplicate option --${name}`);
    if (boolean.has(name)) flags[name] = true;
    else {
      requireThat(valued.has(name) && argv[index + 1] && !argv[index + 1].startsWith('--'), 'INPUT', `Unknown option or missing value: --${name}`);
      flags[name] = argv[++index];
    }
  }
  return { flags, words };
}

// These read no JSON, or a file that is too long for an argument, or are called by the agent CLI.
const WITHOUT_INLINE_JSON = ['doctor', 'install', 'update', 'uninstall', 'status', 'resume', 'check', 'prune', 'handoff',
  'coverage', 'readiness', 'gate', 'hook'];
export function validateCommandOptions({ flags, words: [command, subcommand] }) {
  requireThat(command === 'test' || ['test', 'kind', 'command', 'results', 'artifact', 'timeout-minutes'].every(name => flags[name] === undefined),
    'INPUT', '--test, --kind, --command, --results, --artifact and --timeout-minutes are supported only with test');
  requireThat(!flags.delegated || command === 'decision', 'INPUT',
    '--delegated is supported only with decision');
  requireThat((flags.scope === undefined && flags.role === undefined) || command === 'doc-review', 'INPUT',
    '--scope and --role are supported only with doc-review');
  requireThat(flags['input-json'] === undefined || (flags['input-file'] === undefined && !WITHOUT_INLINE_JSON.includes(command) &&
    !(['doc-review', 'candidate-review'].includes(command) && !['prepare', 'finalize'].includes(subcommand)) &&
    !(command === 'decision' && !(flags.delegated && ['prepare', 'apply'].includes(subcommand)))),
  'INPUT', '--input-json works only for a command that reads JSON, not for a decision of the user, and not together with --input-file');
}
