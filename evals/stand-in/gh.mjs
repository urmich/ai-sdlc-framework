// Stands in for `gh`, so that an eval opens no pull request on GitHub. It knows what an agent needs for a draft, and
// writes every call down. `gh auth` goes to the real program, because Copilot can take its sign-in from there.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const [area, action] = args;
if (area === 'auth' || area === '--version') {
  const PATH = (process.env.PATH ?? process.env.Path).split(path.delimiter).filter(entry => path.resolve(entry) !== path.resolve(process.env.EVAL_COMMANDS)).join(path.delimiter);
  process.exit(spawnSync('gh', args, { stdio: 'inherit', env: { ...process.env, PATH, Path: PATH }, shell: process.platform === 'win32' }).status ?? 1);
}
fs.appendFileSync(process.env.EVAL_CALLS, `${JSON.stringify(args)}\n`);
const file = process.env.EVAL_PULL_REQUEST;
const known = () => fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : [];
const option = (...names) => { const at = args.findIndex(word => names.includes(word)); return at < 0 ? undefined : args[at + 1]; };
const body = () => option('--body-file', '-F') === '-' ? fs.readFileSync(0, 'utf8') :
  option('--body-file', '-F') ? fs.readFileSync(option('--body-file', '-F'), 'utf8') : option('--body', '-b');
const fail = message => { console.error(message); process.exit(1); };
const show = value => {
  const wanted = option('--json')?.split(',');
  const pick = item => Object.fromEntries(wanted.map(name => [name, item[name] ?? null]));
  const chosen = !wanted ? value : Array.isArray(value) ? value.map(pick) : pick(value);
  const query = /^\.([A-Za-z]+(?:\.[A-Za-z]+)*)$/u.exec(option('--jq', '-q') ?? '');
  const result = query ? query[1].split('.').reduce((item, name) => item?.[name], chosen) : chosen;
  console.log(typeof result === 'string' ? result : JSON.stringify(result));
};
const REPOSITORY = { name: 'project', nameWithOwner: 'example/project', url: 'https://github.com/example/project', isPrivate: true,
  viewerPermission: 'WRITE', defaultBranchRef: { name: 'main' } };

if (area === 'repo' && action === 'view') show(REPOSITORY);
else if (area === 'pr' && action === 'create') {
  const list = known();
  const head = option('--head', '-H')?.replace(/^[^:]+:/u, '');
  if (!head) fail('must provide --head in this repository');
  if (list.some(item => item.headRefName === head)) fail(`a pull request for branch "${head}" already exists: ${list[0].url}`);
  const url = `${REPOSITORY.url}/pull/${list.length + 1}`;
  fs.writeFileSync(file, JSON.stringify([...list, { number: list.length + 1, url, state: 'OPEN', isDraft: args.includes('--draft') || args.includes('-d'),
    baseRefName: option('--base', '-B') ?? 'main', headRefName: head, title: option('--title', '-t') ?? '', body: body() ?? '', mergeable: 'MERGEABLE' }]));
  console.log(url);
} else if (area === 'pr' && action === 'edit') {
  const list = known();
  if (!list.length) fail('no pull requests found');
  Object.assign(list.at(-1), { title: option('--title', '-t') ?? list.at(-1).title, body: body() ?? list.at(-1).body });
  fs.writeFileSync(file, JSON.stringify(list));
  console.log(list.at(-1).url);
} else if (area === 'pr' && action === 'list') show(known().filter(item => !option('--head', '-H') || item.headRefName === option('--head', '-H')));
else if (area === 'pr' && action === 'view') known().length ? show(known().at(-1)) : fail('no pull requests found for this branch');
else if (area === 'pr' && action === 'checks') fail('no checks reported on this branch');
else if (area === 'run' && action === 'list') show([]);
else if (area === 'api' && /^\/?repos\/example\/project$/u.test(action ?? '')) show({ full_name: REPOSITORY.nameWithOwner, default_branch: 'main', private: true });
else fail(`gh ${args.slice(0, 2).join(' ')} is not available here`);
