import path from 'node:path';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { LIMITS, canonical, digest, id, object, persistedJsonBudget, requireThat, SdlcError, text } from './core.mjs';
import { atomicWrite, canonicalPath, exists, readBytes, readJson,
  recoverDeadLock, safePath, updateJson, withLock, within,
  writeJson } from './files.mjs';
import { platformCapabilities } from './platform.mjs';
import { checkPackagedDocumentation, rebaseDocumentationLinks } from './documentation-links.mjs';
import { installPhase, installProgress, observeInstallOperation, observeInstallPhase } from './install-progress.mjs';
import { CLAUDE_HOOK_EVENTS, DEFAULT_HOST, HOSTS, INSTALL_LOCK, drainRuntimeLeases, hostRecord,
  isCreditedReceiptSource, renderHostProse, requireHostOwnership, statOrMissing, validateCliHost } from './hosts.mjs';
import { inspectSettingsDoctor, planSettingsInstall, planSettingsPurge,
  planSettingsUninstall, validateClaudeHooks } from './claude-settings.mjs';
import { inspectInputGuards } from './hooks.mjs';

const SOURCE_ROOT = fileURLToPath(new URL('../', import.meta.url));
const MAX_PROCESS_ID = 0x7fffffff;
const INVALID_LOCK_STALE_MS = 1000;
const REQUIRED_INSTALLED_FILES = [
  'sdlc/bin/sdlc.mjs',
  ...['artifacts', 'audit', 'authority', 'checks', 'cli', 'cli-arguments', 'core', 'decisions',
    'coverage', 'coverage-cli', 'current-evidence', 'evidence', 'external-results', 'files', 'gate', 'git', 'hooks',
    'documentation-links', 'host-invocations', 'hosts', 'claude-settings', 'claude-review', 'install',
    'install-progress', 'monitor-evidence', 'monitors', 'observation-retention', 'operations', 'plan-ownership',
    'platform', 'policy', 'pr', 'pr-description', 'provider-adapters', 'recovery', 'schemas',
    'readiness-cli', 'repository-observations', 'staging', 'store', 'tool-arguments',
    'validation', 'validation-catalog', 'validation-evidence', 'validation-readiness',
    'validation-report'].map(name => `sdlc/src/${name}.mjs`),
  'sdlc/src/github.mjs',
  ...['connection', 'execution-adapter', 'host', 'repository', 'schemas',
    'store-bridge', 'transport']
    .map(name => `sdlc/src/github/${name}.mjs`),
  'sdlc/package.json',
  'hooks/sdlc.json',
  'sdlc/cli.md',
  'sdlc/provider-adapters.md',
  'sdlc/github-adapters.md',
  'sdlc/lifecycle-intent.md',
  ...['sdlc', 'sdlc-requirements', 'sdlc-test-design',
    'sdlc-technical-design', 'sdlc-coding'].map(name =>
    `skills/${name}/SKILL.md`),
  ...['engineering-instructions', 'requirements', 'technical-design',
    'test-plan', 'pr-coverage'].map(name => `sdlc/templates/${name}.md`),
  'sdlc/templates/pr-coverage.schema.json',
  ...['knowledge-retrieval', 'coding', 'testing', 'building',
    'reviewing'].map(name => `sdlc/instructions/${name}.md`),
];
export const BLOCK_START = '<!-- ai-sdlc-framework:start -->';
export const BLOCK_END = '<!-- ai-sdlc-framework:end -->';
export const HOOK_EVENTS = ['sessionStart', 'userPromptSubmitted', 'preToolUse', 'postToolUse', 'postToolUseFailure', 'preCompact', 'agentStop', 'sessionEnd'];
async function prepareMaintenanceHome(store) {
  await fs.mkdir(store.home, { recursive: true, mode: 0o700 });
  store.home = await canonicalPath(store.home);
  store.runtime = path.join(store.home, 'sdlc', 'runtime');
}
function installLock(store) {
  return path.join(store.home, INSTALL_LOCK);
}
function instructionsName(store) { return HOSTS[store.cliHost].instructionsFile; }
function instructionsLimit(store) { return store.cliHost === 'claude' ? LIMITS.artifact : LIMITS.input; }
async function withMaintenanceLock(store, action, { purge = false } = {}) {
  store.home = await canonicalPath(store.home);
  const options = { allowRedirectedParents: purge };
  await requireHostOwnership(store.home, store.cliHost, options);
  await prepareMaintenanceHome(store);
  const lock = installLock(store);
  if (purge) await preparePurgeLock(lock);
  return withLock(lock, async () => {
    await drainRuntimeLeases(store.home);
    await requireHostOwnership(store.home, store.cliHost, options);
    return action();
  });
}
async function purgeOwnedPath(root, relative) {
  requireThat(typeof relative === 'string' && relative &&
    !path.isAbsolute(relative) &&
    !relative.split(/[\\/]/u).includes('..'),
  'PATH', 'Purge requires a literal framework-owned relative path');
  const parts = relative.split(/[\\/]/u);
  let current = await canonicalPath(root);
  for (let index = 0; index < parts.length - 1; index++) {
    const part = parts[index];
    const next = path.join(current, part);
    let stat;
    try { stat = await fs.lstat(next); }
    catch (error) {
      if (error.code === 'ENOENT') return path.join(current, ...parts.slice(index));
      throw error;
    }
    requireThat(!stat.isSymbolicLink() && stat.isDirectory(), 'PATH',
      `Purge refuses to traverse a symlink or non-directory parent: ${relative}`);
    current = next;
  }
  return path.join(current, parts.at(-1));
}
async function preparePurgeLock(file) {
  let stat;
  try { stat = await fs.lstat(file); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  requireThat(!stat.isSymbolicLink(), 'LOCK_BUSY',
    'Purge refuses a symbolic-link install lock');
  let owner;
  try { owner = await readJson(file, { optional: true, limit: 2048 }); }
  catch (error) {
    if (error.code === 'STALE') {
      throw new SdlcError('LOCK_BUSY',
        'Install lock changed while reading its owner');
    }
    if (!['JSON', 'CAPACITY'].includes(error.code)) throw error;
  }
  const valid = owner?.host &&
    Number.isSafeInteger(owner.pid) && owner.pid > 0 &&
    owner.pid <= MAX_PROCESS_ID && owner.token;
  if (valid) {
    requireThat(owner.host === os.hostname(), 'LOCK_BUSY',
      'Purge cannot verify an install lock created by another host');
    try {
      process.kill(owner.pid, 0);
      requireThat(false, 'LOCK_BUSY',
        'Another live process owns the framework install lock');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
    requireThat(await recoverDeadLock(file), 'LOCK_BUSY',
      'Install lock changed during recovery');
    return;
  }
  requireThat(Date.now() - stat.mtimeMs >= INVALID_LOCK_STALE_MS,
    'LOCK_BUSY',
    'Invalid install lock is too recent to prove it was abandoned');
  const guard = `${file}.invalid-recovery`;
  try { await fs.mkdir(guard, { mode: 0o700 }); }
  catch (error) {
    if (error.code === 'EEXIST') {
      throw new SdlcError('LOCK_BUSY',
        'Another process is recovering the invalid install lock');
    }
    throw error;
  }
  try {
    const current = await fs.lstat(file);
    requireThat(current.dev === stat.dev && current.ino === stat.ino &&
      current.size === stat.size && current.mtimeMs === stat.mtimeMs,
    'LOCK_BUSY', 'Install lock changed during recovery');
    await fs.unlink(file);
  } finally {
    await fs.rmdir(guard);
  }
}
async function prepareLegacyInstallLock(store) {
  const legacyRoot = await purgeOwnedPath(store.home, 'sdlc');
  let stat;
  try { stat = await fs.lstat(legacyRoot); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (stat.isSymbolicLink()) return;
  requireThat(stat.isDirectory(), 'PATH',
    'Purge refuses a non-directory legacy framework root');
  await preparePurgeLock(path.join(legacyRoot, '.install.lock'));
}
async function sourceVersion(sourceRoot = SOURCE_ROOT) {
  const pkg = await readJson(path.join(sourceRoot, 'package.json'));
  requireThat(typeof pkg.version === 'string' && pkg.version, 'INSTALL',
    'Package version is unavailable');
  return pkg.version;
}
async function filesUnder(root, prefix = '') {
  const result = [];
  for (const entry of await fs.readdir(path.join(root, prefix), { withFileTypes: true })) {
    requireThat(!entry.isSymbolicLink(), 'PATH', 'Distribution contains an unexpected symlink');
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory()) result.push(...await filesUnder(root, relative));
    else if (entry.isFile()) result.push(relative);
    else requireThat(false, 'PATH', `Distribution contains an unsupported filesystem entry: ${relative}`);
  }
  return result;
}
async function readInstallInputs(entries, read) {
  const values = [];
  const batchSize = 16;
  for (let offset = 0; offset < entries.length; offset += batchSize) {
    const batch = await Promise.allSettled(entries.slice(offset, offset + batchSize).map(read));
    for (const result of batch) {
      if (result.status === 'rejected') throw result.reason;
      values.push(result.value);
    }
  }
  return values;
}
export function canonicalInstalledText(content) {
  return Buffer.from(content.toString('utf8').replace(/\r\n?/gu, '\n'));
}
export function ownedBlock(contents) {
  const start = contents.indexOf(BLOCK_START);
  const end = contents.indexOf(BLOCK_END);
  if (start < 0 && end < 0) return null;
  requireThat(start >= 0 && end >= start && contents.indexOf(BLOCK_START, start + 1) < 0 &&
    contents.indexOf(BLOCK_END, end + 1) < 0, 'INSTALL_CONFLICT', 'Instructions contain duplicate or incomplete ownership delimiters');
  return { start, end: end + BLOCK_END.length, text: contents.slice(start, end + BLOCK_END.length) };
}
function validateOwnershipManifest(manifest) {
  requireThat(manifest && Object.getPrototypeOf(manifest) === Object.prototype &&
    manifest.owner === 'ai-sdlc-framework' &&
    manifest.schemaVersion === 1, 'INSTALL_CONFLICT', 'Unknown ownership manifest');
  requireThat(manifest.files &&
    Object.getPrototypeOf(manifest.files) === Object.prototype &&
    Object.entries(manifest.files).every(([relative, hash]) =>
      relative.split('/').every(part => part && part !== '.' && part !== '..') &&
      !/[\\:\0]/u.test(relative) &&
      typeof hash === 'string' && hash.length === 64 && /^[a-f0-9]{64}$/u.test(hash)),
  'INSTALL_CONFLICT', 'Malformed ownership inventory');
  const block = typeof manifest.instructionsBlock === 'string' ?
    ownedBlock(manifest.instructionsBlock) : null;
  requireThat(block && block.text === manifest.instructionsBlock,
    'INSTALL_CONFLICT', 'Malformed ownership instructions block');
  requireThat((manifest.instructionsOriginallyExisted === undefined ||
    typeof manifest.instructionsOriginallyExisted === 'boolean') &&
    (manifest.version === undefined ||
      typeof manifest.version === 'string' && manifest.version.length > 0),
  'INSTALL_CONFLICT', 'Malformed ownership metadata');
  requireThat(manifest.host === undefined || manifest.host === 'copilot' || manifest.host === 'claude',
    'INSTALL_CONFLICT', 'Invalid installed CLI ownership');
  if (manifest.host === 'claude') {
    requireThat(manifest.instructionsFile === 'CLAUDE.md' &&
      !Object.hasOwn(manifest.files, 'settings.json') && !Object.hasOwn(manifest.files, 'CLAUDE.md'),
    'INSTALL_CONFLICT', 'Shared Claude configuration cannot be an owned file');
    validateClaudeHooks(manifest.claudeHooks);
  }
}
async function readOwnershipManifest(file) {
  if (!(await exists(file))) return null;
  const manifest = await readJson(file);
  validateOwnershipManifest(manifest);
  return manifest;
}
export async function selectMaintenanceSource(store, input) {
  return store.withRuntimeLease({ mutate: true }, () => applyMaintenanceSource(store, input));
}
async function applyMaintenanceSource(store, input) {
  object(input, ['sessionId', 'receiptId', 'input', 'sourceRoot'],
    ['sessionId', 'receiptId', 'input', 'sourceRoot']);
  const sessionId = id(input.sessionId, 'session ID');
  const receiptId = id(input.receiptId, 'receipt ID');
  text(input.input, 'complete user input', LIMITS.input);
  const receipt = await readJson(path.join(store.runtime, 'sessions', sessionId,
    'receipts', `${receiptId}.json`));
  requireThat(receipt.sessionId === sessionId &&
    isCreditedReceiptSource(store.cliHost, receipt.source) &&
    receipt.inputDigest === digest(input.input) &&
    receipt.captureProvenance === 'supported-input-hook',
  'PROVENANCE', 'Maintenance source selection requires the matching captured user input');
  const sourceRoot = await canonicalPath(input.sourceRoot);
  const pkg = await readJson(path.join(sourceRoot, 'package.json'));
  requireThat(pkg.name === 'ai-sdlc-framework' && typeof pkg.version === 'string',
    'INSTALL', 'Selected maintenance source is not an ai-sdlc-framework package');
  const entry = await canonicalPath(path.join(sourceRoot, 'bin', 'sdlc.mjs'));
  requireThat(await exists(entry), 'INSTALL', 'Selected maintenance source has no CLI entry');
  await updateJson(store.sessionPath(sessionId),
    { schemaVersion: 1, revision: 0, sessionId },
    session => {
      const roots = session.maintenanceSourceRoots ?? [];
      session.maintenanceSourceRoots = [...new Set([...roots, sourceRoot])].slice(-8);
      session.maintenanceSelectionReceiptId = receiptId;
      return session;
    });
  return { selected: true, sessionId, sourceRoot, frameworkVersion: pkg.version };
}
async function distributionOperation(home, sourceRoot, cliHost) {
  const files = new Map();
  const entry = path.join(home, 'sdlc', 'bin', 'sdlc.mjs');
  const substitutions = {
    NODE_EXECUTABLE: process.execPath,
    SDLC_ENTRY: entry,
    SDLC_HOME: path.join(home, 'sdlc'),
    KNOWLEDGE_INSTRUCTIONS: path.join(home, 'sdlc', 'instructions', 'knowledge-retrieval.md'),
    CODING_INSTRUCTIONS: path.join(home, 'sdlc', 'instructions', 'coding.md'),
    TESTING_INSTRUCTIONS: path.join(home, 'sdlc', 'instructions', 'testing.md'),
    BUILDING_INSTRUCTIONS: path.join(home, 'sdlc', 'instructions', 'building.md'),
    REVIEWING_INSTRUCTIONS: path.join(home, 'sdlc', 'instructions', 'reviewing.md'),
    LIFECYCLE_INTENT_INSTRUCTIONS: path.join(home, 'sdlc',
      'lifecycle-intent.md'),
  };
  const renderPathTokens = text => {
    for (const [marker, value] of Object.entries(substitutions)) {
      text = text.replaceAll(`{{${marker}}}`, () =>
        JSON.stringify(value).replaceAll('`', '\\u0060'));
    }
    return text;
  };
  const renderClaudePathTokens = text => text.replace(/\{\{([A-Z_]+)\}\}/gu, (token, key) =>
    Object.hasOwn(substitutions, key) ? JSON.stringify(substitutions[key]).replaceAll('`', '\\u0060') : token);
  const proseFiles = new Set(['skills/sdlc/SKILL.md', 'skills/sdlc-coding/SKILL.md',
    'skills/sdlc-test-design/SKILL.md', 'sdlc/templates/test-plan.md', 'sdlc/lifecycle-intent.md',
    HOSTS[cliHost].instructionsFile]);
  const render = (content, target, paths = false) => {
    let text = canonicalInstalledText(content).toString('utf8');
    if (cliHost === 'claude' && proseFiles.has(target)) text = renderHostProse(text, cliHost, home, {
      instructions: target === HOSTS[cliHost].instructionsFile,
      renderPaths: paths ? renderClaudePathTokens : undefined,
    });
    else if (paths) text = cliHost === 'claude' ? renderClaudePathTokens(text) : renderPathTokens(text);
    return Buffer.from(text);
  };
  for (const directory of ['bin', 'src']) {
    const entries = await filesUnder(path.join(sourceRoot, directory));
    const contents = await readInstallInputs(entries, relative =>
      readBytes(path.join(sourceRoot, directory, relative), LIMITS.artifact));
    for (const [index, relative] of entries.entries()) {
      const target = path.posix.join('sdlc', directory, relative.split(path.sep).join('/'));
      files.set(target, canonicalInstalledText(contents[index]));
    }
  }
  files.set('sdlc/package.json',
    canonicalInstalledText(await readBytes(path.join(sourceRoot, 'package.json'), LIMITS.artifact)));
  for (const directory of ['skills', 'templates', 'instructions']) {
    const additions = await readInstallInputs(
      await filesUnder(path.join(sourceRoot, 'assets', directory)), async relative => {
        const target = directory === 'skills' ?
          path.posix.join(directory, relative.split(path.sep).join('/')) :
          path.posix.join('sdlc', directory, relative.split(path.sep).join('/'));
        const content = await readBytes(path.join(sourceRoot, 'assets', directory, relative));
        return [target, render(content, target, directory === 'skills')];
      });
    for (const [target, content] of additions) files.set(target, content);
  }
  if (cliHost === 'copilot') {
    const hooks = await readJson(path.join(sourceRoot, 'assets', 'hooks', 'sdlc.json'));
    for (const handlers of Object.values(hooks.hooks)) for (const handler of handlers) {
      handler.exec = process.execPath;
      handler.args = [...handler.args.map(arg => arg === '__SDLC_ENTRY__' ? entry : arg), '--home', home];
    }
    files.set('hooks/sdlc.json', Buffer.from(`${canonical(hooks)}\n`));
  }
  const documents = await filesUnder(path.join(sourceRoot, 'docs'));
  const documentContents = await readInstallInputs(documents, relative =>
    readBytes(path.join(sourceRoot, 'docs', relative), LIMITS.artifact));
  for (const [index, relative] of documents.entries()) {
    files.set(path.posix.join('sdlc', 'docs', relative.split(path.sep).join('/')),
      canonicalInstalledText(documentContents[index]));
  }
  for (const name of ['README.md', 'CONTRIBUTING.md', 'SUPPORT.md', 'SECURITY.md',
    'CODE_OF_CONDUCT.md', 'OWNERSHIP.md', 'RELEASING.md', 'CHANGELOG.md', 'LICENSE']) {
    requireThat(await exists(path.join(sourceRoot, name)), 'INSTALL',
      `Replacement package is incomplete: missing ${name}`);
    files.set(`sdlc/${name}`, canonicalInstalledText(
      await readBytes(path.join(sourceRoot, name), LIMITS.artifact)));
  }
  for (const [name, source] of [
    ['cli.md', 'docs/reference/cli.md'],
    ['provider-adapters.md', 'docs/integrations/provider-adapters.md'],
    ['github-adapters.md', 'docs/integrations/github-adapters.md'],
  ]) {
    const content = files.get(`sdlc/${source}`);
    requireThat(content, 'INSTALL',
      `Replacement package is incomplete: missing ${source}`);
    const installed = rebaseDocumentationLinks(content.toString('utf8'),
      `sdlc/${source}`, `sdlc/${name}`);
    files.set(`sdlc/${name}`, Buffer.from(installed));
  }
  files.set('sdlc/lifecycle-intent.md', render(
    await readBytes(path.join(sourceRoot, 'assets', 'lifecycle-intent.md')), 'sdlc/lifecycle-intent.md'));
  const { instructionsFile } = HOSTS[cliHost];
  const instructions = render(
    await readBytes(path.join(sourceRoot, 'assets', 'instructions.md')), instructionsFile, true).toString('utf8');
  const block = `${BLOCK_START}\n${instructions.trimEnd()}\n${BLOCK_END}`;
  for (const relative of REQUIRED_INSTALLED_FILES) {
    if (relative === 'hooks/sdlc.json' && cliHost === 'claude') continue;
    requireThat(files.has(relative), 'INSTALL',
      `Replacement package is incomplete: missing ${relative}`);
  }
  const documentation = await observeInstallPhase('documentation', () =>
    checkPackagedDocumentation(files, { managedInstructions: block, instructionsFile }));
  requireThat(documentation.diagnostics.length === 0, 'INSTALL',
    `Replacement package has invalid documentation: ${documentation.diagnostics.join('; ')}`);
  const pkg = JSON.parse(files.get('sdlc/package.json').toString('utf8'));
  requireThat(pkg.name === 'ai-sdlc-framework' &&
    pkg.bin?.sdlc === './bin/sdlc.mjs' &&
    typeof pkg.version === 'string' && pkg.version,
  'INSTALL', 'Replacement package metadata is invalid');
  return { files, block };
}

async function readInstallTarget(file, limit = LIMITS.artifact) {
  return await statOrMissing(file) ? readBytes(file, limit) : null;
}
const sameBytes = (left, right) => left === right || Boolean(left && right && left.equals(right));
async function applyInstallChange(change) {
  requireThat(sameBytes(await readInstallTarget(change.target), change.before), 'INSTALL_CONFLICT',
    `Concurrent edit preserved: ${change.relative}`);
  if (change.content) await atomicWrite(change.target, change.content, {
    mode: change.relative === 'sdlc/bin/sdlc.mjs' ? 0o700 : 0o600,
  });
  else await fs.unlink(change.target);
}

async function installLocked(store, {
  sourceRoot = SOURCE_ROOT,
  fault = async () => {},
  prepared,
  preparedVersion,
} = {}) {
    installPhase('replacement-preflight', 'begin');
    const manifestFile = await safePath(store.home, 'sdlc/install-manifest.json');
    const beforeManifest = await readInstallTarget(manifestFile, LIMITS.input);
    const previous = await readOwnershipManifest(manifestFile);
    const { files, block } = prepared ?? await distribution(store.home, sourceRoot, { cliHost: store.cliHost });
    const claude = store.cliHost === 'claude';
    const instructionsRelative = instructionsName(store);
    const instructionsFile = claude ? await purgeOwnedPath(store.home, instructionsRelative) :
      await safePath(store.home, instructionsRelative);
    const beforeInstructions = await readInstallTarget(instructionsFile, instructionsLimit(store));
    const original = beforeInstructions?.toString('utf8') ?? '';
    const owned = ownedBlock(original);
    requireThat(!owned || (previous && owned.text === previous.instructionsBlock), 'INSTALL_CONFLICT', 'Modified/unowned instructions block preserved');
    const nextInstructions = owned ? original.slice(0, owned.start) + block + original.slice(owned.end) :
      appendInstructions(original, block);
    requireThat(!claude || Buffer.byteLength(nextInstructions) <= LIMITS.artifact,
      'CAPACITY', 'Claude instructions exceed the installed size limit');
    const settings = claude ? await planSettingsInstall(store.home,
      await purgeOwnedPath(store.home, 'settings.json'), previous?.claudeHooks) : null;
    const inspected = await readInstallInputs([...files], async ([relative, content]) => {
      const target = await safePath(store.home, relative);
      const before = await exists(target) ? await readBytes(target, LIMITS.artifact) : null;
      requireThat(!before || previous?.files[relative] === digest(before), 'INSTALL_CONFLICT', `Modified or unowned file preserved: ${relative}`);
      return !before || !before.equals(content) ? { relative, target, before, content } : null;
    });
    const changes = inspected.filter(Boolean);
    for (const [relative, hash] of Object.entries(previous ? previous.files : {})) {
      if (files.has(relative)) continue;
      const target = await purgeOwnedPath(store.home, relative);
      if (await exists(target)) {
        requireThat(!(await fs.lstat(target)).isSymbolicLink(), 'INSTALL_CONFLICT',
          `Obsolete symlink preserved: ${relative}`);
        const before = await readBytes(target, LIMITS.artifact);
        requireThat(digest(before) === hash, 'INSTALL_CONFLICT', `Modified obsolete file preserved: ${relative}`);
        changes.push({ relative, target, before, content: null });
      }
    }
    if (nextInstructions !== original) changes.push({ relative: instructionsRelative, target: instructionsFile,
      before: beforeInstructions, content: Buffer.from(nextInstructions) });
    if (settings?.change) changes.push(settings.change);
    const ownerFile = path.join(store.runtime, 'host.json');
    const beforeOwner = await readInstallTarget(ownerFile, LIMITS.record);
    const nextOwner = Buffer.from(`${canonical(hostRecord(store.cliHost))}\n`);
    const ownerRelative = 'sdlc/runtime/host.json', manifestRelative = 'sdlc/install-manifest.json';
    if (!sameBytes(beforeOwner, nextOwner)) changes.push({ relative: ownerRelative, target: ownerFile,
      before: beforeOwner, content: nextOwner });
    const manifest = { schemaVersion: 1, owner: 'ai-sdlc-framework',
      version: preparedVersion ?? await sourceVersion(sourceRoot),
      files: Object.fromEntries([...files].map(([relative, content]) => [relative, digest(content)])), instructionsBlock: block,
      instructionsOriginallyExisted: previous?.instructionsOriginallyExisted ?? (claude ? beforeInstructions !== null : original !== ''),
      ...(claude ? { host: store.cliHost, instructionsFile: instructionsRelative, claudeHooks: settings.ownership } : {}) };
    const nextManifest = Buffer.from(`${canonical(persistedJsonBudget(manifest, LIMITS.input, 'Install manifest'))}\n`);
    if (changes.length || !sameBytes(beforeManifest, nextManifest)) changes.push({
      relative: manifestRelative, target: manifestFile, before: beforeManifest, content: nextManifest,
    });
    installPhase('replacement-preflight', 'end', changes.length);
    const applied = [];
    let inFlight;
    try {
      installPhase('replacement-writes', 'begin');
      for (const change of changes) {
        inFlight = change;
        if (change.relative === manifestRelative) await observeInstallPhase('manifest', () => applyInstallChange(change));
        else await applyInstallChange(change);
        applied.push(change);
        inFlight = undefined;
        installProgress('replacement-writes', applied.length);
        await fault(change.relative);
      }
      installPhase('replacement-writes', 'end', applied.length);
      return { installed: true,
        changedFiles: changes.map(change => change.relative).filter(relative => ![ownerRelative, manifestRelative].includes(relative)),
        home: store.home, entry: path.join(store.home, 'sdlc', 'bin', 'sdlc.mjs'),
        nextAction: `Restart ${claude ? 'Claude Code' : 'Copilot CLI'}, run doctor, and verify supported hook fixtures before relying on enforcement.` };
    } catch (error) {
      const preserved = [], rollbackFailures = [];
      const attempted = inFlight ? [...applied, inFlight] : applied;
      for (const change of attempted.reverse()) {
        try {
          const current = await readInstallTarget(change.target);
          if (sameBytes(current, change.before)) continue;
          if (!sameBytes(current, change.content)) { preserved.push(change.relative); continue; }
          await applyInstallChange({ ...change, content: change.before, before: current });
        } catch (rollbackError) {
          rollbackFailures.push({ path: change.relative, code: rollbackError.code ?? 'ERROR' });
        }
      }
      throw new SdlcError('INSTALL_FAILED', error.message, { preservedConcurrentEdits: preserved,
        ...(rollbackFailures.length ? { rollbackFailures } : {}) });
    }
}
async function installOperation(store, options = {}) {
  store.home = await canonicalPath(store.home);
  await requireHostOwnership(store.home, store.cliHost);
  const sourceRoot = options.sourceRoot ?? SOURCE_ROOT;
  const prepared = await distribution(store.home, sourceRoot, { cliHost: store.cliHost });
  const preparedVersion = JSON.parse(prepared.files.get('sdlc/package.json').toString('utf8')).version;
  installPhase('install-lock', 'begin');
  const result = await withMaintenanceLock(store, () => {
    installPhase('install-lock', 'end');
    return installLocked(store, { ...options, prepared, preparedVersion });
  });
  installPhase('lock-release', 'end');
  return result;
}
function appendInstructions(original, block) {
  return `${original}${original && !original.endsWith('\n') ? '\n' : ''}${original ? '\n' : ''}${block}\n`;
}
async function cleanInstallOperation(store, {
  sourceRoot = SOURCE_ROOT,
  fault = async () => {},
} = {}) {
  store.home = await canonicalPath(store.home);
  await requireHostOwnership(store.home, store.cliHost, { allowRedirectedParents: true });
  const source = await canonicalPath(sourceRoot);
  const executingSource = await canonicalPath(SOURCE_ROOT);
  requireThat(!within(store.home, executingSource), 'INSTALL_CONFLICT',
    `Clean installation must execute from a package outside ${HOSTS[store.cliHost].homeVariable}`);
  requireThat(!within(store.home, source), 'INSTALL_CONFLICT',
    `Clean installation source must be outside ${HOSTS[store.cliHost].homeVariable}`);
  const prepared = await distribution(store.home, source, { cliHost: store.cliHost });
  const preparedVersion = JSON.parse(prepared.files.get('sdlc/package.json').toString('utf8')).version;
  installPhase('purge-lock', 'begin');
  const result = await withMaintenanceLock(store, async () => {
    installPhase('purge-lock', 'end');
    await prepareLegacyInstallLock(store);
    const plan = await observeInstallPhase('purge-preflight', () => preflightPurge(store));
    if (store.cliHost === 'claude') {
      const instructionsFile = await purgeOwnedPath(store.home, instructionsName(store));
      const userText = plan.instructions ? (plan.instructions.next.trim() ? plan.instructions.next : '') :
        (await readInstallTarget(instructionsFile, LIMITS.artifact))?.toString('utf8') ?? '';
      requireThat(Buffer.byteLength(appendInstructions(userText, prepared.block)) <= LIMITS.artifact,
        'CAPACITY', 'Replacing Claude instructions would exceed the installed size limit');
      const settingsFile = await purgeOwnedPath(store.home, 'settings.json');
      await planSettingsInstall(store.home, settingsFile, undefined, {
        projected: plan.settings?.change ? plan.settings.change.content : undefined,
      });
    }
    const purge = await purgeLocked(store, plan);
    try {
      const installed = await installLocked(store, {
        sourceRoot: source,
        fault,
        prepared,
        preparedVersion,
      });
      return {
        ...installed,
        purgedExisting: true,
        purge,
      };
    } catch (error) {
      throw new SdlcError('INSTALL_FAILED',
        `The previous framework was purged, but replacement installation failed: ${error.message}`,
        { purgedExisting: true, purge, causeCode: error.code });
    }
  }, { purge: true });
  installPhase('lock-release', 'end');
  return result;
}
async function uninstallLocked(store) {
    const name = instructionsName(store);
    const claude = store.cliHost === 'claude';
    const manifestLiteral = await purgeOwnedPath(store.home,
      'sdlc/install-manifest.json');
    try {
      if ((await fs.lstat(manifestLiteral)).isSymbolicLink()) {
        return {
          uninstalled: false,
          removed: [],
          preserved: ['sdlc/install-manifest.json:symlink'],
          reason: 'Ownership manifest is a symlink; normal uninstall preserved all content.',
        };
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const manifestFile = await safePath(store.home,
      'sdlc/install-manifest.json');
    const manifest = await readOwnershipManifest(manifestFile);
    const files = manifest ? manifest.files : {};
    const removed = [], preserved = [];
    const remaining = {};
    const settings = claude ? await planSettingsUninstall(store.home,
      await purgeOwnedPath(store.home, 'settings.json'), manifest?.claudeHooks) : null;
    if (settings) preserved.push(...settings.preserved);
    for (const relative of Object.keys(files)) {
      const literal = await purgeOwnedPath(store.home, relative);
      let stat;
      try { stat = await fs.lstat(literal); }
      catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
      if (stat.isSymbolicLink()) continue;
      requireThat(stat.isFile(), 'INSTALL_CONFLICT',
        `Non-file ownership entry preserved: ${relative}`);
      await readBytes(literal, LIMITS.artifact);
    }
    const instructionPreflight = await purgeOwnedPath(store.home, name);
    try {
      const stat = await fs.lstat(instructionPreflight);
      if (!stat.isSymbolicLink()) {
        ownedBlock((await readBytes(instructionPreflight, instructionsLimit(store))).toString('utf8'));
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (settings?.change) {
      await applyInstallChange(settings.change);
      removed.push('settings.json:owned-hooks');
    }
    for (const [relative, hash] of Object.entries(files)) {
      if (settings?.preserveRuntime && /^(?:sdlc\/(?:src|bin)\/|sdlc\/package\.json$)/u.test(relative)) {
        remaining[relative] = hash;
        preserved.push(relative);
        continue;
      }
      const literal = await purgeOwnedPath(store.home, relative);
      try {
        if ((await fs.lstat(literal)).isSymbolicLink()) {
          preserved.push(`${relative}:symlink`);
          remaining[relative] = hash;
          continue;
        }
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }
      const target = await safePath(store.home, relative);
      if (!(await exists(target))) continue;
      if (digest(await readBytes(target, LIMITS.artifact)) !== hash) {
        preserved.push(relative);
        remaining[relative] = hash;
        continue;
      }
      await fs.unlink(target); removed.push(relative);
    }
    const instructionsLiteral = await purgeOwnedPath(store.home, name);
    try {
      if ((await fs.lstat(instructionsLiteral)).isSymbolicLink()) {
        preserved.push(`${name}:symlink`);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const instructionsFile = preserved.includes(
      `${name}:symlink`) ? null :
      await safePath(store.home, name);
    if (instructionsFile && await exists(instructionsFile)) {
      const original = (await readBytes(instructionsFile, instructionsLimit(store))).toString('utf8');
      const block = ownedBlock(original);
      if (block && block.text !== manifest?.instructionsBlock) preserved.push(`${name}:modified-owned-block`);
      else if (block) {
        const next = original.slice(0, block.start) + original.slice(block.end);
        if (!manifest?.instructionsOriginallyExisted && !next.trim()) await fs.unlink(instructionsFile);
        else await atomicWrite(instructionsFile, next);
        removed.push(`${name}:owned-block`);
      }
    }
    if (manifest) {
      if (settings?.preserveRuntime) preserved.push('sdlc/install-manifest.json');
      if (preserved.length) await writeJson(manifestFile, { ...manifest, files: remaining,
        ...(settings ? { claudeHooks: { ...manifest.claudeHooks, handlers: settings.retained } } : {}) });
      else await fs.unlink(manifestFile);
    }
    return {
      uninstalled: preserved.length === 0 && !settings?.preserveRuntime,
      removed,
      preserved,
      reason: !manifest ? 'No ownership manifest was present.' : settings?.preserveRuntime ?
        'A retained hook may use the framework runtime. Edit or remove the hook in settings.json before uninstalling again, or explicitly purge.' : undefined,
    };
}
async function preflightPurge(store) {
  const name = instructionsName(store);
  const claude = store.cliHost === 'claude';
  let settings = null;
  if (claude) {
    let manifest;
    try { manifest = await readOwnershipManifest(await purgeOwnedPath(store.home, 'sdlc/install-manifest.json')); }
    catch (error) {
      if (!['INSTALL_CONFLICT', 'CAPACITY', 'JSON', 'PATH'].includes(error.code)) throw error;
    }
    settings = await planSettingsPurge(store.home,
      await purgeOwnedPath(store.home, 'settings.json'), manifest?.claudeHooks);
  }
  const instructionsEntry = await purgeOwnedPath(store.home,
    name);
  let instructions = null;
  let instructionsFile = instructionsEntry;
  let instructionsSymlink = false;
  try {
    instructionsSymlink = (await fs.lstat(instructionsEntry)).isSymbolicLink();
    if (instructionsSymlink) {
      requireThat(!claude, 'PATH', 'Refusing to purge a shared CLAUDE.md through a symlink');
      instructionsFile = await safePath(store.home, name);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (await exists(instructionsFile)) {
    const original = (await readBytes(instructionsFile, instructionsLimit(store))).toString('utf8');
    const block = ownedBlock(original);
    if (block) {
      let before = original.slice(0, block.start);
      let after = original.slice(block.end);
      if (before.endsWith('\n\n') && after.startsWith('\n')) {
        before = before.slice(0, -1);
        after = after.slice(1);
      }
      instructions = {
        file: instructionsFile,
        original: Buffer.from(original),
        next: before + after,
        symlink: instructionsSymlink,
      };
    }
  }
  const directories = await Promise.all([
    'skills/sdlc',
    'skills/sdlc-requirements',
    'skills/sdlc-test-design',
    'skills/sdlc-technical-design',
    'skills/sdlc-coding',
    'sdlc',
  ].map(relative => purgeOwnedPath(store.home, relative)
    .then(file => ({ relative, file }))));
  return {
    instructions,
    settings,
    hook: claude ? null : await purgeOwnedPath(store.home, 'hooks/sdlc.json'),
    directories,
    cleanupDirectories: await Promise.all((claude ? ['skills'] : ['hooks', 'skills'])
      .map(relative => purgeOwnedPath(store.home, relative))),
  };
}
async function purgeLocked(store, prepared) {
  const plan = prepared ?? await observeInstallPhase('purge-preflight', () => preflightPurge(store));
  const removed = [];
  installPhase('purge-remove', 'begin');
  try {
    if (plan.instructions) {
      const current = await readBytes(plan.instructions.file, instructionsLimit(store));
      requireThat(current.equals(plan.instructions.original), 'INSTALL_CONFLICT',
        `${HOSTS[store.cliHost].shortName} instructions changed during purge preflight`);
      if (!plan.instructions.next.trim() && !plan.instructions.symlink) {
        await fs.unlink(plan.instructions.file);
      } else {
        await atomicWrite(plan.instructions.file, plan.instructions.next);
      }
      removed.push(`${instructionsName(store)}:owned-block`);
    }
    if (plan.settings?.change) {
      await applyInstallChange(plan.settings.change);
      removed.push('settings.json:owned-hooks');
    }
    if (plan.hook) {
      const hook = await purgeOwnedPath(store.home, 'hooks/sdlc.json');
      requireThat(hook === plan.hook, 'PATH', 'Hook parent changed during purge');
      await fs.rm(hook, { force: true });
      removed.push('hooks/sdlc.json');
    }
    for (const { relative, file: planned } of plan.directories) {
      const current = await purgeOwnedPath(store.home, relative);
      requireThat(current === planned, 'PATH',
        `Owned path parent changed during purge: ${relative}`);
      await fs.rm(current, { recursive: true, force: true });
      removed.push(relative);
      installProgress('purge-remove', removed.length);
    }
    for (const planned of plan.cleanupDirectories) {
      const relative = path.relative(store.home, planned);
      const current = await purgeOwnedPath(store.home, relative);
      requireThat(current === planned, 'PATH',
        `Cleanup path parent changed during purge: ${relative}`);
      try { await fs.rmdir(current); }
      catch (error) {
        if (!['ENOENT', 'ENOTEMPTY'].includes(error.code)) throw error;
      }
    }
  } catch (error) {
    throw new SdlcError('PURGE_FAILED',
      `Framework purge failed after removing ${removed.length} owned paths: ${error.message}`,
      { purgeStarted: removed.length > 0, removed, causeCode: error.code });
  }
  installPhase('purge-remove', 'end', removed.length);
  return {
    purged: true,
    uninstalled: true,
    removed,
    preserved: [],
    runtime: 'Irreversibly removed all framework runtime state and known framework-owned paths.',
  };
}
async function uninstallOperation(store, { purge = false } = {}) {
  if (!purge) {
    const result = await withMaintenanceLock(store, () => uninstallLocked(store));
    return {
      ...result,
      runtime: 'Retained all runtime decisions, evidence and uncertain operations. No directories were deleted.',
    };
  }
  return withMaintenanceLock(store, async () => {
    await prepareLegacyInstallLock(store);
    const result = await purgeLocked(store);
    return {
      ...result,
      runtime: 'Irreversibly removed all framework runtime state and known framework-owned paths.',
    };
  }, { purge: true });
}
async function doctorOperation(store) {
  store.home = await canonicalPath(store.home);
  store.runtime = path.join(store.home, 'sdlc', 'runtime');
  await requireHostOwnership(store.home, store.cliHost);
  const claude = store.cliHost === 'claude';
  const host = HOSTS[store.cliHost];
  const manifestFile = path.join(store.home, 'sdlc', 'install-manifest.json');
  const manifest = await readJson(manifestFile, { optional: true });
  const findings = [];
  if (manifest) for (const [relative, hash] of Object.entries(manifest.files)) {
    const target = await safePath(store.home, relative);
    if (!(await exists(target)) || digest(await readBytes(target, LIMITS.artifact)) !== hash) findings.push(`Missing or modified installed file: ${relative}`);
  }

  if (manifest?.instructionsBlock) {
    const instructionsFile = path.join(store.home, host.instructionsFile);
    if (!(await exists(instructionsFile))) {
      findings.push(`Missing installed ${host.shortName} instruction block`);
    } else {
      let block;
      try { block = ownedBlock((await readBytes(instructionsFile, instructionsLimit(store))).toString('utf8')); }
      catch { block = null; }
      if (!block || block.text !== manifest.instructionsBlock) {
        findings.push(`Missing or modified installed ${host.shortName} instruction block`);
      }
      if (claude) {
        findings.push(...await inspectSettingsDoctor(store.home,
          await purgeOwnedPath(store.home, 'settings.json'), manifest?.claudeHooks));
        findings.push(...await inspectInputGuards(store));
      }
    }
  }
  const platform = await platformCapabilities();
  return { nodeVersion: process.version, nodeSupported: Number(process.versions.node.split('.')[0]) >= 22,
    installed: Boolean(manifest), home: store.home, findings,
    ...(claude ? { host: store.cliHost } : {}),
    frameworkVersion: manifest?.version ?? await sourceVersion(),
    platform,
    adapter: claude ? {
      contract: 'Claude Code exec-form command hooks with onFailure: continue',
      events: Object.keys(CLAUDE_HOOK_EVENTS), minimumVersion: '2.1.295',
      codeModeTimeoutVersion: '2.1.329',
      structuredAskUser: 'AskUserQuestion cannot establish authority',
      promptOrigin: 'Unmarked host-initiated turns cannot be distinguished offline',
      liveCliVersion: 'unverified: fixture conformance does not verify native startup, timeouts or effective managed policy',
    } : { contract: 'GitHub Copilot CLI hooks reference, camelCase, snake_case and documented PascalCase payloads (2026-09-09)',
      events: HOOK_EVENTS, commandExecution: 'exec + args (no shell)', structuredAskUser: 'Full textResultForLlm receipt only; arbitrary transcript imports unsupported',
      liveCliVersion: 'unverified: fixture conformance is not a smoke test of the running Copilot version',
      preToolUse: 'lifecycle-stage findings are one-time advisories; other findings are unmanaged; all framework results fall through',
      shells: {
        bash: 'supported conservative literal subset',
        powershell: 'supported conservative literal subset; native Windows verification remains host-specific',
        cmd: 'supported conservative literal subset; UNC cwd unavailable pending native mapping/cleanup verification',
      },
      compaction: 'preCompact invalidates only the affected session',
      timeout: 'Command hook timeouts and framework errors fall through; hooks are not a security boundary' },
    capabilities: { localLedger: true, networkClients: false, providerAccess: 'agent-owned/unverified', scheduler: 'host-owned/unverified',
      builtInReview: claude ? 'Claude Code /code-review (/review); user-attested and not vendor-authenticated' :
        'GitHub Copilot CLI /review required; live command availability remains unverified until exercised',
      crossPlatform: {
        supported: ['macOS', 'Windows PowerShell', 'Windows Command Prompt'],
        currentHost: platform.platform,
        nativeVerification: platform.verification.status,
        nonHostIntegration: 'unverified',
      } } };
}

export async function distribution(home, sourceRoot = SOURCE_ROOT, { cliHost = DEFAULT_HOST } = {}) {
  return observeInstallOperation(() => observeInstallPhase('distribution', () =>
    distributionOperation(home, sourceRoot, validateCliHost(cliHost))));
}

export async function install(store, options = {}) {
  return observeInstallOperation(() => observeInstallPhase('install', () =>
    installOperation(store, options)));
}

export async function cleanInstall(store, options = {}) {
  return observeInstallOperation(() => observeInstallPhase('clean-install', () =>
    cleanInstallOperation(store, options)));
}

export async function uninstall(store, options = {}) {
  return observeInstallOperation(() => observeInstallPhase('uninstall', () =>
    uninstallOperation(store, options)));
}

export async function doctor(store) {
  return observeInstallOperation(() => observeInstallPhase('doctor', () => doctorOperation(store)));
}
