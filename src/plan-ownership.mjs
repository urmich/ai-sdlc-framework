import path from 'node:path';
import * as fs from 'node:fs/promises';
import { LIMITS, choice, digest, id, newId, now, object, persistedJsonBudget, requireThat, text, timestamp } from './core.mjs';
import { atomicWrite, canonicalPath, destinationIdentity, listJson, publishExclusiveJson, readBytes,
  readJson, safePath, withLock, within, writeJson } from './files.mjs';
import { git, validateBinding } from './git.mjs';
import { isNonRepositoryWorkspace } from './store.mjs';
import { eventMatchesBinding, validateCliHost } from './hosts.mjs';
import { activeEvents, currentCycle, permissionMatches } from './authority.mjs';
import { artifactDocumentId, artifactLocator, artifactRepositoryId, livePlanStatuses, renderTestPlan, resolveTestSpecification,
  validateRenderedTestPlanBudget } from './artifacts.mjs';
import { verifyEvent } from './decisions.mjs';
import { candidateContentDigest, liveCandidateSnapshot } from './validation.mjs';
import { requireCatalogSpecification } from './validation-catalog.mjs';

const RECLAIM = 'reclaim-owner';
const EXTERNAL = 'sync-non-git-external';
const OWNERSHIP = 'test-plan-ownership';
const HASH = /^[a-f0-9]{64}$/u;
const actions = [RECLAIM, EXTERNAL];
const targetKinds = ['git', 'external-file'];
const codes = ['TEST_PLAN_OWNERSHIP_CONFLICT', 'NON_GIT_EXTERNAL_SYNC_REQUIRED', 'INTERRUPTED_OWNERSHIP_MUTATION'];
const chainFields = ['supersedesInterruptedDecisionId', 'supersededInterruptedDecisionIds'];
const markerFields = ['schemaVersion', 'decisionId', 'workItemId', 'workItemInstanceId', 'cliHost', 'action', 'mutationState',
  'effectDigest', 'repositoryId', 'artifactId', 'canonicalPathDigest', 'authorizationId', 'targetKind', 'nextClaimId',
  'locatorId', 'expectedBindingDigest', 'cycleId', 'expectedOriginalDigest', 'intendedContentDigest',
  'stagedObjectDigest', 'stagedByteLength', 'supersedesInterruptedDecisionId', 'supersededChain',
  'admittedReceiptId', 'admittedReceiptDigest', 'admittedPolicyGeneration', 'admittedSequence', 'admittedAt'];
const deferred = new WeakMap();
const keyOf = (field, label) => requireThat(typeof field === 'string' && HASH.test(field), 'INPUT', `Invalid ${label} digest`);
const chainOf = effect => effect.supersededInterruptedDecisionIds ?? [];

function validateChain(head, chain = []) {
  requireThat(Array.isArray(chain) && chain.length <= 8 && new Set(chain).size === chain.length &&
    head === chain[0], 'RECOVERY', 'Invalid interrupted ownership decision ancestry');
  for (const ancestor of chain) id(ancestor, 'interrupted ownership decision ID');
}

export function validateOwnershipEffect(effect, cliHost) {
  choice(effect.action, actions, 'Test Plan ownership action');
  const shared = ['action', 'canonicalPathDigest', 'repositoryId', 'artifactId'];
  const specific = effect.action === RECLAIM ? ['expectedClaimId', 'expectedOwnerDigest', 'nextClaimId', 'newOwner'] :
    ['syncNonce', 'expectedBindingDigest', 'authorizationId', 'cycleId', 'candidateDigest',
      'testSpecDigest', 'lastEvidenceSequence', 'expectedOriginalDigest', 'intendedContentDigest'];
  object(effect, [...shared, ...specific, ...chainFields], [...shared, ...specific]);
  keyOf(effect.canonicalPathDigest, 'canonical Test Plan path');
  id(effect.repositoryId); id(effect.artifactId);
  validateChain(effect.supersedesInterruptedDecisionId, effect.supersededInterruptedDecisionIds);
  if (effect.action === RECLAIM) {
    for (const key of ['expectedClaimId', 'nextClaimId']) id(effect[key], key);
    keyOf(effect.expectedOwnerDigest, 'previous owner');
    object(effect.newOwner, ['workItemId', 'workItemInstanceId', 'host', 'artifactId'], ['workItemId', 'host', 'artifactId']);
    requireThat(effect.newOwner.host === cliHost && effect.newOwner.artifactId === effect.artifactId,
      'HOST_MISMATCH', 'Replacement Test Plan owner must match its decision host and artifact');
    id(effect.newOwner.workItemId);
    if (effect.newOwner.workItemInstanceId !== undefined) id(effect.newOwner.workItemInstanceId);
  } else {
    requireThat(cliHost === 'claude', 'HOST_MISMATCH', 'Explicit non-Git synchronization is a Claude Code decision');
    for (const key of ['syncNonce', 'authorizationId', 'cycleId']) id(effect[key], key);
    for (const key of ['expectedBindingDigest', 'candidateDigest', 'testSpecDigest', 'expectedOriginalDigest', 'intendedContentDigest']) keyOf(effect[key], key);
    requireThat(Number.isSafeInteger(effect.lastEvidenceSequence) && effect.lastEvidenceSequence >= 0,
      'INPUT', 'Invalid Test Plan evidence sequence');
  }
  return effect;
}

export async function planDestination(file) {
  const dest = await destinationIdentity(file);
  try {
    const gitDir = await canonicalPath(await git(dest.existingDir, ['rev-parse', '--absolute-git-dir'],
      { stripRepoRedirection: true }));
    requireThat(!within(gitDir, dest.canonicalPath), 'PATH', 'Test Plans cannot target Git metadata');
    const claim = await safePath(gitDir, `ai-sdlc/test-plan-owners/${dest.keyDigest}.json`);
    return { ...dest, gitDir, claim, lock: claim.replace(/\.json$/u, '.lock') };
  } catch (error) {
    if (!await isNonRepositoryWorkspace(dest.existingDir, error)) throw error;
    return { ...dest, gitDir: null, lock: path.join(path.dirname(dest.canonicalPath), `.ai-sdlc-${dest.keyDigest.slice(0, 16)}.lock`) };
  }
}
export async function withPlanDestinationLock(dest, action) {
  return withLock(dest.lock, async () => {
    const resolved = await planDestination(dest.canonicalPath);
    requireThat(resolved.keyDigest === dest.keyDigest && resolved.gitDir === dest.gitDir, 'STALE',
      'Test Plan destination or physical Git ownership domain changed');
    return action(resolved);
  });
}
export async function readPlanClaim(dest) {
  if (!dest.claim) return null;
  const claim = await readJson(dest.claim, { limit: LIMITS.checkpoint, optional: true });
  if (!claim) return null;
  const fields = ['schemaVersion', 'owner', 'claimId', 'canonicalPath', 'workItemId', 'workItemInstanceId',
    'host', 'coordinatorRepositoryId', 'artifactId'];
  object(claim, fields, fields.filter(key => key !== 'workItemInstanceId'));
  requireThat(claim.schemaVersion === 1 && claim.owner === 'ai-sdlc-framework' &&
    (await destinationIdentity(claim.canonicalPath)).keyDigest === dest.keyDigest,
  'RECOVERY', 'Invalid Test Plan ownership claim');
  for (const key of ['claimId', 'workItemId', 'coordinatorRepositoryId', 'artifactId']) id(claim[key], key);
  validateCliHost(claim.host);
  if (claim.workItemInstanceId) id(claim.workItemInstanceId, 'claim work-item instance');
  return claim;
}
export function ownsPlan(claim, store, metadata, artifactId) {
  return claim?.host === store.cliHost && claim.workItemId === metadata.workItemId &&
    (claim.workItemInstanceId === undefined || claim.workItemInstanceId === metadata.workItemInstanceId) &&
    claim.coordinatorRepositoryId === metadata.coordinatorId && claim.artifactId === artifactId;
}
function ownerOf(store, metadata, artifactId) {
  return { workItemId: metadata.workItemId, host: store.cliHost, artifactId,
    ...(metadata.workItemInstanceId ? { workItemInstanceId: metadata.workItemInstanceId } : {}) };
}
export function makeClaim(store, metadata, artifactId, dest, claimId = newId('tpclaim')) {
  return { schemaVersion: 1, owner: 'ai-sdlc-framework', claimId, canonicalPath: dest.canonicalPath,
    coordinatorRepositoryId: metadata.coordinatorId, ...ownerOf(store, metadata, artifactId) };
}
export async function createPlanClaim(store, metadata, artifactId, dest) {
  const claim = makeClaim(store, metadata, artifactId, dest);
  await publishExclusiveJson(dest.claim, claim, LIMITS.checkpoint);
  return claim;
}
export async function refreshLegacyPlanClaim(claim, store, metadata, artifactId, dest) {
  if (claim.workItemInstanceId === undefined && metadata.workItemInstanceId) {
    await writeJson(dest.claim, makeClaim(store, metadata, artifactId, dest), { limit: LIMITS.checkpoint });
  }
}

const markerDir = (store, workItemId) => path.join(store.workPath(workItemId), 'pending-targets');
const markerFile = (store, workItemId, decisionId) => path.join(markerDir(store, workItemId), `${id(decisionId)}.json`);
const objectsDir = (store, workItemId) => path.join(store.workPath(workItemId), 'pending-ownership-objects');
const objectPath = (store, workItemId, marker) => path.join(objectsDir(store, workItemId), marker.action === RECLAIM ?
  `path-${marker.canonicalPathDigest}.json` : `${marker.stagedObjectDigest}.bin`);
const archive = (store, workItemId) => path.join(store.workPath(workItemId), 'evidence');

function validateMarker(marker, filename, store, metadata) {
  object(marker, markerFields, markerFields.slice(0, 11));
  requireThat(marker.schemaVersion === 1 && filename === `${id(marker.decisionId)}.json` &&
    marker.cliHost === store.cliHost && marker.workItemId === metadata.workItemId &&
    marker.workItemInstanceId === (metadata.workItemInstanceId ?? null), 'RECOVERY',
  'Ownership mutation marker disagrees with its local binding');
  choice(marker.action, actions, 'ownership mutation action');
  choice(marker.mutationState, ['prepared', 'in-progress'], 'ownership mutation state');
  id(marker.repositoryId); id(marker.artifactId);
  keyOf(marker.effectDigest, 'ownership effect'); keyOf(marker.canonicalPathDigest, 'canonical Test Plan path');
  validateChain(marker.supersedesInterruptedDecisionId, marker.supersededChain);
  if (marker.authorizationId !== undefined) id(marker.authorizationId);
  if (marker.action === RECLAIM) {
    choice(marker.targetKind, targetKinds, 'ownership target');
    id(marker.nextClaimId);
  } else {
    for (const key of ['locatorId', 'cycleId', 'authorizationId']) id(marker[key], key);
    for (const key of ['expectedBindingDigest', 'expectedOriginalDigest', 'intendedContentDigest', 'stagedObjectDigest']) keyOf(marker[key], key);
    requireThat(marker.stagedObjectDigest === marker.intendedContentDigest &&
      Number.isSafeInteger(marker.stagedByteLength) && marker.stagedByteLength > 0 &&
      marker.stagedByteLength <= LIMITS.artifact, 'RECOVERY', 'Invalid staged Test Plan reference');
  }
  const admissions = markerFields.slice(-5);
  if (marker.mutationState === 'in-progress') {
    id(marker.admittedReceiptId); keyOf(marker.admittedReceiptDigest, 'ownership receipt');
    timestamp(marker.admittedAt);
    for (const key of ['admittedSequence', 'admittedPolicyGeneration']) requireThat(
      Number.isSafeInteger(marker[key]) && marker[key] >= 0, 'RECOVERY', 'Invalid ownership admission sequence');
  } else requireThat(admissions.every(key => marker[key] === undefined), 'RECOVERY', 'Prepared ownership marker contains admission metadata');
  return marker;
}
async function markers(store, metadata) {
  const directory = markerDir(store, metadata.workItemId);
  return Promise.all((await listJson(directory)).map(async name => validateMarker(
    await readJson(path.join(directory, name), { limit: LIMITS.record }), name, store, metadata)));
}
function ownershipEvent(event, metadata) {
  if (event?.type !== 'event' || event.kind !== OWNERSHIP || !eventMatchesBinding(event, metadata)) return false;
  verifyEvent(event);
  return true;
}
async function ownershipHistory(store, metadata, records) {
  const events = new Map(records.filter(event => ownershipEvent(event, metadata)).map(event => [event.id, event]));
  const dir = archive(store, metadata.workItemId);
  for (const name of await listJson(dir)) {
    if (!name.startsWith('event-')) continue;
    const archived = await readJson(path.join(dir, name), { limit: LIMITS.decision });
    if (!ownershipEvent(archived, metadata)) continue;
    requireThat(!events.has(archived.id) || events.get(archived.id).digest === archived.digest,
      'RECOVERY', 'Active ownership audit disagrees with its archived copy');
    events.set(archived.id, archived);
  }
  return [...events.values()];
}
function exactEvent(event, target) {
  return event.id === `event-${target.decisionId}` && digest(event.effect) === target.effectDigest &&
    event.sourceReceiptId === target.admittedReceiptId && event.sourceReceiptDigest === target.admittedReceiptDigest;
}
function supersedingEvent(event, target) {
  return event.id !== `event-${target.decisionId}` && event.sequence > target.admittedSequence &&
    event.effect.canonicalPathDigest === target.canonicalPathDigest && chainOf(event.effect).includes(target.decisionId);
}
function assertPending(pending, target) {
  if (pending) requireThat(pending.type === 'pending-decision' && pending.kind === OWNERSHIP &&
    pending.id === target.decisionId && pending.workItemId === target.workItemId &&
    digest(pending.effect) === target.effectDigest, 'RECOVERY', 'Ownership marker does not match its pending decision');
}
export async function inspectOwnershipMutations(store, metadata, records, policyGeneration, { includeHistory = false } = {}) {
  const targets = await markers(store, metadata);
  const events = includeHistory || targets.some(target => target.mutationState === 'in-progress') ?
    await ownershipHistory(store, metadata, records) : [];
  const stale = [], retire = [], unresolved = [];
  const byId = new Map(records.map(record => [record.id, record]));
  for (const target of targets) {
    const pending = byId.get(target.decisionId);
    assertPending(pending, target);
    const discharged = target.mutationState === 'in-progress' ?
      events.some(event => exactEvent(event, target) || supersedingEvent(event, target)) :
      !pending || pending.policyGeneration < policyGeneration;
    if (discharged) {
      stale.push(target.decisionId);
      if (pending) retire.push(pending.id);
    } else if (target.mutationState === 'in-progress') unresolved.push(target);
  }
  return { targets, events, stale, retire, unresolved };
}
function unresolvedFor(inspection, dest, exclude) {
  return inspection.unresolved.filter(target => target.canonicalPathDigest === dest.keyDigest && target.decisionId !== exclude)
    .sort((a, b) => b.admittedAt.localeCompare(a.admittedAt) || b.decisionId.localeCompare(a.decisionId));
}
async function cleanupOwnership(store, metadata, markerIds) {
  const workItemId = metadata.workItemId;
  for (const markerId of new Set(markerIds)) await fs.rm(markerFile(store, workItemId, markerId), { force: true });
  const used = new Set((await markers(store, metadata)).map(target => path.basename(objectPath(store, workItemId, target))));
  const dir = objectsDir(store, workItemId);
  let names;
  try { names = await fs.readdir(dir); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return; }
  for (const name of names) if (/^(?:path-[a-f0-9]{64}\.json|[a-f0-9]{64}\.bin)$/u.test(name) && !used.has(name)) {
    await fs.rm(path.join(dir, name), { force: true });
  }
}
export function stageOwnershipCleanup(store, tx, { stale, retire }) {
  for (const decisionId of retire) tx.remove(decisionId);
  if (stale.length) tx.afterCommit(() => cleanupOwnership(store, tx.metadata, stale));
}
export async function sweepOwnershipMutations(store, tx) {
  const inspection = await inspectOwnershipMutations(store, tx.metadata, tx.all(), tx.checkpoint.policyGeneration);
  stageOwnershipCleanup(store, tx, inspection);
  tx.afterCommit(() => cleanupOwnership(store, tx.metadata, []));
}
export async function cleanupUnboundMarkers(store, metadata, inspection) {
  const pending = new Set(inspection.retire);
  await cleanupOwnership(store, metadata, inspection.stale.filter(markerId => !pending.has(markerId)));
}

export function planLocationGrant(records, validationCycleRef, clock, authorizationId, repositoryId, destination) {
  const authorization = activeEvents(records, { cycleId: validationCycleRef, clock }).find(record =>
    record.id === authorizationId && permissionMatches(record, 'artifact-location', {
      class: 'document', repositoryId, target: destination,
    }, records));
  requireThat(authorization, 'AUTHORITY', 'External Test Plan location requires active explicit location authority');
}
async function gitTarget(metadata, repositoryId, relative) {
  const member = metadata.members.find(item => item.repositoryId === repositoryId);
  requireThat(member, 'BINDING', 'Test Plan target repository is not bound');
  await validateBinding(member);
  text(relative, 'Test Plan repository path', 4096);
  requireThat(!relative.split(/[\\/]/u).some(part => ['.git', '.sdlc', '..'].includes(part)),
    'PATH', 'Test Plan target must be a canonical repository document');
  const resolved = await safePath(member.root, relative);
  requireThat(path.relative(member.root, resolved) &&
    !path.relative(member.root, resolved).split(path.sep).some(part => ['.git', '.sdlc', '..'].includes(part)),
  'PATH', 'Test Plan target resolves to repository metadata');
  return resolved;
}
function externalGrant(store, tx, authorizationId, repositoryId, target) {
  planLocationGrant(tx.all(), tx.checkpoint.validationCycleRef, store.clock, authorizationId, repositoryId, target);
}
function planLocator(tx, repositoryId, artifactId) {
  return tx.manifest.artifacts.find(item => item.role === 'test-plan' &&
    artifactRepositoryId(item, tx.manifest) === repositoryId && artifactDocumentId(item) === artifactId);
}
async function liveExternalTarget(store, tx, repositoryId, artifactId) {
  const locator = planLocator(tx, repositoryId, artifactId);
  requireThat(locator?.kind === 'external-file', 'BINDING', 'Select a registered external Test Plan');
  const mapping = tx.get(locator.locatorId);
  requireThat(mapping?.type === 'locator' && mapping.digest === locator.digest && HASH.test(mapping.bindingDigest) &&
    digest({ path: mapping.path, authorizationId: mapping.authorizationId }) === mapping.bindingDigest,
  'BINDING', 'External Test Plan locator binding is not verified');
  const dest = await planDestination(mapping.path);
  requireThat(!dest.gitDir, 'STALE', 'Test Plan belongs to a Git checkout; use checkout-local ownership');
  externalGrant(store, tx, mapping.authorizationId, repositoryId, dest.canonicalPath);
  return { locator, mapping, dest };
}

async function requireCurrentProjection(store, tx, cycle) {
  const sources = await liveCandidateSnapshot(store, tx);
  const specification = await resolveTestSpecification(store, cycle.workItemId);
  requireThat(candidateContentDigest(sources) === cycle.candidateDigest &&
    digest(sources) === digest(cycle.sources) && specification.digest === cycle.testSpecDigest,
  'STALE', 'Candidate or Test Plan changed; restart validation before projecting evidence');
  requireCatalogSpecification(cycle, specification);
}

export async function prepareOwnership(store, tx, request, target) {
  object(request, ['action', 'repositoryId', 'artifactId'], ['action']);
  const action = choice(request.action, actions, 'Test Plan ownership action');
  const workItemId = tx.metadata.workItemId;
  const repositoryId = id(request.repositoryId ?? target?.repositoryId ?? tx.metadata.coordinatorId);
  const artifactId = id(request.artifactId ?? target?.artifactId ?? 'default');
  requireThat(tx.metadata.members.some(member => member.repositoryId === repositoryId), 'BINDING', 'Test Plan repository is not bound');
  let dest, details, privateDetails, data;
  if (action === RECLAIM) {
    const locator = planLocator(tx, repositoryId, artifactId);
    if (target !== undefined) {
      object(target, ['kind', 'repositoryId', 'artifactId', 'path', 'externalPath', 'authorizationId'], ['kind']);
      requireThat((target.repositoryId ?? repositoryId) === repositoryId &&
        (target.artifactId ?? artifactId) === artifactId, 'INPUT', 'Ownership target disagrees with the decision');
    }
    const targetKind = choice(target?.kind ?? locator?.kind, targetKinds, 'ownership target kind');
    let file, authorizationId;
    if (targetKind === 'git') {
      requireThat(!target || target.externalPath === undefined && target.authorizationId === undefined, 'INPUT', 'Git ownership target has external fields');
      file = await gitTarget(tx.metadata, repositoryId, target?.path ?? locator?.path);
    } else {
      requireThat(!target || target.path === undefined, 'INPUT', 'External ownership target has a Git path');
      const mapping = locator?.kind === 'external-file' ? tx.get(locator.locatorId) : undefined;
      file = await canonicalPath(text(target?.externalPath ?? mapping?.path, 'external Test Plan', 4096));
      authorizationId = id(target?.authorizationId ?? mapping?.authorizationId, 'external location authority');
      externalGrant(store, tx, authorizationId, repositoryId, file);
    }
    dest = await planDestination(file);
    const claim = await readPlanClaim(dest);
    requireThat(claim, 'CONFLICT', 'No checkout-local claim exists to reclaim; register the Test Plan normally');
    const nextClaimId = newId('tpclaim');
    details = { expectedClaimId: claim.claimId, expectedOwnerDigest: digest(claim), nextClaimId,
      newOwner: ownerOf(store, tx.metadata, artifactId) };
    privateDetails = { targetKind, nextClaimId, ...(authorizationId ? { authorizationId } : {}) };
    data = { schemaVersion: 1, canonicalPath: dest.canonicalPath };
  } else {
    requireThat(store.cliHost === 'claude' && target === undefined, 'INPUT',
      'Non-Git synchronization requires a registered Claude Code Test Plan');
    const selected = await liveExternalTarget(store, tx, repositoryId, artifactId);
    dest = selected.dest;
    const cycle = currentCycle(tx.all(), tx.checkpoint);
    requireThat(cycle, 'EVIDENCE', 'A current validation cycle is required for Test Plan synchronization');
    await requireCurrentProjection(store, tx, cycle);
    const original = await readBytes(dest.canonicalPath, LIMITS.artifact);
    const rendered = renderTestPlan(original.toString('utf8'), await livePlanStatuses(store, tx, cycle));
    validateRenderedTestPlanBudget(workItemId, artifactLocator(selected.locator, tx.manifest), rendered);
    data = Buffer.from(rendered, 'utf8');
    details = { syncNonce: newId('tpsync'), expectedBindingDigest: selected.mapping.bindingDigest,
      authorizationId: selected.mapping.authorizationId, cycleId: cycle.id, candidateDigest: cycle.candidateDigest,
      testSpecDigest: cycle.testSpecDigest, lastEvidenceSequence: cycle.lastEvidenceSequence ?? 0,
      expectedOriginalDigest: digest(original), intendedContentDigest: digest(data) };
    privateDetails = { locatorId: selected.locator.locatorId, cycleId: cycle.id,
      authorizationId: details.authorizationId, expectedBindingDigest: details.expectedBindingDigest,
      expectedOriginalDigest: details.expectedOriginalDigest, intendedContentDigest: details.intendedContentDigest,
      stagedObjectDigest: details.intendedContentDigest, stagedByteLength: data.length };
  }
  const inspection = await inspectOwnershipMutations(store, tx.metadata, tx.all(), tx.checkpoint.policyGeneration, { includeHistory: true });
  const supersededChain = unresolvedFor(inspection, dest).map(marker => marker.decisionId);
  validateChain(supersededChain[0], supersededChain);
  const lineage = supersededChain.length ? { supersedesInterruptedDecisionId: supersededChain[0] } : {};
  const effect = { action, repositoryId, artifactId, canonicalPathDigest: dest.keyDigest, ...details, ...lineage,
    ...(supersededChain.length ? { supersededInterruptedDecisionIds: supersededChain } : {}) };
  const marker = { schemaVersion: 1, workItemId, workItemInstanceId: tx.metadata.workItemInstanceId ?? null,
    cliHost: store.cliHost, action, repositoryId, artifactId, canonicalPathDigest: dest.keyDigest,
    mutationState: 'prepared', effectDigest: digest(effect), ...privateDetails, ...lineage,
    ...(supersededChain.length ? { supersededChain } : {}) };
  return { effect, marker, data, inspection };
}
export async function saveOwnershipPreparation(store, tx, decision, { marker, data, inspection }) {
  const decisionId = decision.id;
  requireThat(!tx.get(decisionId) && !tx.get(`event-${decisionId}`) &&
    !inspection.targets.some(item => item.decisionId === decisionId) &&
    !inspection.events.some(event => event.id === `event-${decisionId}` || chainOf(event.effect).includes(decisionId)),
  'ID_CONFLICT', 'Ownership decision ID is already in use');
  marker.decisionId = decisionId;
  persistedJsonBudget({ ...marker, mutationState: 'in-progress', admittedReceiptId: 'r'.repeat(100),
    admittedReceiptDigest: 'd'.repeat(64), admittedPolicyGeneration: Number.MAX_SAFE_INTEGER,
    admittedSequence: Number.MAX_SAFE_INTEGER, admittedAt: new Date().toISOString() }, LIMITS.record, 'Pending ownership target');
  requireThat(await tx.canCommitWith([decision]), 'CAPACITY', 'Prepared Test Plan decision cannot fit; run sdlc prune before retrying');
  const file = objectPath(store, marker.workItemId, marker);
  if (marker.action === RECLAIM) await writeJson(file, data, { limit: LIMITS.checkpoint });
  else await atomicWrite(file, data);
  await publishExclusiveJson(markerFile(store, marker.workItemId, decisionId), marker, LIMITS.record);
}

export async function applyOwnership(store, tx, pending, receipt, event) {
  const { effect } = event;
  const inspection = await inspectOwnershipMutations(store, tx.metadata, tx.all(), event.sequence, { includeHistory: true });
  const marker = inspection.targets.find(item => item.decisionId === pending.id);
  requireThat(marker && marker.action === effect.action && marker.canonicalPathDigest === effect.canonicalPathDigest &&
    !inspection.events.some(prior => prior.id === event.id || chainOf(prior.effect).includes(pending.id)),
  'RECOVERY', 'Prepared ownership target is unavailable or already superseded');
  const started = marker.mutationState === 'in-progress';
  if (started) {
    requireThat(receipt.id === marker.admittedReceiptId && digest(receipt) === marker.admittedReceiptDigest,
      'ID_CONFLICT', 'Interrupted Test Plan mutation requires the exact admitted receipt');
    requireThat(marker.admittedPolicyGeneration === tx.checkpoint.policyGeneration, 'STALE',
      'Policy changed after the interrupted Test Plan mutation; prepare a fresh decision');
  }
  const unresolved = unresolvedFor(inspection, { keyDigest: effect.canonicalPathDigest }, pending.id)
    .map(item => item.decisionId);
  requireThat(digest(unresolved) === digest(chainOf(effect)), 'STALE', 'Interrupted ownership ancestry changed; prepare a fresh decision');
  const removals = [...new Set([pending.id, ...inspection.retire, ...unresolved.filter(decisionId => tx.get(decisionId))])];
  requireThat(await tx.canCommitWith([event], removals), 'CAPACITY', 'Ownership event cannot fit; run sdlc prune before retrying');
  const admit = async () => {
    if (started) return;
    await writeJson(markerFile(store, marker.workItemId, marker.decisionId), {
      ...marker, mutationState: 'in-progress', admittedReceiptId: receipt.id,
      admittedReceiptDigest: digest(receipt), admittedPolicyGeneration: tx.checkpoint.policyGeneration,
      admittedSequence: event.sequence - 1, admittedAt: now(store.clock),
    }, { limit: LIMITS.record });
  };
  const object = objectPath(store, marker.workItemId, marker);
  if (effect.action === RECLAIM) {
    const { canonicalPath: file, schemaVersion } = await readJson(object, { limit: LIMITS.checkpoint });
    requireThat(schemaVersion === 1 && digest(effect.newOwner) === digest(ownerOf(store, tx.metadata, effect.artifactId)),
      'RECOVERY', 'Prepared Test Plan owner does not match its local binding');
    const dest = await planDestination(file);
    requireThat(dest.gitDir && dest.keyDigest === effect.canonicalPathDigest, 'STALE', 'Prepared Test Plan destination changed');
    await withPlanDestinationLock(dest, async locked => {
      if (marker.targetKind === 'external-file') {
        externalGrant(store, tx, marker.authorizationId, effect.repositoryId, locked.canonicalPath);
      } else {
        const member = tx.metadata.members.find(bound => bound.repositoryId === effect.repositoryId);
        await validateBinding(member);
        requireThat(within(member.root, locked.canonicalPath), 'PATH', 'Prepared Git Test Plan left its bound checkout');
      }
      const claim = await readPlanClaim(locked);
      const replacement = makeClaim(store, tx.metadata, effect.artifactId, locked, effect.nextClaimId);
      const already = started && claim && digest(claim) === digest(replacement);
      requireThat(already || claim?.claimId === effect.expectedClaimId && digest(claim) === effect.expectedOwnerDigest,
        'CONFLICT', 'Test Plan owner changed since the prepared decision');
      await admit();
      if (!already) await writeJson(locked.claim, replacement, { limit: LIMITS.checkpoint });
    });
  } else {
    const cycle = currentCycle(tx.all(), tx.checkpoint);
    requireThat(cycle?.id === effect.cycleId && cycle.candidateDigest === effect.candidateDigest &&
      cycle.testSpecDigest === effect.testSpecDigest && (cycle.lastEvidenceSequence ?? 0) === effect.lastEvidenceSequence,
    'STALE', 'Test Plan evidence changed since the prepared decision');
    const data = await readBytes(object, LIMITS.artifact);
    requireThat(data.length === marker.stagedByteLength && digest(data) === effect.intendedContentDigest,
      'RECOVERY', 'Prepared Test Plan bytes are unavailable or corrupt');
    const { dest } = await liveExternalTarget(store, tx, effect.repositoryId, effect.artifactId);
    requireThat(dest.keyDigest === effect.canonicalPathDigest, 'STALE', 'External Test Plan destination changed');
    await withPlanDestinationLock(dest, async locked => {
      const { locator, mapping, dest: current } = await liveExternalTarget(store, tx, effect.repositoryId, effect.artifactId);
      requireThat(current.keyDigest === locked.keyDigest && locator.locatorId === marker.locatorId &&
        mapping.bindingDigest === effect.expectedBindingDigest && mapping.authorizationId === effect.authorizationId,
      'STALE', 'External Test Plan locator was rebound');
      await requireCurrentProjection(store, tx, cycle);
      const original = await readBytes(locked.canonicalPath, LIMITS.artifact);
      const originalDigest = digest(original);
      requireThat(originalDigest === effect.expectedOriginalDigest || started && originalDigest === effect.intendedContentDigest,
        'STALE', 'External Test Plan was edited after the decision was prepared');
      const rendered = renderTestPlan(original.toString('utf8'), await livePlanStatuses(store, tx, cycle));
      validateRenderedTestPlanBudget(marker.workItemId, artifactLocator(locator, tx.manifest), rendered);
      requireThat(digest(Buffer.from(rendered, 'utf8')) === effect.intendedContentDigest, 'STALE', 'Current Test Plan projection differs from the prepared bytes');
      externalGrant(store, tx, effect.authorizationId, effect.repositoryId, locked.canonicalPath);
      await admit();
      if (originalDigest !== effect.intendedContentDigest) await atomicWrite(locked.canonicalPath, data);
    });
  }
  await store.fault('ownership:after-mutation-before-event');
  for (const decisionId of removals) tx.remove(decisionId);
  tx.afterCommit(() => cleanupOwnership(store, tx.metadata, [pending.id, ...unresolved, ...inspection.stale]));
}

export function validatePlanSyncConflict(item) {
  const fields = ['repositoryId', 'artifactId', 'code', 'targetKind', 'ownerHost',
    'ownerWorkItemId', 'ownerWorkItemInstanceId', 'interruptedDecisionId'];
  object(item, fields, fields.slice(0, 4));
  for (const key of ['repositoryId', 'artifactId', 'ownerWorkItemId', 'ownerWorkItemInstanceId', 'interruptedDecisionId']) {
    if (item[key] !== undefined) id(item[key], key);
  }
  if (item.ownerHost !== undefined) validateCliHost(item.ownerHost);
  choice(item.code, codes, 'Test Plan synchronization conflict');
  choice(item.targetKind, targetKinds, 'Test Plan target kind');
}
export const planSyncMarker = (store, workItemId) => path.join(store.workPath(workItemId), 'plan-sync-deferred.json');
export async function loadDeferredPlanSync(store, workItemId, cycle) {
  if (!cycle) return;
  const marker = await readJson(planSyncMarker(store, workItemId), { optional: true, limit: LIMITS.record });
  if (!marker) return;
  const fields = ['schemaVersion', 'cycleId', 'pendingPlanSync', 'conflicts', 'overflowCount'];
  object(marker, fields, fields);
  requireThat(marker.schemaVersion === 1 && marker.pendingPlanSync === true && Array.isArray(marker.conflicts) &&
    marker.conflicts.length <= 16 && Number.isSafeInteger(marker.overflowCount) && marker.overflowCount >= 0,
  'RECOVERY', 'Invalid deferred Test Plan synchronization marker');
  id(marker.cycleId);
  for (const conflict of marker.conflicts) validatePlanSyncConflict(conflict);
  if (marker.cycleId === cycle.id) deferred.set(cycle, marker);
}
export function planSyncPending(cycle) {
  return Boolean(cycle && (cycle.pendingPlanSync || deferred.has(cycle)));
}
export function planSyncConflicts(cycle) {
  const marker = deferred.get(cycle);
  return { conflicts: marker?.conflicts ?? cycle?.planSyncConflicts ?? [],
    overflowCount: marker?.overflowCount ?? cycle?.planSyncConflictOverflowCount ?? 0 };
}
