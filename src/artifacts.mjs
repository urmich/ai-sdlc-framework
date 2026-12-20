import path from 'node:path';
import * as fs from 'node:fs/promises';
import { LIMITS, budget, byteSize, canonical, choice, digest, id, object, persistedJsonBudget, requireThat, safeRecord, strings, text } from './core.mjs';
import { atomicWrite, canonicalPath, exists, listJson, readBytes, readJson, safePath, withLock, within, writeJson } from './files.mjs';
import { git, validateRemoteName } from './git.mjs';
import { activeEvents, currentTestEvidence, permissionMatches } from './authority.mjs';
import { validateManifest } from './schemas.mjs';
import { HOST_PLATFORMS, SHELL_FAMILIES, sameNativePath } from './platform.mjs';
import { STAGING_OWNERS } from './staging.mjs';
import { validateToolAdapter } from './tool-arguments.mjs';
import { cycleTests, objectReference } from './validation-catalog.mjs';
import { evaluateLiveReviewCurrentness } from './claude-review.mjs';
import { cleanupUnboundMarkers, createPlanClaim, inspectOwnershipMutations, ownsPlan, planDestination, planSyncMarker,
  planLocationGrant, readPlanClaim, refreshLegacyPlanClaim, stageOwnershipCleanup,
  withPlanDestinationLock } from './plan-ownership.mjs';

export const ROLES = ['requirements', 'test-plan', 'technical-design'];
export function artifactRepositoryId(locator, manifest) {
  return locator.repositoryId ?? manifest.coordinatorId;
}
export function artifactDocumentId(locator) {
  return locator.artifactId ?? 'default';
}
export function artifactIdentity(locator, manifest) {
  return `${locator.role}\0${artifactRepositoryId(locator, manifest)}\0${artifactDocumentId(locator)}`;
}
function artifactOrder(left, right, manifest) {
  return ROLES.indexOf(left.role) - ROLES.indexOf(right.role) ||
    artifactRepositoryId(left, manifest).localeCompare(artifactRepositoryId(right, manifest)) ||
    artifactDocumentId(left).localeCompare(artifactDocumentId(right)) ||
    (left.path ?? left.locatorId).localeCompare(right.path ?? right.locatorId);
}
export function artifactLocator(locator, manifest) {
  return locator.kind === 'git' ?
    `${artifactRepositoryId(locator, manifest)}:${artifactDocumentId(locator) === 'default' ?
      '' : `${artifactDocumentId(locator)}:`}${locator.path}` :
    locator.locatorId;
}
export async function artifactPath(store, workItemId, locator, metadata) {
  if (locator.kind === 'external-file') {
    const mapping = await readJson(store.recordPath(workItemId, locator.locatorId));
    requireThat(mapping.id === locator.locatorId && mapping.digest === locator.digest,
      'BINDING', 'External locator does not match');
    return canonicalPath(mapping.path);
  }
  const member = metadata.members.find(m => m.repositoryId === locator.repositoryId);
  requireThat(member, 'BINDING', `No local mapping for repository ${locator.repositoryId}`);
  return safePath(member.root, locator.path);
}
export async function resolveMemberRegisteredDocumentPaths(store, workItemId, metadata, manifest) {
  const paths = new Map(metadata.members.map(member => [member.repositoryId, new Set()]));
  for (const locator of manifest.artifacts) {
    if (locator.kind === 'git') {
      paths.get(artifactRepositoryId(locator, manifest))?.add(locator.path);
      continue;
    }
    const file = await artifactPath(store, workItemId, locator, metadata);
    for (const member of metadata.members) {
      const relative = path.relative(member.root, file);
      if (relative && within(member.root, file)) paths.get(member.repositoryId).add(relative.split(path.sep).join('/'));
    }
  }
  return paths;
}
export function candidatePathFilter(member, manifest, paths) {
  const documents = paths?.get(member.repositoryId) ?? new Set(manifest.artifacts
    .filter(locator => locator.kind === 'git' && artifactRepositoryId(locator, manifest) === member.repositoryId)
    .map(locator => locator.path));
  return name => !documents.has(name) && (!name.startsWith('.sdlc/') || name === '.sdlc/config.json');
}
export async function registerArtifact(store, input, { fault = async () => {} } = {}) {
  return store.withRuntimeLease({ mutate: true }, () => registerArtifactLeased(store, input, fault));
}
async function registerArtifactLeased(store, input, fault) {
  object(input, ['workItemId', 'role', 'repositoryId', 'artifactId', 'path', 'externalPath', 'authorizationId', 'planned'], ['workItemId', 'role']);
  choice(input.role, ROLES, 'artifact role');
  const artifactId = input.artifactId ? id(input.artifactId, 'artifact ID') : 'default';
  if (input.planned !== undefined) requireThat(typeof input.planned === 'boolean',
    'INPUT', 'planned must be a boolean');
  return withLock(path.join(store.workPath(input.workItemId), '.lock'), async () => {
    const { metadata, manifest, file } = await store.manifest(input.workItemId);
    let locator;
    let resolved;
    const repositoryId = input.repositoryId ?? metadata.coordinatorId;
    const identity = `${input.role}\0${repositoryId}\0${artifactId}`;
    if (input.externalPath) {
      const records = await store.records(input.workItemId);
      const checkpoint = await readJson(path.join(
        store.workPath(input.workItemId), 'checkpoint.json'), {
        limit: LIMITS.checkpoint,
      });
      const event = activeEvents(records, {
        cycleId: checkpoint.validationCycleRef,
        clock: store.clock,
      }).find(record => record.id === input.authorizationId &&
        permissionMatches(record, 'artifact-location', {
          class: 'document',
          repositoryId,
          target: input.externalPath,
        }, records));
      requireThat(event, 'AUTHORITY',
        'External artifact registration requires active explicit location authority');
      resolved = await canonicalPath(input.externalPath);
      locator = {
        role: input.role,
        kind: 'external-file',
        repositoryId,
        ...(artifactId === 'default' ? {} : { artifactId }),
      };
    } else {
      const member = metadata.members.find(m => m.repositoryId === repositoryId);
      requireThat(member, 'BINDING', 'Artifact repository is not a participating member');
      requireThat(!input.path.split(/[\\/]/u).some(part => ['.git', '.sdlc'].includes(part)),
        'PATH', 'Canonical artifacts cannot be registered in protected Git or framework metadata paths');
      resolved = await safePath(member.root, input.path);
      const relative = path.relative(member.root, resolved)
        .split(path.sep).join('/');
      requireThat(relative && !relative.startsWith('../'), 'PATH',
        'Canonical artifact path must remain inside its repository');
      requireThat(!relative.split('/').some(part =>
        ['.git', '.sdlc'].includes(part)),
      'PATH',
      'Canonical artifacts cannot resolve into protected Git or framework metadata paths');
      locator = { role: input.role, kind: 'git', repositoryId,
        ...(artifactId === 'default' ? {} : { artifactId }),
        path: relative, planned: input.planned === true };
    }
    let contents;
    if (input.planned) {
      requireThat(!input.externalPath, 'INPUT', 'Only repository artifacts can be planned before creation');
      const checkpoint = await readJson(path.join(store.workPath(input.workItemId), 'checkpoint.json'), { limit: LIMITS.checkpoint });
      const duePhase = { requirements: 'requirements', 'test-plan': 'test-design', 'technical-design': 'technical-design' }[input.role];
      requireThat(['requirements', 'test-design', 'technical-design', 'coding'].indexOf(checkpoint.phase) >=
        ['requirements', 'test-design', 'technical-design', 'coding'].indexOf(duePhase),
      'PHASE', `${input.role} cannot be planned before ${duePhase}`);
      requireThat(!(await exists(resolved)), 'ARTIFACT', 'The planned artifact already exists; register its actual content instead');
      locator.digest = 'pending';
    } else {
      contents = await readBytes(resolved, LIMITS.artifact);
      locator.digest = digest(contents);
      if (locator.kind === 'git') locator.planned = false;
    }
    let externalMapping;
    if (input.externalPath) {
      const bindingDigest = digest({
        path: resolved,
        authorizationId: input.authorizationId,
      });
      locator.locatorId = `locator-${digest({
        role: input.role,
        repositoryId,
        artifactId,
        bindingDigest,
        contentDigest: locator.digest,
      }).slice(0, 48)}`;
      externalMapping = safeRecord({
        type: 'locator',
        id: locator.locatorId,
        workItemId: input.workItemId,
        repositoryId,
        ...(artifactId === 'default' ? {} : { artifactId }),
        path: resolved,
        digest: locator.digest,
        bindingDigest,
        authorizationId: input.authorizationId,
      });
    }
    let other;
    for (const artifact of manifest.artifacts.filter(item =>
      artifactIdentity(item, manifest) !== identity &&
      artifactRepositoryId(item, manifest) === repositoryId)) {
      if (sameNativePath(await artifactPath(store, input.workItemId,
        artifact, metadata), resolved)) {
        other = artifact;
        break;
      }
    }
    requireThat(!other, 'ARTIFACT', 'One file cannot serve two distinct artifact roles');
    const destination = input.role === 'test-plan' ? await planDestination(resolved) : null;
    if (destination) {
      const previousPlan = manifest.artifacts.find(artifact => artifactIdentity(artifact, manifest) === identity);
      requireThat(!previousPlan?.destinationDigest || !previousPlan.planned || locator.planned ||
        previousPlan.destinationDigest === destination.keyDigest, 'PATH',
      'Materialized Test Plan differs from the registered physical destination');
      if (locator.planned) locator.destinationDigest = destination.keyDigest;
      if (contents) validateRenderedTestPlanBudget(input.workItemId, artifactLocator(locator, manifest), contents.toString('utf8'));
    }
    const nextManifest = {
      ...manifest,
      artifacts: [...manifest.artifacts.filter(artifact =>
      artifactIdentity(artifact, manifest) !== identity), locator]
        .sort((left, right) => artifactOrder(left, right, manifest)),
      revision: manifest.revision + 1,
    };
    validateManifest(nextManifest);
    persistedJsonBudget(nextManifest, LIMITS.checkpoint, 'Manifest');
    if (externalMapping) persistedJsonBudget(externalMapping, LIMITS.record, 'External locator');
    const publish = async () => {
      if (externalMapping) await writeJson(
        store.recordPath(input.workItemId, locator.locatorId), externalMapping, { limit: LIMITS.record });
      try {
        await fault('before-manifest');
        await writeJson(file, nextManifest, { limit: LIMITS.checkpoint });
        await fault('after-manifest');
      } catch (error) {
        if (externalMapping) {
          let persisted;
          try { persisted = await readJson(file, { optional: true }); }
          catch { persisted = null; }
          const wasReferenced = manifest.artifacts.some(artifact =>
            artifact.kind === 'external-file' &&
            artifact.locatorId === locator.locatorId);
          const isReferenced = persisted?.artifacts?.some(artifact =>
            artifact.kind === 'external-file' &&
            artifact.locatorId === locator.locatorId);
          if (persisted && !wasReferenced && !isReferenced) {
            await fs.rm(store.recordPath(input.workItemId, locator.locatorId),
              { force: true });
          }
        }
        throw error;
      }
    };
    if (destination?.gitDir) await withPlanDestinationLock(destination, async locked => {
      const records = await store.records(input.workItemId);
      const checkpoint = await readJson(path.join(store.workPath(input.workItemId), 'checkpoint.json'),
        { limit: LIMITS.checkpoint });
      if (externalMapping) planLocationGrant(records, checkpoint.validationCycleRef, store.clock,
        externalMapping.authorizationId, repositoryId, locked.canonicalPath);
      const inspection = await inspectOwnershipMutations(store, metadata, records, checkpoint.policyGeneration);
      const claim = await readPlanClaim(locked);
      requireThat(!inspection.unresolved.some(marker => marker.canonicalPathDigest === locked.keyDigest),
        'CONFLICT', 'Test Plan ownership is interrupted; retry the exact receipt or prepare a superseding decision');
      requireThat(!claim || ownsPlan(claim, store, metadata, artifactId), 'CONFLICT',
        'Another work item owns this Test Plan; use a prepared reclaim-owner decision');
      if (contents) requireThat(digest(await readBytes(locked.canonicalPath, LIMITS.artifact)) === locator.digest,
        'STALE', 'Test Plan changed during registration');
      else requireThat(!await exists(locked.canonicalPath), 'STALE', 'Test Plan materialized during registration');
      const created = claim ? null : await createPlanClaim(store, metadata, artifactId, locked);
      try { await publish(); }
      catch (error) {
        let persisted;
        try { persisted = validateManifest(await readJson(file, { limit: LIMITS.checkpoint })); }
        catch { /* Keep the claim when the registration result is uncertain. */ }
        if (created && persisted && !persisted.artifacts.some(artifact =>
          artifactIdentity(artifact, persisted) === identity && artifactLocator(artifact, persisted) === artifactLocator(locator, manifest)) &&
          digest(await readPlanClaim(locked)) === digest(created)) await fs.rm(locked.claim, { force: true });
        throw error;
      }
      if (claim) await refreshLegacyPlanClaim(claim, store, metadata, artifactId, locked);
      if (inspection.stale.length) await cleanupUnboundMarkers(store, metadata, inspection);
    });
    else await publish();
    const activeLocatorIds = new Set(nextManifest.artifacts
      .filter(artifact => artifact.kind === 'external-file')
      .map(artifact => artifact.locatorId));
    const recordsDirectory = path.join(store.workPath(input.workItemId), 'records');
    for (const name of await listJson(recordsDirectory)) {
      if (!name.startsWith('locator-')) continue;
      const recordId = name.slice(0, -'.json'.length);
      if (activeLocatorIds.has(recordId)) continue;
      const recordFile = store.recordPath(input.workItemId, recordId);
      const record = await readJson(recordFile, { optional: true });
      if (record?.type === 'locator') await fs.rm(recordFile, { force: true });
    }
    return locator;
  });
}
export async function snapshots(store, workItemId, roles, { persist = false } = {}) {
  const { manifest, metadata } = await store.manifest(workItemId);
  const result = [];
  const requested = [...new Set(roles)];
  for (const role of requested) {
    requireThat(manifest.artifacts.some(locator => locator.role === role),
      'ARTIFACT', `Register the ${role} artifact before requesting approval`);
  }
  const locators = manifest.artifacts.filter(locator => requested.includes(locator.role))
    .sort((left, right) => artifactOrder(left, right, manifest));
  return snapshotLocators(store, workItemId, locators, manifest, metadata, { persist });
}
export async function snapshotLocators(store, workItemId, locators, manifest, metadata,
  { persist = false } = {}) {
  const result = [];
  for (const locator of locators) {
    const repositoryId = artifactRepositoryId(locator, manifest);
    requireThat(!locator.planned && locator.digest !== 'pending', 'ARTIFACT',
      `${locator.role} for ${repositoryId} is planned but its content is not registered`);
    const bytes = await readBytes(await artifactPath(store, workItemId, locator, metadata), LIMITS.artifact);
    const hash = digest(bytes);
    if (persist) {
      const file = path.join(store.workPath(workItemId), 'snapshots', hash);
      if (!(await exists(file))) await atomicWrite(file, bytes);
    }
    const snapshot = { role: locator.role,
      ...(artifactDocumentId(locator) === 'default' ? {} :
        { artifactId: artifactDocumentId(locator) }),
      locator: artifactLocator(locator, manifest), digest: hash };
    if (locator.kind === 'external-file') {
      const mapping = await readJson(store.recordPath(workItemId, locator.locatorId));
      snapshot.bindingDigest = mapping.bindingDigest ??
        digest({ path: mapping.path, authorizationId: mapping.authorizationId });
    }
    if (persist && locator.kind === 'git') {
      const member = metadata.members.find(member => member.repositoryId === locator.repositoryId);
      const commit = await git(member.root, ['rev-parse', '--verify', '-q', 'HEAD'], { optional: true });
      if (commit) {
        const blob = await git(member.root, ['rev-parse', '--verify', '-q', `${commit}:${locator.path}`], { optional: true });
        if (blob) {
          const content = await git(member.root, ['show', `${commit}:${locator.path}`], { trim: false });
          if (digest(content) === hash) snapshot.git = { repositoryId: member.repositoryId, commit, blob, path: locator.path };
        }
      }
    }
    result.push(snapshot);
  }
  return result;
}
export function splitMarkdownTableRow(line, { preserveEscapes = false } = {}) {
  const cells = [];
  let value = '';
  let escaped = false;
  for (const character of line) {
    if (escaped) {
      value += character === '|' && !preserveEscapes ? '|' : `\\${character}`;
      escaped = false;
    } else if (character === '\\') escaped = true;
    else if (character === '|') { cells.push(value); value = ''; }
    else value += character;
  }
  if (escaped) value += '\\';
  cells.push(value);
  return cells;
}
export function testSpecificationDigest(contents) {
  if (typeof contents !== 'string') {
    return digest(contents.map(({ status, evidenceRef, activity, blockers, ...definition }) => definition)
      .sort((left, right) => left.id.localeCompare(right.id)));
  }
  if (contents.trimStart().startsWith('{')) {
    const document = JSON.parse(contents);
    requireThat(Array.isArray(document.tests), 'ARTIFACT', 'JSON Test Plan requires a tests array');
    const { tests, status, evidence, activity, blockers, results, runs, execution, ...specification } = document;
    return digest({ ...specification,
      tests: tests.map(({ status: testStatus, evidenceRef, activity: testActivity, blockers: testBlockers, ...definition }) => definition)
        .sort((left, right) => left.id.localeCompare(right.id)) });
  }
  const lines = contents.split('\n');
  let mutableColumns = [];
  return digest(lines.map(line => {
    if (!line.trim().startsWith('|')) return line;
    const cells = splitMarkdownTableRow(line);
    const normalized = cells.map(cell => cell.trim());
    const headings = normalized.map(cell => cell.replace(/`/gu, ''));
    if (headings.some(cell => /^ID$/iu.test(cell)) && headings.some(cell => /^Status$/iu.test(cell))) {
      mutableColumns = headings.map((cell, index) =>
        /^(?:status|evidence|activity|blockers?|run(?:\s+id)?)$/iu.test(cell) ? index : -1).filter(index => index >= 0);
      // Preserve legacy identities; escaped definition cells need unambiguous boundaries.
      return normalized.some(cell => cell.includes('|')) ?
        `<escaped-table>${canonical(normalized)}` : normalized.join('|');
    }
    if (/^T-[A-Za-z0-9._-]+$/u.test(
      (normalized[1] ?? '').replace(/`/gu, ''))) {
      for (const index of mutableColumns) normalized[index] = '<execution-metadata>';
    }
    return normalized.some(cell => cell.includes('|')) ?
      `<escaped-table>${canonical(normalized)}` : normalized.join('|');
  }).join('\n'));
}
export function parseRequirements(contents) {
  const requirements = [];
  const matches = [...contents.matchAll(/^#{2,6}\s+(FR-\d+)\s*[-–:].*$/gmu)];
  for (let index = 0; index < matches.length; index++) {
    const match = matches[index];
    const section = contents.slice(match.index, matches[index + 1]?.index ?? contents.length);
    const conditions = [...new Set([...section.matchAll(/\bAC-\d+\.\d+\b/gu)].map(m => m[0]))];
    requirements.push({ id: match[1], dod: /\*\*Definition of Done\*\*[\s\S]*\S/u.test(section),
      conditions, outOfScope: /\bClassification:\s*out-of-scope\b/iu.test(section) });
  }
  return requirements;
}
export function parseTestPlan(contents) {
  if (contents.trimStart().startsWith('{')) {
    const parsed = JSON.parse(contents);
    requireThat(Array.isArray(parsed.tests), 'ARTIFACT', 'Test document must contain tests');
    return parsed.tests;
  }
  const tests = [];
  let headings = [];
  for (const line of contents.split('\n')) {
    if (!line.trim().startsWith('|')) continue;
    const cells = splitMarkdownTableRow(line).slice(1, -1).map(cell => cell.trim().replace(/`/gu, ''));
    if (cells.some(cell => /^ID$/iu.test(cell)) && cells.some(cell => /^Status$/iu.test(cell))) { headings = cells.map(c => c.toLowerCase()); continue; }
    if (!/^T-[A-Za-z0-9._-]+$/u.test(cells[0] ?? '')) continue;
    const fields = Object.fromEntries(headings.map((heading, index) => [heading, cells[index]]));
    const requirements = [...new Set([...line.matchAll(/\bFR-\d+\b/gu)].map(match => match[0]))];
    for (const range of line.matchAll(/\bFR-(\d+)\s*(?:to|-|through|\.\.)\s*FR-(\d+)\b/gu)) {
      const start = Number(range[1]), end = Number(range[2]);
      requireThat(end >= start && end - start < 1000, 'ARTIFACT', 'Invalid requirement range');
      for (let n = start; n <= end; n++) requirements.push(`FR-${String(n).padStart(3, '0')}`);
    }
    tests.push({ id: cells[0], requirements: [...new Set(requirements)],
      conditions: [...new Set([...line.matchAll(/\bAC-\d+\.\d+\b/gu)].map(match => match[0]))],
      environment: fields.environment ?? '', level: fields.level ?? '',
      checkpoint: fields.checkpoint ?? '',
      mode: fields.mode ?? '', status: fields.status, implementation: fields.implementation ?? '',
      owner: fields.owner ?? '', location: fields.location ?? '',
      expected: fields['expected outcome'] ?? fields['observe or assert'] ?? '', outOfScope: fields.classification === 'out-of-scope' });
  }
  return tests;
}
function canonicalTest(test) {
  const environment = test.environment === 'local' || /^local$/iu.test(test.environment) ? 'local' :
    /^dev$/iu.test(test.environment) ? 'DEV' : /^staging(?:\/staging)?$/iu.test(test.environment) ? 'STAGING' : test.environment;
  return {
    id: test.id,
    environment,
    level: typeof test.level === 'string' ? test.level.toLowerCase() : test.level,
    checkpoint: test.checkpoint || (environment === 'DEV' ? 'DEV' : environment === 'STAGING' ? 'STAGING' :
      String(test.level).toLowerCase() === 'review' ? 'review' :
        String(test.level).toLowerCase() === 'workflow' ? 'post-review' : 'pre-review'),
    mode: typeof test.mode === 'string' ? test.mode.toLowerCase() : test.mode,
    owner: typeof test.owner === 'string' ? test.owner.toLowerCase() : test.owner,
    location: test.location,
    implementation: test.implementation,
    expected: test.expected,
  };
}
export { canonicalTest as normalizeTestDefinition };

async function testPlanDocuments(store, workItemId, manifest, metadata) {
  const locators = manifest.artifacts.filter(locator => locator.role === 'test-plan')
    .sort((left, right) => artifactOrder(left, right, manifest));
  const documents = [];
  for (const locator of locators) {
    requireThat(!locator.planned && locator.digest !== 'pending', 'ARTIFACT',
      `test-plan for ${artifactRepositoryId(locator, manifest)} is not materialized`);
    const file = await artifactPath(store, workItemId, locator, metadata);
    const contents = (await readBytes(file, LIMITS.artifact)).toString('utf8');
    let bindingDigest;
    if (locator.kind === 'external-file') {
      const mapping = await readJson(store.recordPath(workItemId, locator.locatorId));
      bindingDigest = mapping.bindingDigest ??
        digest({ path: mapping.path, authorizationId: mapping.authorizationId });
    }
    documents.push({
      locator,
      locatorKey: artifactLocator(locator, manifest),
      specificationKey: locator.kind === 'git' ?
        artifactLocator(locator, manifest) :
        `external:${artifactRepositoryId(locator, manifest)}:${artifactDocumentId(locator)}`,
      file,
      contents,
      tests: parseTestPlan(contents).filter(test => !test.outOfScope).map(canonicalTest),
      ...(bindingDigest ? { bindingDigest } : {}),
    });
  }
  return documents;
}
export async function resolveTestSpecification(store, workItemId, suppliedTests) {
  const { manifest, metadata } = await store.manifest(workItemId);
  const documents = await testPlanDocuments(store, workItemId, manifest, metadata);
  requireThat(documents.length > 0, 'ARTIFACT', 'Register the canonical Test Plan before validation');
  const planned = documents.flatMap(document => document.tests);
  requireThat(planned.length > 0, 'ARTIFACT', 'The canonical Test Plan contains no in-scope tests');
  requireThat(new Set(planned.map(test => test.id)).size === planned.length,
    'ARTIFACT', 'Test IDs must be globally unique across all registered Test Plans');
  const ordered = tests => [...tests].sort((left, right) => left.id.localeCompare(right.id));
  if (suppliedTests !== undefined) {
    requireThat(Array.isArray(suppliedTests) &&
      digest(ordered(suppliedTests.map(canonicalTest))) === digest(ordered(planned)),
      'ARTIFACT', 'Cycle tests must exactly match every in-scope canonical Test Plan definition');
  }
  const specificationDigest = documents.length === 1 ?
    digest({
      tests: testSpecificationDigest(planned),
      plan: testSpecificationDigest(documents[0].contents),
    }) :
    digest({
      plans: documents.map(document => ({
        locator: document.specificationKey,
        ...(document.bindingDigest ? { bindingDigest: document.bindingDigest } : {}),
        tests: testSpecificationDigest(document.tests),
        plan: testSpecificationDigest(document.contents),
      })),
    });
  const sourceSnapshots = documents.map(document => ({
    schemaVersion: 1, kind: 'specification-snapshot', workItemId,
    locator: document.locatorKey, contents: document.contents,
  }));
  return { tests: planned, digest: specificationDigest,
    sourceSnapshots,
    bindings: documents.map((document, index) => ({
      locator: document.specificationKey,
      specificationDigest: testSpecificationDigest(document.contents),
      snapshotRef: objectReference(sourceSnapshots[index]),
      ...(document.bindingDigest ? { bindingDigest: document.bindingDigest } : {}),
    })),
    traceability: documents.flatMap(document => parseTestPlan(document.contents)
      .filter(test => !test.outOfScope).map(test => ({
        testId: test.id, requirements: test.requirements ?? [], conditions: test.conditions ?? [],
      }))),
    plans: documents.map(document => ({
      locator: document.locatorKey,
      testIds: document.tests.map(test => test.id),
    })) };
}
export async function currentTestSpecification(store, workItemId, tests) {
  return (await resolveTestSpecification(store, workItemId, tests)).digest;
}
export function validateRenderedTestPlanBudget(workItemId, locatorKey, contents) {
  requireThat(Buffer.byteLength(contents, 'utf8') <= LIMITS.artifact, 'CAPACITY', 'Rendered Test Plan exceeds its file byte limit');
  objectReference({ schemaVersion: 1, kind: 'specification-snapshot', workItemId, locator: locatorKey, contents });
}
export async function livePlanStatuses(store, tx, cycle) {
  const reviewCurrentness = await evaluateLiveReviewCurrentness(store, tx);
  const records = tx.all();
  return new Map(cycleTests(cycle).map(test =>
    [test.id, currentTestEvidence(cycle, records, test, store.clock, reviewCurrentness)?.status ?? 'NotRun']));
}
export function renderTestPlan(original, statuses) {
  const parsed = parseTestPlan(original);
  if (!parsed.some(test => statuses.has(test.id) && test.status !== statuses.get(test.id))) return original;
  let updated;
  if (original.trimStart().startsWith('{')) {
    const document = JSON.parse(original);
    for (const test of document.tests) if (statuses.has(test.id)) test.status = statuses.get(test.id);
    updated = `${JSON.stringify(document, null, 2)}\n`;
  } else {
    let statusColumn = -1;
    updated = original.split('\n').map(line => {
      if (!line.trimStart().startsWith('|')) return line;
      const cells = splitMarkdownTableRow(line, { preserveEscapes: true });
      const normalized = cells.map(cell => cell.trim().replace(/`/gu, ''));
      if (normalized.some(cell => /^ID$/iu.test(cell)) && normalized.some(cell => /^Status$/iu.test(cell))) {
        statusColumn = normalized.findIndex(cell => /^Status$/iu.test(cell));
        return line;
      }
      const testId = normalized[1];
      if (statusColumn > 0 && statuses.has(testId)) cells[statusColumn] = ` ${statuses.get(testId)} `;
      return cells.join('|');
    }).join('\n');
  }
  const synchronized = new Map(parseTestPlan(updated).map(test => [test.id, test.status]));
  requireThat(parsed.every(({ id }) => !statuses.has(id) || synchronized.get(id) === statuses.get(id)),
    'ARTIFACT_SYNC', 'Unable to update every current-cycle Test Plan status; durable result evidence is retained');
  return updated;
}

function planConflict(definition, tx, code, extra = {}) {
  return { repositoryId: artifactRepositoryId(definition.locator, tx.manifest),
    artifactId: artifactDocumentId(definition.locator), targetKind: definition.locator.kind, code, ...extra };
}
function ownershipConflict(definition, tx, store, dest, claim) {
  if (!dest.gitDir && store.cliHost === 'claude') return planConflict(definition, tx, 'NON_GIT_EXTERNAL_SYNC_REQUIRED');
  if (claim && !ownsPlan(claim, store, tx.metadata, artifactDocumentId(definition.locator))) {
    return planConflict(definition, tx, 'TEST_PLAN_OWNERSHIP_CONFLICT', {
      ownerHost: claim.host, ownerWorkItemId: claim.workItemId,
      ...(claim.workItemInstanceId ? { ownerWorkItemInstanceId: claim.workItemInstanceId } : {}),
    });
  }
  return null;
}
function conflictFields(conflicts, count) {
  const overflow = conflicts.length - count;
  return { ...(count ? { planSyncConflicts: conflicts.slice(0, count) } : {}),
    ...(overflow ? { planSyncConflictOverflowCount: overflow } : {}) };
}
async function planSyncDraft(tx, cycle, conflicts, retire) {
  const draft = { ...cycle, pendingPlanSync: conflicts.length > 0 };
  delete draft.planSyncConflicts;
  delete draft.planSyncConflictOverflowCount;
  if (!conflicts.length) {
    requireThat(await tx.canCommitWith([draft], retire), 'CAPACITY', 'Test Plan synchronization cannot fit; run sdlc prune before retrying');
    return draft;
  }
  for (let count = Math.min(conflicts.length, 16); count >= 0; count--) {
    const fields = conflictFields(conflicts, count);
    const candidate = { ...draft, ...fields };
    if (byteSize(fields) <= 2048 && await tx.canCommitWith([candidate], retire)) return candidate;
  }
  return await tx.canCommitWith([draft], retire) ? draft : null;
}
export async function synchronizeTestPlan(store, workItemId, {
  deferOnOwnershipConflict = true, ...transactionOptions
} = {}) {
  return store.transaction(workItemId, async tx => {
    const cycle = tx.get(tx.checkpoint.validationCycleRef);
    if (!cycle) return { synchronized: true, changed: false };
    const documents = await testPlanDocuments(store, workItemId, tx.manifest, tx.metadata);
    requireThat(documents.length > 0, 'ARTIFACT', 'The Test Plan locator is unavailable; evidence remains pending synchronization');
    const statuses = await livePlanStatuses(store, tx, cycle);
    const inspection = await inspectOwnershipMutations(store, tx.metadata, tx.all(), tx.checkpoint.policyGeneration);
    const conflicts = [], writes = [];
    for (const definition of documents) {
      const dest = await planDestination(definition.file);
      const interrupted = inspection.unresolved.find(marker => marker.canonicalPathDigest === dest.keyDigest);
      if (interrupted) {
        conflicts.push(planConflict(definition, tx, 'INTERRUPTED_OWNERSHIP_MUTATION',
          { interruptedDecisionId: interrupted.decisionId }));
        continue;
      }
      const updated = renderTestPlan(definition.contents, statuses);
      if (updated === definition.contents) continue;
      const conflict = ownershipConflict(definition, tx, store, dest, await readPlanClaim(dest));
      if (conflict) conflicts.push(conflict);
      else {
        validateRenderedTestPlanBudget(workItemId, definition.locatorKey, updated);
        writes.push({ definition, dest, updated });
      }
    }
    const ordering = (a, b) => a.repositoryId.localeCompare(b.repositoryId) || a.artifactId.localeCompare(b.artifactId);
    let draft = await planSyncDraft(tx, cycle, conflicts.sort(ordering), inspection.retire);
    requireThat(deferOnOwnershipConflict || !conflicts.length, 'CONFLICT', 'Test Plan ownership or external synchronization requires a prepared decision');
    let changed = false;
    for (const { definition, dest, updated } of writes) {
      const conflict = await withPlanDestinationLock(dest, async locked => {
        const claim = await readPlanClaim(locked);
        const conflict = ownershipConflict(definition, tx, store, locked, claim);
        if (conflict) return conflict;
        const live = (await readBytes(locked.canonicalPath, LIMITS.artifact)).toString('utf8');
        if (live === updated) return null;
        requireThat(live === definition.contents, 'ARTIFACT_SYNC', 'Test Plan changed before synchronization; no stale bytes were written');
        if (locked.gitDir && !claim) await createPlanClaim(store, tx.metadata, artifactDocumentId(definition.locator), locked);
        else if (claim) await refreshLegacyPlanClaim(claim, store, tx.metadata, artifactDocumentId(definition.locator), locked);
        await atomicWrite(locked.canonicalPath, updated);
        changed = true;
        return null;
      });
      requireThat(deferOnOwnershipConflict || !conflict, 'CONFLICT', 'Test Plan ownership changed before synchronization');
      if (conflict) {
        conflicts.push(conflict);
        draft = await planSyncDraft(tx, cycle, conflicts.sort(ordering), inspection.retire);
      }
    }
    const marker = planSyncMarker(store, workItemId);
    if (!draft) {
      let count = Math.min(conflicts.length, 16);
      while (byteSize(conflictFields(conflicts, count)) > 2048) count--;
      await writeJson(marker, { schemaVersion: 1, cycleId: cycle.id, pendingPlanSync: true,
        conflicts: conflicts.slice(0, count), overflowCount: conflicts.length - count }, { limit: LIMITS.record });
      return tx.abortLedgerCommit({ synchronized: false, deferred: true, conflicts });
    }
    delete cycle.planSyncConflicts;
    delete cycle.planSyncConflictOverflowCount;
    Object.assign(cycle, draft);
    tx.put(cycle);
    stageOwnershipCleanup(store, tx, inspection);
    if (await exists(marker)) tx.afterCommit(() => fs.rm(marker, { force: true }));
    return conflicts.length ? { synchronized: false, deferred: true, conflicts } : { synchronized: true, changed };
  }, { ...transactionOptions, allowNoLedgerCommit: true });
}
export async function loadConfig(metadata, repositoryId) {
  const member = metadata.members.find(m => m.repositoryId === repositoryId);
  requireThat(member, 'BINDING', 'Unknown repository configuration');
  const config = await readJson(await safePath(member.root, '.sdlc/config.json'), { optional: true }) ?? {};
  object(config, ['schemaVersion', 'defaultBranch', 'remote', 'commands', 'environments',
    'environmentMappings', 'toolAdapters', 'artifactLocations']);
  safeRecord(config, LIMITS.checkpoint);
  if (config.defaultBranch) requireThat(config.defaultBranch.startsWith('refs/heads/'), 'CONFIG', 'defaultBranch must be a full ref resolved from repository policy');
  if (config.remote !== undefined) validateRemoteName(config.remote);
  for (const command of config.commands ?? []) {
    object(command, ['command', 'action', 'platforms', 'shell'], ['command', 'action']);
    text(command.command, 'configured command', 4096);
    if (command.platforms) {
      strings(command.platforms, 'configured command platforms');
      requireThat(command.platforms.length > 0 &&
        command.platforms.every(platform => HOST_PLATFORMS.includes(platform)),
      'CONFIG', 'Configured command platforms must be darwin, win32, or linux');
    }
    if (command.shell) choice(command.shell, SHELL_FAMILIES, 'configured command shell');
  }
  for (const [environment, policy] of Object.entries(config.environments ?? {})) {
    choice(environment, ['DEV', 'STAGING', 'PROD'], 'environment');
    object(policy, ['target', 'configDigest', 'buildPipeline',
      'deployPipeline', 'allowedStages', 'pr', 'tests', 'artifact',
      'execution'], ['target', 'configDigest']);
    text(policy.target, 'target'); text(policy.configDigest, 'configuration revision');
    strings(policy.allowedStages ?? [environment], 'allowed stages');
    if (policy.execution !== undefined) {
      requireThat(environment === 'STAGING', 'CONFIG',
        'Execution owner/location policy is supported only for STAGING');
      object(policy.execution, ['owner', 'locations'],
        ['owner', 'locations']);
      choice(policy.execution.owner, STAGING_OWNERS,
        'STAGING execution owner');
      strings(policy.execution.locations, 'STAGING execution locations');
      requireThat(policy.execution.locations.length > 0 &&
        new Set(policy.execution.locations).size ===
          policy.execution.locations.length,
      'CONFIG',
      'STAGING execution locations must be nonempty and unique');
    }
    if (environment === 'PROD' && (policy.pr?.required === false || policy.pr?.validation === false)) {
      config.detectedConflicts = [{ rule: 'configuration-prod-policy', environment: 'PROD',
        reason: 'Repository configuration disables required PROD PR validation; correct the configuration or capture explicit scoped overrides.' }];
    }
  }
  const mappingKeys = new Set();
  for (const mapping of config.environmentMappings ?? []) {
    object(mapping, ['provider', 'pipeline', 'label', 'environment', 'target',
      'configDigest'], ['provider', 'pipeline', 'label', 'environment', 'target',
      'configDigest']);
    for (const field of ['provider', 'pipeline', 'label', 'target',
      'configDigest']) {
      text(mapping[field], `environment mapping ${field}`);
    }
    choice(mapping.environment, ['DEV', 'STAGING', 'PROD'],
      'mapped environment');
    const key = [mapping.provider, mapping.pipeline, mapping.label,
      mapping.target, mapping.configDigest].join('\u0000');
    requireThat(!mappingKeys.has(key), 'CONFIG',
      'Environment mappings must have unique provider/pipeline/label/target/configuration scope');
    mappingKeys.add(key);
  }
  requireThat(config.toolAdapters === undefined ||
    Array.isArray(config.toolAdapters), 'CONFIG',
  'Tool adapters must be a list of complete argument contracts');
  for (const adapter of config.toolAdapters ?? []) {
    validateToolAdapter(adapter);
  }
  return config;
}
