import path from 'node:path';
import * as fs from 'node:fs/promises';
import { LIMITS, PHASES, budget, byteSize, canonical, choice, digest, id, newId, object,
  persistedJsonBudget, recordLimit, requireThat, safeRecord, text } from './core.mjs';
import { atomicWrite, canonicalPath, exists, immutableJson, listJson, privateDirectory, publishExclusiveJson,
  readBytes, readJson, readJsonEntries, safePath, updateJson, withLock, writeJson } from './files.mjs';
import { assertWorkItemEvent, isCreditedReceiptSource, manifestHost, requireHostOwnership, resolveHostHome,
  statOrMissing, validateCliHost, withRuntimeLease } from './hosts.mjs';
import { bindingKey, identity, sameBinding, validateBinding, validateWorktreeBinding } from './git.mjs';
import { validateManifest, validateRecord } from './schemas.mjs';
import { sameNativePath } from './platform.mjs';
import { currentTestEvidence, testCheckpoint } from './authority.mjs';
import { observeRepository, currentRepositoryObservation, verifyAdapterRepository } from './repository-observations.mjs';
import { bindCurrentRepositoryIdentities, currentArtifact, currentDeployment,
  hasCurrentExecutionProof, operationMatchesCurrentSource,
  snapshotCurrentRepositoryIdentities } from './current-evidence.mjs';
import { operationResultProof, sameResultResource } from './external-results.mjs';
import { cycleTests, flushValidationObjects } from './validation-catalog.mjs';
import { allOperationClaims, appendTestObservation, bindExecutionEvidence,
  bindOperationHistory, captureCycleResultEvents, cycleNeedsEvidenceWrite, cycleResultIds, observationAfterReset,
  prepareCycleEvidence, prepareOperationHistory, prepareValidationHistory, projectCycleEvidence,
  restoreTestReset, selectTestObservation, stageCycleEvidence, testHistory } from './validation-evidence.mjs';
import { validateExecutionSource } from './validation-evidence.mjs';
import { readValidationObject } from './validation-catalog.mjs';
import { loadDeferredPlanSync } from './plan-ownership.mjs';

export function emptyCheckpoint(workItemId, repositoryId) {
  return { schemaVersion: 1, revision: 0, workItemId, lifecycleStatus: 'active', phase: 'requirements',
    manifestRef: `${repositoryId}:.sdlc/work-items/${workItemId}.json`, decisionRefs: [], operationRefs: [],
    blockerRefs: [], validationCycleRef: null, artifactGeneration: 0, policyGeneration: 0, activeTask: 'analyze requirements' };
}
export function projectCheckpoint(checkpoint, records) {
  const next = structuredClone(checkpoint);
  const events = records.filter(record => record.type === 'event').sort((a, b) => a.sequence - b.sequence);
  next.phase = 'requirements';
  next.policyGeneration = checkpoint.policyGeneration ?? 0;
  for (const event of events) {
    if (event.effect.transition) next.phase = event.effect.transition.to;
    if (event.effect.lifecycleStatus) next.lifecycleStatus = event.effect.lifecycleStatus;
    next.policyGeneration = Math.max(next.policyGeneration, event.sequence);
  }
  if (next.phase !== checkpoint.phase || (next.phase !== 'requirements' && next.activeTask === 'analyze requirements')) {
    next.activeTask = next.phase === 'coding' ? 'implement and validate the approved design' : `maintain ${next.phase} and prepare user completion review`;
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
async function recoverResultProjections(records, clock = Date, context) {
  const changed = [];
  const existingEvidenceIds = new Set(records.filter(record =>
    record.type === 'test-evidence').map(record => record.id));
  for (const cycle of records.filter(record => record.type === 'cycle')) {
    if (cycle.assuranceInvalidated) continue;
    recoverEnvironmentSelections(cycle, records, changed);
    const invalidatedEnvironments = new Set(cycle.invalidatedEnvironments ?? []);
    let nextEvidenceSequence = Math.max(cycle.lastEvidenceSequence ?? 0,
      ...records.filter(record => record.type === 'test-evidence' &&
        record.cycleId === cycle.id)
        .map(record => record.sequence ?? 0));
    for (const operation of allOperationClaims(records).filter(record =>
      record.type === 'operation' && record.class === 'test' &&
      record.cycleId === cycle.id &&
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
      if (invalidatedEnvironments.has(test.environment)) continue;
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
  return error?.details?.exitCode === 128 && isNonRepositoryFailure(error) && await repositoryMetadataAbsent(cwd);
}
function assertManifestBinding(manifest, metadata, cliHost) {
  requireThat(manifestHost(manifest) === cliHost && manifestHost(metadata) === cliHost,
    'HOST_MISMATCH', 'Work item belongs to another CLI integration');
  requireThat(manifest.workItemId === metadata.workItemId && manifest.coordinatorId === metadata.coordinatorId &&
    manifest.workItemInstanceId === metadata.workItemInstanceId, 'BINDING',
  'Manifest identity disagrees with the local work-item binding');
}
const finalOperationStates = ['succeeded', 'failed', 'cancelled', 'not-started'];

function exactLegacyEvent(record) {
  return record.type === 'event' && record.cliHost === undefined && record.workItemInstanceId === undefined &&
    byteSize(record) === LIMITS.decision;
}
export function validateTransactionBudget(checkpoint, pending, writes, persistedRecords, legacyRestores) {
  persistedJsonBudget(checkpoint, LIMITS.checkpoint, 'Checkpoint');
  budget([...pending.values()], LIMITS.workingSet, 'Active work-item records');
  const peak = new Map(persistedRecords.map(record => [record.id, record]));
  for (const record of writes.values()) {
    if (!legacyRestores.has(record.id)) persistedJsonBudget(record, recordLimit(record), 'Active record');
    const previous = peak.get(record.id);
    if (!previous || byteSize(record) > byteSize(previous)) peak.set(record.id, record);
  }
  budget([...peak.values()], LIMITS.workingSet, 'Persisted pre-removal working set');
  requireThat(checkpoint.blockerRefs.length <= LIMITS.blockers, 'CAPACITY', 'At most 20 active blockers are allowed');
  requireThat([...pending.values()].filter(record => record.type === 'operation' &&
    !finalOperationStates.includes(record.status)).length <= LIMITS.unresolved,
  'CAPACITY', 'At most 20 unresolved operations are allowed; reconcile existing work');
}

export class Store {
  constructor(home = undefined, options = {}) {
    Object.defineProperty(this, 'cliHost', { value: validateCliHost(options.cliHost), enumerable: true });
    this.home = resolveHostHome(this.cliHost, home);
    this.runtime = path.join(this.home, 'sdlc', 'runtime');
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
  async ready({ create = true } = {}) {
    this.home = await canonicalPath(this.home);
    this.runtime = path.join(this.home, 'sdlc', 'runtime');
    await requireHostOwnership(this.home, this.cliHost);
    requireThat(sameNativePath(await canonicalPath(this.runtime), this.runtime), 'PATH', 'Runtime storage must not traverse symlinks');
    if (create) await this.withRuntimeLease({ mutate: true }, () => privateDirectory(this.runtime));
    return this;
  }
  withRuntimeLease({ mutate }, fn) {
    return withRuntimeLease(this.runtime, this.cliHost, mutate, fn);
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
      });
      await writeJson(file, {
        workItemId,
        required: true,
        forceNewCycle: obligations.some(obligation => obligation.forceNewCycle),
        obligations,
      });
      return token;
    });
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
    });
  }
  async beginRecovery(workItemId) {
    const token = newId('recovery');
    await withLock(path.join(this.workPath(workItemId), '.lock'), async () => {
      await writeJson(this.recoveryPath(workItemId), { workItemId, required: true, token });
    });
    return token;
  }
  async completeRecovery(workItemId, token) {
    await withLock(path.join(this.workPath(workItemId), '.lock'), async () => {
      requireThat(await exists(path.join(this.workPath(workItemId), 'checkpoint.json')),
        'RECOVERY', 'Cannot complete recovery without a persisted checkpoint');
      const marker = await readJson(this.recoveryPath(workItemId), { optional: true });
      requireThat(marker?.token === token, 'RECOVERY',
        'A newer recovery attempt superseded this completion; retain the mutation barrier');
      await fs.rm(this.recoveryPath(workItemId), { force: true });
    });
  }
  async records(workItemId) {
    return this._readRecords(workItemId, await this.metadata(workItemId));
  }
  async _readRecords(workItemId, metadata) {
    const directory = path.join(this.workPath(workItemId), 'records');
    const records = [];
    for await (const { record } of readJsonEntries(directory, { limit: LIMITS.workingSet })) {
      validateRecord(record);
      budget(record, recordLimit(record), 'Active record');
      requireThat(record.workItemId === workItemId && typeof record.type === 'string', 'SCHEMA', 'Record identity/type is invalid');
      if (record.type === 'event') assertWorkItemEvent(record, metadata);
      records.push(record);
    }
    budget(records, LIMITS.workingSet, 'Active work-item records');
    return records;
  }
  async metadata(workItemId) {
    const metadata = await readJson(path.join(this.workPath(workItemId), 'binding.json'), { limit: LIMITS.checkpoint });
    object(metadata, ['schemaVersion', 'revision', 'workItemId', 'coordinatorId', 'members', 'host', 'workItemInstanceId'],
      ['schemaVersion', 'workItemId', 'coordinatorId', 'members']);
    requireThat(metadata.workItemId === workItemId && metadata.schemaVersion === 1, 'SCHEMA', 'Invalid work-item binding');
    if (metadata.host !== undefined) validateCliHost(metadata.host);
    if (metadata.workItemInstanceId !== undefined) id(metadata.workItemInstanceId, 'work-item instance ID');
    requireThat(manifestHost(metadata) === this.cliHost, 'HOST_MISMATCH', 'Work item belongs to another CLI integration');
    requireThat(this.cliHost !== 'claude' || metadata.workItemInstanceId, 'BINDING', 'Claude work-item binding has no instance ID');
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
    assertManifestBinding(manifest, metadata, this.cliHost);
    return { manifest, file, metadata, coordinator };
  }
  async load(workItemId, { recoverCheckpoint = false } = {}) {
    const { manifest, metadata } = await this.manifest(workItemId);
    const records = await this._readRecords(workItemId, metadata);
    const historical = await prepareValidationHistory(this, workItemId, records, metadata);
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
    const identities = await snapshotCurrentRepositoryIdentities(metadata,
      hostedRepositoryIds);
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
    const recoveredRecordIds = await recoverResultProjections(records, this.clock, context);
    for (const cycle of records.filter(record => record.type === 'cycle')) {
      if (cycleNeedsEvidenceWrite(cycle) && !recoveredRecordIds.includes(cycle.id)) recoveredRecordIds.push(cycle.id);
    }
    const checkpoint = projectCheckpoint(saved ?? emptyCheckpoint(workItemId, metadata.coordinatorId), records);
    await loadDeferredPlanSync(this, workItemId, cycles.get(checkpoint.validationCycleRef));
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
    return { checkpoint, savedCheckpoint: saved, records, manifest, metadata, checkpointMissing: !saved,
      recoveryRequired, recoveredRecordIds, assurancePending,
      assuranceMarker, repositoryIdentities: identities, operationHistory,
      validationObjects, archivedTestEvidence: historical.evidence };
  }
  async transaction(workItemId, action, { expectedRevision, recoverCheckpoint = false,
    allowRecoveryRequired = false, skipUnchanged = false, allowNoLedgerCommit = false } = {}) {
    return this.withRuntimeLease({ mutate: true }, () => withLock(path.join(this.workPath(workItemId), '.lock'), () =>
      this._transactionLocked(workItemId, action, {
        expectedRevision,
        recoverCheckpoint,
        allowRecoveryRequired,
        skipUnchanged,
        allowNoLedgerCommit,
      })));
  }
  async withWorkItemLocks(workItemIds, action) {
    const ids = [...new Set(workItemIds.map(workItemId => id(workItemId)))]
      .sort();
    const acquire = index => index === ids.length ?
      action({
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
      }) :
      withLock(path.join(this.workPath(ids[index]), '.lock'), () =>
        acquire(index + 1));
    return this.withRuntimeLease({ mutate: true }, () => acquire(0));
  }
  async _preflightTransaction(workItemId, {
    expectedRevision,
    recoverCheckpoint = false,
    allowRecoveryRequired = false,
  } = {}) {
    const state = await this.load(workItemId, { recoverCheckpoint });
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
    allowNoLedgerCommit = false,
  } = {}) {
      const state = await this.load(workItemId, { recoverCheckpoint });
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
      const legacyRestores = new Set(), callbacks = [];
      const aborted = Symbol('abort ledger commit');
      const preflight = async (records, changed, removed, objectsStaged) => {
        const persisted = await this._readRecords(workItemId, state.metadata);
        const previous = new Map(persisted.map(record => [record.id, record]));
        const projected = projectCheckpoint(tx.checkpoint, [...records.values()]);
        for (const [recordId, record] of changed) {
          const before = previous.get(recordId);
          if (before && (skipUnchanged || record.type === 'event') && digest(before) === digest(record)) changed.delete(recordId);
        }
        if (skipUnchanged && !changed.size && !removed.size && !objectsStaged &&
            state.savedCheckpoint && digest(state.savedCheckpoint) === digest(projected)) return null;
        projected.revision = state.checkpoint.revision + 1;
        validateTransactionBudget(projected, records, changed, persisted, legacyRestores);
        return projected;
      };
      const tx = {
        ...state,
        storeClock: this.clock,
        get: recordId => pending.get(recordId),
        all: () => bindOperationHistory(bindCurrentRepositoryIdentities([...pending.values()],
          state.repositoryIdentities), state.operationHistory, state.archivedTestEvidence),
        put: record => {
          id(record.id);
          validateRecord(record);
          safeRecord(record, recordLimit(record));
          if (record.type === 'event') assertWorkItemEvent(record, state.metadata);
          requireThat(record.workItemId === workItemId, 'BINDING', 'Record belongs to another work item');
          pending.set(record.id, record); writes.set(record.id, record); removals.delete(record.id);
        },
        remove: recordId => { pending.delete(recordId); writes.delete(recordId); removals.add(recordId); },
        restoreLegacyEvent: record => {
          requireThat(record.type === 'event' && state.recoveryRequired &&
            (allowRecoveryRequired || recoverCheckpoint), 'RECOVERY', 'Only recovery may restore historical events');
          tx.put(record);
          if (exactLegacyEvent(record)) legacyRestores.add(record.id);
        },
        afterCommit: callback => callbacks.push(callback),
        abortLedgerCommit: value => {
          requireThat(allowNoLedgerCommit, 'RECOVERY', 'This transaction cannot defer ledger persistence');
          return { [aborted]: true, value };
        },
        canCommitWith: async (candidateWrites = [], candidateRemovals = []) => {
          const next = new Map(pending), changed = new Map(writes), removed = new Set(removals);
          for (const record of candidateWrites) {
            validateRecord(record);
            next.set(record.id, record);
            changed.set(record.id, record);
            removed.delete(record.id);
          }
          for (const recordId of candidateRemovals) {
            next.delete(recordId);
            changed.delete(recordId);
            removed.add(recordId);
          }
          let objectsStaged = tx.validationObjects.size > 0;
          try {
            for (const record of next.values()) {
              if (record.type !== 'cycle') continue;
              const projected = projectCycleEvidence(record, pending.get(record.id) ?? record);
              if (projected.cycle !== record) {
                next.set(record.id, projected.cycle);
                changed.set(record.id, projected.cycle);
                objectsStaged ||= projected.objects.size > 0;
              }
            }
            await preflight(next, changed, removed, objectsStaged);
            return true;
          } catch (error) { if (error.code !== 'CAPACITY') throw error; return false; }
        },
      };
      const result = await action(tx);
      if (result?.[aborted]) return result.value;
      for (const cycle of tx.all().filter(record => record.type === 'cycle')) stageCycleEvidence(tx, cycle);
      const projected = await preflight(pending, writes, removals, tx.validationObjects.size > 0);
      if (!projected) {
        for (const callback of callbacks) await callback();
        return result ?? state.savedCheckpoint;
      }
      // The effective event is the transaction's commit record. Its projection can always be rebuilt.
      await flushValidationObjects(this, workItemId, tx);
      const writeOrder = record => record.type === 'event' ? 2 : record.type === 'cycle' ? 1 : 0;
      const ordered = [...writes.values()].sort((a, b) => writeOrder(a) - writeOrder(b));
      for (const record of ordered) {
        const file = this.recordPath(workItemId, record.id);
        if (record.type === 'event') await immutableJson(file, record,
          { limit: recordLimit(record), trailingNewline: !legacyRestores.has(record.id) });
        else await writeJson(file, record, { limit: recordLimit(record) });
        await this.fault(`record:${record.type}`);
      }
      await writeJson(path.join(this.workPath(workItemId), 'checkpoint.json'), projected, { limit: LIMITS.checkpoint });
      await this.fault('checkpoint');
      const removalOrder = orderRecordRemovals(state.records, removals);
      for (const recordId of removalOrder) {
        const record = state.records.find(item => item.id === recordId);
        await fs.rm(this.recordPath(workItemId, recordId), { force: true });
        await this.fault(`remove:${record?.type ?? 'record'}:${record?.kind ?? ''}`);
      }
      for (const callback of callbacks) await callback();
      return result ?? projected;
  }
  async init(input) {
    object(input, ['workItemId', 'repositoryId', 'cwd', 'sessionId', 'adopt', 'historyStartsAt', 'receiptId'], ['repositoryId', 'cwd', 'sessionId']);
    await this.ready({ create: false });
    return this.withRuntimeLease({ mutate: true }, () => this._init(input));
  }
  async hasLocalWorkItemState(workItemId) {
    const directory = this.workPath(workItemId);
    for (const file of ['binding.json', 'checkpoint.json', 'recovery-required.json']) {
      if (await exists(path.join(directory, file))) return true;
    }
    for (const name of ['records', 'evidence']) {
      if ((await listJson(path.join(directory, name))).length) return true;
    }
    return false;
  }
  async _init(input) {
    const workItemId = input.workItemId ? id(input.workItemId) : newId('wi');
    const member = await identity(input.cwd, input.repositoryId);
    const sessionId = id(input.sessionId);
    const session = await readJson(this.sessionPath(sessionId), { optional: true });
    const receiptId = input.receiptId ?? session?.lastReceiptId;
    requireThat(receiptId, 'PROVENANCE', 'Initialization requires a captured development request in this session');
    const receipt = await readJson(path.join(this.runtime, 'sessions', sessionId, 'receipts', `${id(receiptId)}.json`));
    requireThat(receipt.sessionId === sessionId && isCreditedReceiptSource(this.cliHost, receipt.source) &&
      (this.cliHost !== 'claude' || receipt.captureProvenance === 'supported-input-hook'),
    'PROVENANCE', 'Initialization request provenance is unavailable');
    if (input.historyStartsAt) requireThat(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(input.historyStartsAt), 'INPUT', 'Adoption boundary must be a full commit ID');
    const registryFile = path.join(this.runtime, 'registry.json');
    return withLock(`${registryFile}.lock`, async () => {
      const registry = await readJson(registryFile, { optional: true }) ?? { schemaVersion: 1, revision: 0, bindings: {} };
      const key = bindingKey(member);
      const directory = this.workPath(workItemId);
      try {
        return await withLock(path.join(directory, '.lock'), async () => {
          const manifestPath = `.sdlc/work-items/${workItemId}.json`;
          const manifestFile = path.join(member.root, manifestPath);
          requireThat(sameNativePath(await safePath(member.root, manifestPath), manifestFile), 'PATH', 'Manifest locator must not traverse symlinks');
          const previous = await readJson(manifestFile, { optional: true, limit: LIMITS.checkpoint });
          const bindingFile = path.join(directory, 'binding.json');
          const checkpointFile = path.join(directory, 'checkpoint.json');
          const intentFile = path.join(directory, 'init-intent.json');
          const intent = await readJson(intentFile, { optional: true, limit: LIMITS.record });
          if (intent) {
            object(intent, ['schemaVersion', 'workItemId', 'workItemInstanceId', 'host', 'coordinatorId', 'coordinatorRoot',
              'bindingKey', 'manifestDigest', 'sessionId', 'receiptId']);
            requireThat(intent.schemaVersion === 1 && intent.workItemId === workItemId && intent.host === this.cliHost &&
              typeof intent.coordinatorRoot === 'string' && path.isAbsolute(intent.coordinatorRoot),
            'RECOVERY', 'Interrupted initialization identity cannot be verified');
          }
          const oldBinding = await this.metadata(workItemId).catch(error => {
            if (error.code !== 'ENOENT') throw error;
            return null;
          });
          const saved = await readJson(checkpointFile, { optional: true, limit: LIMITS.checkpoint });
          if (previous) {
            requireThat(manifestHost(previous) === this.cliHost, 'HOST_MISMATCH', 'Work item locator belongs to another CLI integration');
            validateManifest(previous);
            requireThat(previous.workItemId === workItemId && previous.coordinatorId === member.repositoryId, 'BINDING', 'Existing manifest conflicts');
          } else {
            requireThat(!oldBinding && !await this.hasLocalWorkItemState(workItemId), 'RECOVERY',
              'Existing local work item is missing its repository manifest locator; restore it or initialize a new ID');
          }
          const priorRegistryId = registry.bindings[key];
          if (priorRegistryId && priorRegistryId !== workItemId) {
            const previousWork = await this.load(priorRegistryId);
            requireThat(previousWork.checkpoint.lifecycleStatus === 'completed' &&
              !previousWork.records.some(r => r.type === 'operation' && !finalOperationStates.includes(r.status)),
            'BINDING', 'This checkout already has active work; use a separate worktree or explicitly complete/handoff it');
          }
          const bindingBase = { schemaVersion: 1, revision: 0, workItemId,
            coordinatorId: member.repositoryId, members: [member] };
          const bindingFor = manifest => ({ ...bindingBase,
            ...(manifest.host === undefined ? {} : { host: manifest.host }),
            ...(manifest.workItemInstanceId === undefined ? {} : { workItemInstanceId: manifest.workItemInstanceId }),
          });
          const finalize = async (manifest, { completedBinding = oldBinding, completedCheckpoint = saved } = {}) => {
            if (!completedBinding) {
              await writeJson(bindingFile, bindingFor(manifest), { limit: LIMITS.checkpoint });
              await this.fault('init:binding');
            }
            if (!completedCheckpoint) {
              await writeJson(checkpointFile, emptyCheckpoint(workItemId, member.repositoryId), { limit: LIMITS.checkpoint });
              await this.fault('init:checkpoint');
            }
            if (priorRegistryId !== workItemId) {
              const next = { ...registry, bindings: { ...registry.bindings, [key]: workItemId }, revision: registry.revision + 1 };
              await writeJson(registryFile, next);
              await this.fault('init:registry');
            }
            await this.bindSession(sessionId, workItemId, member);
          };
          if (previous) {
            if (oldBinding) {
              assertManifestBinding(previous, oldBinding, this.cliHost);
              const coordinator = oldBinding.members.find(item => item.repositoryId === oldBinding.coordinatorId);
              requireThat(coordinator && sameBinding(coordinator, member), 'BINDING', 'Work item already bound elsewhere; use member mapping');
            }
            if (intent) {
              requireThat(intent.workItemInstanceId === previous.workItemInstanceId &&
                intent.coordinatorId === member.repositoryId && sameNativePath(intent.coordinatorRoot, member.root) &&
                intent.bindingKey === key && intent.manifestDigest === digest(previous) && intent.sessionId === sessionId &&
                intent.receiptId === receipt.id, 'BINDING', 'Interrupted initialization does not match this checkout and verified receipt');
            } else if (!oldBinding) {
              requireThat(this.cliHost === 'copilot' && previous.host === undefined &&
                previous.workItemInstanceId === undefined && priorRegistryId === workItemId &&
                saved?.workItemId === workItemId && saved.manifestRef === emptyCheckpoint(workItemId, member.repositoryId).manifestRef,
              'BINDING', 'No verified local binding for the shared manifest');
              validateCheckpoint(saved);
              await validateBinding(member);
              await this._readRecords(workItemId, bindingBase);
            } else if (!saved) {
              await writeJson(this.recoveryPath(workItemId), { workItemId, required: true });
              requireThat(false, 'RECOVERY', 'Existing work item is missing its checkpoint; run sdlc resume instead of reinitializing');
            }
            if (saved) {
              validateCheckpoint(saved);
              requireThat(saved.workItemId === workItemId &&
                saved.manifestRef === emptyCheckpoint(workItemId, member.repositoryId).manifestRef, 'BINDING', 'Saved checkpoint differs from the work-item binding');
            }
            await finalize(previous);
            if (intent) await fs.unlink(intentFile);
          } else {
            if (intent) {
              if (!sameNativePath(intent.coordinatorRoot, member.root)) {
                const target = await statOrMissing(intent.coordinatorRoot);
                requireThat(target?.isDirectory() && !target.isSymbolicLink() &&
                  sameNativePath(await canonicalPath(intent.coordinatorRoot), intent.coordinatorRoot) &&
                  !await exists(await safePath(intent.coordinatorRoot, manifestPath)), 'RECOVERY',
                'An interrupted initialization targeted another checkout; recover its locator before initializing elsewhere');
              }
              await fs.unlink(intentFile);
            }
            const manifest = { schemaVersion: 1, revision: 0, workItemId, coordinatorId: member.repositoryId,
              repositoryIds: [member.repositoryId], artifacts: [], historyStartsAt: input.adopt ? (input.historyStartsAt ?? member.head) : null,
              host: this.cliHost, workItemInstanceId: newId('inst') };
            await writeJson(intentFile, { schemaVersion: 1, workItemId, workItemInstanceId: manifest.workItemInstanceId,
              host: this.cliHost, coordinatorId: member.repositoryId, coordinatorRoot: member.root, bindingKey: key,
              manifestDigest: digest(manifest), sessionId, receiptId: receipt.id }, { limit: LIMITS.record });
            await this.fault('init:intent');
            try { await publishExclusiveJson(manifestFile, manifest, LIMITS.checkpoint); }
            catch (error) {
              if (error.code !== 'EEXIST') throw error;
              const winner = await readJson(manifestFile, { limit: LIMITS.checkpoint });
              await fs.unlink(intentFile);
              requireThat(manifestHost(winner) === this.cliHost, 'HOST_MISMATCH', 'Another CLI reserved the work item');
              requireThat(false, 'BINDING', 'Another home reserved the work item');
            }
            await this.fault('init:manifest');
            try { await finalize(manifest); }
            catch (error) {
              try {
                const currentRegistry = await readJson(registryFile, { optional: true });
                if (currentRegistry?.bindings[key] !== workItemId) {
                  await fs.rm(bindingFile, { force: true });
                  await fs.rm(checkpointFile, { force: true });
                  const current = await readJson(manifestFile, { optional: true, limit: LIMITS.checkpoint });
                  if (current && digest(current) === digest(manifest)) await fs.unlink(manifestFile);
                  if (!await exists(manifestFile)) await fs.unlink(intentFile);
                }
              } catch { /* Keep the durable intent when publication or rollback is uncertain. */ }
              throw error;
            }
            await fs.unlink(intentFile);
          }
          return { workItemId, phase: 'requirements', adopted: Boolean(input.adopt), binding: member,
            warning: input.adopt ? 'Adoption imports identity, not historical approval or Coding authority.' : undefined };
        });
      } finally {
        try { await fs.rmdir(directory); }
        catch (error) { if (!['ENOENT', 'ENOTEMPTY', 'EEXIST', 'EBUSY', 'EPERM'].includes(error.code)) throw error; }
      }
    });
  }
  async bindSession(sessionId, workItemId, member) {
    return updateJson(this.sessionPath(sessionId), { schemaVersion: 1, revision: 0, sessionId }, session => ({
      ...session, workItemId, repositoryId: member.repositoryId, bindingKey: bindingKey(member),
      orientationGeneration: (session.orientationGeneration ?? 0) + 1, acknowledgedToken: null, pendingDecisionId: null,
    }));
  }
  async bindMember(input) {
    return this.withRuntimeLease({ mutate: true }, () => this._bindMember(input));
  }
  async _bindMember(input) {
    object(input, ['workItemId', 'repositoryId', 'cwd', 'sessionId', 'replace'], ['workItemId', 'repositoryId', 'cwd', 'sessionId']);
    const member = await identity(input.cwd, input.repositoryId);
    const registryFile = path.join(this.runtime, 'registry.json');
    return withLock(`${registryFile}.lock`, async () => {
      const registry = await readJson(registryFile, { optional: true }) ?? { schemaVersion: 1, revision: 0, bindings: {} };
      requireThat(!registry.bindings[bindingKey(member)] || registry.bindings[bindingKey(member)] === input.workItemId, 'BINDING', 'Member checkout belongs to other active work');
      return withLock(path.join(this.workPath(input.workItemId), '.lock'), async () => {
        const metadata = await this.metadata(input.workItemId);
        const old = metadata.members.find(m => m.repositoryId === member.repositoryId);
        if (old && !sameBinding(old, member)) {
          requireThat(input.replace === true, 'BINDING', 'Relocation or branch change requires explicit replace mapping');
          const records = await this.records(input.workItemId);
          requireThat(!records.some(r => r.type === 'operation' && !['succeeded', 'failed', 'cancelled', 'not-started'].includes(r.status)),
            'UNCERTAIN', 'Settle or hand off outstanding operations before rebinding');
          requireThat(old.branch === member.branch, 'BINDING', 'A different branch must not inherit phase authority; create a distinct work item');
          delete registry.bindings[bindingKey(old)];
        }
        const coordinator = metadata.members.find(m => m.repositoryId === metadata.coordinatorId);
        const nextCoordinator = coordinator.repositoryId === member.repositoryId ? member : coordinator;
        await validateBinding(nextCoordinator);
        const file = await safePath(nextCoordinator.root, `.sdlc/work-items/${input.workItemId}.json`);
        const manifest = validateManifest(await readJson(file, { limit: LIMITS.checkpoint }));
        assertManifestBinding(manifest, metadata, this.cliHost);
        metadata.members = [...metadata.members.filter(m => m.repositoryId !== member.repositoryId), member];
        metadata.revision++;
        manifest.repositoryIds = [...new Set([...manifest.repositoryIds, member.repositoryId])];
        manifest.revision++;
        persistedJsonBudget(metadata, LIMITS.checkpoint, 'Binding');
        await writeJson(file, manifest, { limit: LIMITS.checkpoint });
        await writeJson(path.join(this.workPath(input.workItemId), 'binding.json'), metadata, { limit: LIMITS.checkpoint });
        registry.bindings[bindingKey(member)] = input.workItemId;
        registry.revision++;
        await writeJson(registryFile, registry);
        await this.bindSession(input.sessionId, input.workItemId, member);
        return member;
      });
    });
  }
  async resolve(cwd, sessionId, explicitId) {
    return this.withRuntimeLease({ mutate: false }, () => this._resolve(cwd, sessionId, explicitId));
  }
  async requireKnownWorkItem(workItemId, cwd) {
    try { return await this.metadata(workItemId); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (cwd) {
      let observed;
      try { observed = await identity(cwd, 'discovery'); }
      catch (error) { if (!await isNonRepositoryWorkspace(cwd, error)) throw error; }
      if (observed) {
        const locator = await readJson(await safePath(observed.root, `.sdlc/work-items/${id(workItemId)}.json`),
          { optional: true, limit: LIMITS.checkpoint });
        requireThat(!locator || manifestHost(locator) === this.cliHost, 'HOST_MISMATCH',
          'Work item locator belongs to another CLI integration');
      }
    }
    requireThat(false, 'BINDING', 'Unknown work item: no verified local binding');
  }
  async _resolve(cwd, sessionId, explicitId) {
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
    if (explicitId) {
      const metadata = await this.requireKnownWorkItem(explicitId, observed.root);
      const member = metadata.members.find(candidate => bindingKey(candidate) === bindingKey(observed));
      requireThat(member, 'BINDING', 'Current branch/worktree has no matching member binding; old phase is not authority');
      await validateBinding(member);
      await this.manifest(explicitId);
      return { workItemId: explicitId, member, session };
    }
    const registry = await readJson(path.join(this.runtime, 'registry.json'), { optional: true });
    const candidates = new Set();
    if (session?.workItemId &&
        session.bindingKey === bindingKey(observed)) {
      candidates.add(session.workItemId);
    }
    if (registry?.bindings[bindingKey(observed)]) candidates.add(registry.bindings[bindingKey(observed)]);
    if (!candidates.size) {
      for (const file of await listJson(path.join(observed.root, '.sdlc', 'work-items'))) {
        const manifest = await readJson(await safePath(observed.root, `.sdlc/work-items/${file}`),
          { limit: LIMITS.checkpoint });
        if (manifestHost(manifest) !== this.cliHost || file !== `${id(manifest.workItemId)}.json` ||
          !await this.hasLocalWorkItemState(manifest.workItemId)) continue;
        const binding = await readJson(path.join(this.workPath(manifest.workItemId), 'binding.json'), { optional: true });
        if (binding && (manifestHost(binding) !== this.cliHost ||
          binding.workItemInstanceId !== manifest.workItemInstanceId ||
          !binding.members.some(member => bindingKey(member) === bindingKey(observed)))) continue;
        const checkpoint = await readJson(path.join(this.workPath(manifest.workItemId), 'checkpoint.json'), { optional: true })
          .catch(error => { if (error.code === 'JSON') return null; throw error; });
        if (checkpoint?.lifecycleStatus !== 'completed') candidates.add(manifest.workItemId);
      }
      if (!candidates.size) {
        let directories = [];
        try { directories = await fs.readdir(path.join(this.runtime, 'work-items'), { withFileTypes: true }); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
        requireThat(directories.length <= 1000, 'CAPACITY', 'Discovery index is missing and work-item scan is too large; provide an explicit work-item ID');
        for (const directory of directories.filter(entry => entry.isDirectory())) {
          const binding = await readJson(path.join(this.workPath(directory.name), 'binding.json'), { optional: true });
          if (binding && manifestHost(binding) === this.cliHost &&
              binding.members.some(member => bindingKey(member) === bindingKey(observed))) candidates.add(binding.workItemId);
        }
      }
    }
    requireThat(candidates.size === 1, 'BINDING', candidates.size ? 'Multiple plausible work items; select explicitly and resolve conflicting bindings' : 'No recoverable work-item binding; initialize or explicitly map the coordinator');
    const workItemId = [...candidates][0];
    const metadata = await this.requireKnownWorkItem(workItemId);
    const member = metadata.members.find(m => bindingKey(m) === bindingKey(observed));
    requireThat(member, 'BINDING', 'Current branch/worktree has no matching member binding; old phase is not authority');
    await validateBinding(member);
    await this.manifest(workItemId);
    return { workItemId, member, session };
  }
  async indexBinding(workItemId, member) {
    return updateJson(path.join(this.runtime, 'registry.json'), { schemaVersion: 1, revision: 0, bindings: {} }, registry => {
      const existing = registry.bindings[bindingKey(member)];
      requireThat(!existing || existing === workItemId, 'BINDING', 'Registry binding conflicts with recovered work');
      registry.bindings[bindingKey(member)] = workItemId;
      return registry;
    });
  }
  async invalidateSession(sessionId, reason = 'session-start') {
    return updateJson(this.sessionPath(sessionId), { schemaVersion: 1, revision: 0, sessionId }, session => ({
      ...session, orientationGeneration: (session.orientationGeneration ?? 0) + 1,
      acknowledgedToken: null, orientationReason: text(reason, 'orientation reason'), resumeToken: null,
    }));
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
