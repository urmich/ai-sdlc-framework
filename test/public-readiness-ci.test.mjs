export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [
    {"coverage": "process", "paths": ["scripts/validation-tools.mjs", "scripts/check.mjs", "scripts/validate-native-source.mjs", "scripts/validate-winget-schema.py", "cmd/sdlc-launcher/main_test.go", "cmd/sdlc-launcher/integrity_test.go"]},
    {"coverage": "direct", "paths": ["scripts/ci.mjs", "scripts/workflow-policy.mjs", "scripts/native-toolchain.mjs", "scripts/native-homebrew-prefix.mjs", "scripts/native-validation.mjs"]}
  ],
  "groups": [
    {"root": "T-PRD018 tool processes retain failures, sanitized partial output and cancellation without surviving children", "dependsOn": [], "minimumSlots": 4, "exclusiveResources": []},
    {"root": "T-PRD091 a repetition with sealed files runs every later release job, and a failure still stops publishing", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []}
  ],
  "applicability": [{
    "names": ["T-PRD018 tool processes retain failures, sanitized partial output and cancellation without surviving children"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "runner-resource-contract",
    "reason": "PR-only cancellation coverage reserves the worker, command, descendant and native stop/query controller. Existing cancellation, sanitation, original journal, process absence and controlled stop-race assertions remain unchanged; no critical promotion.",
    "prerequisites": ["Node and four aggregate worker slots; owned repository-local process fixtures; stock taskkill on Windows or ps on POSIX"]
  }, {
    "names": ["T-PRD032 complete native release inventories fit each declared aggregate host allocation"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "release-workflow",
    "reason": "PR-only source/planner regression derives the complete R-PRE execution groups and proves every root fits each release host's common aggregate allocation, with the same configuration identity at independent bundle verification and reusable public acceptance; no critical promotion, package-manager execution or provider effects.",
    "prerequisites": ["Node and Git; owned source/planner fixtures; no network, credentials, package-manager execution or shared resources"]
  }, {
    "names": ["T-PRD091 a repetition with sealed files runs every later release job, and a failure still stops publishing"],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "release-workflow",
    "reason": "PR-only AC-207.6 regression reads release.yml as data and evaluates its job conditions with GitHub's rules, including the skipped job that skips every later job without a condition of its own. No workflow runs and nothing is published. No critical promotion.",
    "prerequisites": ["Node; repository workflow sources; no network, credentials, package-manager execution or shared resources"]
  }]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import fsPromises from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { executeValidationCommand, processDiagnostic, reconcileGoExecution } from '../scripts/validation-tools.mjs';
import { launcherBuildEnvironment } from '../packaging/winget/build-launcher.mjs';
import { generateManifests } from '../packaging/winget/generate.mjs';
import { writePayloadFixture, fixtureCanonical, fixtureSHA, fixtureWindowsLauncher } from './winget-payload-fixture.mjs';
import { repositoryRoot } from '../scripts/test-runner.mjs';
import { previousReleasePins } from '../scripts/release-bundle.mjs';
import { nativePrParts, nativeResourceFacts, nativeConfigurationDigest, nativeStageSelections,
  nativeDefinitionInputs, parseNativeOptions, nativeArtifacts, aggregateNativeReadiness } from '../scripts/native-validation.mjs';
import { planParts, selectEvidence, unimplementedPlannedTests, checkCoverage } from '../scripts/ci.mjs';
import { compileValidationInventory } from '../scripts/validation-inventory.mjs';
import { validationExecutionGroups } from '../scripts/test-scheduling.mjs';
import { nativePullRequestFixture } from './native-evidence-fixture.mjs';
import { digest } from '../src/core.mjs';
import { prepareCoverage, renderCoverageSection } from '../src/coverage.mjs';
import { inspectWorkflowPolicy, readWorkflowPolicySources } from '../scripts/workflow-policy.mjs';
import { nativeBootstrapEnvironment, portableRubyBootstrapEnvironment,
  schemaPipInstallArguments, nativeBootstrapExports, homebrewToolchain,
  requireHomebrewBottlePlan, requireHomebrewBottleReceipts, parseNativeToolchainOptions } from '../scripts/native-toolchain.mjs';
import { nativeBootstrapProtocol } from '../scripts/toolchain-baseline.mjs';
import { homebrewPrefixBinding, requireShortHomebrewPrefix, allocateOwnedDirectory,
  cleanupOwnedDirectory, recordOwnedDirectoryNotRequired, allocateHomebrewPrefix,
  verifyOwnedDirectoryOwnership, verifyHomebrewPrefixOwnership,
  verifyHomebrewSourceCheckout } from '../scripts/native-homebrew-prefix.mjs';

const sourceA = 'a'.repeat(40);

async function fixture(t) {
  const root = path.join(repositoryRoot, '.test-data', `native-tools-${randomUUID()}`);
  await fs.mkdir(root);
  t.after(async () => {
    assert.equal(path.dirname(root), path.join(repositoryRoot, '.test-data'));
    await fs.rm(root, { recursive: true });
    await assert.rejects(fs.stat(root), { code: 'ENOENT' });
  });
  const reportDir = path.join(process.env.SDLC_TEST_EVIDENCE_ROOT ??
    path.join(repositoryRoot, '.test-data', 'executions'), `tools-${randomUUID()}`);
  const home = path.join(root, 'home');
  const temporary = path.join(root, 'tmp');
  for (const directory of [reportDir, home, temporary]) await fs.mkdir(directory, { recursive: true });
  const environment = { ...process.env, HOME: home, USERPROFILE: home, COPILOT_HOME: home,
    XDG_CACHE_HOME: path.join(home, 'cache'), PYTHONNOUSERSITE: '1', PYTHONDONTWRITEBYTECODE: '1',
    TMPDIR: temporary, TEMP: temporary, TMP: temporary, NODE_OPTIONS: '', NODE_PATH: '' };
  const run = (name, command, args, options = {}) =>
    executeValidationCommand({ name, command, args, environment, outputDir: reportDir,
      signal: t.signal, ...options });
  return { root, reportDir, environment, run };
}

async function frozenLauncherFixture(f) {
  const bytes = Buffer.alloc(512);
  bytes.write('MZ');
  bytes.writeUInt32LE(128, 60);
  bytes.writeUInt32LE(0x00004550, 128);
  bytes.writeUInt16LE(0x8664, 132);
  bytes.writeUInt16LE(0x20b, 152);
  const directory = path.join(f.root, 'frozen-input');
  await fs.mkdir(directory);
  const input = path.join(directory, 'sdlc.exe');
  await fs.writeFile(input, bytes);
  const environment = {
    SDLC_WINDOWS_LAUNCHER: input, SDLC_WINDOWS_LAUNCHER_SHA256: fixtureSHA(bytes),
    SDLC_RELEASE_SOURCE_COMMIT: sourceA,
    SDLC_WINDOWS_LAUNCHER_CONTEXT: JSON.stringify({ sources: [{ revision: sourceA }] }),
  };
  return { bytes, input, directory, environment };
}

test('T-PRD015 frozen launcher setup reuses only source-matched owned bytes', async t => {
  const f = await fixture(t);
  const prepared = await frozenLauncherFixture(f);
  const isolated = await fs.mkdtemp(path.join(repositoryRoot, 'test', '.runner-fixture-'));
  t.after(() => fs.rm(isolated, { recursive: true }));
  const file = path.join(isolated, 'launcher.test.mjs');
  const isolatedOutput = path.join(f.root, 'isolated-launcher');
  await fs.writeFile(file, `import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureWindowsLauncher } from ${JSON.stringify(pathToFileURL(path.join(repositoryRoot, 'test', 'winget-payload-fixture.mjs')).href)};
test('isolated source-bound launcher setup', async () => {
  for (const name of ['FILE', 'PROFILE', 'CONTEXT', 'COMMAND', 'ADVISORY_MS']) {
    assert.equal(process.env['SDLC_TEST_REPORT_' + name], undefined);
  }
  const result = await fixtureWindowsLauncher({
    outputDir: ${JSON.stringify(isolatedOutput)}, goCommand: process.execPath,
  });
  assert.equal(result.sha256, ${JSON.stringify(fixtureSHA(prepared.bytes))});
});
`);
  const isolatedReport = path.join(f.reportDir, 'isolated-launcher-tests.json');
  const environment = { ...f.environment, ...prepared.environment, NO_COLOR: '1',
    SDLC_TEST_REPORT_FILE: isolatedReport,
    SDLC_TEST_REPORT_CONTEXT: JSON.stringify({ reporterOnly: true }) };
  delete environment.FORCE_COLOR;
  const execution = await f.run('isolated-launcher', process.execPath,
    ['scripts/test-runner.mjs', 'targeted', '--workers', '1', file], {
      environment,
    });
  assert.equal(execution.complete, true, execution.diagnostic);
  assert.equal(execution.exitCode, 0, execution.stdout + execution.stderr);
  const report = JSON.parse(await fs.readFile(isolatedReport, 'utf8'));
  assert.equal(report.complete, true);
  assert.equal(report.summary.counts.passed, 1);
  assert.deepEqual(report.context, { reporterOnly: true });
  assert.deepEqual(await fs.readFile(path.join(isolatedOutput, 'sdlc.exe')), prepared.bytes);
  const result = await fixtureWindowsLauncher({
    outputDir: path.join(f.root, 'copied-launcher'), goCommand: process.execPath,
    environment: prepared.environment,
  });
  assert.equal(result.sha256, fixtureSHA(prepared.bytes));
  assert.equal(result.size, prepared.bytes.length);
  assert.notEqual(result.artifact, prepared.input);
  assert.deepEqual(await fs.readFile(result.artifact), prepared.bytes);
  await fs.appendFile(result.artifact, 'owned copy changed');
  assert.deepEqual(await fs.readFile(prepared.input), prepared.bytes);
  await fs.appendFile(prepared.input, 'source changed');
  const outputDir = path.join(f.root, 'changed-input');
  await assert.rejects(fixtureWindowsLauncher({
    outputDir, goCommand: process.execPath, environment: prepared.environment,
  }), /bytes differ from their verified source digest/u);
  await assert.rejects(fs.stat(outputDir), { code: 'ENOENT' });
});

test('T-PRD015 frozen launcher setup rejects incomplete source proof and linked or invalid inputs', async t => {
  const f = await fixture(t);
  const prepared = await frozenLauncherFixture(f);
  const variants = [
    [{ SDLC_WINDOWS_LAUNCHER_SHA256: undefined }, /expected byte digest/u],
    [{ SDLC_WINDOWS_LAUNCHER_CONTEXT: undefined,
      SDLC_TEST_REPORT_CONTEXT: prepared.environment.SDLC_WINDOWS_LAUNCHER_CONTEXT }, /source-bound native context/u],
    [{ SDLC_WINDOWS_LAUNCHER_CONTEXT: JSON.stringify({ sources: [null] }) }, /source differs/u],
    [{ SDLC_RELEASE_SOURCE_COMMIT: 'b'.repeat(40) }, /source differs/u],
    [{ SDLC_WINDOWS_LAUNCHER_SHA256: '0'.repeat(64) }, /bytes differ/u],
    [{ SDLC_WINDOWS_LAUNCHER: path.join(repositoryRoot, 'LICENSE') }, /owned repository-local/u],
    [{ SDLC_WINDOWS_LAUNCHER: prepared.directory }, /regular owned repository-local/u],
  ];
  const linked = path.join(f.root, 'linked-input');
  await fs.symlink(prepared.directory, linked, process.platform === 'win32' ? 'junction' : 'dir');
  variants.push([{ SDLC_WINDOWS_LAUNCHER: path.join(linked, 'sdlc.exe') }, /regular owned repository-local/u]);
  for (const [index, [change, expected]] of variants.entries()) {
    const outputDir = path.join(f.root, `invalid-${index}`);
    await assert.rejects(fixtureWindowsLauncher({
      outputDir, goCommand: process.execPath, environment: { ...prepared.environment, ...change },
    }), expected);
    await assert.rejects(fs.stat(outputDir), { code: 'ENOENT' });
  }
  await fs.writeFile(prepared.input, Buffer.alloc(512));
  await assert.rejects(fixtureWindowsLauncher({
    outputDir: path.join(f.root, 'invalid-pe'), goCommand: process.execPath,
    environment: { ...prepared.environment, SDLC_WINDOWS_LAUNCHER_SHA256: fixtureSHA(Buffer.alloc(512)) },
  }), /native launcher is required/u);
});

test('T-PRD015 short Homebrew prefixes bind native disposable GitHub Mac jobs and reject deep or ambient roots', async t => {
  const environment = { GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted', RUNNER_OS: 'macOS',
    RUNNER_ARCH: 'ARM64', RUNNER_NAME: 'Hosted Agent', GITHUB_SERVER_URL: 'https://github.com',
    GITHUB_WORKSPACE: path.join(repositoryRoot, '.test-data', 'virtual-workspace'),
    GITHUB_REPOSITORY: 'fixture/repository', GITHUB_REPOSITORY_ID: '123',
    GITHUB_RUN_ID: '456', GITHUB_RUN_ATTEMPT: '2', GITHUB_JOB: 'native_macos' };
  const host = { platform: 'darwin', architecture: 'arm64', machine: 'arm64', release: '24.6.0',
    hostname: 'runner-mac', uid: 501, gid: 20 };
  const request = { target: 'macos-arm64', environment, host };
  const binding = homebrewPrefixBinding(request);
  assert.equal(requireShortHomebrewPrefix('/opt/abc12'), '/opt/abc12');
  assert.equal(Buffer.byteLength('/opt/abc12'), 10);
  for (const prefix of ['/opt/homebrew', '/usr/local', '/opt/ABC12', '/opt/abcd',
    '/opt/abcdef', '/opt/abc12/', '/opt/../abc12', '/Users/runner/work/repository/.test-data/bootstrap/homebrew']) {
    assert.throws(() => requireShortHomebrewPrefix(prefix), { code: 'HOST' });
  }
  for (const change of [
    { target: 'macos-x64' }, { host: { ...host, platform: 'linux' } },
    { host: { ...host, machine: 'x86_64' } }, { host: { ...host, uid: 0 } },
    { environment: { ...environment, RUNNER_ENVIRONMENT: 'self-hosted' } },
    { environment: { ...environment, GITHUB_ACTIONS: 'false' } },
    { environment: { ...environment, GITHUB_RUN_ATTEMPT: '' } },
    { environment: { ...environment, GITHUB_JOB: '' } },
  ]) assert.throws(() => homebrewPrefixBinding({ ...request, ...change }), { code: 'HOST' });
  const intel = homebrewPrefixBinding({ target: 'macos-x64', environment: { ...environment, RUNNER_ARCH: 'X64' },
    host: { ...host, architecture: 'x64', machine: 'x86_64' } });
  assert.equal(intel.target, 'macos-x64');
  assert.notDeepEqual(homebrewPrefixBinding({ ...request,
    environment: { ...environment, GITHUB_RUN_ATTEMPT: '3' } }), binding);
  assert.notDeepEqual(homebrewPrefixBinding({ ...request,
    environment: { ...environment, GITHUB_JOB: 'other_job' } }), binding);
  if (process.platform !== 'darwin') {
    let calls = 0;
    await assert.rejects(allocateHomebrewPrefix({ environment, target: 'macos-arm64',
      run: () => { calls++; } }), { code: 'HOST' });
    await assert.rejects(verifyHomebrewPrefixOwnership({ environment, target: 'macos-arm64' }), { code: 'HOST' });
    assert.equal(calls, 0, 'Non-Mac hosts must not dispatch privileged provisioning');
  }
  const f = await prefixFixture(t);
  const originalEnvironment = { ...f.environment };
  assert.deepEqual(await verifyHomebrewSourceCheckout({ ...f.context, environment: f.environment }),
    { workspace: f.workspace, repositoryRoot: f.context.repositoryRoot });
  assert.deepEqual(f.environment, originalEnvironment, 'The actual Actions workspace must never be rewritten');
  for (const workspace of [f.context.repositoryRoot, f.root, `${f.workspace}${path.sep}..`]) {
    await assert.rejects(verifyHomebrewSourceCheckout({ ...f.context,
      environment: { ...f.environment, GITHUB_WORKSPACE: workspace } }), { code: 'HOST' });
  }
  await assert.rejects(verifyHomebrewSourceCheckout({ ...f.context, environment: f.environment,
    repositoryRoot: f.workspace }), { code: 'HOST' });
  const outside = path.join(f.root, 'outside');
  await fs.mkdir(outside, { mode: 0o700 });
  await assert.rejects(verifyHomebrewSourceCheckout({ ...f.context, environment: f.environment,
    repositoryRoot: outside }), { code: 'HOST' });
  const parked = path.join(f.workspace, 'real-source');
  await fs.rename(f.context.repositoryRoot, parked);
  await fs.symlink(parked, f.context.repositoryRoot, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(verifyHomebrewSourceCheckout({ ...f.context, environment: f.environment }), { code: 'HOST' });
  await fs.unlink(f.context.repositoryRoot);
  await fs.rename(parked, f.context.repositoryRoot);
  const parkedWorkspace = path.join(f.root, 'real-workspace');
  await fs.rename(f.workspace, parkedWorkspace);
  await fs.symlink(parkedWorkspace, f.workspace, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(verifyHomebrewSourceCheckout({ ...f.context, environment: f.environment }), { code: 'HOST' });
  await fs.unlink(f.workspace);
  await fs.rename(parkedWorkspace, f.workspace);
});

async function prefixFixture(t) {
  const root = path.join(repositoryRoot, '.test-data', `owned-prefix-${randomUUID()}`);
  await fs.mkdir(root, { mode: 0o700 });
  t.after(async () => {
    assert.equal(path.dirname(root), path.join(repositoryRoot, '.test-data'));
    await fs.rm(root, { recursive: true });
  });
  const workspace = path.join(root, 'workspace');
  const checkout = path.join(workspace, 'source');
  const data = path.join(checkout, '.test-data');
  const bootstrapDirectory = path.join(data, 'bootstrap');
  for (const directory of [workspace, checkout, data, bootstrapDirectory]) await fs.mkdir(directory, { mode: 0o700 });
  const stat = await fs.lstat(root);
  const binding = { host: { uid: stat.uid, gid: stat.gid }, job: 'fixture', attempt: '1' };
  const environment = { GITHUB_WORKSPACE: workspace };
  const context = { repositoryRoot: checkout, bootstrapDirectory, prefix: path.join(root, 'prefix'), binding,
    createDirectory: selected => fs.mkdir(selected, { mode: 0o700 }),
    claimDirectory: async () => {} };
  await verifyHomebrewSourceCheckout({ ...context, environment });
  return { root, workspace, context, environment };
}

test('T-PRD015 owned Homebrew prefix proof survives a separate cleanup step without adopting existing directories', async t => {
  const { root, context } = await prefixFixture(t);
  const first = await allocateOwnedDirectory(context);
  const allocationPath = path.join(context.bootstrapDirectory, 'native-homebrew-prefix-allocation.json');
  const originalAllocation = await fs.readFile(allocationPath);
  const before = await fs.lstat(allocationPath, { bigint: true });
  assert.deepEqual(JSON.parse(originalAllocation), first.allocation);
  assert.deepEqual(await verifyOwnedDirectoryOwnership(context), first);
  assert.deepEqual(await fs.readFile(allocationPath), originalAllocation);
  const after = await fs.lstat(allocationPath, { bigint: true });
  assert.equal(after.mtimeNs, before.mtimeNs, 'Ownership inspection never rewrites allocation evidence');
  assert.deepEqual(await fs.readdir(context.prefix), ['.sdlc-native-homebrew-prefix.json']);
  await fs.mkdir(path.join(context.prefix, 'Cellar'));
  await fs.writeFile(path.join(context.prefix, 'Cellar', 'retained'), 'owned bottle content');
  const sentinel = path.join(root, 'unowned');
  await fs.writeFile(sentinel, 'do not touch');
  await assert.rejects(allocateOwnedDirectory(context), { code: 'HOST' });
  const cleanupContext = structuredClone({ repositoryRoot: context.repositoryRoot, bootstrapDirectory: context.bootstrapDirectory,
    binding: context.binding });
  await assert.rejects(cleanupOwnedDirectory({ ...cleanupContext,
    binding: { ...context.binding, attempt: '2' } }), { code: 'HOST' });
  await assert.rejects(verifyOwnedDirectoryOwnership({ ...cleanupContext,
    binding: { ...context.binding, attempt: '2' } }), { code: 'HOST' });
  assert.equal(await fs.readFile(path.join(context.prefix, 'Cellar', 'retained'), 'utf8'), 'owned bottle content');
  assert.deepEqual(await cleanupOwnedDirectory(cleanupContext), { prefix: context.prefix, status: 'removed' });
  await assert.rejects(fs.lstat(context.prefix), { code: 'ENOENT' });
  await assert.rejects(verifyOwnedDirectoryOwnership(context), { code: 'HOST' });
  assert.deepEqual(await cleanupOwnedDirectory(cleanupContext), { prefix: context.prefix, status: 'removed' });
  assert.equal(await fs.readFile(sentinel, 'utf8'), 'do not touch');
  await fs.mkdir(context.prefix);
  await assert.rejects(cleanupOwnedDirectory(cleanupContext), { code: 'HOST' });
  assert.ok((await fs.lstat(context.prefix)).isDirectory(), 'A replacement after cleanup is never removed');
  const unused = await prefixFixture(t);
  await recordOwnedDirectoryNotRequired(unused.context);
  assert.deepEqual(await cleanupOwnedDirectory(unused.context),
    { status: 'not-required', reason: 'No Homebrew prefix allocation was requested' });
  await assert.rejects(verifyOwnedDirectoryOwnership(unused.context), { code: 'HOST' });
  await assert.rejects(allocateOwnedDirectory(unused.context), { code: 'EEXIST' });
  await assert.rejects(fs.lstat(unused.context.prefix), { code: 'ENOENT' });
});

test('T-PRD015 owned Homebrew prefix cleanup refuses lost tampered linked and replaced ownership evidence', async t => {
  const { root, context } = await prefixFixture(t);
  await assert.rejects(cleanupOwnedDirectory(context), { code: 'HOST' });
  await allocateOwnedDirectory(context);
  const marker = path.join(context.prefix, '.sdlc-native-homebrew-prefix.json');
  const originalMarker = await fs.readFile(marker);
  const proof = path.join(context.bootstrapDirectory, 'native-homebrew-prefix-allocation.json');
  const originalProof = await fs.readFile(proof);
  await fs.writeFile(marker, '{"wrong":"marker"}');
  await assert.rejects(verifyOwnedDirectoryOwnership(context), { code: 'HOST' });
  await assert.rejects(cleanupOwnedDirectory(context), { code: 'HOST' });
  await fs.writeFile(marker, originalMarker);
  const parkedMarker = path.join(root, 'original-marker');
  await fs.rename(marker, parkedMarker);
  await fs.writeFile(marker, originalMarker, { flag: 'wx', mode: 0o600 });
  await assert.rejects(verifyOwnedDirectoryOwnership(context), { code: 'HOST' });
  assert.deepEqual(await fs.readFile(marker), originalMarker, 'A byte-identical replacement marker is rejected without mutation');
  await fs.unlink(marker);
  await fs.symlink(parkedMarker, marker, process.platform === 'win32' ? 'junction' : 'file');
  await assert.rejects(verifyOwnedDirectoryOwnership(context), { code: 'HOST' });
  await assert.rejects(cleanupOwnedDirectory(context), { code: 'HOST' });
  await fs.unlink(marker);
  await fs.rename(parkedMarker, marker);
  await fs.unlink(proof);
  await assert.rejects(verifyOwnedDirectoryOwnership(context), { code: 'ENOENT' });
  await assert.rejects(cleanupOwnedDirectory(context), { code: 'ENOENT' });
  const tamperedProof = JSON.parse(originalProof);
  tamperedProof.requestDigest = '0'.repeat(64);
  await fs.writeFile(proof, JSON.stringify(tamperedProof), { flag: 'wx', mode: 0o600 });
  await assert.rejects(verifyOwnedDirectoryOwnership(context), { code: 'HOST' });
  assert.deepEqual(await fs.readFile(marker), originalMarker, 'Rejected ownership inspection must not remove or change the prefix');
  await fs.unlink(proof);
  await fs.writeFile(proof, originalProof, { flag: 'wx', mode: 0o600 });
  const parked = path.join(root, 'original');
  await fs.rename(context.prefix, parked);
  await fs.mkdir(context.prefix, { mode: 0o700 });
  await fs.writeFile(marker, originalMarker, { mode: 0o600 });
  await assert.rejects(verifyOwnedDirectoryOwnership(context), { code: 'HOST' });
  await assert.rejects(cleanupOwnedDirectory(context), { code: 'HOST' });
  await fs.rm(context.prefix, { recursive: true });
  await fs.symlink(parked, context.prefix, process.platform === 'win32' ? 'junction' : 'dir');
  await assert.rejects(verifyOwnedDirectoryOwnership(context), { code: 'HOST' });
  await assert.rejects(cleanupOwnedDirectory(context), { code: 'HOST' });
  assert.deepEqual(await fs.readFile(path.join(parked, path.basename(marker))), originalMarker);
  await fs.unlink(context.prefix);
  await fs.rename(parked, context.prefix);
  assert.equal((await cleanupOwnedDirectory(context)).status, 'removed');
});

test('T-PRD015 failed owned Homebrew allocation rolls back only confirmed empty creation and retains original failures', async t => {
  const { context } = await prefixFixture(t);
  const denied = new Error('original chown permission failure');
  let rollbacks = 0;
  await assert.rejects(allocateOwnedDirectory({ ...context, claimDirectory: async () => { throw denied; },
    removeEmptyDirectory: async selected => { rollbacks++; await fs.rmdir(selected); } }),
    error => error.code === 'HOST' && error.cause === denied && /rolled back/u.test(error.message));
  assert.equal(rollbacks, 1, 'Confirmed empty allocation rollback uses the same narrow removal capability');
  await assert.rejects(fs.lstat(context.prefix), { code: 'ENOENT' });
  assert.deepEqual(await cleanupOwnedDirectory(context), { prefix: context.prefix, status: 'rolled-back' });
  const other = await prefixFixture(t);
  const original = new Error('uncertain mkdir result');
  await assert.rejects(allocateOwnedDirectory({ ...other.context, createDirectory: async selected => {
    await fs.mkdir(selected, { mode: 0o700 });
    throw original;
  } }), error => error.code === 'HOST' && error.cause === original && /unconfirmed/u.test(error.message));
  assert.ok((await fs.lstat(other.context.prefix)).isDirectory());
  await assert.rejects(cleanupOwnedDirectory(other.context), { code: 'ENOENT' });
  const unknown = await prefixFixture(t);
  await assert.rejects(allocateOwnedDirectory({ ...unknown.context, claimDirectory: async selected => {
    await fs.writeFile(path.join(selected, 'unknown'), 'preserve unknown contents');
    throw denied;
  } }), error => error.code === 'HOST' && error.cause === denied && error.cleanupError?.code === 'ENOTEMPTY');
  assert.equal(await fs.readFile(path.join(unknown.context.prefix, 'unknown'), 'utf8'), 'preserve unknown contents');
});

test('T-PRD015 owned Homebrew prefix uses retained empty-root removal with a non-writable parent and never retries nonempty roots', async t => {
  const { root, context } = await prefixFixture(t);
  const { allocation } = await allocateOwnedDirectory(context);
  await fs.mkdir(path.join(context.prefix, 'Cellar'));
  await fs.writeFile(path.join(context.prefix, 'Cellar', 'bottle'), 'owned bottle');
  const outside = path.join(root, 'outside');
  await fs.mkdir(outside);
  await fs.writeFile(path.join(outside, 'sentinel'), 'preserve external target');
  await fs.symlink(outside, path.join(context.prefix, 'linked-runtime'),
    process.platform === 'win32' ? 'junction' : 'dir');
  let removals = 0;
  await fs.chmod(root, 0o555);
  try {
    const result = await cleanupOwnedDirectory({ ...context, removeEmptyDirectory: async selected => {
      removals++;
      assert.equal(selected, context.prefix);
      const stat = await fs.lstat(selected, { bigint: true });
      assert.equal(String(stat.dev), allocation.prefixIdentity.device);
      assert.equal(String(stat.ino), allocation.prefixIdentity.inode);
      assert.equal(Number(stat.uid), context.binding.host.uid);
      assert.deepEqual(await fs.readdir(selected), [], 'Owned contents and the last marker precede empty-root removal');
      // Restore only this fixture's parent permission to model the narrow privileged rmdir capability.
      await fs.chmod(root, 0o700);
      await fs.rmdir(selected);
    } });
    assert.deepEqual(result, { prefix: context.prefix, status: 'removed' });
  } finally { await fs.chmod(root, 0o700); }
  assert.equal(removals, 1);
  await assert.rejects(fs.lstat(context.prefix), { code: 'ENOENT' });
  assert.equal(await fs.readFile(path.join(outside, 'sentinel'), 'utf8'), 'preserve external target');

  const nonempty = await prefixFixture(t);
  await allocateOwnedDirectory(nonempty.context);
  let attempts = 0;
  await assert.rejects(cleanupOwnedDirectory({ ...nonempty.context, removeEmptyDirectory: async selected => {
    attempts++;
    await fs.writeFile(path.join(selected, 'unexpected'), 'never delete this');
    await fs.rmdir(selected);
  } }), { code: 'ENOTEMPTY' });
  assert.equal(attempts, 1);
  assert.equal(await fs.readFile(path.join(nonempty.context.prefix, 'unexpected'), 'utf8'), 'never delete this');
  await assert.rejects(fs.lstat(path.join(nonempty.context.bootstrapDirectory,
    'native-homebrew-prefix-cleanup.json')), { code: 'ENOENT' });
});

test('T-PRD015 isolated Homebrew bootstrap preserves complete plain transcripts without changing host homes or pins', async t => {
  const f = await fixture(t);
  const inherited = { ...f.environment, HOMEBREW_COLOR: '1', FORCE_COLOR: '1', CLICOLOR_FORCE: '1' };
  delete inherited.HOMEBREW_NO_COLOR;
  delete inherited.NO_COLOR;
  const before = { ...inherited };
  const directory = path.join(f.root, 'bootstrap');
  const selected = nativeBootstrapEnvironment(directory, inherited);
  assert.deepEqual(inherited, before, 'Child log controls cannot mutate the host environment');
  assert.equal(selected.HOMEBREW_NO_COLOR, '1');
  assert.equal(selected.NO_COLOR, '1');
  assert.equal(selected.HOMEBREW_COLOR, undefined);
  assert.equal(selected.FORCE_COLOR, undefined);
  assert.equal(selected.CLICOLOR_FORCE, undefined);
  for (const key of ['HOME', 'USERPROFILE', 'COPILOT_HOME', 'HOMEBREW_CACHE', 'HOMEBREW_TEMP']) {
    const relative = path.relative(directory, selected[key]);
    assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative));
  }
  const plain = '==> Downloading pinned Homebrew dependency\n';
  const colored = '\u001b[34m==>\u001b[0m \u001b[1mDownloading pinned Homebrew dependency\u001b[0m\n';
  const count = 24;
  const source = `const plain=${JSON.stringify(plain)},colored=${JSON.stringify(colored)};` +
    `process.stdout.write((process.env.HOMEBREW_NO_COLOR||process.env.NO_COLOR?plain:colored).repeat(${count}));`;
  const rejected = await f.run('brew-colored-control', process.execPath, ['--eval', source],
    { environment: inherited });
  assert.equal(rejected.complete, false);
  assert.ok(rejected.causes.some(cause => cause.type === 'output' && ['UNSAFE', 'CAPACITY'].includes(cause.code)));
  assert.equal(rejected.originalOutput.stdout.sha256, fixtureSHA(Buffer.from(colored.repeat(count))));
  const captured = await f.run('brew-plain-logs', process.execPath, ['--eval', source],
    { environment: selected });
  assert.equal(captured.complete, true, captured.diagnostic);
  assert.equal(captured.exitCode, 0);
  assert.equal(captured.stdout, plain.repeat(count));
  assert.equal(captured.originalOutput.stdout.sha256, fixtureSHA(Buffer.from(plain.repeat(count))));
  await assert.rejects(fs.stat(directory), { code: 'ENOENT' });
});

test('T-PRD015 pre-Ruby Homebrew child avoids Actions forced colour while retaining real host context and raw fingerprints', async t => {
  const f = await fixture(t);
  const base = nativeBootstrapEnvironment(path.join(f.root, 'bootstrap'),
    { ...f.environment, GITHUB_ACTIONS: 'true', CI: 'true' });
  const selected = portableRubyBootstrapEnvironment(base);
  assert.equal(base.GITHUB_ACTIONS, 'true');
  assert.equal(selected.GITHUB_ACTIONS, undefined);
  assert.equal(selected.CI, 'true');
  assert.equal(selected.HOME, base.HOME);
  assert.equal(selected.SDLC_TEST_REPORT_CONTEXT, base.SDLC_TEST_REPORT_CONTEXT);
  assert.equal(nativeBootstrapExports(base).NO_COLOR, '1');
  assert.equal(Object.hasOwn(nativeBootstrapExports(base), 'GITHUB_ACTIONS'), false);
  const records = [
    ['arm64', 'e0088dff5614b39387300136ec7a5f95bf1e07589547245c919524fc9e8b4197',
      'dfbd10d59a3257d69d599383df2090d53ec2dd1a37b891d1bd9536019ad020b0'],
    ['x64', '57bebadc864405cbd39743e32eef741f4b75c0ba121f5cd9296ab84994b9f83b',
      'd82c0f08d38fa0117ae2796a1b034beaa5f470eba024f9a708615a90dd3b6a94'],
  ];
  for (const [arch, pin, observedHash] of records) {
    const message = `Downloading https://ghcr.io/v2/homebrew/core/portable-ruby/blobs/sha256:${pin}`;
    const plain = `==> ${message}\n`;
    const colored = `\u001b[34m==>\u001b[0m \u001b[1m${message}\u001b[0m\n`;
    const source = "if(process.env.GITHUB_ACTIONS)process.env.HOMEBREW_COLOR='1';" +
      `process.stderr.write(process.env.HOMEBREW_COLOR?${JSON.stringify(colored)}:${JSON.stringify(plain)});`;
    const rejected = await f.run(`ruby-actions-${arch}`, process.execPath, ['--eval', source],
      { environment: base });
    assert.equal(rejected.complete, false);
    assert.ok(rejected.causes.some(cause => cause.type === 'output' && cause.code === 'UNSAFE'));
    assert.equal(rejected.originalOutput.stderr.bytes, 158);
    assert.equal(rejected.originalOutput.stderr.sha256, observedHash);
    const captured = await f.run(`ruby-plain-${arch}`, process.execPath, ['--eval', source],
      { environment: selected });
    assert.equal(captured.complete, true, captured.diagnostic);
    assert.equal(captured.exitCode, 0);
    assert.equal(captured.stderr, plain);
    assert.equal(captured.originalOutput.stderr.sha256, fixtureSHA(Buffer.from(plain)));
  }
});

test('T-PRD015 schema pip cache and runtime paths override relative ambient locations without installing dependencies', async t => {
  const f = await fixture(t);
  const inherited = { ...f.environment, PIP_CACHE_DIR: 'pip', PIP_BUILD_TRACKER: 'pip',
    PIP_SRC: 'pip-source', PYTHONPYCACHEPREFIX: 'pip-bytecode',
    APPDATA: 'relative-app-data', LOCALAPPDATA: 'relative-local-app-data' };
  const directory = path.join(f.root, 'owned bootstrap');
  const selected = nativeBootstrapEnvironment(directory, inherited);
  for (const key of ['PIP_CACHE_DIR', 'PIP_BUILD_TRACKER', 'PIP_SRC', 'PYTHONPYCACHEPREFIX',
    'PYTHONUSERBASE', 'APPDATA', 'LOCALAPPDATA', 'XDG_CACHE_HOME', 'TMPDIR', 'TMP', 'TEMP']) {
    assert.ok(path.isAbsolute(selected[key]), key);
    const relative = path.relative(directory, selected[key]);
    assert.ok(relative && !relative.startsWith('..') && !path.isAbsolute(relative), key);
  }
  assert.equal(inherited.PIP_CACHE_DIR, 'pip');
  const exported = nativeBootstrapExports(selected);
  assert.equal(exported.PIP_CACHE_DIR, selected.PIP_CACHE_DIR);
  assert.equal(exported.PIP_BUILD_TRACKER, selected.PIP_BUILD_TRACKER);
  assert.equal(exported.APPDATA, selected.APPDATA);
  assert.equal(exported.LOCALAPPDATA, selected.LOCALAPPDATA);
  const python = process.env.SDLC_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const relative = await f.run('pip-relative-cache-probe', python,
    ['-m', 'pip', '--disable-pip-version-check', 'cache', 'dir'],
    { cwd: f.root, environment: inherited });
  assert.equal(relative.complete, true, relative.diagnostic);
  assert.equal(relative.exitCode, 0, relative.stderr);
  assert.equal(path.relative(path.join(f.root, 'pip'), path.resolve(f.root, relative.stdout.trim())), '');
  const owned = await f.run('pip-owned-cache-probe', python,
    ['-m', 'pip', '--disable-pip-version-check', 'cache', 'dir'],
    { cwd: f.root, environment: selected });
  assert.equal(owned.complete, true, owned.diagnostic);
  assert.equal(owned.exitCode, 0, owned.stderr);
  assert.equal(path.relative(selected.PIP_CACHE_DIR, path.resolve(owned.stdout.trim())), '');
  const args = schemaPipInstallArguments(selected);
  const cacheOption = args.indexOf('--cache-dir');
  assert.ok(cacheOption >= 0);
  assert.equal(args[cacheOption + 1], selected.PIP_CACHE_DIR);
  const explicit = await f.run('pip-explicit-cache-probe', python,
    ['-m', 'pip', '--disable-pip-version-check', '--cache-dir', selected.PIP_CACHE_DIR, 'cache', 'dir'],
    { cwd: f.root, environment: { ...selected, PIP_CACHE_DIR: 'pip' } });
  assert.equal(explicit.complete, true, explicit.diagnostic);
  assert.equal(explicit.exitCode, 0, explicit.stderr);
  assert.equal(path.relative(selected.PIP_CACHE_DIR, path.resolve(explicit.stdout.trim())), '');
  assert.throws(() => schemaPipInstallArguments({ PIP_CACHE_DIR: 'pip' }), { code: 'INPUT' });
  await assert.rejects(fs.stat(path.join(f.root, 'pip')), { code: 'ENOENT' });
});

test('T-PRD015 Homebrew bottle preflight rejects absent native or non-relocatable prerequisites before source compilation', () => {
  const prefix = path.join(repositoryRoot, '.test-data', 'virtual-owned-homebrew');
  const entry = (name, version, sha) => ({
    name, version, pkgVersion: version, prefix: path.join(prefix, 'Cellar', name, version),
    bottleTag: 'sequoia', bottleAvailable: true, builtCellar: '/usr/local/Cellar',
    sha256: sha.repeat(64), compatible: true, pourable: true,
  });
  const plan = { schemaVersion: 1, kind: 'native-homebrew-bottle-plan', prefix,
    cellar: path.join(prefix, 'Cellar'), architecture: 'x86_64', rubyPlatform: 'x86_64-darwin24',
    rubyVersion: homebrewToolchain.ruby, nativeTag: 'sequoia', macosVersion: '15.7.1',
    relocationEnabled: true, entries: [
      entry(homebrewToolchain.formula, homebrewToolchain.node, 'a'), entry('openssl@3', '3.5.9', 'b'),
    ] };
  assert.equal(requireHomebrewBottlePlan(plan, { prefix, target: 'macos-x64' }), plan);
  for (const mutate of [
    selected => { selected.entries[0].bottleTag = null; selected.entries[0].pourable = false; },
    selected => { selected.entries[1].compatible = false; },
    selected => { selected.entries[0].bottleTag = 'arm64_sequoia'; },
    selected => { selected.entries[0].version = '22.99.0'; },
    selected => { selected.entries[0].prefix = path.join(path.parse(prefix).root, 'unowned', 'node'); },
    selected => { selected.architecture = 'arm64'; },
    selected => { selected.nativeTag = 'arm64_sequoia'; },
    selected => { selected.macosVersion = '26.0'; },
    selected => { selected.entries[0].bottleAvailable = false; },
    selected => { selected.entries[0].builtCellar = '/Cellar'; },
    selected => { selected.entries[0].builtCellar = 'relative/Cellar'; },
    selected => { selected.relocationEnabled = 'false'; },
    selected => { selected.entries[1].sha256 = 'not-an-integrity-digest'; },
  ]) {
    const changed = structuredClone(plan);
    mutate(changed);
    assert.throws(() => requireHomebrewBottlePlan(changed, { prefix, target: 'macos-x64' }), { code: 'HOST' });
  }
  const missing = structuredClone(plan);
  missing.entries[0].bottleTag = null;
  missing.entries[0].bottleAvailable = false;
  missing.entries[0].pourable = false;
  assert.throws(() => requireHomebrewBottlePlan(missing, { prefix, target: 'macos-x64' }),
    new RegExp(`${homebrewToolchain.formula}.*no matching native bottle.*available=false.*Source compilation is not permitted`, 'u'));
  const incompatible = structuredClone(plan);
  incompatible.entries[0].compatible = false;
  assert.throws(() => requireHomebrewBottlePlan(incompatible, { prefix, target: 'macos-x64' }),
    /available=true; compatible=false.*builtCellar=\/usr\/local\/Cellar.*Source compilation is not permitted/u);
  const receipts = plan.entries.map(selected => ({
    name: selected.name, pkgVersion: selected.pkgVersion, prefix: selected.prefix,
    receipt: { poured_from_bottle: true, source: { versions: { stable: selected.version } } } }));
  assert.equal(requireHomebrewBottleReceipts(plan, receipts), receipts);
  for (const mutate of [
    selected => { selected.pop(); },
    selected => { selected[0].receipt.poured_from_bottle = false; },
    selected => { selected[1].receipt.source.versions.stable = 'wrong-version'; },
    selected => { selected[1].pkgVersion = 'wrong-revision'; },
    selected => { selected[1].prefix = path.join(path.parse(prefix).root, 'global-prefix'); },
    selected => { selected.push({ ...selected[0], name: 'unexpected-source-dependency' }); },
    selected => { selected[1] = selected[0]; },
  ]) {
    const changed = structuredClone(receipts);
    mutate(changed);
    assert.throws(() => requireHomebrewBottleReceipts(plan, changed), { code: 'HOST' });
  }
});

test('T-PRD015 actual pinned Go, Python schema and static validators execute valid and invalid owned inputs', async t => {
  const f = await fixture(t);
  const go = process.env.SDLC_GO || 'go';
  const python = process.env.SDLC_PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
  const requirements = (await fs.readFile('.github/release-requirements.txt', 'utf8'))
    .trim().split(/\r?\n/u).map(line => line.split('=='));
  const pythonIdentity = await f.run('python-identity', python, ['-c',
    'import sys,json,importlib.metadata; print(json.dumps({"version":sys.version.split()[0],"packages":' +
    `{p:importlib.metadata.version(p) for p in ${JSON.stringify(requirements.map(([name]) => name))}}}))`]);
  assert.equal(pythonIdentity.exitCode, 0, pythonIdentity.stderr);
  const actualPython = JSON.parse(pythonIdentity.stdout);
  assert.equal(actualPython.version, '3.12.10');
  assert.deepEqual(actualPython.packages, Object.fromEntries(requirements));
  const goVersion = await f.run('go-identity', go, ['version']);
  assert.equal(goVersion.exitCode, 0, goVersion.stderr);
  assert.match(goVersion.stdout, /^go version go1\.27\.1 /u);
  const launcher = await fixtureWindowsLauncher({
    outputDir: path.join(f.root, 'launcher'), goCommand: go, environment: f.environment,
  });

  const shared = path.join(f.root, 'shared');
  await fs.mkdir(path.join(shared, 'bin'), { recursive: true });
  await fs.copyFile(launcher.artifact, path.join(shared, 'bin', 'sdlc.exe'));
  const payload = await writePayloadFixture(shared, "throw new Error('Go integrity must not execute JavaScript');\n");
  await fs.writeFile(path.join(shared, 'platform.json'),
    fixtureCanonical({ ...payload.platform, platform: 'win32', arch: 'x64' }));
  const goEnvironment = { ...launcherBuildEnvironment(f.environment),
    GOOS: process.platform === 'win32' ? 'windows' : process.platform,
    GOARCH: process.arch === 'x64' ? 'amd64' : process.arch,
    GOCACHE: path.join(f.root, 'go-cache'), GOTMPDIR: path.join(f.root, 'tmp'),
    TMPDIR: path.join(f.root, 'tmp'), TEMP: path.join(f.root, 'tmp'), TMP: path.join(f.root, 'tmp'),
    SDLC_VERIFY_SHARED_ROOT: shared };
  const goTests = await f.run('go-tests', go, ['test', '-json', '-count=1', './...'], {
    cwd: path.join(repositoryRoot, 'cmd', 'sdlc-launcher'), environment: goEnvironment,
  });
  const sources = await Promise.all((await fs.readdir(path.join('cmd', 'sdlc-launcher')))
    .filter(file => file.endsWith('_test.go')).map(async file => ({
    file, contents: await fs.readFile(path.join('cmd', 'sdlc-launcher', file), 'utf8'),
  })));
  const reconciliation = reconcileGoExecution(sources, goTests);
  assert.equal(reconciliation.status, 'Passed', JSON.stringify({ reconciliation, stderr: goTests.stderr }));
  assert.equal(reconciliation.executions.length, reconciliation.expected.length);
  assert.equal(reconcileGoExecution(sources, { ...goTests,
    stdout: goTests.stdout.split('\n').filter(line => !line.includes('TestRuntimeValidation/minimum')).join('\n'),
  }).status, 'NotRun');
  const vet = await f.run('go-vet', go, ['vet', './...'], {
    cwd: path.join(repositoryRoot, 'cmd', 'sdlc-launcher'), environment: goEnvironment,
  });
  assert.equal(vet.exitCode, 0, vet.stderr);
  const manifests = path.join(f.root, 'manifests');
  const archive = path.join(f.root, 'ai-sdlc-framework-0.3.0-windows-x64.zip');
  const zip = Buffer.from([0x50, 0x4b, 3, 4, 1]);
  await fs.writeFile(archive, zip);
  await generateManifests({ outputDir: manifests, version: '0.3.0',
    releaseRepository: 'example/public-releases', archivePath: archive,
    archive: { filename: path.basename(archive), sha256: fixtureSHA(zip), size: zip.length } });
  const schemas = path.join(f.root, 'schemas');
  const validate = (name, schemaDir = schemas) => f.run(name, python, [
    'scripts/validate-winget-schema.py', '--manifest-dir', manifests, '--schema-dir', schemaDir,
  ]);
  const valid = await validate('schema-valid');
  assert.equal(valid.exitCode, 0, valid.stderr);
  assert.equal(JSON.parse(valid.stdout).schemaValidation, 'Passed');
  const installer = (await fs.readdir(manifests)).find(file => file.endsWith('.installer.yaml'));
  const manifestPath = path.join(manifests, installer);
  const original = await fs.readFile(manifestPath, 'utf8');
  await fs.writeFile(manifestPath, original.replace('Architecture: x64', 'Architecture: invalid'));
  const invalidManifest = await validate('schema-invalid-manifest');
  assert.equal(invalidManifest.complete, true);
  assert.equal(invalidManifest.exitCode, 1);
  assert.equal(JSON.parse(invalidManifest.stderr).schemaValidation, 'Failed');
  await fs.writeFile(manifestPath, original);
  const swapped = path.join(f.root, 'swapped-schemas');
  await fs.cp(schemas, swapped, { recursive: true });
  await fs.writeFile(path.join(swapped, 'manifest.installer.1.10.0.json'), '{}');
  const invalidSchema = await validate('schema-swapped', swapped);
  assert.notEqual(invalidSchema.exitCode, 0);
  assert.match(invalidSchema.stderr, /Official schema digest mismatch/u);
  const ignored = await fs.mkdtemp(path.join(repositoryRoot, 'test', '.runner-fixture-'));
  t.after(() => fs.rm(ignored, { recursive: true, force: true }));
  await fs.writeFile(path.join(ignored, 'incomplete.test.mjs'), 'this is deliberately incomplete JavaScript {');
  try {
    const staticCheck = await f.run('static-valid', process.execPath, ['scripts/check.mjs']);
    assert.equal(staticCheck.exitCode, 0, JSON.stringify({ stage: 'static-valid',
      complete: staticCheck.complete, diagnostic: staticCheck.diagnostic,
      report: path.relative(repositoryRoot, path.join(f.reportDir, 'static-valid.json')) }));
  } finally {
    await fs.rm(ignored, { recursive: true });
  }
  const broken = path.join(f.root, 'broken-static');
  await fs.mkdir(broken);
  for (const directory of ['src', 'bin', 'scripts', 'packaging', 'test', 'assets', 'docs']) {
    await fs.cp(directory, path.join(broken, directory), {
      recursive: true, filter: source => !path.basename(source).startsWith('.runner-fixture-'),
    });
  }
  await fs.copyFile('package.json', path.join(broken, 'package.json'));
  for (const file of ['README.md', 'CONTRIBUTING.md', 'SUPPORT.md', 'SECURITY.md',
    'CODE_OF_CONDUCT.md', 'OWNERSHIP.md', 'RELEASING.md', 'CHANGELOG.md', 'LICENSE']) {
    await fs.copyFile(file, path.join(broken, file));
  }
  const hooks = path.join(broken, 'assets', 'hooks', 'sdlc.json');
  const document = JSON.parse(await fs.readFile(hooks, 'utf8'));
  await fs.writeFile(hooks, JSON.stringify({ ...document, version: 99 }));
  await fs.writeFile(path.join(broken, 'verify-static.mjs'), `
try { const { check } = await import('./scripts/check.mjs'); await check(); }
catch (error) {
  if (error.code !== 'ERR_ASSERTION') throw error;
  console.error(JSON.stringify({code:error.code,message:error.message,actual:error.actual,expected:error.expected}));
  process.exitCode=1;
}
`);
  const invalidStatic = await f.run('static-invalid', process.execPath,
    ['verify-static.mjs'], { cwd: broken });
  assert.equal(invalidStatic.complete, true, JSON.stringify({ stage: 'static-invalid',
    diagnostic: invalidStatic.diagnostic,
    report: path.relative(repositoryRoot, path.join(f.reportDir, 'static-invalid.json')) }));
  assert.notEqual(invalidStatic.exitCode, 0);
  const rejectedHooks = JSON.parse(invalidStatic.stderr);
  assert.equal(rejectedHooks.code, 'ERR_ASSERTION');
  assert.equal(rejectedHooks.actual, 99);
  assert.equal(rejectedHooks.expected, 1);
  assert.match(invalidStatic.stderr, /99 !== 1/u);
});

test('T-PRD018 tool processes retain failures, sanitized partial output and cancellation without surviving children', async t => {
  const f = await fixture(t);
  const failing = path.join(f.root, 'failing.mjs');
  await fs.writeFile(failing, "process.stderr.write('actual validator failure\\n');process.exitCode=7;\n");
  const failure = await f.run('failure', process.execPath, [failing]);
  assert.equal(failure.complete, true);
  assert.equal(failure.exitCode, 7);
  assert.match(failure.stderr, /actual validator failure/u);
  await assert.rejects(f.run('failure', process.execPath, [failing]), { code: 'EEXIST' });
  const marker = path.join(f.root, 'ready.json');
  const waiting = path.join(f.root, 'waiting.mjs');
  const observePosix = ['darwin', 'linux'].includes(process.platform);
  const originalReady = new Map();
  const originalStarts = new Map();
  const lifetime = randomUUID();
  const childReady = `${marker}.child`;
  const rootReady = `${marker}.parent`;
  const readySource = destination => `writeFileSync(${JSON.stringify(`${destination}.tmp`)},
JSON.stringify({pid:process.pid,ppid:process.ppid,lifetime:${JSON.stringify(lifetime)},
observedAtMs:Date.now(),uptimeMs:Math.floor(process.uptime()*1000)}));
renameSync(${JSON.stringify(`${destination}.tmp`)},${JSON.stringify(destination)});`;
  const childSource = observePosix ?
    `const {writeFileSync,renameSync}=require('node:fs');${readySource(childReady)}setInterval(()=>{},1000)` :
    'setInterval(()=>{},1000)';
  await fs.writeFile(waiting, `import {writeFileSync,renameSync} from 'node:fs';
import {spawn} from 'node:child_process';
const child=spawn(process.execPath,['-e',${JSON.stringify(childSource)}],{stdio:'ignore'});
${observePosix ? readySource(rootReady) : ''}
process.stdout.write('Authorization: Bearer ');
process.stdout.write('fixture-secret-value\\n');
writeFileSync(${JSON.stringify(`${marker}.tmp`)},JSON.stringify({parent:process.pid,child:child.pid}));
renameSync(${JSON.stringify(`${marker}.tmp`)},${JSON.stringify(marker)});
setInterval(()=>{},1000);
`);
  const cancellation = new AbortController();
  const pending = f.run('cancelled', process.execPath, [waiting], { signal: cancellation.signal });
  t.after(async () => { cancellation.abort(); await pending; });
  const deadline = Date.now() + 20000;
  let pids;
  while (!pids) {
    try {
      const ready = JSON.parse(await fs.readFile(marker, 'utf8'));
      if (observePosix) {
        originalReady.set(ready.parent, JSON.parse(await fs.readFile(rootReady, 'utf8')));
        originalReady.set(ready.child, JSON.parse(await fs.readFile(childReady, 'utf8')));
      }
      pids = ready;
    }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      assert.ok(Date.now() < deadline, 'Owned validation process never reached its ready barrier');
      await delay(10);
    }
  }
  const observeOwned = async (phase, completedAtMs = 0) => {
    const queryStartedAtMs = Date.now();
    let query;
    try {
      query = await new Promise(resolve => childProcess.execFile('/bin/ps',
        ['-p', Object.values(pids).join(','), '-o', 'pid=', '-o', 'ppid=', '-o', 'pgid=',
          '-o', 'stat=', '-o', 'lstart='],
        { encoding: 'utf8', timeout: 1000, maxBuffer: 2048,
          env: { ...f.environment, LC_ALL: 'C', TZ: 'UTC' } },
        (error, stdout) => resolve({ error, stdout })));
    } catch (error) { query = { error, stdout: '' }; }
    const queryFinishedAtMs = Date.now();
    const rows = new Map();
    let valid = !query.error || query.error.code === 1 && !query.stdout.trim();
    for (const line of query.stdout.trim().split('\n').filter(Boolean)) {
      const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+([A-Za-z+<>=-]{1,16})\s+((?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d{2}:\d{2}:\d{2}\s+\d{4})\s*$/u.exec(line);
      const pid = Number(match?.[1]);
      if (!match || !Object.values(pids).includes(pid) || rows.has(pid)) { valid = false; break; }
      rows.set(pid, { ppid: Number(match[2]), pgid: Number(match[3]), state: match[4],
        start: match[5].replace(/\s+/gu, ' ') });
    }
    for (const pid of Object.values(pids)) {
      const row = valid ? rows.get(pid) : null;
      const ready = originalReady.get(pid);
      if (phase === 'before-cancel' && row) originalStarts.set(pid, row.start);
      const cause = query.error ? processDiagnostic(query.error) : null;
      t.diagnostic(JSON.stringify({
        kind: 'owned-cancellation-observation', phase, pid, completedAtMs,
        queryStartedAtMs, queryFinishedAtMs,
        timing: phase === 'before-cancel' ? 'before-trigger' : 'after-strict-failure-not-at-return',
        observation: !valid ? 'unknown' : row ? 'present-at-query' : 'no-row-at-query',
        ppid: row?.ppid ?? -1, pgid: row?.pgid ?? -1, state: row?.state ?? 'unknown',
        start: row?.start ?? 'unknown', startPrecision: 'one-second',
        originalStart: originalStarts.get(pid) ?? 'unknown',
        creationComparison: !row || !originalStarts.has(pid) ? 'unknown' :
          row.start === originalStarts.get(pid) ? 'same-start-second-not-unique-proof' : 'different-start',
        readyPid: Number.isSafeInteger(ready?.pid) ? ready.pid : -1,
        readyPpid: Number.isSafeInteger(ready?.ppid) ? ready.ppid : -1,
        readyAtMs: Number.isSafeInteger(ready?.observedAtMs) ? ready.observedAtMs : -1,
        readyUptimeMs: Number.isSafeInteger(ready?.uptimeMs) ? ready.uptimeMs : -1,
        lifetime: ready?.lifetime === lifetime ? lifetime : 'unknown',
        queryCode: cause?.code ?? 'OK',
        queryExitCode: Number.isInteger(query.error?.code) ? query.error.code : -1,
        queryErrorSha256: cause?.original.sha256 ?? 'none',
        queryErrorBytes: cause?.original.bytes ?? 0,
      }));
    }
  };
  if (observePosix) await observeOwned('before-cancel');
  cancellation.abort();
  const interrupted = await pending;
  const completedAtMs = Date.now();
  assert.equal(interrupted.complete, false);
  assert.match(interrupted.diagnostic, /cancelled/u);
  assert.ok(!interrupted.stdout.includes('fixture-secret-value'));
  const journal = await fs.readFile(path.join(f.reportDir, 'cancelled.journal.ndjson'), 'utf8');
  assert.ok(!journal.includes('fixture-secret-value'));
  assert.ok(journal.trim().split('\n').map(JSON.parse).some(row => row.kind === 'command-end' &&
    row.complete === false));
  try {
    for (const pid of Object.values(pids)) {
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' }, `Owned process ${pid} survived cancellation`);
    }
  } catch (error) {
    try {
      if (observePosix) await observeOwned('after-strict-failure', completedAtMs);
    } finally { throw error; }
  }
  for (const [index, order] of (process.platform === 'win32' ?
    ['stop-failure-before-exit', 'exit-before-stop-failure'] : ['signal-failure-before-exit']).entries()) {
    const directory = path.join(f.root, `stop-race-${index}`);
    await fs.mkdir(directory);
    const ready = path.join(directory, 'ready.json');
    const trigger = path.join(directory, 'emit-unsafe');
    const finish = path.join(directory, 'finish');
    const source = path.join(directory, 'owned.mjs');
    const unsafe = "{authorization:'fixture-stop-race'}\n";
    const tail = 'owned process completed naturally\n';
    await fs.writeFile(source, `import {existsSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
let emitted=false,finished=false;
writeFileSync(${JSON.stringify(ready)},JSON.stringify({pid:process.pid}));
while(!finished){
  if(!emitted&&existsSync(${JSON.stringify(trigger)})){
    emitted=true;process.stdout.write(${JSON.stringify(unsafe)});
  }
  if(!finished&&existsSync(${JSON.stringify(finish)})){
    finished=true;process.stdout.write(${JSON.stringify(tail)});
  }
  if(!finished)await delay(10);
}
`);
    const originalSpawn = childProcess.spawn;
    const originalKill = process.kill;
    let owned;
    let control;
    let observedStop;
    let rejectStop;
    const stopped = new Promise((resolve, reject) => { observedStop = resolve; rejectStop = reject; });
    const stopOutcome = stopped.then(() => null, error => error);
    const barrier = setTimeout(() => rejectStop(new Error('Owned stop request did not reach its barrier')), 20000);
    t.mock.method(childProcess, 'spawn', (command, args, options) => {
      if (process.platform === 'win32' && path.basename(command).toLowerCase() === 'taskkill.exe') {
        assert.ok(owned?.pid, 'A stop request may select only this actually spawned fixture');
        assert.deepEqual(args, ['/PID', String(owned.pid), '/T', '/F']);
        control = Object.assign(new EventEmitter(), { stderr: new PassThrough() });
        observedStop();
        return control;
      }
      const spawned = originalSpawn(command, args, options);
      if (command === process.execPath && args[0] === source) owned = spawned;
      return spawned;
    });
    if (process.platform !== 'win32') t.mock.method(process, 'kill', (pid, signal) => {
      if (owned && pid === -owned.pid && signal === 'SIGTERM') {
        observedStop();
        throw Object.assign(new Error('Owned fixture stop is unsupported'), { code: 'ENOTSUP' });
      }
      return originalKill(pid, signal);
    });
    syncBuiltinESMExports();
    const name = `stop-race-${index}`;
    const pending = f.run(name, process.execPath, [source]);
    const settled = pending.then(value => ({ value }), error => ({ error }));
    try {
      const deadline = Date.now() + 20000;
      for (;;) {
        try { await fs.readFile(ready); break; }
        catch (error) {
          if (error.code !== 'ENOENT') throw error;
          assert.ok(Date.now() < deadline, 'Owned process did not reach its ready barrier');
          await delay(10);
        }
      }
      assert.equal(JSON.parse(await fs.readFile(path.join(f.reportDir, `${name}.json`), 'utf8')).complete, false,
        'An in-flight command must retain a nonempty incomplete report before output or stop failures');
      await fs.writeFile(trigger, '', { flag: 'wx' });
      const stopFailure = await stopOutcome;
      if (stopFailure) throw stopFailure;
      clearTimeout(barrier);
      const closed = new Promise(resolve => owned.once('close', resolve));
      const failControl = () => {
        control.stderr.end('Operation not supported for the owned fixture tree.\n');
        control.emit('close', 1, null);
      };
      if (order === 'stop-failure-before-exit') failControl();
      if (order !== 'exit-before-stop-failure') {
        const deadline = Date.now() + 20000;
        let partial;
        let latest;
        while (!partial) {
          try {
            const reportPath = path.join(f.reportDir, `${name}.json`);
            // A pending Windows reader can deny the writer's bounded atomic replacement.
            const value = JSON.parse(process.platform === 'win32' ?
              readFileSync(reportPath, 'utf8') : await fs.readFile(reportPath, 'utf8'));
            latest = value;
            if (value.cleanup.outcome === 'uncertain') partial = value;
          } catch (error) {
            if (!(error instanceof SyntaxError)) throw error;
          }
          if (!partial) {
            if (Date.now() >= deadline) {
              const events = (await fs.readFile(path.join(f.reportDir, `${name}.journal.ndjson`), 'utf8'))
                .trim().split('\n').map(JSON.parse);
              assert.fail(`Uncertain cleanup did not retain its pending original report: ${
                JSON.stringify({ order, report: latest, events: events.map(event => ({
                  kind: event.kind, cleanup: event.cleanup, cause: event.cause,
                })) })}`);
            }
            await delay(10);
          }
        }
        assert.equal(partial.complete, false);
        assert.equal(partial.finishedAt, null);
        assert.equal(partial.pid, owned.pid);
        assert.equal(partial.originalOutput.stdout.sha256, fixtureSHA(Buffer.from(unsafe)));
      }
      await fs.writeFile(finish, '', { flag: 'wx' });
      if (order === 'exit-before-stop-failure') {
        await closed;
        failControl();
      }
      const result = await settled;
      if (result.error) throw result.error;
      const report = result.value;
      assert.equal(report.complete, false);
      assert.equal(report.exitCode, 0, 'Keep the actual natural exit distinct from failed cleanup/retention');
      assert.equal(report.cleanup.outcome, 'uncertain');
      assert.equal(report.cleanup.pid, owned.pid);
      assert.equal(report.cleanup.survivorsVerified, false);
      assert.ok(report.causes.some(cause => cause.type === 'output' && cause.code === 'UNSAFE'));
      assert.ok(report.causes.some(cause => cause.type === 'cleanup'));
      assert.equal(report.originalOutput.stdout.sha256, fixtureSHA(Buffer.from(unsafe + tail)));
      assert.equal(report.originalOutput.stdout.bytes, Buffer.byteLength(unsafe + tail));
      assert.ok(!report.stdout.includes('fixture-stop-race'));
      assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.reportDir, `${name}.json`), 'utf8')), report);
      const events = (await fs.readFile(path.join(f.reportDir, `${name}.journal.ndjson`), 'utf8'))
        .trim().split('\n').map(JSON.parse);
      assert.ok(events.some(event => event.kind === 'command-end' && event.complete === false &&
        event.cleanup.outcome === 'uncertain'));
      assert.throws(() => originalKill(owned.pid, 0), { code: 'ESRCH' });
    } finally {
      clearTimeout(barrier);
      await fs.writeFile(finish, '');
      if (control && control.listenerCount('close')) {
        control.stderr.end();
        control.emit('close', 1, null);
      }
      await settled;
      t.mock.restoreAll();
      syncBuiltinESMExports();
    }
  }
});

test('T-PRD018 command checkpoints recover Windows sharing conflicts without hiding permanent persistence failures', async t => {
  const f = await fixture(t);
  const source = path.join(f.root, 'checkpoint.mjs');
  const output = 'owned checkpoint output\n';
  await fs.writeFile(source, `process.stdout.write(${JSON.stringify(output)});\n`);
  const originalRename = fsPromises.rename;
  for (const mode of ['transient', 'permanent', 'nontransient']) {
    const name = `checkpoint-${mode}`;
    const reportPath = path.join(f.reportDir, `${name}.json`);
    const failure = Object.assign(new Error(`Owned checkpoint ${mode} replacement failure`),
      { code: mode === 'nontransient' ? 'EIO' : 'EPERM' });
    const attempts = [];
    let previous;
    let clock = 0;
    const mockedClock = t.mock.method(Date, 'now', () => clock);
    const mocked = t.mock.method(fsPromises, 'rename', async (staged, destination) => {
      if (destination === reportPath) {
        const bytes = readFileSync(staged);
        const snapshot = JSON.parse(bytes);
        if (snapshot.checkpoint.phase === 'finished') {
          assert.equal(snapshot.cleanup.rootExitObserved, true);
          previous ??= readFileSync(reportPath);
          attempts.push({ staged, sha256: fixtureSHA(bytes) });
          if (mode !== 'transient' || attempts.length === 1) {
            clock += 10;
            throw failure;
          }
        }
      }
      return originalRename(staged, destination);
    });
    syncBuiltinESMExports();
    try {
      if (mode === 'transient' && process.platform === 'win32') {
        const report = await f.run(name, process.execPath, [source]);
        assert.equal(report.complete, true);
        assert.equal(report.exitCode, 0);
        assert.deepEqual(report.causes, []);
        assert.equal(report.stdout, output);
        assert.equal(report.originalOutput.stdout.sha256, fixtureSHA(Buffer.from(output)));
        assert.deepEqual(JSON.parse(await fs.readFile(reportPath, 'utf8')), report);
        assert.equal(attempts.length, 2);
        assert.deepEqual(attempts[1], attempts[0], 'Retry the same flushed atomic snapshot');
      } else {
        await assert.rejects(f.run(name, process.execPath, [source]), error => error === failure);
        assert.deepEqual(await fs.readFile(reportPath), previous,
          'A failed replacement must preserve the previous incomplete checkpoint');
        assert.equal(JSON.parse(previous).complete, false);
        if (mode === 'nontransient' || process.platform !== 'win32') assert.equal(attempts.length, 1);
      }
      assert.ok(attempts.length > 0, 'The actual final command checkpoint must encounter the injected fault');
      for (const staged of new Set(attempts.map(attempt => attempt.staged))) {
        await assert.rejects(fs.stat(staged), { code: 'ENOENT' });
      }
      const retained = JSON.parse(await fs.readFile(reportPath, 'utf8'));
      const journal = await fs.readFile(path.join(f.reportDir, `${name}.journal.ndjson`));
      const reference = retained.checkpoint.originalJournalPrefix;
      assert.equal(fixtureSHA(journal.subarray(0, reference.bytes)), reference.sha256);
      const events = journal.toString('utf8').trim().split('\n').map(JSON.parse);
      assert.equal(events.at(-1).kind, 'command-end',
        'A final persistence failure must not start another stop or checkpoint after command closure');
      assert.equal(retained.cleanup.requested, false);
      assert.ok(Number.isSafeInteger(retained.pid));
      assert.throws(() => process.kill(retained.pid, 0), { code: 'ESRCH' });
    } finally {
      mocked.mock.restore();
      mockedClock.mock.restore();
      syncBuiltinESMExports();
    }
  }
});

const readRuleset = async name =>
  JSON.parse(await fs.readFile(path.join(repositoryRoot, '.github', 'rulesets', `${name}.json`), 'utf8'));
const ruleParameters = (ruleset, type) => ruleset.rules.find(rule => rule.type === type)?.parameters;
const checkoutPin = 'actions/checkout@11d5960a326750d5838078e36cf38b85af677262';

function editedWorkflows(workflows, file, edit) {
  const changed = structuredClone(workflows);
  const selected = changed.find(item => item.file === `.github/workflows/${file}`);
  const contents = edit(selected.contents.replace(/\r\n/gu, '\n'));
  assert.notEqual(contents, selected.contents, `${file}: the edit must change the workflow`);
  selected.contents = contents;
  return changed;
}

async function ciDocuments() {
  const { blockers, workflows } = inspectWorkflowPolicy(await readWorkflowPolicySources(repositoryRoot));
  assert.deepEqual(blockers, []);
  const documents = Object.fromEntries(workflows.map(item => [path.posix.basename(item.file), item.document]));
  return { ci: documents['ci.yml'], native: documents['native-tests.yml'], coverage: documents['coverage.yml'], documents };
}

test('T-PRD024 every change to main needs the approval of the owner', async () => {
  const owners = (await fs.readFile(path.join(repositoryRoot, '.github', 'CODEOWNERS'), 'utf8')).split('\n')
    .filter(line => line.trim() && !line.startsWith('#'));
  assert.deepEqual(owners, ['* @urmich'], 'Every file has the owner as its only code owner');
  const approval = await readRuleset('owner-approval');
  assert.equal(approval.enforcement, 'active');
  assert.deepEqual(approval.conditions.ref_name, { exclude: [], include: ['~DEFAULT_BRANCH'] });
  const rule = ruleParameters(approval, 'pull_request');
  assert.equal(rule.required_approving_review_count, 1);
  assert.equal(rule.require_code_owner_review, true);
  assert.equal(rule.dismiss_stale_reviews_on_push, true, 'An approval counts only for the commits that were reviewed');
  // GitHub does not let authors approve their own pull request. Role 5 is the repository
  // administrator, which in a personal repository is only the owner.
  assert.deepEqual(approval.bypass_actors, [{ actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'pull_request' }]);
});

test('T-PRD027 nobody, including the owner, can merge without passing checks', async () => {
  const main = await readRuleset('main');
  assert.equal(main.enforcement, 'active');
  assert.deepEqual(main.bypass_actors, [], 'The owner exception covers the second approval, never the tests');
  assert.deepEqual(main.conditions.ref_name, { exclude: [], include: ['~DEFAULT_BRANCH'] });
  for (const type of ['deletion', 'non_fast_forward', 'pull_request']) assert.ok(main.rules.some(rule => rule.type === type), type);
  const checks = ruleParameters(main, 'required_status_checks');
  assert.equal(checks.strict_required_status_checks_policy, true, 'The tests must have run on the current main');
  const { ci, coverage } = await ciDocuments();
  assert.deepEqual(checks.required_status_checks, [ci.jobs['all-tests-passed'].name, coverage.jobs.coverage.name]
    .map(context => ({ context, integration_id: 15368 })), 'The rules name the checks that GitHub Actions reports');
});

test('T-PRD080 an unresolved conversation blocks every merge', async () => {
  for (const name of ['main', 'owner-approval']) {
    assert.equal(ruleParameters(await readRuleset(name), 'pull_request').required_review_thread_resolution, true, name);
  }
});

test('T-PRD022 workflow policy accepts only pinned actions and minimal permissions', async () => {
  const workflows = await readWorkflowPolicySources(repositoryRoot);
  assert.equal(inspectWorkflowPolicy(workflows).complete, true);
  for (const [file, edit, code] of [
    ['ci.yml', text => text.replace(checkoutPin, '"actions/checkout@v4"'), 'UNPINNED_ACTION'],
    ['ci.yml', text => text.replace(checkoutPin, `"unknown/action@${'f'.repeat(40)}"`), 'UNAPPROVED_ACTION'],
    ['ci.yml', text => text.replace('permissions:\n  contents: read', 'permissions: {"contents": "read", "id-token": "write"} # real grant'), 'EXCESS_WORKFLOW_PERMISSION'],
    ['ci.yml', text => text.replace('permissions:\n  contents: read', 'permissions: "write-all"'), 'UNSUPPORTED_PERMISSIONS'],
    ['ci.yml', text => text.replace('permissions:\n  contents: read', 'permissions: &grants {contents: read}'), 'UNSUPPORTED_WORKFLOW_YAML'],
    ['ci.yml', text => text.replace(checkoutPin, "'./.github/actions/../../untrusted'"), 'UNSAFE_LOCAL_ACTION'],
    ['ci.yml', text => text.replace(checkoutPin, "'./.github/actions/missing'"), 'MISSING_LOCAL_DEPENDENCY'],
    ['ci.yml', text => text.replace('  all-tests-passed:\n', '  unadopted-job:\n'), 'UNADOPTED_JOB_ROLE'],
    ['native-tests.yml', text => text.replace(checkoutPin, '"actions/checkout@v4"'), 'UNPINNED_ACTION'],
    ['native-tests.yml', text => text.replace('permissions:\n  contents: read', 'permissions:\n  contents: write'), 'EXCESS_WORKFLOW_PERMISSION'],
    ['release.yml', text => text.replace('persist-credentials: false', 'persist-credentials: true'), 'PERSISTED_CHECKOUT_CREDENTIALS'],
    ['release.yml', text => text.replace(checkoutPin, `actions/cache@${'a'.repeat(40)}`), 'PRIVILEGED_CACHE_RESTORE'],
  ]) {
    const { complete, blockers } = inspectWorkflowPolicy(editedWorkflows(workflows, file, edit));
    assert.equal(complete, false);
    assert.ok(blockers.some(item => item.file === `.github/workflows/${file}` && item.code === code),
      `${code}: ${JSON.stringify(blockers)}`);
  }
  const commented = structuredClone(workflows);
  commented[0].contents += '\n# permissions: write-all\n# uses: actions/checkout@v4\n';
  assert.equal(inspectWorkflowPolicy(commented).complete, true, 'Comments grant nothing');
  const called = inspectWorkflowPolicy(editedWorkflows(workflows, 'ci.yml', text =>
    text.replace('uses: ./.github/workflows/copilot-cli.yml', 'uses: ./.github/workflows/npm-publish.yml')));
  for (const code of ['PRODUCER_PRIVILEGED_CALLEE', 'CALLEE_PERMISSION_ESCALATION']) {
    assert.ok(called.blockers.some(item => item.file === '.github/workflows/npm-publish.yml' && item.code === code), code);
  }
  const nested = editedWorkflows(workflows, 'ci.yml', text =>
    text.replace(checkoutPin, "'./.github/actions/controlled-policy-fixture'"));
  const action = { file: '.github/actions/controlled-policy-fixture/action.yml',
    contents: 'name: Controlled policy fixture\nruns:\n  using: composite\n  steps:\n' +
      "    - uses: 'actions/checkout@v4'\n      with: {persist-credentials: false}\n" };
  nested.push(action);
  assert.ok(inspectWorkflowPolicy(nested).blockers.some(item => item.file === action.file && item.code === 'UNPINNED_ACTION'));
  action.contents = action.contents.replace('actions/checkout@v4', './.github/actions/controlled-policy-fixture');
  assert.ok(inspectWorkflowPolicy(nested).blockers.some(item => item.file === action.file && item.code === 'WORKFLOW_REFERENCE_CYCLE'));
});

test('T-PRD020 pull requests, also from forks, run without secrets, write access or a real home directory', async () => {
  const workflows = await readWorkflowPolicySources(repositoryRoot);
  for (const [file, edit, code] of [
    ['ci.yml', text => text.replace('  source:\n', '  source:\n    permissions: {"contents": "write", "id-token": "write"}\n'), 'EXCESS_JOB_PERMISSION'],
    ['ci.yml', text => text.replace('    env:\n', '    env:\n      NPM_TOKEN: ${{ secrets.NPM_TOKEN }}\n'), 'UNAPPROVED_SECRET'],
    ['ci.yml', text => text.replace('    env:\n', '    env:\n      COPILOT_HOME: ~/.copilot\n'), 'UNOWNED_INSTALLATION_TARGET'],
    ['ci.yml', text => text.replace('    env:\n', '    env:\n      CLAUDE_CONFIG_DIR: ~/.claude\n'), 'UNOWNED_INSTALLATION_TARGET'],
    ['ci.yml', text => text.replace('    uses: ./.github/workflows/copilot-cli.yml\n',
      '    uses: ./.github/workflows/copilot-cli.yml\n    secrets: inherit\n'), 'INHERITED_SECRETS'],
    ['native-tests.yml', text => text.replace('--candidate-dir .test-data/frozen-candidate', '--candidate-dir ~/.copilot'), 'UNOWNED_INSTALLATION_TARGET'],
    ['coverage.yml', text => text.replace('permissions:\n  contents: read', 'permissions:\n  contents: read\n  pull-requests: write'), 'EXCESS_WORKFLOW_PERMISSION'],
  ]) {
    assert.ok(inspectWorkflowPolicy(editedWorkflows(workflows, file, edit)).blockers.some(item =>
      item.file === `.github/workflows/${file}` && item.code === code), code);
  }
});

test('T-PRD021 no workflow runs pull request code with privileges', async () => {
  const { documents } = await ciDocuments();
  for (const [file, { permissions, jobs }] of Object.entries(documents)) {
    for (const granted of [permissions, ...Object.values(jobs).map(job => job.permissions)]) {
      assert.ok(!['statuses', 'checks'].some(name => granted?.[name] === 'write'), `${file}: GitHub alone reports the results of checks`);
    }
  }
  for (const [file, { on }] of Object.entries(documents)) for (const event of Object.keys(on)) {
    assert.ok(['pull_request', 'push', 'workflow_dispatch', 'workflow_call'].includes(event),
      `${file}: ${event} would run with the privileges of main after a pull request event`);
  }
  assert.deepEqual(Object.entries(documents).filter(([, { on }]) => Object.hasOwn(on, 'pull_request')).map(([file]) => file).sort(),
    ['ci.yml', 'coverage.yml']);
  const workflows = await readWorkflowPolicySources(repositoryRoot);
  for (const event of ['pull_request_target', 'workflow_run']) {
    assert.ok(inspectWorkflowPolicy(editedWorkflows(workflows, 'coverage.yml', text => text.replace('  pull_request:\n', `  ${event}:\n`)))
      .blockers.some(item => item.code === 'UNSAFE_WORKFLOW_EVENT'), event);
  }
});

test('T-PRD020 one required check waits for every job and starts the units of a system before its other tests', async () => {
  const { ci, native } = await ciDocuments();
  const { version } = JSON.parse(await fs.readFile(path.join(repositoryRoot, 'package.json'), 'utf8'));
  assert.notEqual(previousReleasePins(ci.jobs.source.env, 'fixture/repo', { required: true }).version, version,
    'The upgrade tests need an earlier release than the candidate');
  assert.equal(ci.on.pull_request, null, 'GitHub starts a run for new commits, not for an edited description');
  const gate = ci.jobs['all-tests-passed'];
  assert.equal(gate.if, '${{ always() }}', 'GitHub counts a skipped required check as passed');
  assert.deepEqual([...gate.needs].sort(), Object.keys(ci.jobs).filter(id => id !== 'all-tests-passed').sort());
  assert.match(gate.steps[0].run, /all\(\.\[\]; \.result == "success"\)/u);
  assert.equal(gate.steps[0].env.RESULTS, '${{ toJSON(needs) }}');
  assert.match(gate.steps.at(-1).run, /^node scripts\/ci\.mjs verify /u);
  assert.ok(gate.steps.every(step => step.if === undefined && step['continue-on-error'] === undefined));

  const parts = planParts(await nativeDefinitionInputs('linux-x64', 'pr'));
  const hosts = {
    'linux-x64': { runner: 'ubuntu-24.04', availableParallelism: 4, totalMemoryBytes: 16760344576 },
    'windows-x64': { runner: 'windows-2022', availableParallelism: 4, totalMemoryBytes: 17174360064 },
    'macos-arm64': { runner: 'macos-15', availableParallelism: 3, totalMemoryBytes: 7516192768 },
    'macos-x64': { runner: 'macos-15-intel', availableParallelism: 4, totalMemoryBytes: 15032385536 },
  };
  for (const [target, { runner, ...host }] of Object.entries(hosts)) {
    for (const [kind, needs] of [['units', 'source'], ['tests', ['source', `${target}-units`]]]) {
      const job = ci.jobs[`${target}-${kind}`];
      assert.equal(job.uses, './.github/workflows/native-tests.yml');
      assert.deepEqual(job.needs, needs);
      assert.equal(job.if, undefined);
      assert.equal(job.with.target, target);
      assert.equal(job.with.runner, runner);
      assert.equal(job.with.architecture, target.split('-')[1]);
      assert.equal(job.with.parts, `\${{ toJSON(fromJSON(needs.source.outputs.parts)['${target}'].${kind}) }}`);
      assert.equal(nativeResourceFacts({ ...host, configuredWorkers: job.with.workers }).workerCapacity, Number(job.with.workers));
    }
    assert.deepEqual(parts[target].units.map(part => part.role), [`${target}-framework-units`]);
    assert.deepEqual(parts[target].tests.map(part => part.role), ['body-0', 'body-1', 'body-2']
      .map(shard => `${target}-framework-${shard}`).concat(target.startsWith('macos-') ? [`${target}-homebrew`] : []));
  }
  assert.deepEqual(Object.values(parts).flatMap(({ units, tests }) => [...units, ...tests]).map(part => part.role).sort(),
    nativePrParts.map(part => part.role).sort());

  const { steps, strategy, env } = native.jobs.native;
  assert.equal(strategy['fail-fast'], false, 'One failing part must not hide the results of the others');
  assert.equal(strategy.matrix.include, '${{ fromJSON(inputs.parts) }}');
  assert.equal(env.SDLC_TEST_WORKERS, '${{ inputs.workers }}');
  const index = name => steps.findIndex(step => step.name === name);
  assert.ok(index('Provision isolated native toolchain') < index('Retain native bootstrap diagnostics') &&
    index('Retain native bootstrap diagnostics') < index('Execute native validation') &&
    index('Execute native validation') < index('Retain native validation evidence'));
  for (const name of ['Retain native bootstrap diagnostics', 'Retain native validation evidence', 'Retain native cleanup diagnostics']) {
    const step = steps[index(name)];
    assert.match(step.if, /always\(\)/u);
    assert.match(step.with.name, /\$\{\{ matrix\.role \}\}-\$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}$/u);
  }
  const cleanup = steps[index('Remove owned short Homebrew prefix')];
  assert.match(cleanup.if, /always\(\)/u);
  assert.equal(cleanup['continue-on-error'], undefined, 'A Homebrew folder that stays behind fails its job');

  // The programs must understand the exact command lines of the workflows, for every part.
  const command = (step, script, variables) => {
    const [line, found] = [step.run.trim(), step.run.trim().match(new RegExp(`node scripts/${script} (.*)$`, 'su'))];
    assert.ok(found, line);
    return Object.entries(variables).reduce((text, [name, value]) => text.replaceAll(name, value), found[1])
      .replaceAll('"', '').trim().split(/\s+/u);
  };
  for (const [target, { units, tests }] of Object.entries(parts)) for (const { role, options } of [...units, ...tests]) {
    const { component, shard } = nativePrParts.find(part => part.role === role);
    const variables = { $NATIVE_TARGET: target, $SDLC_NATIVE_ROLE: role, '${{ matrix.options }}': options };
    const selected = { target, profile: 'pr', component, ...(shard === undefined ? {} : { shard }) };
    const directory = `.test-data/bootstrap-${role}`;
    assert.deepEqual(parseNativeToolchainOptions(command(steps[index('Provision isolated native toolchain')], 'native-toolchain.mjs', variables)),
      { cleanup: false, request: { ...selected, outputDir: directory, role } });
    assert.deepEqual(parseNativeToolchainOptions(command(cleanup, 'native-toolchain.mjs', variables)),
      { cleanup: true, request: { target, outputDir: directory } });
    const execution = parseNativeOptions(command(steps[index('Execute native validation')], 'native-validation.mjs', variables));
    assert.deepEqual(execution, { ...selected, candidateDir: '.test-data/frozen-candidate', buildCandidate: false,
      evidenceDir: `.test-data/native-${role}` });
  }
});

test('T-PRD014 the tool setup accepts its options in any order and refuses an incomplete request', () => {
  const part = ['--profile', 'pr', '--component', 'framework', '--framework-shard', 'units', '--role', 'linux-x64-framework-units'];
  const base = ['--target', 'linux-x64', '--output-dir', 'tools'];
  const request = { target: 'linux-x64', outputDir: 'tools' };
  assert.deepEqual(parseNativeToolchainOptions(base), { cleanup: false, request });
  assert.deepEqual(parseNativeToolchainOptions([...base, '--cleanup']), { cleanup: true, request });
  assert.deepEqual(parseNativeToolchainOptions([...part, ...base]), parseNativeToolchainOptions([...base, ...part]));
  for (const args of [[], base.slice(2), [...base, '--target', 'macos-x64'], [...base, '--unknown', 'x'], [...base, 'extra'],
    [...base, '--role', 'linux-x64-framework-units'], [...base, ...part.slice(2)], ['--cleanup', ...base, ...part],
    [...base, ...part.filter(value => !['--framework-shard', 'units'].includes(value))],
    [...base, '--profile', 'pr', '--component', 'homebrew', '--framework-shard', 'units', '--role', 'macos-x64-homebrew']]) {
    assert.throws(() => parseNativeToolchainOptions(args), { code: 'INPUT' }, args.join(' '));
  }
});

test('T-PRD016 the evidence of a run has exactly one newest result for every part', () => {
  const names = nativePrParts.map(part => `native-evidence-${part.role}-101-1`);
  const selected = selectEvidence([...names, 'native-evidence-linux-x64-framework-body-1-101-3',
    'native-evidence-linux-x64-framework-body-1-101-2'], { runId: '101' });
  assert.equal(selected.size, 18);
  assert.deepEqual(selected.get('linux-x64-framework-body-1'),
    { name: 'native-evidence-linux-x64-framework-body-1-101-3', attempt: 3 });
  assert.equal(selected.get('macos-x64-homebrew').attempt, 1, 'A part that passed before keeps its result');
  assert.throws(() => selectEvidence(names.slice(1), { runId: '101' }), /Missing test evidence: linux-x64-framework-units/u);
  for (const name of ['native-evidence-linux-x64-framework-units-102-1', 'native-evidence-linux-x64-framework-body-9-101-1',
    'native-evidence-linux-x64-framework-units-101-0', 'unrelated']) {
    assert.throws(() => selectEvidence([...names, name], { runId: '101' }), { code: 'EVIDENCE' }, name);
  }
});

test('T-PRD016 all parts of one run pass together, and a missing, failed, swapped or foreign part does not', () => {
  const fixture = nativePullRequestFixture({ attempts: { 'macos-x64-framework-body-0': 2 },
    configuredWorkers: part => part.shard === 'units' ? '4' : '14' });
  const { source, candidate, revisions, parts: evaluations } = fixture;
  const options = { sourceRevision: revisions.merge, artifacts: nativeArtifacts(candidate),
    executions: evaluations, inventory: source.inventory, plan: source.plan, goSources: source.goSources,
    bootstrapProtocol: nativeBootstrapProtocol };
  const passed = aggregateNativeReadiness(evaluations, options);
  assert.equal(passed.status, 'Passed', passed.blockers.join('; '));
  assert.equal(passed.requiredParts.length, 18);
  for (const [changed, reason] of [
    [evaluations.slice(1), /Missing required native linux-x64-framework-units/u],
    [[...evaluations, evaluations[0]], /Duplicate/u],
    [evaluations.map((part, index) => index === 1 ? { ...part, evaluation: evaluations[2].evaluation } : part), /linux-x64-framework-body-0/u],
    [evaluations.map((part, index) => index === 3 ? { ...part, target: 'windows-x64' } : part), /./u],
  ]) {
    const result = aggregateNativeReadiness(changed, options);
    assert.equal(result.status, 'NotRun');
    assert.match(result.blockers.join('; '), reason);
  }
  const foreign = nativePullRequestFixture();
  const other = foreign.parts[0];
  other.context = { ...other.context, producer: { ...other.context.producer, executionRef: '102' } };
  assert.throws(() => aggregateNativeReadiness(evaluations, { ...options,
    executions: evaluations.map((part, index) => index === 0 ? { ...part, context: other.context } : part) }),
  { code: 'EVIDENCE' }, 'Parts of two runs cannot complete one another');
});

test('T-PRD001 a planned CI test without an implementation is reported', () => {
  const plan = tests => JSON.stringify({ tests: tests.map(test => ({ location: 'github-pr-matrix', implementation: 'test/a.test.mjs', ...test })) });
  const inventory = { cases: [{ name: 'T-1 direct', parents: [] }, { name: 'nested', parents: ['T-2 parent'] },
    { name: 'declared', parents: [], plannedCases: ['T-3'] }] };
  assert.deepEqual(unimplementedPlannedTests({ inventory, plan: plan([{ id: 'T-1' }, { id: 'T-2' }, { id: 'T-3' },
    { id: 'T-4', implementation: 'procedure: section-6-benchmark' }, { id: 'T-5', location: 'provider-policy' },
    { id: 'T-6', outOfScope: true }]) }), []);
  assert.deepEqual(unimplementedPlannedTests({ inventory, plan: plan([{ id: 'T-1' }, { id: 'T-7' }]) }), ['T-7']);
});

test('T-PRD085 the coverage check reads the description itself and accepts no dropped criterion', async t => {
  const requirements = criteria => '# Requirements\n\n### FR-200: Preserve records\n\n**Definition of Done**\n\n' +
    criteria.map(id => `- ${id}: Preserve original state.\n`).join('');
  const testPlan = conditions => JSON.stringify({ tests: [{ id: 'T-1', requirements: ['FR-200'], conditions,
    environment: 'local', level: 'integration', checkpoint: 'pre-review', mode: 'automated', owner: 'agent',
    location: 'development-machine', expected: 'The original record stays', status: 'NotRun',
    implementation: 'test/orders.test.mjs#orders preserve state' }] });
  const source = (revision, criteria, planned = criteria) => ({ repositoryId: 'primary', sourceRevision: revision.repeat(40),
    requirements: [{ artifactId: 'public-readiness', path: 'docs/requirements.md', contents: requirements(criteria) }],
    testPlans: [{ artifactId: 'public-readiness', path: 'docs/test-plan.md', contents: testPlan(planned) }] });
  const describe = input => `Human text\n\n${renderCoverageSection(prepareCoverage(input))}\n`;
  const base = source('b', ['AC-200.1']);
  const head = source('a', ['AC-200.1', 'AC-200.2']);
  assert.deepEqual(checkCoverage({ body: describe(head), head, base }), { complete: true, diagnostics: [] });
  const codes = options => {
    const { complete, diagnostics } = checkCoverage({ head, base, ...options });
    assert.equal(complete, false);
    return diagnostics.map(item => item.code);
  };
  assert.deepEqual(codes({ body: null }), ['COVERAGE'], 'A deleted description');
  assert.deepEqual(codes({ body: 'Human text only' }), ['COVERAGE']);
  assert.deepEqual(codes({ body: describe(head).repeat(2) }), ['COVERAGE'], 'Two coverage tables');
  assert.deepEqual(codes({ body: describe(source('c', ['AC-200.1', 'AC-200.2'])) }), ['STALE_SOURCE'], 'A table of another commit');
  assert.ok(codes({ body: describe(source('a', ['AC-200.1'])) }).includes('COVERAGE_MISMATCH'));
  const uncovered = source('a', ['AC-200.1', 'AC-200.2'], ['AC-200.1']);
  assert.ok(codes({ head: uncovered, body: describe(uncovered) }).includes('UNCOVERED_CRITERIA'));
  const narrowed = source('a', ['AC-200.2']);
  assert.deepEqual(codes({ head: narrowed, body: describe(narrowed) }), ['DROPPED_CRITERIA']);

  const directory = path.join(repositoryRoot, '.test-data', `coverage-event-${randomUUID()}`);
  await fs.mkdir(directory, { recursive: true });
  t.after(() => fs.rm(directory, { recursive: true }));
  const event = path.join(directory, 'event.json');
  const revision = childProcess.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repositoryRoot, encoding: 'utf8' }).trim();
  await fs.writeFile(event, JSON.stringify({ pull_request: { body: null, head: { sha: revision }, base: { sha: revision } } }));
  const result = childProcess.spawnSync(process.execPath, [path.join(repositoryRoot, 'scripts', 'ci.mjs'), 'coverage'],
    { encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: event, GITHUB_STEP_SUMMARY: path.join(directory, 'summary.md') } });
  assert.equal(result.status, 1, result.stderr);
  assert.match(await fs.readFile(path.join(directory, 'summary.md'), 'utf8'), /Requirements coverage: Failed[\s\S]*no coverage section/u);
});

test('T-PRD020 required source safety scans complete committed definitions before native bootstrap', async t => {
  const workflows = await readWorkflowPolicySources(repositoryRoot);
  const inspected = inspectWorkflowPolicy(workflows);
  assert.equal(inspected.complete, true, JSON.stringify(inspected.blockers));
  const ci = inspected.workflows.find(item => item.file === '.github/workflows/ci.yml').document;
  const steps = ci.jobs.source.steps;
  const checks = steps.filter(step => step.run === 'node scripts/validate-native-source.mjs');
  assert.equal(checks.length, 1, 'Required source freeze must run the committed source-safety guard');
  const check = checks[0];
  assert.equal(check.if, undefined);
  assert.equal(check['continue-on-error'], undefined);
  assert.equal(check.env.EXPECTED_SOURCE_COMMIT, '${{ github.sha }}');
  const index = steps.indexOf(check);
  for (const name of ['Check out exact candidate', 'Materialize committed source bytes', 'Select pinned native Node']) {
    assert.ok(steps.findIndex(step => step.name === name) < index);
  }
  for (const name of ['Split the tests into parts', 'Select pinned native Go',
    'Select pinned native CPython', 'Provision isolated native toolchain', 'Freeze exact source candidate']) {
    assert.ok(index < steps.findIndex(step => step.name === name));
  }
  assert.equal(inspected.workflows.flatMap(({ document }) => Object.values(document.jobs ?? {}))
    .flatMap(job => job.steps ?? []).filter(step => step.run === check.run).length, 1, 'Do not repeat the scan in native parts');
  const checkout = steps.find(step => step.name === 'Check out exact candidate');
  assert.equal(checkout.with.ref, '${{ github.sha }}');
  assert.equal(checkout.with['persist-credentials'], false);

  const f = await fixture(t);
  const sourceRoot = path.join(f.root, 'source');
  const hooks = path.join(f.root, 'hooks');
  await fs.mkdir(sourceRoot);
  await fs.mkdir(hooks);
  const environment = { ...f.environment, GIT_AUTHOR_NAME: 'Owned CI source fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_NAME: 'Owned CI source fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.invalid' };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE',
    'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES']) delete environment[key];
  const git = (args, { cwd = sourceRoot, input } = {}) => childProcess.execFileSync('git',
    ['-c', `core.hooksPath=${hooks}`, ...args],
    { cwd, env: environment, input, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trimEnd();
  const tracked = git(['ls-files', '--stage', '-z'], { cwd: repositoryRoot }).split('\0').filter(Boolean);
  const modes = new Map(tracked.map(row => {
    const match = /^(100644|100755) [a-f0-9]+ 0\t([\s\S]+)$/u.exec(row);
    assert.ok(match, 'Source fixture requires literal merged files');
    return [match[2], match[1]];
  }));
  for (const file of git(['ls-files', '--others', '--exclude-standard', '-z'],
    { cwd: repositoryRoot }).split('\0').filter(Boolean)) {
    if (/^(?:scripts|src)\//u.test(file)) modes.set(file, '100644');
  }
  for (const file of modes.keys()) {
    const original = path.join(repositoryRoot, ...file.split('/'));
    const info = await fs.lstat(original);
    assert.ok(info.isFile() && !info.isSymbolicLink());
    const selected = path.join(sourceRoot, ...file.split('/'));
    await fs.mkdir(path.dirname(selected), { recursive: true });
    await fs.copyFile(original, selected);
  }
  const archived = 'docs/ci-source-safety-fixture.md';
  const archivedContents = '\ufeffLiteral committed source\r\n';
  await fs.writeFile(path.join(sourceRoot, ...archived.split('/')), archivedContents);
  modes.set(archived, '100644');
  git(['init', '--quiet']);
  const commit = () => {
    const files = [...modes.keys()].sort();
    const hashes = git(['hash-object', '-w', '--no-filters', '--stdin-paths'],
      { input: files.map(file => JSON.stringify(file)).join('\n') + '\n' }).split('\n');
    assert.equal(hashes.length, files.length);
    git(['update-index', '-z', '--index-info'],
      { input: files.map((file, i) => `${modes.get(file)} ${hashes[i]}\t${file}\0`).join('') });
    const revision = git(['commit-tree', git(['write-tree']), '-m', 'Owned exact source fixture']);
    git(['update-ref', 'HEAD', revision]);
    return revision;
  };
  const revision = commit();
  const sourceFiles = [];
  for (const file of [...modes.keys()].sort()) {
    if (!/^(?:test|src|scripts|cmd|packaging|assets|docs|bin|\.github\/(?:workflows|actions))\//u.test(file) &&
      !['package.json', '.github/release-requirements.txt'].includes(file)) continue;
    const bytes = await fs.readFile(path.join(sourceRoot, ...file.split('/')));
    try { sourceFiles.push({ file, contents: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) }); }
    catch (error) { if (error.code !== 'ERR_ENCODING_INVALID_ENCODED_DATA') throw error; }
  }
  const scan = (name, expected = git(['rev-parse', 'HEAD'])) => f.run(name, process.execPath,
    [path.join(sourceRoot, 'scripts', 'validate-native-source.mjs')], {
      cwd: sourceRoot, environment: { ...environment, EXPECTED_SOURCE_COMMIT: expected,
        GITHUB_REPOSITORY_ID: '17' },
    });
  const positive = await scan('source-safety-positive');
  assert.equal(positive.exitCode, 0, positive.stdout + positive.stderr);
  const summary = JSON.parse(positive.stdout);
  assert.equal(summary.status, 'Passed');
  assert.equal(summary.source.revision, revision);
  assert.equal(summary.sourceFileCount, sourceFiles.length);
  assert.equal(summary.sourceDigest, digest(sourceFiles), 'Scan exact complete archive bytes, including BOM and CRLF');
  const mismatch = await scan('source-safety-wrong-candidate', 'f'.repeat(40));
  assert.notEqual(mismatch.exitCode, 0);
  assert.match(mismatch.stderr, /selected source commit/u);
  const token = 'gh' + 'p_' + 'Z'.repeat(36);
  await fs.appendFile(path.join(sourceRoot, ...archived.split('/')), token);
  const dirty = await scan('source-safety-dirty');
  assert.notEqual(dirty.exitCode, 0);
  assert.match(dirty.stderr, /committed byte/u);
  commit();
  const unsafe = await scan('source-safety-unsafe-archive');
  assert.notEqual(unsafe.exitCode, 0);
  assert.match(unsafe.stderr, /credential-shaped material/u);
  assert.equal((unsafe.stdout + unsafe.stderr).includes(token), false, 'Unsafe source bytes must not leak into diagnostics');
  const usernameToken = 'gh' + 'p_' + 'a'.repeat(36);
  const encodedUsername = [...usernameToken].map(character =>
    `%${character.charCodeAt(0).toString(16).padStart(2, '0')}`).join('');
  await fs.writeFile(path.join(sourceRoot, ...archived.split('/')), archivedContents);
  await fs.appendFile(path.join(sourceRoot, ...archived.split('/')),
    `https://${encodedUsername}@downloads.example.net/public-input\n`);
  commit();
  const unsafeUsername = await scan('source-safety-unsafe-encoded-username');
  assert.notEqual(unsafeUsername.exitCode, 0);
  assert.match(unsafeUsername.stderr, /credential-(?:shaped material|bearing URL)/u);
  const diagnostic = unsafeUsername.stdout + unsafeUsername.stderr;
  assert.equal(diagnostic.includes(usernameToken), false, 'Decoded username credentials must not leak into diagnostics');
  assert.equal(diagnostic.includes(encodedUsername), false, 'Encoded username credentials must not leak into diagnostics');
  await fs.writeFile(path.join(sourceRoot, ...archived.split('/')), archivedContents);
  await fs.appendFile(path.join(sourceRoot, ...archived.split('/')),
    `https://downloads.example.net/public-input?view=${encodedUsername}\n`);
  commit();
  const unsafeView = await scan('source-safety-unsafe-encoded-view');
  assert.notEqual(unsafeView.exitCode, 0);
  assert.match(unsafeView.stderr, /credential-(?:shaped material|bearing URL)/u);
  const viewDiagnostic = unsafeView.stdout + unsafeView.stderr;
  assert.equal(viewDiagnostic.includes(usernameToken), false, 'Decoded query credentials must not leak into diagnostics');
  assert.equal(viewDiagnostic.includes(encodedUsername), false, 'Encoded query credentials must not leak into diagnostics');
});

// Which jobs GitHub starts, and with what result. `outcomes` names the jobs that do not succeed.
function workflowResults(jobs, { inputs = {}, outcomes = {} } = {}) {
  const results = {};
  const needsOf = id => [jobs[id].needs ?? []].flat();
  const ancestors = id => needsOf(id).flatMap(need => [need, ...ancestors(need)]);
  let cancelled = false;
  while (Object.keys(results).length < Object.keys(jobs).length) {
    const id = Object.keys(jobs).find(name => !Object.hasOwn(results, name) &&
      needsOf(name).every(need => Object.hasOwn(results, need)));
    assert.ok(id, 'The jobs must not wait for each other');
    const condition = String(jobs[id].if ?? 'success()').replace(/^\$\{\{\s*(.*?)\s*\}\}$/u, '$1');
    const status = {
      always: () => true,
      cancelled: () => cancelled,
      // Every earlier job counts, not only the ones in `needs`. A skipped job is no success.
      success: () => !cancelled && ancestors(id).every(name => results[name] === 'success'),
      failure: () => !cancelled && ancestors(id).some(name => results[name] === 'failure'),
    };
    const expression = condition
      .replace(/needs\.([\w-]+)\.result/gu, (_, need) => {
        assert.ok(needsOf(id).includes(need), `${id} can only read the jobs in its needs`);
        return JSON.stringify(results[need]);
      })
      .replace(/inputs\.(\w+)/gu, (_, name) => JSON.stringify(inputs[name] ?? ''));
    assert.match(expression, /^(?:"[^"]*"|'[^']*'|always\(\)|cancelled\(\)|success\(\)|failure\(\)|&&|\|\||[!=]=|[!()\s])+$/u,
      `Unknown part in the condition of ${id}`);
    const explicit = /\b(?:always|cancelled|success|failure)\(\)/u.test(condition);
    const starts = (explicit || status.success()) && vm.runInNewContext(expression, status);
    results[id] = starts ? outcomes[id] ?? 'success' : 'skipped';
    if (results[id] === 'cancelled') cancelled = true;
  }
  return results;
}

test('T-PRD091 a repetition with sealed files runs every later release job, and a failure still stops publishing', async () => {
  const { workflows } = inspectWorkflowPolicy(await readWorkflowPolicySources(repositoryRoot));
  const jobs = workflows.find(item => item.file === '.github/workflows/release.yml').document.jobs;
  const names = Object.keys(jobs);
  const later = ['draft-assets', 'npm-readiness', 'npm-handoff', 'promote', 'acceptance'];
  assert.deepEqual(names, ['preflight', 'candidate', 'release-gates', 'release-bundle', ...later, 'completion']);
  const sealed = { saved_run_id: '1', saved_bundle_artifact_id: '2', saved_evidence_artifact_id: '3' };
  const all = Object.fromEntries(names.map(name => [name, 'success']));
  const repeated = { ...all, candidate: 'skipped', 'release-gates': 'skipped' };
  assert.deepEqual(workflowResults(jobs), all);
  assert.deepEqual(workflowResults(jobs, { inputs: { saved_run_id: '1', saved_candidate_artifact_id: '2' } }), all);
  assert.deepEqual(workflowResults(jobs, { inputs: sealed }), repeated);

  // GitHub's rule, which the jobs have to allow for: without a condition a skipped job skips all jobs after it.
  const unconditional = { ...jobs, ...Object.fromEntries(later.map(name => [name, { ...jobs[name], if: undefined }])) };
  assert.deepEqual(workflowResults(unconditional), all);
  assert.deepEqual(workflowResults(unconditional, { inputs: sealed }),
    { ...repeated, ...Object.fromEntries(later.map(name => [name, 'skipped'])) });

  for (const inputs of [{}, sealed]) {
    for (const outcome of ['failure', 'cancelled', 'skipped']) {
      for (const [index, name] of ['release-bundle', ...later].entries()) {
        const results = workflowResults(jobs, { inputs, outcomes: { [name]: outcome } });
        const label = `${name} ${outcome}`;
        assert.equal(results[name], outcome, label);
        for (const next of later.slice(index)) assert.equal(results[next], 'skipped', `${next} after ${label}`);
        assert.equal(results.completion, index ? 'success' : 'skipped', `completion after ${label}`);
      }
      const stopped = workflowResults(jobs, { inputs, outcomes: { preflight: outcome } });
      assert.ok(names.slice(1).every(name => stopped[name] === 'skipped'), `all jobs after preflight ${outcome}`);
    }
  }
  for (const name of ['candidate', 'release-gates']) {
    for (const outcome of ['failure', 'cancelled']) {
      const results = workflowResults(jobs, { outcomes: { [name]: outcome } });
      assert.ok(['release-bundle', ...later, 'completion'].every(next => results[next] === 'skipped'), `${name} ${outcome}`);
    }
  }
});

test('T-PRD032 complete native release inventories fit each declared aggregate host allocation', async () => {
  const workflows = await readWorkflowPolicySources(repositoryRoot);
  const release = inspectWorkflowPolicy(workflows).workflows
    .find(item => item.file === '.github/workflows/release.yml').document;
  const releaseGate = release.jobs['release-gates'];
  const releaseVerifier = release.jobs['release-bundle'];
  const inventory = await compileValidationInventory(repositoryRoot);
  const plan = await fs.readFile(path.join(repositoryRoot, 'docs', 'sdlc', 'public-readiness', 'test-plan.md'), 'utf8');
  const groups = nativeStageSelections(inventory, plan).flatMap(stage =>
    validationExecutionGroups(inventory, { files: stage.files, pattern: stage.selectorName }));
  for (const { target } of releaseGate.strategy.matrix.include) {
    const configuredWorkers = releaseGate.env.SDLC_TEST_WORKERS ?? release.env?.SDLC_TEST_WORKERS ?? null;
    const resources = nativeResourceFacts({
      availableParallelism: target === 'macos-arm64' ? 3 : 4,
      totalMemoryBytes: 8 * 1024 ** 3,
      configuredWorkers,
    });
    assert.ok(groups.every(group => group.minimumSlots <= resources.workerCapacity),
      `The complete ${target} R-PRE inventory must fit its aggregate host allocation`);
    const configuration = { inventory, plan, target, profile: 'r-pre' };
    assert.equal(nativeConfigurationDigest({ ...configuration, configuredWorkers:
      releaseVerifier.env?.SDLC_TEST_WORKERS ?? release.env?.SDLC_TEST_WORKERS ?? null }),
    nativeConfigurationDigest({ ...configuration, configuredWorkers }),
    `Independent ${target} bundle verification must retain the producer's selected allocation`);
  }
  assert.ok(releaseGate.steps.every(step => step.env?.SDLC_TEST_WORKERS === undefined),
    'Release bootstrap and execution must inherit the same aggregate allocation');
  assert.ok(releaseVerifier.steps.every(step => step.env?.SDLC_TEST_WORKERS === undefined),
    'Release sealing and later bundle verification must inherit the same aggregate allocation');
  const acceptance = inspectWorkflowPolicy(workflows).workflows
    .find(item => item.file === '.github/workflows/release-acceptance.yml').document;
  const consumer = acceptance.jobs['anonymous-acceptance'];
  const outputWorkers = releaseVerifier.outputs.test_workers === '${{ env.SDLC_TEST_WORKERS }}'
    ? releaseVerifier.env?.SDLC_TEST_WORKERS ?? release.env?.SDLC_TEST_WORKERS ?? null
    : releaseVerifier.outputs.test_workers ?? null;
  const inputWorkers = release.jobs.acceptance.with.test_workers === '${{ needs.release-bundle.outputs.test_workers }}'
    ? outputWorkers : release.jobs.acceptance.with.test_workers ?? null;
  const consumerWorkers = consumer.env.SDLC_TEST_WORKERS === '${{ inputs.test_workers }}'
    ? inputWorkers : consumer.env.SDLC_TEST_WORKERS ?? acceptance.env?.SDLC_TEST_WORKERS ?? null;
  for (const { target } of releaseGate.strategy.matrix.include) {
    const configuration = { inventory, plan, target, profile: 'r-pre' };
    assert.equal(nativeConfigurationDigest({ ...configuration, configuredWorkers: consumerWorkers }),
      nativeConfigurationDigest({ ...configuration, configuredWorkers:
        releaseGate.env.SDLC_TEST_WORKERS ?? release.env?.SDLC_TEST_WORKERS ?? null }),
      `Independent ${target} public acceptance verification must retain the producer's selected allocation`);
  }
  assert.equal(acceptance.on.workflow_call.inputs.test_workers.type, 'string');
  assert.equal(acceptance.on.workflow_call.inputs.test_workers.required, true);
  assert.equal(releaseVerifier.outputs.test_workers, '${{ env.SDLC_TEST_WORKERS }}');
  assert.equal(release.jobs.acceptance.with.test_workers, '${{ needs.release-bundle.outputs.test_workers }}');
  assert.equal(consumer.env.SDLC_TEST_WORKERS, '${{ inputs.test_workers }}');
  assert.ok(consumer.steps.every(step => step.env?.SDLC_TEST_WORKERS === undefined),
    'Reusable acceptance bootstrap and bundle verification must inherit the caller selection');
});
