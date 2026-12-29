import path from 'node:path';
import { choice, digest, id, object, requireThat, strings, text } from './core.mjs';
import { MAX_FULL_SPECIFICATION_REVIEWS, validateEffect } from './authority.mjs';
import { pullRequestObservationVerification, validatePullRequestObservation,
  validateRepositoryObservation } from './repository-observations.mjs';
import { validateCurrentExecutionIdentity, validateExecutionResultIdentity } from './provider-adapters.mjs';
import { hasImmutableArtifactIdentity } from './current-evidence.mjs';
import { validateArtifactResultIdentity } from './external-results.mjs';
import { STAGING_OWNERS } from './staging.mjs';
import { validateObjectReference, validateTestKinds } from './validation-catalog.mjs';
import { validateResetBarrier } from './validation-evidence.mjs';
import { validateRuntimeDraftRecord, validateRuntimeIdentity } from './runtime-validation.mjs';
import { PR_DESCRIPTION_FIELDS, validatePrDescriptionBinding } from './pr-description.mjs';
import { validateDelegatedDocReviewBinding, validateEventStructure } from './doc-review.mjs';

const FIELDS = {
  event: ['schemaVersion', 'sequence', 'kind', 'effect', 'sourceReceiptId', 'sourceReceiptDigest', 'inputDigest', 'delegatedDocReview', 'sessionId', 'repositoryIds', 'snapshots', 'occurredAt', 'digest'],
  'pending-decision': ['sessionId', 'kind', 'effect', 'snapshots', 'policyGeneration', 'delegatedDocReview'],
  'doc-review': ['schemaVersion', 'sequence', 'scope', 'roleKey', 'roles', 'state', 'status', 'sessionId',
    'startupGenerationId', 'startupConfigDigest', 'snapshotSetDigest', 'artifactCount',
    'memberRepositoryIds', 'memberRepositoryIdsDigest', 'memberRepositoryCount', 'manifestRevision',
    'preparedAt', 'finalizedSequence', 'finalizedAt', 'invalidatedAt',
    'findingsCount', 'summary', 'requestedModel', 'requestedReasoningEffort', 'parentSessionModel',
    'plannedEffectiveModel', 'plannedEffectiveReasoningEffort', 'plannedFallbackUsed',
    'effectiveModel', 'effectiveReasoningEffort', 'modelConfirmed', 'fallbackUsed', 'fallbackReason',
    'fallbackCategory', 'fallbackDispatched', 'runtimeFallbackCategory', 'runtimeFallbackReason', 'fallbackFailureId',
    'reviewingSessionId', 'reviewingStartupGenerationId', 'reviewingStartupConfigDigest',
    'entryPerDocReviewId', 'enteredViaChangesRequired', 'phaseGeneration',
    'candidateCycleId', 'candidateIdentity', 'comparisonBasesDigest', 'reviewer', 'reviewers', 'observedReview',
    'passKind', 'observedPassKind', 'findingReviewId', 'findingProof', 'focusedPassReviewId', 'earlierFullReviews', 'dispatchPromptDigest',
    'terminalObservationDigest', 'actualModel'],
  operation: ['sessionId', 'repositoryId', 'bindingKey', 'class', 'action', 'target', 'status', 'correlationKey',
    'requestFingerprint', 'effectFingerprint', 'intent', 'createdAt', 'dispatchBound', 'cycleId', 'candidateDigest', 'artifactId',
    'retryOverrideId', 'priorUncertainOperationId', 'dispatchStartedAt', 'handle', 'evidenceRef', 'expectedMet', 'providerStatus', 'updatedAt', 'candidateStamp',
    'terminalSequence', 'deploymentSequence', 'stageOverride', 'dispatchAmbiguous',
    'environmentBoundaryApplied', 'reservedEventIds', 'intendedOutcome',
    'intendedOutcomeGap', 'hostInvocation', 'resultProof', 'resultGap',
    'testResetBarrier', 'executionSourceRef'],
  reservation: ['eventId', 'operationId'],
  cycle: ['generation', 'candidateDigest', 'sources', 'configDigest', 'testSpecDigest', 'tests', 'results', 'artifacts',
    'deployments', 'reviewRef', 'step', 'pendingPlanSync', 'cause', 'createdAt', 'lastEvidenceSequence',
    'assuranceInvalidated', 'invalidatedEnvironments',
    'environmentInvalidationSequences', 'lastDeploymentSequence', 'storageVersion',
    'testCatalogRef', 'testOutcomeRef', 'resultBarriers', 'automaticReview', 'reviewSpecDigest',
    'specContentDigest', 'candidateReviewSequence', 'earlierRevisions', 'testKinds', 'stagingExecution'],
  'test-evidence': ['sequence', 'cycleId', 'testId', 'testSpecDigest', 'candidateDigest', 'environment', 'implementation',
    'status', 'observedAt', 'activity', 'evidenceRef', 'runId', 'artifactId', 'deploymentId', 'operationId', 'expectedMet', 'owner', 'host', 'eventId',
    'configDigest', 'executionSources', 'executionSourceDigest', 'retainedPayloadRef', 'operationDigest', 'operationState',
    'sourceObservedAt', 'sourceSequence', 'executionProducerKey', 'sourceStartedAt', 'sourceCompletedAt', 'sourceExpiresAt',
    'runtimeIdentity'],
  'runtime-draft-report': ['repositoryId', 'sourceRevision', 'cycleId', 'observedAt', 'runtimeReport', 'section'],
  artifact: ['sequence', 'selectedAt', 'cycleId', 'artifactId', 'environment', 'sourceDigest', 'configDigest', 'buildRunId', 'name', 'artifactType', 'evidenceRef', 'status',
    'repositoryId', 'localRepositoryPath', 'remoteRepositoryURL',
    'provider', 'connection', 'repositoryRef',
    'sourceRevision', 'artifactRef', 'artifactSha256',
    'artifactImmutableVersion', 'artifactRetrievalContext', 'artifactVersionVerified',
    'producingOperationId', 'producingAttemptCapability',
    'producingAttemptRef', 'producingExecution'],
  conflict: ['reason', 'scope', 'references', 'status', 'resolution'],
  locator: ['repositoryId', 'artifactId', 'path', 'digest', 'bindingDigest', 'authorizationId'],
  'audit-reference': ['eventId', 'eventDigest', 'repositoryId', 'commit'],
  'pr-intent': ['provider', 'connection', 'repositoryId', 'sourceRef', 'targetRef', 'sourceRevision', 'targetRevision',
    'draft', 'scope', 'status', 'createdAt', 'prRecordId',
    'localRepositoryPath', 'remoteRepositoryURL', 'sourceRepositoryURL', 'sourceRepositoryIdentity', 'target',
    'class', 'prId', 'descriptionDigest', 'coverageDigest',
    'previousDescriptionDigest', 'descriptionVersion', 'operationId', 'runtimeReportId', 'runtimeCleanupDigest'],
  pr: ['provider', 'connection', 'repositoryId', 'sourceRef', 'targetRef', 'sourceRevision', 'targetRevision',
    'draft', 'prId', 'url', 'state', 'evidenceRef', 'autoMerge', 'scope', 'mergeRevision'],
  'pr-facts': ['prRecordId', 'policyVersion', 'sourceRevision', 'targetRevision', 'requiredChecks', 'checks',
    'reviewsSatisfied', 'merged', 'providerEvidenceRef', 'mergeContext', 'runMonitorRefs', 'observedAt'],
  'repository-observation': ['repositoryId', 'localRepositoryPath', 'remoteRepositoryURL',
    'provider', 'connection', 'repositoryRef', 'revision', 'defaultBranchRef', 'verifiedBranch',
    'observedAt', 'evidenceRef'],
  'pr-observation': ['repositoryId', 'localRepositoryPath', 'remoteRepositoryURL',
    'provider', 'connection', 'repositoryRef', 'pullRequestRef', 'sourceRepositoryURL',
    'sourceRepositoryIdentity',
    'sourceBranchRef', 'targetBranchRef', 'sourceRevision', 'targetRevision', 'draftDescriptionDigest',
    'state', 'sequence', 'previousObservationKey', 'observedAt', 'evidenceRef'],
};
export function validateRecord(record) {
  requireThat(FIELDS[record?.type], 'SCHEMA', 'Unknown local record type');
  object(record, ['type', 'id', 'workItemId', ...FIELDS[record.type]], ['type', 'id', 'workItemId']);
  id(record.id); id(record.workItemId);
  if (record.type === 'runtime-draft-report') validateRuntimeDraftRecord(record);
  if (record.type === 'pr-intent' && record.sourceRepositoryIdentity !== undefined) {
    const fields = ['provider', 'connection', 'repositoryRef'];
    object(record.sourceRepositoryIdentity, fields, fields);
    for (const field of fields) text(record.sourceRepositoryIdentity[field], `PR source ${field}`);
  }
  if (record.type === 'pr-intent' &&
      (record.runtimeReportId !== undefined || record.runtimeCleanupDigest !== undefined)) {
    if (record.runtimeReportId !== undefined) id(record.runtimeReportId, 'runtime draft report ID');
    if (record.runtimeCleanupDigest !== undefined) requireThat(
      typeof record.runtimeCleanupDigest === 'string' && /^[a-f0-9]{64}$/u.test(record.runtimeCleanupDigest),
      'SCHEMA', 'Invalid outstanding runtime cleanup digest');
    requireThat(record.draft === true && record.descriptionDigest !== undefined, 'SCHEMA',
      'Runtime report or cleanup identity requires a draft PR description binding');
  }
  if (record.type === 'pr-intent' &&
      PR_DESCRIPTION_FIELDS.some(field => record[field] !== undefined)) {
    validatePrDescriptionBinding(Object.fromEntries(PR_DESCRIPTION_FIELDS
      .filter(field => record[field] !== undefined).map(field => [field, record[field]])),
    record.class);
    requireThat(/^[a-f0-9]{40,64}$/u.test(record.sourceRevision) &&
      (record.class === 'pr-update' ? typeof record.prId === 'string' &&
        record.prId.length > 0 : record.prId === undefined),
    'SCHEMA', 'Description intent must bind its exact PR action and source');
  }
  if (record.type === 'repository-observation' || record.type === 'pr-observation') {
    id(record.repositoryId, 'repository ID');
    const { type, id: recordId, workItemId, repositoryId, ...observation } = record;
    void type; void recordId; void workItemId; void repositoryId;
    if (record.type === 'repository-observation') {
      requireThat(record.id ===
        `repository-observation-${digest(observation).slice(0, 40)}`,
      'SCHEMA', 'Repository observation ID does not match its evidence');
      validateRepositoryObservation(observation, {
        canonicalLocalRepositoryPath: observation.localRepositoryPath,
        verifiedRemoteRepositoryURL: observation.remoteRepositoryURL,
        verifiedProvider: observation.provider,
        verifiedConnection: observation.connection,
        verifiedRepositoryRef: observation.repositoryRef,
        ...(observation.verifiedBranch === undefined ? {} :
          { verifiedBranch: observation.verifiedBranch }),
      });
    } else {
      requireThat(record.id ===
        `pr-observation-${digest(observation).slice(0, 40)}`,
      'SCHEMA', 'Pull request observation ID does not match its evidence');
      validatePullRequestObservation(observation, pullRequestObservationVerification(observation));
    }
  }
  if (['event', 'pending-decision'].includes(record.type)) {
    validateEffect(record.kind, record.effect);
    requireThat(Array.isArray(record.snapshots), 'SCHEMA', 'Decision snapshots must be an array');
    for (const snapshot of record.snapshots) {
      object(snapshot, ['role', 'repositoryId', 'artifactId', 'locator', 'digest', 'bindingDigest', 'git'],
        ['role', 'locator', 'digest']);
      text(snapshot.locator, 'snapshot locator');
      requireThat(/^[a-f0-9]{64}$/u.test(snapshot.digest), 'SCHEMA', 'Invalid snapshot digest');
      if (snapshot.repositoryId) id(snapshot.repositoryId, 'snapshot repository ID');
      if (snapshot.artifactId) id(snapshot.artifactId, 'snapshot artifact ID');
      if (snapshot.bindingDigest) requireThat(/^[a-f0-9]{64}$/u.test(snapshot.bindingDigest),
        'SCHEMA', 'Invalid external binding digest');
      if (snapshot.git) object(snapshot.git, ['repositoryId', 'commit', 'blob', 'path'], ['repositoryId', 'commit', 'blob', 'path']);
    }
  }
  if (record.type === 'pending-decision' && record.delegatedDocReview !== undefined) {
    validateDelegatedDocReviewBinding(record.delegatedDocReview, {
      sessionId: record.sessionId,
      kind: record.kind,
      effect: record.effect,
    });
  }
  if (record.type === 'event') {
    validateEventStructure(record);
  }
  if (record.type === 'doc-review') {
    requireThat(record.schemaVersion === 1 && Number.isSafeInteger(record.sequence) && record.sequence > 0,
      'SCHEMA', 'Invalid doc-review schema version or sequence');
    choice(record.scope, ['per-doc', 'final-3doc', 'candidate'], 'review scope');
    if (record.comparisonBasesDigest !== undefined) {
      requireThat(record.scope === 'candidate' && /^[a-f0-9]{64}$/u.test(record.comparisonBasesDigest),
        'SCHEMA', 'Comparison base digest must identify the candidate review bases');
    }
    if (record.scope === 'candidate') {
      id(record.candidateCycleId, 'candidate review cycle');
      requireThat(record.roleKey === 'candidate' && record.reviewer &&
        /^[a-f0-9]{64}$/u.test(record.candidateIdentity), 'SCHEMA',
      'Candidate review must identify its cycle, inputs, and selected reviewer');
      if (record.status === 'Passed') requireThat(record.observedReview === true, 'SCHEMA',
        'A passing candidate review requires a correlated observed result');
    }
    choice(record.state, ['prepared', 'finalized', 'superseded'], 'doc-review state');
    if (record.passKind !== undefined) choice(record.passKind, ['full', 'focused'], 'review pass kind');
    if (record.dispatchPromptDigest !== undefined) {
      requireThat(record.passKind && /^[a-f0-9]{64}$/u.test(record.dispatchPromptDigest),
        'SCHEMA', 'Review prompt digest requires a valid pass kind and SHA-256');
    }
    if (record.observedPassKind !== undefined) {
      choice(record.observedPassKind, ['full', 'focused'], 'observed review pass kind');
      requireThat(record.state === 'finalized' && record.observedReview === true &&
        record.observedPassKind === record.passKind, 'SCHEMA', 'Observed review breadth must match the finalized attempt');
    }
    if (record.terminalObservationDigest !== undefined) {
      requireThat(record.scope === 'candidate' && record.observedPassKind &&
        /^[a-f0-9]{64}$/u.test(record.terminalObservationDigest),
      'SCHEMA', 'Terminal observation digest requires an observed candidate review');
    }
    for (const key of ['findingReviewId', 'focusedPassReviewId']) {
      if (record[key] === undefined) continue;
      requireThat(/^doc-review-[a-f0-9]{40}$/u.test(record[key]) &&
        record[key] !== record.id, 'SCHEMA', `Invalid ${key} reference`);
    }
    if (record.findingProof !== undefined) {
      const fields = ['findingSequence', 'findingObservationDigest',
        ...(record.scope === 'candidate' ? ['candidateCycleId', 'findingCandidateDigest'] : [])];
      object(record.findingProof, fields, fields);
      const proof = record.findingProof;
      requireThat(record.findingReviewId && Number.isSafeInteger(proof.findingSequence) &&
        proof.findingSequence > 0 && proof.findingSequence < record.sequence &&
        /^[a-f0-9]{64}$/u.test(proof.findingObservationDigest), 'SCHEMA',
      'Finding proof must bind an earlier observed review');
      if (record.scope === 'candidate') {
        id(proof.candidateCycleId, 'finding review cycle');
        requireThat(/^[a-f0-9]{64}$/u.test(proof.findingCandidateDigest), 'SCHEMA',
          'Finding proof must bind the original candidate content');
      }
    }
    if (record.earlierFullReviews !== undefined) {
      requireThat(record.scope === 'final-3doc' && Number.isSafeInteger(record.earlierFullReviews) &&
        record.earlierFullReviews >= 0 && record.earlierFullReviews <= MAX_FULL_SPECIFICATION_REVIEWS &&
        (record.passKind !== 'full' || record.earlierFullReviews < MAX_FULL_SPECIFICATION_REVIEWS),
      'SCHEMA', 'Only a review of all three specifications counts the full reviews before it');
    }
    if (record.focusedPassReviewId !== undefined) {
      requireThat(record.findingReviewId && record.passKind === 'full',
      'SCHEMA', 'Full confirmations must bind the latest finding set');
    } else if (record.passKind !== 'focused' && record.scope !== 'final-3doc') requireThat(record.findingReviewId === undefined, 'SCHEMA',
      'An initial full review cannot bind a finding set');
    if (record.status === 'Passed' && record.findingReviewId) requireThat(record.observedReview === true,
      'SCHEMA', 'A focused or confirming pass requires a correlated observed result');
    requireThat(/^[a-f0-9]{64}$/u.test(record.snapshotSetDigest), 'SCHEMA', 'Invalid doc-review snapshotSetDigest');
    if (record.state === 'finalized') {
      choice(record.status, ['Passed', 'ChangesRequired', 'Blocked'], 'doc-review verdict');
      requireThat(Number.isSafeInteger(record.finalizedSequence) && record.finalizedSequence > 0,
        'SCHEMA', 'Finalized doc-review requires finalizedSequence');
      requireThat(Number.isSafeInteger(record.findingsCount) && record.findingsCount >= 0,
        'SCHEMA', 'Finalized doc-review requires non-negative integer findingsCount');
      if (record.status === 'Passed') {
        requireThat(record.findingsCount === 0, 'SCHEMA', 'Passed doc-review requires findingsCount === 0');
      } else if (record.status === 'ChangesRequired') {
        requireThat(record.findingsCount > 0, 'SCHEMA', 'ChangesRequired doc-review requires findingsCount > 0');
      }
      text(record.effectiveModel, 'effectiveModel', 200);
      text(record.effectiveReasoningEffort, 'effectiveReasoningEffort', 64);
      if (record.actualModel !== undefined) text(record.actualModel, 'actualModel', 200);
      requireThat(typeof record.modelConfirmed === 'boolean', 'SCHEMA', 'modelConfirmed must be a boolean');
      requireThat(typeof record.fallbackUsed === 'boolean', 'SCHEMA', 'fallbackUsed must be a boolean');
      id(record.reviewingSessionId, 'reviewingSessionId');
      id(record.reviewingStartupGenerationId, 'reviewingStartupGenerationId');
      requireThat(/^[a-f0-9]{64}$/u.test(record.reviewingStartupConfigDigest), 'SCHEMA',
        'Invalid reviewingStartupConfigDigest');
    }
  }
  if (record.type === 'operation') {
    if (record.executionSourceRef !== undefined) {
      requireThat(record.class === 'test' && typeof record.cycleId === 'string',
        'SCHEMA', 'Test dispatch source must belong to a validation-cycle operation');
      validateObjectReference(record.executionSourceRef);
    }
    if (record.testResetBarrier !== undefined) {
      const barrier = record.testResetBarrier;
      validateResetBarrier(barrier);
      requireThat(record.class === 'test' && barrier.operationId === record.id &&
        Number.isSafeInteger(barrier.sequence) && barrier.sequence >= 0 &&
        Number.isSafeInteger(barrier.eventSequence) && barrier.eventSequence >= 0 &&
        Number.isFinite(Date.parse(barrier.at)), 'SCHEMA', 'Dispatch reset barrier differs from its operation');
    }
    choice(record.status, ['prepared', 'dispatching', 'submitted', 'running', 'uncertain', 'succeeded', 'failed', 'cancelled', 'not-started'], 'operation state');
    for (const field of ['repositoryId', 'class', 'target', 'requestFingerprint', 'correlationKey']) text(record[field], field);
    requireThat(typeof record.dispatchBound === 'boolean', 'SCHEMA', 'Operation dispatch binding must be explicit');
    for (const field of ['intendedOutcomeGap', 'resultGap']) {
      if (record[field] !== undefined) text(record[field], field);
    }
    if (record.intendedOutcome !== undefined) {
      object(record.intendedOutcome, ['family', 'actionClass', 'target',
        'requested', 'digest'],
      ['family', 'actionClass', 'target', 'requested', 'digest']);
      const { digest: expected, ...intent } = record.intendedOutcome;
      requireThat(expected === digest(intent), 'DIGEST',
        'Prepared intended outcome has a different identity');
    }
    if (record.hostInvocation !== undefined) {
      object(record.hostInvocation, ['fingerprint', 'sessionDigest',
        'toolName', 'cwdDigest', 'shell', 'hostAdapterId',
        'hostContractDigest', 'hostCallIdDigest'],
      ['fingerprint', 'sessionDigest', 'toolName', 'cwdDigest', 'shell']);
      for (const field of ['fingerprint', 'sessionDigest', 'cwdDigest',
        'hostContractDigest', 'hostCallIdDigest']) {
        if (record.hostInvocation[field] !== undefined) requireThat(
          /^[a-f0-9]{64}$/u.test(record.hostInvocation[field]), 'SCHEMA',
          `Invalid host invocation ${field}`);
      }
    }
    if (record.resultProof !== undefined) {
      object(record.resultProof, ['status', 'dispatchId',
        'intendedOutcomeDigest', 'providerResultId', 'causalKey',
        'resultDigest', 'executionRef', 'attemptCapability', 'attemptRef',
        'executionIdentity', 'artifactIdentity'],
      ['status', 'dispatchId', 'intendedOutcomeDigest', 'resultDigest']);
      requireThat(record.resultProof.dispatchId === record.id &&
        record.resultProof.status === record.status &&
        record.resultProof.intendedOutcomeDigest ===
          record.intendedOutcome?.digest &&
        /^[a-f0-9]{64}$/u.test(record.resultProof.resultDigest),
      'SCHEMA', 'Operation result proof does not match its prepared identity');
      if (record.resultProof.artifactIdentity !== undefined) {
        const identity = validateArtifactResultIdentity(record.resultProof.artifactIdentity);
        requireThat(record.intendedOutcome?.family === 'artifact' &&
          ['artifact', 'artifact-produce'].includes(record.class) &&
          record.resultProof.providerResultId === identity.artifactRef &&
          ['executionRef', 'attemptCapability', 'attemptRef', 'executionIdentity']
            .every(field => record.resultProof[field] === undefined),
        'SCHEMA', 'Artifact result proof must use its immutable artifact identity, not a run handle');
        const target = record.intendedOutcome.target;
        const requested = record.intendedOutcome.requested;
        requireThat(identity.localRepositoryPath === target.localRepositoryPath &&
          identity.remoteRepositoryURL === target.remoteRepositoryURL &&
          (target.provider === undefined ||
            identity.producingExecution.provider === target.provider) &&
          (target.pipeline === undefined ||
            identity.producingExecution.definitionRef === target.pipeline) &&
          identity.sourceRevision === requested.sourceRevision &&
          identity.configDigest === requested.configDigest &&
          identity.artifactName === requested.artifactName,
        'SCHEMA', 'Artifact result identity differs from its prepared repository, producer or source');
        for (const [field, value] of [
          ['artifactRef', identity.artifactRef],
          ['artifactSha256', identity.sha256],
          ['artifactImmutableVersion', identity.immutableVersion],
          ['artifactRetrievalContext', identity.retrievalContext],
          ['producingExecutionRef', identity.producingExecution.executionRef],
          ['producingAttemptRef', identity.producingExecution.attemptRef ?? 'not-applicable'],
        ]) requireThat(requested[field] === undefined || requested[field] === value,
          'SCHEMA', `Artifact result identity differs from prepared ${field}`);
      }
      if (['executionRef', 'attemptCapability', 'attemptRef'].some(field =>
        record.resultProof[field] !== undefined)) {
        text(record.resultProof.executionRef, 'proven execution reference');
        text(record.resultProof.attemptRef, 'proven attempt reference');
        requireThat(
          ['distinct', 'none'].includes(record.resultProof.attemptCapability) &&
          (record.resultProof.attemptCapability === 'none' ?
            record.resultProof.attemptRef === 'not-applicable' :
            !['unknown', 'not-applicable'].includes(record.resultProof.attemptRef)) &&
          record.resultProof.providerResultId ===
            `${record.resultProof.executionRef}:${record.resultProof.attemptRef}`,
        'SCHEMA', 'Operation result proof has inconsistent execution attempt');
      }
      if (record.resultProof.executionIdentity !== undefined) {
        validateExecutionResultIdentity(record.resultProof, {
          ...(record.action?.provider === undefined ? {} :
            { provider: record.action.provider }),
          ...(record.action?.pipeline === undefined ? {} :
            { definitionRef: record.action.pipeline }),
        });
      }
    }
    if (record.terminalSequence !== undefined) requireThat(Number.isSafeInteger(record.terminalSequence) && record.terminalSequence > 0,
      'SCHEMA', 'Operation terminal sequence is invalid');
    if (record.deploymentSequence !== undefined) requireThat(Number.isSafeInteger(record.deploymentSequence) && record.deploymentSequence > 0,
      'SCHEMA', 'Operation deployment sequence is invalid');
  }
  if (record.type === 'cycle') {
    requireThat(Number.isSafeInteger(record.generation) && record.generation > 0 && Array.isArray(record.sources), 'SCHEMA', 'Invalid validation-cycle schema');
    for (const field of ['candidateDigest', 'configDigest', 'testSpecDigest']) text(record[field], field);
    if (record.automaticReview !== undefined) requireThat(typeof record.automaticReview === 'boolean',
      'SCHEMA', 'Validation cycle review mode must be boolean');
    if (record.testKinds !== undefined) validateTestKinds(record.testKinds);
    if (record.stagingExecution !== undefined) {
      object(record.stagingExecution, ['owner', 'location'], ['owner', 'location']);
      choice(record.stagingExecution.owner, STAGING_OWNERS, 'STAGING test owner');
      text(record.stagingExecution.location, 'STAGING test location');
    }
    if (record.specContentDigest !== undefined) requireThat(record.automaticReview === true &&
      /^[a-f0-9]{64}$/u.test(record.specContentDigest), 'SCHEMA', 'Invalid cycle specContentDigest');
    if (record.earlierRevisions !== undefined) requireThat(record.automaticReview === true && record.earlierRevisions?.constructor === Object &&
      Object.values(record.earlierRevisions).every(revisions => Array.isArray(revisions) &&
        revisions.length > 0 && revisions.length <= 100 &&
        revisions.every(revision => /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(revision))),
    'SCHEMA', 'Invalid earlier revisions of a validation cycle');
    if (record.candidateReviewSequence !== undefined) requireThat(record.automaticReview === true &&
      Number.isSafeInteger(record.candidateReviewSequence) && record.candidateReviewSequence > 0,
    'SCHEMA', 'Invalid automatic candidate review supersession sequence');
    if (record.storageVersion === 2) {
      requireThat(record.tests === undefined && record.results === undefined &&
        record.resultBarriers === undefined, 'SCHEMA', 'Referenced cycles cannot embed definitions or results');
      validateObjectReference(record.testCatalogRef);
      validateObjectReference(record.testOutcomeRef);
    } else {
      requireThat(record.storageVersion === undefined && Array.isArray(record.tests) &&
        record.testCatalogRef === undefined && record.testOutcomeRef === undefined,
      'SCHEMA', 'Inline cycle storage is invalid');
      requireThat(record.results && typeof record.results === 'object' && !Array.isArray(record.results),
        'SCHEMA', 'Invalid cycle results');
      if (record.resultBarriers !== undefined) {
        requireThat(record.resultBarriers && typeof record.resultBarriers === 'object' &&
          !Array.isArray(record.resultBarriers), 'SCHEMA', 'Cycle reset barriers must be keyed by test');
        for (const [testId, barrier] of Object.entries(record.resultBarriers)) {
          id(testId); validateResetBarrier(barrier);
        }
      }
    }
    for (const field of ['artifacts', 'deployments']) requireThat(record[field] && typeof record[field] === 'object' && !Array.isArray(record[field]), 'SCHEMA', `Invalid cycle ${field}`);
  }
  if (record.type === 'test-evidence') {
    choice(record.status, ['NotRun', 'Passed', 'Failed'], 'test outcome');
    if (record.runtimeIdentity !== undefined) {
      validateRuntimeIdentity(record.runtimeIdentity);
      requireThat(record.environment === 'local' && record.status !== 'NotRun' &&
        record.sourceCompletedAt && record.retainedPayloadRef, 'EVIDENCE',
      'Local runtime identity requires independently retained terminal execution evidence');
    }
    if (record.retainedPayloadRef !== undefined) validateObjectReference(record.retainedPayloadRef);
    const sourceFields = ['sourceObservedAt', 'sourceSequence', 'executionProducerKey',
      'sourceStartedAt', 'sourceCompletedAt', 'sourceExpiresAt'];
    if (sourceFields.some(field => record[field] !== undefined)) {
      requireThat(sourceFields.every(field => record[field] !== undefined) &&
        record.retainedPayloadRef && record.executionSources &&
        Number.isSafeInteger(record.sourceSequence) && record.sourceSequence > 0 &&
        /^[a-f0-9]{64}$/u.test(record.executionProducerKey) &&
        Number.isFinite(Date.parse(record.sourceObservedAt)) &&
        Number.isFinite(Date.parse(record.sourceStartedAt)) &&
        Date.parse(record.sourceStartedAt) <= Date.parse(record.sourceObservedAt) &&
        (record.sourceCompletedAt === null ||
          Number.isFinite(Date.parse(record.sourceCompletedAt)) &&
            Date.parse(record.sourceCompletedAt) >= Date.parse(record.sourceStartedAt)) &&
        (record.sourceExpiresAt === null || Number.isFinite(Date.parse(record.sourceExpiresAt))),
      'EVIDENCE', 'Normalized evidence must preserve its complete original execution identity');
    }
    if (record.executionSources !== undefined) {
      requireThat(Array.isArray(record.executionSources) &&
        record.executionSourceDigest === digest(record.executionSources) &&
        typeof record.configDigest === 'string', 'EVIDENCE', 'Execution source identity is invalid');
    }
    if (record.operationDigest !== undefined) requireThat(/^[a-f0-9]{64}$/u.test(record.operationDigest),
      'EVIDENCE', 'Operation proof commitment is invalid');
    if (record.operationState !== undefined) {
      requireThat(record.status === 'NotRun' && typeof record.operationId === 'string', 'EVIDENCE',
        'Operation progress state belongs only to nonconclusive test evidence');
      choice(record.operationState, ['dispatching', 'submitted', 'running', 'succeeded', 'failed', 'cancelled'],
        'observed test operation state');
    }
  }
  if (record.type === 'artifact') {
    requireThat(Number.isSafeInteger(record.sequence) && record.sequence > 0,
      'SCHEMA', 'Artifact selection sequence is invalid');
    const producerFields = ['repositoryId', 'localRepositoryPath', 'remoteRepositoryURL',
      'provider', 'connection', 'repositoryRef',
      'sourceRevision', 'artifactRef',
      'producingOperationId', 'producingAttemptCapability',
      'producingAttemptRef'];
    if ([...producerFields, 'artifactSha256', 'artifactImmutableVersion',
      'artifactRetrievalContext', 'artifactVersionVerified',
      'producingExecution'].some(field => record[field] !== undefined)) {
      requireThat(producerFields.every(field => record[field] !== undefined),
        'SCHEMA', 'Current artifact producer identity is incomplete');
      id(record.repositoryId, 'artifact repository ID');
      id(record.producingOperationId, 'producing operation ID');
      for (const field of ['localRepositoryPath', 'remoteRepositoryURL',
        'provider', 'connection', 'repositoryRef',
        'artifactRef', 'producingAttemptRef']) text(record[field], field, 4096);
      choice(record.producingAttemptCapability, ['none', 'distinct'],
        'artifact producing execution attempt capability');
      requireThat(/^[a-f0-9]{40,64}$/u.test(record.sourceRevision) &&
        hasImmutableArtifactIdentity(record), 'SCHEMA',
      'Current artifact requires a full source commit and verified immutable content');
      if (record.producingExecution !== undefined) {
        const identity = validateCurrentExecutionIdentity(
          record.producingExecution, record.producingAttemptCapability);
        requireThat(identity.provider === record.provider &&
          identity.connection === record.connection &&
          (identity.attemptKind === 'known' ?
            identity.attemptRef === record.producingAttemptRef :
            identity.attemptKind === 'not-applicable' &&
              record.producingAttemptRef === 'not-applicable'),
        'SCHEMA', 'Artifact producing execution identity is inconsistent');
      }
    }
  }
  if (record.type === 'conflict') choice(record.status, ['open', 'resolved'], 'conflict state');
  return record;
}
export function validateManifest(manifest) {
  object(manifest, ['schemaVersion', 'revision', 'workItemId', 'coordinatorId', 'repositoryIds', 'artifacts', 'historyStartsAt'],
    ['schemaVersion', 'revision', 'workItemId', 'coordinatorId', 'repositoryIds', 'artifacts', 'historyStartsAt']);
  requireThat(manifest.schemaVersion === 1 && Number.isSafeInteger(manifest.revision), 'SCHEMA', 'Unsupported work-item manifest');
  id(manifest.workItemId); id(manifest.coordinatorId); strings(manifest.repositoryIds, 'repository IDs', 100);
  requireThat(manifest.repositoryIds.includes(manifest.coordinatorId) && Array.isArray(manifest.artifacts), 'SCHEMA', 'Manifest coordinator/artifact mapping is invalid');
  for (const artifact of manifest.artifacts) {
    object(artifact, ['role', 'kind', 'repositoryId', 'artifactId', 'path', 'digest', 'locatorId', 'planned'], ['role', 'kind', 'digest']);
    choice(artifact.role, ['requirements', 'test-plan', 'technical-design'], 'artifact role');
    choice(artifact.kind, ['git', 'external-file'], 'artifact kind');
    if (artifact.artifactId) id(artifact.artifactId, 'artifact ID');
    if (artifact.kind === 'git') {
      requireThat(manifest.repositoryIds.includes(artifact.repositoryId) && typeof artifact.path === 'string' &&
        !path.isAbsolute(artifact.path) && !/^[A-Za-z]:[\\/]/u.test(artifact.path) && !artifact.path.split(/[\\/]/u).includes('..'), 'PATH', 'Portable artifact path must stay within its logical repository');
      requireThat(artifact.planned === true ? artifact.digest === 'pending' : /^[a-f0-9]{64}$/u.test(artifact.digest),
        'SCHEMA', 'Git artifact digest/planned state is invalid');
    } else {
      id(artifact.locatorId);
      if (artifact.repositoryId) requireThat(manifest.repositoryIds.includes(artifact.repositoryId),
        'SCHEMA', 'External artifact repository is not a manifest member');
      requireThat(/^[a-f0-9]{64}$/u.test(artifact.digest), 'SCHEMA', 'External artifact digest is invalid');
    }
  }
  const identities = manifest.artifacts.map(artifact =>
    `${artifact.role}\0${artifact.repositoryId ?? manifest.coordinatorId}\0${artifact.artifactId ?? 'default'}`);
  requireThat(new Set(identities).size === identities.length,
    'SCHEMA', 'Artifact role/repository identity must be unique');
  const gitPaths = manifest.artifacts.filter(artifact => artifact.kind === 'git')
    .map(artifact => `${artifact.repositoryId}\0${artifact.path.replaceAll('\\', '/')}`);
  requireThat(new Set(gitPaths).size === gitPaths.length,
    'SCHEMA', 'One repository path cannot serve multiple artifact roles');
  const locatorIds = manifest.artifacts.filter(artifact => artifact.kind === 'external-file')
    .map(artifact => artifact.locatorId);
  requireThat(new Set(locatorIds).size === locatorIds.length,
    'SCHEMA', 'External locator IDs must be unique');
  return manifest;
}
