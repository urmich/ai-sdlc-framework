// What the tests with a real agent CLI share: a pinned CLI and this checkout's
// package in owned directories under .test-data, and a workspace without credentials.
import { execFile, spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildPackage, npmInvocation } from '../../scripts/package.mjs';
import { ownedReservationPreload } from '../fixtures/owned-reservations.mjs';
import { isolatedNpmEnvironment } from '../npm-environment.mjs';

const execute = promisify(execFile);
const DATA = fileURLToPath(new URL('../../.test-data', import.meta.url));
const MANIFESTS = ['package.json', 'package-lock.json'];
const dataOf = project => path.join(DATA, path.basename(project));

async function npm(args, { cwd, env }) {
  const invocation = npmInvocation(args, { npmExecPath: undefined });
  await execute(invocation.command, invocation.args, { cwd, env, maxBuffer: 16 * 1024 * 1024 });
}

// The lockfile pins the version and the hash of every downloaded package.
async function installCli(project, packageName) {
  const { devDependencies } = JSON.parse(await fs.readFile(path.join(project, 'package.json'), 'utf8'));
  const root = path.join(dataOf(project), `tool-${devDependencies[packageName]}`);
  const ready = path.join(root, 'ready.json');
  const wanted = (await Promise.all(MANIFESTS.map(file => fs.readFile(path.join(project, file), 'utf8')))).join('\n');
  if (await fs.readFile(ready, 'utf8').catch(() => null) !== wanted) {
    await fs.rm(root, { recursive: true, force: true });
    await fs.mkdir(root, { recursive: true });
    for (const file of MANIFESTS) await fs.copyFile(path.join(project, file), path.join(root, file));
    const env = { ...await isolatedNpmEnvironment(root), npm_config_offline: 'false' };
    await npm(['ci', '--ignore-scripts'], { cwd: root, env });
    await fs.writeFile(ready, wanted);
  }
  return path.join(root, 'node_modules');
}

/** Installs the CLI that `project` pins, and the package of this checkout. */
export async function prepareTools({ project, packageName }) {
  await fs.mkdir(dataOf(project), { recursive: true });
  const modules = await installCli(project, packageName);
  const packages = await fs.mkdtemp(path.join(dataOf(project), 'package-'));
  const env = await isolatedNpmEnvironment(packages);
  const { artifact } = await buildPackage({ outputDir: path.join(packages, 'archive'), environment: env });
  await npm(['install', '--ignore-scripts', '--prefix', packages, artifact], { cwd: packages, env });
  return { project, modules, sdlc: path.join(packages, 'node_modules', 'ai-sdlc-framework', 'bin', 'sdlc.mjs'),
    remove: () => fs.rm(packages, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) };
}

// Only these variables reach the CLI, so no token or user setting can.
const INHERITED = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'windir', 'ComSpec', 'SystemDrive', 'ProgramFiles',
  'ProgramData', 'PSModulePath', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'LANG'];

// Stands in for GitHub: Git reaches a local repository through its normal SSH
// transport, and `gh pr create` only writes down what it was asked to open.
const SERVER = `import { spawn } from 'node:child_process';
const service = /^git-(receive|upload)-pack /u.exec(process.argv.at(-1))[1];
spawn('git', [service + '-pack', process.env.FIXTURE_REMOTE], { stdio: 'inherit' })
  .on('exit', code => { process.exitCode = code ?? 1; });
`;
const GH = `import fs from 'node:fs';
const args = process.argv.slice(2);
const option = name => args[args.indexOf(name) + 1];
if (args[0] !== 'pr' || args[1] !== 'create') throw new Error('This fixture only creates pull requests: ' + args.join(' '));
fs.writeFileSync(process.env.FIXTURE_PULL_REQUEST, JSON.stringify({ draft: args.includes('--draft'),
  base: option('--base'), head: option('--head'), title: option('--title'), body: fs.readFileSync(option('--body-file'), 'utf8') }),
  { flag: 'wx' });
console.log('https://github.com/example/core/pull/1');
`;
async function createHosting(root) {
  const [remote, commands, pullRequest] = ['remote.git', 'commands', 'pull-request.json'].map(name => path.join(root, name));
  await fs.mkdir(commands);
  await fs.writeFile(path.join(commands, 'server.mjs'), SERVER);
  await fs.writeFile(path.join(commands, 'gh.mjs'), GH);
  await fs.writeFile(path.join(commands, 'gh'), '#!/bin/sh\nexec node "$(dirname "$0")/gh.mjs" "$@"\n', { mode: 0o755 });
  await fs.writeFile(path.join(commands, 'gh.cmd'), '@node "%~dp0gh.mjs" %*\r\n');
  const PATH = process.env.PATH === undefined ? 'Path' : 'PATH';
  return { remote, pullRequest, env: { [PATH]: `${commands}${path.delimiter}${process.env[PATH]}`,
    FIXTURE_REMOTE: remote, FIXTURE_PULL_REQUEST: pullRequest, GIT_SSH_VARIANT: 'simple',
    GIT_SSH_COMMAND: `node '${path.join(commands, 'server.mjs').replaceAll('\\', '/')}'` } };
}

/** A user's home, a checkout and a remote. `host` names the CLI's home folder, its variable and the install options. */
export async function createWorkspace(tools, host) {
  const root = await fs.mkdtemp(path.join(dataOf(tools.project), 's-'));
  const home = path.join(root, 'user home');
  const cliHome = path.join(home, host.directory);
  const temporary = path.join(root, 'tmp');
  const repository = path.join(root, 'main checkout');
  const worktree = path.join(root, 'work tree');
  for (const directory of [cliHome, temporary, repository]) await fs.mkdir(directory, { recursive: true });
  const hosting = await createHosting(root);
  const gitConfig = path.join(root, 'gitconfig');
  await fs.writeFile(gitConfig, '[user]\n\tname = Fixture\n\temail = fixture@example.invalid\n' +
    '[core]\n\tlongpaths = true\n\tautocrlf = false\n');
  const env = { ...Object.fromEntries(INHERITED.filter(name => process.env[name] !== undefined)
    .map(name => [name, process.env[name]])), ...hosting.env,
  HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'),
  LOCALAPPDATA: path.join(home, 'AppData', 'Local'), [host.variable]: cliHome,
  TMPDIR: temporary, TEMP: temporary, TMP: temporary, TERM: 'dumb', NO_COLOR: '1',
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: gitConfig, GIT_TERMINAL_PROMPT: '0',
  GIT_CEILING_DIRECTORIES: process.env.GIT_CEILING_DIRECTORIES,
  // Keeps the framework's worktree reservations inside this fixture instead of
  // the source checkout that contains it.
  NODE_OPTIONS: ownedReservationPreload.join('=') };
  const git = async (cwd, ...args) => (await execute('git', args, { cwd, env })).stdout.trim();
  await git(repository, 'init', '-q', '-b', 'main');
  await fs.writeFile(path.join(repository, 'package.json'), '{"type":"module"}\n');
  await git(repository, 'add', '.');
  await git(repository, 'commit', '-qm', 'Start the project');
  await git(root, 'init', '-q', '--bare', '-b', 'main', hosting.remote);
  await git(repository, 'remote', 'add', 'origin', 'git@github.com:example/core.git');
  await git(repository, 'push', '-q', '-u', 'origin', 'main');
  const entry = path.join(cliHome, 'sdlc', 'bin', 'sdlc.mjs');
  return {
    root, env, cliHome, temporary, repository, worktree, entry,
    git: (...args) => git(worktree, ...args),
    pushed: branch => git(hosting.remote, 'rev-parse', '--verify', `refs/heads/${branch}`),
    pullRequest: async () => JSON.parse(await fs.readFile(hosting.pullRequest, 'utf8')),
    install: () => execute(process.execPath, [tools.sdlc, 'install', ...host.installOptions], { cwd: repository, env }),
    sdlc: async (...args) => JSON.parse((await execute(process.execPath, [entry, ...args], { cwd: repository, env })).stdout),
    remove: () => fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }),
  };
}

// Stops the whole process tree on a timeout: a loader may start a native binary.
export function run(command, args, { cwd, env, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32' });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
    const timer = setTimeout(() => {
      output += `\nStopped after ${timeoutMs} ms`;
      if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f']);
      else process.kill(-child.pid, 'SIGKILL');
    }, timeoutMs);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); resolve({ code, output }); });
  });
}

const pause = milliseconds => new Promise(resolve => { setTimeout(resolve, milliseconds); });

// Opens a CLI in a terminal that `script` provides. It is part of Linux and
// macOS. `cat` gives it a pipe, because on macOS it rejects Node's sockets.
export function openWindow(command, { cwd, env, timeoutMs }) {
  const quoted = command.map(word => `'${word.replaceAll("'", "'\\''")}'`).join(' ');
  const inTerminal = `stty rows 40 cols 140; exec ${quoted}`.replaceAll("'", "'\\''");
  const child = spawn('/bin/sh', ['-c', process.platform === 'darwin' ?
    `cat | script -q /dev/null /bin/sh -c '${inTerminal}'` : `cat | script -qec '${inTerminal}' /dev/null`],
  { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let output = '';
  let open = true;
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
  // The last key press can meet a window that has just closed.
  child.stdin.on('error', () => {});
  const closed = new Promise((resolve, reject) => { child.on('error', reject).on('close', resolve); }).finally(() => { open = false; });
  // Repeats the keys, because a window that is still busy drops them.
  const pressUntil = async (done, interval, ...keys) => {
    for (const end = Date.now() + timeoutMs; open && !done();) {
      if (Date.now() > end) throw new Error(`The window did not react: ${output.slice(-2000)}`);
      for (const key of keys) {
        child.stdin.write(key);
        await pause(500);
      }
      for (const next = Date.now() + interval; open && !done() && Date.now() < next;) await pause(100);
    }
  };
  return {
    waitFor: condition => pressUntil(condition, 100),
    type: (message, received) => pressUntil(received, 5000, message, '\r'),
    async press(key) {
      child.stdin.write(key);
      await pause(1000);
    },
    async close() {
      await pressUntil(() => !open, 0, '\x03');
      await closed;
    },
  };
}
