import path from 'node:path';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { LIMITS, canonical, digest, id, object, requireThat, SdlcError, text } from './core.mjs';
import { atomicWrite, canonicalPath, exists, readBytes, readJson,
  recoverDeadLock, safePath, updateJson, withLock, within,
  writeJson } from './files.mjs';
import { platformCapabilities } from './platform.mjs';
import { checkPackagedDocumentation, rebaseDocumentationLinks, splitPage } from './documentation-links.mjs';
import { DEFAULT_HOST, guideFor, holdsInput, HOSTS, isGuideOfAnother, selectHost } from './hosts.mjs';
import { installPhase, installProgress, observeInstallOperation, observeInstallPhase } from './install-progress.mjs';

const SOURCE_ROOT = fileURLToPath(new URL('../', import.meta.url));
const INSTALL_LOCK = '.ai-sdlc-framework.install.lock';
const MAX_PROCESS_ID = 0x7fffffff;
const INVALID_LOCK_STALE_MS = 1000;
const HOOK_FILE = 'hooks/sdlc.json';
const REQUIRED_INSTALLED_FILES = [
  'sdlc/bin/sdlc.mjs',
  ...['artifacts', 'audit', 'authority', 'checks', 'claude-settings', 'cli', 'cli-arguments', 'core', 'decisions',
    'coverage', 'coverage-cli', 'current-evidence', 'doc-review', 'evidence', 'external-results', 'files', 'gate', 'git', 'hooks',
    'documentation-links', 'host-claude', 'host-copilot', 'host-invocations', 'hosts', 'install', 'install-progress', 'monitor-evidence', 'monitors',
    'observation-retention', 'operations',
    'planned-tests', 'platform', 'policy', 'pr', 'pr-description', 'provider-adapters', 'recovery', 'schemas',
    'readiness-cli', 'repository-observations', 'staging', 'store', 'tool-arguments',
    'validation', 'validation-catalog', 'validation-evidence', 'validation-readiness',
    'validation-report', 'test-results', 'runtime-validation', 'review-task', 'early-changes', 'unattended-rules', 'guides', 'unattended'].map(name => `sdlc/src/${name}.mjs`),
  'sdlc/src/github.mjs',
  ...['connection', 'execution-adapter', 'host', 'repository', 'schemas',
    'store-bridge', 'transport']
    .map(name => `sdlc/src/github/${name}.mjs`),
  'sdlc/package.json',
  HOOK_FILE,
  'sdlc/cli.md',
  'sdlc/provider-adapters.md',
  'sdlc/github-adapters.md',
  'sdlc/lifecycle-intent.md',
  ...['sdlc', 'sdlc-requirements', 'sdlc-test-design',
    'sdlc-technical-design', 'sdlc-coding', 'sdlc-unattended'].map(name =>
    `skills/${name}/SKILL.md`),
  ...['engineering-instructions', 'requirements', 'technical-design',
    'test-plan', 'pr-coverage'].map(name => `sdlc/templates/${name}.md`),
  'sdlc/templates/pr-coverage.schema.json',
  ...['starting', 'knowledge-retrieval', 'coding', 'testing', 'building', 'reviewing', 'publishing', 'monitoring']
    .map(job => `sdlc/instructions/${job}/common.md`),
  ...['starting', 'coding', 'testing', 'reviewing', 'publishing'].flatMap(job =>
    ['manual', 'unattended'].map(mode => `sdlc/instructions/${job}/${mode}.md`)),
  'sdlc/instructions/deploying/manual.md',
];
const GUIDE_MARKERS = {
  STARTING: 'starting/common.md', KNOWLEDGE: 'knowledge-retrieval/common.md', CODING: 'coding/common.md',
  TESTING: 'testing/common.md', BUILDING: 'building/common.md', REVIEWING: 'reviewing/common.md',
  PUBLISHING: 'publishing/common.md', MONITORING: 'monitoring/common.md', UNATTENDED: 'starting/unattended.md',
};
const CLI_REFERENCE = 'sdlc/docs/reference/cli.md';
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
  requireThat(manifest.host === undefined || Object.hasOwn(HOSTS, manifest.host) &&
    (!HOSTS[manifest.host].settings || typeof manifest.settingsOriginallyExisted === 'boolean'),
  'INSTALL_CONFLICT', 'Malformed ownership of the agent CLI settings');
  requireThat((manifest.instructionsOriginallyExisted === undefined ||
    typeof manifest.instructionsOriginallyExisted === 'boolean') &&
    (manifest.version === undefined ||
      typeof manifest.version === 'string' && manifest.version.length > 0),
  'INSTALL_CONFLICT', 'Malformed ownership metadata');
}
async function readOwnershipManifest(file) {
  if (!(await exists(file))) return null;
  const manifest = await readJson(file);
  validateOwnershipManifest(manifest);
  return manifest;
}
export async function selectMaintenanceSource(store, input) {
  object(input, ['sessionId', 'receiptId', 'input', 'sourceRoot'],
    ['sessionId', 'receiptId', 'input', 'sourceRoot']);
  const sessionId = id(input.sessionId, 'session ID');
  const receiptId = id(input.receiptId, 'receipt ID');
  text(input.input, 'complete user input', LIMITS.input);
  const receipt = await readJson(path.join(store.runtime, 'sessions', sessionId,
    'receipts', `${receiptId}.json`));
  requireThat(receipt.sessionId === sessionId &&
    ['userPromptSubmitted', 'ask_user'].includes(receipt.source) &&
    holdsInput(store.host, receipt, input.input) &&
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
// Every command that changes a home checks first that no other agent CLI owns it.
const requireOwnHome = store => selectHost({ host: store.host.id, home: store.home });

const renderWords = (content, words) => Buffer.from(Object.entries(words).reduce((text, [marker, value]) =>
  text.replaceAll(`{{${marker}}}`, () => value), canonicalInstalledText(content).toString('utf8')));

async function distributionOperation(home, sourceRoot, host) {
  const files = new Map();
  const entry = path.join(home, 'sdlc', 'bin', 'sdlc.mjs');
  const substitutions = {
    NODE_EXECUTABLE: process.execPath,
    SDLC_ENTRY: entry,
    SDLC_HOME: path.join(home, 'sdlc'),
    GUIDES: path.join(home, 'sdlc', 'instructions'),
    ...Object.fromEntries(Object.entries(GUIDE_MARKERS).map(([marker, guide]) =>
      [`${marker}_INSTRUCTIONS`, path.join(home, 'sdlc', 'instructions', ...guide.split('/'))])),
    LIFECYCLE_INTENT_INSTRUCTIONS: path.join(home, 'sdlc',
      'lifecycle-intent.md'),
  };
  const render = content => {
    let text = renderWords(content, host.words).toString('utf8');
    for (const [marker, value] of Object.entries(substitutions)) {
      text = text.replaceAll(`{{${marker}}}`, () =>
        JSON.stringify(value).replaceAll('`', '\\u0060'));
    }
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
  // The installed copy needs the name, version and entry points, not the text for the npm page.
  // It also has to know its agent CLI when the manifest is lost, or it would take another home.
  const { description, keywords, scripts, ...metadata } = await readJson(path.join(sourceRoot, 'package.json'));
  files.set('sdlc/package.json', Buffer.from(`${JSON.stringify({ ...metadata, installedFor: host.id }, null, 2)}\n`));
  for (const directory of ['skills', 'templates', 'instructions']) {
    const additions = await readInstallInputs(
      await filesUnder(path.join(sourceRoot, 'assets', directory)), async relative => {
        const target = directory === 'skills' ?
          path.posix.join(directory, relative.split(path.sep).join('/')) :
          path.posix.join('sdlc', directory, relative.split(path.sep).join('/'));
        const content = await readBytes(path.join(sourceRoot, 'assets', directory, relative));
        return [target, directory === 'skills' ? render(content) : renderWords(content, host.words)];
      });
    for (const [target, content] of additions) files.set(target, content);
  }
  if (!host.settings) {
    const hooks = await readJson(path.join(sourceRoot, 'assets', 'hooks', 'sdlc.json'));
    for (const handlers of Object.values(hooks.hooks)) for (const handler of handlers) {
      handler.exec = process.execPath;
      handler.args = [...handler.args.map(arg => arg === '__SDLC_ENTRY__' ? entry : arg), '--home', home];
    }
    files.set(HOOK_FILE, Buffer.from(`${canonical(hooks)}\n`));
  }
  // Development records stay in the repository; a source checkout has them, the package does not.
  // An installation holds the guide of its own agent CLI only.
  const documents = (await filesUnder(path.join(sourceRoot, 'docs'))).filter(relative =>
    relative.split(path.sep)[0] !== 'sdlc' &&
    !isGuideOfAnother(host, relative.split(path.sep).join('/')));
  const guide = (name, content) => name.endsWith('.md') ?
    Buffer.from(guideFor(host, canonicalInstalledText(content).toString('utf8'))) : canonicalInstalledText(content);
  const documentContents = await readInstallInputs(documents, relative =>
    readBytes(path.join(sourceRoot, 'docs', relative), LIMITS.artifact));
  for (const [index, relative] of documents.entries()) {
    files.set(path.posix.join('sdlc', 'docs', relative.split(path.sep).join('/')),
      guide(relative, documentContents[index]));
  }
  for (const name of ['README.md', 'CONTRIBUTING.md', 'SUPPORT.md', 'SECURITY.md',
    'CODE_OF_CONDUCT.md', 'OWNERSHIP.md', 'RELEASING.md', 'CHANGELOG.md', 'LICENSE']) {
    requireThat(await exists(path.join(sourceRoot, name)), 'INSTALL',
      `Replacement package is incomplete: missing ${name}`);
    files.set(`sdlc/${name}`, guide(name,
      await readBytes(path.join(sourceRoot, name), LIMITS.artifact)));
  }
  for (const [name, source] of [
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
  // The agent reads the index and the file of its topic. The guides link to the whole page in `docs`.
  requireThat(files.has(CLI_REFERENCE), 'INSTALL', `Replacement package is incomplete: missing ${CLI_REFERENCE}`);
  for (const [name, text] of splitPage(files.get(CLI_REFERENCE).toString('utf8'), { from: CLI_REFERENCE,
    index: 'sdlc/cli.md', directory: 'sdlc/cli', kept: ['Command index', 'Conventions'] })) files.set(name, Buffer.from(text));
  files.set('sdlc/lifecycle-intent.md', renderWords(
    await readBytes(path.join(sourceRoot, 'assets', 'lifecycle-intent.md')), host.words));
  const instructions = render(
    await readBytes(path.join(sourceRoot, 'assets', 'instructions.md'))).toString('utf8');
  const block = `${BLOCK_START}\n${instructions.trimEnd()}\n${BLOCK_END}`;
  for (const relative of REQUIRED_INSTALLED_FILES) {
    requireThat(files.has(relative) || (relative === HOOK_FILE && host.settings), 'INSTALL',
      `Replacement package is incomplete: missing ${relative}`);
  }
  const documentation = await observeInstallPhase('documentation', () =>
    checkPackagedDocumentation(files, { managedInstructions: block, instructionsFile: host.instructionsFile }));
  requireThat(documentation.diagnostics.length === 0, 'INSTALL',
    `Replacement package has invalid documentation: ${documentation.diagnostics.join('; ')}`);
  const pkg = JSON.parse(files.get('sdlc/package.json').toString('utf8'));
  requireThat(pkg.name === 'ai-sdlc-framework' &&
    pkg.bin?.sdlc === './bin/sdlc.mjs' &&
    typeof pkg.version === 'string' && pkg.version,
  'INSTALL', 'Replacement package metadata is invalid');
  return { files, block };
}
const changeMode = change => change.mode ?? (change.relative === 'sdlc/bin/sdlc.mjs' ? 0o700 : 0o600);

async function planSettings(store, update) {
  const { settings } = store.host;
  const target = path.join(store.home, settings.file);
  const before = await settings.read(target);
  const content = update(before);
  return { existed: before !== null, change: content === before ? null : {
    relative: settings.file, target, before, content,
    mode: before === null ? 0o600 : (await fs.stat(target)).mode & 0o777 } };
}
const planSettingsRemoval = async (store, manifest) => (await planSettings(store, content =>
  store.host.settings.withoutHooks(store.home, content, { createdByUs: manifest?.settingsOriginallyExisted === false }))).change;
const writeSettings = change => change.content === null ? fs.unlink(change.target) :
  atomicWrite(change.target, change.content, { mode: change.mode });
async function installLocked(store, {
  sourceRoot = SOURCE_ROOT,
  fault = async () => {},
  prepared,
  preparedVersion,
} = {}) {
    installPhase('replacement-preflight', 'begin');
    const manifestFile = await safePath(store.home, 'sdlc/install-manifest.json');
    const previous = await readOwnershipManifest(manifestFile);
    const { files, block } = prepared ?? await distribution(store.home, sourceRoot, store.host);
    const { host } = store;
    const instructionsFile = await safePath(store.home, host.instructionsFile);
    const original = await exists(instructionsFile) ? (await readBytes(instructionsFile)).toString('utf8') : '';
    const owned = ownedBlock(original);
    requireThat(!owned || (previous && owned.text === previous.instructionsBlock), 'INSTALL_CONFLICT', 'Modified/unowned instructions block preserved');
    const nextInstructions = owned ? original.slice(0, owned.start) + block + original.slice(owned.end) :
      `${original}${original && !original.endsWith('\n') ? '\n' : ''}${original ? '\n' : ''}${block}\n`;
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
    if (nextInstructions !== original) changes.push({ relative: host.instructionsFile, target: instructionsFile,
      before: await exists(instructionsFile) ? Buffer.from(original) : null, content: Buffer.from(nextInstructions) });
    const settings = host.settings ? await planSettings(store, content => host.settings.withHooks(store.home, content)) : null;
    // The hooks come last, when everything they run is in place.
    if (settings?.change) changes.push(settings.change);
    installPhase('replacement-preflight', 'end', changes.length);
    const applied = [];
    try {
      installPhase('replacement-writes', 'begin');
      for (const change of changes) {
        // Recheck immediately before mutation; refuse to overwrite edits made since preflight.
        const current = await exists(change.target) ? await readBytes(change.target, LIMITS.artifact) : null;
        requireThat(current?.equals(change.before ?? Buffer.alloc(0)) ?? change.before === null, 'INSTALL_CONFLICT', `Concurrent edit preserved: ${change.relative}`);
        if (change.content) await atomicWrite(change.target, change.content, { mode: changeMode(change) });
        else await fs.unlink(change.target);
        applied.push(change);
        installProgress('replacement-writes', applied.length);
        await fault(change.relative);
      }
      installPhase('replacement-writes', 'end', applied.length);
      const manifest = { schemaVersion: 1, owner: 'ai-sdlc-framework',
        version: preparedVersion ?? await sourceVersion(sourceRoot),
        files: Object.fromEntries([...files].map(([relative, content]) => [relative, digest(content)])), instructionsBlock: block,
        instructionsOriginallyExisted: previous?.instructionsOriginallyExisted ?? (original !== ''),
        // Without a host it is the default one, as in the versions that knew no other.
        ...(host === DEFAULT_HOST ? {} : { host: host.id }),
        ...(settings ? { settingsOriginallyExisted: previous?.settingsOriginallyExisted ?? settings.existed } : {}) };
      await observeInstallPhase('manifest', () => writeJson(manifestFile, manifest));
      return { installed: true, changedFiles: changes.map(change => change.relative), home: store.home,
        entry: path.join(store.home, 'sdlc', 'bin', 'sdlc.mjs'), nextAction: `Restart ${host.words.HOST_CLI}, run doctor, and verify supported hook fixtures before relying on enforcement.` };
    } catch (error) {
      const preserved = [];
      for (const change of applied.reverse()) {
        const current = await exists(change.target) ? await readBytes(change.target, LIMITS.artifact) : null;
        const unchanged = change.content ? current?.equals(change.content) : current === null;
        if (!unchanged) { preserved.push(change.relative); continue; }
        if (change.before) await atomicWrite(change.target, change.before, { mode: changeMode(change) });
        else if (current) await fs.unlink(change.target);
      }
      throw new SdlcError('INSTALL_FAILED', error.message, { preservedConcurrentEdits: preserved });
    }
}
async function installOperation(store, options = {}) {
  store.home = await canonicalPath(store.home);
  await requireOwnHome(store);
  const sourceRoot = options.sourceRoot ?? SOURCE_ROOT;
  const prepared = await distribution(store.home, sourceRoot, store.host);
  const preparedVersion = JSON.parse(prepared.files.get('sdlc/package.json').toString('utf8')).version;
  await store.ready();
  installPhase('install-lock', 'begin');
  const result = await withLock(installLock(store), () => {
    installPhase('install-lock', 'end');
    return installLocked(store, { ...options, prepared, preparedVersion });
  });
  installPhase('lock-release', 'end');
  return result;
}
async function cleanInstallOperation(store, {
  sourceRoot = SOURCE_ROOT,
  fault = async () => {},
} = {}) {
  store.home = await canonicalPath(store.home);
  await requireOwnHome(store);
  const source = await canonicalPath(sourceRoot);
  const executingSource = await canonicalPath(SOURCE_ROOT);
  requireThat(!within(store.home, executingSource), 'INSTALL_CONFLICT',
    `Clean installation must execute from a package outside ${store.host.homeVariable}`);
  requireThat(!within(store.home, source), 'INSTALL_CONFLICT',
    `Clean installation source must be outside ${store.host.homeVariable}`);
  const prepared = await distribution(store.home, source, store.host);
  const preparedVersion = JSON.parse(prepared.files.get('sdlc/package.json').toString('utf8')).version;
  await prepareMaintenanceHome(store);
  const lock = installLock(store);
  installPhase('purge-lock', 'begin');
  await preparePurgeLock(lock);
  const result = await withLock(lock, async () => {
    installPhase('purge-lock', 'end');
    await prepareLegacyInstallLock(store);
    const purge = await purgeLocked(store);
    try {
      await store.ready();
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
  });
  installPhase('lock-release', 'end');
  return result;
}
async function uninstallLocked(store) {
    const { instructionsFile: instructionsName, settings } = store.host;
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
    const instructionPreflight = await purgeOwnedPath(store.home,
      instructionsName);
    try {
      const stat = await fs.lstat(instructionPreflight);
      if (!stat.isSymbolicLink()) {
        ownedBlock((await readBytes(instructionPreflight)).toString('utf8'));
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    // The hooks go first, so that none is left without the command it runs.
    if (settings) {
      const change = await planSettingsRemoval(store, manifest);
      if (change) {
        await writeSettings(change);
        removed.push(`${settings.file}:hooks`);
      }
    }
    for (const [relative, hash] of Object.entries(files)) {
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
    const instructionsLiteral = await purgeOwnedPath(store.home,
      instructionsName);
    try {
      if ((await fs.lstat(instructionsLiteral)).isSymbolicLink()) {
        preserved.push(`${instructionsName}:symlink`);
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const instructionsFile = preserved.includes(
      `${instructionsName}:symlink`) ? null :
      await safePath(store.home, instructionsName);
    if (instructionsFile && await exists(instructionsFile)) {
      const original = (await readBytes(instructionsFile)).toString('utf8');
      const block = ownedBlock(original);
      if (block && block.text !== manifest?.instructionsBlock) preserved.push(`${instructionsName}:modified-owned-block`);
      else if (block) {
        const next = original.slice(0, block.start) + original.slice(block.end);
        if (!manifest?.instructionsOriginallyExisted && !next.trim()) await fs.unlink(instructionsFile);
        else await atomicWrite(instructionsFile, next);
        removed.push(`${instructionsName}:owned-block`);
      }
    }
    if (manifest) {
      if (preserved.length) await writeJson(manifestFile, { ...manifest, files: remaining });
      else await fs.unlink(manifestFile);
    }
    return {
      uninstalled: preserved.length === 0,
      removed,
      preserved,
      reason: !manifest ? 'No ownership manifest was present.' : undefined,
    };
}
async function preflightPurge(store) {
  const { instructionsFile: instructionsName, settings } = store.host;
  const instructionsEntry = await purgeOwnedPath(store.home, instructionsName);
  let instructions = null;
  let instructionsFile = instructionsEntry;
  let instructionsSymlink = false;
  try {
    instructionsSymlink = (await fs.lstat(instructionsEntry)).isSymbolicLink();
    if (instructionsSymlink) {
      instructionsFile = await safePath(store.home, instructionsName);
    }
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  if (await exists(instructionsFile)) {
    const original = (await readBytes(instructionsFile)).toString('utf8');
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
    'skills/sdlc-unattended',
    'sdlc',
  ].map(relative => purgeOwnedPath(store.home, relative)
    .then(file => ({ relative, file }))));
  return {
    instructions,
    hook: settings ? null : await purgeOwnedPath(store.home, HOOK_FILE),
    settings: settings ? await planSettingsRemoval(store,
      await readJson(path.join(store.home, 'sdlc', 'install-manifest.json'), { optional: true }).catch(() => null)) : null,
    directories,
    cleanupDirectories: await Promise.all([...(settings ? [] : ['hooks']), 'skills']
      .map(relative => purgeOwnedPath(store.home, relative))),
  };
}
async function purgeLocked(store) {
  const plan = await observeInstallPhase('purge-preflight', () => preflightPurge(store));
  const removed = [];
  installPhase('purge-remove', 'begin');
  try {
    if (plan.instructions) {
      const current = await readBytes(plan.instructions.file);
      requireThat(current.equals(plan.instructions.original), 'INSTALL_CONFLICT',
        `${store.host.name} instructions changed during purge preflight`);
      if (!plan.instructions.next.trim() && !plan.instructions.symlink) {
        await fs.unlink(plan.instructions.file);
      } else {
        await atomicWrite(plan.instructions.file, plan.instructions.next);
      }
      removed.push(`${store.host.instructionsFile}:owned-block`);
    }
    if (plan.hook) {
      const hook = await purgeOwnedPath(store.home, HOOK_FILE);
      requireThat(hook === plan.hook, 'PATH',
        'Hook parent changed during purge');
      await fs.rm(hook, { force: true });
      removed.push(HOOK_FILE);
    }
    if (plan.settings) {
      const current = await store.host.settings.read(plan.settings.target);
      requireThat(current?.equals(plan.settings.before), 'INSTALL_CONFLICT',
        'settings.json changed during purge preflight');
      await writeSettings(plan.settings);
      removed.push(`${store.host.settings.file}:hooks`);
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
  await requireOwnHome(store);
  if (!purge) {
    await store.ready();
    const result = await withLock(installLock(store), () =>
      uninstallLocked(store));
    return {
      ...result,
      runtime: 'Retained all runtime decisions, evidence and uncertain operations. No directories were deleted.',
    };
  }
  await prepareMaintenanceHome(store);
  const lock = installLock(store);
  await preparePurgeLock(lock);
  return withLock(lock, async () => {
    await prepareLegacyInstallLock(store);
    const result = await purgeLocked(store);
    return {
      ...result,
      runtime: 'Irreversibly removed all framework runtime state and known framework-owned paths.',
    };
  });
}
async function doctorOperation(store) {
  const { host } = store;
  store.home = await canonicalPath(store.home);
  store.runtime = path.join(store.home, 'sdlc', 'runtime');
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
      findings.push(`Missing installed ${host.name} instruction block`);
    } else {
      const instructions = (await readBytes(instructionsFile)).toString('utf8');
      let block;
      try { block = ownedBlock(instructions); }
      catch { block = null; }
      if (!block || block.text !== manifest.instructionsBlock) {
        findings.push(`Missing or modified installed ${host.name} instruction block`);
      }
    }
  }
  if (manifest && host.settings) findings.push(...await host.settings.inspect(store.home));
  const platform = await platformCapabilities();
  return { nodeVersion: process.version, nodeSupported: Number(process.versions.node.split('.')[0]) >= 22,
    installed: Boolean(manifest), home: store.home, findings,
    frameworkVersion: manifest?.version ?? await sourceVersion(),
    platform,
    adapter: { contract: host.hookContract,
      events: HOOK_EVENTS, commandExecution: 'exec + args (no shell)', structuredAskUser: host.questionContract,
      liveCliVersion: `unverified: fixture conformance is not a smoke test of the running ${host.name} version`,
      preToolUse: 'lifecycle-stage findings are one-time advisories; other findings are unmanaged; only unattended mode refuses steps that come too early',
      shells: {
        bash: 'supported conservative literal subset',
        powershell: 'supported conservative literal subset; native Windows verification remains host-specific',
        cmd: 'supported conservative literal subset; UNC cwd unavailable pending native mapping/cleanup verification',
      },
      compaction: 'preCompact invalidates only the affected session',
      timeout: 'Command hook timeouts and framework errors fall through; hooks are not a security boundary' },
    capabilities: { localLedger: true, networkClients: false, providerAccess: 'agent-owned/unverified', scheduler: 'host-owned/unverified',
      builtInReview: `${host.reviewCommand} required; live command availability remains unverified until exercised`,
      crossPlatform: {
        supported: ['macOS', 'Windows PowerShell', 'Windows Command Prompt'],
        currentHost: platform.platform,
        nativeVerification: platform.verification.status,
        nonHostIntegration: 'unverified',
      } } };
}

export async function distribution(home, sourceRoot = SOURCE_ROOT, host = DEFAULT_HOST) {
  return observeInstallOperation(() => observeInstallPhase('distribution', () =>
    distributionOperation(home, sourceRoot, host)));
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
