import path from 'node:path';
import * as fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { LIMITS, budget, choice, digest, id, object, requireThat, text } from './core.mjs';
import { immutableJson, readJson } from './files.mjs';
import { git, validateBinding } from './git.mjs';
import { candidatePathFilter, loadConfig, resolveTestSpecification } from './artifacts.mjs';
import { activeEvents, boundToCycle, currentCycle } from './authority.mjs';
import { catalogBindingDigest, catalogSpecificationMatches } from './validation-catalog.mjs';
import { candidateContentDigest, candidateSnapshot, candidateStamp, registeredCandidatePaths } from './validation.mjs';

const NATIVE = 'user-attested-native-review';
const UNAVAILABLE = 'native-review-unavailable';
const COMMAND = '/code-review';
const MAX_PATHS = 20_000;
const HASH = /^[a-f0-9]{64}$/u;
const BASE = /^(?:unborn-head|empty-tree|[a-f0-9]{40}|[a-f0-9]{64})$/u;
const SCOPE_DIGESTS = ['candidateStamp', 'memberConfigDigest', 'specBindingDigest', 'requiredPathsDigest', 'reviewedPathsDigest'];
const SCOPE_COUNTS = ['reviewedPathCount', 'untrackedPathCount', 'importantCount', 'preExistingCount', 'nitCount'];

function memberMap(value, label, members, { complete = false } = {}) {
  requireThat(value && typeof value === 'object' && !Array.isArray(value), 'EVIDENCE', `${label} must be a repository map`);
  const keys = Object.keys(value);
  for (const key of keys) id(key, `${label} repository ID`);
  if (members) requireThat(keys.every(key => members.some(member => member.repositoryId === key)) &&
    (!complete || keys.length === members.length), 'EVIDENCE', `${label} must identify the bound repositories`);
  else requireThat(keys.length > 0 && keys.length <= 30, 'EVIDENCE', `${label} has an invalid repository count`);
  return value;
}

export function validateClaudeReviewScope(effect) {
  const scope = effect.reviewScope;
  const common = ['cliHost', 'provenance', 'command'];
  const extra = effect.status === 'Blocked' ? ['reason'] : ['comparisonBases', ...SCOPE_DIGESTS, ...SCOPE_COUNTS];
  object(scope, [...common, ...extra], [...common, ...extra]);
  requireThat(scope.cliHost === 'claude' && scope.command === COMMAND &&
    scope.provenance === (effect.status === 'Blocked' ? UNAVAILABLE : NATIVE),
  'PROVENANCE', 'Claude Review requires Claude Code native evidence');
  budget(scope, 16_384, 'Claude Review scope');
  if (effect.status === 'Blocked') {
    text(scope.reason, 'native Review unavailability', 600);
    requireThat(effect.blockingFindings.length === 0, 'EVIDENCE', 'Unavailable Review has no findings');
    return;
  }
  requireThat(Object.values(memberMap(scope.comparisonBases, 'Comparison bases')).every(base =>
    typeof base === 'string' && BASE.test(base)), 'EVIDENCE', 'Invalid canonical comparison base');
  for (const key of SCOPE_DIGESTS) requireThat(typeof scope[key] === 'string' && HASH.test(scope[key]), 'EVIDENCE', `Invalid Review ${key}`);
  for (const key of SCOPE_COUNTS) requireThat(Number.isSafeInteger(scope[key]) && scope[key] >= 0 &&
    scope[key] <= MAX_PATHS, 'EVIDENCE', `Invalid Review ${key}`);
  requireThat(scope.importantCount + scope.preExistingCount + scope.nitCount <= 50 &&
    (effect.status !== 'Passed' || scope.importantCount === 0),
  'EVIDENCE', 'Review severity counts disagree with the outcome');
}

function reviewedPath(file) {
  requireThat(typeof file === 'string' && file.length > 0 && file.length <= 4096 &&
    !file.includes('\0') && !path.posix.isAbsolute(file) && !path.win32.isAbsolute(file) &&
    (process.platform !== 'win32' || !file.includes('\\') && !file.includes(':')) &&
    file.split('/').every(part => part && part !== '.' && part !== '..'),
  'EVIDENCE', 'Review paths must be normalized repository-relative POSIX paths');
  return file;
}

function membership(value, members) {
  const entries = Object.entries(memberMap(value, 'Reviewed paths', members, { complete: true }));
  let total = 0;
  for (const [, files] of entries) {
    requireThat(Array.isArray(files) && (total += files.length) <= MAX_PATHS, 'CAPACITY', 'Reviewed path inventory exceeds 20,000 paths');
    requireThat(files.every((file, index) => reviewedPath(file) && (!index || files[index - 1] < file)),
      'EVIDENCE', 'Reviewed paths must be sorted and unique');
  }
  return budget(value, LIMITS.artifact - 1, 'Reviewed paths');
}

const reviewGit = (root, args) => git(root, args, { stripRepoRedirection: true, trim: false });
const lines = value => value.trim().split(/\r?\n/u).filter(Boolean);
const fields = value => value.split('\0').filter(Boolean);
async function tryGit(root, args, expectedExit) {
  try { return await reviewGit(root, args); }
  catch (error) { if (error.details?.exitCode !== expectedExit) throw error; return null; }
}
async function comparisonTarget(member, config) {
  const { root, branch } = member;
  let ref = config.defaultBranch;
  if (ref && await tryGit(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], 1) === null) ref = undefined;
  if (!ref) {
    const remotes = lines(await reviewGit(root, ['remote']));
    if (remotes.length === 1) ref = (await tryGit(root, ['symbolic-ref', '--quiet', `refs/remotes/${remotes[0]}/HEAD`], 1))?.trim();
  }
  if (!ref) return null;
  ref = (await tryGit(root, ['symbolic-ref', '--quiet', ref], 1))?.trim() ?? ref;
  if (!/^refs\/(?:heads|remotes)\//u.test(ref) || ref === branch) return null;
  return (await tryGit(root, ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], 1))?.trim() ?? null;
}
async function comparisonBase(member, config, head, requested, { allowInitialCommit = false } = {}) {
  const { root } = member;
  const format = (await reviewGit(root, ['rev-parse', '--show-object-format=storage'])).trim();
  requireThat(['sha1', 'sha256'].includes(format), 'EVIDENCE', 'Unsupported Git object format for Review');
  const oid = new RegExp(`^[a-f0-9]{${format === 'sha1' ? 40 : 64}}$`, 'u');
  const empty = createHash(format).update('tree 0\0').digest('hex');
  if (requested === 'unborn-head' && head && allowInitialCommit) requested = 'empty-tree';
  if (requested === 'unborn-head' || requested === 'empty-tree') {
    requireThat(Boolean(head) === (requested === 'empty-tree'), 'EVIDENCE', 'Special Review comparison base disagrees with HEAD');
    return { base: requested, tree: empty };
  }
  requireThat(head && oid.test(head), 'EVIDENCE', `Provide an explicit comparison base for ${member.repositoryId}`);
  let base = requested;
  if (base === undefined || base === head) {
    const target = await comparisonTarget(member, config);
    const mergeBases = target ? lines(await tryGit(root, ['merge-base', '--all', target, head], 1) ?? '') : [];
    requireThat(mergeBases.length === 1 && oid.test(mergeBases[0]) &&
      (base === undefined || mergeBases[0] === head), 'EVIDENCE',
    `Review requires a distinct proven target or an explicit ancestral comparison base for ${member.repositoryId}`);
    base = mergeBases[0];
  }
  requireThat(typeof base === 'string' && oid.test(base) &&
    (await tryGit(root, ['rev-parse', '--verify', '--quiet', '--end-of-options', `${base}^{commit}`], 1))?.trim() === base &&
    await tryGit(root, ['merge-base', '--is-ancestor', base, head], 1) !== null,
  'EVIDENCE', `Review base for ${member.repositoryId} must be a canonical ancestral commit OID`);
  return { base, tree: base, empty };
}

function changedPaths(output) {
  const values = fields(output);
  const result = [];
  for (let index = 0; index < values.length;) {
    const status = values[index++];
    const count = /^[RC]/u.test(status) ? 2 : 1;
    requireThat(/^[ACDMRTUXB][0-9]*$/u.test(status) && index + count <= values.length,
      'EVIDENCE', 'Unexpected Git name-status output');
    result.push(...values.slice(index, index += count));
  }
  return result;
}

async function candidateScope(state, registeredPaths, configs, requested, options) {
  const bases = [], required = [], inventories = [];
  let untrackedCount = 0, aligned = true, total = 0;
  for (const member of state.metadata.members) {
    const { repositoryId, root } = member;
    const { head } = await validateBinding(member);
    const { base, tree, empty } = await comparisonBase(member, configs[repositoryId], head, requested[repositoryId], options);
    const include = candidatePathFilter(member, state.manifest, registeredPaths);
    const diff = ['--no-ext-diff', '--no-textconv', '--name-status', '-M', '-z'];
    const [committed, staged, unstaged, untracked, tracked, stagedDeleted] = await Promise.all([
      head ? reviewGit(root, ['diff', ...diff, tree, head, '--']) : '',
      reviewGit(root, ['diff', '--cached', ...diff, head ?? empty ?? tree, '--']),
      reviewGit(root, ['diff', ...diff, '--']),
      reviewGit(root, ['ls-files', '--others', '--exclude-standard', '-z']),
      reviewGit(root, ['ls-files', '--cached', '-z']),
      head && options?.checkAlignment ? reviewGit(root, ['diff', '--cached', '--no-renames', '--diff-filter=D',
        '--name-only', '--no-ext-diff', '--no-textconv', '-z', head, '--']) : '',
    ]);
    const newFiles = fields(untracked).filter(include);
    const dirty = changedPaths(unstaged).filter(include);
    const files = [...new Set([...changedPaths(committed), ...changedPaths(staged), ...dirty, ...newFiles]
      .filter(include).map(reviewedPath))].sort();
    requireThat((total += files.length) <= MAX_PATHS, 'CAPACITY', 'Review candidate exceeds 20,000 changed paths');
    if (options?.checkAlignment) {
      aligned &&= !newFiles.length && !dirty.length;
      for (const file of fields(stagedDeleted).filter(include)) {
        reviewedPath(file);
        try { await fs.lstat(path.join(root, file)); aligned = false; }
        catch (error) { if (error.code !== 'ENOENT' && error.code !== 'ENOTDIR') throw error; }
      }
    }
    untrackedCount += newFiles.length;
    bases.push([repositoryId, base]);
    required.push([repositoryId, files]);
    inventories.push([repositoryId, new Set([...files, ...fields(tracked).filter(include)])]);
  }
  return { comparisonBases: Object.fromEntries(bases), required: Object.fromEntries(required),
    inventory: Object.fromEntries(inventories), untrackedCount, aligned };
}
async function memberConfigs(metadata) {
  return Object.fromEntries(await Promise.all(metadata.members.map(async ({ repositoryId }) =>
    [repositoryId, await loadConfig(metadata, repositoryId)])));
}
function covers(required, reviewed) {
  return Object.entries(required).every(([repositoryId, files]) => {
    const present = new Set(reviewed[repositoryId]);
    return files.every(file => present.has(file));
  });
}
const scopeFile = (store, workItemId, key) => path.join(store.workPath(workItemId), 'review-scopes', `${key}.json`);

async function readMembership(store, state, key) {
  try {
    const value = membership(await readJson(scopeFile(store, state.metadata.workItemId, key), { limit: LIMITS.artifact }),
      state.metadata.members);
    return digest(value) === key ? value : null;
  } catch (error) {
    if (['ENOENT', 'JSON', 'INPUT', 'EVIDENCE', 'CAPACITY', 'PATH'].includes(error.code)) return null;
    throw error;
  }
}

async function liveInputs(store, state) {
  const { metadata, manifest } = state;
  const paths = await registeredCandidatePaths(store, state);
  const stamp = await candidateStamp(metadata, manifest, paths);
  const sources = await candidateSnapshot(metadata, manifest, paths);
  const spec = await resolveTestSpecification(store, metadata.workItemId);
  const configs = await memberConfigs(metadata);
  return { paths, stamp, content: candidateContentDigest(sources), spec, configs, configDigest: digest(configs) };
}
function identityDrift(cycle, effect, live) {
  if (!boundToCycle(effect, cycle) || live.content !== cycle.candidateDigest) return 'candidate-content-drifted';
  if (live.spec.digest !== cycle.testSpecDigest) return 'test-specification-drifted';
  const scope = effect.reviewScope;
  if (!catalogSpecificationMatches(cycle, live.spec) ||
      scope?.provenance === NATIVE && catalogBindingDigest(live.spec) !== scope.specBindingDigest) {
    return 'test-specification-binding-drifted';
  }
  if (scope?.provenance === NATIVE && live.configDigest !== scope.memberConfigDigest) return 'configuration-drifted';
  return null;
}
async function stableStamp(state, live) {
  return (await candidateStamp(state.metadata, state.manifest, live.paths)) === live.stamp;
}

export async function prepareClaudeReview(store, state, effect, input) {
  const unavailable = effect.status === 'Blocked';
  const fields = unavailable ? ['unavailableReason'] : ['comparisonBases', 'reviewedPaths', 'findings'];
  object(input, ['command', 'attestation', ...fields], ['command', 'attestation', ...(unavailable ? fields : ['reviewedPaths', 'findings'])]);
  requireThat([COMMAND, '/review'].includes(input.command) && input.attestation === 'user-confirmed',
    'PROVENANCE', 'Native Claude Code Review requires explicit user attestation');
  const cycle = currentCycle(state.all(), state.checkpoint);
  const live = await liveInputs(store, state);
  const drift = identityDrift(cycle, effect, live);
  requireThat(!drift, 'STALE', `Review identity does not match the current cycle: ${drift}`);
  const common = { cliHost: 'claude', command: COMMAND };
  if (unavailable) {
    requireThat(await stableStamp(state, live), 'STALE', 'Candidate changed during Review preparation');
    return { ...common, provenance: UNAVAILABLE, reason: text(input.unavailableReason, 'native Review unavailability', 600) };
  }
  const members = state.metadata.members;
  const bases = input.comparisonBases === undefined ? {} : memberMap(input.comparisonBases, 'Comparison bases', members);
  const supplied = Array.isArray(input.reviewedPaths) && members.length === 1 ?
    { [members[0].repositoryId]: input.reviewedPaths } : input.reviewedPaths;
  memberMap(supplied, 'Reviewed paths', members, { complete: true });
  const reviewed = Object.fromEntries(Object.entries(supplied).map(([repositoryId, files]) => {
    requireThat(Array.isArray(files) && files.length <= MAX_PATHS, 'CAPACITY', 'Reviewed paths exceed 20,000 paths');
    return [repositoryId, [...files].map(reviewedPath).sort()];
  }));
  membership(reviewed, members);
  const scope = await candidateScope(state, live.paths, live.configs, bases);
  requireThat(covers(scope.required, reviewed) && Object.entries(reviewed).every(([repositoryId, files]) =>
    files.every(file => scope.inventory[repositoryId].has(file))), 'EVIDENCE',
  'Native Review must cover every changed candidate path and cannot name files outside that candidate');
  requireThat(Array.isArray(input.findings) && input.findings.length <= 50, 'EVIDENCE', 'Review findings must contain at most 50 entries');
  const counts = { importantCount: 0, preExistingCount: 0, nitCount: 0 };
  const blocking = [];
  for (const finding of input.findings) {
    object(finding, ['severity', 'summary', 'path', 'blocking'], ['severity', 'summary']);
    const severity = choice(finding.severity, ['Important', 'Pre-existing', 'Nit'], 'Review finding severity');
    text(finding.summary, 'Review finding summary', 512);
    requireThat(finding.blocking === undefined || typeof finding.blocking === 'boolean', 'EVIDENCE', 'Invalid Review blocking flag');
    if (finding.path !== undefined) requireThat(Object.values(reviewed).some(files => files.includes(reviewedPath(finding.path))),
      'EVIDENCE', 'Finding path was not reviewed');
    requireThat(severity !== 'Important' || finding.blocking !== false, 'EVIDENCE', 'Important findings always block');
    counts[{ Important: 'importantCount', 'Pre-existing': 'preExistingCount', Nit: 'nitCount' }[severity]]++;
    if (severity === 'Important' || finding.blocking === true) blocking.push(finding.summary);
  }
  requireThat(digest([...blocking].sort()) === digest([...effect.blockingFindings].sort()) &&
    (effect.status === 'Passed' ? !blocking.length : blocking.length > 0),
  'EVIDENCE', 'Review outcome and blocking summaries must agree with the structured findings');
  requireThat(await stableStamp(state, live), 'STALE', 'Candidate changed during Review preparation');
  const reviewedPathsDigest = digest(reviewed);
  await immutableJson(scopeFile(store, state.metadata.workItemId, reviewedPathsDigest), reviewed, { limit: LIMITS.artifact });
  return { ...common, provenance: NATIVE, comparisonBases: scope.comparisonBases,
    candidateStamp: live.stamp, memberConfigDigest: live.configDigest, specBindingDigest: catalogBindingDigest(live.spec),
    requiredPathsDigest: digest(scope.required), reviewedPathsDigest,
    reviewedPathCount: Object.values(reviewed).reduce((sum, files) => sum + files.length, 0),
    untrackedPathCount: scope.untrackedCount, ...counts };
}

export async function requirePreparedClaudeReview(store, state, cycle, effect) {
  const live = await liveInputs(store, state);
  const drift = identityDrift(cycle, effect, live);
  requireThat(!drift, 'STALE', `Prepared Review is stale: ${drift}`);
  if (effect.status !== 'Blocked') {
    const saved = effect.reviewScope;
    const reviewed = await readMembership(store, state, saved.reviewedPathsDigest);
    requireThat(reviewed && live.stamp === saved.candidateStamp, 'STALE', 'Prepared Review scope or candidate stamp changed');
    const scope = await candidateScope(state, live.paths, live.configs, saved.comparisonBases);
    requireThat(digest(scope.required) === saved.requiredPathsDigest && covers(scope.required, reviewed),
      'STALE', 'Prepared Review change set no longer matches the candidate');
  }
  requireThat(await stableStamp(state, live), 'STALE', 'Candidate changed while applying Review evidence');
}

export async function evaluateLiveReviewCurrentness(store, state) {
  if (store.cliHost !== 'claude') return undefined;
  const records = state.all?.() ?? state.records;
  const cycle = currentCycle(records, state.checkpoint);
  const event = activeEvents(records, { cycleId: cycle?.id, clock: store.clock }).find(record =>
    record.id === cycle?.reviewRef && record.kind === 'review-result' && boundToCycle(record.effect, cycle));
  const invalid = reason => ({ current: false, eventId: event?.id, reason });
  const saved = event?.effect.reviewScope;
  if (saved?.provenance !== NATIVE) return invalid('missing-native-review-evidence');
  try {
    const live = await liveInputs(store, state);
    const drift = identityDrift(cycle, event.effect, live);
    if (drift) return invalid(drift);
    const reviewed = await readMembership(store, state, saved.reviewedPathsDigest);
    if (!reviewed) return invalid('missing-or-invalid-review-scope-evidence');
    const stampChanged = live.stamp !== saved.candidateStamp;
    const scope = await candidateScope(state, live.paths, live.configs, saved.comparisonBases,
      { allowInitialCommit: true, checkAlignment: stampChanged });
    if (!covers(scope.required, reviewed)) return invalid('review-scope-expanded');
    if (stampChanged && !scope.aligned) return invalid('candidate-index-diverged');
    if (!await stableStamp(state, live)) return invalid('candidate-changed-during-review-check');
    return { current: true, eventId: event.id };
  } catch (error) {
    if (!error.code) throw error;
    return invalid('unable-to-verify-live-review-scope');
  }
}
