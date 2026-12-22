import { currentCycle } from './authority.mjs';
import { digest, id, object, requireThat, text } from './core.mjs';
import { runCoverageCommand } from './coverage-cli.mjs';
import { PR_BODY_MAX_BYTES, readCoverageSection } from './coverage.mjs';
import { automaticReviewMode, inspectAutomaticCandidateReview, readDocReviewSession } from './doc-review.mjs';
import { validateBinding } from './git.mjs';
import { supportsAtomicPrDescriptionDraft } from './host-invocations.mjs';
import { isEarlyDraft } from './policy.mjs';
import { appendRuntimeCleanupDisclosure, evaluateRuntimeValidation, latestRuntimeDraftReport,
  qualifyingRuntimeReview, runtimeCleanupDisclosure, runtimeDraftPeerCleanupMatches,
  runtimeDraftPreparationCurrent, runtimeDraftReviewMatches } from './runtime-validation.mjs';

export const PR_DESCRIPTION_FIELDS = Object.freeze([
  'descriptionDigest', 'coverageDigest', 'previousDescriptionDigest', 'descriptionVersion',
]);

const PR_ACTION_FIELDS = [
  'class', 'repositoryId', 'provider', 'localRepositoryPath', 'remoteRepositoryURL',
  'sourceRepositoryURL', 'sourceRef', 'targetRef', 'sourceRevision', 'targetRevision',
  'draft', 'target', 'prId', ...PR_DESCRIPTION_FIELDS,
];
const RUNTIME_END = '<!-- /sdlc-runtime -->';
const RUNTIME_SECTION_MAX_BYTES = 4096;

function runtimeSectionRange(body) {
  const starts = [...body.matchAll(/^<!--[ \t]*sdlc-runtime:[^\r\n]*/gmu)];
  const ends = [...body.matchAll(/^<!--[ \t]*\/sdlc-runtime\b[^\r\n]*/gmu)];
  if (!starts.length && !ends.length) return null;
  const start = starts[0];
  const end = ends[0];
  const report = /^<!-- sdlc-runtime:v1 ([A-Za-z0-9][A-Za-z0-9._-]{0,99}) -->$/u
    .exec(start?.[0]);
  const cleanup = /^<!-- sdlc-runtime:cleanup-v1 ([a-f0-9]{64}) -->$/u.exec(start?.[0]);
  requireThat(starts.length === 1 && ends.length === 1 && (report || cleanup) &&
    end[0] === RUNTIME_END && start.index < end.index, 'EVIDENCE',
  'PR description needs exactly one complete owned runtime section');
  return { start: start.index, end: end.index + end[0].length,
    runtimeReportId: report?.[1], runtimeCleanupDigest: cleanup?.[1] };
}

export async function requireCurrentPrRuntimeReport(store, state, { repositoryId, sourceRevision, runtimeReportId }) {
  id(runtimeReportId, 'runtime draft report ID');
  const records = state.all?.() ?? state.records;
  const cycle = currentCycle(records, state.checkpoint);
  const report = latestRuntimeDraftReport(records, repositoryId);
  requireThat(report?.id === runtimeReportId && report.sourceRevision === sourceRevision &&
    report.cycleId === cycle?.id, 'STALE',
  'Prepare the latest runtime draft report for the current source and validation cycle');
  requireThat(report.runtimeReport.attempt.status !== 'Preparing', 'EVIDENCE',
    'Record the runtime attempt and teardown outcome before publishing a draft');
  const review = qualifyingRuntimeReview(cycle, records, store.clock);
  requireThat(runtimeDraftReviewMatches(report, review) &&
    await runtimeDraftPreparationCurrent(store, report, cycle, records), 'STALE',
    'Prepare a fresh runtime draft report after the current qualifying candidate Review and any linked preparation');
  requireThat(runtimeDraftPeerCleanupMatches(report, records), 'STALE',
    'Outstanding cleanup in other work-item members changed; refresh the draft report before publication');
  const evidenceDigest = report.runtimeReport.runtimeEvidenceDigest;
  if (evidenceDigest !== undefined) requireThat(
    evaluateRuntimeValidation(cycle, records, store.clock).evidenceDigest === evidenceDigest, 'STALE',
    'Runtime pass evidence changed; refresh the draft report before publication');
  return report;
}

export async function requirePrReviewEvidence(store, state, action, {
  requireCurrentReview = action === undefined,
} = {}) {
  const cycle = currentCycle(state.all?.() ?? state.records, state.checkpoint);
  const requireComparedTarget = action && cycle?.automaticReview && !isEarlyDraft(state, action);
  if (!requireComparedTarget && !requireCurrentReview) return;
  const { review, comparisonBases } = await inspectAutomaticCandidateReview(store, state, cycle);
  requireThat(review, 'STALE',
    'Candidate or specification changed; obtain fresh candidate Review and a runtime draft report');
  if (requireComparedTarget) {
    const comparison = comparisonBases?.find(item => item.repositoryId === action.repositoryId);
    requireThat(comparison && comparison.targetRepositoryURL === action.remoteRepositoryURL &&
      comparison.targetRef === action.targetRef && comparison.targetRevision === action.targetRevision, 'STALE',
    'Automatic PR target must match the independently reviewed hosted target branch and revision');
  }
}

export async function requiresPrRuntimeReport(store, state, action, sessionId) {
  if (!['pr-create', 'pr-update'].includes(action.class) ||
      action.draft !== true || isEarlyDraft(state, action)) return false;
  const records = state.all?.() ?? state.records;
  const cycle = currentCycle(records, state.checkpoint);
  // A credited opt-out takes effect for publication after recovery starts an interactive cycle.
  return cycle?.automaticReview === true ||
    automaticReviewMode(records, state.checkpoint, cycle,
      sessionId ? await readDocReviewSession(store, sessionId) : null);
}

function intentMatchesAction(intent, action) {
  return intent?.type === 'pr-intent' &&
    (intent.operationId === undefined || intent.operationId === action.operationId) &&
    PR_ACTION_FIELDS.every(field => intent[field] === action[field]);
}

export function currentDraftCleanup(store, state, repositoryId) {
  return runtimeCleanupDisclosure(store, state.all?.() ?? state.records, state.metadata.workItemId, repositoryId);
}

export function requirePrDraftCleanupBinding(cleanup, binding) {
  requireThat(!cleanup || binding?.descriptionDigest !== undefined, 'EVIDENCE',
    'Draft publication requires an exact description intent disclosing outstanding runtime cleanup');
  requireThat(binding?.runtimeCleanupDigest === cleanup?.digest, 'STALE',
    'Outstanding runtime cleanup changed; refresh the draft description and its exact publication authority');
}

export async function requirePrOperationRuntimeDescription(store, state, action, sessionId, intent) {
  if (!['pr-create', 'pr-update'].includes(action.class)) return;
  const required = await requiresPrRuntimeReport(store, state, action, sessionId);
  const records = state.all?.() ?? state.records;
  const matches = records.filter(record => intentMatchesAction(record, action));
  const selected = intent ?? matches.find(record => record.runtimeReportId !== undefined) ?? matches[0];
  requireThat(!required || selected?.runtimeReportId !== undefined, 'EVIDENCE',
    'Automatic draft publication requires an exact description intent with the current runtime draft report ID');
  const hasReport = Boolean(action.descriptionDigest && selected?.runtimeReportId !== undefined);
  if (action.descriptionDigest) {
    requireThat(intentMatchesAction(selected, action), 'EVIDENCE',
      'Description publication requires the exact prepared PR intent');
    if (hasReport) await requireCurrentPrRuntimeReport(store, state, selected);
  }
  if (action.draft === true) requirePrDraftCleanupBinding(
    await currentDraftCleanup(store, state, action.repositoryId), action.descriptionDigest ? selected : undefined);
  await requirePrReviewEvidence(store, state, action, { requireCurrentReview: hasReport });
}

function isPrDescriptionUpdate(action) {
  return action.class === 'pr-update' && action.descriptionDigest !== undefined;
}

export function requirePrDescriptionAtomicContract(action, adapterContract) {
  const required = isPrDescriptionUpdate(action);
  requireThat(!required || supportsAtomicPrDescriptionDraft(adapterContract), 'ADAPTER',
    'Updating a managed PR description requires a trusted host adapter with an atomic provider condition on the exact PR draft state. The CLI and the bundled GitHub adapter do not provide one: leave the PR unchanged and give the refreshed description to the user');
  return required;
}

export function requirePrDescriptionRequest(action, classified) {
  if (!action.descriptionDigest) return;
  requireThat(classified.length === 1 && classified[0].class === action.class &&
    PR_DESCRIPTION_FIELDS.every(field => classified[0][field] === action[field]), 'OPERATION',
  'The exact provider request must bind the prepared description fields');
  if (isPrDescriptionUpdate(action)) requireThat(
    classified[0].prId === action.prId && classified[0].draft === action.draft, 'OPERATION',
    'The exact provider request must bind the PR ID and expected draft state');
}

async function runtimeBlock(store, state, identity, cleanup) {
  const report = await requireCurrentPrRuntimeReport(store, state, identity);
  const section = text(appendRuntimeCleanupDisclosure(report.section, cleanup),
    'runtime draft section', RUNTIME_SECTION_MAX_BYTES);
  requireThat(!runtimeSectionRange(section), 'EVIDENCE',
    'Runtime draft report cannot contain an owned section marker');
  const block = `<!-- sdlc-runtime:v1 ${report.id} -->\n${section}\n${RUNTIME_END}`;
  requireThat(Buffer.byteLength(block) <= RUNTIME_SECTION_MAX_BYTES, 'CAPACITY',
    'Owned runtime section exceeds 4 KiB');
  return block;
}

function cleanupBlock(cleanup) {
  return `<!-- sdlc-runtime:cleanup-v1 ${cleanup.digest} -->\n## Runtime cleanup disclosure\n\n${cleanup.section}\n${RUNTIME_END}`;
}

function replaceRuntimeSection(body, range, block) {
  const result = range?.start === 0 && /^(?:\r?\n){2}/u.test(body.slice(range.end)) ?
    block + body.slice(range.end) :
    `${block}\n\n${range ? body.slice(0, range.start) + body.slice(range.end) : body}`;
  requireThat(Buffer.byteLength(result) <= PR_BODY_MAX_BYTES, 'CAPACITY',
    'PR description with the runtime section exceeds 64 KiB');
  return result;
}

function runtimeSectionBytes(body, range = runtimeSectionRange(body)) {
  return range ? body.slice(range.start, range.end) : undefined;
}

function removeRuntimeSection(body, range) {
  const after = body.slice(range.end);
  return body.slice(0, range.start) + (range.start === 0 ? after.replace(/^(?:\r?\n){2}/u, '') : after);
}

export async function validatePrRuntimeSection(store, state, {
  body, originalBody, repositoryId, sourceRevision, draft, class: actionClass,
}, cleanup) {
  const range = runtimeSectionRange(body);
  if (!range) return {};
  if (draft === false && actionClass === 'pr-update') {
    requireThat(runtimeSectionBytes(body, range) === runtimeSectionBytes(originalBody),
      'EVIDENCE', 'A non-draft update may only retain the exact provider-original runtime section');
    return {};
  }
  requireThat(draft === true, 'EVIDENCE', 'Runtime draft reports are only for draft PRs');
  const { runtimeReportId, runtimeCleanupDigest } = range;
  if (runtimeCleanupDigest !== undefined) requireThat(runtimeCleanupDigest === cleanup?.digest,
    'STALE', 'Outstanding runtime cleanup changed; refresh the draft description and its exact publication authority');
  const block = runtimeReportId !== undefined ?
    await runtimeBlock(store, state, { repositoryId, sourceRevision, runtimeReportId }, cleanup) :
    cleanupBlock(cleanup);
  requireThat(range.start === 0 && body.slice(0, range.end) === block &&
    /^(?:\r?\n){2}/u.test(body.slice(range.end)), 'EVIDENCE',
  'Description must start with the exact current owned runtime section');
  return { ...(runtimeReportId === undefined ? {} : { runtimeReportId }),
    ...(cleanup ? { runtimeCleanupDigest: cleanup.digest } : {}) };
}

export function prDescriptionWriteConflicts(proposed, previous) {
  if (proposed.id === previous.id ||
      !['pr-create', 'pr-update'].includes(proposed.class) ||
      !['pr-create', 'pr-update'].includes(previous.class) ||
      !['dispatching', 'submitted', 'running', 'uncertain'].includes(previous.status) ||
      proposed.action?.descriptionDigest === undefined &&
        previous.action?.descriptionDigest === undefined) return false;
  const left = proposed.action;
  const right = previous.action ?? {};
  if (!['repositoryId', 'provider', 'localRepositoryPath', 'remoteRepositoryURL']
    .every(field => left[field] === right[field])) return false;
  if (proposed.class === 'pr-update' && previous.class === 'pr-update') {
    return left.prId === right.prId;
  }
  return ['sourceRepositoryURL', 'sourceRef', 'targetRef']
    .every(field => left[field] === right[field]);
}

export function validatePrDescriptionBinding(value, actionClass) {
  object(value, PR_DESCRIPTION_FIELDS, ['descriptionDigest', 'coverageDigest']);
  requireThat(['pr-create', 'pr-update'].includes(actionClass), 'INPUT',
    'Description publication requires a PR create or update');
  for (const field of ['descriptionDigest', 'coverageDigest', 'previousDescriptionDigest']) {
    if (value[field] !== undefined) requireThat(
      typeof value[field] === 'string' && /^[a-f0-9]{64}$/u.test(value[field]),
      'INPUT', `Invalid ${field}`);
  }
  if (actionClass === 'pr-update') {
    text(value.descriptionVersion, 'current PR description version', 200);
    requireThat(value.previousDescriptionDigest !== undefined, 'INPUT',
      'PR update requires the previously read description digest');
  } else requireThat(value.previousDescriptionDigest === undefined &&
    value.descriptionVersion === undefined, 'INPUT',
  'PR creation cannot name an existing description version');
  return value;
}

export function validatePrDescriptionAction(action) {
  const fields = PR_DESCRIPTION_FIELDS.filter(field => action[field] !== undefined);
  if (!fields.length) return;
  validatePrDescriptionBinding(Object.fromEntries(fields.map(field =>
    [field, action[field]])), action.class);
  const allowed = ['class', 'repositoryId', 'provider', 'localRepositoryPath',
    'remoteRepositoryURL', 'sourceRepositoryURL', 'sourceRef', 'targetRef',
    'sourceRevision', 'targetRevision', 'draft', 'target', 'prId', 'operationId',
    'earlyDraft', 'paths', 'outOfScope', 'itemId', 'externalPermission',
    'candidateDigest', 'testSpecDigest', ...PR_DESCRIPTION_FIELDS];
  requireThat(Object.keys(action).every(field => allowed.includes(field)), 'INPUT',
    'Coverage description authority cannot authorize other PR fields or effects');
}

// The body is a transient host handoff. Only the small binding goes into records.
export async function preparePrDescription(store, input) {
  object(input, ['workItemId', 'repositoryId', 'sourceRevision', 'class', 'body',
    'descriptionVersion', 'runtimeReportId', 'draft', 'removeRuntimeSection'],
  ['workItemId', 'repositoryId', 'sourceRevision', 'class', 'body']);
  requireThat(input.draft === undefined || typeof input.draft === 'boolean', 'INPUT',
    'Description draft state must be explicit when supplied');
  const promotedUpdate = input.class === 'pr-update' && input.draft === false;
  requireThat(input.removeRuntimeSection === undefined ||
    input.removeRuntimeSection === true && promotedUpdate, 'INPUT',
  'Only a non-draft PR update may explicitly remove the original runtime section');
  requireThat(input.runtimeReportId === undefined || input.draft !== false, 'EVIDENCE',
    'Runtime draft reports are only for draft PRs');
  const { metadata } = await store.manifest(input.workItemId);
  const member = metadata.members.find(item => item.repositoryId === input.repositoryId);
  requireThat(member, 'BINDING', 'Description source must be a bound member');
  requireThat((await validateBinding(member)).head === input.sourceRevision, 'STALE',
    'Description source differs from the current bound commit');
  const { result } = await runCoverageCommand(store, {
    subcommand: 'prepare', cwd: member.root, flags: {},
    input: { workItemId: input.workItemId, repositoryId: input.repositoryId, body: input.body },
  });
  requireThat(result.sourceMatches && result.metadata.sourceRevision === input.sourceRevision,
    'STALE', 'Commit the canonical definitions before preparing publication metadata');
  const runtime = runtimeSectionRange(result.body);
  requireThat(runtimeSectionBytes(result.body, runtime) === runtimeSectionBytes(input.body),
    'EVIDENCE', 'Owned runtime and Requirements Coverage sections cannot overlap');
  const draftUpdate = input.class === 'pr-update' && input.draft === true;
  requireThat(!runtime || promotedUpdate || draftUpdate || input.runtimeReportId !== undefined, 'EVIDENCE',
    'Only an existing PR update or the current runtime report may replace an owned runtime section');
  requireThat(!input.removeRuntimeSection || runtime, 'EVIDENCE',
    'The provider-original description has no runtime section to remove');
  let body = input.removeRuntimeSection ? removeRuntimeSection(result.body, runtime) : result.body;
  const state = input.runtimeReportId !== undefined || input.draft === true ?
    await store.load(input.workItemId) : undefined;
  const cleanup = state && await currentDraftCleanup(store, state, input.repositoryId);
  if (input.runtimeReportId !== undefined) {
    const block = await runtimeBlock(store, state, input, cleanup);
    await requirePrReviewEvidence(store, state);
    body = replaceRuntimeSection(body, runtime, block);
  } else if (cleanup) {
    body = replaceRuntimeSection(body, runtime, cleanupBlock(cleanup));
  } else if (draftUpdate && runtime) {
    body = removeRuntimeSection(body, runtime);
  }
  const coverageDigest = digest(result.metadata);
  if (runtime) requireThat(digest(readCoverageSection(body)) === coverageDigest, 'EVIDENCE',
    'Owned runtime and Requirements Coverage sections cannot overlap');
  const binding = {
    descriptionDigest: digest(body),
    coverageDigest,
    ...(input.class === 'pr-update' ? {
      // Provider compare-and-swap binds the observed bytes, not the rendered description.
      previousDescriptionDigest: digest(input.body),
      descriptionVersion: input.descriptionVersion,
    } : {}),
  };
  requireThat(input.class !== 'pr-create' || input.descriptionVersion === undefined,
    'INPUT', 'PR creation cannot name an existing description version');
  validatePrDescriptionBinding(binding, input.class);
  return {
    body, binding, diagnostics: result.diagnostics,
    uncovered: result.uncovered,
    authority: 'Declaration only; this handoff grants no publication permission or test credit',
  };
}

function intentMatchesOperation(intent, operation) {
  return operation?.type === 'operation' && intentMatchesAction(intent, operation.action) &&
    operation.class === intent.class &&
    operation.intendedOutcome?.family === 'pull-request' &&
    operation.action.operationId === operation.id;
}

export function matchesPrDescriptionOperationOutcome(intent, operation) {
  if (!intentMatchesOperation(intent, operation) ||
      operation.workItemId !== intent.workItemId) return false;
  const { target, requested, actionClass } = operation.intendedOutcome;
  return intentMatchesAction(intent, {
    ...target, ...requested, class: actionClass, operationId: operation.id,
  });
}

function observedPrMatches(intent, pr) {
  return pr?.state === 'active' &&
    ['provider', 'connection', 'repositoryId', 'sourceRef', 'targetRef',
      'sourceRevision', 'targetRevision', 'draft', 'remoteRepositoryURL',
      'sourceRepositoryURL'].every(field => pr[field] === intent[field]) &&
    typeof pr.prId === 'string' && pr.prId.length > 0;
}

async function publicationIntent(store, input) {
  const state = await store.load(input.workItemId);
  const intent = state.records.find(record => record.id === input.intentId);
  const operation = state.records.find(record => record.id === input.operationId);
  requireThat(intent?.type === 'pr-intent' && intent.descriptionDigest !== undefined,
    'INPUT', 'A prepared description publication intent is required');
  requireThat(intentMatchesOperation(intent, operation), 'EVIDENCE',
    'Description intent and operation differ in source, PR, field scope or body binding');
  return { intent, operation, state };
}

async function recordDescriptionResult(store, input, options) {
  const { recordOperation } = await import('./operations.mjs');
  const operation = await recordOperation(store, {
    workItemId: input.workItemId, operationId: input.operationId,
    status: input.status ?? 'succeeded', observedResult: input.observedResult,
  }, options);
  if (operation.status === 'succeeded') {
    await store.transaction(input.workItemId, tx => {
      const intent = tx.get(input.intentId);
      requireThat(intentMatchesOperation(intent, tx.get(operation.id)), 'EVIDENCE',
        'Publication intent changed before result retention');
      requireThat(!intent.operationId || intent.operationId === operation.id, 'ID_CONFLICT',
        'Description intent already belongs to another operation');
      tx.put({ ...intent, status: 'recorded', operationId: operation.id });
    });
  }
  return { operation, action: operation.status === 'succeeded' ?
    'recorded' : 'reconcile-before-write' };
}

/**
 * Trusted host integration: read performs a fresh provider search/read; write
 * must atomically compare the PR ID, version, body digest and exact draft state
 * for updates. Only an adapter with this guarantee may opt in.
 * It returns the opaque observedResult consumed by store.verifyOperationResult.
 * Neither callback is accepted from serialized CLI input.
 */
export async function publishPrDescription(store, input, host) {
  object(input, ['workItemId', 'intentId', 'operationId', 'body'],
    ['workItemId', 'intentId', 'operationId', 'body']);
  object(host, ['invocation', 'adapterContract', 'hostCallId', 'read', 'write'],
    ['invocation', 'adapterContract', 'hostCallId', 'read', 'write']);
  requireThat(typeof host.read === 'function' && typeof host.write === 'function',
    'ADAPTER', 'Description publication needs trusted read and conditional-write callbacks');
  const { intent, operation, state } = await publicationIntent(store, input);
  if (operation.status !== 'prepared' || operation.dispatchBound) return {
    operation, action: 'reconcile-before-write',
  };
  requirePrDescriptionAtomicContract(operation.action, host.adapterContract);
  requireThat(!state.records.some(other => prDescriptionWriteConflicts(operation, other)),
    'UNCERTAIN', 'Reconcile the previous write to this PR before dispatching another');
  requireThat(digest(input.body) === intent.descriptionDigest &&
    digest(readCoverageSection(input.body)) === intent.coverageDigest, 'EVIDENCE',
  'Transient description differs from the authorized body or coverage');
  const runtime = runtimeSectionRange(input.body);
  const runtimeReportId = intent.draft ? runtime?.runtimeReportId : undefined;
  requireThat(runtimeReportId === intent.runtimeReportId, 'EVIDENCE',
    'Runtime section differs from the prepared draft publication intent');
  await requirePrOperationRuntimeDescription(store, state, operation.action, operation.sessionId, intent);
  const { publicationAuthority } = await import('./pr.mjs');
  requireThat(publicationAuthority(state.records, operation.action, store.clock, {
    cycleId: currentCycle(state.records, state.checkpoint)?.id,
  }), 'AUTHORITY', 'Description publication requires exact separate publication authority');
  const member = state.metadata.members.find(item => item.repositoryId === intent.repositoryId);
  const { result } = await runCoverageCommand(store, {
    subcommand: 'inspect', cwd: member.root, flags: {},
    input: { workItemId: input.workItemId, repositoryId: intent.repositoryId, body: input.body },
  });
  requireThat(result.sourceMatches &&
    result.metadata?.sourceRevision === intent.sourceRevision &&
    digest(result.metadata) === intent.coverageDigest &&
    !result.diagnostics.some(item => item.code !== 'UNCOVERED_CRITERIA' &&
      item.code !== 'EMPTY_SCOPE'), 'STALE',
  'Refresh description metadata after canonical source or definition changes');
  const observed = await host.read({ intent: structuredClone(intent) });
  object(observed, ['matches'], ['matches']);
  requireThat(Array.isArray(observed.matches), 'ADAPTER',
    'Trusted provider read must return its complete matching PR search');
  if (intent.draft && runtime) {
    const latest = await store.load(input.workItemId);
    const cleanup = await currentDraftCleanup(store, latest, intent.repositoryId);
    await validatePrRuntimeSection(store, latest, {
      body: input.body, repositoryId: intent.repositoryId,
      sourceRevision: intent.sourceRevision, draft: intent.draft,
    }, cleanup);
  }
  if (intent.class === 'pr-create') {
    requireThat(!runtime || intent.draft, 'EVIDENCE', 'A non-draft PR cannot introduce a runtime section');
    requireThat(observed.matches.length === 0, 'CONFLICT',
      'A PR exists or the search is ambiguous; reconcile instead of creating another');
  } else {
    requireThat(observed.matches.length === 1, 'CONFLICT',
      'Update requires one current provider PR');
    const current = observed.matches[0];
    object(current, ['pr', 'body', 'descriptionVersion'], ['pr', 'body', 'descriptionVersion']);
    requireThat(observedPrMatches(intent, current.pr) &&
      current.pr.prId === intent.prId, 'EVIDENCE',
    'Current provider description belongs to another PR or source');
    requireThat(current.descriptionVersion === intent.descriptionVersion &&
      digest(current.body) === intent.previousDescriptionDigest, 'STALE',
    'Description changed concurrently; re-read, regenerate and obtain separate update authority');
    if (!intent.draft) await validatePrRuntimeSection(store, state, {
      body: input.body, originalBody: current.body, class: intent.class, draft: false,
    });
    requireThat((await preparePrDescription(store, {
      workItemId: input.workItemId, repositoryId: intent.repositoryId,
      sourceRevision: intent.sourceRevision, class: 'pr-update', draft: intent.draft,
      body: current.body, descriptionVersion: current.descriptionVersion,
      ...(runtimeReportId === undefined ? {} : { runtimeReportId }),
      ...(!intent.draft && !runtime && runtimeSectionRange(current.body) ? { removeRuntimeSection: true } : {}),
    })).body === input.body, 'EVIDENCE',
    'Update may change only the owned Requirements Coverage and runtime sections');
  }
  const { claimOperationDispatch, recordOperation } = await import('./operations.mjs');
  const claimed = await claimOperationDispatch(store, {
    workItemId: input.workItemId, operationId: input.operationId,
    invocation: host.invocation, adapterContract: host.adapterContract,
    hostCallId: host.hostCallId,
  });
  let response;
  try {
    response = await host.write({
      operation: claimed, body: input.body,
      ...(intent.class === 'pr-update' ? {
        prId: claimed.action.prId, expectedVersion: claimed.action.descriptionVersion,
        expectedBodyDigest: claimed.action.previousDescriptionDigest, expectedDraft: claimed.action.draft,
      } : {}),
    });
  } catch {
    // Dispatch was claimed before invoking the host, so even a rejected/lost
    // response cannot prove non-dispatch or authorize a second write.
    return {
      operation: await recordOperation(store, {
        workItemId: input.workItemId, operationId: input.operationId, status: 'uncertain',
      }),
      action: 'reconcile-before-write',
    };
  }
  object(response, ['observedResult', 'status'], ['observedResult']);
  const stale = response.status === 'stale';
  requireThat(!stale || intent.class === 'pr-update', 'ADAPTER',
    'Only a conditional update can report a stale precondition');
  const recorded = await recordDescriptionResult(store, {
    ...input, ...response, ...(stale ? { status: 'failed' } : {}),
  });
  return stale && recorded.operation.status === 'failed' ?
    { ...recorded, action: 'stale' } : recorded;
}

export async function reconcilePrDescription(store, input) {
  object(input, ['workItemId', 'intentId', 'operationId', 'observedResult', 'status'],
    ['workItemId', 'intentId', 'operationId', 'observedResult']);
  const { operation } = await publicationIntent(store, input);
  requireThat(operation.dispatchBound && operation.status !== 'prepared', 'EVIDENCE',
    'Reconciliation needs an actually claimed operation; observation cannot create dispatch proof');
  return recordDescriptionResult(store, input, { reconcile: true });
}
