import path from 'node:path';
import { LIMITS, budget, canonical, choice, digest, id, object, parseJson,
  requireThat, safeRecord, text } from './core.mjs';
import { atomicWrite, canonicalPath, exists, readBytes } from './files.mjs';
import { sameNativePath } from './platform.mjs';
import { STAGING_OWNERS } from './staging.mjs';
import { validateRetainedPayload } from './validation-evidence.mjs';

const catalogs = new WeakMap();
const hashPattern = /^[a-f0-9]{64}$/u;
export const OUTCOME_PAGE_SIZE = 64;

export function validateObjectReference(ref) {
  object(ref, ['sha256', 'bytes'], ['sha256', 'bytes']);
  requireThat(hashPattern.test(ref.sha256) && Number.isSafeInteger(ref.bytes) &&
    ref.bytes > 0 && ref.bytes <= LIMITS.artifact, 'SCHEMA', 'Invalid immutable validation reference');
  return ref;
}
export function validationObjectPath(store, workItemId, ref) {
  validateObjectReference(ref);
  return path.join(store.workPath(workItemId), 'validation', 'objects', `${ref.sha256}.json`);
}
export function objectReference(value) {
  const bytes = Buffer.from(canonical(value));
  budget(value, LIMITS.artifact, 'Immutable validation object');
  return { sha256: digest(bytes), bytes: bytes.length };
}
export function stageValidationObject(context, value) {
  validateSafeObject(value);
  const ref = objectReference(value);
  requireThat(context.validationObjects instanceof Map, 'RECOVERY',
    'Validation object staging requires a prepared transaction');
  context.validationObjects.set(ref.sha256, Buffer.from(canonical(value)));
  return ref;
}
async function readUncachedValidationObject(store, workItemId, ref, context) {
  const file = validationObjectPath(store, workItemId, ref);
  const staged = context?.validationObjects?.get(ref.sha256);
  if (staged !== undefined && staged !== null) {
    requireThat(sameNativePath(await canonicalPath(file), file), 'PATH',
      'Validation storage cannot traverse links');
  }
  const bytes = staged ?? await readBytes(file, LIMITS.artifact);
  requireThat(bytes.length === ref.bytes && digest(bytes) === ref.sha256,
    'DIGEST', 'Immutable validation object bytes differ from their reference');
  let contents;
  try { contents = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { requireThat(false, 'JSON', 'Validation objects require valid UTF-8'); }
  const value = parseJson(contents, LIMITS.artifact);
  requireThat(value.workItemId === workItemId, 'BINDING',
    'Immutable validation object belongs to another work item');
  validateSafeObject(value);
  return { value, bytes: bytes.length };
}
function publishValidationObject(context, ref, checked) {
  if (context) {
    context.validationReadObjects ??= new Map();
    context.validationReadObjects.set(ref.sha256,
      { bytes: checked.bytes, value: structuredClone(checked.value) });
  }
  return checked.value;
}
export async function readValidationObject(store, workItemId, ref, context) {
  validateObjectReference(ref);
  const cached = context?.validationReadObjects?.get(ref.sha256);
  if (cached) {
    requireThat(cached.bytes === ref.bytes, 'DIGEST', 'Reference length differs from checked object bytes');
    return structuredClone(cached.value);
  }
  const checked = await readUncachedValidationObject(store, workItemId, ref, context);
  return publishValidationObject(context, ref, checked);
}
export async function prepareValidationObjectRead(store, workItemId, ref, context) {
  requireThat(context && typeof context === 'object', 'RECOVERY',
    'Prepared validation reads require their owning invocation context');
  let boundRef;
  let result;
  try {
    validateObjectReference(ref);
    boundRef = { sha256: ref.sha256, bytes: ref.bytes };
    const staged = context.validationObjects?.get(boundRef.sha256);
    if (context.validationReadObjects?.get(boundRef.sha256) ||
        staged !== undefined && staged !== null) result = { status: 'deferred' };
    else result = { status: 'fulfilled',
      value: await readUncachedValidationObject(store, workItemId, boundRef) };
  } catch (reason) { result = { status: 'rejected', reason }; }
  let consumed = false;
  const consume = async (selectedRef, selectedContext) => {
    requireThat(!consumed, 'RECOVERY', 'Prepared validation reads can only be consumed once');
    consumed = true;
    try {
      requireThat(selectedContext === context, 'BINDING',
        'Prepared validation read belongs to another invocation context');
      validateObjectReference(selectedRef);
      requireThat(boundRef && selectedRef.sha256 === boundRef.sha256 &&
        selectedRef.bytes === boundRef.bytes, 'BINDING',
      'Prepared validation read belongs to another immutable reference');
      const staged = context.validationObjects?.get(selectedRef.sha256);
      // Earlier ordered replay remains authoritative, even over a failed preparation.
      if (context.validationReadObjects?.get(selectedRef.sha256) ||
          staged !== undefined && staged !== null || result.status === 'deferred') {
        return readValidationObject(store, workItemId, selectedRef, context);
      }
      if (result.status === 'rejected') throw result.reason;
      return publishValidationObject(context, selectedRef, result.value);
    } finally { result = undefined; }
  };
  Object.defineProperty(consume, 'projectAssertionPage', { value: selectedContext => {
    requireThat(!consumed, 'RECOVERY', 'Consumed validation reads cannot project dependencies');
    requireThat(selectedContext === context, 'BINDING',
      'Prepared validation read belongs to another invocation context');
    if (result.status !== 'fulfilled') return;
    const projection = { bytes: result.value.bytes };
    const payload = result.value.value;
    const admission = payload.content;
    if (payload.kind !== 'execution-payload' || admission?.kind !== 'normalized-case-admission' ||
        !Array.isArray(admission.assertionPageRefs) || !admission.assertionPageRefs.length) return projection;
    try {
      validateObjectReference(admission.importRef);
      validateObjectReference(admission.assertionPageRefs[0]);
    } catch { return projection; }
    return { ...projection, importRef: { ...admission.importRef },
      ref: { ...admission.assertionPageRefs[0] } };
  } });
  return consume;
}
function validateSafeObject(value) {
  if (value.kind === 'execution-payload') {
    budget(value, LIMITS.artifact, 'Retained execution payload');
    validateRetainedPayload(value);
  } else safeRecord(value, LIMITS.artifact);
}
export async function flushValidationObjects(store, workItemId, context) {
  const entries = context.validationObjects.entries();
  while (true) {
    const batch = [];
    for (let index = 0; index < 4; index++) {
      const entry = entries.next();
      if (entry.done) break;
      batch.push(entry.value);
    }
    if (!batch.length) return;
    // Independent immutable objects drain before ordered faults or a transaction commit.
    const results = await Promise.allSettled(batch.map(async ([sha256, bytes]) => {
      const ref = { sha256, bytes: bytes.length };
      const file = validationObjectPath(store, workItemId, ref);
      if (!await exists(file)) await atomicWrite(file, bytes);
      await readValidationObject(store, workItemId, ref);
    }));
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
      await store.fault('validation:object');
    }
  }
}
export function validateTestDefinitions(tests, { inline = false, requireUnitFirst = true } = {}) {
  requireThat(typeof requireUnitFirst === 'boolean', 'INPUT', 'Invalid definition validation policy');
  requireThat(Array.isArray(tests) && tests.length > 0 &&
    (!inline || tests.length <= 100), 'INPUT',
  inline ? 'Provide 1..100 required test definitions' : 'Provide complete required test definitions');
  requireThat(new Set(tests.map(test => test.id)).size === tests.length, 'INPUT', 'Duplicate test ID');
  for (const test of tests) {
    object(test, ['id', 'environment', 'level', 'checkpoint', 'mode', 'owner',
      'location', 'implementation', 'expected'],
    ['id', 'environment', 'level', 'checkpoint', 'mode', 'owner', 'location', 'implementation', 'expected']);
    id(test.id);
    choice(test.environment, ['local', 'DEV', 'STAGING'], 'test environment');
    choice(test.checkpoint, ['pre-review', 'review', 'post-review', 'DEV', 'STAGING'], 'test checkpoint');
    requireThat((test.environment === 'DEV') === (test.checkpoint === 'DEV') &&
      (test.environment === 'STAGING') === (test.checkpoint === 'STAGING') &&
      (test.environment === 'local') === ['pre-review', 'review', 'post-review'].includes(test.checkpoint),
    'INPUT', 'Test checkpoint must match its execution environment');
    choice(test.mode, ['automated', 'semi-automated', 'manual'], 'test mode');
    choice(test.owner, STAGING_OWNERS, 'test execution owner');
    for (const field of ['level', 'location', 'implementation']) text(test[field], field, 500);
    text(test.expected, 'expected', 2000);
    if (test.mode === 'manual') requireThat(test.owner === 'user', 'HOST', 'Manual tests belong to the user');
  }
  requireThat(!requireUnitFirst || tests.some(test => test.checkpoint === 'pre-review' && [UNDECIDED, 'unit'].includes(test.level)),
    'INPUT', 'The required pre-Review local sequence must begin with unit tests');
}
export function buildTestCatalog(workItemId, specification) {
  id(workItemId);
  validateTestDefinitions(specification.tests);
  const catalog = { schemaVersion: 1, kind: 'test-catalog', workItemId,
    testSpecDigest: specification.digest, bindings: specification.bindings,
    traceability: specification.traceability ?? specification.tests.map(test =>
      ({ testId: test.id, requirements: [], conditions: [] })),
    tests: [...specification.tests].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0) };
  validateTestCatalog(catalog, workItemId);
  safeRecord(catalog, LIMITS.artifact);
  return catalog;
}
export function validateTestCatalog(catalog, workItemId) {
  object(catalog, ['schemaVersion', 'kind', 'workItemId', 'testSpecDigest', 'bindings', 'traceability', 'tests'],
    ['schemaVersion', 'kind', 'workItemId', 'testSpecDigest', 'bindings', 'traceability', 'tests']);
  requireThat(catalog.schemaVersion === 1 && catalog.kind === 'test-catalog',
    'SCHEMA', 'Unsupported test catalog');
  requireThat(catalog.workItemId === workItemId, 'BINDING', 'Catalog belongs to another work item');
  requireThat(hashPattern.test(catalog.testSpecDigest) && Array.isArray(catalog.bindings) &&
    catalog.bindings.length > 0 && Array.isArray(catalog.traceability), 'SCHEMA', 'Invalid catalog source bindings');
  validateTestDefinitions(catalog.tests);
  requireThat(catalog.traceability.length === catalog.tests.length &&
    new Set(catalog.traceability.map(item => item.testId)).size === catalog.tests.length &&
    catalog.traceability.every(item => catalog.tests.some(test => test.id === item.testId) &&
      Array.isArray(item.requirements) && Array.isArray(item.conditions)),
  'SCHEMA', 'Catalog traceability must cover every execution ID exactly');
  requireThat(catalog.tests.every((test, index) => !index ||
    catalog.tests[index - 1].id < test.id), 'SCHEMA', 'Catalog IDs must have deterministic unique ordering');
  return catalog;
}
export function bindCycleCatalog(cycle, catalog) {
  validateTestCatalog(catalog, cycle.workItemId);
  requireThat(catalog.testSpecDigest === cycle.testSpecDigest, 'STALE', 'Catalog specification differs from its cycle');
  catalogs.set(cycle, catalog);
}
export function cycleCatalog(cycle) {
  const catalog = catalogs.get(cycle);
  requireThat(catalog, 'EVIDENCE', 'Referenced validation catalog is not prepared');
  return catalog;
}
/** The level of a planned test for which nobody decided yet how it runs. */
export const UNDECIDED = 'undecided';
const KINDS = {
  unit: { level: 'unit' },
  local: { level: 'integration' },
  observed: { level: 'integration', mode: 'semi-automated' },
  runtime: { level: 'runtime', checkpoint: 'post-review' },
  DEV: { level: 'runtime', checkpoint: 'DEV', environment: 'DEV' },
  STAGING: { level: 'staging', checkpoint: 'STAGING', environment: 'STAGING' },
};
export const TEST_KINDS = Object.freeze(Object.keys(KINDS));
/** The tests as the Test Plan defines them. */
export function plannedTests(cycle) {
  if (!cycle) return [];
  return cycle.storageVersion === 2 ? cycleCatalog(cycle).tests : cycle.tests;
}
const decidedTests = new WeakMap();
/** The tests of the Test Plan, each with the way in which it runs as soon as that is decided. */
export function cycleTests(cycle) {
  const planned = plannedTests(cycle);
  if (!cycle?.testKinds) return planned;
  const known = decidedTests.get(cycle.testKinds);
  if (known?.planned === planned) return known.tests;
  const kinds = new Map(Object.entries(cycle.testKinds).flatMap(([kind, testIds]) => testIds.map(testId => [testId, kind])));
  const tests = planned.map(test => {
    const kind = test.level === UNDECIDED && kinds.get(test.id);
    return kind ? { ...test, ...KINDS[kind], ...(kind === 'STAGING' ? cycle.stagingExecution : {}) } : test;
  });
  decidedTests.set(cycle.testKinds, { planned, tests });
  return tests;
}
export function testKind(cycle, testId) {
  return Object.entries(cycle.testKinds ?? {}).find(([, testIds]) => testIds.includes(testId))?.[0] ?? null;
}
/** The kinds with these tests moved to one of them. A new object, because `cycleTests` remembers the old one. */
export function withTestKind(kinds, kind, testIds) {
  const moved = Object.entries(kinds ?? {}).map(([name, ids]) => [name, ids.filter(testId => !testIds.includes(testId))])
    .filter(([name, ids]) => ids.length && name !== kind);
  return Object.fromEntries([...moved, [kind, [...new Set([...(kinds?.[kind] ?? []), ...testIds])].sort()]]);
}
export function validateTestKinds(kinds) {
  requireThat(kinds?.constructor === Object && Object.keys(kinds).every(kind => TEST_KINDS.includes(kind)) &&
    Object.values(kinds).every(testIds => Array.isArray(testIds) && testIds.length > 0),
  'SCHEMA', 'Invalid kinds of tests in a validation cycle');
  const testIds = Object.values(kinds).flat();
  requireThat(new Set(testIds.map(testId => id(testId))).size === testIds.length, 'SCHEMA', 'A test has two kinds');
}
export function catalogBindingDigest(specification) {
  return digest(specification.bindings.map(({ snapshotRef, ...binding }) => binding));
}
export function requireCatalogSpecification(cycle, specification) {
  if (cycle.storageVersion !== 2) return;
  requireThat(cycle.testSpecDigest === specification.digest &&
    catalogBindingDigest(cycleCatalog(cycle)) === catalogBindingDigest(specification),
  'STALE', 'Canonical catalog source or specification changed; restart validation');
}
