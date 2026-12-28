import path from 'node:path';
import { LIMITS, PHASES, byteSize, digest, id, now, object, recordLimit, requireThat, safeRecord, text } from './core.mjs';
import { readBytes, readJson, updateJson } from './files.mjs';
import { currentTestSpecification, loadConfig, requireReadableDocuments, snapshots,
  synchronizeTestPlan } from './artifacts.mjs';
import { applicableOverride, assurancePending, boundToCycle, currentCycle, currentTestEvidence,
  hasStageCompletion, isPublicationDecision, matchesScope, phaseAuthority, requireObservedRepository, reviewPassed, stagePassed,
  validateEffect } from './authority.mjs';
import { activeStartupGeneration, captureDocReviewSnapshotSet, clearPendingDecisionOwners,
  computeDelegatedProvenanceMap, invalidateStaleDocReviewScope, isSnapshotStaleError,
  resolveDelegatedDecisionBinding, specTransitionRequirement, validateAutomaticCandidateInputs, validateEventStructure,
  readDocReviewSession, withSessionStartupLock } from './doc-review.mjs';
import { requireNoEarlyChanges } from './early-changes.mjs';
import { holdsInput } from './hosts.mjs';
import { candidateContentDigest, candidateSnapshot } from './validation.mjs';
import { effectiveStagingExecution, stagingExecutionMatches } from './staging.mjs';
import { cycleTests, plannedTests, requireCatalogSpecification } from './validation-catalog.mjs';
import { captureCycleResultEvents, selectTestObservation } from './validation-evidence.mjs';
import { resolveTestSpecification } from './artifacts.mjs';
import { selectedPushRemote, validateBinding } from './git.mjs';
import { requirePublicationSourceObservation, selectedPublicationRepositoryURL,
  validateSelectedPushRemote } from './repository-observations.mjs';
import { currentDeployment, publicationDestination, requireCurrentCandidateRevisions,
  requireCurrentDeployment,
  requireCurrentRepositoryEvidence } from './current-evidence.mjs';

async function validatePublicationDecision(kind, effect, tx) {
  if (!isPublicationDecision(kind, effect)) return;
  const repositoryId = kind === 'pr-publication' ?
    effect.repositoryId : effect.scope?.repositoryIds?.length === 1 ?
      effect.scope.repositoryIds[0] :
      tx.metadata.members.filter(candidate =>
        candidate.root === effect.localRepositoryPath).length === 1 ?
        tx.metadata.members.find(candidate =>
          candidate.root === effect.localRepositoryPath).repositoryId : undefined;
  const member = tx.metadata.members.find(candidate =>
    candidate.repositoryId === repositoryId);
  requireThat(member && effect.localRepositoryPath === member.root,
    'BINDING', 'Publication consent requires one currently bound local checkout');
  await validateBinding(member);
  let selectedUrl;
  if (kind === 'pr-publication') {
    const config = await loadConfig(tx.metadata, repositoryId);
    selectedUrl = (await selectedPublicationRepositoryURL(member, config.remote,
      effect.remoteRepositoryURL, effect.target)).remoteRepositoryURL;
    const hostedObservation = tx.all().find(record =>
      record.type === 'repository-observation' &&
      record.repositoryId === repositoryId &&
      record.localRepositoryPath === member.root &&
      record.remoteRepositoryURL === selectedUrl);
    requireThat(hostedObservation, 'EVIDENCE',
      'PR publication consent requires an independent hosted repository observation');
    await requirePublicationSourceObservation(tx.metadata, tx.all(),
      hostedObservation, effect.sourceRepositoryURL);
    if (effect.descriptionDigest !== undefined) {
      requireThat((await validateBinding(member)).head === effect.sourceRevision,
        'STALE', 'Description publication consent must name the current bound commit');
      if (effect.publicationAction === 'pr-update') requireThat(tx.all().some(record =>
        record.type === 'pr-observation' && record.state === 'active' &&
        record.repositoryId === repositoryId &&
        record.localRepositoryPath === member.root &&
        record.remoteRepositoryURL === selectedUrl &&
        (record.sourceRepositoryURL ?? record.remoteRepositoryURL) === effect.sourceRepositoryURL &&
        record.pullRequestRef === effect.prId &&
        record.sourceRevision === effect.sourceRevision &&
        record.sourceBranchRef === effect.sourceRef &&
        record.targetBranchRef === effect.targetRef), 'EVIDENCE',
      'Description update consent requires an independently observed matching PR');
    }
  } else {
    const selected = await selectedPushRemote(member, undefined, effect.target);
    selectedUrl = validateSelectedPushRemote(selected);
    requireThat(effect.remoteUrlDigest === digest(selected.pushURLs), 'EVIDENCE',
      'remoteUrlDigest must be the SHA-256 of the JSON list of the current push URLs, for example ["https://host/owner/name"]');
    if (effect.delete !== true) requireThat(
      (await validateBinding(member)).head === effect.sourceRevision,
      'STALE', 'Push consent must name the current full commit');
  }
  requireThat(effect.remoteRepositoryURL === selectedUrl &&
    publicationDestination(tx.all(), {
      repositoryId, localRepositoryPath: member.root,
      remoteRepositoryURL: selectedUrl,
      ...(kind === 'permission' ? { remoteUrlDigest: effect.remoteUrlDigest } : {}),
    }, { push: kind === 'permission' }),
  'EVIDENCE', 'Publication consent requires a current observation of its exact hosted URL');
}

// Refuses before the user is asked for something that cannot be recorded.
function requireCurrentPhase(effect, { phase }) {
  requireThat(!effect.transition || effect.transition.from === phase, 'TRANSITION',
    `The work item is in ${phase}, so the transition from ${effect.transition?.from} does not start at the current phase. ` +
    `If the user wants to return to an earlier stage, use an override of the rule "phase" with the transition from ${phase} to it`);
}

export { captureReceipt } from './hooks.mjs';
export async function prepareDecision(store, input) {
  object(input, ['workItemId', 'sessionId', 'kind', 'effect', 'id', 'delegated'], ['workItemId', 'sessionId', 'kind', 'effect']);
  if (input.delegated !== undefined) {
    requireThat(typeof input.delegated === 'boolean', 'INPUT', 'delegated must be a boolean');
  }
  if (input.delegated === true) {
    requireThat(
      input.kind === 'approval' &&
      input.effect?.transition?.from &&
      ['requirements', 'test-design', 'technical-design'].includes(input.effect.transition.from),
      'AUTHORITY',
      'Delegated approval is restricted to specification-phase transitions (requirements -> test-design -> technical-design -> coding)',
    );
  }
  if (isPublicationDecision(input.kind, input.effect)) {
    requireObservedRepository(input.kind, input.effect, await store.records(id(input.workItemId)));
  }
  validateEffect(input.kind, input.effect, { strict: true, host: store.host });
  const requestedId = input.id ? id(input.id) : null;
  requireThat(!requestedId || requestedId.length <= 94, 'INPUT',
    'Decision ID must leave room for the durable event prefix');
  const runPrepare = () => store.transaction(input.workItemId, async tx => {
    requireCurrentPhase(input.effect, tx.checkpoint);
    await validatePublicationDecision(input.kind, input.effect, tx);
    if (input.kind === 'approval' && input.effect.transition?.from &&
        input.effect.transition.from !== 'requirements') {
      const delegatedProvenance = await computeDelegatedProvenanceMap(store, tx.all(), tx.all());
      requireThat(phaseAuthority(tx.all(), tx.checkpoint, null, {
        clock: store.clock, delegatedProvenance,
      }).active, 'AUTHORITY',
      'Current phase authority is unverified, revoked, or expired; locally confirm or re-establish phase authority before advancing');
    }
    const roles = input.kind === 'approval' ?
      ['requirements', 'test-plan', 'technical-design'].slice(0, PHASES.indexOf(input.effect.transition.to)) : [];
    const boundSession = input.delegated === true ? await readDocReviewSession(store, input.sessionId) :
      await readJson(store.sessionPath(input.sessionId), { optional: true });
    requireThat(boundSession?.workItemId === input.workItemId, 'BINDING', 'Decision session is not bound to this work item');
    if (input.delegated === true) {
      requireThat(activeStartupGeneration(boundSession)?.enabled === true, 'PROVENANCE',
        'Unattended mode is not on in the credited startup session');
      await store.assertAutomaticWorktrees(tx.metadata, tx.all(), { automatic: true });
    }
    const completedRole = input.kind === 'approval' &&
      { requirements: 'requirements', 'test-design': 'test-plan' }[input.effect.transition.from];
    if (completedRole) await requireReadableDocuments(store, input.workItemId, completedRole);
    const invalidateDelegatedStale = async staleMessage => {
      const requirement = specTransitionRequirement(input.effect?.transition);
      const clearedBySession = new Map();
      if (requirement) {
        const latestEvent = tx.all()
          .filter(record => record.type === 'event' && record.effect?.transition?.to === tx.checkpoint.phase)
          .sort((left, right) => right.sequence - left.sequence)[0];
        const phaseGen = latestEvent?.sequence ?? 0;
        const isExpectedSnapshotErr = err =>
          isSnapshotStaleError(err) || ['CAPACITY', 'PATH', 'BINDING'].includes(err?.code);
        let currentSnapshotSetDigest = null;
        try {
          const captured = await captureDocReviewSnapshotSet(
            store, input.workItemId, requirement.roles, { persist: false });
          currentSnapshotSetDigest = captured.snapshotSetDigest;
        } catch (err) {
          if (!isExpectedSnapshotErr(err)) throw err;
          currentSnapshotSetDigest = null;
        }
        let currentDecisionSnapshotSetDigest = null;
        try {
          const capturedDecision = await captureDocReviewSnapshotSet(
            store, input.workItemId, roles, { persist: false });
          currentDecisionSnapshotSetDigest = capturedDecision.snapshotSetDigest;
        } catch (err) {
          if (!isExpectedSnapshotErr(err)) throw err;
          currentDecisionSnapshotSetDigest = null;
        }
        await invalidateStaleDocReviewScope(store, tx, {
          scope: requirement.scope,
          roleKey: requirement.roleKey,
          phaseGen,
          expectedPhase: input.effect.transition.from,
          clearedBySession,
          currentSnapshotSetDigest,
          currentDecisionSnapshotSetDigest,
          checkDecisionSnapshots: true,
        });
      }
      return { staleError: staleMessage, clearedBySession };
    };
    let preparedSnapshots;
    let delegatedDocReview;
    if (input.delegated === true) {
      await requireNoEarlyChanges(store, { ...tx, records: tx.all() });
      try {
        await captureDocReviewSnapshotSet(store, input.workItemId, roles, { persist: false });
        preparedSnapshots = await snapshots(store, input.workItemId, roles, { persist: true });
        const resolved = await resolveDelegatedDecisionBinding(
          store, tx, input.sessionId, input.kind, input.effect, preparedSnapshots);
        delegatedDocReview = resolved.delegatedDocReview;
      } catch (error) {
        if (isSnapshotStaleError(error) || ['CAPACITY', 'PATH', 'BINDING'].includes(error?.code)) {
          return await invalidateDelegatedStale(error.message);
        }
        throw error;
      }
    } else {
      preparedSnapshots = await snapshots(store, input.workItemId, roles, { persist: true });
    }
    const decisionId = requestedId ?? `decision-${digest({
      workItemId: input.workItemId,
      sessionId: input.sessionId,
      kind: input.kind,
      effect: input.effect,
      snapshots: preparedSnapshots,
      policyGeneration: tx.checkpoint.policyGeneration,
      ...(delegatedDocReview ? { delegatedDocReview } : {}),
    }).slice(0, 40)}`;
    const pending = {
      type: 'pending-decision',
      id: decisionId,
      workItemId: input.workItemId,
      sessionId: input.sessionId,
      kind: input.kind,
      effect: input.effect,
      snapshots: preparedSnapshots,
      policyGeneration: tx.checkpoint.policyGeneration,
      ...(delegatedDocReview ? { delegatedDocReview } : {}),
    };
    const previous = tx.get(decisionId);
    const candidateEventIds = [decisionId, `event-${decisionId}`];
    let existingEvent = tx.all().find(record => record.type === 'event' && candidateEventIds.includes(record.id)) ?? null;
    if (!existingEvent) {
      for (const candidateId of candidateEventIds) {
        const archived = await readJson(path.join(store.workPath(input.workItemId),
          'evidence', `${candidateId}.json`), { optional: true });
        if (archived) {
          existingEvent = archived;
          break;
        }
      }
    }
    requireThat(!existingEvent, 'ID_CONFLICT', 'Decision ID is already bound to an applied decision event');
    requireThat(!previous || digest(previous) === digest(pending), 'ID_CONFLICT', 'Decision ID already binds different content');
    safeRecord(pending, recordLimit(pending));
    const obsoletePendings = input.delegated === true ?
      tx.all().filter(record =>
        record.type === 'pending-decision' &&
        record.id !== decisionId &&
        record.sessionId === input.sessionId &&
        record.delegatedDocReview !== undefined &&
        record.effect?.transition?.from === input.effect?.transition?.from &&
        record.effect?.transition?.to === input.effect?.transition?.to) :
      [];
    const peakMap = new Map(tx.all().map(record => [record.id, record]));
    const prevPeak = peakMap.get(pending.id);
    if (!prevPeak || byteSize(pending) > byteSize(prevPeak)) peakMap.set(pending.id, pending);
    requireThat(byteSize([...peakMap.values()]) <= LIMITS.workingSet, 'CAPACITY',
      'Working set budget exceeded; archive the finished records with `sdlc prune` before preparing a decision');
    for (const obsoletePending of obsoletePendings) {
      tx.remove(obsoletePending.id);
    }
    tx.put(pending);
    await updateJson(store.sessionPath(input.sessionId), { schemaVersion: 1, revision: 0, sessionId: input.sessionId }, session => {
      requireThat(session.workItemId === input.workItemId, 'BINDING', 'Decision session is not bound to this work item');
      session.pendingDecisionId = pending.id;
      return session;
    });
    return pending;
  });
  const prepared = input.delegated === true ?
    await withSessionStartupLock(store, input.sessionId, runPrepare) :
    await runPrepare();
  if (prepared?.staleError) {
    await clearPendingDecisionOwners(store, prepared.clearedBySession ?? new Map());
    requireThat(false, 'STALE', prepared.staleError);
  }
  return prepared;
}
async function validateCycleDecision(kind, effect, tx, store) {
  if (!['stage-completion', 'dev-authorization', 'review-result', 'staging-promotion', 'staging-result'].includes(kind)) return;
  const cycle = currentCycle(tx.all(), tx.checkpoint);
  requireThat(!assurancePending(cycle, tx.all()), 'STALE',
    'Validation assurance was invalidated; start a new cycle before recording stage decisions');
  requireThat(boundToCycle(effect, cycle), 'STALE', 'Decision does not match the current candidate, cycle, configuration and test specification');
  requireThat(candidateContentDigest(await candidateSnapshot(tx.metadata, tx.manifest)) === cycle.candidateDigest &&
    await currentTestSpecification(store, tx.checkpoint.workItemId, plannedTests(cycle)) === cycle.testSpecDigest,
  'STALE', 'Candidate or Test Plan changed; start a new validation cycle before applying this decision');
  if (cycle.automaticReview && (kind === 'dev-authorization' || effect.completedStage === 'review')) {
    const { candidateReviewSpecDigest } = await import('./doc-review.mjs');
    requireThat(await candidateReviewSpecDigest(store, cycle.workItemId) === cycle.reviewSpecDigest,
      'STALE', 'Candidate review specifications changed; restart local validation');
  }
  requireCatalogSpecification(cycle, await resolveTestSpecification(store, tx.checkpoint.workItemId));
  const records = tx.all();
  if (kind === 'staging-result' ||
      kind === 'staging-promotion' ||
      kind === 'stage-completion' && ['DEV', 'STAGING'].includes(effect.completedStage)) {
    await requireCurrentCandidateRevisions(tx.metadata, cycle, records);
    const environment = kind === 'staging-promotion' ? 'DEV' :
      kind === 'staging-result' ? 'STAGING' : effect.completedStage;
    const deployment = tx.get(cycle.deployments[environment]);
    if (kind !== 'staging-promotion' || effect.completedStage === 'DEV') {
      requireCurrentDeployment(cycle, records, deployment, environment);
      requireThat(effect.deploymentId === deployment.id, 'EVIDENCE',
        'Decision must identify the current proven deployment');
    }
    if (deployment) await requireCurrentRepositoryEvidence(tx.metadata, cycle,
      records, deployment.repositoryId, deployment.intendedOutcome?.target);
  }
  const action = { class: kind, environment: kind === 'dev-authorization' ? 'DEV' :
    ['staging-promotion', 'staging-result'].includes(kind) ? 'STAGING' :
      kind === 'stage-completion' &&
        ['DEV', 'STAGING'].includes(effect.completedStage) ?
        effect.completedStage : undefined, target: effect.target,
    owner: effect.owner, host: effect.host,
    repositoryId: effect.scope?.repositoryIds?.length === 1 ?
      effect.scope.repositoryIds[0] : tx.metadata.coordinatorId };
  const waive = rule => applicableOverride(records, rule, action, { cycleId: cycle.id, clock: store.clock });
  const needsReview = kind === 'dev-authorization' || effect.completedStage === 'review';
  const currentReview = needsReview && reviewPassed(cycle, records, store.clock) &&
    (!cycle.automaticReview || await validateAutomaticCandidateInputs(store, tx, cycle));
  if (kind === 'stage-completion') {
    const complete = effect.completedStage === 'review' ? currentReview :
      stagePassed(cycle, records, effect.completedStage, store.clock);
    requireThat(complete || waive('stage-evidence'), 'EVIDENCE', 'Stage completion requires current successful evidence or explicit override');
    if (['DEV', 'STAGING'].includes(effect.completedStage)) requireThat(effect.deploymentId === cycle.deployments[effect.completedStage] || waive('stage-evidence'),
      'EVIDENCE', 'Environment completion must identify the current deployment attempt');
    if (effect.completedStage === 'STAGING') {
      const deployment = tx.get(cycle.deployments.STAGING);
      action.repositoryId = deployment?.repositoryId;
      requireThat(effect.target === deployment?.target &&
        matchesScope({ effect }, action, records),
      'AUTHORITY',
      'STAGING completion target and scope must match the current environment');
    }
  }
  if (kind === 'dev-authorization') {
    requireThat(stagePassed(cycle, records, 'local', store.clock) || waive('local-validation'), 'EVIDENCE', 'Required local tests must pass before DEV authorization');
    requireThat(currentReview || waive('candidate-review'), 'EVIDENCE', 'Current candidate Review evidence must pass before DEV authorization');
    const completedReview = cycle.automaticReview ? currentReview : hasStageCompletion(records, cycle, 'review', store.clock);
    requireThat(effect.completedStage === 'review' || completedReview || waive('review-completion'),
      'AUTHORITY', 'Confirm Review completion separately or in this decision');
    text(effect.target, 'DEV target');
  }
  if (kind === 'review-result') {
    requireThat(!cycle.automaticReview, 'PROVENANCE',
      'Use correlated candidate-review evidence for this automatic validation cycle');
    requireThat(stagePassed(cycle, records, 'local', store.clock) || waive('local-validation'),
      'EVIDENCE', `Run every required local test before accepting a ${store.host.words.REVIEW_COMMAND} result`);
    const unresolvedFindings = records.some(record => record.type === 'event' && record.kind === 'review-result' &&
      boundToCycle(record.effect, cycle) && record.effect.status === 'ChangesRequired');
    requireThat(!(unresolvedFindings && effect.status === 'Passed') || waive('review-findings'),
      'EVIDENCE', `Blocking ${store.host.words.REVIEW_COMMAND} findings require a changed candidate/new cycle or an explicit scoped override`);
  }
  if (kind === 'staging-promotion') {
    requireThat(stagePassed(cycle, records, 'DEV', store.clock) || waive('dev-validation'), 'EVIDENCE', 'DEV tests must pass before STAGING promotion');
    requireThat(effect.completedStage === 'DEV' || hasStageCompletion(records, cycle, 'DEV', store.clock) || waive('dev-completion'), 'AUTHORITY', 'Confirm DEV completion separately or in this decision');
    if (effect.completedStage === 'DEV') requireThat(
      (Boolean(cycle.deployments.DEV) && effect.deploymentId === cycle.deployments.DEV) || waive('dev-completion'),
      'EVIDENCE', 'Combined DEV completion must identify the current deployment attempt');
    text(effect.target, 'STAGING target');
  }
  if (kind === 'staging-result') {
    const deployment = tx.get(cycle.deployments.STAGING);
    action.repositoryId = deployment?.repositoryId;
    requireThat(currentDeployment(cycle, records, deployment, 'STAGING') &&
      effect.deploymentId === deployment.id &&
      effect.artifactId === deployment.artifactId && effect.target === deployment.target,
    'EVIDENCE', 'STAGING result must match the current successful deployment, target and artifact');
    const configuration = await loadConfig(tx.metadata,
      deployment.repositoryId);
    const execution = effectiveStagingExecution(records, cycle,
      configuration, { action, clock: store.clock });
    requireThat(stagingExecutionMatches(execution, effect.owner, effect.host),
      'HOST',
      'STAGING result owner/location does not match the effective execution contract');
    requireThat(matchesScope({ effect }, action, records), 'AUTHORITY',
      'STAGING result scope does not match the current deployment');
    requireThat(effect.testIds.every(testId => cycleTests(cycle).some(test =>
      test.id === testId && test.environment === 'STAGING' &&
      (execution.overrideId ||
        (test.owner === effect.owner && test.location === effect.host)))),
    'EVIDENCE',
    'STAGING result includes a test outside the effective STAGING execution plan');
  }
}
// An unattended run may have only one user input: its launch prompt. After a fix, that prompt still covers the DEV test or the branch
// push it named, but only for the current automatic candidate and with every other term unchanged. The agent finds the
// environment itself, so the DEV target may differ, for example if the first one did not answer. Returns what
// makes the new decision distinct; every other reuse of a receipt stays an ID conflict.
function repeatedUnattendedGrant(existing, receipt, kind, effect, tx, clock) {
  if (existing?.kind !== kind || !effect || receipt.source !== 'userPromptSubmitted') return null;
  const cycle = currentCycle(tx.all(), tx.checkpoint);
  if (!cycle?.automaticReview) return null;
  const sameTerms = varying => {
    const terms = value => digest(Object.fromEntries(Object.entries(value).filter(([key]) => !varying.includes(key))));
    return terms(existing.effect) === terms(effect);
  };
  if (kind === 'dev-authorization') {
    const otherTarget = effect.target !== existing.effect.target;
    return effect.cycleId === cycle.id && (otherTarget || existing.effect.cycleId !== cycle.id) &&
      sameTerms(['cycleId', 'candidateDigest', 'testSpecDigest', 'target']) ?
      { cycleId: cycle.id, ...(otherTarget ? { target: effect.target } : {}) } : null;
  }
  if (kind === 'permission' && effect.grant === 'push') return effect.sourceRevision &&
    effect.sourceRevision !== existing.effect.sourceRevision && sameTerms(['sourceRevision']) &&
    cycle.sources.some(source => source.revision === effect.sourceRevision) &&
    reviewPassed(cycle, tx.all(), clock) ? { sourceRevision: effect.sourceRevision } : null;
  return null;
}
export async function applyDecision(store, input) {
  const isDelegated = input?.delegated === true;
  let receipt = null;
  if (isDelegated) {
    object(input, ['workItemId', 'sessionId', 'decisionId', 'delegated', 'kind', 'effect'],
      ['workItemId', 'sessionId', 'decisionId', 'delegated']);
    id(input.workItemId, 'work item ID');
    id(input.sessionId, 'session ID');
    id(input.decisionId, 'decision ID');
  } else {
    object(input, ['workItemId', 'sessionId', 'receiptId', 'input', 'decisionId', 'kind', 'effect', 'delegated'],
      ['workItemId', 'sessionId', 'receiptId', 'input']);
    if (input.delegated !== undefined) {
      requireThat(input.delegated === false, 'INPUT', 'delegated must be a boolean');
    }
    receipt = await readJson(path.join(store.runtime, 'sessions', id(input.sessionId), 'receipts', `${id(input.receiptId)}.json`), { limit: LIMITS.record });
    requireThat(receipt.sessionId === input.sessionId && ['userPromptSubmitted', 'ask_user'].includes(receipt.source) &&
      holdsInput(store.host, receipt, input.input), 'PROVENANCE', 'Complete input does not match the captured user receipt/session');
    requireThat(receipt.captureProvenance !== 'direct-uncredited', 'PROVENANCE',
      'This message does not count as the user\'s decision, because a command that might call the input hooks was still noted as ' +
      'running when it arrived. End the turn, let the user answer again in an ordinary message, and use the receipt of that one');
  }
  const runApply = () => store.transaction(input.workItemId, async tx => {
    requireThat(!tx.checkpointMissing, 'RECOVERY',
      'The checkpoint is missing; run sdlc resume and restore audited sequence state before applying a decision');
    const priorEvent = input.decisionId ? tx.get(`event-${input.decisionId}`) : null;
    const archivedPrior = input.decisionId ? await readJson(path.join(store.workPath(input.workItemId),
      'evidence', `event-${input.decisionId}.json`), { optional: true }) : null;
    const pending = input.decisionId ? tx.get(input.decisionId) : null;
    const preliminaryKind = input.kind ?? pending?.kind ?? priorEvent?.kind ?? archivedPrior?.kind;
    const preliminaryEffect = input.effect ?? pending?.effect ?? priorEvent?.effect ?? archivedPrior?.effect;
    const receiptEventId = extra => `decision-${digest({ receiptId: receipt.id, workItemId: input.workItemId,
      kind: preliminaryKind, scope: preliminaryEffect?.scope ?? {}, itemId: preliminaryEffect?.itemId ?? null,
      ...extra }).slice(0, 40)}`;
    const findEvent = async recordId => tx.all().find(record => record.type === 'event' && record.id === recordId) ??
      await readJson(path.join(store.workPath(input.workItemId), 'evidence', `${recordId}.json`), { optional: true });
    let eventId = input.decisionId ? `event-${input.decisionId}` : receiptEventId();
    let existing = await findEvent(eventId);
    const repeated = input.decisionId ? null :
      repeatedUnattendedGrant(existing, receipt, preliminaryKind, preliminaryEffect, tx, store.clock);
    if (repeated) {
      eventId = receiptEventId(repeated);
      existing = await findEvent(eventId);
    }
    requireThat(!input.decisionId || pending?.type === 'pending-decision' || priorEvent?.type === 'event' || archivedPrior?.type === 'event',
      'PROVENANCE', 'Prepared decision is unavailable');
    const kind = preliminaryKind ?? existing?.kind;
    const effect = preliminaryEffect ?? existing?.effect;
    if (!existing) requireObservedRepository(kind, effect, tx.all());
    validateEffect(kind, effect, existing ? {} : { strict: true, host: store.host });
    if (!existing) {
      if (!isDelegated) {
        requireThat(receipt.captureProvenance === 'supported-input-hook', 'PROVENANCE',
          'Capture provenance is unavailable; historical receipts cannot grant new managed authority');
        await validatePublicationDecision(kind, effect, tx);
      }
    }
    if (existing) {
      requireThat(Boolean(existing.delegatedDocReview) === isDelegated, 'ID_CONFLICT',
        'Effective decision ID cannot be reused across human and delegated provenance modes');
      if (isDelegated) {
        requireThat(existing.sessionId === input.sessionId &&
          (!input.kind || existing.kind === input.kind) &&
          (!input.effect || digest(existing.effect) === digest(input.effect)),
        'ID_CONFLICT', 'Effective decision ID reused with different content');
      } else {
        requireThat(existing.sourceReceiptId === receipt.id && existing.sourceReceiptDigest === digest(receipt) &&
          digest(existing.effect) === digest(effect) && existing.kind === kind,
        'ID_CONFLICT', 'Effective decision ID reused with different content');
      }
      if (pending) {
        const pendingMatches = pending.type === 'pending-decision' &&
          Boolean(pending.delegatedDocReview) === isDelegated &&
          pending.sessionId === existing.sessionId &&
          pending.kind === existing.kind &&
          digest(pending.effect) === digest(existing.effect) &&
          (!isDelegated || digest(pending.delegatedDocReview) === digest(existing.delegatedDocReview));
        requireThat(pendingMatches, 'ID_CONFLICT',
          'Pending decision with this ID does not match the previously applied decision event');
        tx.remove(pending.id);
      }
      return { event: existing, idempotent: true };
    }
    if (pending) {
      requireThat(Boolean(pending.delegatedDocReview) === isDelegated, 'PROVENANCE',
        'Prepared decision provenance mode does not match applyDecision mode');
      requireThat(pending.sessionId === input.sessionId && pending.workItemId === input.workItemId,
        'PROVENANCE', 'Prepared decision does not belong to this session/work item');
      if (!isDelegated) {
        requireThat(receipt.pendingDecisionId === pending.id, 'PROVENANCE',
          'Receipt is not bound to this prepared decision');
      }
      requireThat(pending.kind === kind && digest(pending.effect) === digest(effect), 'ID_CONFLICT', 'Applied interpretation differs from prepared decision');
      requireThat(pending.policyGeneration === tx.checkpoint.policyGeneration, 'STALE', 'Policy changed while awaiting the decision');
      if (isDelegated) await store.assertAutomaticWorktrees(tx.metadata, tx.all(), { automatic: true });
      let currentSnapshots = null;
      let snapshotError = null;
      const mandatoryRoles = kind === 'approval' && effect?.transition?.to ?
        ['requirements', 'test-plan', 'technical-design'].slice(0, PHASES.indexOf(effect.transition.to)) : [];
      const snapshotRoles = mandatoryRoles.length > 0 ?
        mandatoryRoles :
        [...new Set(pending.snapshots.map(snapshot => snapshot.role))];
      try {
        if (isDelegated) {
          await captureDocReviewSnapshotSet(store, input.workItemId, snapshotRoles, { persist: false });
        }
        currentSnapshots = await snapshots(store, input.workItemId, snapshotRoles);
      } catch (error) {
        if (isDelegated && (isSnapshotStaleError(error) || ['CAPACITY', 'PATH', 'BINDING'].includes(error?.code))) {
          snapshotError = error.message;
        } else throw error;
      }
      const contentBindings = items => items.map(({ git, ...content }) => content);
      const snapshotsMatch = !snapshotError &&
        digest(contentBindings(currentSnapshots)) === digest(contentBindings(pending.snapshots));
      if (!snapshotsMatch) {
        if (isDelegated) {
          const clearedBySession = new Map();
          const requirement = specTransitionRequirement(effect?.transition);
          if (requirement) {
            const currentPhaseGen = tx.all()
              .filter(record => record.type === 'event' && record.effect?.transition?.to === tx.checkpoint.phase)
              .sort((left, right) => right.sequence - left.sequence)[0]?.sequence ?? 0;
            const isExpectedSnapshotErr = err =>
              isSnapshotStaleError(err) || ['CAPACITY', 'PATH', 'BINDING'].includes(err?.code);
            let currentSnapshotSetDigest = null;
            let currentDecisionSnapshotSetDigest = null;
            try {
              const captured = await captureDocReviewSnapshotSet(
                store, input.workItemId, requirement.roles, { persist: false });
              currentSnapshotSetDigest = captured.snapshotSetDigest;
            } catch (err) {
              if (!isExpectedSnapshotErr(err)) throw err;
              currentSnapshotSetDigest = null;
            }
            try {
              const capturedDecision = await captureDocReviewSnapshotSet(
                store, input.workItemId, snapshotRoles, { persist: false });
              currentDecisionSnapshotSetDigest = capturedDecision.snapshotSetDigest;
            } catch (err) {
              if (!isExpectedSnapshotErr(err)) throw err;
              currentDecisionSnapshotSetDigest = null;
            }
            await invalidateStaleDocReviewScope(store, tx, {
              scope: requirement.scope,
              roleKey: requirement.roleKey,
              phaseGen: currentPhaseGen,
              expectedPhase: effect.transition.from,
              clearedBySession,
              currentSnapshotSetDigest,
              currentDecisionSnapshotSetDigest,
              checkDecisionSnapshots: true,
              staleReviewIds: [pending.delegatedDocReview?.authoritativeReviewId].filter(Boolean),
            });
          }
          if (tx.get(pending.id)) {
            if (!clearedBySession.has(pending.sessionId)) clearedBySession.set(pending.sessionId, []);
            clearedBySession.get(pending.sessionId).push(pending.id);
            tx.remove(pending.id);
          }
          return {
            staleError: snapshotError ?? 'Artifacts changed after the approval request; prepare a fresh doc-review attempt',
            clearedBySession,
          };
        }
        requireThat(false, 'STALE', 'Artifacts changed after the approval request');
      }
      if (isDelegated) {
        const approvingSession = await readDocReviewSession(store, input.sessionId);
        const approvingGen = activeStartupGeneration(approvingSession);
        if (!approvingGen?.enabled) {
          tx.remove(pending.id);
          return {
            errorCode: 'PROVENANCE',
            staleError: 'Unattended mode is no longer on in the approving session',
          };
        }
        const approvingGenChanged = approvingGen.generationId !== pending.delegatedDocReview.approvingStartupGenerationId ||
          approvingGen.configDigest !== pending.delegatedDocReview.approvingStartupConfigDigest;
        if (approvingGenChanged) {
          tx.remove(pending.id);
          return {
            staleError: 'Approving session startup configuration changed after decision prepare; re-prepare the decision',
          };
        }
        let revalidated = null;
        let staleMessage = null;
        try {
          revalidated = await resolveDelegatedDecisionBinding(
            store, tx, input.sessionId, kind, effect, currentSnapshots);
        } catch (error) {
          if (isSnapshotStaleError(error)) staleMessage = error.message;
          else throw error;
        }
        if (staleMessage || digest(revalidated.delegatedDocReview) !== digest(pending.delegatedDocReview)) {
          const clearedBySession = new Map();
          const requirement = specTransitionRequirement(effect?.transition);
          if (requirement) {
            const currentPhaseGen = tx.all()
              .filter(record => record.type === 'event' && record.effect?.transition?.to === tx.checkpoint.phase)
              .sort((left, right) => right.sequence - left.sequence)[0]?.sequence ?? 0;
            const isExpectedSnapshotErr = err =>
              isSnapshotStaleError(err) || ['CAPACITY', 'PATH', 'BINDING'].includes(err?.code);
            let currentSnapshotSetDigest = null;
            try {
              const captured = await captureDocReviewSnapshotSet(
                store, input.workItemId, requirement.roles, { persist: false });
              currentSnapshotSetDigest = captured.snapshotSetDigest;
            } catch (err) {
              if (!isExpectedSnapshotErr(err)) throw err;
              currentSnapshotSetDigest = null;
            }
            let currentDecisionSnapshotSetDigest = null;
            try {
              const capturedDecision = await captureDocReviewSnapshotSet(
                store, input.workItemId, snapshotRoles, { persist: false });
              currentDecisionSnapshotSetDigest = capturedDecision.snapshotSetDigest;
            } catch (err) {
              if (!isExpectedSnapshotErr(err)) throw err;
              currentDecisionSnapshotSetDigest = null;
            }
            await invalidateStaleDocReviewScope(store, tx, {
              scope: requirement.scope,
              roleKey: requirement.roleKey,
              phaseGen: currentPhaseGen,
              expectedPhase: effect.transition.from,
              clearedBySession,
              currentSnapshotSetDigest,
              currentDecisionSnapshotSetDigest,
              checkDecisionSnapshots: true,
              staleReviewIds: [pending.delegatedDocReview?.authoritativeReviewId].filter(Boolean),
            });
          }
          if (tx.get(pending.id)) {
            if (!clearedBySession.has(pending.sessionId)) clearedBySession.set(pending.sessionId, []);
            clearedBySession.get(pending.sessionId).push(pending.id);
            tx.remove(pending.id);
          }
          return {
            staleError: staleMessage ?? 'Artifacts, registrations, bound members, or authoritative doc-reviews changed after decision prepare',
            clearedBySession,
          };
        }
      }
      for (const snapshot of pending.snapshots) requireThat(digest(await readBytes(path.join(store.workPath(input.workItemId), 'snapshots', snapshot.digest), LIMITS.artifact)) === snapshot.digest,
        'PROVENANCE', 'Approval snapshot is unavailable or corrupt');
    } else {
      requireThat(!isDelegated && kind !== 'approval', 'PROVENANCE', 'Phase approvals require decision prepare and retrievable snapshots');
    }
    requireCurrentPhase(effect, tx.checkpoint);
    if (kind === 'approval' && effect.transition?.from && effect.transition.from !== 'requirements') {
      const delegatedProvenance = await computeDelegatedProvenanceMap(store, tx.all(), tx.all());
      requireThat(phaseAuthority(tx.all(), tx.checkpoint, null, {
        clock: store.clock, delegatedProvenance,
      }).active, 'AUTHORITY',
      'Current phase authority is unverified, revoked, or expired; locally confirm or re-establish phase authority before advancing');
    }
    await validateCycleDecision(kind, effect, tx, store);
    const event = {
      type: 'event',
      schemaVersion: 1,
      id: eventId,
      workItemId: input.workItemId,
      sequence: Math.max(tx.checkpoint.policyGeneration ?? 0,
        ...tx.all().filter(r => r.type === 'event').map(r => r.sequence)) + 1,
      kind,
      effect,
      ...(isDelegated ? {
        delegatedDocReview: pending.delegatedDocReview,
      } : {
        sourceReceiptId: receipt.id,
        sourceReceiptDigest: digest(receipt),
        inputDigest: receipt.inputDigest,
      }),
      sessionId: input.sessionId,
      repositoryIds: tx.metadata.members.map(member => member.repositoryId).sort(),
      snapshots: pending?.snapshots ?? [],
      occurredAt: isDelegated ? now(store.clock) : receipt.capturedAt,
    };
    event.digest = digest(event);
    safeRecord(event, recordLimit(event));
    if (pending) tx.remove(pending.id);
    const clearedBySession = new Map();
    if (effect.transition) {
      for (const obsolete of tx.all().filter(record =>
        record.type === 'pending-decision' &&
        record.effect?.transition?.from === effect.transition.from)) {
        const owner = obsolete.sessionId;
        if (!clearedBySession.has(owner)) clearedBySession.set(owner, []);
        clearedBySession.get(owner).push(obsolete.id);
        tx.remove(obsolete.id);
      }
    }
    tx.put(event);
    if (kind === 'review-result') {
      const cycle = currentCycle(tx.all(), tx.checkpoint);
      cycle.reviewRef = event.id;
      cycle.step = effect.status === 'Passed' ? 'awaiting-dev-authorization' :
        effect.status === 'ChangesRequired' ? 'review-changes-required' : 'review-blocked';
      cycle.pendingPlanSync = true;
      tx.put(cycle);
    }
    if (kind === 'staging-result') {
      const cycle = currentCycle(tx.all(), tx.checkpoint);
      captureCycleResultEvents(tx, cycle, [event]);
      for (const testId of effect.testIds) {
        const test = cycleTests(cycle).find(item => item.id === testId);
        selectTestObservation(cycle, testId, currentTestEvidence(cycle, tx.all(), test, store.clock));
      }
      cycle.pendingPlanSync = true;
      tx.put(cycle);
    }
    return { event, idempotent: false, clearedBySession };
  });
  const result = isDelegated ?
    await withSessionStartupLock(store, input.sessionId, runApply) :
    await runApply();
  if (result?.clearedBySession?.size) {
    await clearPendingDecisionOwners(store, result.clearedBySession);
  }
  if (input.decisionId) await updateJson(store.sessionPath(input.sessionId), {}, session => {
    if (session.pendingDecisionId === input.decisionId) session.pendingDecisionId = null;
    return session;
  });
  if (result?.staleError) {
    requireThat(false, result.errorCode ?? 'STALE', result.staleError);
  }
  if (['staging-result', 'review-result', 'revocation'].includes(result.event.kind)) {
    await synchronizeTestPlan(store, input.workItemId);
  }
  return result;
}
export function verifyEvent(event) {
  id(event?.id); id(event?.workItemId);
  validateEffect(event.kind, event.effect);
  validateEventStructure(event);
  safeRecord(event, recordLimit(event));
  return event;
}
