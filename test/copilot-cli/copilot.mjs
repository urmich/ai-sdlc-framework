// Installs the pinned Copilot CLI and this checkout's package into owned
// directories under .test-data, and runs Copilot there without credentials.
import { execFile, spawn } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildPackage, npmInvocation } from '../../scripts/package.mjs';
import { ownedReservationPreload } from '../fixtures/owned-reservations.mjs';
import { isolatedNpmEnvironment } from '../npm-environment.mjs';

const execute = promisify(execFile);
const PROJECT = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(PROJECT, '../../.test-data/copilot-cli');
const MANIFESTS = ['package.json', 'package-lock.json'];
export const copilotVersion = JSON.parse(await fs.readFile(path.join(PROJECT, 'package.json'), 'utf8'))
  .devDependencies['@github/copilot'];

async function npm(args, { cwd, env }) {
  const invocation = npmInvocation(args, { npmExecPath: undefined });
  await execute(invocation.command, invocation.args, { cwd, env, maxBuffer: 16 * 1024 * 1024 });
}

// The lockfile pins the version and the hash of every downloaded package.
async function installCopilot() {
  const root = path.join(ROOT, `tool-${copilotVersion}`);
  const loader = path.join(root, 'node_modules', '@github', 'copilot', 'npm-loader.js');
  const ready = path.join(root, 'ready.json');
  const wanted = (await Promise.all(MANIFESTS.map(file => fs.readFile(path.join(PROJECT, file), 'utf8')))).join('\n');
  if (await fs.readFile(ready, 'utf8').catch(() => null) !== wanted) {
    await fs.rm(root, { recursive: true, force: true });
    await fs.mkdir(root, { recursive: true });
    for (const file of MANIFESTS) await fs.copyFile(path.join(PROJECT, file), path.join(root, file));
    const env = { ...await isolatedNpmEnvironment(root), npm_config_offline: 'false' };
    await npm(['ci', '--ignore-scripts'], { cwd: root, env });
    await fs.writeFile(ready, wanted);
  }
  return loader;
}

export async function prepareTools() {
  await fs.mkdir(ROOT, { recursive: true });
  const loader = await installCopilot();
  const packages = await fs.mkdtemp(path.join(ROOT, 'package-'));
  const env = await isolatedNpmEnvironment(packages);
  const { artifact } = await buildPackage({ outputDir: path.join(packages, 'archive'), environment: env });
  await npm(['install', '--ignore-scripts', '--prefix', packages, artifact], { cwd: packages, env });
  return { loader, sdlc: path.join(packages, 'node_modules', 'ai-sdlc-framework', 'bin', 'sdlc.mjs'),
    remove: () => fs.rm(packages, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) };
}

// Only these variables reach Copilot, so no token or user setting can.
const INHERITED = ['PATH', 'Path', 'PATHEXT', 'SystemRoot', 'windir', 'ComSpec', 'SystemDrive', 'ProgramFiles',
  'ProgramData', 'PSModulePath', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'LANG'];

export async function createWorkspace(tools) {
  const root = await fs.mkdtemp(path.join(ROOT, 's-'));
  const home = path.join(root, 'user home');
  const copilotHome = path.join(home, '.copilot');
  const temporary = path.join(root, 'tmp');
  const repository = path.join(root, 'main checkout');
  const worktree = path.join(root, 'work tree');
  for (const directory of [copilotHome, temporary, repository]) await fs.mkdir(directory, { recursive: true });
  const gitConfig = path.join(root, 'gitconfig');
  await fs.writeFile(gitConfig, '[user]\n\tname = Fixture\n\temail = fixture@example.invalid\n' +
    '[core]\n\tlongpaths = true\n\tautocrlf = false\n');
  const env = { ...Object.fromEntries(INHERITED.filter(name => process.env[name] !== undefined)
    .map(name => [name, process.env[name]])),
  HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'AppData', 'Roaming'),
  LOCALAPPDATA: path.join(home, 'AppData', 'Local'), COPILOT_HOME: copilotHome,
  TMPDIR: temporary, TEMP: temporary, TMP: temporary, TERM: 'dumb', NO_COLOR: '1',
  GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: gitConfig, GIT_TERMINAL_PROMPT: '0',
  GIT_CEILING_DIRECTORIES: process.env.GIT_CEILING_DIRECTORIES,
  // Keeps the framework's worktree reservations inside this fixture instead of
  // the source checkout that contains it.
  NODE_OPTIONS: ownedReservationPreload.join('=') };
  const git = async (cwd, ...args) => (await execute('git', args, { cwd, env })).stdout.trim();
  await git(repository, 'init', '-q', '-b', 'main');
  await fs.mkdir(path.join(repository, '.sdlc'));
  await fs.writeFile(path.join(repository, '.sdlc', 'config.json'),
    '{"schemaVersion":1,"defaultBranch":"refs/heads/main"}\n');
  await fs.writeFile(path.join(repository, 'package.json'), '{"type":"module"}\n');
  await git(repository, 'add', '.');
  await git(repository, 'commit', '-qm', 'Start the project');
  await git(repository, 'remote', 'add', 'origin', 'https://example.invalid/repository.git');
  await git(repository, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  await git(repository, 'worktree', 'add', '-qb', 'feature/core', worktree);
  // Not every Copilot version creates the missing parent folders of a new file.
  for (const directory of ['docs', 'test']) await fs.mkdir(path.join(worktree, directory));
  const sdlc = async (entry, ...args) => JSON.parse((await execute(process.execPath, [entry, ...args], { cwd: worktree, env })).stdout);
  return {
    root, copilotHome, worktree, entry: path.join(copilotHome, 'sdlc', 'bin', 'sdlc.mjs'),
    git: (...args) => git(worktree, ...args),
    install: () => execute(process.execPath, [tools.sdlc, 'install'], { cwd: worktree, env }),
    doctor: () => sdlc(path.join(copilotHome, 'sdlc', 'bin', 'sdlc.mjs'), 'doctor'),
    remove: () => fs.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }),
    // What Copilot logged about running the framework's hooks.
    async hookLog() {
      const logs = path.join(root, 'logs');
      const files = await fs.readdir(logs).catch(() => []);
      const lines = (await Promise.all(files.map(file => fs.readFile(path.join(logs, file), 'utf8')))).join('\n').split('\n');
      return lines.filter(line => /^\d{4}-.*hook/iu.test(line) && !/ \[rust:(?:events_engine|copilot_sdk)::/u.test(line))
        .map(line => line.length > 600 ? `${line.slice(0, 200)} ... ${line.slice(-400)}` : line);
    },
    // The options are those of docs/usage/unattended.md.
    copilot({ modelUrl, prompt, unattended, timeoutMs }) {
      const options = ['-C', worktree, '--autopilot', '--max-autopilot-continues', '3', '--no-ask-user',
        '--allow-all-tools', '--add-dir', path.join(copilotHome, 'sdlc'), '--max-ai-credits', '500',
        '--log-level', 'debug', '--log-dir', path.join(root, 'logs'), '-p', prompt];
      return run(process.execPath, [tools.loader, ...options], { cwd: root, timeoutMs, env: { ...env,
        COPILOT_OFFLINE: 'true', COPILOT_PROVIDER_BASE_URL: modelUrl, COPILOT_MODEL: 'scripted',
        COPILOT_PROVIDER_MAX_PROMPT_TOKENS: '120000', COPILOT_PROVIDER_MAX_OUTPUT_TOKENS: '8000',
        ...(unattended ? { SDLC_AUTO_DOC_REVIEW: '1' } : {}) } });
    },
  };
}

// Stops the whole process tree on a timeout: the npm loader starts a native binary.
function run(command, args, { cwd, env, timeoutMs }) {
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
