export const validationDeclarations = {
  "schemaVersion": 1,
  "applicability": [
    {"options": "{skip:!enabled}", "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"], "owner": "maintainer", "reason": "All native validation jobs provision the pinned real Go compiler; missing SDLC_GO is not an allowed required-job skip.", "prerequisites": ["Go 1.27.1", "SDLC_GO selects the native compiler", "GOTOOLCHAIN=local", "Owned Go caches"]}
  ],
  "surfaces": [
    {"coverage": "process", "paths": ["packaging/winget/build-launcher.mjs", "cmd/sdlc-launcher/main.go", "cmd/sdlc-launcher/integrity.go"]}
  ]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { finished } from 'node:stream/promises';
import { buildLauncher, launcherBuildEnvironment, TOOLCHAIN } from '../packaging/winget/build-launcher.mjs';
import { writePayloadFixture } from './winget-payload-fixture.mjs';

const execute = promisify(execFile);
const goCommand = process.env.SDLC_GO || 'go';
const enabled = !!process.env.SDLC_GO || process.platform === 'win32';

async function runFixtureCommand(command, args, options, input) {
  let child;
  const completed = new Promise(resolve => {
    child = execFile(command, args, options, (error, stdout, stderr) =>
      resolve({ error, stdout, stderr }));
  });
  const written = finished(child.stdin, { readable: false, cleanup: true });
  child.stdin.end(input);
  const [result, stream] = await Promise.allSettled([completed, written]);
  if (result.status === 'rejected') throw result.reason;
  const inputError = stream.status === 'rejected' ? stream.reason : null;
  if (inputError && !result.value.error) throw inputError;
  return { ...result.value, inputError };
}

test('T-PRD018 launcher fixture input failures preserve the actual child exit without unhandled stream errors', async () => {
  const input = Buffer.alloc(1024 * 1024, 'x');
  const closeInput = code => ['--input-type=module', '--eval',
    `import {closeSync} from 'node:fs';closeSync(0);process.stderr.write('owned early rejection\\n');process.exitCode=${code};`];
  const failed = await runFixtureCommand(process.execPath, closeInput(37), {}, input);
  assert.equal(failed.error.code, 37);
  assert.equal(failed.stderr, 'owned early rejection\n');
  assert.ok(['EPIPE', 'EOF'].includes(failed.inputError?.code));
  await assert.rejects(runFixtureCommand(process.execPath, closeInput(0), {}, input),
    error => ['EPIPE', 'EOF'].includes(error.code));
  const passed = await runFixtureCommand(process.execPath, ['--eval',
    "let bytes=0;process.stdin.on('data',chunk=>{bytes+=chunk.length;});process.stdin.on('end',()=>process.stdout.write(String(bytes)));"],
  {}, input);
  assert.ifError(passed.error);
  assert.equal(passed.stdout, String(input.length));
  assert.equal(passed.inputError, null);
});

test('T-51 native Go launcher preserves paths, streams, arguments, working directory and child exit code', { skip: !enabled }, async t => {
  const root = path.resolve('.test-data', `winget native with spaces ${randomUUID()}`);
  await fs.mkdir(root, { recursive: true });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const env = { ...launcherBuildEnvironment(process.env), GOOS: process.platform === 'win32' ? 'windows' : process.platform,
    GOARCH: process.arch === 'x64' ? 'amd64' : process.arch,
    GOTMPDIR: root, TMPDIR: root, TEMP: root, TMP: root, GOCACHE: path.join(root, 'cache') };
  const { stdout: version } = await execute(goCommand, ['version'], { env });
  assert.equal(version.trim().split(/\s+/u)[2], TOOLCHAIN.goVersion);
  const archiveRoot = path.join(root, 'archive with spaces');
  const entry = path.join(archiveRoot, 'package', 'bin', 'sdlc.mjs');
  const launcher = path.join(archiveRoot, 'bin', 'sdlc.exe');
  await fs.mkdir(path.dirname(entry), { recursive: true });
  await fs.mkdir(path.dirname(launcher), { recursive: true });
  await execute(goCommand, ['build', ...TOOLCHAIN.flags, '-o', launcher, '.'],
    { cwd: path.resolve('cmd/sdlc-launcher'), env, timeout: 180_000 });
  await writePayloadFixture(archiveRoot, `import * as fs from 'node:fs';
fs.writeFileSync(process.env.COPILOT_HOME + '/invoked', 'CLI invoked');
process.stdout.write(JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(),
  node: process.execPath, options: process.env.NODE_OPTIONS ?? null,
  home: process.env.COPILOT_HOME, stdin: fs.readFileSync(0, 'utf8') }));
process.stderr.write('child stderr');
process.exit(Number(process.env.SDLC_TEST_EXIT ?? 0));
`);
  const nodeDirectory = path.join(root, 'node with spaces');
  const home = path.join(root, 'isolated Copilot home');
  const cwd = path.join(root, 'unrelated working directory');
  for (const directory of [nodeDirectory, home, cwd]) await fs.mkdir(directory);
  const node = path.join(nodeDirectory, process.platform === 'win32' ? 'node.exe' : 'node');
  if (process.platform === 'win32') await fs.copyFile(process.execPath, node);
  else await fs.symlink(process.execPath, node);
  const runtimeEnv = { ...process.env, PATH: nodeDirectory, PATHEXT: '.EXE;.CMD',
    COPILOT_HOME: home, NODE_OPTIONS: '--import=missing-preload.mjs', NODE_PATH: 'untrusted-preload' };
  delete runtimeEnv.SDLC_NODE;
  const args = ['install', '--home', 'path with spaces', '& echo SHOULD_NOT_RUN', '"quoted"', '', 'unicode-λ', '--purge-existing'];
  const run = command => runFixtureCommand(command, args, { cwd, env: runtimeEnv }, 'forwarded stdin');
  const result = await run(launcher);
  assert.ifError(result.error);
  const output = JSON.parse(result.stdout);
  assert.deepEqual(output.args, args);
  assert.equal(output.cwd, cwd);
  assert.equal(output.home, home);
  assert.equal(output.options, null);
  assert.equal(output.stdin, 'forwarded stdin');
  assert.equal(result.stderr, 'child stderr');
  assert.equal(await fs.readFile(path.join(home, 'invoked'), 'utf8'), 'CLI invoked');
  runtimeEnv.SDLC_TEST_EXIT = '37';
  const failure = await run(launcher);
  assert.equal(failure.error.code, 37);
  assert.equal(failure.stderr, 'child stderr');
  delete runtimeEnv.SDLC_TEST_EXIT;
  const alias = path.join(root, 'Microsoft', 'WinGet', 'Links', 'sdlc.exe');
  await fs.mkdir(path.dirname(alias), { recursive: true });
  try {
    await fs.symlink(launcher, alias);
    const linked = await run(alias);
    assert.ifError(linked.error);
    assert.deepEqual(JSON.parse(linked.stdout).args, args);
  } catch (error) {
    if (process.platform !== 'win32' || error.code !== 'EPERM') throw error;
    t.diagnostic('Native Links symlink fixture unavailable; real winget install remains mandatory');
  }
  await fs.unlink(path.join(home, 'invoked'));
  for (const host of [['--host', 'claude'], ['--host=claude']]) {
    const foreign = await runFixtureCommand(launcher, ['install', ...host],
      { cwd, env: { ...runtimeEnv, PATH: '' } }, '');
    assert.equal(foreign.error.code, 1);
    assert.match(foreign.stderr, /supports GitHub Copilot CLI only/u);
    await assert.rejects(fs.lstat(path.join(home, 'invoked')), { code: 'ENOENT' });
  }
  runtimeEnv.PATH = cwd;
  const missing = await run(launcher);
  assert.equal(missing.error.code, 1);
  assert.match(missing.stderr, /Node.js 22\+ must be available on PATH/u);
  await assert.rejects(fs.stat(path.join(home, 'invoked')), { code: 'ENOENT' });
  runtimeEnv.SDLC_NODE = node;
  const overridden = await run(launcher);
  assert.ifError(overridden.error);
  assert.equal((await fs.realpath(JSON.parse(overridden.stdout).node)).toLowerCase(),
    (await fs.realpath(node)).toLowerCase());
  await fs.unlink(path.join(home, 'invoked'));
  runtimeEnv.SDLC_NODE = 'node';
  const relativeOverride = await run(launcher);
  assert.equal(relativeOverride.error.code, 1);
  assert.match(relativeOverride.stderr, /SDLC_NODE must identify an absolute/u);
  await assert.rejects(fs.stat(path.join(home, 'invoked')), { code: 'ENOENT' });
  delete runtimeEnv.SDLC_NODE;
  runtimeEnv.PATH = nodeDirectory;
  await fs.writeFile(path.join(home, 'preserved-state'), 'Do not purge this state.');
  for (const relative of ['package/bin/sdlc.mjs', 'package/packaging/standalone/runtime.mjs',
    'payload-manifest.json', 'platform.json', 'ai-sdlc-framework-0.3.0.tgz']) {
    const file = path.join(archiveRoot, relative);
    const original = await fs.readFile(file);
    await fs.appendFile(file, '\nTAMPERED');
    const tampered = await run(launcher);
    assert.equal(tampered.error.code, 1, relative);
    assert.match(tampered.stderr, /integrity check failed/u);
    assert.equal(tampered.stdout, '', 'No package code may run before verification, including purge');
    await assert.rejects(fs.stat(path.join(home, 'invoked')), { code: 'ENOENT' });
    assert.equal(await fs.readFile(path.join(home, 'preserved-state'), 'utf8'), 'Do not purge this state.');
    await fs.writeFile(file, original);
  }
  const manifestFile = path.join(archiveRoot, 'payload-manifest.json');
  const manifestBytes = await fs.readFile(manifestFile);
  await fs.unlink(manifestFile);
  const absentManifest = await run(launcher);
  assert.equal(absentManifest.error.code, 1);
  assert.match(absentManifest.stderr, /integrity check failed/u);
  await assert.rejects(fs.stat(path.join(home, 'invoked')), { code: 'ENOENT' });
  await fs.writeFile(manifestFile, manifestBytes);
  const extra = path.join(archiveRoot, 'package', 'extra.mjs');
  await fs.writeFile(extra, 'unlisted code');
  const unlisted = await run(launcher);
  assert.equal(unlisted.error.code, 1);
  assert.match(unlisted.stderr, /unlisted/u);
  await assert.rejects(fs.stat(path.join(home, 'invoked')), { code: 'ENOENT' });
  await fs.unlink(extra);
  await fs.unlink(entry);
  const missingPayload = await run(launcher);
  assert.equal(missingPayload.error.code, 1);
  assert.match(missingPayload.stderr, /package\/bin\/sdlc.mjs is unavailable/u);
});

test('T-51 reproducible launcher builds cannot delegate to an ambient GOCACHEPROG', { skip: !enabled }, async t => {
  const root = path.resolve('.test-data', `winget-cache-isolation-${randomUUID()}`);
  await fs.mkdir(root, { recursive: true });
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const invalidCacheProgram = path.join(root, 'external-cache-must-not-run');
  const result = await buildLauncher({ outputDir: path.join(root, 'output'), goCommand,
    environment: { ...process.env, GOCACHEPROG: invalidCacheProgram, gOcAcHePrOg: invalidCacheProgram } });
  assert.equal(result.toolchain, TOOLCHAIN.goVersion);
  assert.equal(result.filename, 'sdlc.exe');
  assert.match(result.sha256, /^[a-f0-9]{64}$/u);
});
