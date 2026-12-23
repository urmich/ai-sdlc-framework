import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { canonical, digest } from '../src/core.mjs';
import { testSpecificationDigest } from '../src/artifacts.mjs';
import { normalizeExecutionReport, evaluateReadiness, createEvidenceBundle,
  validateExecutionContext, validationInventoryDigest } from 'ai-sdlc-framework/evidence';
import { canonical as releaseCanonical } from '../packaging/standalone/archive.mjs';
import { renderManifests } from '../packaging/winget/generate.mjs';
import { renderChecksums } from '../scripts/package-platforms.mjs';
import { archiveRecord } from '../scripts/release-bundle.mjs';
import { compileValidationSourceInventory, validationPlatforms, validationSourcePaths } from '../scripts/validation-inventory.mjs';
import { nativeSpecification, nativeConfigurationDigest, nativeArtifacts, nativeGoObservations,
  nativeStageSelections, nativeProducerRole, nativeFrameworkShardPlan, nativeFrameworkShardProtocol,
  nativePrParts, nativeResourceFacts } from '../scripts/native-validation.mjs';
import { repositoryRoot, unitFiles } from '../scripts/test-runner.mjs';
import { calculatorFiles, calculatorSelection, calculatorCommandArguments } from '../scripts/pr-calculator.mjs';
import { validationExecutionGroups, validationGroupProtocol, validationSchedulingPolicyDigest,
  sourceValidationSchedulingPolicy } from '../scripts/test-scheduling.mjs';
import { nativeToolchain, homebrewToolchain, nativeBootstrapProtocol } from '../scripts/toolchain-baseline.mjs';
import { prCryptoFixture } from '../scripts/pr-capabilities.mjs';
import { nativeBootstrapCapability, nativeSdkRequirements, nativeBootstrapRequirements } from '../scripts/native-bootstrap-capability.mjs';

const repository = 'urmich/ai-sdlc-framework';
const repositoryId = 17;
const runId = 101;
const toolDirectory = 'tools-11111111-1111-4111-8111-111111111111';
const epoch = Date.parse('2026-10-18T10:00:00.000Z');
const at = seconds => new Date(epoch + seconds * 1000).toISOString();
const platforms = { 'linux-x64': 'linux', 'windows-x64': 'win32',
  'macos-arm64': 'darwin', 'macos-x64': 'darwin' };
const locations = { 'linux-x64': 'github-linux-x64', 'windows-x64': 'github-windows-x64',
  'macos-arm64': 'github-macos-arm64', 'macos-x64': 'github-macos-x64' };
const suffixes = { 'linux-x64': 'LX', 'windows-x64': 'WX', 'macos-arm64': 'MA', 'macos-x64': 'MI' };
const reporterPaths = [
  '.github/workflows/ci.yml', 'scripts/native-validation.mjs', 'scripts/native-toolchain.mjs',
  'scripts/native-bootstrap-capability.mjs',
  'scripts/toolchain-baseline.mjs', 'scripts/native-homebrew-prefix.mjs',
  'scripts/validation-tools.mjs', 'scripts/test-runner.mjs', 'scripts/test-worker.mjs',
  'scripts/pr-capabilities.mjs', 'scripts/pr-calculator.mjs', 'scripts/pr-calculator-reporter.mjs',
  'scripts/verify-npm-attestation.mjs', 'scripts/accept-release.mjs',
  'scripts/test-profiles.mjs', 'scripts/validation-inventory.mjs', 'src/core.mjs', 'src/evidence.mjs',
  'scripts/workflow-policy.mjs', 'scripts/test-scheduling.mjs',
  'scripts/test-budget.mjs', 'scripts/test-budget-worker.mjs',
  'scripts/test-local-evidence.mjs',
  '.github/release-requirements.txt',
  'src/validation-evidence.mjs', 'src/validation-readiness.mjs', 'src/validation-catalog.mjs', 'src/artifacts.mjs',
];
const calculatorSources = await Promise.all(calculatorFiles.map(async file => ({
  file, contents: await fs.readFile(path.join(repositoryRoot, ...file.split('/')), 'utf8'),
})));
const calculatorManifest = await fs.readFile(path.join(repositoryRoot, 'test', 'calculator', 'package.json'), 'utf8');
const currentSchedulingSource = await fs.readFile(new URL('../scripts/test-scheduling.mjs', import.meta.url), 'utf8');

export function sourceTree(files) {
  const blobs = new Map();
  const tree = [...files].sort(([left], [right]) => left.localeCompare(right, 'en'))
    .map(([file, contents]) => {
      const bytes = Buffer.from(contents);
      const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
      blobs.set(sha, { sha, size: bytes.length, encoding: 'base64', content: bytes.toString('base64') });
      return { path: file, type: 'blob', mode: '100644', sha, size: bytes.length };
    });
  return { files, blobs, tree, sha: createHash('sha1').update(canonical(tree)).digest('hex') };
}

function planCase(id, overrides = {}) {
  return { id, requirements: ['FR-203'], conditions: ['AC-203.4'], environment: 'local',
    level: 'integration', checkpoint: 'post-review', mode: 'automated', owner: 'provider',
    location: 'github-linux-x64', expected: 'Complete original assertions match this exact controlled provider fixture.',
    implementation: 'procedure: controlled-native-provider-fixture', status: 'NotRun', ...overrides };
}

function fixturePlan(names, additionalTests = []) {
  assert.ok(Array.isArray(additionalTests) && additionalTests.length <= 32 &&
    additionalTests.every(test => test && Object.getPrototypeOf(test) === Object.prototype &&
      typeof test.id === 'string' && /^T-[A-Z0-9]+(?:-[A-Z0-9]+)*$/u.test(test.id)) &&
    Buffer.byteLength(JSON.stringify(additionalTests)) <= 64 * 1024,
  'Additional replay tests must be a bounded plain canonical test-definition array');
  const tests = [
    ...names.map(({ id, file, name, stage, level }) => planCase(id, {
      checkpoint: 'post-review', level: level ?? (stage === 'regression' ? 'integration' : 'unit'),
      owner: 'provider', location: 'github-pr-matrix', implementation: `${file}#${name}`,
    })),
    ...validationPlatforms.flatMap(target => [
      planCase(`T-PRD014-${suffixes[target]}`, { location: locations[target] }),
      planCase(`T-PRD079-${suffixes[target]}`, { location: locations[target] }),
      ...(target.startsWith('macos-') ?
        [planCase(`T-PRD060-${suffixes[target]}`, { location: locations[target] })] : []),
    ]),
    planCase('T-PRD087'),
    ...structuredClone(additionalTests),
  ];
  assert.equal(new Set(tests.map(test => test.id)).size, tests.length,
    'Additional replay tests cannot replace or duplicate an original fixture definition');
  return JSON.stringify({ tests });
}

function fixtureSources({ additionalTests = [], bootstrapProtocol = null,
  schedulingSource = currentSchedulingSource, priorityFixture = false } = {}) {
  const names = [
    ...unitFiles.map((file, index) => ({ file, stage: 'unit', id: `T-FIX-CANONICAL-${index + 1}`,
      name: `T-FIX-CANONICAL-${index + 1} controlled canonical assertion` })),
    { file: 'test/fixture-critical.unit.test.mjs', stage: 'required-units', id: 'T-FIX-UNIT',
      name: 'T-FIX-UNIT controlled required unit assertion' },
    { file: 'test/fixture-unplanned.unit.test.mjs', stage: 'required-units', id: 'T-FIX-UNIT-FAMILY',
      level: 'integration', name: 'T-FIX-UNIT-FAMILY full hosted unit family, absent from local critical units' },
    { file: 'test/distribution-channels.test.mjs', stage: 'regression', id: 'T-FIX-INTEGRATION',
      name: 'T-FIX-INTEGRATION controlled frozen lifecycle' },
    { file: 'test/observation-retention-refresh.test.mjs', stage: 'regression', id: 'T-FIX-REFRESH',
      name: 'FR-063/064 real refresh and prune archive superseded observations/facts before exhaustion' },
    { file: 'test/public-readiness-ci.test.mjs', stage: 'regression', id: 'T-FIX-TOOLS',
      name: 'T-PRD015 actual pinned Go, Python schema and static validators execute valid and invalid owned inputs' },
    { file: 'test/fixture-shard-body.test.mjs', stage: 'regression', id: 'T-FIX-BODY',
      name: 'T-FIX-BODY controlled independent regression body' },
    { file: 'test/fixture-shard-extra.test.mjs', stage: 'regression', id: 'T-FIX-EXTRA',
      name: 'T-FIX-EXTRA controlled fourth independent regression body' },
  ];
  const goSources = [
    { file: 'main_test.go', contents: 'package main\nimport "testing"\n' +
      'const validationMainInventory = `{"schemaVersion":1,"tests":{"TestContract":["minimum"]}}`\n' +
      'func TestContract(t *testing.T) {}\n' },
    { file: 'integrity_test.go', contents: 'package main\nimport "testing"\n' +
      'const validationIntegrityInventory = `{"schemaVersion":1,"tests":{"TestIntegrity":[]}}`\n' +
      'func TestIntegrity(t *testing.T) {}\n' },
  ];
  if (priorityFixture) names.push(
    { file: 'test/github-retained-identity-acceptance.test.mjs', stage: 'regression',
      id: 'T-FIX-PRIORITY-RETAINED', name: 'T-FIX-PRIORITY-RETAINED controlled retained root' },
    { file: 'test/validation-catalog.test.mjs', stage: 'regression',
      id: 'T-FIX-PRIORITY-CATALOG', name: 'T-FIX-PRIORITY-CATALOG controlled catalog root' },
    { file: 'test/winget-launcher-native.test.mjs', stage: 'regression',
      id: 'T-FIX-PRIORITY-LAUNCHER', name: 'T-FIX-PRIORITY-LAUNCHER controlled launcher root' },
    { file: 'test/public-readiness-release-report.test.mjs', stage: 'regression',
      id: 'T-FIX-PRIORITY-REPORT', name: 'T-FIX-PRIORITY-REPORT controlled report root' },
    { file: 'test/public-readiness-evidence.test.mjs', stage: 'regression',
      id: 'T-FIX-PRIORITY-EVIDENCE', name: 'T-FIX-PRIORITY-EVIDENCE controlled evidence root' },
    ...[['github-provider-consumers.test.mjs', 'CONSUMERS'], ['package.test.mjs', 'PACKAGE'],
      ['pr-facts-archive-recovery.test.mjs', 'RECOVERY'], ['test-runner.test.mjs', 'RUNNER']]
      .map(([file, id]) => ({ file: `test/${file}`, stage: 'regression',
        id: `T-FIX-PRIORITY-${id}`, name: `T-FIX-PRIORITY-${id} controlled tail root` })));
  if (bootstrapProtocol === nativeBootstrapProtocol) names.push({
    file: 'test/public-readiness-release-consumer.test.mjs', stage: 'regression', id: 'T-PRD041',
    name: 'T-PRD041 retained signed fixtures use the actual verifier for payload signature certificate and transparency failures',
  });
  const files = new Map(reporterPaths.map(file => [file,
    file.endsWith('.yml') ? 'name: Controlled workflow\n' :
      'throw new Error("candidate source must never execute while its evidence is read");\n']));
  files.set('scripts/native-validation.mjs', `${files.get('scripts/native-validation.mjs')}` +
    `export const nativeFrameworkShardProtocol = '${nativeFrameworkShardProtocol}';\n`);
  files.set('scripts/test-scheduling.mjs', schedulingSource);
  const schedulingPolicy = sourceValidationSchedulingPolicy([{ file: 'scripts/test-scheduling.mjs', contents: schedulingSource }]);
  files.set('scripts/toolchain-baseline.mjs',
    `${files.get('scripts/toolchain-baseline.mjs')}export const nativeToolchain = ${JSON.stringify(nativeToolchain)};\n` +
    `export const homebrewToolchain = ${JSON.stringify(homebrewToolchain)};\n`);
  if (bootstrapProtocol !== null) files.set('scripts/toolchain-baseline.mjs',
    `${files.get('scripts/toolchain-baseline.mjs')}export const nativeBootstrapProtocol = '${bootstrapProtocol}';\n`);
  for (const { file, contents } of calculatorSources) files.set(file, contents);
  files.set('test/calculator/package.json', calculatorManifest);
  for (const source of goSources) files.set(`cmd/sdlc-launcher/${source.file}`, source.contents);
  const surfaces = [...files.keys()].filter(file => /^(?:src|scripts|cmd)\//u.test(file));
  for (const [index, { id, file, name }] of names.entries()) {
    files.set(file, `export const validationDeclarations = ${JSON.stringify({
      schemaVersion: 1,
      ...(file === 'test/public-readiness-release-consumer.test.mjs' ? { applicability: [{
        names: [name], platforms: ['linux-x64', 'windows-x64', 'macos-arm64', 'macos-x64'],
        owner: 'consumer-crypto-fixture', reason: 'Controlled source capture; no authentic verifier execution',
        prerequisites: ['SHA-pinned recorded public Sigstore bundle and public trust root',
          'Integrity-pinned npm 11.16.0 with its actual bundled verifier'],
      }] } : {}),
      ...(index === 0 ? { surfaces: [{ coverage: 'fixture-only', paths: surfaces }],
        projects: [{ root: 'test/calculator', files: calculatorFiles, coverage: 'fixture-only',
          owner: 'controlled-evidence-fixture', reason: 'Independent namespace; not framework assertion credit',
          command: ['node', '--test', 'test/*.test.js'], prerequisites: ['Owned calculator assets'] }] } : {}),
      plannedCases: [{ id, selectors: [{ name, parents: [] }] }],
    })};\n` +
      'import test from "node:test";\n' +
      'throw new Error("candidate source must never execute while its evidence is read");\n' +
      `test(${JSON.stringify(name)},()=>{});\n`);
  }
  const requirements = '# Requirements\n\n### FR-203: Complete native provider evidence\n\n' +
    '**Definition of Done**\n\n- AC-203.4: Admit only the complete current controlled provider inventory.\n';
  const plan = fixturePlan(names, additionalTests);
  files.set('docs/sdlc/public-readiness/requirements.md', requirements);
  files.set('docs/sdlc/public-readiness/test-plan.md', plan);
  const inventory = compileValidationSourceInventory({
    files: validationSourcePaths([...files.keys()]).map(file => ({ file, contents: files.get(file) })),
    surfacePaths: [...files.keys()],
  });
  assert.equal(inventory.complete, true, JSON.stringify(inventory.unresolved));
  return { ...sourceTree(files), inventory, goSources, names, requirements, plan, schedulingPolicy };
}

function candidateData(sourceCommit, version = '1.2.3', includePrevious = true) {
  // Stable fixture metadata exposes real uppercase WinGet names; no release is built or published.
  const assets = [
    [`ai-sdlc-framework-${version}.tgz`, Buffer.from('opaque controlled npm fixture; never execute')],
    [`ai-sdlc-framework-${version}-macos.tar.gz`, Buffer.from('one shared controlled Mac fixture; never execute')],
    [`ai-sdlc-framework-${version}-windows-x64.zip`, Buffer.from('opaque controlled Windows fixture; never execute')],
  ];
  const records = assets.map(([filename, bytes]) => ({
    filename, kind: 'archive', sha256: digest(bytes), size: bytes.length,
  }));
  const mac = records.find(file => file.filename.endsWith('-macos.tar.gz'));
  const stableFormula = 'class AiSdlcFramework < Formula\n' +
    `  url "https://github.com/${repository}/releases/download/v${version}/${mac.filename}"\n` +
    `  sha256 "${mac.sha256}"\n  depends_on :macos\n  depends_on "${homebrewToolchain.formula}"\nend\n`;
  assets.push(['ai-sdlc-framework.rb', Buffer.from(stableFormula)]);
  records.push({ filename: 'ai-sdlc-framework.rb', kind: 'homebrew', sha256: digest(stableFormula),
    size: Buffer.byteLength(stableFormula) });
  for (const { content, ...metadata } of renderManifests({ version, releaseRepository: repository,
    archive: records.find(file => file.filename.endsWith('-windows-x64.zip')) })) {
    assets.push([metadata.filename, Buffer.from(content)]);
    records.push(metadata);
  }
  const payload = records.find(file => file.filename.endsWith('.tgz'));
  records.sort((left, right) => left.filename < right.filename ? -1 : left.filename > right.filename ? 1 : 0);
  const descriptor = { schemaVersion: 1, name: 'ai-sdlc-framework', version, sourceCommit,
    payload: { filename: payload.filename, sha256: payload.sha256,
      inventoryDigest: digest('controlled fixture payload inventory') }, files: records };
  const descriptorBytes = releaseCanonical(descriptor);
  const checksumBytes = renderChecksums(descriptor, descriptorBytes);
  const context = { schemaVersion: 1, releaseRepository: repository, prerelease: false,
    identity: { sourceCommit, version, payloadSha256: descriptor.payload.sha256,
      descriptorSha256: digest(descriptorBytes), checksumsSha256: digest(checksumBytes) },
    homebrew: { status: 'Generated' } };
  if (includePrevious) {
    const previous = candidateData('e'.repeat(40), '0.3.0', false);
    context.previousRelease = { repository, version: previous.candidate.context.identity.version,
      descriptorSha256: previous.candidate.context.identity.descriptorSha256,
      checksumsSha256: previous.candidate.context.identity.checksumsSha256 };
  }
  return { candidate: { context, descriptor }, entries: new Map([
    ['context.json', Buffer.from(releaseCanonical(context))],
    ['assets/release-descriptor.json', Buffer.from(descriptorBytes)],
    ['assets/SHA256SUMS', Buffer.from(checksumBytes)],
    ...assets.map(([name, bytes]) => [`assets/${name}`, bytes]),
  ]) };
}

export function nativeReplayCandidateFixture({ sourceCommit = 'c'.repeat(40), version = '1.2.3' } = {}) {
  return candidateData(sourceCommit, version);
}

export function nativeReplayPreviousFixture() {
  const previous = candidateData('e'.repeat(40), '0.3.0', false);
  return { descriptor: previous.candidate.descriptor, identity: previous.candidate.context.identity,
    checksums: previous.entries.get('assets/SHA256SUMS').toString('utf8') };
}

function homebrewData(candidate, targetArch, previousMetadata = nativeReplayPreviousFixture(), clock = at) {
  const archive = archiveRecord(candidate, `macos-${targetArch}`);
  const previousArchive = archiveRecord({ descriptor: previousMetadata.descriptor }, `macos-${targetArch}`);
  const candidateBaseUrl = 'http://127.0.0.1:8765/';
  const contents = '# Test-only local candidate; never publish to the stable tap.\n' +
    `class AiSdlcFramework < Formula\n  url "${candidateBaseUrl}${archive.filename}"\n` +
    `  version "${candidate.descriptor.version}" if version.to_s != "${candidate.descriptor.version}"\n` +
    `  sha256 "${archive.sha256}"\n  depends_on :macos\n  depends_on "${homebrewToolchain.formula}"\nend\n`;
  const brew = '/controlled-fixture/isolated/bin/brew';
  const style = { status: 'Passed', exitCode: 0, args: ['style', '/controlled-fixture/Formula/ai-sdlc-framework.rb'] };
  const audit = { status: 'Passed', exitCode: 0, args: ['audit', '--strict', '--formula', '--os=macos',
    `--arch=${targetArch === 'x64' ? 'intel' : 'arm'}`, 'local/sdlc-quality-abcdef/ai-sdlc-framework'] };
  return { nativeValidation: 'Passed', observedAt: clock(55),
    previousMetadata: { descriptor: previousMetadata.descriptor, checksums: previousMetadata.checksums },
    formula: { contents, candidateBaseUrl },
    quality: { validation: 'Passed', identity: candidate.context.identity, targetArch, mode: 'candidate',
      formula: { filename: 'ai-sdlc-framework.rb', kind: 'homebrew', sha256: digest(contents),
        size: Buffer.byteLength(contents) },
      nodeDependency: { validation: 'Passed', formula: homebrewToolchain.formula,
        major: homebrewToolchain.major, scope: 'runtime', conditional: false },
      nativeExecution: 'NotRun', tool: 'Homebrew', brew, brewVersion: 'Homebrew controlled provider fixture',
      style, audit, commands: [style, audit].map(command => ({ command: brew, args: command.args, exitCode: 0 })) },
    evidence: { passed: true, platform: 'darwin', architecture: targetArch,
      uname: targetArch === 'arm64' ? 'arm64' : 'x86_64', sysctlProcTranslated: '0',
      homebrewRuntime: { platform: 'darwin', arch: targetArch, major: homebrewToolchain.major },
      homebrewNodeVersion: nativeToolchain.node,
      upgradeKind: 'version', previousIdentity: previousMetadata.identity,
      currentIdentity: candidate.context.identity,
      archiveInputs: [previousArchive, archive], failedPromotionRetry: {
        passed: true, priorKeg: '/controlled-fixture/old-keg', candidateKeg: '/controlled-fixture/new-keg' },
      commands: [
        ...['install', 'test', 'uninstall', 'link', 'unlink', 'autoremove', 'tab'].map(name => ({
          command: brew, args: [name, 'local/controlled-fixture/ai-sdlc-framework'],
          success: true, noInstallCleanup: '1', homeBeforeSha256: digest('unchanged owned home'),
          homeAfterSha256: digest('unchanged owned home'),
        })),
        { command: '/controlled-fixture/node', args: ['fixture-cli', 'hook', 'sessionStart'], success: true },
        { command: '/controlled-fixture/node', args: ['fixture-cli', 'doctor'], success: true },
      ] } };
}

function commandRecord(name, target, context, args, start, finish, stdout = '', clock = at) {
  return { schemaVersion: 1, kind: 'validation-command', command: ['/controlled-fixture/node', ...args],
    cwd: '/controlled-fixture/source', startedAt: clock(start), finishedAt: clock(finish),
    complete: true, node: `v${nativeToolchain.node}`, platform: platforms[target],
    architecture: target === 'macos-arm64' ? 'arm64' : 'x64',
    context, stdout, stderr: '', exitCode: 0, signal: null, diagnostic: null,
    originalOutput: { stdout: { sha256: digest(stdout), bytes: Buffer.byteLength(stdout) },
      stderr: { sha256: digest(''), bytes: 0 } } };
}

function evaluateOriginal(raw, specification, independentlyCapturedContext, asOf = at(60)) {
  const bytes = Buffer.from(canonical(raw));
  const normalized = normalizeExecutionReport(bytes, independentlyCapturedContext, input => ({
    verifierId: 'controlled-producer-fixture', reportDigest: input.reportDigest,
    context: independentlyCapturedContext, sourceTime: raw.observedAt, sourceSequence: raw.sequence,
  }));
  const evaluation = evaluateReadiness(specification, [normalized], {
    profile: specification.profile,
    executions: [{ id: independentlyCapturedContext.jobRef, context: independentlyCapturedContext }],
    now: asOf, policy: {
      maxAgeMs: 86400000, revisionPolicy: 'exact', verifierIds: ['controlled-producer-fixture'],
    },
  });
  assert.equal(evaluation.status, 'Passed', JSON.stringify(evaluation.blockers));
  return evaluation;
}

export function laneData(source, candidate, revisions, target, { prNumber = 1, executionId = runId,
  profile = 'pr', releaseIntentId = 'controlled-release-intent', startTime = epoch,
  previousMetadata = nativeReplayPreviousFixture(), component = 'full', shard = null,
  bootstrapProtocol = null, configuredWorkers = null, attempt = 1 } = {}) {
  const role = nativeProducerRole(target, component, shard);
  const assignment = shard === null ? null : nativeFrameworkShardPlan({
    inventory: source.inventory, plan: source.plan, target, schedulingPolicy: source.schedulingPolicy,
  });
  const part = assignment?.parts.find(part => part.shard === shard);
  const bootstrapOptions = { inventory: source.inventory, plan: source.plan, assignment,
    target, profile, component, shard, protocol: bootstrapProtocol };
  const tools = nativeSdkRequirements(bootstrapOptions);
  const resourcesRequired = nativeBootstrapRequirements(bootstrapOptions);
  const at = seconds => new Date(startTime + seconds * 1000).toISOString();
  const commandReport = (name, target, context, args, start, finish, stdout = '') =>
    commandRecord(name, target, context, args, start, finish, stdout, at);
  const architecture = target === 'macos-arm64' ? 'arm64' : 'x64';
  const ImageOS = target === 'linux-x64' ? 'ubuntu24' :
    target === 'windows-x64' ? 'win22' : 'macos15';
  const ImageVersion = `controlled-${target}-image-1`;
  const go = `go version go1.27.1 ${{ linux: 'linux', win32: 'windows', darwin: 'darwin' }[platforms[target]]}/${architecture === 'x64' ? 'amd64' : architecture}`;
  const resources = nativeResourceFacts({ availableParallelism: 4, totalMemoryBytes: 8 * 1024 ** 3,
    configuredWorkers }, source.schedulingPolicy);
  const bootstrap = { schemaVersion: 1, status: 'Passed', target,
    native: { platform: platforms[target], architecture, node: nativeToolchain.node, go,
      resources,
      os: 'controlled-provider-OS', machine: architecture, imageOS: ImageOS, imageVersion: ImageVersion,
      python: { version: '3.12.10', implementation: 'CPython', executable: '/controlled-fixture/python-base',
        machine: architecture === 'arm64' ? 'arm64' : 'x86_64' },
      schemaPackages: { attrs: '25.4.0', jsonschema: '4.26.0', 'jsonschema-specifications': '2025.9.1',
        PyYAML: '6.0.3', referencing: '0.37.0', 'rpds-py': '0.30.0', typing_extensions: '4.15.0' },
      git: 'git version 2.49.0 controlled fixture',
      executables: { node: '/controlled-fixture/node', go: '/controlled-fixture/go', python: '/controlled-fixture/python' } },
    reports: ['go-root', 'go-version', 'python-identity', 'schema-python-environment',
      'schema-dependency-probe', 'schema-dependencies-install', 'schema-dependencies-verify', 'git-version',
      ...(platforms[target] === 'win32' ? ['powershell-version', 'cmd-version'] : ['bash-version']),
      ...(target.startsWith('macos-') ? ['zsh-version', 'mac-uname', 'brew-git-init', 'brew-git-fetch',
        'brew-git-checkout', 'brew-git-identity', 'brew-prefix', 'brew-repository', 'brew-portable-ruby',
        'brew-ruby-identity', 'brew-ruby-path', 'brew-node-install', 'brew-node-prefix', 'brew-node-identity'] : []),
    ].map(name => ({ name, complete: true, exitCode: name === 'schema-dependency-probe' ? 1 : 0 })),
    cancelled: false };
  if (target.startsWith('macos-')) bootstrap.native.homebrew = {
    commit: homebrewToolchain.commit, ruby: homebrewToolchain.ruby,
    rubyExecutable: `/controlled-fixture/homebrew/Library/Homebrew/vendor/portable-ruby/${homebrewToolchain.ruby}/bin/ruby`,
    node: { version: nativeToolchain.node, platform: 'darwin', arch: architecture },
    nodePrefix: component === 'full' ? `/controlled-fixture/homebrew/opt/${homebrewToolchain.formula}` :
      `/opt/${digest(role).slice(0, 5)}/opt/${homebrewToolchain.formula}`,
    uname: architecture === 'arm64' ? 'arm64' : 'x86_64', translation: '0',
  };
  if (bootstrapProtocol !== null && component !== 'full') {
    const capability = nativeBootstrapCapability({ ...bootstrapOptions, role });
    bootstrap.native.bootstrapCapability = capability;
    bootstrap.native.runtimeProvider = { provider: capability.runtimeProvider, executable: bootstrap.native.executables.node,
      version: nativeToolchain.node, platform: platforms[target], architecture };
    if (component === 'homebrew') {
      const prefix = `/opt/${digest(role).slice(0, 5)}`;
      Object.assign(bootstrap.native.homebrew, { coreCommit: homebrewToolchain.coreCommit,
        rubyExecutable: `${prefix}/Library/Homebrew/vendor/portable-ruby/${homebrewToolchain.ruby}/bin/ruby`,
        bottlePlan: { prefix, nativeTag: architecture === 'arm64' ? 'arm64_sequoia' : 'sequoia' },
        bottleReceiptsDigest: 'a'.repeat(64) });
      bootstrap.reports.push(...['brew-core-identity', 'brew-node-bottle-plan']
        .map(name => ({ name, complete: true, exitCode: 0 })));
    }
  }
  const specification = nativeSpecification({ plan: source.plan, inventory: source.inventory,
    goSources: source.goSources, target, profile, component, shard, assignment, schedulingPolicy: source.schedulingPolicy });
  if (!tools.go) {
    delete bootstrap.native.go;
    delete bootstrap.native.executables.go;
    bootstrap.reports = bootstrap.reports.filter(report => !['go-root', 'go-version'].includes(report.name));
  }
  if (!tools.python) {
    delete bootstrap.native.python;
    delete bootstrap.native.schemaPackages;
    delete bootstrap.native.executables.python;
    bootstrap.reports = bootstrap.reports.filter(report => !/^(?:python-|schema-)/u.test(report.name));
  }
  if (!resourcesRequired.schema) {
    delete bootstrap.native.schemaPackages;
    bootstrap.reports = bootstrap.reports.filter(report => !report.name.startsWith('schema-'));
    if (tools.python) bootstrap.native.executables.python = bootstrap.native.python.executable;
  }
  if (!resourcesRequired.homebrew) {
    delete bootstrap.native.homebrew;
    bootstrap.reports = bootstrap.reports.filter(report => !report.name.startsWith('brew-'));
  }
  if (resourcesRequired.crypto) {
    const root = `/controlled-fixture/.test-data/bootstrap-${role}/crypto-fixture`;
    bootstrap.native.cryptoFixture = { bundleSha256: prCryptoFixture.bundle.sha256,
      trustSha256: prCryptoFixture.trust.sha256, offline: true, verifier: 'npm-11.16.0-bundled-sigstore',
      paths: { bundleFile: `${root}/public-intoto.sigstore`, toolRoot: `${root}/npm-tool/node_modules/npm`,
        cachePath: `${root}/offline-trust` } };
    bootstrap.reports.push(...['crypto-tool-99', 'crypto-tool-100'].map(name => ({ name, complete: true, exitCode: 0 })));
  }
  const context = validateExecutionContext({
    candidateDigest: digest({ revision: revisions.merge, tree: source.sha }),
    testSpecDigest: testSpecificationDigest(source.plan),
    configDigest: nativeConfigurationDigest({ inventory: source.inventory, plan: source.plan, assignment,
      profile, target, component, shard, bootstrapProtocol,
      shardPlanDigest: assignment?.digest ?? null, schedulingPolicy: source.schedulingPolicy, configuredWorkers }),
    inventoryDigest: validationInventoryDigest(specification),
    sources: [{ repositoryId: `repository-${repositoryId}`, revision: revisions.merge,
      contentDigest: digest(source.sha) }],
    profile: specification.profile, environment: 'local', location: locations[target],
    mode: 'automated', owner: 'provider',
    native: { kind: 'native', platform: platforms[target], architecture,
      image: `${ImageOS}/${ImageVersion}`, toolchain: {
        node: nativeToolchain.node, ...(tools.go ? { go } : {}),
        ...(tools.python ? { python: 'Python 3.12.10' } : {}), os: 'controlled-provider-OS',
        machine: architecture, git: 'git version 2.49.0 controlled fixture', bootstrap: bootstrap.native,
        resources } },
    producer: { provider: 'github', connection: 'repository-ci', scopeRef: `repository:${repositoryId}`,
      definitionRef: profile === 'pr' ? `${repository}/.github/workflows/ci.yml@refs/pull/${prNumber}/merge` :
        `${repository}/.github/workflows/release.yml@refs/heads/main`,
      executionRef: String(executionId), attemptKind: 'known', attemptRef: String(attempt) },
    attemptCapability: 'distinct', jobRef: `native-${role}`, artifacts: nativeArtifacts(candidate),
    ...(profile === 'r-pre' ? { intentId: releaseIntentId } : {}),
  });
  const smallContext = { schemaVersion: 1, sourceCommit: revisions.merge, target, profile,
    ...(component === 'full' ? {} : { component }),
    ...(shard === null ? {} : { frameworkShards: nativeFrameworkShardProtocol, shard,
      configDigest: context.configDigest, inventoryDigest: context.inventoryDigest }),
    workflowRef: context.producer.definitionRef, repositoryId: `repository-${repositoryId}`,
    runId: String(executionId), attempt: String(attempt) };
  const data = new Map([['toolchain.json', bootstrap]]);
  const observations = new Map();
  const selectedStages = part?.stages ?? nativeStageSelections(source.inventory, source.plan, source.schedulingPolicy);
  for (const selectedStage of selectedStages) {
    const stage = selectedStage.name;
    const index = ['unit', 'required-units', 'regression'].indexOf(stage);
    const selected = source.names.filter(test => selectedStage.cases.some(assertion =>
        assertion.file === test.file && assertion.name === test.name));
    const { files, args, selectorName } = selectedStage;
    const pattern = stage === 'unit' ? undefined : selectorName;
    const [start, finish] = [[7, 10], [11, 14], [15, 50]][index];
    const expectedGroups = validationExecutionGroups(source.inventory, { files, pattern, preserveOrder: true });
    const concurrency = Math.min(resources.workerCapacity, expectedGroups.length);
    const executions = selected.map(({ file, name }, offset) => {
      const definition = source.inventory.cases.find(test => test.file === file && test.name === name);
      const row = { file, name, parents: [], nameDigest: digest(name), parentDigests: [], nesting: 0,
        line: definition.line, column: definition.column, type: 'test',
        groupId: expectedGroups.find(group => group.assertionIds.includes(definition.id)).id,
        sequence: expectedGroups.length + 4 + offset * 3, status: 'Passed', observedAt: at(finish),
        skipReason: null, todoReason: null, durationMs: 1 };
      observations.set(definition.id, row);
      return row;
    });
    const groups = expectedGroups.map((group, offset) => ({
      ...group, startedAt: at(start), finishedAt: at(finish), status: 'Passed',
      processIds: [2000 + index * 100 + offset],
      summary: { success: true, counts: { tests: group.assertionIds.length,
        passed: group.assertionIds.length, failed: 0, cancelled: 0, skipped: 0, todo: 0, suites: 0 } },
    }));
    data.set(`${stage}.json`, { schemaVersion: 1, profile: stage === 'unit' ? 'unit' : 'targeted',
      files, node: `v${nativeToolchain.node}`, executable: '/controlled-fixture/node',
      command: ['/controlled-fixture/node', '/controlled-fixture/source/scripts/test-runner.mjs', ...args],
      workerCommand: ['/controlled-fixture/node', '/controlled-fixture/source/scripts/test-worker.mjs'],
      platform: platforms[target], architecture,
      context: stage === 'regression' ? context : smallContext,
      selection: { namePatterns: pattern === undefined ? [] : [pattern], concurrency, coverage: false },
      resources: { availableParallelism: resources.availableParallelism, totalMemoryBytes: resources.totalMemoryBytes,
        fileConcurrency: concurrency, budget: {
          version: 2, allocationPolicy: 'dynamic-ready-worker-tokens-v2',
          id: `22222222-2222-4222-8222-22222222222${index}`,
          capacity: resources.workerCapacity, producerLimit: resources.workerCapacity * 2 + 1,
          controlLimit: resources.workerCapacity * 2 + 1, orchestrationLimit: resources.workerCapacity * 4 + 2,
          residentLimit: resources.workerCapacity * 3, peakActiveWorkers: concurrency,
          peakResidentWorkers: concurrency, peakPotentialResidentWorkers: concurrency,
          peakProducers: 1, peakControls: 1,
        } },
      startedAt: at(start), finishedAt: at(finish), complete: true, exitCode: 0, executions,
      groupExecution: { schemaVersion: 1, protocol: validationGroupProtocol,
        policyDigest: validationSchedulingPolicyDigest(source.schedulingPolicy), selectionDigest: digest(expectedGroups), groups },
      diagnostics: [], summary: { success: true, counts: {
        tests: executions.length, cancelled: 0, failed: 0, passed: executions.length,
        suites: 0, skipped: 0, todo: 0 }, durationMs: (finish - start) * 1000 } });
    data.set(`${stage}-command.json`, commandReport(stage, target,
      stage === 'regression' ? context : smallContext,
      ['scripts/test-runner.mjs', ...args], start, finish));
    data.set(`${stage}.json.journal.ndjson`, [
      { sequence: 1, kind: 'execution-start', observedAt: at(start), profile: stage === 'unit' ? 'unit' : 'targeted',
        files, context: stage === 'regression' ? context : smallContext },
      ...groups.map(group => ({ kind: 'group-start', observedAt: group.startedAt, groupId: group.id,
        rootId: group.rootId, startedAt: group.startedAt, processIds: group.processIds,
        minimumSlots: group.minimumSlots, exclusiveResources: group.exclusiveResources })),
      ...executions.flatMap(row => [
        { sequence: row.sequence - 2, kind: 'registration', observedAt: at(start), file: row.file, name: row.name },
        { sequence: row.sequence - 1, kind: 'start', observedAt: at(start), file: row.file, name: row.name },
        { ...row, kind: 'completion' },
      ]),
      ...groups.map(group => ({ kind: 'group-end', observedAt: group.finishedAt, groupId: group.id,
        rootId: group.rootId, finishedAt: group.finishedAt, processIds: group.processIds,
        status: group.status, summary: group.summary })),
    ].map((event, index) => JSON.stringify({ ...event, sequence: index + 1 })).join('\n') + '\n');
    data.set(`${stage}-command.journal.ndjson`,
      `${JSON.stringify({ sequence: 1, kind: 'command-end', complete: true })}\n`);
  }
  const goNames = ['TestContract', 'TestContract/minimum', 'TestIntegrity'];
  const stdout = [{ Time: at(31), Action: 'start', Package: 'controlled/launcher' }, ...goNames.flatMap(Test => [
    { Time: at(31), Action: 'run', Test, Package: 'controlled/launcher' },
    { Time: at(32), Action: 'pass', Test, Package: 'controlled/launcher', Elapsed: 0.001 },
  ]), { Time: at(32), Action: 'pass', Package: 'controlled/launcher', Elapsed: 0.003 }]
    .map(event => JSON.stringify(event)).join('\n') + '\n';
  // The worker removes its report-context environment before nested T-PRD015 tool processes run.
  const goReport = commandReport('go-tests', target, null, ['test', '-json', '-count=1', './...'], 31, 32, stdout);
  goReport.command[0] = '/controlled-fixture/go';
  goReport.cwd = '/controlled-fixture/source/cmd/sdlc-launcher';
  data.set(`${toolDirectory}/go-tests.json`, goReport);
  data.set(`${toolDirectory}/go-tests.journal.ndjson`, `${JSON.stringify({ sequence: 1, kind: 'command-end', complete: true })}\n`);
  for (const row of nativeGoObservations(source.goSources, [goReport], target).observations) observations.set(row.id, row);
  data.set('static.json', commandReport('static', target, smallContext, ['scripts/check.mjs'], 14, 14.5));
  const goVersion = commandReport('go-version', target, smallContext, ['version'], 6.1, 6.2, `${go}\n`);
  goVersion.command[0] = bootstrap.native.executables.go;
  const pythonVersion = commandReport('python-version', target, smallContext,
    ['--version'], 6.2, 6.3, 'Python 3.12.10\n');
  pythonVersion.command[0] = bootstrap.native.executables.python;
  if (tools.go) data.set('go-version.json', goVersion);
  if (tools.python) data.set('python-version.json', pythonVersion);
  const calculatorExpected = calculatorSelection(source.inventory);
  const calculatorEvents = calculatorExpected.map(test => ({
    type: 'test:pass', data: { file: `/controlled-fixture/source/${test.file}`,
      name: test.name, nesting: 0, details: { duration_ms: 1 } },
  })).map(event => JSON.stringify(event)).join('\n') + '\n';
  data.set('calculator.json', { schemaVersion: 1, namespace: 'calculator', node: `v${nativeToolchain.node}`,
    platform: platforms[target], architecture, context, command: ['/controlled-fixture/node', ...calculatorCommandArguments],
    selection: calculatorExpected, results: calculatorExpected.map(test => ({
      file: test.file, name: test.name, status: 'Passed', durationMs: 1,
    })), summary: { tests: 11, passed: 11, failed: 0, skipped: 0, cancelled: 0 },
    complete: true, exitCode: 0, startedAt: at(50.1), finishedAt: at(51) });
  data.set('calculator.json.journal.ndjson', calculatorEvents);
  data.set('calculator-command.json', commandReport('calculator', target, context,
    ['scripts/pr-calculator.mjs', '--output', '/controlled-fixture/source/.test-data/native/calculator.json'], 50, 52));
  data.set('calculator-node-command.json', commandReport('calculator-node', target, context,
    [...calculatorCommandArguments], 50.2, 50.9, calculatorEvents));
  if (target === 'linux-x64') data.set('candidate-build.json', commandReport('candidate-build', target, smallContext,
    ['scripts/release-bundle.mjs', 'prepare', '--output-dir', '/controlled-fixture/frozen-candidate',
      '--repository', repository, '--source-commit', revisions.merge], 14.5, 14.7));
  data.set('candidate-verification.json', { artifacts: context.artifacts,
    sourceCommit: revisions.merge, observedAt: at(14.8) });
  for (const [procedure, observedAt] of [['static', at(14.5)], ['calculator', at(51)], ['frozen-artifacts', at(14.8)]]) {
    observations.set(`assertion-${digest(['procedure', procedure])}`, {
      status: 'Passed', observedAt, durationMs: 0, detail: '' });
  }
  if (target.startsWith('macos-') && component !== 'framework') {
    data.set('native-homebrew.json', homebrewData(candidate, architecture, previousMetadata, at));
    data.set('homebrew-command.json', commandReport('homebrew', target, context,
      ['/controlled-fixture/source/scripts/native-validation.mjs', 'homebrew', '--target', target,
        '--profile', profile, '--candidate-dir', '/controlled-fixture/source/.test-data/frozen-candidate',
        '--evidence-dir', `/controlled-fixture/source/.test-data/native-${role}`,
        '--build-candidate', 'false', ...(component === 'full' ? [] : ['--component', component])], 53, 55));
    observations.set(`assertion-${digest(['procedure', 'native-homebrew'])}`, {
      status: 'Passed', observedAt: at(55), durationMs: 0, detail: '' });
  }
  if (profile === 'r-pre' && target === 'windows-x64') {
    data.set('native-previous-current.json', { status: 'Passed', kind: 'frozen-candidate',
      nativePlatform: 'win32', nativeArchitecture: 'x64', publicAcceptance: 'NotRun',
      previousIdentity: previousMetadata.identity, currentIdentity: candidate.context.identity,
      previousMetadata: { descriptor: previousMetadata.descriptor, checksums: previousMetadata.checksums },
      upgradeKind: 'version', observedAt: at(56), shells: ['powershell', 'cmd'].map(shell => ({
        shell, status: 'Passed', upgradeKind: 'version', previousVersion: previousMetadata.identity.version,
        version: candidate.context.identity.version,
      })) });
    const powershell = commandReport('previous-current-1', target, context,
      ['-NoProfile', '-NonInteractive', '-File', '/controlled-fixture/source/.test-data/previous-current/invoke-native.ps1'],
      52, 53);
    powershell.command[0] = 'powershell.exe';
    const cmd = commandReport('previous-current-2', target, context,
      ['/d', '/s', '/c', '"controlled source-bound previous/current fixture"'], 53, 54);
    cmd.command[0] = 'cmd.exe';
    data.set('previous-current-1.json', powershell);
    data.set('previous-current-2.json', cmd);
    observations.set(`assertion-${digest(['procedure', 'native-previous-current'])}`, {
      status: 'Passed', observedAt: at(56), durationMs: 0, detail: '',
    });
  }
  if (component === 'homebrew') for (const file of [...data.keys()]) {
    if (/^(?:unit|required-units|regression)(?:[.-]|$)|^tools-|^static[.]|^calculator[.-]/u.test(file)) data.delete(file);
  }
  if (part) for (const file of [...data.keys()]) {
    if (!part.go && file.startsWith('tools-') || !part.procedures.includes('calculator') && file.startsWith('calculator') ||
        !part.procedures.includes('static') && file === 'static.json') data.delete(file);
  }
  const observedAt = at(part ? shard === 'units' ? 14.8 : part.go ? 51 : 50 :
    target.startsWith('macos-') && component !== 'framework' ? 55 :
    profile === 'r-pre' && target === 'windows-x64' ? 56 : 51);
  const raw = { schemaVersion: 1, kind: 'test-execution', context, startedAt: at(6),
    finishedAt: observedAt, observedAt, sequence: 1, complete: true, exitCode: 0,
    results: specification.cases.flatMap(test => test.assertions.map(assertion => {
      const row = observations.get(assertion.id);
      assert.ok(row, `Missing fixture original ${target}/${assertion.id}`);
      return { testId: test.id, assertionId: assertion.id, selector: assertion.selector,
        status: row.status, expectedMet: true, expectedDigest: test.expectedDigest,
        checkpoint: test.checkpoint, observedAt: row.observedAt, sourceSequence: 1,
        durationMs: row.durationMs, exitCode: 0,
        ...(assertion.selector.procedure === 'native-homebrew' ? {
          detail: 'Actual isolated native Homebrew audit/style/lifecycle',
        } : assertion.selector.procedure === 'calculator' ? {
          detail: 'Independent calculator namespace: all 8 engine and 3 static assertions must execute; not framework assertion totals',
        } : {}) };
    })) };
  data.set('execution.json', raw);
  const evaluation = evaluateOriginal(raw, specification, context, at(60));
  data.set('readiness-bundle.json', createEvidenceBundle(evaluation));
  data.set('producer.json', { status: 'Passed', complete: true, diagnostics: [] });
  data.set('readiness.md', '# Controlled provider fixture\nNot actual native acceptance.\n');
  for (const [file, report] of [...data]) {
    if (file.endsWith('.json') && report.kind === 'validation-command') {
      data.set(`${file.slice(0, -5)}.journal.ndjson`, [
        { sequence: 1, observedAt: report.startedAt, kind: 'command-start',
          command: report.command, cwd: report.cwd, context: report.context },
        { sequence: 2, observedAt: report.finishedAt, kind: 'command-end', complete: report.complete,
          exitCode: report.exitCode, signal: report.signal, diagnostic: report.diagnostic,
          originalOutput: report.originalOutput },
      ].map(event => JSON.stringify(event)).join('\n') + '\n');
    }
  }
  return { target, component, shard, role, context, specification, evaluation, data, ImageOS, ImageVersion };
}

export function nativeReplayFixture({ candidate, target = 'linux-x64', profile = 'r-pre',
  sourceCommit = candidate?.descriptor?.sourceCommit, asOf,
  releaseIntentId = candidate?.context?.releaseIntentId ?? 'controlled-release-intent', executionId = runId,
  previousMetadata = nativeReplayPreviousFixture(), additionalTests = [], schedulingSource = currentSchedulingSource }) {
  assert.ok(candidate?.descriptor && candidate.context?.identity && /^[a-f0-9]{40}$/u.test(sourceCommit));
  assert.ok(typeof asOf === 'string' && Number.isFinite(Date.parse(asOf)));
  const source = fixtureSources({ additionalTests, schedulingSource, priorityFixture: true });
  const revisions = { head: 'a'.repeat(40), base: 'b'.repeat(40), merge: sourceCommit };
  const lane = laneData(source, candidate, revisions, target, { profile,
    startTime: Date.parse(asOf) - 60000, previousMetadata, releaseIntentId, executionId });
  const definition = { schemaVersion: 1, kind: 'native-validation-definition', target, profile,
    sourceFiles: [...source.files].map(([file, contents]) => ({ file, contents })),
    plan: source.plan, inventory: source.inventory, goSources: source.goSources, specification: lane.specification,
    calculatorSources,
    stages: nativeStageSelections(source.inventory, source.plan, source.schedulingPolicy),
    configDigest: nativeConfigurationDigest({ inventory: source.inventory, profile, schedulingPolicy: source.schedulingPolicy }),
    testSpecDigest: testSpecificationDigest(source.plan), inventoryDigest: validationInventoryDigest(lane.specification),
    source: { revision: sourceCommit, treeSha: source.sha, repositoryId: `repository-${repositoryId}` } };
  const data = Object.fromEntries(lane.data);
  data.texts = Object.fromEntries([...lane.data].filter(([file]) => /\.(?:json|ndjson)$/u.test(file))
    .map(([file, value]) => [file, typeof value === 'string' ? value : canonical(value)]));
  return { definition, data, context: lane.context };
}

export const nativePullRequestSource = () => fixtureSources({ bootstrapProtocol: nativeBootstrapProtocol });

// One pull request run: a controlled source, its frozen candidate and the evidence of every part.
export function nativePullRequestFixture({ attempts = {}, configuredWorkers = () => '15', startTime = epoch } = {}) {
  const revisions = { head: 'a'.repeat(40), base: 'b'.repeat(40), merge: 'c'.repeat(40) };
  const source = nativePullRequestSource();
  const { candidate, entries } = candidateData(revisions.merge);
  const parts = nativePrParts.map(part => ({ ...part, ...laneData(source, candidate, revisions, part.target, {
    component: part.component, shard: part.shard ?? null, bootstrapProtocol: nativeBootstrapProtocol,
    attempt: attempts[part.role] ?? 1, configuredWorkers: configuredWorkers(part), startTime }) }));
  return { source, candidate, entries, revisions, runId: String(runId), parts, calculatorSources };
}
