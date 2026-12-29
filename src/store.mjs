import path from 'node:path';
import os from 'node:os';
import * as fs from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { LIMITS, PHASES, SdlcError, budget, byteSize, choice, digest, id, newId, object, recordLimit, requireThat, safeRecord, text } from './core.mjs';
import { atomicWrite, canonicalPath, exists, immutableJson, isRunningElsewhere, listJson, privateDirectory, processOwner,
  readBytes, readJson, readJsonEntries, safePath, updateJson, withLock, writeJson } from './files.mjs';
import { DEFAULT_HOST, hostHome, HOSTS, installedHost } from './hosts.mjs';
import { bindingKey, checkoutIdentity, git, identity, repositoryPaths, requireCompleteHistory, sameBinding, validateAutomaticWorktree, validateBinding, validateWorktreeBinding } from './git.mjs';
import { lastAuditSequence } from './audit.mjs';
import { validateManifest, validateRecord } from './schemas.mjs';
import { sameNativePath, withinNativePath } from './platform.mjs';
import { bindCandidateReviewEvidence, currentCycle, currentTestEvidence, latestCandidateReviewAttempt,
  testCheckpoint } from './authority.mjs';
import { readVerifiedCandidateTerminalObservation } from './doc-review.mjs';
import { observeRepository, currentRepositoryObservation, resolveBoundDefaultBranch, verifyAdapterRepository } from './repository-observations.mjs';
import { bindCurrentRepositoryIdentities, currentArtifact, currentDeployment,
  hasCurrentExecutionProof, isDispatchedHostedTest, operationMatchesCurrentSource,
  snapshotCurrentRepositoryIdentities } from './current-evidence.mjs';
import { operationResultProof, sameResultResource } from './external-results.mjs';
import { cycleTests, flushValidationObjects } from './validation-catalog.mjs';
import { allOperationClaims, appendTestObservation, bindExecutionEvidence,
  bindOperationHistory, captureCycleResultEvents, cycleNeedsEvidenceWrite, cycleResultIds, observationAfterReset,
  prepareCycleEvidence, prepareOperationHistory, prepareValidationHistory,
  restoreTestReset, selectTestObservation, stageCycleEvidence, testHistory } from './validation-evidence.mjs';
import { validateExecutionSource } from './validation-evidence.mjs';
import { readValidationObject } from './validation-catalog.mjs';

const emptyRegistry = () => ({ schemaVersion: 1, revision: 0, bindings: {} });
const registryLockOptions = { waitMs: 15_000, retryMs: 50 };
const PRUNE = '. Run `sdlc prune`, which archives the finished records, and repeat the command';
// How a read fails when another process replaces or removes the file at that moment.
const REPLACED_FILE = ['STALE', 'ENOENT', ...(process.platform === 'win32' ? ['EPERM', 'EACCES', 'EBUSY'] : [])];
const LOAD_ATTEMPTS = 5;
// The longest time that a hook gets, and that `sdlc resume` needs for a large work item.
const HOOK_LIMIT_MS = 60_000;
const RECOVERY_LIMIT_MS = 120_000;
// How long a command waits for the hook of another tool. That hook checks the files again and takes about a second.
const RECHECK_WAIT_MS = 20_000;
const BEING_RECHECKED = Symbol('being rechecked');
const checkoutKey = member => digest(member.root);
const featureBranchKey = member => digest({ commonDir: member.commonDir, branch: member.branch });
const rootsOverlap = (left, right) => withinNativePath(left, right) || withinNativePath(right, left);
const automaticOwner = (registry, member) => registry.automaticOwners?.[checkoutKey(member)];
const unresolvedOperation = record => record.type === 'operation' &&
  !['succeeded', 'failed', 'cancelled', 'not-started'].includes(record.status);
const automaticHost = os.hostname();
const repositoryReservationFile = commonDir => path.join(commonDir, 'sdlc-automatic-worktrees.json');
const worktreeInstanceFile = gitDir => path.join(gitDir, 'sdlc-automatic-worktree-instance');
const runtimeInstanceFile = runtime => path.join(runtime, 'sdlc-runtime-instance');
const instancePattern = kind => new RegExp(`^${kind}-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$`, 'u');
const worktreeInstancePattern = instancePattern('worktree');
const runtimeInstancePattern = instancePattern('runtime');
const reservationHelp = 'run `sdlc worktree list` to see its state and how to release it';
const unverifiedWorktreeInstance = `Cannot verify the reserved linked worktree instance; restore the original linked worktree, or ${reservationHelp}`;
// A host can be renamed and another host can use the same home path, so the stored instance identifies the runtime.
const sameReservationRuntime = (claim, runtime, runtimeId) => sameNativePath(claim.runtime, runtime) &&
  (claim.host === automaticHost || (claim.runtimeId !== undefined && claim.runtimeId === runtimeId));
const sameReservationOwner = (claim, { runtime, runtimeId, workItemId }) =>
  claim.workItemId === workItemId && sameReservationRuntime(claim, runtime, runtimeId);
const sameReservedGitDirectory = (claim, member) => member.gitDir && sameNativePath(claim.gitDir, member.gitDir);
const sameReservedCheckout = (claim, member) => sameNativePath(claim.root, member.root) ||
  sameReservedGitDirectory(claim, member);
const reservationOverlaps = (claim, member) => sameReservedGitDirectory(claim, member) ||
  claim.branch === member.branch || rootsOverlap(claim.root, member.root);

async function directReservationPath(file, type, optional = false) {
  const stat = await fs.lstat(file).catch(error => {
    if (optional && error.code === 'ENOENT') return null;
    throw error;
  });
  requireThat(!stat || (type === 'directory' ? stat.isDirectory() : stat.isFile()),
    'PATH', 'Automatic worktree reservation paths must not traverse links');
}

async function readInstance(file, pattern, message) {
  const bytes = await readBytes(file, 64).catch(error => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!bytes) return null;
  const instanceId = bytes.toString('utf8').trimEnd();
  requireThat(pattern.test(instanceId), 'BINDING', message);
  return instanceId;
}
const readWorktreeInstance = gitDir =>
  readInstance(worktreeInstanceFile(gitDir), worktreeInstancePattern, unverifiedWorktreeInstance);

async function readRepositoryReservations(commonDir) {
  requireThat(path.isAbsolute(commonDir) && sameNativePath(await canonicalPath(commonDir), commonDir),
    'PATH', 'Automatic worktree reservations require a canonical Git common directory');
  await directReservationPath(commonDir, 'directory');
  const state = await readJson(repositoryReservationFile(commonDir)).catch(error => {
    if (error.code === 'ENOENT') return { schemaVersion: 1, claims: [] };
    throw error;
  });
  object(state, ['schemaVersion', 'claims'], ['schemaVersion', 'claims']);
  requireThat(state.schemaVersion === 1 && Array.isArray(state.claims),
    'SCHEMA', 'Invalid automatic worktree reservation data');
  const fields = ['root', 'gitDir', 'branch', 'host', 'runtime', 'workItemId'];
  for (const claim of state.claims) {
    object(claim, [...fields, 'instanceId', 'runtimeId'], fields);
    requireThat([claim.root, claim.gitDir, claim.runtime].every(value =>
      typeof value === 'string' && path.isAbsolute(value) && path.resolve(value) === value) &&
      sameNativePath(path.dirname(claim.gitDir), path.join(commonDir, 'worktrees')) &&
      path.basename(claim.runtime) === 'runtime' && path.basename(path.dirname(claim.runtime)) === 'sdlc' &&
      (claim.instanceId === undefined ||
        (typeof claim.instanceId === 'string' && worktreeInstancePattern.test(claim.instanceId))) &&
      (claim.runtimeId === undefined ||
        (typeof claim.runtimeId === 'string' && runtimeInstancePattern.test(claim.runtimeId))) &&
      typeof claim.branch === 'string' && claim.branch.startsWith('refs/heads/'),
    'SCHEMA', 'Invalid automatic worktree reservation identity');
    text(claim.host, 'reservation host');
    id(claim.workItemId);
  }
  return state.claims;
}

function withRepositoryReservationLocks(worktrees, action) {
  // Admission takes runtime registry -> own work item -> sorted Git common directories.
  // Managed write checks already hold the work-item lock. Never acquire a foreign runtime lock here.
  const commonDirs = [...new Set(worktrees.map(member => member.commonDir))].sort();
  const take = async index => {
    if (index === commonDirs.length) return action();
    const commonDir = commonDirs[index];
    requireThat(sameNativePath(await canonicalPath(commonDir), commonDir),
      'PATH', 'Automatic worktree reservations require a canonical Git common directory');
    await directReservationPath(commonDir, 'directory');
    const lock = `${repositoryReservationFile(commonDir)}.lock`;
    await directReservationPath(lock, 'file', true);
    await directReservationPath(`${lock}.recovery-guard`, 'directory', true);
    return withLock(lock, () => take(index + 1), registryLockOptions);
  };
  return take(0);
}

async function* enclosingCheckouts(member, { automatic = false, includePrimary = false } = {}) {
  for (let ancestor = member.root; path.dirname(ancestor) !== ancestor;) {
    ancestor = path.dirname(ancestor);
    const marker = await fs.lstat(path.join(ancestor, '.git')).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!marker?.isFile() && !(includePrimary && marker?.isDirectory())) continue;
    const enclosing = await repositoryPaths(ancestor, automatic).catch(error => {
      if (!automatic && (isNonRepositoryFailure(error) || (error.code === 'GIT' &&
          /^fatal: invalid gitfile format:/u.test(error.details?.cause ?? '')))) return null;
      throw error;
    });
    if (!enclosing || !sameNativePath(enclosing.root, ancestor) ||
        (!includePrimary && sameNativePath(enclosing.gitDir, enclosing.commonDir))) continue;
    yield enclosing;
  }
}

async function* enclosingReservations(member, automatic = false) {
  for await (const enclosing of enclosingCheckouts(member, { automatic })) {
    const claims = await readRepositoryReservations(enclosing.commonDir);
    for (const claim of claims) {
      if (sameReservedCheckout(claim, enclosing)) yield claim;
    }
  }
}

async function writeCheckouts(members, files) {
  const checkouts = new Map();
  const directories = new Set(members.map(member => member.root));
  for (const file of files) {
    let directory = path.dirname(file);
    // Initialization can be the first write to this manifest directory.
    while (directory !== path.dirname(directory) && !await exists(directory)) directory = path.dirname(directory);
    directories.add(directory);
  }
  for (const directory of directories) {
    const checkout = await repositoryPaths(directory).catch(async error => {
      if (await isNonRepositoryWorkspace(directory, error)) return null;
      throw error;
    });
    if (checkout) checkouts.set(checkout.root, checkout);
  }
  for (const checkout of [...checkouts.values()]) {
    for await (const enclosing of enclosingCheckouts(checkout, { automatic: true, includePrimary: true })) {
      checkouts.set(enclosing.root, enclosing);
    }
  }
  return [...checkouts.values()].sort((left, right) => left.root.localeCompare(right.root));
}

async function assertNoEnclosingReservation(member) {
  requireThat(!member.root.split(path.sep).some(part => part.toLowerCase() === '.git'), 'BINDING',
    'Automatic writing cannot use Git metadata as a checkout location');
  requireThat((await enclosingReservations(member, true).next()).done, 'BINDING',
    'Automatic writing cannot overlap a reservation in an enclosing Git checkout');
}

// Dependency and build trees can hold millions of entries. Git already lists this repository's own
// worktrees, so an ignored tree only needs a search where people keep another repository's checkouts,
// such as `.worktrees/<name>` or `.worktrees/<repository>/<name>`.
const IGNORED_TREE_DEPTH = 2;
async function ignoredDirectories(root) {
  const listed = await git(root, ['ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '-z'],
    { maxBuffer: 64 * 1024 * 1024, timeout: 60_000, trim: false });
  return new Set(listed.split('\0').filter(entry => entry.endsWith('/'))
    .map(entry => path.join(root, entry.slice(0, -1))));
}
async function assertNoNestedLinkedWorktree(member) {
  const ignored = await ignoredDirectories(member.root);
  const pending = [{ directory: member.root, depth: Infinity }];
  while (pending.length) {
    const { directory, depth } = pending.pop();
    const entries = await fs.opendir(directory, { bufferSize: 256 }).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for await (const entry of entries) {
      if (entry.name.toLowerCase() === '.git') {
        if (directory === member.root || !entry.isFile()) continue;
        const nested = await repositoryPaths(directory, true);
        requireThat(sameNativePath(nested.gitDir, nested.commonDir), 'BINDING',
          'Automatic writing cannot enclose another linked Git checkout');
      } else if (entry.isDirectory() && !entry.isSymbolicLink() && depth > 0) {
        const child = path.join(directory, entry.name);
        pending.push({ directory: child, depth: ignored.has(child) ? Math.min(IGNORED_TREE_DEPTH, depth - 1) : depth - 1 });
      }
    }
  }
}

async function automaticWriterSession(store, sessionId) {
  const { isAutonomousDocReviewActive, readDocReviewSession } = await import('./doc-review.mjs');
  return isAutonomousDocReviewActive(await readDocReviewSession(store, sessionId));
}

async function rememberUnattendedStart(store, metadata) {
  const { rememberStart } = await import('./early-changes.mjs');
  await rememberStart(store, metadata);
}

async function knownDefaultBranch(metadata, member, records) {
  const { loadConfig } = await import('./artifacts.mjs');
  const config = await loadConfig(metadata, member.repositoryId);
  let defaultBranch = config.defaultBranch;
  if (!defaultBranch && records.some(record => record.type === 'repository-observation' &&
      record.repositoryId === member.repositoryId)) {
    const branch = await resolveBoundDefaultBranch(member, config, records).catch(error => {
      if (error.code !== 'EVIDENCE') throw error;
      return { resolved: false };
    });
    if (branch.resolved) defaultBranch = branch.branchRef;
  }
  return { defaultBranch, remote: config.remote };
}
async function checkAutomaticTopology(metadata, member, records) {
  return validateAutomaticWorktree(member, await knownDefaultBranch(metadata, member, records));
}
// The code review compares with this branch. Say so before any work, not first at that review.
async function defaultBranchWarning(metadata, member, records) {
  if ((await knownDefaultBranch(metadata, member, records)).defaultBranch) return undefined;
  return 'The default branch of this repository is not recorded, so the code review could not find its base. ' +
    'Before you write anything else, read it with "git ls-remote --symref origin HEAD" and set "defaultBranch" ' +
    `in ${path.join(member.root, '.sdlc', 'config.json')}, for example {"schemaVersion":1,"defaultBranch":"refs/heads/main"}`;
}

/** Unfinished work of others in this checkout. Its home can be that of another agent CLI, so only the repository tells. */
async function otherWork(store, metadata, member, workItemId) {
  const names = (await listJson(path.join(member.root, '.sdlc', 'work-items'))).filter(name => name !== `${workItemId}.json`);
  if (!names.length) return [];
  const { loadConfig } = await import('./artifacts.mjs');
  const { defaultBranch, remote = 'origin' } = await loadConfig(metadata, member.repositoryId);
  // What the default branch holds is history. A commit here is none, so without a known branch its usual names count.
  const history = [...defaultBranch ? [defaultBranch.replace('refs/heads/', `refs/remotes/${remote}/`), defaultBranch] : [],
    ...['HEAD', 'main', 'master'].map(name => `refs/remotes/${remote}/${name}`), 'refs/heads/main', 'refs/heads/master'];
  let known = [];
  for (const ref of history) {
    if (!await git(member.root, ['rev-parse', '--verify', '-q', `${ref}^{commit}`], { optional: true })) continue;
    known = (await git(member.root, ['ls-tree', '--name-only', '-z', ref, '--', '.sdlc/work-items/'])).split('\0');
    break;
  }
  const unfinished = [];
  for (const name of names.filter(item => !known.includes(`.sdlc/work-items/${item}`))) {
    const other = name.slice(0, -'.json'.length);
    const checkpoint = await readJson(path.join(store.workPath(other), 'checkpoint.json'), { optional: true });
    if (checkpoint?.lifecycleStatus !== 'completed') unfinished.push(other);
  }
  return unfinished;
}
async function sharedCheckoutWarning(...input) {
  // This is only advice: an unreadable neighbor must not stop the user's own work.
  const others = await otherWork(...input).catch(error => {
    if (!(error instanceof SdlcError) && !error.syscall) throw error;
    return [];
  });
  if (!others.length) return undefined;
  const [, , member] = input;
  return `This checkout also holds unfinished work: ${others.slice(0, 5).join(', ')}${others.length > 5 ? ' and more' : ''}. ` +
    'Another session may be using it. Unless this is your own earlier work, leave its files and its branch as they were ' +
    `and work in a worktree of your own: git -C "${member.root}" worktree add -b <branch> <new-path> <base>`;
}

async function saveRegistry(file, registry) {
  registry.revision++;
  budget(registry, LIMITS.input, 'Binding registry');
  await writeJson(file, registry);
}

export function emptyCheckpoint(workItemId, repositoryId) {
  return { schemaVersion: 1, revision: 0, workItemId, lifecycleStatus: 'active', phase: 'requirements',
    manifestRef: `${repositoryId}:.sdlc/work-items/${workItemId}.json`, decisionRefs: [], operationRefs: [],
    blockerRefs: [], validationCycleRef: null, artifactGeneration: 0, policyGeneration: 0, activeTask: 'analyze requirements' };
}
export function projectCheckpoint(checkpoint, records, { autonomousDocReview } = {}) {
  const next = structuredClone(checkpoint);
  const events = records.filter(record => record.type === 'event').sort((a, b) => a.sequence - b.sequence);
  next.phase = 'requirements';
  next.policyGeneration = checkpoint.policyGeneration ?? 0;
  for (const event of events) {
    if (event.effect.transition) next.phase = event.effect.transition.to;
    if (event.effect.lifecycleStatus) next.lifecycleStatus = event.effect.lifecycleStatus;
    next.policyGeneration = Math.max(next.policyGeneration, event.sequence);
  }
  const latestTransition = [...events].reverse().find(event => event.effect.transition?.to === next.phase);
  const useAutoWording = typeof autonomousDocReview === 'boolean' ?
    autonomousDocReview :
    Boolean(latestTransition?.delegatedDocReview);
  const interactiveTask = next.phase === 'requirements' ?
    'analyze requirements' :
    `maintain ${next.phase} and prepare user completion review`;
  const autonomousTask = `maintain ${next.phase} and run automatic document review`;
  if (next.phase === 'coding') {
    if (next.phase !== checkpoint.phase || next.activeTask === 'analyze requirements') {
      next.activeTask = 'implement and validate the approved design';
    }
  } else if (typeof autonomousDocReview === 'boolean') {
    if (next.phase !== checkpoint.phase ||
        next.activeTask === interactiveTask ||
        next.activeTask === autonomousTask ||
        next.activeTask === 'analyze requirements') {
      next.activeTask = useAutoWording ? autonomousTask : interactiveTask;
    }
  } else if (next.phase !== checkpoint.phase ||
      (next.phase !== 'requirements' && next.activeTask === 'analyze requirements')) {
    next.activeTask = useAutoWording ? autonomousTask : interactiveTask;
  }
  next.decisionRefs = events.filter(event => !event.audit || event.kind !== 'revocation').map(event => event.id);
  next.operationRefs = records.filter(record => record.type === 'operation').map(record => record.id);
  next.blockerRefs = records.filter(record => record.type === 'conflict' && record.status === 'open').map(record => record.id);
  const cycles = records.filter(record => record.type === 'cycle').sort((a, b) => b.generation - a.generation);
  next.validationCycleRef = cycles[0]?.id ?? null;
  return next;
}
function recoverEnvironmentSelections(cycle, records, changed) {
  const invalidatedEnvironments = new Set(cycle.invalidatedEnvironments ?? []);
  for (const environment of ['DEV', 'STAGING']) {
    if (invalidatedEnvironments.has(environment)) continue;
    const artifact = records.filter(record => record.type === 'artifact' && record.cycleId === cycle.id &&
      record.environment === environment && currentArtifact(cycle, records, record))
      .sort((left, right) => left.sequence - right.sequence).at(-1);
    if (artifact && cycle.artifacts[environment] !== artifact.id) {
      cycle.artifacts[environment] = artifact.id;
      changed.push(cycle.id);
    } else if (!artifact && cycle.artifacts[environment]) {
      delete cycle.artifacts[environment];
      changed.push(cycle.id);
    }
  }
  const deployments = records.filter(record => record.type === 'operation' && record.class === 'deploy' &&
    record.deploymentSequence && record.cycleId === cycle.id && record.candidateDigest === cycle.candidateDigest);
  const deploymentHighWater = Math.max(0, cycle.lastDeploymentSequence ?? 0,
    ...deployments.map(record => record.deploymentSequence ?? 0),
    ...Object.values(cycle.environmentInvalidationSequences ?? {}));
  if (cycle.lastDeploymentSequence !== deploymentHighWater) {
    cycle.lastDeploymentSequence = deploymentHighWater;
    changed.push(cycle.id);
  }
  const latestFor = environment => deployments.filter(record =>
    record.action.environment === environment &&
    record.status === 'succeeded' &&
    record.deploymentSequence >
      (cycle.environmentInvalidationSequences?.[environment] ?? 0) &&
    currentDeployment({ ...cycle,
      deployments: { ...cycle.deployments, [environment]: record.id },
    }, records, record, environment))
    .sort((left, right) => left.deploymentSequence - right.deploymentSequence).at(-1);
  const dev = latestFor('DEV');
  const staging = latestFor('STAGING');
  if (dev) {
    if ((cycle.invalidatedEnvironments ?? []).includes('DEV') ||
        cycle.environmentInvalidationSequences?.DEV !== undefined) {
      changed.push(cycle.id);
    }
    if (cycle.deployments.DEV !== dev.id) {
      cycle.deployments.DEV = dev.id;
      changed.push(cycle.id);
    }
    cycle.invalidatedEnvironments =
      (cycle.invalidatedEnvironments ?? []).filter(environment =>
        environment !== 'DEV');
    delete cycle.environmentInvalidationSequences?.DEV;
    const artifact = records.find(record => record.type === 'artifact' &&
      record.cycleId === cycle.id &&
      record.environment === 'DEV' &&
      record.artifactId === dev.artifactId &&
      record.status === 'succeeded');
    if (artifact && !cycle.artifacts.DEV) cycle.artifacts.DEV = artifact.id;
  } else if (cycle.deployments.DEV) {
    delete cycle.deployments.DEV;
    changed.push(cycle.id);
  }
  if (staging && (!dev || staging.deploymentSequence > dev.deploymentSequence)) {
    if ((cycle.invalidatedEnvironments ?? []).includes('STAGING') ||
        cycle.environmentInvalidationSequences?.STAGING !== undefined) {
      changed.push(cycle.id);
    }
    if (cycle.deployments.STAGING !== staging.id) {
      cycle.deployments.STAGING = staging.id;
      changed.push(cycle.id);
    }
    cycle.invalidatedEnvironments =
      (cycle.invalidatedEnvironments ?? []).filter(environment =>
        environment !== 'STAGING');
    delete cycle.environmentInvalidationSequences?.STAGING;
    const artifact = records.find(record => record.type === 'artifact' &&
      record.cycleId === cycle.id &&
      record.environment === 'STAGING' &&
      record.artifactId === staging.artifactId &&
      record.status === 'succeeded');
    if (artifact && !cycle.artifacts.STAGING) {
      cycle.artifacts.STAGING = artifact.id;
    }
  } else if (cycle.deployments.STAGING) {
    delete cycle.deployments.STAGING;
    changed.push(cycle.id);
  }
  const latestDeployment = [dev, staging].filter(Boolean)
    .sort((left, right) => left.deploymentSequence - right.deploymentSequence).at(-1);
  if (latestDeployment) {
    const environment = latestDeployment.action.environment;
    cycle.step = latestDeployment.status === 'succeeded' ?
      (environment === 'STAGING' ? 'awaiting-staging-result' : 'dev-running') :
      `${environment.toLowerCase()}-${latestDeployment.status}`;
  }
}
async function recoverResultProjections(records, clock = Date, context,
  { deferHostedProjections = false } = {}) {
  const changed = [];
  const canProjectTest = environment => !deferHostedProjections || environment === 'local';
  const existingEvidenceIds = new Set(records.filter(record =>
    record.type === 'test-evidence').map(record => record.id));
  for (const cycle of records.filter(record => record.type === 'cycle')) {
    if (cycle.assuranceInvalidated) continue;
    if (!deferHostedProjections) recoverEnvironmentSelections(cycle, records, changed);
    const invalidatedEnvironments = new Set(cycle.invalidatedEnvironments ?? []);
    let nextEvidenceSequence = Math.max(cycle.lastEvidenceSequence ?? 0,
      ...records.filter(record => record.type === 'test-evidence' &&
        record.cycleId === cycle.id)
        .map(record => record.sequence ?? 0));
    for (const operation of allOperationClaims(records).filter(record =>
      record.type === 'operation' && record.class === 'test' &&
      record.cycleId === cycle.id &&
      canProjectTest(record.action?.environment) &&
      ['succeeded', 'failed', 'cancelled'].includes(record.status) &&
      (record.action?.environment === 'local' ||
        (!invalidatedEnvironments.has(record.action?.environment) &&
          operationMatchesCurrentSource(cycle, record))) &&
      (record.action?.environment === 'local' ||
        (hasCurrentExecutionProof(record, records) &&
          record.resultProof?.status === record.status &&
          record.resultProof.dispatchId === record.id &&
          record.resultProof.intendedOutcomeDigest === record.intendedOutcome?.digest &&
          currentDeployment(cycle, records, records.find(candidate =>
            candidate.id === cycle.deployments[record.action?.environment]),
          record.action?.environment))) &&
      !testHistory(cycle, records, record.action?.testId).some(evidence =>
        evidence.operationId === record.id &&
        ((record.status === 'succeeded' &&
          record.expectedMet === true && evidence.status === 'Passed') ||
        ((record.status === 'failed' ||
          record.expectedMet === false) && evidence.status === 'Failed') ||
        (record.status === 'cancelled' && evidence.status === 'NotRun'))))) {
      const test = cycleTests(cycle).find(candidate =>
        candidate.id === operation.action?.testId);
      if (!test || !operation.updatedAt) continue;
      const evidence = {
        type: 'test-evidence',
        id: `evidence-${digest({
          operationId: operation.id,
          terminalSequence: operation.terminalSequence,
        }).slice(0, 40)}`,
        workItemId: cycle.workItemId,
        sequence: ++nextEvidenceSequence,
        cycleId: cycle.id,
        testId: test.id,
        testSpecDigest: cycle.testSpecDigest,
        candidateDigest: cycle.candidateDigest,
        environment: operation.action.environment,
        implementation: test.implementation,
        status: operation.status === 'cancelled' ? 'NotRun' :
          operation.status === 'succeeded' &&
            operation.expectedMet === true ? 'Passed' : 'Failed',
        observedAt: operation.updatedAt,
        activity: operation.status === 'cancelled' ?
          'pending' : 'complete',
        evidenceRef: operation.evidenceRef,
        expectedMet: operation.expectedMet,
        owner: operation.action.owner,
        host: operation.action.host,
        operationId: operation.id,
        ...(operation.action.artifactId ?
          { artifactId: operation.action.artifactId } : {}),
        ...(operation.action.deploymentId ?
          { deploymentId: operation.action.deploymentId } : {}),
      };
      validateRecord(evidence);
      safeRecord(evidence, recordLimit(evidence));
      if (!observationAfterReset(cycle, records, evidence)) continue;
      await bindExecutionEvidence(context.store, context, cycle, test, evidence,
        { historicalRecovery: true });
      appendTestObservation(context, cycle, evidence);
      if (cycle.storageVersion !== 2) changed.push(evidence.id);
    }
    const evidence = cycleTests(cycle).flatMap(test => testHistory(cycle, records, test.id));
    cycle.lastEvidenceSequence = Math.max(cycle.lastEvidenceSequence ?? 0,
      ...evidence.map(result => result.sequence ?? 0));
    for (const test of cycleTests(cycle)) {
      if (!canProjectTest(test.environment) || invalidatedEnvironments.has(test.environment)) continue;
      const inFlightRetests = records.filter(record =>
        record.type === 'operation' && record.class === 'test' &&
        record.cycleId === cycle.id &&
        record.action?.testId === test.id &&
        operationMatchesCurrentSource(cycle, record) &&
        ['dispatching', 'submitted', 'running', 'uncertain']
          .includes(record.status));
      const superseded = new Set(inFlightRetests.map(record => record.priorUncertainOperationId));
      const inFlightRetest = inFlightRetests.filter(record => !superseded.has(record.id))
        .sort((left, right) => Date.parse(left.dispatchStartedAt ?? left.createdAt) -
          Date.parse(right.dispatchStartedAt ?? right.createdAt) ||
          (left.id < right.id ? -1 : left.id > right.id ? 1 : 0)).at(-1);
      if (inFlightRetest) {
        if (inFlightRetest.testResetBarrier && restoreTestReset(cycle, test.id,
          inFlightRetest.testResetBarrier)) changed.push(cycle.id);
        if (cycleResultIds(cycle)[test.id]) {
          selectTestObservation(cycle, test.id, null);
          cycle.pendingPlanSync = true;
          changed.push(cycle.id);
        }
        if (testCheckpoint(test) === 'pre-review' && cycle.reviewRef) {
          cycle.reviewRef = null;
          changed.push(cycle.id);
        }
        continue;
      }
      const projectedBefore = cycleResultIds(cycle)[test.id];
      const result = currentTestEvidence(cycle, records, test, clock);
      const resultId = result && !result.id.startsWith('derived-') ?
        result.id : undefined;
      if (projectedBefore === resultId) continue;
      selectTestObservation(cycle, test.id, result);
      if (test.environment === 'local' ||
          resultId && !existingEvidenceIds.has(resultId)) {
        cycle.pendingPlanSync = true;
      }
      changed.push(cycle.id);
    }
    const reviews = records.filter(record => record.type === 'event' && record.kind === 'review-result' &&
      record.effect.cycleId === cycle.id && record.effect.candidateDigest === cycle.candidateDigest &&
      record.effect.testSpecDigest === cycle.testSpecDigest && record.effect.configDigest === cycle.configDigest)
      .sort((left, right) => left.sequence - right.sequence);
    const review = reviews.at(-1);
    if (review && cycle.reviewRef !== review.id) {
      cycle.reviewRef = review.id;
      cycle.step = review.effect.status === 'Passed' ? 'awaiting-dev-authorization' :
        review.effect.status === 'ChangesRequired' ? 'review-changes-required' : 'review-blocked';
      changed.push(cycle.id);
    }
  }
  return [...new Set(changed)];
}
export function orderRecordRemovals(records, removals) {
  const byId = new Map(records.map(record => [record.id, record]));
  const depthCache = new Map();
  const eventDepth = (record, seen = new Set()) => {
    if (record?.type !== 'event' || record.kind !== 'revocation' || seen.has(record.id)) return 0;
    if (depthCache.has(record.id)) return depthCache.get(record.id);
    const nextSeen = new Set(seen).add(record.id);
    const depth = 1 + Math.max(0, ...record.effect.revokes.map(eventId =>
      eventDepth(byId.get(eventId), nextSeen)));
    depthCache.set(record.id, depth);
    return depth;
  };
  return [...removals].sort((left, right) => {
    const leftRecord = byId.get(left);
    const rightRecord = byId.get(right);
    const weight = record => record?.type === 'event' ?
      eventDepth(record) : record?.type === 'audit-reference' ? 1000 : 500;
    return weight(leftRecord) - weight(rightRecord) || left.localeCompare(right);
  });
}
export function isNonRepositoryFailure(error) {
  return error?.code === 'GIT' &&
    /\bfatal:\s+not a git repository\b/iu.test(error.details?.cause ?? '');
}
async function repositoryMetadataAbsent(cwd) {
  let current = await canonicalPath(cwd);
  while (true) {
    try {
      await fs.lstat(path.join(current, '.git'));
      return false;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const parent = path.dirname(current);
    if (parent === current) return true;
    current = parent;
  }
}
export async function isNonRepositoryWorkspace(cwd, error) {
  return isNonRepositoryFailure(error) && await repositoryMetadataAbsent(cwd);
}
export class Store {
  constructor(home = undefined, options = {}) {
    this.host = options.host ?? DEFAULT_HOST;
    this.hostIsKnown = options.host !== undefined;
    this.home = hostHome(this.host, home);
    this.runtime = path.join(this.home, 'sdlc', 'runtime');
    // How long a change of a work item waits for another process that changes it.
    this.lockOptions = {};
    // The agent runs commands next to other tools, and after each tool a hook checks the files again. Until it is
    // done, passed tests do not count. So a command waits for it. A hook never waits: two would wait for each other.
    this.waitsForRechecks = false;
    this.heldLocks = 0;
    this.clock = options.clock ?? Date;
    this.fault = options.fault ?? (async () => {});
    this.verifyRepository = options.verifyRepository ?? verifyAdapterRepository;
    for (const name of ['verifyPullRequest', 'verifyCheckResults',
      'verifyOperationResult', 'verifyArtifact', 'verifyProviderVersion']) {
      if (options[name] !== undefined) {
        requireThat(typeof options[name] === 'function', 'ADAPTER',
          `${name} requires a trusted in-process verifier`);
        this[name] = options[name];
      }
    }
  }
  // The verifier must be supplied by a trusted hosting-service adapter, not CLI JSON.
  async observeRepository(input) { return observeRepository(this, input); }
  async currentRepositoryObservation(workItemId, repositoryId, selectedRemoteName) {
    return currentRepositoryObservation(this, workItemId, repositoryId, selectedRemoteName);
  }
  async ready() {
    this.home = await canonicalPath(this.home);
    this.runtime = path.join(this.home, 'sdlc', 'runtime');
    requireThat(sameNativePath(await canonicalPath(this.runtime), this.runtime), 'PATH', 'Runtime storage must not traverse symlinks');
    await privateDirectory(this.runtime);
    if (!this.hostIsKnown) {
      this.host = HOSTS[await installedHost(this.home)] ?? this.host;
      this.hostIsKnown = true;
    }
    return this;
  }
  async runtimeInstance({ create = false } = {}) {
    const read = () => readInstance(runtimeInstanceFile(this.runtime), runtimeInstancePattern,
      `The SDLC runtime instance file is malformed; remove ${runtimeInstanceFile(this.runtime)} and retry`);
    let instanceId = await read();
    if (!instanceId && create) {
      await atomicWrite(runtimeInstanceFile(this.runtime), `${newId('runtime')}\n`);
      instanceId = await read();
    }
    return instanceId;
  }
  async reservationOwner(workItemId) {
    return { runtime: this.runtime, runtimeId: await this.runtimeInstance(), workItemId };
  }
  workPath(workItemId) { return path.join(this.runtime, 'work-items', id(workItemId)); }
  recordPath(workItemId, recordId) { return path.join(this.workPath(workItemId), 'records', `${id(recordId)}.json`); }
  async archivedOperationProofs(workItemId, proposedProof) {
    const history = await prepareOperationHistory(this, workItemId, []);
    const matchingProofs = [];
    for (const record of history.values()) {
      if (!record.resultProof) continue;
      const proof = operationResultProof(record);
      if (proposedProof.causalKey &&
          proof.causalKey === proposedProof.causalKey ||
          sameResultResource(proof, proposedProof)) matchingProofs.push(proof);
    }
    return matchingProofs;
  }
  sessionPath(sessionId) { return path.join(this.runtime, 'sessions', `${id(sessionId)}.json`); }
  recoveryPath(workItemId) { return path.join(this.workPath(workItemId), 'recovery-required.json'); }
  assurancePath(workItemId) { return path.join(this.workPath(workItemId), 'assurance-recheck-required.json'); }
  async markAssurancePending(workItemId, reason, { forceNewCycle = false } = {}) {
    const file = this.assurancePath(workItemId);
    return withLock(`${file}.lock`, async () => {
      const current = await readJson(file, { optional: true });
      const obligations = current?.obligations ?? (current?.token ? [{
        token: current.token,
        reason: current.reason,
        forceNewCycle: current.forceNewCycle === true,
      }] : []);
      requireThat(obligations.length < 256, 'CAPACITY',
        'Too many pending assurance rechecks; complete recovery before recording more');
      const token = newId('assurance');
      obligations.push({
        token,
        reason: text(reason, 'assurance recheck reason', 300),
        forceNewCycle,
        owner: processOwner(this.clock),
      });
      await writeJson(file, {
        workItemId,
        required: true,
        forceNewCycle: obligations.some(obligation => obligation.forceNewCycle),
        obligations,
      });
      return token;
    }, this.lockOptions);
  }
  async clearAssurancePending(workItemId, expectedToken) {
    const file = this.assurancePath(workItemId);
    return withLock(`${file}.lock`, async () => {
      const current = await readJson(file, { optional: true });
      if (!current) return true;
      if (expectedToken === undefined) {
        await fs.rm(file, { force: true });
        return true;
      }
      const obligations = current.obligations ?? (current.token ? [{
        token: current.token,
        reason: current.reason,
        forceNewCycle: current.forceNewCycle === true,
      }] : []);
      if (!obligations.some(obligation => obligation.token === expectedToken)) return false;
      const remaining = obligations.filter(obligation => obligation.token !== expectedToken);
      if (!remaining.length) await fs.rm(file, { force: true });
      else await writeJson(file, {
        workItemId,
        required: true,
        forceNewCycle: remaining.some(obligation => obligation.forceNewCycle),
        obligations: remaining,
      });
      return true;
    }, this.lockOptions);
  }
  async beginRecovery(workItemId) {
    const token = newId('recovery');
    await withLock(path.join(this.workPath(workItemId), '.lock'), async () => {
      await writeJson(this.recoveryPath(workItemId), { workItemId, required: true, token, owner: processOwner(this.clock) });
    }, this.lockOptions);
    return token;
  }
  /** Whether another command is restoring the work item right now, not only that one has to. */
  async isRecovering(workItemId) {
    const marker = await readJson(this.recoveryPath(workItemId), { optional: true });
    return isRunningElsewhere(marker?.owner, { forMs: RECOVERY_LIMIT_MS, clock: this.clock });
  }
  /** The recheck of a hook that is still running. Only that hook settles it. */
  isRecheckRunning(obligation) {
    return obligation.forceNewCycle !== true &&
      isRunningElsewhere(obligation.owner, { forMs: HOOK_LIMIT_MS, clock: this.clock });
  }
  /** Whether nothing is wrong but that the hooks of other tools still run. A command that restores the work item goes on. */
  onlyRechecksRun(state, ownLocks = 0) {
    const obligations = state.assuranceMarker?.obligations ?? [];
    return this.waitsForRechecks && this.heldLocks === ownLocks && !state.recoveryRequired && obligations.length > 0 &&
      obligations.every(obligation => this.isRecheckRunning(obligation));
  }
  async holding(action) {
    this.heldLocks++;
    try { return await action(); } finally { this.heldLocks--; }
  }
  async whenRechecked(workItemId, action) {
    const deadline = Date.now() + RECHECK_WAIT_MS;
    for (;;) {
      const outcome = await action(Date.now() < deadline);
      if (outcome !== BEING_RECHECKED) return outcome;
      // Only this small file is read meanwhile, so that the hook gets the lock.
      do await delay(100);
      while (Date.now() < deadline && this.onlyRechecksRun({ assuranceMarker: await readJson(this.assurancePath(workItemId), { optional: true }) }));
    }
  }
  async completeRecovery(workItemId, token) {
    await withLock(path.join(this.workPath(workItemId), '.lock'), async () => {
      requireThat(await exists(path.join(this.workPath(workItemId), 'checkpoint.json')),
        'RECOVERY', 'Cannot complete recovery without a persisted checkpoint');
      const marker = await readJson(this.recoveryPath(workItemId), { optional: true });
      requireThat(marker?.token === token, 'RECOVERY',
        'A newer recovery attempt superseded this completion; retain the mutation barrier');
      await fs.rm(this.recoveryPath(workItemId), { force: true });
    }, this.lockOptions);
  }
  async records(workItemId) {
    const directory = path.join(this.workPath(workItemId), 'records');
    const records = [];
    for await (const { record } of readJsonEntries(directory, { limit: LIMITS.workingSet })) {
      validateRecord(record);
      budget(record, recordLimit(record), 'Active record');
      requireThat(record.workItemId === workItemId && typeof record.type === 'string', 'SCHEMA', 'Record identity/type is invalid');
      records.push(record);
    }
    budget(records, LIMITS.workingSet, 'Active work-item records');
    return records;
  }
  // The repository names the work item, but its records stay in the home that made them.
  async requireRecords(workItemId) {
    const kept = await Promise.all(['binding.json', 'checkpoint.json'].map(name => exists(path.join(this.workPath(workItemId), name))));
    requireThat(kept.some(Boolean), 'BINDING', `${this.home} has no records of work item ${workItemId}. If it was started with another ` +
      'agent CLI, home or computer, continue it there, or start it again here with `sdlc init`: approvals and reviews do not carry over');
  }
  async metadata(workItemId) {
    const metadata = await readJson(path.join(this.workPath(workItemId), 'binding.json'), { limit: LIMITS.checkpoint })
      .catch(async error => {
        if (error.code === 'ENOENT') await this.requireRecords(workItemId);
        throw error;
      });
    object(metadata, ['schemaVersion', 'revision', 'workItemId', 'coordinatorId', 'members']);
    requireThat(metadata.workItemId === workItemId && metadata.schemaVersion === 1, 'SCHEMA', 'Invalid work-item binding');
    return metadata;
  }
  async manifest(workItemId) {
    const metadata = await this.metadata(workItemId);
    const coordinator = metadata.members.find(member => member.repositoryId === metadata.coordinatorId);
    requireThat(coordinator, 'BINDING', 'Coordinator mapping is unavailable');
    await validateWorktreeBinding(coordinator);
    const file = await safePath(coordinator.root, `.sdlc/work-items/${workItemId}.json`);
    const manifest = await readJson(file, { limit: LIMITS.checkpoint });
    validateManifest(manifest);
    requireThat(manifest.workItemId === workItemId && manifest.coordinatorId === metadata.coordinatorId, 'BINDING', 'Manifest identity disagrees with runtime binding');
    return { manifest, file, metadata, coordinator };
  }
  // Hooks read the records without the lock, and next to the hooks of a sub-agent. Without
  // another attempt, one replaced file would count as a changed candidate and end its review.
  async load(workItemId, { waits = true, ...options } = {}) {
    if (!waits) return this._loadNow(workItemId, options);
    return this.whenRechecked(workItemId, async stillWaits => {
      const state = await this._loadNow(workItemId, options);
      return stillWaits && this.onlyRechecksRun(state) ? BEING_RECHECKED : state;
    });
  }
  async _loadNow(workItemId, options) {
    for (let attempt = 1; ; attempt++) {
      try { return await this._load(workItemId, options); }
      catch (error) {
        if (attempt === LOAD_ATTEMPTS || !REPLACED_FILE.includes(error.code)) throw error;
        await delay(20 * attempt);
      }
    }
  }
  async _load(workItemId, { recoverCheckpoint = false, terminalTestOperationId } = {}) {
    const { manifest, metadata, coordinator } = await this.manifest(workItemId);
    const records = await this.records(workItemId);
    const historical = await prepareValidationHistory(this, workItemId, records);
    const operationHistory = historical.operations;
    bindOperationHistory(records, operationHistory, historical.evidence);
    const validationObjects = new Map();
    const context = { store: this, storeClock: this.clock, validationObjects,
      checkpoint: { policyGeneration: 0 }, all: () => records,
      get: recordId => records.find(record => record.id === recordId),
      put: record => {
        validateRecord(record); safeRecord(record, recordLimit(record));
        const index = records.findIndex(item => item.id === record.id);
        if (index < 0) records.push(record); else records[index] = record;
      } };
    for (const operation of allOperationClaims(records)) {
      if (operation.executionSourceRef) validateExecutionSource(
        await readValidationObject(this, workItemId, operation.executionSourceRef, context), operation);
    }
    for (const cycle of records.filter(record => record.type === 'cycle')) {
      await prepareCycleEvidence(this, cycle, context);
      captureCycleResultEvents(context, cycle, [
        ...historical.events.values(), ...records.filter(record => record.type === 'event'),
      ]);
    }
    const cycles = new Map(records.filter(record => record.type === 'cycle')
      .map(cycle => [cycle.id, cycle]));
    const hostedRepositoryIds = new Set(records.filter(record =>
      record.type === 'artifact' &&
        !cycles.get(record.cycleId)?.assuranceInvalidated &&
        currentArtifact(cycles.get(record.cycleId), records, record))
      .map(record => record.repositoryId));
    const recordingTerminalTest = terminalTestOperationId !== undefined &&
      records.some(record => record.id === terminalTestOperationId &&
        isDispatchedHostedTest(record));
    const identities = await snapshotCurrentRepositoryIdentities(metadata, hostedRepositoryIds,
      { deferSecondaryBindingRefusal: recordingTerminalTest,
        checkWorktreeInstance: member => member.repositoryId === metadata.coordinatorId ?
          undefined : this.hostedWorktreeInstanceRefusal(metadata, member) });
    // Hosted artifacts can belong solely to secondary members.
    if (hostedRepositoryIds.size && coordinator.linkedWorktree) {
      await validateWorktreeBinding(coordinator);
      const refusal = await this.hostedWorktreeInstanceRefusal(metadata, coordinator);
      if (refusal) throw refusal;
    }
    const deferredSecondaryBindingRefusal = [...identities.values()]
      .find(identity => identity.bindingRefusal)?.bindingRefusal;
    bindCurrentRepositoryIdentities(records, identities);
    const checkpointFile = path.join(this.workPath(workItemId), 'checkpoint.json');
    let saved;
    try {
      saved = await readJson(checkpointFile, { optional: true, limit: LIMITS.checkpoint });
      if (saved) validateCheckpoint(saved);
    } catch (error) {
      if (!recoverCheckpoint || !['JSON', 'SCHEMA', 'INPUT', 'CAPACITY'].includes(error.code)) throw error;
      const original = await readBytes(checkpointFile, LIMITS.input);
      await atomicWrite(path.join(this.workPath(workItemId), 'recovery', `checkpoint-${digest(original)}.bin`), original);
      saved = null;
    }
    context.checkpoint = saved ?? emptyCheckpoint(workItemId, metadata.coordinatorId);
    // An unavailable checkout does not supersede a durable hosted selection.
    const recoveredRecordIds = await recoverResultProjections(records, this.clock, context,
      { deferHostedProjections: Boolean(deferredSecondaryBindingRefusal) });
    for (const cycle of records.filter(record => record.type === 'cycle')) {
      if (cycleNeedsEvidenceWrite(cycle) && !recoveredRecordIds.includes(cycle.id)) recoveredRecordIds.push(cycle.id);
    }
    const checkpoint = projectCheckpoint(saved ?? emptyCheckpoint(workItemId, metadata.coordinatorId), records);
    const candidateReview = checkpoint.phase === 'coding' ?
      latestCandidateReviewAttempt(currentCycle(records, checkpoint), records) : null;
    const observed = await readVerifiedCandidateTerminalObservation(this, candidateReview);
    const candidateReviewEvidence = { phase: checkpoint.phase,
      proof: observed ? { reviewDigest: digest(candidateReview), observed } : null };
    bindCandidateReviewEvidence(records, candidateReviewEvidence);
    const assuranceMarker = await readJson(this.assurancePath(workItemId), { optional: true });
    const assurancePending = Boolean(assuranceMarker);
    if (assurancePending) records.push({
      type: 'assurance-marker',
      id: `assurance-marker-${workItemId}`,
      workItemId,
      forceNewCycle: assuranceMarker.forceNewCycle === true,
      obligations: assuranceMarker.obligations ?? [],
    });
    const recoveryRequired = !saved || await exists(this.recoveryPath(workItemId));
    return { checkpoint, records, manifest, metadata, checkpointMissing: !saved,
      recoveryRequired, recoveredRecordIds, assurancePending,
      assuranceMarker, repositoryIdentities: identities, operationHistory,
      validationObjects, archivedTestEvidence: historical.evidence, deferredSecondaryBindingRefusal,
      candidateReviewEvidence };
  }
  async transaction(workItemId, action, { expectedRevision, recoverCheckpoint = false,
    allowRecoveryRequired = false, skipUnchanged = false, terminalTestOperationId } = {}) {
    // It waits without the lock, because the hook needs it to finish.
    return this.whenRechecked(workItemId, waits => withLock(path.join(this.workPath(workItemId), '.lock'), () => this.holding(() =>
      this._transactionLocked(workItemId, action, {
        expectedRevision,
        recoverCheckpoint,
        allowRecoveryRequired,
        skipUnchanged,
        terminalTestOperationId,
        waits,
      })), this.lockOptions));
  }
  async withWorkItemLocks(workItemIds, action) {
    const ids = [...new Set(workItemIds.map(workItemId => id(workItemId)))]
      .sort();
    const acquire = index => index === ids.length ?
      this.holding(() => action({
        preflight: (workItemId, options) => {
          requireThat(ids.includes(id(workItemId)), 'LOCK_OWNER',
            'Work item is outside the acquired lock set');
          return this._preflightTransaction(workItemId, options);
        },
        transaction: (workItemId, update, options) => {
          requireThat(ids.includes(id(workItemId)), 'LOCK_OWNER',
            'Work item is outside the acquired lock set');
          return this._transactionLocked(workItemId, update, options);
        },
      })) :
      withLock(path.join(this.workPath(ids[index]), '.lock'), () =>
        acquire(index + 1));
    return acquire(0);
  }
  async _preflightTransaction(workItemId, {
    expectedRevision,
    recoverCheckpoint = false,
    allowRecoveryRequired = false,
  } = {}) {
    const state = await this.load(workItemId, { recoverCheckpoint, waits: false });
    requireThat(!state.recoveryRequired || recoverCheckpoint ||
      allowRecoveryRequired,
    'RECOVERY',
    'Run sdlc resume to restore audited sequence state before mutating this work item');
    if (expectedRevision !== undefined) {
      requireThat(state.checkpoint.revision === expectedRevision, 'STALE',
        'Work-item revision changed');
    }
    return state;
  }
  async _transactionLocked(workItemId, action, {
    expectedRevision,
    recoverCheckpoint = false,
    allowRecoveryRequired = false,
    skipUnchanged = false,
    terminalTestOperationId,
    waits = false,
  } = {}) {
      const state = await this.load(workItemId, { recoverCheckpoint, terminalTestOperationId, waits: false });
      if (waits && this.onlyRechecksRun(state, 1)) return BEING_RECHECKED;
      if (state.recoveryRequired) {
        const marker = await readJson(this.recoveryPath(workItemId), { optional: true });
        if (!marker) await writeJson(this.recoveryPath(workItemId),
          { workItemId, required: true, token: newId('recovery') });
      }
      requireThat(!state.recoveryRequired || recoverCheckpoint || allowRecoveryRequired,
        'RECOVERY', 'Run sdlc resume to restore audited sequence state before mutating this work item');
      if (expectedRevision !== undefined) requireThat(state.checkpoint.revision === expectedRevision, 'STALE', 'Work-item revision changed');
      const pending = new Map(state.records.map(record => [record.id, record]));
      const writes = new Map(state.records.filter(record => state.recoveredRecordIds.includes(record.id)).map(record => [record.id, record]));
      const removals = new Set();
      const tx = {
        ...state,
        storeClock: this.clock,
        get: recordId => pending.get(recordId),
        all: () => bindCandidateReviewEvidence(bindOperationHistory(bindCurrentRepositoryIdentities(
          [...pending.values()], state.repositoryIdentities), state.operationHistory, state.archivedTestEvidence),
        state.candidateReviewEvidence),
        put: record => {
          id(record.id);
          validateRecord(record);
          safeRecord(record, recordLimit(record));
          requireThat(record.workItemId === workItemId, 'BINDING', 'Record belongs to another work item');
          pending.set(record.id, record); writes.set(record.id, record); removals.delete(record.id);
        },
        remove: recordId => { pending.delete(recordId); writes.delete(recordId); removals.add(recordId); },
      };
      const result = await action(tx);
      for (const cycle of tx.all().filter(record => record.type === 'cycle')) stageCycleEvidence(tx, cycle);
      if (skipUnchanged && writes.size === 0 && removals.size === 0) return result;
      const projected = projectCheckpoint(tx.checkpoint, [...pending.values()]);
      projected.revision = state.checkpoint.revision + 1;
      budget(projected, LIMITS.checkpoint, 'Checkpoint');
      budget([...pending.values()], LIMITS.workingSet, 'Active work-item records', PRUNE);
      // Retention can durably archive obsolete records under this same lock.
      const persistedRecords = await this.records(workItemId);
      const peak = new Map(persistedRecords.map(record => [record.id, record]));
      for (const record of writes.values()) {
        const previous = peak.get(record.id);
        if (!previous || byteSize(record) > byteSize(previous)) peak.set(record.id, record);
      }
      budget([...peak.values()], LIMITS.workingSet, 'Persisted pre-removal working set', PRUNE);
      requireThat(projected.blockerRefs.length <= LIMITS.blockers, 'CAPACITY', 'At most 20 active blockers are allowed');
      requireThat([...pending.values()].filter(r => r.type === 'operation' && !['succeeded', 'failed', 'cancelled', 'not-started'].includes(r.status)).length <= LIMITS.unresolved,
        'CAPACITY', 'At most 20 unresolved operations are allowed; reconcile existing work');
      // The effective event is the transaction's commit record. Its projection can always be rebuilt.
      await flushValidationObjects(this, workItemId, tx);
      const writeOrder = record => record.type === 'event' ? 2 : record.type === 'cycle' ? 1 : 0;
      const ordered = [...writes.values()].sort((a, b) => writeOrder(a) - writeOrder(b));
      for (const record of ordered) {
        const file = this.recordPath(workItemId, record.id);
        if (record.type === 'event') await immutableJson(file, record);
        else await writeJson(file, record);
        await this.fault(`record:${record.type}`);
      }
      await writeJson(path.join(this.workPath(workItemId), 'checkpoint.json'), projected);
      await this.fault('checkpoint');
      const removalOrder = orderRecordRemovals(state.records, removals);
      for (const recordId of removalOrder) {
        const record = state.records.find(item => item.id === recordId);
        await fs.rm(this.recordPath(workItemId, recordId), { force: true });
        await this.fault(`remove:${record?.type ?? 'record'}:${record?.kind ?? ''}`);
      }
      return result ?? projected;
  }
  async init(input) {
    object(input, ['workItemId', 'repositoryId', 'cwd', 'sessionId', 'adopt', 'historyStartsAt', 'receiptId'], ['repositoryId', 'cwd', 'sessionId']);
    await this.ready();
    const workItemId = input.workItemId ? id(input.workItemId) : newId('wi');
    const member = await identity(input.cwd, input.repositoryId);
    const sessionId = id(input.sessionId);
    const session = await readJson(this.sessionPath(sessionId), { optional: true });
    const receiptId = input.receiptId ?? session?.lastReceiptId;
    requireThat(receiptId, 'PROVENANCE', 'Initialization requires a captured development request in this session. Ask the user to state or confirm the task in a message');
    const receipt = await readJson(path.join(this.runtime, 'sessions', sessionId, 'receipts', `${id(receiptId)}.json`));
    requireThat(receipt.sessionId === sessionId && ['userPromptSubmitted', 'ask_user'].includes(receipt.source), 'PROVENANCE', 'Initialization request provenance is unavailable');
    const registryFile = path.join(this.runtime, 'registry.json');
    return withLock(`${registryFile}.lock`, async () => {
      const registry = await readJson(registryFile, { optional: true }) ?? emptyRegistry();
      const key = bindingKey(member);
      const automatic = await automaticWriterSession(this, sessionId) ||
        await this.hasAutomaticOwnership(registry, [member], workItemId);
      await this.checkCheckoutOwner(registry, member, workItemId, false);
      const directory = this.workPath(workItemId);
      return withLock(path.join(directory, '.lock'), async () => {
        const resolveManifest = () => safePath(member.root, `.sdlc/work-items/${workItemId}.json`);
        const bindingFile = path.join(directory, 'binding.json');
        const oldBinding = await readJson(bindingFile, { optional: true });
        const oldCoordinator = oldBinding?.members.find(m => m.repositoryId === oldBinding.coordinatorId);
        requireThat(!oldBinding || (oldCoordinator && sameBinding(oldCoordinator, member)),
          'BINDING', 'Work item already bound elsewhere; use member mapping');
        if (input.historyStartsAt) requireThat(/^[a-f0-9]{40,64}$/u.test(input.historyStartsAt), 'INPUT', 'Adoption boundary must be a full commit ID');
        const metadata = oldBinding ?? { schemaVersion: 1, revision: 0, workItemId, coordinatorId: member.repositoryId, members: [member] };
        const checkpointFile = path.join(directory, 'checkpoint.json');
        let startsAgain = false;
        const persistBinding = async file => {
          const previous = await readJson(file, { optional: true });
          if (previous) requireThat(previous.workItemId === workItemId && previous.coordinatorId === member.repositoryId, 'BINDING', 'Existing manifest conflicts');
          const recorded = await exists(checkpointFile);
          startsAgain = Boolean(previous && !oldBinding && !recorded);
          // Another home started it. Its approvals are in the history up to here, and they do not count in this one.
          const manifest = startsAgain ? { ...previous, revision: previous.revision + 1, historyStartsAt: member.head ?? null } :
            previous ?? { schemaVersion: 1, revision: 0, workItemId, coordinatorId: member.repositoryId,
              repositoryIds: [member.repositoryId], artifacts: [], historyStartsAt: input.adopt ? (input.historyStartsAt ?? member.head) : null };
          if (automatic) {
            await this.claimAutomaticWorktrees(registry, metadata, oldBinding ? await this.records(workItemId) : []);
            // Git reservations are already durable: interruption here must not admit another owner.
            registry.bindings[key] = workItemId;
            await saveRegistry(registryFile, registry);
            await this.fault('init:automatic-reservation');
          }
          await writeJson(file, manifest);
          if (startsAgain) {
            // New decisions get new numbers, because the first home can meet both kinds in the history.
            await writeJson(checkpointFile, { ...emptyCheckpoint(workItemId, member.repositoryId),
              policyGeneration: await lastAuditSequence(member, workItemId) });
          }
          await writeJson(bindingFile, metadata);
          if (!recorded && !startsAgain) {
            if (oldBinding) {
              await writeJson(this.recoveryPath(workItemId), { workItemId, required: true });
              requireThat(false, 'RECOVERY', 'Existing work item is missing its checkpoint; run sdlc resume instead of reinitializing');
            }
            await writeJson(checkpointFile, emptyCheckpoint(workItemId, member.repositoryId));
          }
          if (!automatic) {
            registry.bindings[key] = workItemId;
            await saveRegistry(registryFile, registry);
          }
        };
        if (automatic) await persistBinding(await resolveManifest());
        else await this.#withInteractiveManifestReservations(metadata, resolveManifest, persistBinding);
        await this.bindSession(sessionId, workItemId, member);
        if (automatic) await rememberUnattendedStart(this, metadata);
        const warnings = [
          startsAgain ? 'This work item was started with another agent CLI, home or computer. Its approvals and reviews do not count here, ' +
            'so it starts again at Requirements. Its documents stay registered. Tell the user, and ask again for each approval.' : undefined,
          input.adopt ? 'Adoption imports identity, not historical approval or Coding authority.' : undefined,
          automatic ? input.adopt ? undefined : await defaultBranchWarning(metadata, member, await this.records(workItemId)) :
            await sharedCheckoutWarning(this, metadata, member, workItemId),
        ].filter(Boolean);
        return { workItemId, phase: 'requirements', adopted: Boolean(input.adopt), binding: member,
          warning: warnings.length ? warnings.join(' ') : undefined };
      });
    }, registryLockOptions);
  }
  async bindSession(sessionId, workItemId, member) {
    return updateJson(this.sessionPath(sessionId), { schemaVersion: 1, revision: 0, sessionId }, session => ({
      ...session, workItemId, repositoryId: member.repositoryId, bindingKey: bindingKey(member),
      orientationGeneration: (session.orientationGeneration ?? 0) + 1, acknowledgedToken: null, pendingDecisionId: null,
    }), this.lockOptions);
  }
  async bindMember(input) {
    object(input, ['workItemId', 'repositoryId', 'cwd', 'sessionId', 'replace'], ['workItemId', 'repositoryId', 'cwd', 'sessionId']);
    const member = await identity(input.cwd, input.repositoryId);
    const registryFile = path.join(this.runtime, 'registry.json');
    return withLock(`${registryFile}.lock`, async () => {
      const registry = await readJson(registryFile, { optional: true }) ?? emptyRegistry();
      requireThat(!registry.bindings[bindingKey(member)] || registry.bindings[bindingKey(member)] === input.workItemId, 'BINDING', 'Member checkout belongs to other active work');
      await this.checkCheckoutOwner(registry, member, input.workItemId, false);
      return withLock(path.join(this.workPath(input.workItemId), '.lock'), async () => {
        const metadata = await this.metadata(input.workItemId);
        const old = metadata.members.find(m => m.repositoryId === member.repositoryId);
        const automatic = await automaticWriterSession(this, input.sessionId) ||
          await this.hasAutomaticOwnership(registry, metadata.members, input.workItemId);
        const relocatedFrom = old && !sameBinding(old, member) ? old : null;
        if (relocatedFrom) {
          requireThat(input.replace === true, 'BINDING', 'Relocation or branch change requires explicit replace mapping');
          const records = await this.records(input.workItemId);
          requireThat(!records.some(unresolvedOperation),
            'UNCERTAIN', 'Settle or hand off outstanding operations before rebinding');
          requireThat(old.branch === member.branch, 'BINDING', 'A different branch must not inherit phase authority; create a distinct work item');
        }
        metadata.members = [...metadata.members.filter(m => m.repositoryId !== member.repositoryId), member];
        metadata.revision++;
        const coordinator = metadata.members.find(m => m.repositoryId === metadata.coordinatorId);
        const resolveManifest = () => safePath(coordinator.root, `.sdlc/work-items/${input.workItemId}.json`);
        const persistBinding = async file => {
          const manifest = await readJson(file);
          if (automatic) {
            await this.claimAutomaticWorktrees(registry, metadata, await this.records(input.workItemId), relocatedFrom);
            registry.bindings[bindingKey(member)] = input.workItemId;
            await saveRegistry(registryFile, registry);
          }
          if (relocatedFrom) {
            delete registry.bindings[bindingKey(old)];
            if (checkoutKey(old) !== checkoutKey(member) &&
                automaticOwner(registry, old)?.workItemId === input.workItemId) {
              delete registry.automaticOwners[checkoutKey(old)];
            }
          }
          manifest.repositoryIds = [...new Set([...manifest.repositoryIds, member.repositoryId])];
          manifest.revision++;
          await writeJson(file, manifest);
          await writeJson(path.join(this.workPath(input.workItemId), 'binding.json'), metadata);
          registry.bindings[bindingKey(member)] = input.workItemId;
          await saveRegistry(registryFile, registry);
        };
        if (automatic) {
          await validateBinding(coordinator);
          await persistBinding(await resolveManifest());
        } else {
          await this.#withInteractiveManifestReservations(metadata, resolveManifest, persistBinding,
            relocatedFrom?.repositoryId);
        }
        await this.bindSession(input.sessionId, input.workItemId, member);
        if (automatic) await rememberUnattendedStart(this, metadata);
        return member;
      });
    }, registryLockOptions);
  }
  async resolve(cwd, sessionId, explicitId) {
    const session = await readJson(this.sessionPath(sessionId), { optional: true });
    let observed;
    try {
      observed = await identity(cwd, session?.repositoryId ?? 'discovery');
    } catch (error) {
      if (!await isNonRepositoryWorkspace(cwd, error) || !session?.workItemId) throw error;
      requireThat(!explicitId || explicitId === session.workItemId, 'BINDING',
        'Explicit work item disagrees with the session-bound repository');
      const metadata = await this.metadata(session.workItemId);
      const member = metadata.members.find(candidate =>
        candidate.repositoryId === session.repositoryId &&
        bindingKey(candidate) === session.bindingKey);
      requireThat(member, 'BINDING',
        'Session binding cannot resolve a repository from the non-Git workspace');
      await validateBinding(member);
      return { workItemId: session.workItemId, member, session,
        fallbackFromNonRepository: true };
    }
    const registry = await readJson(path.join(this.runtime, 'registry.json'), { optional: true });
    const candidates = new Set();
    if (explicitId) candidates.add(id(explicitId));
    if (!explicitId && session?.workItemId &&
        session.bindingKey === bindingKey(observed)) {
      candidates.add(session.workItemId);
    }
    if (registry?.bindings[bindingKey(observed)]) candidates.add(registry.bindings[bindingKey(observed)]);
    for (const file of await listJson(path.join(observed.root, '.sdlc', 'work-items'))) {
      const manifest = await readJson(await safePath(observed.root, `.sdlc/work-items/${file}`));
      if (explicitId && explicitId !== manifest.workItemId) continue;
      const binding = await readJson(path.join(this.workPath(manifest.workItemId), 'binding.json'), { optional: true });
      if (binding && !binding.members.some(member => bindingKey(member) === bindingKey(observed))) continue;
      const checkpoint = await readJson(path.join(this.workPath(manifest.workItemId), 'checkpoint.json'), { optional: true })
        .catch(error => { if (error.code === 'JSON') return null; throw error; });
      if (checkpoint?.lifecycleStatus === 'completed' && explicitId !== manifest.workItemId) continue;
      candidates.add(manifest.workItemId);
    }
    if (!candidates.size) {
      let directories = [];
      try { directories = await fs.readdir(path.join(this.runtime, 'work-items'), { withFileTypes: true }); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
      requireThat(directories.length <= 1000, 'CAPACITY', 'Discovery index is missing and work-item scan is too large; provide an explicit work-item ID');
      for (const directory of directories.filter(entry => entry.isDirectory())) {
        const binding = await readJson(path.join(this.workPath(directory.name), 'binding.json'), { optional: true });
        if (binding?.members.some(member => bindingKey(member) === bindingKey(observed))) candidates.add(binding.workItemId);
      }
    }
    requireThat(candidates.size === 1, 'BINDING', candidates.size ? 'Multiple plausible work items; select explicitly and resolve conflicting bindings' : 'No recoverable work-item binding; initialize or explicitly map the coordinator');
    const workItemId = [...candidates][0];
    const metadata = await this.metadata(workItemId);
    const member = metadata.members.find(m => bindingKey(m) === bindingKey(observed));
    requireThat(member, 'BINDING', 'Current branch/worktree has no matching member binding; old phase is not authority');
    await validateBinding(member);
    return { workItemId, member, session };
  }
  async checkCheckoutOwner(registry, member, workItemId, automatic) {
    const rootKey = checkoutKey(member);
    const branchKey = featureBranchKey(member);
    const reservations = Object.entries(registry.automaticOwners ?? {})
      .filter(([key, owner]) => key === rootKey || owner.branchKey === branchKey ||
        (typeof owner.root === 'string' && rootsOverlap(owner.root, member.root)));
    const reserved = automaticOwner(registry, member);
    if (reserved?.workItemId === workItemId) {
      requireThat(reserved.bindingKey === bindingKey(member), 'BINDING',
        'Automatic worktree branch changed; restore its original binding or use a separate worktree');
    }
    const key = bindingKey(member);
    const owners = new Set([registry.bindings[key], ...reservations.map(([, owner]) => owner.workItemId)]);
    if (automatic && !reservations.some(([, owner]) => owner.workItemId === workItemId)) {
      // Ordinary bindings are indexed only by branch. Automatic members are already indexed by root.
      const isolatedBindings = new Map(Object.values(registry.automaticOwners ?? {})
        .map(claim => [claim.bindingKey, claim.workItemId]));
      const ordinaryOwners = new Set(Object.entries(registry.bindings)
        .filter(([binding, owner]) => isolatedBindings.get(binding) !== owner)
        .map(([, owner]) => owner));
      for (const otherId of ordinaryOwners) {
        if (otherId === workItemId || owners.has(otherId)) continue;
        const other = await this.metadata(otherId);
        if (other.members.some(bound => registry.bindings[bindingKey(bound)] === otherId &&
            (rootsOverlap(bound.root, member.root) || featureBranchKey(bound) === branchKey))) owners.add(otherId);
      }
    }
    for (const owner of owners) {
      if (!owner || owner === workItemId) continue;
      const checkpoint = await readJson(path.join(this.workPath(owner), 'checkpoint.json'),
        { optional: true, limit: LIMITS.checkpoint });
      requireThat(checkpoint && validateCheckpoint(checkpoint).workItemId === owner &&
        checkpoint.lifecycleStatus === 'completed' &&
        !(await this.records(owner)).some(unresolvedOperation), 'BINDING',
      `This checkout or feature branch already has active work (${owner}); use a separate worktree and branch`);
      for (const [reservedKey, reservation] of reservations) {
        if (reservation.workItemId === owner) delete registry.automaticOwners[reservedKey];
      }
    }
  }
  async hasAutomaticOwnership(registry, members, workItemId) {
    const self = await this.reservationOwner(workItemId);
    for (const member of members) {
      if (automaticOwner(registry, member)?.workItemId === workItemId) return true;
      // A crash can leave the shared reservation durable before the home index is saved.
      if (member.linkedWorktree && (await readRepositoryReservations(member.commonDir)).some(claim =>
        sameReservationOwner(claim, self) &&
        (sameReservedCheckout(claim, member) || claim.branch === member.branch))) return true;
    }
    return false;
  }
  async hostedWorktreeInstanceRefusal(metadata, member) {
    if (!member.linkedWorktree) return;
    const self = await this.reservationOwner(metadata.workItemId);
    const claims = (await readRepositoryReservations(member.commonDir)).filter(claim =>
      sameReservationOwner(claim, self) &&
        (sameReservedCheckout(claim, member) || claim.branch === member.branch));
    if (!claims.length) {
      const registry = await readJson(path.join(this.runtime, 'registry.json'), { optional: true }) ?? emptyRegistry();
      if (automaticOwner(registry, member)?.workItemId !== metadata.workItemId) return;
    }
    const live = await repositoryPaths(member.root, true);
    const claim = claims.find(claim => claim.branch === member.branch &&
      sameNativePath(claim.root, member.root) && sameNativePath(claim.root, live.root) &&
      sameNativePath(claim.gitDir, live.gitDir) && sameNativePath(member.commonDir, live.commonDir));
    if (claim?.instanceId) {
      const instanceId = await readWorktreeInstance(live.gitDir).catch(error => {
        if (error.code !== 'BINDING') throw error;
        return null;
      });
      if (claim.instanceId === instanceId) return;
    }
    return new SdlcError('BINDING', unverifiedWorktreeInstance);
  }
  async completedRepositoryOwner(claim) {
    // Local proof only. An unknown, missing or unreadable owner is not a hand-off.
    const owner = new Store(path.dirname(path.dirname(claim.runtime)));
    if (!sameReservationRuntime(claim, owner.runtime, await owner.runtimeInstance().catch(() => null))) return false;
    const directory = owner.workPath(claim.workItemId);
    const recordsPath = path.join(directory, 'records');
    const lock = path.join(directory, '.lock');
    const checkpointFile = path.join(directory, 'checkpoint.json');
    try {
      if (!sameNativePath(await canonicalPath(recordsPath), recordsPath) ||
        await exists(lock) || await exists(owner.recoveryPath(claim.workItemId))) return false;
      const checkpoint = validateCheckpoint(await readJson(checkpointFile, { limit: LIMITS.checkpoint }));
      if (checkpoint.workItemId !== claim.workItemId || checkpoint.lifecycleStatus !== 'completed') return false;
      const records = await owner.records(claim.workItemId);
      const completion = records.filter(record => record.type === 'event' && record.effect.lifecycleStatus)
        .sort((a, b) => b.sequence - a.sequence)[0];
      const operations = new Set(records.filter(record => record.type === 'operation').map(record => record.id));
      return completion?.effect.lifecycleStatus === 'completed' && checkpoint.decisionRefs.includes(completion.id) &&
        checkpoint.operationRefs.every(ref => operations.has(ref)) && !records.some(unresolvedOperation) &&
        (await readJson(checkpointFile, { limit: LIMITS.checkpoint })).revision === checkpoint.revision &&
        !await exists(lock) && !await exists(owner.recoveryPath(claim.workItemId));
    } catch {
      return false;
    }
  }
  async requireReservationHandoff(claim, member, workItemId) {
    // Across runtimes, the same ID on the same checkout would reuse the manifest path.
    requireThat(!sameReservationOwner(claim, await this.reservationOwner(workItemId)) &&
      !(sameNativePath(claim.root, member.root) && claim.workItemId === workItemId) &&
      await this.completedRepositoryOwner(claim), 'BINDING',
    `This checkout or feature branch has active or unverifiable automatic work (${claim.workItemId}); use a separate worktree and branch, or ${reservationHelp}`);
  }
  async assertInteractiveWorktrees(metadata) {
    // Interactive admission checks existing automatic claims without taking ownership.
    for (const member of metadata.members) {
      const current = await checkoutIdentity(member.root, member.repositoryId, member.branch);
      requireThat(sameBinding(member, current), 'BINDING',
        'Repository/worktree/branch changed; explicitly bind and resume before mutation');
      for await (const claim of enclosingReservations(current)) {
        await this.requireReservationHandoff(claim, current, metadata.workItemId);
      }
      for (const claim of await readRepositoryReservations(current.commonDir)) {
        if (reservationOverlaps(claim, current)) {
          await this.requireReservationHandoff(claim, current, metadata.workItemId);
        }
      }
    }
  }
  async claimAutomaticWorktrees(registry, metadata, records, relocatedFrom = null) {
    const worktrees = [];
    for (const member of metadata.members) {
      requireThat(!worktrees.some(current => rootsOverlap(current.root, member.root)), 'BINDING',
      'Automatic repository members need non-overlapping worktrees');
      await this.checkCheckoutOwner(registry, member, metadata.workItemId, true);
      worktrees.push(await checkAutomaticTopology(metadata, member, records));
    }
    for (const member of worktrees) await assertNoEnclosingReservation(member);
    await this.runtimeInstance({ create: true });
    const self = await this.reservationOwner(metadata.workItemId);
    await withRepositoryReservationLocks(worktrees, async () => {
      const writes = [];
      const newCheckouts = [];
      const newInstances = [];
      for (const [commonDir, members] of Map.groupBy(worktrees, member => member.commonDir)) {
        const before = await readRepositoryReservations(commonDir);
        let claims = before;
        for (const member of members) {
          const indexedOwner = automaticOwner(registry, member)?.workItemId === metadata.workItemId;
          const alreadyVerified = indexedOwner &&
            before.some(claim => sameReservationOwner(claim, self) &&
              sameNativePath(claim.root, member.root) && sameNativePath(claim.gitDir, member.gitDir) &&
              claim.branch === member.branch);
          if (!alreadyVerified) newCheckouts.push(member);
          const replaced = new Set();
          const owned = [];
          for (const claim of claims) {
            if (!reservationOverlaps(claim, member)) continue;
            if (sameReservationOwner(claim, self)) {
              requireThat(sameReservedGitDirectory(claim, member), 'BINDING',
                `Automatic worktree Git directory changed; restore the original linked worktree, or ${reservationHelp}`);
              requireThat(claim.branch === member.branch, 'BINDING',
                'Automatic worktree branch changed; restore its original binding or use a separate worktree');
              owned.push(claim);
            } else {
              await this.requireReservationHandoff(claim, member, metadata.workItemId);
            }
            replaced.add(claim);
          }
          const relocating = relocatedFrom?.repositoryId === member.repositoryId;
          if (indexedOwner || relocating) {
            // The repository/branch claim survives a move, even if the stored root lags after interruption.
            requireThat((!relocating || sameNativePath(relocatedFrom.commonDir, commonDir)) &&
              owned.some(claim => before.includes(claim) && (!relocating || claim.branch === relocatedFrom.branch)),
            'BINDING', unverifiedWorktreeInstance);
          }
          const liveInstance = await readWorktreeInstance(member.gitDir);
          // A move retains the marker; Git removes it with the administrative directory.
          // A legacy or missing marker cannot establish identity for an existing owner.
          requireThat(owned.every(claim => liveInstance && claim.instanceId === liveInstance),
            'BINDING', unverifiedWorktreeInstance);
          const instanceId = liveInstance ?? newId('worktree');
          if (!liveInstance) newInstances.push([member.gitDir, instanceId]);
          claims = [...claims.filter(claim => !replaced.has(claim)), {
            root: member.root, gitDir: member.gitDir, branch: member.branch, instanceId,
            host: automaticHost, runtime: this.runtime, runtimeId: self.runtimeId, workItemId: metadata.workItemId,
          }];
        }
        if (digest(before) !== digest(claims)) {
          const state = { schemaVersion: 1, claims };
          budget(state, LIMITS.input, 'Automatic worktree reservations');
          writes.push([repositoryReservationFile(commonDir), state, before]);
        }
      }
      // The final code review compares against the merge base. Refuse now, not after the work is done.
      for (const member of newCheckouts) await requireCompleteHistory(member.root, 'Unattended mode');
      // Preflight every member before writing. A partially persisted multi-repo claim remains
      // reserved for the same owner to retry, not available to a different task.
      for (const [gitDir, instanceId] of newInstances) {
        requireThat(sameNativePath(await canonicalPath(gitDir), gitDir),
          'PATH', 'Automatic worktree instances require a canonical Git directory');
        await directReservationPath(gitDir, 'directory');
        await atomicWrite(worktreeInstanceFile(gitDir), `${instanceId}\n`);
      }
      for (const [file, state] of writes) await writeJson(file, state);
      // A nested contender either sees the published enclosing claim, or its Git checkout
      // already exists before this scan. Do not write checkout data before both checks pass.
      try {
        for (const member of newCheckouts) await assertNoNestedLinkedWorktree(member);
      } catch (error) {
        for (const [file, , before] of writes) {
          await writeJson(file, { schemaVersion: 1, claims: before });
        }
        throw error;
      }
    });
    registry.automaticOwners ??= {};
    for (const member of metadata.members) {
      registry.automaticOwners[checkoutKey(member)] = {
        workItemId: metadata.workItemId, bindingKey: bindingKey(member),
        root: member.root, branchKey: featureBranchKey(member),
      };
    }
  }
  async #withInteractiveManifestReservations(metadata, resolveManifest, write, remappedMemberId) {
    return this.#withWriteReservations(metadata, async () => {
      const members = [];
      for (const member of metadata.members) {
        // Only an explicit relocation can leave unrelated, absent secondaries unresolved.
        if (!remappedMemberId || member.repositoryId === remappedMemberId ||
            member.repositoryId === metadata.coordinatorId || await exists(member.root)) members.push(member);
      }
      return { members, files: [await resolveManifest()] };
    }, current => this.assertInteractiveWorktrees(current), ([file]) => write(file));
  }
  async withArtifactWriteReservations(metadata, records, options, resolveDestinations, write) {
    return this.#withWriteReservations(metadata, async () => ({
      members: metadata.members, files: await resolveDestinations(),
    }), (current, checkouts) => this.#assertAutomaticWorktrees(current, records, options, checkouts), write);
  }
  async #withWriteReservations(metadata, resolve, validate, write) {
    const capture = async () => {
      const { members, files } = await resolve();
      return { members, files, checkouts: await writeCheckouts(members, files) };
    };
    const before = await capture();
    const self = await this.reservationOwner(metadata.workItemId);
    return withRepositoryReservationLocks(before.checkouts, async () => {
      const current = await capture();
      requireThat(digest(current) === digest(before), 'BINDING',
        'Write destinations or bindings changed while acquiring repository reservations; retry after restoring the binding');
      await validate({ ...metadata, members: current.members }, current.checkouts);
      for (const checkout of current.checkouts) {
        const destinations = current.files.filter(file => withinNativePath(checkout.root, file));
        if (!destinations.length) continue;
        const claims = await readRepositoryReservations(checkout.commonDir);
        if (!claims.length) continue;
        const branch = await git(checkout.root, ['symbolic-ref', '-q', 'HEAD'], { optional: true });
        for (const claim of claims) {
          if (claim.branch !== branch && !sameReservedCheckout(claim, checkout) &&
              !destinations.some(file => withinNativePath(claim.root, file))) continue;
          if (sameReservationOwner(claim, self) &&
              current.members.some(member => sameNativePath(member.root, checkout.root) &&
                sameNativePath(member.commonDir, checkout.commonDir))) continue;
          await this.requireReservationHandoff(claim, checkout, metadata.workItemId);
        }
      }
      return write(current.files);
    });
  }
  async assertAutomaticWorktrees(metadata, records, options) {
    return this.#assertAutomaticWorktrees(metadata, records, options);
  }
  async #assertAutomaticWorktrees(metadata, records, { automatic = false, sessionId } = {}, lockedCheckouts) {
    const registry = await readJson(path.join(this.runtime, 'registry.json'), { optional: true }) ?? emptyRegistry();
    if (!automatic && !(sessionId && await automaticWriterSession(this, sessionId)) &&
        !await this.hasAutomaticOwnership(registry, metadata.members, metadata.workItemId)) {
      return this.assertInteractiveWorktrees(metadata);
    }
    const worktrees = [];
    for (const member of metadata.members) {
      const claim = automaticOwner(registry, member);
      requireThat(claim?.workItemId === metadata.workItemId && claim.bindingKey === bindingKey(member) &&
        claim.branchKey === featureBranchKey(member),
        'BINDING', 'Automatic writing requires an exclusive worktree binding; initialize or resume in a dedicated linked worktree');
      records ??= await this.records(metadata.workItemId);
      worktrees.push(await checkAutomaticTopology(metadata, member, records));
    }
    for (const member of worktrees) await assertNoEnclosingReservation(member);
    const self = await this.reservationOwner(metadata.workItemId);
    const verify = async () => {
      for (const member of worktrees) {
        const claims = await readRepositoryReservations(member.commonDir);
        const claim = claims.find(claim => sameReservationOwner(claim, self) &&
          sameNativePath(claim.root, member.root) && sameNativePath(claim.gitDir, member.gitDir) &&
          claim.branch === member.branch);
        requireThat(claim, 'BINDING',
        'Automatic writing requires the current repository reservation; initialize or resume in a dedicated linked worktree');
        requireThat(claim.instanceId && claim.instanceId === await readWorktreeInstance(member.gitDir),
          'BINDING', unverifiedWorktreeInstance);
      }
    };
    if (!lockedCheckouts) return withRepositoryReservationLocks(worktrees, verify);
    requireThat(worktrees.every(member => lockedCheckouts.some(checkout =>
      sameNativePath(checkout.commonDir, member.commonDir))), 'BINDING',
    'Automatic worktree binding changed while acquiring repository reservations');
    return verify();
  }
  async indexBinding(workItemId, member, sessionId) {
    return updateJson(path.join(this.runtime, 'registry.json'), emptyRegistry(), async registry => {
      const existing = registry.bindings[bindingKey(member)];
      requireThat(!existing || existing === workItemId, 'BINDING', 'Registry binding conflicts with recovered work');
      await this.checkCheckoutOwner(registry, member, workItemId, false);
      return withLock(path.join(this.workPath(workItemId), '.lock'), async () => {
        const metadata = await this.metadata(workItemId);
        if (sessionId && await automaticWriterSession(this, sessionId) ||
            await this.hasAutomaticOwnership(registry, metadata.members, workItemId)) {
          await this.claimAutomaticWorktrees(registry, metadata, await this.records(workItemId));
        } else {
          await this.assertInteractiveWorktrees(metadata);
        }
        registry.bindings[bindingKey(member)] = workItemId;
        return registry;
      }, this.lockOptions);
    }, registryLockOptions);
  }
  // A reservation outlives its session on purpose. Show each one and why it can or cannot be freed.
  async describeReservation(claim) {
    const mine = sameReservationRuntime(claim, this.runtime, await this.runtimeInstance());
    const summary = (state, releasable, nextStep) => ({
      branch: claim.branch, worktree: claim.root, workItemId: claim.workItemId,
      home: path.dirname(path.dirname(claim.runtime)), host: claim.host, thisHome: mine, state, releasable, nextStep,
    });
    const release = 'Run `sdlc worktree release` for this branch';
    const gitDir = await fs.lstat(claim.gitDir).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (!gitDir) return summary('worktree-removed', true, `${release}.`);
    if (claim.instanceId && claim.instanceId !== await readWorktreeInstance(claim.gitDir).catch(() => null)) {
      return summary('worktree-recreated', true, `${release}, then resume the work item in the new worktree.`);
    }
    if (await this.completedRepositoryOwner(claim)) return summary('completed', true, `${release}.`);
    // Another host may use the same path for its own home, so only this host can call the owner missing.
    if (claim.host === automaticHost && !await exists(new Store(path.dirname(path.dirname(claim.runtime)))
      .workPath(claim.workItemId))) return summary('owner-missing', true, `${release}.`);
    return summary('active', false, await exists(claim.root) ?
      'Resume and finish the work item from its own framework home. To give it up, remove its linked worktree with `git worktree remove`, then release this branch.' :
      'The worktree directory is missing. Run `git worktree repair` if it moved, or `git worktree prune` if it is gone, then list again.');
  }
  // `status` needs the session that ran unattended to report that mode's next action.
  async latestUnattendedSessions(workItemIds) {
    const latest = new Map();
    if (!workItemIds.size) return latest;
    for await (const { name, record } of readJsonEntries(path.join(this.runtime, 'sessions'))) {
      if (name !== `${record.sessionId}.json` || !workItemIds.has(record.workItemId)) continue;
      const recordedAt = record.autoDocReview?.generations?.filter(generation => generation.enabled).at(-1)?.recordedAt;
      if (recordedAt && recordedAt > (latest.get(record.workItemId)?.recordedAt ?? '')) {
        latest.set(record.workItemId, { sessionId: record.sessionId, recordedAt });
      }
    }
    return latest;
  }
  async listReservations(cwd) {
    const { commonDir } = await repositoryPaths(cwd);
    const reservations = [];
    const claims = await readRepositoryReservations(commonDir);
    for (const claim of claims) reservations.push(await this.describeReservation(claim));
    const registry = await readJson(path.join(this.runtime, 'registry.json'), { optional: true }) ?? emptyRegistry();
    for (const owner of Object.values(registry.automaticOwners ?? {})) {
      const binding = await readJson(path.join(this.workPath(owner.workItemId), 'binding.json'), { optional: true });
      const member = binding?.members.find(member => featureBranchKey(member) === owner.branchKey &&
        sameNativePath(member.commonDir, commonDir));
      if (!member || claims.some(claim => claim.branch === member.branch)) continue;
      reservations.push({ branch: member.branch, worktree: owner.root, workItemId: owner.workItemId,
        home: this.home, host: automaticHost, thisHome: true, state: 'reservation-missing', releasable: true,
        nextStep: 'Run `sdlc worktree release` for this branch, then resume the work item in its worktree.' });
    }
    const mine = reservations.filter(item => item.thisHome);
    const sessions = await this.latestUnattendedSessions(new Set(mine.map(item => item.workItemId)));
    for (const item of mine) item.sessionId = sessions.get(item.workItemId)?.sessionId ?? null;
    return { repository: commonDir, reservations };
  }
  async releaseReservation(input) {
    object(input, ['cwd', 'branch', 'abandon'], ['cwd', 'branch']);
    requireThat(input.abandon === undefined || typeof input.abandon === 'boolean', 'INPUT', 'abandon must be a boolean');
    text(input.branch, 'branch');
    const branch = input.branch.startsWith('refs/heads/') ? input.branch : `refs/heads/${input.branch}`;
    const { commonDir } = await repositoryPaths(input.cwd);
    const registryFile = path.join(this.runtime, 'registry.json');
    return withLock(`${registryFile}.lock`, () => withRepositoryReservationLocks([{ commonDir }], async () => {
      const registry = await readJson(registryFile, { optional: true }) ?? emptyRegistry();
      const branchKey = featureBranchKey({ commonDir, branch });
      const abandoned = [];
      if (input.abandon) {
        for (const [key, workItemId] of Object.entries(registry.bindings)) {
          const binding = await readJson(path.join(this.workPath(workItemId), 'binding.json'), { optional: true });
          if (binding?.members.some(member => bindingKey(member) === key && featureBranchKey(member) === branchKey)) {
            abandoned.push([key, workItemId]);
          }
        }
      }
      const reservation = (await this.listReservations(input.cwd)).reservations.find(item => item.branch === branch);
      requireThat(reservation || abandoned.length, 'BINDING',
        `No reservation exists for ${branch}; run \`sdlc worktree list\``);
      requireThat(!reservation || reservation.releasable, 'BINDING',
        `${branch} is reserved by active work item ${reservation?.workItemId}. ${reservation?.nextStep}`);
      const claims = await readRepositoryReservations(commonDir);
      const remaining = claims.filter(claim => claim.branch !== branch);
      if (remaining.length !== claims.length) {
        await writeJson(repositoryReservationFile(commonDir), { schemaVersion: 1, claims: remaining });
      }
      for (const [key, owner] of Object.entries(registry.automaticOwners ?? {})) {
        if (owner.branchKey === branchKey) delete registry.automaticOwners[key];
      }
      for (const [key] of abandoned) delete registry.bindings[key];
      await saveRegistry(registryFile, registry);
      return { branch, released: Boolean(reservation),
        ...(reservation ? { workItemId: reservation.workItemId, previousState: reservation.state } : {}),
        abandonedWorkItemIds: [...new Set(abandoned.map(([, workItemId]) => workItemId))] };
    }), registryLockOptions);
  }
  async invalidateSession(sessionId, reason = 'session-start', isCurrent = () => true, lockOptions = {}) {
    return updateJson(this.sessionPath(sessionId), { schemaVersion: 1, revision: 0, sessionId }, async session => await isCurrent() ? ({
      ...session, orientationGeneration: (session.orientationGeneration ?? 0) + 1,
      acknowledgedToken: null, orientationReason: text(reason, 'orientation reason'), resumeToken: null,
      ...(reason === 'sessionStart' ? {
        ...(session.autoDocReview ? {
          autoDocReview: { ...session.autoDocReview, suspended: true },
        } : {}),
      } : {}),
    }) : session, lockOptions);
  }
}
export function validateCheckpoint(value) {
  object(value, ['schemaVersion', 'revision', 'workItemId', 'lifecycleStatus', 'phase', 'manifestRef',
    'decisionRefs', 'operationRefs', 'validationCycleRef', 'blockerRefs', 'artifactGeneration', 'policyGeneration', 'activeTask']);
  requireThat(value.schemaVersion === 1 && Number.isSafeInteger(value.revision) && value.revision >= 0, 'SCHEMA', 'Invalid checkpoint schema/revision');
  id(value.workItemId); choice(value.phase, PHASES, 'phase');
  choice(value.lifecycleStatus, ['active', 'paused', 'completed'], 'lifecycle status');
  for (const key of ['decisionRefs', 'operationRefs', 'blockerRefs']) requireThat(Array.isArray(value[key]) && value[key].every(v => typeof v === 'string'), 'SCHEMA', `Invalid ${key}`);
  for (const key of ['artifactGeneration', 'policyGeneration']) requireThat(Number.isSafeInteger(value[key]) && value[key] >= 0, 'SCHEMA', `Invalid ${key}`);
  budget(value, LIMITS.checkpoint, 'Checkpoint');
  return value;
}
