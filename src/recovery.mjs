import { LIMITS, byteSize, detailCommand, digest, object, requireThat, safeSummary, summaryPage, unsafeSummaryContent } from './core.mjs';
import { readBytes, readJson, updateJson } from './files.mjs';
import { projectCheckpoint } from './store.mjs';
import { bindingKey } from './git.mjs';
import { artifactDocumentId, artifactLocator, artifactPath, artifactRepositoryId, currentTestSpecification, loadConfig, snapshotLocators, snapshots, synchronizeTestPlan, testSpecificationDigest } from './artifacts.mjs';
import { activeEvents, applicableOverride, currentAutomaticReview, currentCycle, currentTestEvidence, hasStagingCompletion, hasStageCompletion, latestCandidateReviewAttempt, phaseAuthority, phaseGeneration as currentPhaseGeneration, reviewPassed, stagePassed, testCheckpoint } from './authority.mjs';
import { replayAudit } from './audit.mjs';
import { verifyEvent } from './decisions.mjs';
import { effectiveEnvironments } from './policy.mjs';
import { DEFAULT_HOST } from './hosts.mjs';
import { resumeGuides } from './guides.mjs';
import { candidateContentDigest, candidateSnapshot, startCycle } from './validation.mjs';
import { TERMINAL } from './operations.mjs';
import { cycleTests } from './validation-catalog.mjs';
import { reviewCall } from './review-task.mjs';
import { resolveDefaultBranch } from './repository-observations.mjs';
import { allTestsRanBeforeReview, runtimeAttemptEnded } from './runtime-validation.mjs';
import { currentDeployment, ensureCurrentRepositoryIdentities,
  selectedRepositoryIdentity } from './current-evidence.mjs';
import { activeStartupGeneration, archiveDocReviewRecord, automaticReviewMode, candidateFindingsOnInputs,
  candidateReviewLoop, candidateReviewSpecDigest, captureDocReviewSnapshotSet,
  clearPendingDecisionOwners, clearPendingDocReviewFailures, completeRecoveryWithDocReviews, computeCurrentDocReviewSnapshots,
  computeDelegatedProvenanceMap, docReviewScopeKey, drainPendingDocReviewFailuresInTx,
  evaluateFinal3DocEligibility, hasReviewFindingObligation, inspectAutomaticCandidateReview, invalidateStaleDocReviewScope, isAutonomousDocReviewActive,
  isDocReviewAttemptSuperseded, isDocReviewLocalProvenanceVerified, isObservedReviewPass, isSnapshotStaleError,
  isStaleNonFindingCandidateObservation,
  latestAuthoritativeDocReview, pendingSpecificationReview, preserveLegacyReviewFindings, readDocReviewSequences, readDocReviewSession, readObservedReviewVerdict,
  relevantOpenDocReview, reviewerTypes, runtimeFallbackDispatchModel, summarizeAutoDocReview } from './doc-review.mjs';

async function computeDocReviewProvenanceFlags(store, records) {
  const flags = {};
  for (const record of records) {
    if (record.type === 'doc-review' && isObservedReviewPass(record)) {
      flags[record.id] = await isDocReviewLocalProvenanceVerified(store, record);
    }
  }
  return flags;
}

const ROLE_BY_SPEC_PHASE = Object.freeze({
  requirements: 'requirements',
  'test-design': 'test-plan',
  'technical-design': 'technical-design',
});

function projectSessionActiveTask(checkpoint, session) {
  if (checkpoint.phase === 'coding') return checkpoint.activeTask;
  if (isAutonomousDocReviewActive(session)) {
    return `maintain ${checkpoint.phase} and run automatic document review`;
  }
  if (checkpoint.activeTask === `maintain ${checkpoint.phase} and run automatic document review`) {
    return checkpoint.phase === 'requirements' ?
      'analyze requirements' :
      `maintain ${checkpoint.phase} and prepare user completion review`;
  }
  return checkpoint.activeTask;
}

async function repositoryEvidence(store, state, limit = 5) {
  const members = state.metadata.members;
  const visible = [];
  await ensureCurrentRepositoryIdentities(state.metadata, state.records,
    members.slice(0, limit).map(member => member.repositoryId));
  for (const member of members.slice(0, limit)) {
    const identity = selectedRepositoryIdentity(state.records,
      member.repositoryId);
    if (!identity || identity.evidenceGap) {
      visible.push({ repositoryId: member.repositoryId,
        localRepositoryPath: member.root, remoteRepositoryURL: null,
        evidenceGap: identity?.evidenceGap ??
          'Current repository selection was not verified',
        nextReadOnlyStep: 'Select a current Git fetch remote and verify its URL.' });
      continue;
    }
    const remoteRepositoryURL = identity.remoteRepositoryURL;
    const selected = { selectedRemoteName: identity.selectedRemoteName,
      fetchURLs: [remoteRepositoryURL] };
    const observation = state.records.filter(record =>
      record.type === 'repository-observation' &&
      record.repositoryId === member.repositoryId &&
      record.localRepositoryPath === member.root &&
      record.remoteRepositoryURL === remoteRepositoryURL)
      .sort((left, right) => left.observedAt.localeCompare(right.observedAt) ||
        left.id.localeCompare(right.id)).at(-1);
    const branch = resolveDefaultBranch({
      ...(identity.configuredDefaultBranchRef ?
        { configuredDefaultBranchRef: identity.configuredDefaultBranchRef } : {}),
      selectedFetchRemote: selected,
      ...(observation ? { repositoryObservation: {
        localRepositoryPath: observation.localRepositoryPath,
        remoteRepositoryURL: observation.remoteRepositoryURL,
        provider: observation.provider, connection: observation.connection,
        repositoryRef: observation.repositoryRef, revision: observation.revision,
        ...(observation.defaultBranchRef ? { defaultBranchRef: observation.defaultBranchRef } : {}),
        observedAt: observation.observedAt, evidenceRef: observation.evidenceRef,
      }, verification: {
        canonicalLocalRepositoryPath: member.root,
        verifiedRemoteRepositoryURL: remoteRepositoryURL,
        verifiedProvider: observation.provider,
        verifiedConnection: observation.connection,
        verifiedRepositoryRef: observation.repositoryRef,
      } } : {}),
    });
    visible.push({ repositoryId: member.repositoryId, localRepositoryPath: member.root,
      remoteRepositoryURL, selectedRemoteName: selected.selectedRemoteName,
      observationId: observation?.id ?? null,
      evidenceRef: observation?.evidenceRef ?? null,
      defaultBranchRef: branch.resolved ? branch.branchRef : null,
      ...(observation && branch.resolved ? {} : {
        evidenceGap: observation ? branch.reason :
          'No current hosting-service observation matches this checkout and fetch URL',
        nextReadOnlyStep: branch.reason?.includes('conflict') ?
          'Compare the configured branch with hosting-service evidence read-only before correcting the configuration.' :
          'Verify the current hosted repository and its default branch read-only.',
      }),
    });
  }
  return { visible, count: members.length,
    ...(members.length > visible.length ?
      { detailNotice: 'Additional repositories omitted; inspect their work-item bindings.' } : {}) };
}

export async function orientationToken(store, workItemId, member, session, state) {
  const materialized = state.manifest.artifacts.filter(artifact => !artifact.planned && artifact.digest !== 'pending');
  const artifacts = await snapshotLocators(store, workItemId, materialized,
    state.manifest, state.metadata);
  for (const artifact of state.manifest.artifacts.filter(item => item.planned || item.digest === 'pending')) {
    artifacts.push({ role: artifact.role,
      repositoryId: artifactRepositoryId(artifact, state.manifest),
      artifactId: artifactDocumentId(artifact),
      locator: artifactLocator(artifact, state.manifest),
      digest: 'pending' });
  }
  artifacts.sort((left, right) => left.role.localeCompare(right.role) ||
    left.locator.localeCompare(right.locator));
  for (const artifact of artifacts) delete artifact.git;
  for (const plan of artifacts.filter(artifact =>
    artifact.role === 'test-plan' && artifact.digest !== 'pending')) {
    const locator = state.manifest.artifacts.find(artifact =>
      artifact.role === 'test-plan' &&
      artifactLocator(artifact, state.manifest) === plan.locator);
    plan.digest = testSpecificationDigest((await readBytes(
      await artifactPath(store, workItemId, locator, state.metadata),
    LIMITS.artifact)).toString('utf8'));
  }
  return digest({ workItemId, binding: bindingKey(member), sessionId: session.sessionId,
    orientationGeneration: session.orientationGeneration ?? 0, policyGeneration: state.checkpoint.policyGeneration,
    artifactGeneration: state.checkpoint.artifactGeneration, artifacts,
    configuration: await loadConfig(state.metadata, member.repositoryId), manifestRevision: state.manifest.revision });
}
export async function assertOriented(store, workItemId, member, state, sessionId) {
  const session = await readJson(store.sessionPath(sessionId), { optional: true });
  requireThat(session?.workItemId === workItemId && session.bindingKey === bindingKey(member), 'ORIENTATION', 'Bind this session and run sdlc resume');
  const token = await orientationToken(store, workItemId, member, session, state);
  requireThat(session.acknowledgedToken === token, 'ORIENTATION', 'Run sdlc resume, retrieve the relevant authoritative content, then sdlc context ack with its current token');
  return token;
}
async function inspectSpecificationReview(store, state, session, cycle) {
  if (session ? !isAutonomousDocReviewActive(session) : !cycle?.automaticReview) return null;
  const { records, checkpoint } = state;
  const { workItemId } = checkpoint;
  try {
    const sequences = await readDocReviewSequences(store, workItemId);
    const pending = await pendingSpecificationReview(store, workItemId, records, checkpoint, sequences);
    if (!pending) return null;
    const { scope, roleKey } = pending.next;
    const generation = activeStartupGeneration(session);
    const open = records.find(attempt => attempt.type === 'doc-review' && attempt.state === 'prepared' &&
      attempt.scope === scope && attempt.roleKey === roleKey && attempt.sessionId === session?.sessionId &&
      !isDocReviewAttemptSuperseded(attempt, records, sequences, { currentPhase: 'coding',
        currentPhaseGen: currentPhaseGeneration(records, checkpoint), activeGen: generation }));
    // An attempt whose documents changed again is prepared anew.
    if (open && (await captureDocReviewSnapshotSet(store, workItemId, open.roles,
      { persist: false, duringCoding: true })).snapshotSetDigest === open.snapshotSetDigest) {
      return { message: openDocReviewAction(open, roleKey) };
    }
    const latest = latestAuthoritativeDocReview(records, scope, roleKey, currentPhaseGeneration(records, checkpoint), sequences);
    return { message: docReviewLoopAction(latest, roleKey,
      `sdlc doc-review prepare --scope ${scope}${scope === 'per-doc' ? ` --role ${roleKey}` : ''}`) ?? pending.message };
  } catch (error) {
    if (!isSnapshotStaleError(error) && !['PATH', 'BINDING', 'CAPACITY'].includes(error?.code)) throw error;
    return { message: `${error.message}. Every specification must be readable and registered before candidate Review.` };
  }
}
function openDocReviewAction(review, name) {
  if (review.fallbackDispatched) {
    const fallbackModel = runtimeFallbackDispatchModel(review);
    return `Start the prepared automatic review ${review.sequence} once more in the same way (${review.runtimeFallbackCategory}). The framework then starts it with ${fallbackModel ? `model=${fallbackModel}` : 'no model override'}, no reasoning_effort override. If it has already answered, finalize that verdict.`;
  }
  return `Complete the prepared automatic ${name} review ${review.sequence}: start ${reviewerTypes(review).join(' and ') || 'its reviewer'}${
    review.reviewers ? ', if it has not answered yet,' : ''} with the line "${
    reviewCall(review.sequence)}", then record the verdict with sdlc doc-review finalize.`;
}
function docReviewLoopAction(latest, name, command) {
  if (hasReviewFindingObligation(latest)) {
    return `Address the current ${name} findings, refresh orientation after registration, then prepare a focused pass with ${command}.`;
  }
  if (latest?.status === 'Blocked') {
    return `Automatic ${name} review is Blocked; inspect and resolve the reviewer capability/runtime failure before retrying ${command}.`;
  }
  if (latest?.scope === 'final-3doc' && latest.passKind === 'focused' && !isObservedReviewPass(latest)) {
    return `Run ${command} for the next full review of all three documents.`;
  }
  return null;
}
function failedTest(cycle, records, clock, checkpoints) {
  return cycleTests(cycle).some(test => checkpoints.includes(testCheckpoint(test)) &&
    currentTestEvidence(cycle, records, test, clock)?.status === 'Failed');
}
function failedRuntimeAttempt(cycle, records, clock) {
  return failedTest(cycle, records, clock, ['post-review', 'DEV']) || records.some(record =>
    record.type === 'runtime-draft-report' && record.cycleId === cycle.id &&
    record.runtimeReport.attempt.status === 'Failed');
}
function laterCheckpointAction(cycle, records, clock) {
  const tests = cycleTests(cycle).filter(test => ['review', 'post-review'].includes(testCheckpoint(test)));
  const failed = tests.filter(test => currentTestEvidence(cycle, records, test, clock)?.status === 'Failed');
  const describe = items => {
    const visible = items.slice(0, 5).map(test => test.id).join(', ');
    return items.length > 5 ? `${visible} (+${items.length - 5} more; use sdlc status for details)` : visible;
  };
  if (failed.length) return `Diagnose failed required later-checkpoint tests: ${describe(failed)}.`;
  const pending = tests.filter(test => currentTestEvidence(cycle, records, test, clock)?.status !== 'Passed');
  if (pending.length) return `Run remaining required later-checkpoint tests: ${describe(pending)}.`;
  return null;
}
function effectiveCodingCycleId(records, checkpoint, state = null) {
  const activeCycle = currentCycle(records, checkpoint);
  if (!activeCycle) return null;
  if (state?.assurancePending || activeCycle.assuranceInvalidated) {
    return null;
  }
  return activeCycle.id;
}

export function nextAction(state, clock = Date, {
  session = null,
  delegatedProvenance = null,
  currentSnapshots = null,
  docReviewProvenance = null,
  docReviewSequences = null,
  candidateReview = null,
  specificationReview = null,
  host = DEFAULT_HOST,
} = {}) {
  const { checkpoint, records } = state;
  const uncertain = records.filter(r => r.type === 'operation' && ['dispatching', 'uncertain'].includes(r.status));
  if (uncertain.length) return 'Reconcile uncertain external operations read-only before any retry.';
  if (checkpoint.blockerRefs.length) return 'Resolve the scoped configuration conflicts before affected work.';
  if (checkpoint.lifecycleStatus === 'paused') return 'Work is paused. Await an explicit user instruction to resume it.';
  if (checkpoint.lifecycleStatus === 'completed') return 'Work is completed. No further lifecycle advancement is pending.';
  const activeCycle = currentCycle(records, checkpoint);
  const authority = phaseAuthority(records, checkpoint, null, {
    cycleId: effectiveCodingCycleId(records, checkpoint, state), clock, delegatedProvenance,
  });
  if (!authority.active) {
    if (authority.delegatedProvenance === 'inconsistent') {
      return `Current ${checkpoint.phase} delegated phase authority has inconsistent local provenance; locally confirm or obtain a new captured approval or scoped override before dependent work.`;
    }
    if (authority.delegatedProvenance === 'unverified') {
      return `Current ${checkpoint.phase} delegated phase authority is unverified locally; locally confirm or obtain a new captured approval or scoped override before dependent work.`;
    }
    return `Current ${checkpoint.phase} phase authority is revoked or expired; obtain a new captured approval or scoped override before dependent work.`;
  }
  if (checkpoint.phase !== 'coding') {
    if (isAutonomousDocReviewActive(session)) {
      const activeGen = activeStartupGeneration(session);
      const roleKey = ROLE_BY_SPEC_PHASE[checkpoint.phase] ?? checkpoint.phase;
      const phaseGen = currentPhaseGeneration(records, checkpoint);
      const snapshotMatches = (review, key) => !currentSnapshots ||
        (currentSnapshots[key] !== null && review.snapshotSetDigest === currentSnapshots[key]);
      const attemptEligible = (attempt, key) => Boolean(attempt) &&
        (!session?.sessionId || attempt.sessionId === session.sessionId) &&
        attempt.startupGenerationId === activeGen?.generationId &&
        attempt.startupConfigDigest === activeGen?.configDigest &&
        snapshotMatches(attempt, key);
      const provenanceVerified = review => !docReviewProvenance ||
        docReviewProvenance[review?.id] !== false;
      const openReview = relevantOpenDocReview(records, checkpoint, docReviewSequences, {
        scope: 'per-doc', roleKey,
      }) ?? (checkpoint.phase === 'technical-design' ?
        relevantOpenDocReview(records, checkpoint, docReviewSequences, {
          scope: 'final-3doc', roleKey: 'final-3doc',
        }) : null);
      if (openReview) {
        if (!attemptEligible(openReview, openReview.roleKey)) {
          return 'Finalize or supersede the open document review before delegated approval; prepare a fresh attempt if its session or snapshots no longer match.';
        }
        return openDocReviewAction(openReview, openReview.scope === 'final-3doc' ? 'final-3doc' : checkpoint.phase);
      }
      const latestPerDoc = latestAuthoritativeDocReview(
        records, 'per-doc', roleKey, phaseGen, docReviewSequences);
      const perDocPassed = isObservedReviewPass(latestPerDoc);
      const perDocSnapshotMatches = perDocPassed && snapshotMatches(latestPerDoc, roleKey);
      const perDocPassedEligible = perDocSnapshotMatches && provenanceVerified(latestPerDoc);
      if (checkpoint.phase === 'technical-design') {
        const finalEligibility = evaluateFinal3DocEligibility(
          records, checkpoint, currentSnapshots?.['technical-design'] ?? null, docReviewSequences);
        const latestFinal = finalEligibility.latestFinal;
        const finalEntryValid = perDocPassed && latestPerDoc.id === latestFinal?.entryPerDocReviewId;
        const finalSnapshotMatches = isObservedReviewPass(latestFinal) &&
          finalEntryValid &&
          snapshotMatches(latestFinal, 'final-3doc');
        const finalPassedEligible = finalSnapshotMatches &&
          provenanceVerified(latestFinal) &&
          provenanceVerified(latestPerDoc);
        if (finalPassedEligible) {
          return 'Automatic final 3-doc review passed; prepare and apply delegated technical-design -> coding approval.';
        }
        if (finalSnapshotMatches && !finalPassedEligible) {
          if (!provenanceVerified(latestPerDoc)) {
            return 'Passing technical-design per-doc entry review lacks verified local reviewer provenance; restore startup or review evidence or rerun sdlc doc-review prepare --scope per-doc --role technical-design before final-3doc.';
          }
          return 'Passing automatic final 3-doc review lacks verified local reviewer provenance; restore startup or review evidence or rerun sdlc doc-review prepare --scope final-3doc.';
        }
        if (perDocPassed && !provenanceVerified(latestPerDoc)) {
          return 'Passing technical-design per-doc review lacks verified local reviewer provenance; restore startup or review evidence or rerun sdlc doc-review prepare --scope per-doc --role technical-design before final-3doc.';
        }
        if (finalEligibility.eligible && hasReviewFindingObligation(latestFinal) &&
            (!latestPerDoc || (latestFinal.finalizedSequence ?? 0) >= (latestPerDoc.finalizedSequence ?? 0))) {
          return 'Address the current final 3-doc findings, refresh orientation after registration, then prepare the next review with sdlc doc-review prepare --scope final-3doc.';
        }
        if (finalEligibility.eligible && latestFinal?.status === 'Blocked' &&
            (!latestPerDoc || (latestFinal.finalizedSequence ?? 0) >= (latestPerDoc.finalizedSequence ?? 0))) {
          return 'Automatic final 3-doc review is Blocked; inspect and resolve the reviewer capability/runtime failure before retrying sdlc doc-review prepare --scope final-3doc.';
        }
        if (finalEligibility.eligible && latestFinal?.passKind === 'focused' && !isObservedReviewPass(latestFinal)) {
          return 'Run sdlc doc-review prepare --scope final-3doc for the next full review of all three documents.';
        }
        if (finalEligibility.eligible) {
          return 'Technical-design per-doc review passed; run holistic final-3doc review with sdlc doc-review prepare --scope final-3doc.';
        }
      }
      if (perDocPassedEligible) {
        return `Automatic ${checkpoint.phase} per-doc review passed; prepare and apply delegated phase approval.`;
      }
      if (perDocSnapshotMatches && !perDocPassedEligible) {
        return `Passing automatic ${checkpoint.phase} per-doc review lacks verified local reviewer provenance; restore startup or review evidence or rerun sdlc doc-review prepare --scope per-doc --role ${roleKey}.`;
      }
      const loopAction = docReviewLoopAction(latestPerDoc, checkpoint.phase,
        `sdlc doc-review prepare --scope per-doc --role ${roleKey}`);
      if (loopAction) return loopAction;
      return `Continue ${checkpoint.phase}; run automatic per-doc review with sdlc doc-review prepare --scope per-doc --role ${roleKey} before advancing.`;
    }
    return `Continue ${checkpoint.phase}; obtain captured user approval before advancing.`;
  }
  if (specificationReview) return specificationReview.message;
  const cycle = currentCycle(records, checkpoint);
  if (!cycle) return isAutonomousDocReviewActive(session) ?
    'Implement the authorized design. If the captured request authorizes commits, commit the candidate before starting a unit-first local validation cycle; a later commit of code, tests or a changed specification needs a new candidate Review.' :
    'Implement the authorized design, then start a unit-first local validation cycle.';
  if (isAutonomousDocReviewActive(session) && !cycle.automaticReview)
    return 'Start an automatic validation cycle for this session before candidate Review.';
  if (cycle.automaticReview && failedTest(cycle, records, clock, ['pre-review']))
    return 'A required local test failed. Fix the cause, commit the fix if the captured request authorizes commits, then start a new unit-first validation cycle.';
  if (!stagePassed(cycle, records, 'local', clock)) return 'Run the full pre-Review local unit suite first, then all other required pre-Review local tests. Run each command with `sdlc test run --kind unit --command "COMMAND"`, then without `--kind`. A Test Plan that names its commands needs only `sdlc test run`. Set a test that needs the reviewed application while it runs apart with `sdlc test later` before the Review.';
  if (cycle.automaticReview && (!reviewPassed(cycle, records, clock) ||
      (candidateReview && !candidateReview.review))) {
    const reviewed = candidateReview ? candidateReview.review : currentAutomaticReview(cycle, records, clock);
    if (!cycle.reviewSpecDigest) return 'Restore current specification registrations before automatic candidate Review.';
    const loop = candidateReviewLoop(docReviewSequences);
    if (hasReviewFindingObligation(reviewed) || candidateFindingsOnInputs(loop, cycle))
      return 'Resolve all current candidate findings together and commit once. The commit message has one line for each finding: "Finding 1: what was wrong. Fix: what you changed and why." Then restart unit-first validation and prepare the next independent review.';
    if (candidateReview?.reason) return 'Automatic candidate Review inputs are unverified. If a commit was just made, run this command again by itself, because the framework notes a commit only after its command has ended. Otherwise check sdlc candidate-review status and prepare a fresh impacted-scope review.';
    if (reviewed?.state === 'prepared') return 'Finalize the open code review if this session prepared it. If an earlier session did, prepare the review again.';
    if (reviewed?.status === 'Blocked') return 'Resolve the blocked code-review capability or evidence before preparing another candidate review.';
    return 'Select an available independent reviewer for changed code and its blast radius, including at least callers, callees, configuration, code that shares the same data, files or settings, and the user flows that run through them; run sdlc candidate-review prepare and finalize its correlated verdict.';
  }
  const review = records.find(record => record.id === cycle.reviewRef && record.type === 'event' && record.kind === 'review-result');
  if (!reviewPassed(cycle, records, clock)) {
    if (review?.effect.status === 'ChangesRequired') return `Resolve the blocking ${host.words.REVIEW_COMMAND} findings, then restart unit-first local validation.`;
    if (review?.effect.status === 'Blocked') return `Resolve the reported ${host.words.REVIEW_COMMAND} capability or evidence blocker.`;
    return `Run ${host.reviewCommand} for the current locally validated candidate, then capture the user-confirmed result.`;
  }
  const hasDev = cycleTests(cycle).some(test => testCheckpoint(test) === 'DEV');
  const devAuthorized = hasDev && activeEvents(records, { cycleId: cycle.id, clock })
    .some(event => event.kind === 'dev-authorization' && event.effect.cycleId === cycle.id);
  if (cycle.automaticReview) {
    if (failedRuntimeAttempt(cycle, records, clock))
      return 'Testing the running candidate failed. Verify cleanup and diagnose the failure. If the candidate is at fault, fix the affected code, design and Test Plan before the draft, commit if authorized, then repeat unit-first local tests, candidate Review and this test. If it cannot be fixed in this run or the candidate is not at fault, create or update the authorized draft with the failure and its reason, then stop.';
    const dev = !hasDev || runtimeAttemptEnded(cycle, records) || stagePassed(cycle, records, 'DEV') ? '' : devAuthorized ?
      'Within the authorized DEV attempt, obtain the matching artifact, deploy it directly from this computer without a pipeline unless the captured request orders one, and execute planned DEV tests. ' :
      'A planned test is set to run in DEV: unless the captured request forbids it, record dev-authorization for this candidate with that request, deploy directly from this computer without a pipeline unless that request orders one, and run the test. Run and commit the planned local cases before it. If nothing can run here, report the attempt as Blocked and continue. ';
    if (allTestsRanBeforeReview(cycle)) return 'All planned tests passed before the review. Run no test again. Report the runtime attempt as Completed with a reason that names the tests that ran the real program, commit recorded test results if commits are authorized (this keeps the Review), then create or update the authorized draft with the body from `sdlc pr description-prepare`.';
    return `${dev}Recover or attempt runtime testing and verified cleanup (\`sdlc test run --kind runtime --artifact PATH --command "COMMAND"\` for a local case), commit recorded local results if commits are authorized (this keeps the Review), then create or update the authorized draft with the outcome and reason even if testing failed or was blocked. Take its body from \`sdlc pr description-prepare\`, and push and open it with your own authorized Git and provider tools. If the captured request does not authorize the push and draft PR, stop here and report what is missing. Stop after the draft; sign-off, promotion and merge are separate.`;
  }
  const hasStaging = cycleTests(cycle).some(test => testCheckpoint(test) === 'STAGING');
  const stagingDeployment = records.find(record => record.id === cycle.deployments.STAGING);
  const stagingPromotions = activeEvents(records, { cycleId: cycle.id, clock }).filter(event =>
    event.kind === 'staging-promotion' && event.effect.cycleId === cycle.id);
  const stagingOperations = records.filter(record => record.type === 'operation' &&
    record.cycleId === cycle.id && effectiveEnvironments(record.action).has('STAGING') &&
    ['build', 'deploy', 'pipeline'].includes(record.class) && !TERMINAL.includes(record.status));
  const dispatchedStagingOperation = stagingOperations.find(record => record.status !== 'prepared');
  const preparedStagingOperation = stagingOperations.find(record => record.status === 'prepared');
  if (dispatchedStagingOperation) {
    return 'Monitor or reconcile the current STAGING operation before preparing any replacement.';
  }
  if (stagingDeployment) {
    if (stagingDeployment.status !== 'succeeded') {
      if (['dispatching', 'submitted', 'running', 'uncertain'].includes(stagingDeployment.status)) {
        return 'Monitor or reconcile the current STAGING deployment before test handoff.';
      }
      return `STAGING deployment is ${stagingDeployment.status}; diagnose or retry only with current authorization before test handoff.`;
    }
    if (!currentDeployment(cycle, records, stagingDeployment, 'STAGING')) {
      return 'STAGING deployment lacks current execution, artifact or candidate proof; reconcile the exact provider result read-only before test handoff.';
    }
    if (!stagePassed(cycle, records, 'STAGING', clock)) {
      return 'Run handoff staging to resolve the configured or explicitly overridden STAGING owner/location, then execute remaining deployment-bound tests and await explicit completion confirmation.';
    }
    if (!hasStagingCompletion(records, cycle, clock)) {
      return 'All required STAGING tests passed; retain their results and capture explicit current-deployment STAGING completion before PROD readiness.';
    }
    const later = laterCheckpointAction(cycle, records, clock);
    if (later) return later;
    return 'Evaluate current PROD PR readiness; recommend the configured pipeline or missing prerequisites. Never automatically queue PROD.';
  }
  const overrideEvents = activeEvents(records, { cycleId: cycle.id, clock }).filter(event =>
    event.kind === 'override' && (!event.effect.scope?.environment ||
      event.effect.scope.environment === 'STAGING'));
  const repositoryIds = new Set(state.metadata.members.map(member => member.repositoryId));
  const targets = new Set([undefined]);
  for (const event of [...overrideEvents, ...stagingPromotions]) {
    for (const repositoryId of event.effect.scope?.repositoryIds ?? []) {
      repositoryIds.add(repositoryId);
    }
    if (event.effect.scope?.target) targets.add(event.effect.scope.target);
  }
  const contexts = [...repositoryIds].flatMap(repositoryId => [...targets].map(target => ({
    repositoryId,
    ...(target ? { target } : {}),
  })));
  const promotionPrerequisitesAuthorized = contexts.some(context =>
    ['recommend-staging', 'staging-promotion'].some(actionClass => {
      const action = { class: actionClass, environment: 'STAGING', ...context };
      return Boolean(applicableOverride(records, 'dev-validation', action, { cycleId: cycle.id, clock })) &&
        Boolean(applicableOverride(records, 'dev-completion', action, { cycleId: cycle.id, clock }));
    }));
  const stagingWithoutDevAuthorized = !hasDev && hasStaging &&
    (Boolean(stagingDeployment) || stagingPromotions.length > 0 || promotionPrerequisitesAuthorized);
  if (!hasDev && hasStaging && !stagingWithoutDevAuthorized) {
    return 'Resolve the Test Plan: STAGING validation requires a DEV checkpoint or an explicit documented workflow override.';
  }
  if (!hasDev && !hasStaging) return laterCheckpointAction(cycle, records, clock) ??
    'Request user confirmation that the reviewed local-only work is complete.';
  if (hasDev) {
    if (!devAuthorized) return 'Local tests and Review passed: commit, push and open a PR if the user asked for it. ' +
      'Await DEV authorization for the DEV tests of the Test Plan. Local success does not queue any remote work.';
    if (!stagePassed(cycle, records, 'DEV')) return 'Within the authorized DEV attempt, obtain the matching artifact, deploy, and execute planned DEV tests.';
    if (!hasStageCompletion(records, cycle, 'DEV', clock)) return 'Request current DEV completion confirmation before recommending STAGING.';
  }
  if (!hasStaging) return laterCheckpointAction(cycle, records, clock) ??
    'Request user confirmation that the reviewed DEV-validated work is complete.';
  const staging = stagingPromotions.length > 0;
  if (!staging) return 'Recommend STAGING and await explicit promotion consent; do not deploy yet.';
  if (preparedStagingOperation) {
    return 'Revalidate current policy for the prepared STAGING operation, then dispatch it only if its exact scope remains authorized.';
  }
  return 'Prepare the concrete STAGING build/deployment, then dispatch only if current policy authorizes its exact target, repository, paths, item and lifetime scope.';
}
function currentHostedPullRequests(records) {
  const latestByIdentity = new Map();
  for (const record of records) {
    if (record.type !== 'pr-observation') continue;
    const identity = JSON.stringify([
      record.localRepositoryPath, record.remoteRepositoryURL, record.provider,
      record.connection, record.repositoryRef, record.pullRequestRef,
    ]);
    const previous = latestByIdentity.get(identity);
    if (!previous || record.sequence > previous.sequence) {
      latestByIdentity.set(identity, record);
    }
  }
  return [...latestByIdentity.values()].map(record => ({
    id: record.id, observationId: record.id,
    localRepositoryPath: record.localRepositoryPath,
    remoteRepositoryURL: record.remoteRepositoryURL,
    provider: record.provider, connection: record.connection,
    repositoryRef: record.repositoryRef, pullRequestRef: record.pullRequestRef,
    state: record.state, sourceRevision: record.sourceRevision,
    targetRevision: record.targetRevision, sequence: record.sequence,
  }));
}
export async function status(store, workItemId, pageOptions = undefined) {
  const state = await store.load(workItemId);
  const sessionId = pageOptions?.sessionId;
  const pagination = pageOptions &&
    (pageOptions.offset !== undefined || pageOptions.limit !== undefined ||
      pageOptions.finding !== undefined) ? pageOptions : undefined;
  const session = sessionId ? await readDocReviewSession(store, sessionId) : null;
  const delegatedProvenance = await computeDelegatedProvenanceMap(store, state.records, state.records);
  const cycle = currentCycle(state.records, state.checkpoint);
  const candidateReview = cycle?.automaticReview ? await inspectAutomaticCandidateReview(store, state, cycle) : null;
  const specificationReview = await inspectSpecificationReview(store, state, session, cycle);
  const repositories = await repositoryEvidence(store, state);
  const command = `${detailCommand('status', workItemId, store.home)}${sessionId ? ` --session ${sessionId}` : ''}`;
  const currentSnapshots = isAutonomousDocReviewActive(session) ?
    await computeCurrentDocReviewSnapshots(store, workItemId, state.checkpoint.phase) : null;
  const docReviews = state.records.filter(record => record.type === 'doc-review')
    .sort((left, right) => (left.sequence ?? 0) - (right.sequence ?? 0) || left.id.localeCompare(right.id))
    .map(record => ({
      id: record.id,
      scope: record.scope,
      roleKey: record.roleKey,
      phaseGeneration: record.phaseGeneration ?? 0,
      sequence: record.sequence ?? 0,
      state: record.state,
      status: record.status ?? null,
      findingsCount: record.findingsCount ?? null,
      ...(record.status === 'Blocked' && record.summary ? { summary: record.summary } : {}),
      ...(record.passKind ? { passKind: record.passKind } : {}),
      snapshotSetDigest: record.snapshotSetDigest,
      effectiveModel: record.effectiveModel ?? null,
      effectiveReasoningEffort: record.effectiveReasoningEffort ?? null,
      fallbackUsed: Boolean(record.fallbackUsed),
    }));
  const activeTask = projectSessionActiveTask(state.checkpoint, session);
  const full = { workItemId, phase: state.checkpoint.phase, lifecycleStatus: state.checkpoint.lifecycleStatus,
    repositories: repositories.visible, repositoryCount: repositories.count,
    ...(repositories.detailNotice ? { repositoryDetailNotice: repositories.detailNotice } : {}),
    revision: state.checkpoint.revision, activeTask,
    phaseAuthority: phaseAuthority(state.records, state.checkpoint, null, {
      cycleId: effectiveCodingCycleId(state.records, state.checkpoint, state),
      clock: store.clock,
      delegatedProvenance,
    }),
    ...(session ? { autoDocReview: summarizeAutoDocReview(session) } : {}),
    ...(docReviews.length ? { docReviews } : {}),
    artifacts: state.manifest.artifacts.map(artifact => ({
      ...artifact,
      repositoryId: artifactRepositoryId(artifact, state.manifest),
      artifactId: artifactDocumentId(artifact),
    })),
    pendingDecisions: state.records.filter(record => record.type === 'pending-decision').map(record => ({ id: record.id, kind: record.kind, effect: record.effect })),
    cycle: cycle ? { id: cycle.id, step: cycle.step, candidateDigest: cycle.candidateDigest,
      review: cycle.automaticReview ? candidateReview.review :
        state.records.find(record => record.id === cycle.reviewRef && record.type === 'event' && record.kind === 'review-result')?.effect ?? null,
      tests: cycleTests(cycle).map(test => ({ id: test.id, environment: test.environment,
        checkpoint: test.checkpoint,
        status: currentTestEvidence(cycle, state.records, test, store.clock)?.status ?? 'NotRun',
        detail: currentTestEvidence(cycle, state.records, test, store.clock)?.activity ??
          (test.checkpoint === 'pre-review' ? 'due' : 'awaiting-checkpoint-or-execution') })) } : null,
    conflicts: state.records.filter(r => r.type === 'conflict' && r.status === 'open'),
    operations: state.records.filter(r => r.type === 'operation').map(r => ({ id: r.id, status: r.status, target: r.target, handle: r.handle ?? null })),
    overrides: activeEvents(state.records, { cycleId: cycle?.id, clock: store.clock }).filter(e => e.kind === 'override').map(e => ({ id: e.id, effect: e.effect })),
    pullRequests: [
      ...state.records.filter(r => r.type === 'pr').map(r => ({
        id: r.id, url: r.url, state: r.state, sourceRevision: r.sourceRevision,
      })),
      ...currentHostedPullRequests(state.records),
    ],
    nextAction: nextAction(state, store.clock, {
      host: store.host,
      session,
      delegatedProvenance,
      currentSnapshots,
      docReviewProvenance: await computeDocReviewProvenanceFlags(store, state.records),
      docReviewSequences: await readDocReviewSequences(store, workItemId),
      candidateReview, specificationReview,
    }) };
  if (!pagination && Buffer.byteLength(JSON.stringify(full)) + 1 <= LIMITS.workingSet &&
      !unsafeSummaryContent(full)) {
    if (repositories.count > repositories.visible.length) {
      full.repositoryDetailNotice += ` Use ${command} --offset 0 --limit 100 for every repository identity.`;
    }
    if (Buffer.byteLength(JSON.stringify(full)) + 1 <= LIMITS.workingSet) return full;
  }
  const allRepositories = repositories.count === repositories.visible.length ? repositories :
    await repositoryEvidence(store, state, Infinity);
  const sections = {
    repositories: allRepositories.visible.map(repository => ({
      repositoryId: repository.repositoryId, localRepositoryPath: repository.localRepositoryPath,
      remoteRepositoryURL: repository.remoteRepositoryURL, observationId: repository.observationId ?? null,
      ...(repository.evidenceGap ? { evidenceGap: unsafeSummaryContent(repository.evidenceGap) ?
        'Repository evidence gap contains unsafe text; inspect the selected fetch remote read-only.' :
        repository.evidenceGap,
      ...(unsafeSummaryContent(repository.evidenceGap) ?
        { evidenceGapDigest: digest(repository.evidenceGap) } : {}),
      nextReadOnlyStep: repository.nextReadOnlyStep } : {}),
    })),
    artifacts: full.artifacts.map(artifact => ({
      role: artifact.role, repositoryId: artifact.repositoryId, artifactId: artifact.artifactId,
      digest: artifact.digest, ...(unsafeSummaryContent(artifactLocator(artifact, state.manifest)) ?
        { locatorDigest: digest(artifactLocator(artifact, state.manifest)) } :
        { locator: artifactLocator(artifact, state.manifest) }),
    })),
    docReviews: docReviews.map(review => ({
      id: review.id,
      scope: review.scope,
      roleKey: review.roleKey,
      phaseGeneration: review.phaseGeneration,
      sequence: review.sequence,
      state: review.state,
      status: review.status,
    })),
    operations: full.operations.map(operation => ({
      id: operation.id, status: operation.status,
      detailCommand: `${detailCommand('op show', workItemId, store.home)} --operation ${operation.id}`,
    })),
    tests: full.cycle?.tests.map(test => ({ id: test.id, status: test.status })) ?? [],
    pendingDecisions: full.pendingDecisions.map(decision => ({ id: decision.id, kind: decision.kind })),
    conflicts: full.conflicts.map(conflict => ({
      id: conflict.id, status: conflict.status, reason: conflict.reason,
      scope: conflict.scope, references: conflict.references,
    })),
    overrides: full.overrides.map(override => ({ id: override.id })),
    pullRequests: full.pullRequests.map(pr => pr.observationId ?
      pr : { id: pr.id, state: pr.state }),
  };
  const items = safeSummary(Object.entries(sections).flatMap(([kind, records]) =>
    records.map(record => ({ kind, ...record }))));
  const boundedActiveTask = Buffer.byteLength(full.activeTask ?? '', 'utf8') > 512 ?
    `${safeSummary(full.activeTask).slice(0, 512)}...` : safeSummary(full.activeTask);
  return summaryPage(items, {
    workItemId, phase: full.phase, lifecycleStatus: full.lifecycleStatus,
    activeTask: boundedActiveTask,
    ...(session ? { autoDocReview: summarizeAutoDocReview(session) } : {}),
    cycle: full.cycle ? { id: full.cycle.id, candidateDigest: full.cycle.candidateDigest,
      review: full.cycle.review?.status ?? null } : null,
    revision: full.revision, inventory: Object.fromEntries(Object.entries(sections)
      .map(([kind, records]) => [kind, { count: records.length, digest: digest(records) }])),
    phaseAuthorityDigest: digest(full.phaseAuthority),
    detailNotice: 'Identity inventory is paginated; absent entries on this page are not absent from the work item.',
    nextAction: safeSummary(full.nextAction),
  }, 'items', { ...(pagination ?? {}), command });
}
export async function resume(store, input) {
  object(input, ['cwd', 'sessionId', 'workItemId'], ['cwd', 'sessionId']);
  const resolved = await store.resolve(input.cwd, input.sessionId, input.workItemId);
  const { workItemId, member } = resolved;
  await store.indexBinding(workItemId, member, input.sessionId);
  if (!resolved.session || resolved.session.workItemId !== workItemId || resolved.session.bindingKey !== bindingKey(member)) await store.bindSession(input.sessionId, workItemId, member);
  // A hook that still runs settles its own recheck, so this one neither does it nor reports it as open.
  const loadSettled = async () => {
    const loaded = await store.load(workItemId);
    return !loaded.assurancePending || (loaded.assuranceMarker.obligations ?? [{}]).some(entry => !store.isRecheckRunning(entry)) ?
      loaded : { ...loaded, assurancePending: false, records: loaded.records.filter(record => record.type !== 'assurance-marker') };
  };
  const recoveryToken = await store.beginRecovery(workItemId);
  await store.transaction(workItemId, () => {}, { recoverCheckpoint: true });
  const replay = await replayAudit(store, workItemId, { persist: true, recovery: true });
  const clearedPendingBySession = new Map();
  let drainedPendingFailureIds = [];
  await store.transaction(workItemId, async tx => {
    const events = tx.all().filter(r => r.type === 'event');
    const sequences = new Map();
    for (const event of events) {
      verifyEvent(event);
      requireThat(!sequences.has(event.sequence) || sequences.get(event.sequence) === event.id, 'SEQUENCE', 'Conflicting local event sequences');
      sequences.set(event.sequence, event.id);
    }
    for (const operation of tx.all().filter(r => r.type === 'operation' && r.status === 'dispatching')) {
      operation.status = 'uncertain'; tx.put(operation);
    }
    // Settle any review subagent failures durably queued while recovery was active
    // before validating remaining reviews or lifting the recovery barrier.
    drainedPendingFailureIds = await drainPendingDocReviewFailuresInTx(
      store, tx, workItemId, clearedPendingBySession);
    await preserveLegacyReviewFindings(store, workItemId, tx.all());
    const docReviewSequences = await readDocReviewSequences(store, workItemId);
    const resumePhaseGen = currentPhaseGeneration(tx.all(), tx.checkpoint);
    const latestTdReview = tx.checkpoint.phase === 'technical-design' ?
      latestAuthoritativeDocReview(tx.all(), 'per-doc', 'technical-design', resumePhaseGen, docReviewSequences) : null;
    const activeTdEntryId = isObservedReviewPass(latestTdReview) ? latestTdReview.id : null;
    const preparedByKey = new Map();
    const ownerSessionCache = new Map();
    const loadOwnerSession = async ownerSessionId => {
      if (!ownerSessionId) return null;
      if (ownerSessionCache.has(ownerSessionId)) return ownerSessionCache.get(ownerSessionId);
      const loaded = await readDocReviewSession(store, ownerSessionId);
      ownerSessionCache.set(ownerSessionId, loaded);
      return loaded;
    };
    const cycle = currentCycle(tx.all(), tx.checkpoint);
    const candidateAttempt = latestCandidateReviewAttempt(cycle, tx.all());
    if (candidateAttempt && candidateAttempt.sequence > (cycle.candidateReviewSequence ?? 0)) {
      cycle.candidateReviewSequence = candidateAttempt.sequence;
      tx.put(cycle);
    }
    for (const review of tx.all().filter(r => r.type === 'doc-review')) {
      const key = docReviewScopeKey(review.scope, review.roleKey, review.phaseGeneration ?? 0);
      const currentPreparedCandidate = candidateAttempt?.id === review.id && review.state === 'prepared';
      const observed = currentPreparedCandidate ? await readObservedReviewVerdict(store, workItemId, review.id) : null;
      if (currentPreparedCandidate && (hasReviewFindingObligation(observed) ||
          docReviewSequences.reviewLoops[key]?.findingReviewId === review.id)) {
        continue;
      }
      const floor = docReviewSequences.invalidatedThrough[key] ?? 0;
      const preservesHolisticWaiver = Boolean(
        activeTdEntryId &&
        review.state === 'finalized' &&
        review.scope === 'final-3doc' &&
        review.phaseGeneration === resumePhaseGen &&
        review.entryPerDocReviewId === activeTdEntryId &&
        (review.status === 'ChangesRequired' ||
          ((review.status === 'Blocked' || review.status === 'Passed') &&
            review.enteredViaChangesRequired === true)));
      const highestPreparedForKey = docReviewSequences.highestPrepared[key] ?? 0;
      let supersededPrepared = false;
      if (review.state === 'prepared') {
        const ownerSession = await loadOwnerSession(review.sessionId);
        const ownerGen = activeStartupGeneration(ownerSession);
        // Keep an unresolved exact dispatch for failure settlement, not a stale terminal candidate observation.
        const canSettleLate = ownerSession?.workItemId === workItemId &&
          review.reviewer && review.passKind && review.dispatchPromptDigest &&
          !isStaleNonFindingCandidateObservation(review, observed, ownerGen);
        supersededPrepared = (review.sequence ?? 0) < highestPreparedForKey ||
          (review.scope === 'candidate' && candidateAttempt?.id !== review.id) ||
          isDocReviewAttemptSuperseded(review, tx.all(), docReviewSequences, {
            currentPhase: tx.checkpoint.phase,
            currentPhaseGen: resumePhaseGen,
            ...(canSettleLate ? {} : { activeGen: ownerGen ?? { generationId: null, configDigest: null } }),
          });
      }
      if (((floor > 0 && (review.sequence ?? 0) <= floor) || supersededPrepared) && !preservesHolisticWaiver) {
        await archiveDocReviewRecord(store, workItemId, review);
        tx.remove(review.id);
        continue;
      }
      if (review.state === 'prepared') {
        const existing = preparedByKey.get(key);
        if (!existing) {
          preparedByKey.set(key, review);
        } else if ((review.sequence ?? 0) > (existing.sequence ?? 0)) {
          await archiveDocReviewRecord(store, workItemId, existing);
          tx.remove(existing.id);
          preparedByKey.set(key, review);
        } else {
          await archiveDocReviewRecord(store, workItemId, review);
          tx.remove(review.id);
        }
      }
    }
    // Revalidate complete mandatory decision snapshots for the current spec phase on resume
    // so restoring original document bytes after a detected edit cannot resurrect stale passes
    // or stale pending delegated decisions.
    const specPhaseRoles = {
      requirements: ['requirements'],
      'test-design': ['requirements', 'test-plan'],
      'technical-design': ['requirements', 'test-plan', 'technical-design'],
    }[tx.checkpoint.phase];
    if (specPhaseRoles) {
      const isExpectedSnapshotErr = err =>
        isSnapshotStaleError(err) || ['CAPACITY', 'PATH', 'BINDING'].includes(err?.code);
      let currentDecisionSnapshotSetDigest = null;
      try {
        const capturedDecision = await captureDocReviewSnapshotSet(
          store, workItemId, specPhaseRoles, { persist: false });
        currentDecisionSnapshotSetDigest = capturedDecision.snapshotSetDigest;
      } catch (err) {
        if (!isExpectedSnapshotErr(err)) throw err;
        currentDecisionSnapshotSetDigest = null;
      }
      const finalEligibilityAtResume = tx.checkpoint.phase === 'technical-design' ?
        evaluateFinal3DocEligibility(tx.all(), tx.checkpoint, null, docReviewSequences) :
        null;
      const scopesToCheck = tx.checkpoint.phase === 'technical-design' ?
        [
          ...(finalEligibilityAtResume?.canWaivePerDocMatch ? [] : [
            { scope: 'per-doc', roleKey: 'technical-design', roles: ['technical-design'], checkDecision: false },
          ]),
          { scope: 'final-3doc', roleKey: 'final-3doc', roles: specPhaseRoles, checkDecision: true },
        ] :
        [
          {
            scope: 'per-doc',
            roleKey: ROLE_BY_SPEC_PHASE[tx.checkpoint.phase],
            roles: [ROLE_BY_SPEC_PHASE[tx.checkpoint.phase]],
            checkDecision: true,
          },
        ];
      for (const spec of scopesToCheck) {
        let currentScopeDigest = null;
        try {
          const capturedScope = await captureDocReviewSnapshotSet(
            store, workItemId, spec.roles, { persist: false });
          currentScopeDigest = capturedScope.snapshotSetDigest;
        } catch (err) {
          if (!isExpectedSnapshotErr(err)) throw err;
          currentScopeDigest = null;
        }
        const scopePassed = tx.all().filter(r =>
          r.type === 'doc-review' &&
          r.state === 'finalized' &&
          r.status === 'Passed' &&
          r.scope === spec.scope &&
          r.roleKey === spec.roleKey &&
          r.phaseGeneration === resumePhaseGen);
        const scopePrepared = tx.all().filter(r =>
          r.type === 'doc-review' &&
          r.state === 'prepared' &&
          r.scope === spec.scope &&
          r.roleKey === spec.roleKey &&
          r.phaseGeneration === resumePhaseGen);
        const phaseDelegatedPendings = spec.checkDecision ? tx.all().filter(r =>
          r.type === 'pending-decision' &&
          r.delegatedDocReview !== undefined &&
          r.effect?.transition?.from === tx.checkpoint.phase) : [];
        const hasStalePass = scopePassed.some(r =>
          !currentScopeDigest || r.snapshotSetDigest !== currentScopeDigest ||
          (spec.checkDecision && !currentDecisionSnapshotSetDigest));
        const hasStalePrepared = scopePrepared.some(r =>
          !currentScopeDigest || r.snapshotSetDigest !== currentScopeDigest ||
          (spec.checkDecision && !currentDecisionSnapshotSetDigest));
        const hasStalePending = phaseDelegatedPendings.some(p =>
          !currentDecisionSnapshotSetDigest ||
          p.delegatedDocReview.decisionSnapshotSetDigest !== currentDecisionSnapshotSetDigest);
        if (hasStalePass || hasStalePrepared || hasStalePending) {
          await invalidateStaleDocReviewScope(store, tx, {
            scope: spec.scope,
            roleKey: spec.roleKey,
            phaseGen: resumePhaseGen,
            expectedPhase: tx.checkpoint.phase,
            clearedBySession: clearedPendingBySession,
            currentSnapshotSetDigest: currentScopeDigest,
            currentDecisionSnapshotSetDigest: spec.checkDecision ? currentDecisionSnapshotSetDigest : null,
            checkDecisionSnapshots: spec.checkDecision,
          });
        }
      }
    }
    for (const pending of tx.all().filter(r => r.type === 'pending-decision')) {
      const wrongPhase = pending.effect?.transition?.from &&
        pending.effect.transition.from !== tx.checkpoint.phase;
      const wrongPolicy = pending.policyGeneration !== undefined &&
        pending.policyGeneration !== tx.checkpoint.policyGeneration;
      if (wrongPhase || wrongPolicy) {
        const owner = pending.sessionId;
        if (!clearedPendingBySession.has(owner)) clearedPendingBySession.set(owner, []);
        clearedPendingBySession.get(owner).push(pending.id);
        tx.remove(pending.id);
      }
    }
    return store.fault('recovery-validation');
  }, { allowRecoveryRequired: true });
  await clearPendingDocReviewFailures(store, workItemId, drainedPendingFailureIds);
  await clearPendingDecisionOwners(store, clearedPendingBySession);
  let state = await loadSettled();
  await updateJson(store.sessionPath(input.sessionId), {}, session => {
    if (session.pendingDecisionId &&
        !state.records.some(r => r.type === 'pending-decision' && r.id === session.pendingDecisionId)) {
      session.pendingDecisionId = null;
    }
    return session;
  }, store.lockOptions);
  const cycle = currentCycle(state.records, state.checkpoint);
  const pendingTestPlans = state.manifest.artifacts.some(artifact =>
    artifact.role === 'test-plan' &&
    (artifact.planned || artifact.digest === 'pending'));
  if (cycle) {
    if (pendingTestPlans) {
      await store.transaction(workItemId, tx => {
        const current = currentCycle(tx.all(), tx.checkpoint);
        current.assuranceInvalidated = true;
        current.pendingPlanSync = true;
        current.step = 'test-plan-materialization-pending';
        current.cause = 'A registered Test Plan is planned but not materialized';
        tx.put(current);
      }, { allowRecoveryRequired: true });
      state = await loadSettled();
    } else {
      const sources = await candidateSnapshot(state.metadata, state.manifest);
      const contentChanged = candidateContentDigest(sources) !== cycle.candidateDigest;
      const specificationChanged = await currentTestSpecification(store, workItemId) !== cycle.testSpecDigest;
      const reviewSpecChanged = cycle.automaticReview &&
        await candidateReviewSpecDigest(store, workItemId) !== cycle.reviewSpecDigest;
      const reviewModeChanged = automaticReviewMode(state.records, state.checkpoint, cycle,
        await readDocReviewSession(store, input.sessionId)) !== (cycle.automaticReview === true);
      const revisionsChanged = digest(sources) !== digest(cycle.sources);
      if (state.assurancePending || cycle.assuranceInvalidated ||
          contentChanged || specificationChanged || reviewSpecChanged || reviewModeChanged || revisionsChanged) {
        const needsNewCycle = Boolean(state.assurancePending || cycle.assuranceInvalidated ||
          contentChanged || specificationChanged || reviewSpecChanged || reviewModeChanged);
        const recoveryProvenance = await computeDelegatedProvenanceMap(store, state.records, state.records);
        const codingAuth = phaseAuthority(state.records, state.checkpoint, null, {
          cycleId: needsNewCycle ? null : cycle.id, clock: store.clock, delegatedProvenance: recoveryProvenance,
        });
        if (state.checkpoint.phase === 'coding' && codingAuth.active) {
          await startCycle(store, { workItemId, sessionId: input.sessionId, configDigest: cycle.configDigest,
            cause: state.assurancePending || cycle.assuranceInvalidated ?
              'Candidate assurance requires revalidation after an unverified tool action' :
              reviewModeChanged ? 'Review mode changed at credited session startup' :
                'Candidate or specification changed during interruption' },
          { allowRecoveryRequired: true });
        } else {
          await store.transaction(workItemId, tx => {
            const current = currentCycle(tx.all(), tx.checkpoint);
            if (current) {
              current.assuranceInvalidated = true;
              current.cause = 'Candidate revalidation deferred until active Coding authority is re-established';
              tx.put(current);
            }
          }, { allowRecoveryRequired: true });
        }
        state = await loadSettled();
      }
    }
  } else if (state.assurancePending) {
    await store.clearAssurancePending(workItemId);
  }
  if (!pendingTestPlans) {
    await synchronizeTestPlan(store, workItemId, { allowRecoveryRequired: true });
  }
  state = await loadSettled();
  const preSession = await readDocReviewSession(store, input.sessionId);
  const preAutoMode = isAutonomousDocReviewActive(preSession);
  if (state.checkpoint.phase !== 'coding') {
    const modeProjected = projectCheckpoint(state.checkpoint, state.records, {
      autonomousDocReview: preAutoMode,
    });
    if (modeProjected.activeTask !== state.checkpoint.activeTask) {
      await store.transaction(workItemId, tx => {
        tx.checkpoint.activeTask = modeProjected.activeTask;
      }, { allowRecoveryRequired: true, skipUnchanged: false });
      state = await loadSettled();
    }
  }
  const delegatedProvenance = await computeDelegatedProvenanceMap(store, state.records, state.records);
  const repositories = await repositoryEvidence(store, state);
  let token;
  await updateJson(store.sessionPath(input.sessionId), {}, async session => {
    token = await orientationToken(store, workItemId, member, session, state);
    session.resumeToken = token;
    return session;
  }, store.lockOptions);
  const currentSession = await readDocReviewSession(store, input.sessionId);
  const reconciliation = state.records.filter(r => r.type === 'operation' && !TERMINAL.includes(r.status)).map(r => ({
    operationId: r.id, status: r.status, target: r.target, correlationKey: r.correlationKey,
    handle: r.handle ?? null, action: r.status === 'prepared' ? 'Review and dispatch only if still authorized' : 'Query provider read-only; never assume a missing response means no effect',
  }));
  const autoDocSummary = isAutonomousDocReviewActive(currentSession) ?
    summarizeAutoDocReview(currentSession) : null;
  const currentSnapshots = autoDocSummary ?
    await computeCurrentDocReviewSnapshots(store, workItemId, state.checkpoint.phase) : null;
  const activeCycle = currentCycle(state.records, state.checkpoint);
  const candidateReview = activeCycle?.automaticReview ? await inspectAutomaticCandidateReview(store, state, activeCycle) : null;
  const specificationReview = await inspectSpecificationReview(store, state, currentSession, activeCycle);
  const resumeDetailCommand = `${detailCommand('status', workItemId, store.home)}${autoDocSummary && input.sessionId ? ` --session ${input.sessionId}` : ''}`;
  const summary = { workItemId, phase: state.checkpoint.phase,
    nextAction: nextAction(state, store.clock, {
      host: store.host,
      session: currentSession,
      delegatedProvenance,
      currentSnapshots,
      docReviewProvenance: await computeDocReviewProvenanceFlags(store, state.records),
      docReviewSequences: await readDocReviewSequences(store, workItemId),
      candidateReview, specificationReview,
    }),
    guides: resumeGuides(currentSession,
      candidateReview?.review && reviewPassed(activeCycle, state.records, store.clock) ? 'publishing' : state.checkpoint.phase),
    ...(autoDocSummary ? { autoDocReview: {
      enabled: true,
      generationId: autoDocSummary.generationId,
      effectiveModel: autoDocSummary.effectiveModel,
      effectiveReasoningEffort: autoDocSummary.effectiveReasoningEffort,
      fallbackUsed: autoDocSummary.fallbackUsed,
    } } : {}),
    repositories: repositories.visible, repositoryCount: repositories.count,
    ...(repositories.detailNotice ? { repositoryDetailNotice: repositories.detailNotice } : {}),
    orientationToken: token, artifacts: state.manifest.artifacts.map(artifact => ({
      role: artifact.role,
      repositoryId: artifactRepositoryId(artifact, state.manifest),
      artifactId: artifactDocumentId(artifact),
      locator: artifactLocator(artifact, state.manifest),
      digest: artifact.digest,
      ...(artifact.planned ? { planned: true } : {}),
    })),
    pendingOperations: reconciliation.length, detailCommand: resumeDetailCommand };
  const result = safeSummary({ ...summary, reconciliation: { count: reconciliation.length,
    instruction: 'Read operation IDs in status; use op show for target, time and correlation key, then query the provider read-only before any retry.' },
    historyGaps: replay.gaps.length,
    limits: 'Only recorded authority is recovered. Missing operation evidence does not prove nothing was dispatched.' });
  const humanBytes = () => {
    const line = result.nextAction ?
      `${result.phase ?? 'SDLC'}: ${result.nextAction}${result.orientationToken ? `\nOrientation token: ${result.orientationToken}` : ''}` :
      JSON.stringify(result, null, 2);
    return Buffer.byteLength(`${line}\n`, 'utf8');
  };
  const outputBytes = () => Math.max(Buffer.byteLength(`${JSON.stringify(result)}\n`, 'utf8'), humanBytes());
  if (outputBytes() > LIMITS.context) {
    if (result.reconciliation.count === 0) delete result.reconciliation;
    result.limits = 'Recorded authority only; missing evidence does not prove no dispatch.';
  }
  if (outputBytes() > LIMITS.context) {
    result.repositories = safeSummary(repositories.visible.map(repository => ({
      repositoryId: repository.repositoryId,
      localRepositoryPath: repository.localRepositoryPath,
      remoteRepositoryURL: repository.remoteRepositoryURL,
      ...(repository.evidenceGap ? { evidenceGap: repository.evidenceGap } : {}),
    })));
    result.artifacts = safeSummary(state.manifest.artifacts.map(artifact => ({
      role: artifact.role,
      repositoryId: artifactRepositoryId(artifact, state.manifest),
      artifactId: artifactDocumentId(artifact),
      state: artifact.digest === 'pending' ? 'pending' : 'materialized',
      ...(artifact.planned ? { planned: true } : {}),
    })));
    result.detailNotice = 'Use detailCommand for locators, digests and operations.';
  }
  if (outputBytes() > LIMITS.context) {
    delete result.repositories;
    delete result.repositoryDetailNotice;
    result.detailNotice = 'Use detailCommand --offset 0 --limit 100 for locators, digests, operations and repositories.';
  }
  // The state of each document and the names of the guides say more than these.
  if (outputBytes() > LIMITS.context) {
    delete result.limits;
    for (const count of ['pendingOperations', 'historyGaps']) if (result[count] === 0) delete result[count];
  }
  if (outputBytes() > LIMITS.context) {
    const inventory = state.manifest.artifacts.map(artifact => ({
      role: artifact.role,
      repositoryId: artifactRepositoryId(artifact, state.manifest),
      artifactId: artifactDocumentId(artifact),
      locator: artifactLocator(artifact, state.manifest),
      digest: artifact.digest,
    }));
    delete result.artifacts;
    result.artifactSummary = {
      count: inventory.length,
      pending: inventory.filter(artifact => artifact.digest === 'pending').length,
      byRole: Object.fromEntries(['requirements', 'test-plan', 'technical-design']
        .map(role => [role, inventory.filter(artifact => artifact.role === role).length])),
      inventoryDigest: digest(inventory),
    };
    result.detailNotice = 'Artifact inventory is grouped; use the detail command for every identity, locator and digest.';
  }
  if (outputBytes() > LIMITS.context) {
    const counts = {
      artifacts: state.manifest.artifacts.length,
      pendingOperations: reconciliation.length,
      historyGaps: replay.gaps.length,
    };
    const compactAuto = autoDocSummary ? {
      enabled: autoDocSummary.enabled,
      generationId: autoDocSummary.generationId,
      effectiveModel: autoDocSummary.effectiveModel,
      effectiveReasoningEffort: autoDocSummary.effectiveReasoningEffort,
    } : undefined;
    const boundedNextAction = value => {
      const textValue = safeSummary(value ?? 'Run sdlc status for details.');
      return Buffer.byteLength(textValue, 'utf8') > 240 ? `${textValue.slice(0, 237)}...` : textValue;
    };
    const compact = {
      workItemId,
      phase: state.checkpoint.phase,
      orientationToken: token,
      nextAction: boundedNextAction(result.nextAction),
      counts,
      guides: summary.guides,
      ...(compactAuto ? { autoDocReview: compactAuto } : {}),
      detailCommand: resumeDetailCommand,
      detailNotice: 'Orientation truncated to context budget; use detailCommand for full status.',
    };
    for (const key of Object.keys(result)) delete result[key];
    Object.assign(result, compact);
    if (outputBytes() > LIMITS.context) {
      delete result.detailCommand;
      result.detailNotice = 'Use sdlc status for full orientation details.';
    }
    if (outputBytes() > LIMITS.context) delete result.guides;
    if (outputBytes() > LIMITS.context) {
      result.nextAction = 'Run sdlc status for details.';
    }
  }
  requireThat(outputBytes() <= LIMITS.context, 'CAPACITY',
    `Orientation summary exceeds ${LIMITS.context} UTF-8 bytes including newline`);
  await completeRecoveryWithDocReviews(store, workItemId, recoveryToken);
  return result;
}
export async function acknowledgeContext(store, input) {
  object(input, ['cwd', 'sessionId', 'workItemId', 'token'], ['cwd', 'sessionId', 'token']);
  const { workItemId, member } = await store.resolve(input.cwd, input.sessionId, input.workItemId);
  return store.transaction(workItemId, async tx => updateJson(store.sessionPath(input.sessionId), {}, async session => {
    const token = await orientationToken(store, workItemId, member, session, { ...tx, records: tx.all() });
    requireThat(input.token === token && session.resumeToken === token, 'STALE', 'Orientation token is stale or was not returned by resume in this session');
    session.acknowledgedToken = token;
    return session;
  }));
}
