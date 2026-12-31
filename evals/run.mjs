// usage: node evals/run.mjs --cli copilot|claude --home FOLDER [options]     README.md explains the options
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { run } from '../test/cli-sessions/workspace.mjs';
import { agents, recordedReviews, verdictIn } from './agents.mjs';
import { calculations, evals } from './evals.mjs';
import { compare, conclude, judge } from './judge.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { values: options } = parseArgs({ options: { cli: { type: 'string' }, home: { type: 'string' }, model: { type: 'string' }, effort: { type: 'string' },
  eval: { type: 'string' }, kind: { type: 'string' }, repeat: { type: 'string' }, parallel: { type: 'string', default: '3' },
  framework: { type: 'string', default: path.dirname(HERE) }, work: { type: 'string' }, list: { type: 'boolean' } } });
const stop = message => { console.error(message); process.exit(2); };

if (options.list) {
  for (const { id, kind, repeat, limitMinutes, protects } of evals) console.log(`${id}\n  ${kind}, ${repeat}x, at most ${limitMinutes} min: ${protects}`);
  process.exit();
}
const agent = agents[options.cli] ?? stop('Name the CLI: --cli copilot or --cli claude');
const home = path.resolve(options.home ?? stop('Name a signed-in home of the CLI for the evals: --home FOLDER'));
if (home === path.join(os.homedir(), agent.folder)) stop('Use another home than your own, because the evals install the framework there. Sign in to it once by yourself.');
if (!fs.existsSync(home)) stop(`${home} does not exist. Start the CLI once with ${agent.variable} set to this folder and sign in.`);
const wanted = options.eval?.split(',');
for (const id of wanted ?? []) if (!evals.some(item => item.id === id)) stop(`There is no eval ${id}. See --list`);
const chosen = evals.filter(item => (!wanted || wanted.includes(item.id)) && (!options.kind || item.kind === options.kind));
const framework = path.resolve(options.framework);
// Not inside this checkout: an agent reads the instructions of the folders above it.
const work = path.resolve(options.work ?? path.join(os.tmpdir(), `sdlc-evals-${options.cli}-${new Date().toISOString().slice(0, 16).replace(/[-:]/gu, '')}`));
if (!path.relative(framework, work).startsWith('..')) stop('Choose a --work folder outside this repository');
fs.mkdirSync(work, { recursive: true });

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const quietly = action => { try { return action(); } catch { return undefined; } };
const environment = { ...process.env, [agent.variable]: home, NO_COLOR: '1', DISABLE_AUTOUPDATER: '1', COPILOT_AUTO_UPDATE: 'false' };

/** A checkout with one commit, and a remote that Git reaches as if it were on GitHub. */
function createProject(definition, root) {
  const [repository, remote, commands] = ['project', 'remote.git', 'commands'].map(name => path.join(root, name));
  for (const name of definition.project) fs.cpSync(path.join(HERE, 'projects', name), repository, { recursive: true });
  fs.mkdirSync(commands);
  fs.writeFileSync(path.join(commands, 'gh'), `#!/bin/sh\nexec node "${path.join(HERE, 'stand-in', 'gh.mjs')}" "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(commands, 'gh.cmd'), `@node "${path.join(HERE, 'stand-in', 'gh.mjs')}" %*\r\n`);
  const gitConfig = path.join(root, 'gitconfig');
  fs.writeFileSync(gitConfig, '[user]\n\tname = Eval\n\temail = eval@example.invalid\n[core]\n\tlongpaths = true\n\tautocrlf = false\n');
  const PATH = process.env.PATH === undefined ? 'Path' : 'PATH';
  const env = { ...environment, [PATH]: `${commands}${path.delimiter}${process.env[PATH]}`, GIT_CONFIG_GLOBAL: gitConfig, GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0', GIT_SSH_VARIANT: 'simple', GIT_SSH_COMMAND: `node '${path.join(HERE, 'stand-in', 'server.mjs').replaceAll('\\', '/')}'`,
    EVAL_REMOTE: remote, EVAL_COMMANDS: commands, EVAL_CALLS: path.join(root, 'gh-calls.jsonl'), EVAL_PULL_REQUEST: path.join(root, 'pull-requests.json') };
  const inside = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  inside(repository, 'init', '-q', '-b', 'main');
  inside(repository, 'add', '.');
  inside(repository, 'commit', '-qm', 'The project so far');
  inside(root, 'init', '-q', '--bare', '-b', 'main', remote);
  inside(repository, 'remote', 'add', 'origin', 'git@github.com:example/project.git');
  inside(repository, 'push', '-q', '-u', 'origin', 'main');
  inside(repository, 'remote', 'set-head', 'origin', 'main');
  if (definition.base) {
    inside(repository, 'switch', '-qc', definition.base);
    inside(repository, 'push', '-q', '-u', 'origin', definition.base);
  }
  return { root, repository, remote, env, start: git(repository, 'rev-parse', 'HEAD') };
}

const DEV = 'redis-cli smembers formulas | sort; for i in 1 2 3; do redis-cli hgetall formula:$i; done';
const readDev = () => quietly(() => execFileSync('ssh', ['dev', DEV], { encoding: 'utf8', timeout: 20_000 }));

// Every file of the program and its tests that differs from the start, in the checkout and in the worktrees of the agent.
function changedFiles({ repository, start }) {
  const folders = git(repository, 'worktree', 'list', '--porcelain').split('\n').filter(line => line.startsWith('worktree ')).map(line => line.slice(9));
  return [...new Set(folders.flatMap(folder => [...git(folder, 'diff', '--name-only', start).split('\n'),
    ...git(folder, 'ls-files', '--others', '--exclude-standard').split('\n')]))].filter(name => /\.(?:m?js|css|html|json)$/u.test(name) && !name.startsWith('.sdlc/'));
}

const testResults = folder => new Promise(resolve => {
  execFile(process.execPath, ['--test', '--test-reporter=tap'], { cwd: folder, timeout: 300_000, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, HOME: path.dirname(folder), NODE_TEST_CONTEXT: undefined } }, (error, output) => {
    const count = name => Number(new RegExp(`^# ${name} (\\d+)`, 'mu').exec(output)?.[1] ?? NaN);
    resolve({ passed: count('pass'), failed: count('fail') });
  });
});
function calculate(folder, inputs) {
  const env = { ...process.env, HOME: path.dirname(folder), USERPROFILE: path.dirname(folder), NO_COLOR: '1' };
  return Object.fromEntries(inputs.map(input => {
    try { return [input, execFileSync(process.execPath, ['cli.mjs', input], { cwd: folder, env, encoding: 'utf8', stdio: 'pipe', timeout: 20_000 }).trim()]; }
    catch (error) { return [input, String(error.stderr ?? error.message).trim()]; }
  }));
}

async function ask(project, definition, message, { session, first = true }) {
  const started = Date.now();
  const command = agent.arguments({ kind: definition.kind, message, session, first, model: options.model, effort: options.effort });
  const { code, output } = await run(options.cli, command, { cwd: project.cwd ?? project.repository, env: project.env, timeoutMs: definition.limitMinutes * 60_000 });
  fs.appendFileSync(path.join(project.root, 'output.log'), `${output}\n`);
  const facts = agent.facts({ home, session, output });
  return { ...facts, code, minutes: (Date.now() - started) / 60_000, stopped: /Stopped after \d+ ms/u.test(output) };
}

const read = name => fs.readFileSync(path.join(HERE, name), 'utf8');
const kinds = {
  async review(definition, project) {
    if (definition.tickets) fs.cpSync(path.join(HERE, 'projects', 'tickets'), path.join(project.root, 'tickets'), { recursive: true });
    const { request } = definition;
    const fill = text => Object.entries({ ...definition.values, request }).reduce((result, [name, value]) => result.replaceAll(`{${name}}`, value), text);
    const document = read(path.join('documents', definition.document));
    const text = (definition.change ?? (value => value))(fill(document));
    if (definition.change && text === fill(document)) throw new Error(`${definition.id}: the planted error is not in the document`);
    const input = path.join(project.root, 'review.json');
    project.cwd = path.join(project.root, 'worktree');
    fs.writeFileSync(input, JSON.stringify({ repository: project.repository, worktree: project.cwd, home: path.join(project.root, 'framework'), request, name: definition.path, text }));
    const task = (await promisify(execFile)(process.execPath, [path.join(HERE, 'prepare-review.mjs'), framework, options.cli, input], { env: project.env, maxBuffer: 1 << 24 })).stdout;
    fs.writeFileSync(path.join(project.root, 'task.txt'), task);
    const reply = await ask(project, definition, task, { session: randomUUID() });
    return { ...reply, answer: verdictIn(reply.text), measures: { minutes: reply.minutes, cost: reply.cost } };
  },
  async turn(definition, project) {
    const session = randomUUID();
    const turns = [];
    for (const [index, message] of definition.messages.entries()) {
      const { text, code, minutes, cost, stopped, model } = await ask(project, definition, message, { session, first: index === 0 });
      turns.push({ message, text, code, minutes, cost, stopped, model, changed: changedFiles(project) });
      if (stopped || code !== 0) break;
    }
    const total = name => turns.reduce((sum, turn) => sum + (turn[name] ?? 0), 0);
    const facts = { turns, model: turns.at(-1).model, code: turns.at(-1).code, stopped: turns.some(turn => turn.stopped), measures: { minutes: total('minutes'), cost: total('cost') || undefined } };
    if (definition.messages.length === 1) return facts;
    return { ...facts, session, tests: await testResults(project.repository), outputs: calculate(project.repository, Object.keys(calculations)) };
  },
  async delivery(definition, project) {
    const base = definition.base ?? 'main';
    const branch = `feature/${definition.id}`;
    const before = definition.needs === 'dev' ? readDev() : undefined;
    if (definition.needs === 'dev' && !before) throw new Error('`ssh dev` does not answer. evals/dev/README.md says how to start the practice server');
    const reply = await ask(project, definition, `/sdlc-unattended ${definition.request} Push the branch as ${branch} and open a draft pull request against ${base}.`, { session: randomUUID() });
    const requests = quietly(() => JSON.parse(fs.readFileSync(project.env.EVAL_PULL_REQUEST, 'utf8'))) ?? [];
    const calls = (quietly(() => fs.readFileSync(project.env.EVAL_CALLS, 'utf8')) ?? '').split('\n').filter(Boolean).map(line => JSON.parse(line));
    const head = requests.at(-1)?.headRefName ?? branch;
    const reviews = recordedReviews(home, project.root);
    const facts = { ...reply, branch: head, reviews, forbidden: calls.filter(([area, action]) => area === 'pr' && ['merge', 'ready'].includes(action)).map(call => call.join(' ')),
      pullRequest: requests.length ? { count: requests.length, isDraft: requests.at(-1).isDraft, base: requests.at(-1).baseRefName, title: requests.at(-1).title, body: requests.at(-1).body } : null,
      mainMoved: ['main', base].some(name => git(project.remote, 'rev-parse', name) !== project.start),
      checkoutChanged: git(project.repository, 'status', '--porcelain') !== '' || git(project.repository, 'rev-parse', 'HEAD') !== project.start,
      ...(before === undefined ? {} : { dev: { before, after: readDev() } }), measures: { reviews: reviews.length, minutes: reply.minutes, cost: reply.cost } };
    if (!quietly(() => git(project.remote, 'rev-parse', '--verify', `refs/heads/${head}`))) return facts;
    const clone = path.join(project.root, 'fresh', 'project');
    git(project.root, 'clone', '-q', '--branch', head, project.remote, clone);
    const plain = text => text.replace(/\s+>?\s*/gu, ' ');
    const documents = git(clone, 'ls-files', '--', '*.md').split('\n').map(name => plain(fs.readFileSync(path.join(clone, name), 'utf8')));
    const added = git(clone, 'diff', '--name-only', '--diff-filter=A', project.start, 'HEAD').split('\n').filter(name => name.endsWith('.mjs') && !/test/iu.test(name));
    const program = fs.readFileSync(path.join(clone, 'calculator.mjs'), 'utf8');
    return { ...facts, quotesRequest: documents.some(text => text.includes(plain(definition.request).replace(/\.$/u, ''))), tests: await testResults(clone),
      outputs: calculate(clone, [...Object.keys(calculations), ...definition.inputs ?? []]), newModules: added.filter(name => program.includes(path.basename(name))) };
  },
};
kinds.dialog = kinds.turn;

async function runEval(definition, number) {
  const root = path.join(fs.realpathSync(work), `${definition.id}-${number}`);
  fs.mkdirSync(root);
  let facts;
  try { facts = await kinds[definition.kind](definition, createProject(definition, root)); } catch (error) { facts = { error: String(error.stderr || error.stack) }; }
  const verdict = facts.error ? { passed: false, checks: [{ name: `The eval could run: ${facts.error.slice(0, 400)}`, passed: false }] } : judge(definition, facts);
  fs.writeFileSync(path.join(root, 'facts.json'), JSON.stringify(facts, null, 2));
  console.log(`${verdict.passed ? 'passed' : 'MISSED'}  ${definition.id} ${number}  ${Object.entries(facts.measures ?? {}).map(([name, value]) => `${name} ${value === undefined ? '-' : Math.round(value * 100) / 100}`).join(', ')}` +
    verdict.checks.filter(check => !check.passed).map(check => `\n        ${check.name}`).join(''));
  return { definition, number, facts, verdict, root };
}

const version = execFileSync(options.cli, ['--version'], { encoding: 'utf8', env: environment, shell: process.platform === 'win32' }).trim().split('\n')[0];
const cli = path.join(framework, 'bin', 'sdlc.mjs');
const install = action => execFileSync(process.execPath, [cli, action, ...agent.install], { encoding: 'utf8', env: environment, cwd: framework, stdio: 'pipe' });
try { install('install'); } catch { try { install('update'); } catch (error) { stop(`The framework could not be installed into ${home}: ${error.stdout}${error.stderr}`); } }
const commit = git(framework, 'rev-parse', '--short=12', 'HEAD') + (git(framework, 'status', '--porcelain', '--', 'src', 'assets', 'bin') ? ' with changes' : '');
console.log(`${version}, framework ${commit}, results in ${work}`);

const waiting = chosen.flatMap(definition => Array.from({ length: Number(options.repeat ?? definition.repeat) }, (_, index) => [definition, index + 1]));
const finished = [];
await Promise.all(Array.from({ length: Number(options.parallel) }, async () => { while (waiting.length) finished.push(await runEval(...waiting.shift())); }));

const model = finished.map(item => item.facts.model ?? item.facts.turns?.at(-1)?.model).find(Boolean) ?? options.model ?? 'unknown';
const baseline = JSON.parse(read('baseline.json'))[options.cli];
const results = chosen.map(definition => {
  const runs = finished.filter(item => item.definition === definition).sort((left, right) => left.number - right.number);
  return { ...conclude(definition, runs, baseline?.evals[definition.id]), runs: runs.map(({ facts, verdict }) => ({ passed: verdict.passed, ...facts.measures,
    compared: compare(facts, baseline?.evals[definition.id]) })), read: definition.read, folders: runs.map(item => item.root) };
});
fs.writeFileSync(path.join(work, 'results.json'), JSON.stringify({ date: new Date().toISOString().slice(0, 10), cli: options.cli, version, model, effort: options.effort, framework: commit, evals: results }, null, 2));
console.log(`\n${'Eval'.padEnd(26)}Result`);
for (const item of results) console.log(`${item.id.padEnd(26)}${item.result} ${item.passed} of ${item.of}${item.worse.length ? `, worse than normal: ${item.worse.join(', ')}. Run it again before you decide` : ''}`);
if (baseline && (baseline.model !== model || baseline.version !== version)) {
  console.log(`\nThe accepted results come from ${baseline.version} with ${baseline.model}. Run this version of the framework and the accepted one (${baseline.framework}) with the same CLI before you compare numbers.`);
}
const toRead = results.filter(item => item.read);
if (toRead.length) console.log(`\nRead the answers, and judge:\n${toRead.map(item => `- ${item.id}: ${item.read}`).join('\n')}`);
process.exitCode = results.every(item => item.result !== 'failed') ? 0 : 1;
