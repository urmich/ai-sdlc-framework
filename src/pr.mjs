import { choice, digest, now, object, requireThat, strings, text } from './core.mjs';
import { activeEvents, assurancePending, currentCycle, currentTestEvidence, isInteractiveReviewTest, matchesScope, reviewPassed, testCheckpoint } from './authority.mjs';
import { evaluateRuntimeValidation, latestRuntimeDraftReport, otherMemberRuntimeCleanupGaps,
  qualifyingRuntimeReview, runtimeCleanupGap, runtimeDraftReadinessGaps } from './runtime-validation.mjs';
import { cycleTests } from './validation-catalog.mjs';
import { publicationPaths, validateBinding, verifyPublicationBase } from './git.mjs';
import { loadConfig } from './artifacts.mjs';
import { currentArtifact, publicationDestination } from './current-evidence.mjs';
import { allOperationClaims, lookupOperation } from './validation-evidence.mjs';
import { archiveSupersededObservations, withObservationRetention } from './observation-retention.mjs';
import { isEarlyDraft, validateAction } from './policy.mjs';
import { currentDraftCleanup, matchesPrDescriptionOperationOutcome, PR_DESCRIPTION_FIELDS,
  preparePrDescription, requirePrDraftCleanupBinding, requiresPrRuntimeReport,
  prDescriptionWriteConflicts, requirePrReviewEvidence,
  validatePrDescriptionBinding, validatePrRuntimeSection } from './pr-description.mjs';
export { preparePrDescription, publishPrDescription,
  reconcilePrDescription } from './pr-description.mjs';
export { readArchivedPrFacts } from './observation-retention.mjs';
import { monitorAssociationKey, readActiveMonitor, readMonitorAssociation,
  runKey as monitorRunKey, withMonitorLocks } from './monitors.mjs';
import { sameExecutionIdentity, validateAdapterExecutionIdentity,
  validateExecutionIdentity } from './provider-adapters.mjs';
import { effectivePullRequestSourceIdentity, effectivePullRequestSourceURL, hostedRepositoryIdentity,
  isCurrentPrObservation, latestPrObservationAtEndpoint, latestRepositoryObservation,
  pullRequestMatchesComparisonSource, pullRequestObservationKey, pullRequestObservationVerification,
  sameHostedRepository, verifiedPullRequestSourceIdentity,
  validatePullRequestObservation, validatePullRequestTransition,
  validateRepositoryIdentity,
  requirePublicationSourceObservation,
  selectedPublicationRepositoryURL } from './repository-observations.mjs';

function prObservationValue(record) {
  return Object.fromEntries(['localRepositoryPath', 'remoteRepositoryURL',
    'provider', 'connection', 'repositoryRef', 'pullRequestRef',
    'sourceRepositoryURL', 'sourceRepositoryIdentity', 'sourceBranchRef', 'targetBranchRef',
    'sourceRevision', 'targetRevision', 'draftDescriptionDigest', 'state', 'sequence',
    'previousObservationKey', 'observedAt', 'evidenceRef']
    .filter(field => record[field] !== undefined)
    .map(field => [field, record[field]]));
}

async function observedPr(store, input, tx) {
  object(input.observation, ['repositoryId', 'localRepositoryPath', 'remoteRepositoryURL',
    'provider', 'connection', 'repositoryRef', 'pullRequestRef', 'sourceRepositoryURL',
    'sourceBranchRef', 'targetBranchRef', 'sourceRevision', 'targetRevision',
    'state', 'observedAt', 'evidenceRef'],
  ['repositoryId', 'localRepositoryPath', 'remoteRepositoryURL', 'provider',
    'connection', 'repositoryRef', 'pullRequestRef', 'sourceBranchRef',
    'targetBranchRef', 'sourceRevision', 'targetRevision', 'state',
    'observedAt', 'evidenceRef']);
  const source = input.observation;
  choice(source.state, ['active', 'merged', 'closed'], 'PR state');
  const member = tx.metadata.members.find(item => item.repositoryId === source.repositoryId);
  requireThat(member && member.root === source.localRepositoryPath, 'BINDING',
    'PR observation does not belong to the bound checkout');
  const config = await loadConfig(tx.metadata, source.repositoryId);
  await selectedPublicationRepositoryURL(member, config.remote,
    source.remoteRepositoryURL, input.selectedRemoteName);
  const repository = latestRepositoryObservation(tx.all(), source.repositoryId,
    source.localRepositoryPath, source.remoteRepositoryURL);
  requireThat(sameHostedRepository(repository, source), 'EVIDENCE',
  'A current verified repository observation is required for this checkout and hosted URL');
  // CLI-supplied provider fields cannot attest to their own PR identity or revisions.
  requireThat(typeof store.verifyPullRequest === 'function', 'ADAPTER',
    'A trusted hosting-service PR verifier is required');
  const verification = await store.verifyPullRequest({
    provider: source.provider, adapterObservation: input.adapterObservation,
    localRepositoryPath: source.localRepositoryPath,
    remoteRepositoryURL: source.remoteRepositoryURL,
  });
  object(verification, ['canonicalLocalRepositoryPath',
    'verifiedRemoteRepositoryURL', 'verifiedProvider', 'verifiedConnection',
    'verifiedRepositoryRef', 'verifiedPullRequestRef', 'verifiedSourceRepositoryURL',
    'verifiedSourceRepositoryRef', 'verifiedSourceRepositoryProvider', 'verifiedSourceRepositoryConnection',
    'verifiedSourceBranchRef', 'verifiedTargetBranchRef',
    'verifiedSourceRevision', 'verifiedTargetRevision', 'verifiedState',
    'verifiedObservedAt', 'verifiedEvidenceRef', 'verifiedDraftDescriptionDigest'],
  ['canonicalLocalRepositoryPath', 'verifiedRemoteRepositoryURL',
    'verifiedProvider', 'verifiedConnection', 'verifiedRepositoryRef',
    'verifiedPullRequestRef', 'verifiedSourceBranchRef', 'verifiedTargetBranchRef',
    'verifiedSourceRevision', 'verifiedTargetRevision', 'verifiedState',
    'verifiedObservedAt', 'verifiedEvidenceRef']);
  for (const [field, observed] of [
    ['verifiedSourceBranchRef', source.sourceBranchRef],
    ['verifiedTargetBranchRef', source.targetBranchRef],
    ['verifiedSourceRevision', source.sourceRevision],
    ['verifiedTargetRevision', source.targetRevision],
    ['verifiedState', source.state],
    ['verifiedObservedAt', source.observedAt],
    ['verifiedEvidenceRef', source.evidenceRef],
  ]) {
    requireThat(verification[field] === observed, 'EVIDENCE',
      `Hosting-service adapter did not verify ${field}`);
  }
  const verifiedRepository = {
    canonicalLocalRepositoryPath: verification.canonicalLocalRepositoryPath,
    verifiedRemoteRepositoryURL: verification.verifiedRemoteRepositoryURL,
    verifiedProvider: verification.verifiedProvider,
    verifiedConnection: verification.verifiedConnection,
    verifiedRepositoryRef: verification.verifiedRepositoryRef,
  };
  validateRepositoryIdentity({
    localRepositoryPath: source.localRepositoryPath,
    remoteRepositoryURL: source.remoteRepositoryURL,
    provider: source.provider,
    connection: source.connection,
    repositoryRef: source.repositoryRef,
  }, verifiedRepository);
  requireThat(source.pullRequestRef === verification.verifiedPullRequestRef &&
    source.sourceRepositoryURL === verification.verifiedSourceRepositoryURL,
  'EVIDENCE', 'Hosting-service adapter identified another PR or fork source');
  const sourceIdentity = verifiedPullRequestSourceIdentity(verification);
  if (source.sourceBranchRef === source.targetBranchRef) {
    requireThat(source.sourceRepositoryURL &&
      source.sourceRepositoryURL !== source.remoteRepositoryURL,
    'EVIDENCE', 'Equal PR branch refs require a distinct verified fork source');
    const verifiedSource = sourceIdentity ?? await requirePublicationSourceObservation(
      tx.metadata, tx.all(), repository, source.sourceRepositoryURL);
    requireThat(verifiedSource.repositoryRef !== repository.repositoryRef,
      'EVIDENCE', 'Equal PR branch refs require a distinct verified fork');
  }
  const predecessor = latestPrObservationAtEndpoint(tx.all(), source);
  requireThat(input.previousObservationKey === predecessor?.id, 'STALE',
    'PR refresh must name the current observation (or omit it for a new PR)');
  requireThat(!predecessor || source.observedAt > predecessor.observedAt,
    'STALE', 'PR refresh must have a later provider observation time');
  const observation = validatePullRequestObservation({
    ...prObservationValue(source), sequence: (predecessor?.sequence ?? 0) + 1,
    ...(predecessor ? { previousObservationKey: predecessor.id } : {}),
  }, verification);
  if (predecessor) validatePullRequestTransition(prObservationValue(predecessor), observation,
    pullRequestObservationVerification(predecessor), verification);
  const id = pullRequestObservationKey(observation, verification);
  return { ...observation, id, type: 'pr-observation',
    workItemId: input.workItemId, repositoryId: source.repositoryId };
}

export function validatePrIdentity(pr, { hostedRepository, sourceRepository } = {}) {
  for (const field of ['provider', 'connection', 'repositoryId', 'sourceRef', 'targetRef', 'sourceRevision', 'targetRevision']) text(pr[field], field);
  for (const field of ['sourceRef', 'targetRef']) requireThat(pr[field].startsWith('refs/heads/'), 'INPUT', 'PR branch must be a full refs/heads/ reference');
  if (pr.sourceRef === pr.targetRef) {
    requireThat(hostedRepository?.type === 'repository-observation' &&
      sourceRepository?.type === 'repository-observation' &&
      hostedRepository.provider === pr.provider &&
      hostedRepository.connection === pr.connection &&
      sourceRepository.provider === pr.provider &&
      hostedRepository.remoteRepositoryURL !== sourceRepository.remoteRepositoryURL &&
      hostedRepository.repositoryRef !== sourceRepository.repositoryRef &&
      (pr.localRepositoryPath === undefined ||
        pr.localRepositoryPath === hostedRepository.localRepositoryPath) &&
      (pr.remoteRepositoryURL === undefined ||
        pr.remoteRepositoryURL === hostedRepository.remoteRepositoryURL) &&
      (pr.sourceRepositoryURL === undefined ||
        pr.sourceRepositoryURL === sourceRepository.remoteRepositoryURL),
    'EVIDENCE', 'Equal PR branch refs require independently verified distinct hosted and fork repositories');
  }
  requireThat(typeof pr.draft === 'boolean', 'INPUT', 'PR draft intent must be explicit');
}
export function prMatches(left, right) {
  return ['provider', 'connection', 'repositoryId', 'sourceRef', 'targetRef', 'sourceRevision'].every(key => left[key] === right[key]);
}

function currentPrForReuse(records, input, match, hostedRepository, sourceRepository) {
  return records.find(record =>
    record.type === 'pr-observation' && record.state === 'active' &&
    record.repositoryId === input.repositoryId &&
    record.localRepositoryPath === input.localRepositoryPath &&
    record.remoteRepositoryURL === input.remoteRepositoryURL &&
    sameHostedRepository(record, hostedRepository) &&
    record.pullRequestRef === match.prId &&
    record.sourceBranchRef === input.sourceRef &&
    record.targetBranchRef === input.targetRef &&
    record.sourceRevision === input.sourceRevision &&
    record.targetRevision === input.targetRevision &&
    effectivePullRequestSourceURL(record) === input.sourceRepositoryURL &&
    isCurrentPrObservation(records, record) &&
    matchesPublicationSource(record, sourceRepository));
}

function matchesPublicationSource(pr, sourceRepository) {
  const source = effectivePullRequestSourceIdentity(pr);
  // A URL-only fork read needs independent source proof at least as current as
  // the PR read, not a historical observation of whoever formerly used its URL.
  return source ? sameHostedRepository(source, sourceRepository) :
    sourceRepository.observedAt >= pr.observedAt;
}

function matchesIntentSource(intent, source) {
  if (intent.sourceRepositoryIdentity !== undefined) {
    return sameHostedRepository(intent.sourceRepositoryIdentity, source);
  }
  // A legacy fork has no original source proof; the hosted identity only
  // identifies the source when both endpoints are the same repository.
  return intent.sourceRepositoryURL === source.remoteRepositoryURL &&
    intent.remoteRepositoryURL === source.remoteRepositoryURL &&
    intent.provider === source.provider && intent.connection === source.connection;
}

function matchesRecordedTarget(records, intent, hostedRepository) {
  if (intent.connection !== hostedRepository.connection) return false;
  if (intent.localRepositoryPath === hostedRepository.localRepositoryPath) return true;
  // Target continuity requires agreement among old observations in the intent's provider connection.
  const prior = records.filter(record => record.type === 'repository-observation' &&
    record.repositoryId === intent.repositoryId &&
    record.localRepositoryPath === intent.localRepositoryPath &&
    record.remoteRepositoryURL === intent.remoteRepositoryURL &&
    record.provider === intent.provider &&
    record.connection === intent.connection);
  return prior.length > 0 && prior.every(record => sameHostedRepository(record, hostedRepository));
}

export function conflictingPrIntentSource(records, publication, source) {
  const actionClass = publication.class ?? 'pr-create';
  return records.find(intent => intent.type === 'pr-intent' &&
    (intent.class ?? 'pr-create') === actionClass &&
    ['provider', 'repositoryId', 'localRepositoryPath', 'remoteRepositoryURL',
      'sourceRepositoryURL', 'sourceRef', 'targetRef', 'sourceRevision', 'targetRevision',
      'target', 'draft', 'prId'].every(field => intent[field] === publication[field]) &&
    !matchesIntentSource(intent, source));
}

export function recordedPrPublications(records, publication) {
  if ((publication.class ?? 'pr-create') !== 'pr-create') return [];
  let operations;
  // An update can establish a new comparison; relocating a checkout cannot.
  return records.filter(intent => intent.type === 'pr-intent' &&
    ['pr-create', 'pr-update'].includes(intent.class ?? 'pr-create') &&
    ['provider', 'repositoryId', 'remoteRepositoryURL',
      'sourceRepositoryURL', 'sourceRef', 'sourceRevision', 'targetRef', 'targetRevision']
      .every(field => intent[field] === publication[field]) &&
    (intent.status === 'recorded' ||
      intent.status === 'prepared' &&
      interruptedPrResultRefs(intent, operations ??= allOperationClaims(records)).size > 0))
    // Keep an original create first when both records bind the same comparison.
    .sort((left, right) => Number(left.class === 'pr-update') - Number(right.class === 'pr-update'));
}

function terminalPullRequestRef(intent, operation) {
  if (operation?.type !== 'operation' || operation.class !== intent.class ||
      operation.status !== 'succeeded' || operation.intendedOutcome?.family !== 'pull-request' ||
      operation.resultProof?.status !== 'succeeded' ||
      operation.resultProof.dispatchId !== operation.id ||
      operation.resultProof.intendedOutcomeDigest !== operation.intendedOutcome.digest) return undefined;
  const prId = operation.resultProof.providerResultId;
  return intent.class === 'pr-update' && prId !== intent.prId ? undefined : prId;
}

function interruptedPrResultRefs(intent, operations) {
  // The adapter result can be durable before its intent backlink is recorded.
  const publication = intent.class === undefined ? { ...intent, class: 'pr-create' } : intent;
  const descriptionBound = publication.descriptionDigest !== undefined;
  const refs = new Set();
  if (!descriptionBound && publication.class !== 'pr-create') return refs;
  for (const operation of operations) {
    const prId = terminalPullRequestRef(publication, operation);
    const causalKey = operation?.resultProof?.causalKey;
    // An interactive create can prove its result without an atomic dispatch claim.
    if (typeof prId !== 'string' || prId.length === 0 ||
        (descriptionBound && operation.dispatchBound !== true) || operation.handle !== prId ||
        typeof causalKey !== 'string' || causalKey.length === 0) continue;
    // Legacy interactive creates can pin the source only in the verified outcome.
    const matchedOperation = !descriptionBound && operation.action.sourceRevision == null ?
      { ...operation, action: { ...operation.action,
        sourceRevision: operation.intendedOutcome.requested.sourceRevision } } :
      operation;
    if (matchesPrDescriptionOperationOutcome(publication, matchedOperation)) refs.add(prId);
  }
  return refs;
}

function recordedPullRequestRef(tx, intent) {
  if (intent.status !== 'recorded') {
    if (intent.status !== 'prepared') return undefined;
    const refs = interruptedPrResultRefs(intent, allOperationClaims(tx.all()));
    return refs.size === 1 ? refs.values().next().value : undefined;
  }
  if (intent.prRecordId !== undefined) {
    const recorded = tx.get(intent.prRecordId);
    return recorded?.type === 'pr' ? recorded.prId : undefined;
  }
  return terminalPullRequestRef(intent, lookupOperation(tx.all(), intent.operationId));
}

export function publicationAuthority(records, pr, clock = Date, { cycleId, allowUnreservedOnce = false } = {}) {
  const action = { class: pr.class ?? 'pr-create', repositoryId: pr.repositoryId,
    sourceRef: pr.sourceRef, targetRef: pr.targetRef, draft: pr.draft,
    localRepositoryPath: pr.localRepositoryPath,
    remoteRepositoryURL: pr.remoteRepositoryURL,
    ...(pr.class === 'push' ? { remoteUrlDigest: pr.remoteUrlDigest } : {}),
    sourceRepositoryURL: pr.sourceRepositoryURL ??
      (pr.class === 'push' ? pr.remoteRepositoryURL : undefined) };
  if (!publicationDestination(records, action,
    { push: pr.class === 'push' })) return undefined;
  for (const field of ['operationId', 'paths', 'itemId', 'outOfScope', 'environment', 'target']) {
    if (pr[field] !== undefined) action[field] = pr[field];
  }
  for (const field of ['sourceRevision', 'prId', ...PR_DESCRIPTION_FIELDS]) {
    if (pr[field] !== undefined) action[field] = pr[field];
  }
  return activeEvents(records, { clock, cycleId }).find(event => {
    if (event.kind !== 'pr-publication' || event.effect.repositoryId !== pr.repositoryId ||
      event.effect.sourceRef !== pr.sourceRef || event.effect.targetRef !== pr.targetRef ||
      event.effect.draft !== pr.draft ||
      !['localRepositoryPath', 'remoteRepositoryURL', 'sourceRepositoryURL',
        'target'].every(field => event.effect[field] !== undefined &&
          event.effect[field] === action[field])) return false;
    if (PR_DESCRIPTION_FIELDS.some(field =>
      pr[field] !== undefined || event.effect[field] !== undefined)) {
      if (event.effect.publicationAction !== action.class ||
          ['sourceRevision', 'prId', ...PR_DESCRIPTION_FIELDS]
            .some(field => event.effect[field] !== action[field])) return false;
    }
    if (event.effect.lifetime?.kind === 'once' && !action.operationId) {
      if (!allowUnreservedOnce || records.some(record => record.type === 'reservation' && record.eventId === event.id)) return false;
      action.operationId = `unreserved-${event.id}`;
    }
    return matchesScope(event, action, records);
  });
}
export async function preparePr(store, input) {
  object(input, ['workItemId', 'provider', 'connection', 'repositoryId', 'sourceRef', 'targetRef', 'sourceRevision',
    'targetRevision', 'remoteSourceRevision', 'draft', 'scope', 'matches',
    'localRepositoryPath', 'remoteRepositoryURL', 'sourceRepositoryURL', 'target',
    'class', 'prId', 'description', 'sessionId', 'earlyDraft', 'paths'],
  ['workItemId', 'remoteSourceRevision', 'matches']);
  requireThat(Array.isArray(input.matches), 'INPUT', 'Supply the provider search result, including an empty list when no PR exists');
  let description;
  if (input.description !== undefined) {
    object(input.description, ['body', 'descriptionVersion', 'runtimeReportId', 'removeRuntimeSection'], ['body']);
    choice(input.class ?? 'pr-create', ['pr-create', 'pr-update'], 'PR publication action');
    requireThat(input.class === 'pr-update' ? typeof input.prId === 'string' &&
      input.prId.length > 0 : input.prId === undefined, 'INPUT',
    'Only PR updates identify the existing provider PR');
    description = await preparePrDescription(store, {
      workItemId: input.workItemId, repositoryId: input.repositoryId,
      sourceRevision: input.sourceRevision, class: input.class ?? 'pr-create', draft: input.draft,
      ...input.description,
    });
  } else requireThat(input.class === undefined && input.prId === undefined, 'INPUT',
    'Explicit PR create/update actions require description data');
  const { sessionId, earlyDraft, paths, ...prInput } = input;
  const publication = description ? {
    ...prInput, class: input.class ?? 'pr-create', ...description.binding,
  } : prInput;
  return store.transaction(input.workItemId, async tx => {
    const member = tx.metadata.members.find(m => m.repositoryId === input.repositoryId);
    requireThat(member?.branch === input.sourceRef, 'BINDING', 'PR source differs from the bound member');
    requireThat((await validateBinding(member)).head === input.sourceRevision, 'EVIDENCE', 'PR source revision does not match the actual committed member HEAD');
    const configuration = await loadConfig(tx.metadata, member.repositoryId);
    const selected = await selectedPublicationRepositoryURL(member,
      configuration.remote, input.remoteRepositoryURL, input.target);
    requireThat(input.localRepositoryPath === member.root &&
      typeof input.sourceRepositoryURL === 'string',
    'EVIDENCE', 'PR preparation requires the selected verified local checkout, hosted URL and source repository');
    const hostedObservation = latestRepositoryObservation(tx.all(), member.repositoryId,
      member.root, selected.remoteRepositoryURL);
    requireThat(hostedObservation && hostedObservation.provider === input.provider &&
      hostedObservation.connection === input.connection, 'EVIDENCE',
      'PR preparation requires a trusted observation of its hosted repository. The installed CLI has none: ' +
      'use the body from `sdlc pr description-prepare`, and push and open the PR with your own authorized Git and provider tools');
    const sourceObservation = await requirePublicationSourceObservation(tx.metadata, tx.all(),
      hostedObservation, input.sourceRepositoryURL);
    const verifiedRepositories = {
      hostedRepository: hostedObservation, sourceRepository: sourceObservation,
    };
    validatePrIdentity(input, verifiedRepositories);
    requireThat(input.remoteSourceRevision === input.sourceRevision, 'EVIDENCE', 'Commit/push the authorized candidate before publishing a PR');
    const action = { class: publication.class ?? 'pr-create', draft: input.draft,
      repositoryId: input.repositoryId, sourceRevision: input.sourceRevision,
      targetRevision: input.targetRevision, earlyDraft, paths };
    if (earlyDraft !== undefined || paths !== undefined) {
      validateAction(action);
      requireThat(isEarlyDraft(tx, action), 'EVIDENCE',
        'Early draft publication must contain only registered documents/framework manifest paths');
      const verifiedBase = await verifyPublicationBase(member, input.target,
        input.targetRef, input.targetRevision, tx.all(), store.clock,
        { actionClass: action.class, remoteRepositoryURL: input.remoteRepositoryURL,
          configuredRemote: configuration.remote });
      requireThat(digest(await publicationPaths(member, input.sourceRevision, verifiedBase)) ===
        digest([...paths].sort()), 'EVIDENCE',
      'Early draft paths must exactly match the current source-vs-target Git diff');
    }
    const cleanup = action.draft === true ? await currentDraftCleanup(store, tx, input.repositoryId) : undefined;
    const runtime = description ? await validatePrRuntimeSection(store, tx, {
      body: description.body, originalBody: input.description.body, repositoryId: input.repositoryId,
      sourceRevision: input.sourceRevision, draft: input.draft, class: publication.class,
    }, cleanup) : {};
    requirePrDraftCleanupBinding(cleanup, description && { ...description.binding, ...runtime });
    const requireReport = await requiresPrRuntimeReport(store, tx, action, sessionId);
    const assertRuntimeReport = () => requireThat(!requireReport || runtime.runtimeReportId !== undefined, 'EVIDENCE',
      'Automatic draft publication requires the current runtime draft report ID');
    const requirePublicationEvidence = async () => {
      assertRuntimeReport();
      await requirePrReviewEvidence(store, tx, {
        ...action, targetRef: input.targetRef, remoteRepositoryURL: input.remoteRepositoryURL,
      }, { requireCurrentReview: runtime.runtimeReportId !== undefined });
    };
    requireThat(publicationAuthority(tx.all(), publication, store.clock, {
      cycleId: currentCycle(tx.all(), tx.checkpoint)?.id, allowUnreservedOnce: true,
    }), 'AUTHORITY', 'PR prerequisite is not publication consent; request the missing authority once');
    const existing = tx.all().find(r => r.type === 'pr-intent' &&
      prMatches(r, publication) &&
      r.runtimeReportId === runtime.runtimeReportId &&
      r.runtimeCleanupDigest === runtime.runtimeCleanupDigest &&
      ['localRepositoryPath', 'remoteRepositoryURL', 'sourceRepositoryURL',
        'target', 'targetRevision', 'draft', 'class', 'prId',
        ...PR_DESCRIPTION_FIELDS].every(field => r[field] === publication[field]));
    const matches = input.matches.filter(pr => prMatches(pr, input) && pr.state === 'active');
    requireThat(matches.length <= 1, 'CONFLICT', 'Multiple appropriate PRs; resolve ambiguity instead of creating another');
    const sourceConflict = conflictingPrIntentSource(tx.all(), publication, sourceObservation);
    const handoff = description ? { description } : {};
    const reconcile = intent => ({ intent, ...handoff, action: 'reconcile-before-create' });
    if (sourceConflict) return reconcile(sourceConflict);
    if (existing && existing.status !== 'recorded' && !recordedPullRequestRef(tx, existing)) {
      assertRuntimeReport();
      return reconcile(existing);
    }
    if (description || action.class === 'pr-create') requireThat(!tx.all().some(record =>
      prDescriptionWriteConflicts({ class: action.class, action: publication }, record)),
    'UNCERTAIN', 'Reconcile the existing PR write before preparing a changed description');

    const [match] = matches;
    const records = tx.all();
    const observation = match && currentPrForReuse(records, input, match, hostedObservation, sourceObservation);
    const priorPublications = recordedPrPublications(records, publication);
    const recorded = existing ?
      [existing, ...priorPublications.filter(item => item.id !== existing.id)] : priorPublications;
    const unreconciled = recorded.find(intent => !observation ||
      match.prId !== recordedPullRequestRef(tx, intent) ||
      !matchesRecordedTarget(records, intent, hostedObservation) || !matchesIntentSource(intent, sourceObservation) ||
      match.draft !== input.draft || match.targetRevision !== input.targetRevision ||
      (action.class === 'pr-update' && match.prId !== input.prId));
    if (unreconciled) return reconcile(unreconciled);

    if (description && publication.class === 'pr-update') {
      requireThat(match && match.prId === input.prId && match.draft === input.draft, 'EVIDENCE',
      'Description update requires the exact existing PR source/target and draft intent');
    }
    if (match) {
      requireThat(observation && match.targetRevision === input.targetRevision, 'EVIDENCE',
      'An existing PR needs a current trusted observation of the exact hosted and source repositories');
      if (recorded.length || action.class === 'pr-create') {
        const pr = normalizedPr(input.workItemId, match, verifiedRepositories);
        requireThat(pr.draft === input.draft, 'CONFLICT', 'Existing PR draft/ready state differs from requested intent');
        await requirePublicationEvidence();
        if ((requireReport || cleanup) &&
            observation.draftDescriptionDigest !== description.binding.descriptionDigest) {
          return { prId: pr.prId, action: 'require-description-update',
            nextAction: 'Verify the current provider description or obtain separate exact consent for a conditional PR description update.' };
        }
        if (recorded.length) return { intent: recorded[0], ...handoff, action: 'reuse' };
        tx.put(pr);
        return { pr, action: 'reuse' };
      }
    }
    await requirePublicationEvidence();
    const { matches: ignored, remoteSourceRevision, description: ignoredDescription,
      ...identity } = publication;
    if (description) validatePrDescriptionBinding(description.binding, identity.class);
    // Keep the request key independent of volatile evidence so drift cannot
    // give the same publication effect a new create intent.
    const intentId = `pr-intent-${digest(identity).slice(0, 40)}`;
    requireThat(!tx.get(intentId), 'ID_CONFLICT',
      'The same PR intent already exists with different evidence; reconcile it before preparing another');
    const intent = { ...identity, ...runtime, sourceRepositoryIdentity: hostedRepositoryIdentity(sourceObservation),
      id: intentId, type: 'pr-intent', status: 'prepared', createdAt: now(store.clock) };
    tx.put(intent);
    return { intent, ...(description ? { description } : {}), action: 'prepare-operation',
      nextAction: description ?
        `Prepare and bind a ${identity.class} operation before invoking the provider. Do not retry an uncertain write.` :
        'Prepare and bind a pr-create operation before invoking the provider. Do not retry an uncertain create.' };
  });
}
function normalizedPr(workItemId, input, verifiedRepositories) {
  object(input, ['provider', 'connection', 'repositoryId', 'sourceRef', 'targetRef', 'sourceRevision', 'targetRevision', 'draft',
    'prId', 'url', 'state', 'evidenceRef', 'autoMerge', 'scope', 'mergeRevision'], ['prId', 'url', 'state', 'evidenceRef']);
  validatePrIdentity(input, verifiedRepositories);
  text(input.prId, 'PR ID'); text(input.evidenceRef, 'provider evidence');
  const url = new URL(input.url);
  requireThat(url.protocol === 'https:' && !url.username && !url.password && !/\/(?:login|signin)(?:\/|$)/iu.test(url.pathname), 'INPUT', 'Provide the actual credential-free PR web URL');
  choice(input.state, ['active', 'merged', 'closed'], 'PR state');
  return { ...input, id: `pr-${digest({ provider: input.provider, connection: input.connection, repositoryId: input.repositoryId, prId: input.prId }).slice(0, 40)}`, type: 'pr', workItemId };
}
export async function adoptPr(store, input) {
  object(input, ['workItemId', 'pr', 'observation', 'adapterObservation',
    'selectedRemoteName', 'previousObservationKey',
    'intentId', 'operationId'], ['workItemId']);
  requireThat((input.pr === undefined) !== (input.observation === undefined),
    'INPUT', 'Supply exactly one legacy PR or current verified PR observation');
  return withObservationRetention(store, input.workItemId, async (tx, monitorDependencies) => {
    if (input.observation !== undefined) {
      requireThat(input.intentId === undefined && input.operationId === undefined,
        'EVIDENCE', 'Observing a PR does not reconcile a publication operation');
      const observation = await observedPr(store, input, tx);
      tx.put(observation);
      await archiveSupersededObservations(store, tx, { monitorDependencies });
      return { pr: observation, observation,
        authority: 'observation-only; adoption grants no publish, merge or deployment permission' };
    }
    let intent;
    let verifiedRepositories;
    if (input.intentId !== undefined || input.operationId !== undefined) {
      requireThat(input.intentId && input.operationId, 'EVIDENCE',
        'PR creation result requires both the prepared intent and proven operation');
      intent = tx.get(input.intentId);
      requireThat(intent?.type === 'pr-intent' &&
        ['provider', 'connection', 'repositoryId', 'sourceRef', 'targetRef',
          'sourceRevision', 'targetRevision', 'draft']
          .every(field => intent[field] === input.pr[field]),
      'EVIDENCE', 'PR result differs from publication intent');
      const operation = tx.get(input.operationId);
      requireThat(operation?.class === 'pr-create' &&
        operation.status === 'succeeded' &&
        operation.intendedOutcome?.family === 'pull-request' &&
        operation.resultProof?.status === 'succeeded' &&
        operation.resultProof.dispatchId === operation.id &&
        operation.resultProof.intendedOutcomeDigest === operation.intendedOutcome?.digest &&
        operation.resultProof.providerResultId === input.pr.prId &&
        operation.handle === input.pr.prId,
      'EVIDENCE', 'PR creation requires a causally proven matching provider result');
      requireThat(operation.repositoryId === intent.repositoryId &&
        ['sourceRef', 'targetRef', 'sourceRevision', 'targetRevision', 'draft',
          ...PR_DESCRIPTION_FIELDS]
          .every(field => operation.action[field] === intent[field]) &&
        (intent.class === undefined || intent.class === operation.class) &&
        (intent.operationId === undefined || intent.operationId === operation.id) &&
        operation.action.localRepositoryPath === intent.localRepositoryPath &&
        operation.action.remoteRepositoryURL === intent.remoteRepositoryURL &&
        operation.action.sourceRepositoryURL === intent.sourceRepositoryURL &&
        operation.action.target === intent.target &&
        operation.intendedOutcome.target.remoteRepositoryURL === intent.remoteRepositoryURL &&
        operation.intendedOutcome.requested.sourceRepositoryURL === intent.sourceRepositoryURL,
      'EVIDENCE', 'PR identity does not match its dispatched publication operation');
      const member = tx.metadata.members.find(candidate =>
        candidate.repositoryId === intent.repositoryId &&
        candidate.root === intent.localRepositoryPath);
      requireThat(member, 'BINDING',
        'PR publication intent no longer belongs to the bound checkout');
      const config = await loadConfig(tx.metadata, member.repositoryId);
      await selectedPublicationRepositoryURL(member, config.remote,
        intent.remoteRepositoryURL, intent.target);
      const hostedRepository = latestRepositoryObservation(tx.all(), member.repositoryId,
        member.root, intent.remoteRepositoryURL);
      requireThat(hostedRepository?.provider === intent.provider &&
        hostedRepository.connection === intent.connection, 'EVIDENCE',
        'PR result requires a current trusted hosted repository observation');
      const sourceRepository = await requirePublicationSourceObservation(
        tx.metadata, tx.all(), hostedRepository, intent.sourceRepositoryURL);
      requireThat(matchesIntentSource(intent, sourceRepository), 'EVIDENCE',
        'PR result source repository no longer matches the independently verified publication intent');
      verifiedRepositories = { hostedRepository, sourceRepository };
    }
    const pr = normalizedPr(input.workItemId, input.pr, verifiedRepositories);
    requireThat(tx.metadata.members.some(m => m.repositoryId === pr.repositoryId), 'BINDING', 'PR is outside the work item');
    const previousPr = tx.get(pr.id);
    if (previousPr?.type === 'pr' &&
        (previousPr.sourceRevision !== pr.sourceRevision ||
          previousPr.targetRevision !== pr.targetRevision ||
          previousPr.sourceRef !== pr.sourceRef ||
          previousPr.targetRef !== pr.targetRef ||
          previousPr.draft !== pr.draft ||
          previousPr.state !== pr.state)) {
      tx.remove(`facts-${pr.id}`);
    }
    if (intent) {
      requireThat(intent.status !== 'recorded' || intent.prRecordId === pr.id ||
        intent.descriptionDigest !== undefined && intent.prRecordId === undefined &&
          intent.operationId === input.operationId,
        'ID_CONFLICT', 'Recorded PR intent cannot be reassigned to another PR');
      intent.status = 'recorded'; intent.prRecordId = pr.id; tx.put(intent);
    }
    tx.put(pr);
    return { pr, authority: 'observation-only; adoption grants no publish, merge or deployment permission',
      warning: pr.autoMerge ? 'Existing PR has auto-merge enabled; surface this side effect, do not assume it is authorized.' : null };
  });
}
export async function updatePrFacts(store, input) {
  object(input, ['workItemId', 'prRecordId', 'policyVersion', 'sourceRevision', 'targetRevision', 'requiredChecks',
    'checks', 'reviewsSatisfied', 'merged', 'providerEvidenceRef', 'mergeContext', 'runMonitorRefs'],
  ['workItemId', 'prRecordId', 'policyVersion', 'sourceRevision', 'targetRevision', 'requiredChecks', 'checks', 'providerEvidenceRef']);
  strings(input.requiredChecks, 'required checks', 30);
  requireThat(Array.isArray(input.checks) && input.checks.length <= 30, 'INPUT', 'Invalid check facts');
  for (const check of input.checks) {
    object(check, ['id', 'status', 'sourceRevision', 'targetRevision', 'mergeRevision', 'evidenceRef', 'runKey',
      'identity', 'requiredCheckRef', 'checkResultRef', 'producerRef', 'testedRevision'],
    ['id', 'status', 'evidenceRef']);
    choice(check.status, ['succeeded', 'failed', 'pending', 'cancelled', 'missing'], 'check status');
    text(check.id, 'check identity'); text(check.evidenceRef, 'check evidence');
    if (check.runKey) {
      text(check.runKey, 'check monitor identity');
      check.identity = validateExecutionIdentity(check.identity);
      requireThat(check.runKey === monitorRunKey(check.identity),
        'EVIDENCE',
        'Check runKey does not match its provider execution identity');
    }
  }
  requireThat(new Set(input.checks.map(c => c.id)).size === input.checks.length, 'INPUT', 'Duplicate check identities');
  if (input.mergeContext) object(input.mergeContext, ['sourceRevision', 'targetRevision', 'mergeRevision', 'evidenceRef'],
    ['sourceRevision', 'targetRevision', 'mergeRevision', 'evidenceRef']);
  if (input.runMonitorRefs) strings(input.runMonitorRefs, 'run monitor references', 30);
  const persistFacts = verifiedMonitorRefs => store.transaction(input.workItemId, tx => {
    const pr = tx.get(input.prRecordId);
    requireThat(['pr', 'pr-observation'].includes(pr?.type), 'INPUT',
      'PR record is unavailable');
    requireThat(pr.type !== 'pr-observation' ||
      isCurrentPrObservation(tx.all(), pr), 'STALE',
    'PR facts cannot be updated for an older observation');
    requireThat(pr.sourceRevision === input.sourceRevision &&
      pr.targetRevision === input.targetRevision,
    'STALE',
    'Provider facts do not match the current PR source/target observation');
    const facts = {
      ...input,
      runMonitorRefs: verifiedMonitorRefs,
      id: `facts-${input.prRecordId}`,
      type: 'pr-facts',
      observedAt: now(store.clock),
    };
    tx.put(facts);
    return facts;
  });
  return withMonitorLocks(store,
    input.checks.flatMap(check => check.runKey ? [check.runKey] : []),
    async () => {
      // Without monitor claims, only the authoritative transaction needs to scan history.
      if (!input.checks.length && !input.runMonitorRefs?.length) return persistFacts([]);
      const state = await store.load(input.workItemId);
      const observedPr = state.records.find(record =>
        record.id === input.prRecordId && ['pr', 'pr-observation'].includes(record.type));
      requireThat(observedPr, 'INPUT', 'PR record is unavailable');
      requireThat(observedPr.type !== 'pr-observation' ||
        isCurrentPrObservation(state.records, observedPr), 'STALE',
      'Checks belong to an older PR observation');
      if (observedPr.type === 'pr-observation') {
        for (const check of input.checks.filter(item => item.runKey)) {
          for (const field of ['requiredCheckRef', 'checkResultRef',
            'producerRef', 'testedRevision']) text(check[field], field);
          validateAdapterExecutionIdentity(check.identity.provider, check.identity);
        }
      }
      const verifiedMonitorRefs = [];
      for (const check of input.checks) {
        if (!check.runKey) continue;
        const monitor = await readActiveMonitor(store, check.runKey);
        const association = await readMonitorAssociation(store, {
          runKey: check.runKey,
          workItemId: input.workItemId,
          prRecordId: input.prRecordId,
          checkId: check.id,
          ...(observedPr.type === 'pr-observation' ? {
            prObservationKey: observedPr.id, requiredCheckRef: check.requiredCheckRef,
            checkResultRef: check.checkResultRef, producerRef: check.producerRef,
          } : {}),
        });
        const isCurrent = observedPr.type === 'pr-observation';
        if (monitor?.key === check.runKey &&
          check.identity.provider === observedPr.provider &&
          check.identity.connection === observedPr.connection &&
          sameExecutionIdentity(monitor.identity, check.identity) &&
          association?.workItemId === input.workItemId &&
          association.prRecordId === input.prRecordId &&
          association.checkId === check.id &&
          (!isCurrent || (
            association.prObservationKey === observedPr.id &&
            association.localRepositoryPath === observedPr.localRepositoryPath &&
            association.remoteRepositoryURL === observedPr.remoteRepositoryURL &&
            association.requiredCheckRef === check.requiredCheckRef &&
            association.checkResultRef === check.checkResultRef &&
            association.producerRef === check.producerRef &&
            association.testedRevision === check.testedRevision &&
            association.evidenceRef === check.evidenceRef &&
            association.evidenceVerified === true &&
            association.identity?.attemptKind !== 'unknown' &&
            sameExecutionIdentity(association.identity, check.identity) &&
            (check.testedRevision === observedPr.sourceRevision ||
              (check.mergeRevision === check.testedRevision &&
                association.mergeContext?.mergeRevision === check.testedRevision &&
                association.mergeContext?.sourceRevision === observedPr.sourceRevision &&
                association.mergeContext?.targetRevision === observedPr.targetRevision))
          )) &&
          association.sourceRevision ===
            (check.sourceRevision ?? input.sourceRevision) &&
          association.targetRevision ===
            (check.targetRevision ?? input.targetRevision) &&
          monitor.capability?.schedulerAvailable === true &&
          monitor.capability?.readAvailable === true &&
          monitor.link?.status === 'verified' &&
          monitor.runStatus === check.status) {
          verifiedMonitorRefs.push(association.key);
        }
      }
      requireThat((input.runMonitorRefs ?? []).every(reference =>
        verifiedMonitorRefs.includes(reference)),
      'EVIDENCE',
      'Supplied PR monitor references must resolve to matching verified monitor records');
      return persistFacts(verifiedMonitorRefs);
    });
}
export function evaluateReadiness(records, input, {
  clock = Date, maxAgeMs = 60000, cycle, automatic = cycle?.automaticReview === true,
  committedCandidateMember, candidateReviewInspection, runtimeSettlementCurrent,
} = {}) {
  object(input, ['environment', 'repositoryId', 'prRecordId',
    'sourceRevision', 'targetRevision', 'policyVersion', 'policy',
    'localRepositoryPath', 'remoteRepositoryURL', 'prId',
    'requireArtifact', 'artifactId', 'purpose', 'runtimeReport']);
  const signOff = input.purpose === 'sign-off';
  if (input.purpose !== undefined) choice(input.purpose, ['sign-off'], 'PR evaluation purpose');
  if (!signOff) choice(input.environment, ['DEV', 'STAGING', 'PROD'], 'environment');
  else requireThat(input.environment === undefined && !input.requireArtifact, 'INPUT',
    'PR sign-off is separate from deployment readiness; omit environment and requireArtifact');
  const policy = { required: input.environment === 'PROD', validation: input.environment === 'PROD',
    reviews: false, merge: false, ...(input.policy ?? {}) };
  if (signOff || input.environment === 'PROD') { policy.required = true; policy.validation = true; }
  const requiresPr = policy.required || policy.validation || policy.reviews || policy.merge;
  const pr = requiresPr ? records.find(r => r.id === input.prRecordId &&
    ['pr', 'pr-observation'].includes(r.type)) : undefined;
  const currentPr = isCurrentPrObservation(records, pr) ? pr : undefined;
  const gaps = [];
  let runtimeValidation;
  if (signOff && automatic) {
    const candidateInputsCurrent = Boolean(candidateReviewInspection?.review);
    if (!cycle) gaps.push('automatic-validation-cycle-missing');
    if (!candidateInputsCurrent) gaps.push('automatic-candidate-inputs-unverified');
    if (!cycle?.automaticReview || !reviewPassed(cycle, records, clock)) gaps.push('automatic-candidate-review-unverified');
    for (const test of cycleTests(cycle) ?? []) {
      const checkpoint = testCheckpoint(test);
      if (test.environment !== 'local' || test.level === 'runtime' ||
          !['review', 'post-review'].includes(checkpoint)) continue;
      if (isInteractiveReviewTest(test)) continue;
      const status = currentTestEvidence(cycle, records, test, clock)?.status ?? 'NotRun';
      if (status !== 'Passed') gaps.push(`automatic-local-check:${test.id}:${status}`);
    }
    const source = cycle?.sources.find(source => source.repositoryId === input.repositoryId);
    const comparison = candidateReviewInspection?.comparisonBases?.find(item =>
      item.repositoryId === input.repositoryId);
    if (!committedCandidateMember || !source || source.revision !== input.sourceRevision ||
        (currentPr && (currentPr.repositoryId !== committedCandidateMember.repositoryId ||
          currentPr.localRepositoryPath !== committedCandidateMember.root ||
          currentPr.sourceBranchRef !== committedCandidateMember.branch ||
          currentPr.sourceRevision !== source.revision ||
          !pullRequestMatchesComparisonSource(currentPr, comparison)))) {
      gaps.push('automatic-pr-source-unverified');
    }
    if (currentPr && (!comparison?.targetRepositoryURL ||
        currentPr.remoteRepositoryURL !== comparison.targetRepositoryURL ||
        !sameHostedRepository(currentPr, comparison.targetRepositoryIdentity) ||
        currentPr.targetBranchRef !== comparison.targetRef ||
        currentPr.targetRevision !== comparison.targetRevision)) {
      gaps.push('automatic-pr-target-unverified');
    }
    runtimeValidation = evaluateRuntimeValidation(cycle, records, clock);
    gaps.push(...runtimeValidation.gaps.map(gap => gap.testId ? `${gap.code}:${gap.testId}` : gap.code));
    gaps.push(...runtimeDraftReadinessGaps(input.runtimeReport, {
      cycle, sourceRevision: input.sourceRevision, evidenceDigest: runtimeValidation.evidenceDigest,
      latest: latestRuntimeDraftReport(records, input.repositoryId),
      review: qualifyingRuntimeReview(cycle, records, clock),
      // A records-only caller without verified inputs cannot sign off regardless of settlement evidence.
      settlementCurrent: runtimeSettlementCurrent ?? !candidateInputsCurrent,
    }));
  }
  const artifactEnvironment = input.environment === 'PROD' ? 'STAGING' :
    input.environment;
  if (input.requireArtifact && (assurancePending(cycle, records) ||
    !records.some(record =>
    input.localRepositoryPath && input.remoteRepositoryURL &&
    record.type === 'artifact' &&
    record.id === cycle?.artifacts[artifactEnvironment] &&
    record.artifactId === input.artifactId &&
    record.localRepositoryPath === input.localRepositoryPath &&
    record.remoteRepositoryURL === input.remoteRepositoryURL &&
    currentArtifact(cycle, records, record, input.repositoryId)))) {
    gaps.push('current-deployable-artifact-unverified');
  }
  if (!requiresPr) return {
    verdict: gaps.length ? 'unverified' : 'not-applicable',
    ready: gaps.length === 0, gaps,
    permissions: { publish: false, merge: false, deploy: false },
    reason: 'This environment does not require a PR; artifact/deployment authority remains separate.' };
  if (signOff) {
    const workItemId = cycle?.workItemId ?? pr?.workItemId ?? records[0]?.workItemId;
    const repositoryId = input.repositoryId ?? pr?.repositoryId;
    // Interactive sign-off has no runtime-report prerequisite, but opt-out does not release cleanup.
    if (!automatic) {
      const latest = latestRuntimeDraftReport(records, repositoryId);
      const cleanupGap = latest && latest.workItemId === workItemId && runtimeCleanupGap(latest.runtimeReport);
      if (cleanupGap) gaps.push(cleanupGap);
    }
    gaps.push(...otherMemberRuntimeCleanupGaps(records, workItemId, repositoryId));
  }
  const facts = records.find(r => r.type === 'pr-facts' && r.prRecordId === pr?.id);
  if (!pr) gaps.push('qualifying-pr-missing');
  if (pr?.type === 'pr') gaps.push('pr-observation-unverified');
  if (pr?.type === 'pr-observation' && !currentPr)
    gaps.push('current-pr-observation-differs');
  if (pr?.type === 'pr-observation' &&
      (pr.localRepositoryPath !== input.localRepositoryPath ||
        pr.remoteRepositoryURL !== input.remoteRepositoryURL)) {
    gaps.push('pr-hosted-repository-mismatch');
  }
  if (pr?.type === 'pr-observation' &&
      pr.pullRequestRef !== input.prId) {
    gaps.push('pr-hosted-id-mismatch');
  }
  if (pr && input.repositoryId &&
      pr.repositoryId !== input.repositoryId) {
    gaps.push('pr-repository-mismatch');
  }
  if (pr?.state === 'closed') gaps.push('pr-closed-without-merge');
  if (signOff && pr && pr.state !== 'active') gaps.push('pr-not-open-for-sign-off');
  if (!facts) gaps.push('provider-policy-or-check-metadata-unavailable');
  if (facts) {
    if (pr.sourceRevision !== input.sourceRevision ||
        pr.targetRevision !== input.targetRevision) {
      gaps.push('current-pr-revision-differs');
    }
    if (!input.policyVersion || facts.policyVersion !== input.policyVersion) gaps.push('policy-version-unverified');
    if (!input.sourceRevision || !input.targetRevision || facts.sourceRevision !== input.sourceRevision || facts.targetRevision !== input.targetRevision) gaps.push('stale-source-or-target');
    if (clock.now() - Date.parse(facts.observedAt) > maxAgeMs) gaps.push('re-read-provider-readiness-before-dependent-step');
    if (policy.validation) {
      if (facts.requiredChecks.length === 0) gaps.push('required-check-set-unverified');
      for (const required of facts.requiredChecks) {
        const matching = facts.checks.filter(c =>
          pr?.type === 'pr-observation' ? c.requiredCheckRef === required : c.id === required);
        if (matching.length !== 1 && pr?.type === 'pr-observation')
          gaps.push(`check:${required}:result-ambiguous`);
        const check = matching.length === 1 ? matching[0] : undefined;
        if (!check || check.status !== 'succeeded') { gaps.push(`check:${required}:${check?.status ?? 'missing'}`); continue; }
        const direct = check.testedRevision === input.sourceRevision &&
          check.sourceRevision === input.sourceRevision && check.targetRevision === input.targetRevision;
        const merged = check.testedRevision === check.mergeRevision &&
          facts.mergeContext?.evidenceRef && facts.mergeContext.sourceRevision === input.sourceRevision &&
          facts.mergeContext.targetRevision === input.targetRevision && facts.mergeContext.mergeRevision === check.mergeRevision;
        if (!direct && !merged) gaps.push(`check:${required}:revision-provenance-unverified`);
        if (!check.runKey) gaps.push(`check:${required}:monitor-identity-missing`);
        else {
          const associationKey = monitorAssociationKey({ runKey: check.runKey, workItemId: pr.workItemId,
            prRecordId: pr.id, checkId: check.id,
            ...(pr.type === 'pr-observation' ? {
              prObservationKey: pr.id, requiredCheckRef: check.requiredCheckRef,
              checkResultRef: check.checkResultRef, producerRef: check.producerRef,
            } : {}) });
          if (!facts.runMonitorRefs?.includes(associationKey)) gaps.push(`check:${required}:monitor-not-attached-or-verified`);
        }
      }
    }
    if (policy.reviews && facts.reviewsSatisfied !== true) gaps.push('required-reviews-missing');
    if (policy.merge && (facts.merged !== true || pr?.state !== 'merged')) gaps.push('required-merge-missing');
  }
  return { verdict: gaps.length ? 'unverified' : 'satisfied', ready: gaps.length === 0, gaps,
    ...(runtimeValidation ? { runtimeValidation } : {}),
    permissions: { publish: false, merge: false, deploy: false }, prUrl: pr?.url ?? null };
}
