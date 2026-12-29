import path from 'node:path';
import {
  assurancePending, currentCycle, currentTestEvidence, hasEnvironmentGrant, latestCandidateReviewAttempt,
  reviewPassed, sameCandidateRevision, testCheckpoint,
} from './authority.mjs';
import { LIMITS, choice, digest, id, newId, now, object, requireThat, safeRecord, text, unsafeSummaryContent } from './core.mjs';
import { currentDeployment } from './current-evidence.mjs';
import { immutableJson, readJson } from './files.mjs';
import { validateBinding } from './git.mjs';
import { cycleTests } from './validation-catalog.mjs';
import { lookupOperation, retainedExecutionProofEligible, testHistory } from './validation-evidence.mjs';

export function validateRuntimeIdentity(identity) {
  const fields = ['artifactSha256', 'instanceId', 'target'];
  object(identity, fields, fields);
  requireThat(typeof identity.artifactSha256 === 'string' &&
    /^[a-f0-9]{64}$/u.test(identity.artifactSha256), 'EVIDENCE',
  'Runtime evidence requires the exact tested artifact SHA-256');
  id(identity.instanceId, 'non-secret runtime instance identifier');
  id(identity.target, 'non-secret runtime target identifier');
  return safeRecord(identity);
}

export function qualifyingRuntimeReview(cycle, records, clock = Date) {
  return cycle?.automaticReview && reviewPassed(cycle, records, clock) ?
    latestCandidateReviewAttempt(cycle, records) : null;
}

function runtimeOutcome(cycle, records, test, review, clock, preparation) {
  const { id: testId, environment } = test;
  const gap = (code, message) => ({ code, testId, environment, message });
  const checkpoint = testCheckpoint(test);
  const local = environment === 'local';
  if (!(local ? checkpoint === 'post-review' :
    ['DEV', 'STAGING'].includes(environment) && checkpoint === environment)) {
    return gap('RUNTIME_CONTEXT_INVALID', 'Use local post-review or the authorized DEV/STAGING checkpoint for runtime validation');
  }
  if (assurancePending(cycle, records) || cycle.invalidatedEnvironments?.includes(environment)) {
    return gap('RUNTIME_EVIDENCE_STALE', 'Runtime validation was invalidated; run it again for the current candidate');
  }
  const evidence = currentTestEvidence(cycle, records, test, clock);
  const operation = lookupOperation(records, evidence?.operationId);
  let deployment;
  if (!local) {
    deployment = records.find(record => record.id === cycle.deployments?.[environment]);
    if (!currentDeployment(cycle, records, deployment, environment)) {
      return gap('RUNTIME_DEPLOYMENT_MISSING', 'No current proven runtime deployment, artifact and target; verify access and authorization before execution');
    }
    const action = {
      ...operation?.action, operationId: operation?.id,
      class: 'test', testId, environment, repositoryId: deployment.repositoryId,
      target: deployment.target, configDigest: cycle.configDigest,
      owner: evidence?.owner ?? test.owner, host: evidence?.host ?? test.location,
      deploymentId: deployment.id, artifactId: deployment.artifactId,
    };
    if (!hasEnvironmentGrant(records, cycle, environment, action, clock)) {
      return gap('RUNTIME_AUTHORITY_MISSING', `Current ${environment} runtime test authorization is absent`);
    }
    const artifact = records.find(record => record.id === cycle.artifacts[environment]);
    if (artifact.provider === 'fixture' || operation?.resultProof?.executionIdentity?.provider === 'fixture') {
      return gap('RUNTIME_PROOF_MISSING', 'Fixture artifact or execution evidence cannot validate an actual runtime');
    }
  }
  if (!evidence) {
    const prior = testHistory(cycle, records, testId).some(item => item.status !== 'NotRun') ||
      records.some(item => item.type === 'test-evidence' && item.workItemId === cycle.workItemId &&
        item.testId === testId && item.cycleId !== cycle.id && item.status !== 'NotRun');
    return prior ?
      gap('RUNTIME_EVIDENCE_STALE', 'Prior runtime evidence is stale or no longer verifiable for the current candidate and target') :
      gap('RUNTIME_EVIDENCE_MISSING', 'No current verified runtime evidence; verify access and run the planned scenario');
  }
  if (evidence.status === 'NotRun' || evidence.activity !== 'complete' || !evidence.evidenceRef) {
    return gap('RUNTIME_EVIDENCE_MISSING', 'The planned runtime scenario has no completed execution evidence');
  }
  if ((local && !(evidence.runtimeIdentity && evidence.sourceCompletedAt && retainedExecutionProofEligible(evidence))) ||
      (environment === 'DEV' && !retainedExecutionProofEligible(evidence))) {
    return gap('RUNTIME_PROOF_MISSING', 'Runtime evidence does not independently identify the tested artifact and its running instance or deployment');
  }
  if (cycle.automaticReview) {
    const startedAt = evidence.sourceStartedAt ?? operation?.dispatchStartedAt ??
      (evidence.eventId && evidence.deploymentId === deployment?.id ? deployment?.updatedAt : undefined);
    if (!(review && Date.parse(startedAt ?? '') > Date.parse(review.finalizedAt))) {
      return gap('RUNTIME_REVIEW_ORDER', 'Run the runtime scenario after the current independent candidate Review passes');
    }
    if (preparation && !(Date.parse(startedAt ?? '') > Date.parse(preparation.observedAt))) {
      return gap('RUNTIME_PREPARATION_ORDER', 'Run the runtime scenario after the current runtime preparation');
    }
  }
  if (evidence.status !== 'Passed' || evidence.expectedMet !== true) {
    return gap('RUNTIME_FAILED', 'The current runtime scenario did not meet its expected outcome');
  }
  return { testId, evidenceId: evidence.id };
}

// Every planned test ran before the review of the same candidate, and not only unit tests.
export function allTestsRanBeforeReview(cycle) {
  const tests = cycle?.automaticReview ? cycleTests(cycle) ?? [] : [];
  return tests.some(test => test.level !== 'unit') && tests.every(test => testCheckpoint(test) === 'pre-review');
}

export function evaluateRuntimeValidation(cycle, records, clock = Date, preparation) {
  if (!cycle) return { ready: false, gaps: [{
    code: 'RUNTIME_CYCLE_MISSING', message: 'Runtime validation requires a current candidate validation cycle',
  }] };
  // In unattended mode a runtime test that the plan sets before the code review counts like every other test there.
  const tests = (cycleTests(cycle) ?? []).filter(test => test.level === 'runtime' &&
    !(cycle.automaticReview && testCheckpoint(test) === 'pre-review'));
  if (!tests.length && allTestsRanBeforeReview(cycle)) {
    return { ready: true, gaps: [], evidenceDigest: digest({ review: qualifyingRuntimeReview(cycle, records, clock)?.id ?? null, outcomes: [] }) };
  }
  if (!tests.length) return { ready: false, gaps: [{
    code: 'RUNTIME_CONTEXT_MISSING', message: 'No planned test runs against the actual application: before the code review, choose one with `sdlc test later --kind runtime --test ID`',
  }] };
  const review = qualifyingRuntimeReview(cycle, records, clock);
  const outcomes = tests.map(test => runtimeOutcome(cycle, records, test, review, clock, preparation));
  const gaps = outcomes.filter(outcome => outcome.code);
  const passed = outcomes.filter(outcome => outcome.evidenceId).map(outcome => outcome.testId);
  return gaps.length ? { ready: false, gaps, ...(passed.length ? { passed } : {}) } : {
    ready: true, gaps, evidenceDigest: digest({ review: review?.id ?? null, outcomes }),
  };
}

function draftReason(report, label, statuses, needsReason, extraFields = []) {
  object(report, ['status', 'reason', ...extraFields], ['status']);
  choice(report.status, statuses, `${label} status`);
  if (report.reason === undefined && !needsReason.includes(report.status)) return '';
  const reason = text(report.reason, `${label} reason`, 300).trim();
  requireThat(reason && Buffer.byteLength(reason) <= 300 &&
    !/[\u0000-\u001f\u007f\u2028\u2029]/u.test(reason) && !unsafeSummaryContent(reason),
  'INPUT', `Supply a sanitized one-line ${label} reason of at most 300 bytes, not raw logs or credentials`);
  return reason.replace(/[\\`*_[\]<>@|]/gu, '\\$&');
}

const unresolvedCleanupStatuses = ['Failed', 'Unverified'];
const cleanupOnlyStatus = 'CleanupOnly';

function cleanupOnlyReason(cleanup) {
  const reason = draftReason(cleanup, 'runtime cleanup', ['Passed'], [], ['resolves']);
  id(cleanup.resolves, 'unresolved runtime cleanup report ID');
  return reason;
}

function draftReasons(attempt, cleanup) {
  const attemptReason = draftReason(attempt, 'runtime attempt', ['Preparing', 'Completed', 'Failed', 'Blocked'],
    ['Preparing', 'Failed', 'Blocked']);
  const cleanupReason = draftReason(cleanup, 'runtime cleanup', ['Passed', 'NotNeeded', ...unresolvedCleanupStatuses],
    unresolvedCleanupStatuses, ['resolves', 'settles']);
  requireThat(attempt.status !== 'Preparing' || cleanup.status === 'Unverified', 'INPUT',
    'Runtime preparation starts with an unresolved cleanup obligation');
  if (cleanup.resolves !== undefined) {
    id(cleanup.resolves, 'unresolved runtime cleanup report ID');
    requireThat(cleanup.status === 'Passed', 'INPUT', 'Only Passed cleanup can attest to resolving earlier cleanup');
  }
  if (cleanup.settles !== undefined) {
    id(cleanup.settles, 'runtime preparation report ID');
    requireThat(attempt.status !== 'Preparing' && cleanup.resolves === undefined, 'INPUT',
      'Only a terminal runtime outcome can settle a preparation, and it cannot also resolve outstanding cleanup');
  }
  return [attemptReason, cleanupReason];
}

function cleanupVerified(cleanup) {
  return ['Passed', 'NotNeeded'].includes(cleanup.status);
}

function priorCleanupReason(cleanup) {
  return draftReason(cleanup, 'prior runtime cleanup', unresolvedCleanupStatuses, unresolvedCleanupStatuses, ['reportId']);
}

function unresolvedCleanup(report) {
  if (!report) return undefined;
  const { id, cleanup, priorCleanup, cleanupRef = id } = report;
  return cleanupVerified(cleanup) ? priorCleanup : { reportId: cleanupRef, status: cleanup.status, reason: cleanup.reason };
}

function runtimeReportReference(runtimeReport) {
  const outstanding = unresolvedCleanup(runtimeReport);
  return { runtimeReport, ...(outstanding ? { unresolvedCleanupReportId: outstanding.reportId } : {}) };
}

const reportFields = ['id', 'sourceRevision', 'cycleId', 'reviewId', 'attempt', 'cleanup', 'priorCleanup',
  'cleanupRef', 'peerCleanupDigest', 'runtimeEvidenceDigest', 'executionPreparationId'];
const fullRevision = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;

function runtimeReportSlot(repositoryId) {
  return `runtime-draft-${digest(repositoryId).slice(0, 40)}`;
}

export function validateRuntimeDraftRecord(record) {
  id(record.repositoryId, 'runtime report repository');
  object(record.runtimeReport, reportFields, ['id', 'sourceRevision', 'cycleId', 'attempt', 'cleanup']);
  const report = record.runtimeReport;
  id(report.id, 'runtime report ID');
  id(report.cycleId, 'runtime report validation cycle');
  if (report.reviewId !== undefined) id(report.reviewId, 'runtime report candidate Review');
  requireThat(record.id === runtimeReportSlot(record.repositoryId) &&
    fullRevision.test(record.sourceRevision) && record.sourceRevision === report.sourceRevision &&
    record.cycleId === report.cycleId && Number.isFinite(Date.parse(record.observedAt)) &&
    [report.runtimeEvidenceDigest, report.peerCleanupDigest].every(value =>
      value === undefined || /^[a-f0-9]{64}$/u.test(value)),
  'SCHEMA', 'Runtime report identity does not match its source and validation cycle');
  if (report.attempt?.status === cleanupOnlyStatus) {
    object(report.attempt, ['status'], ['status']);
    cleanupOnlyReason(report.cleanup);
    requireThat(report.reviewId === undefined && report.runtimeEvidenceDigest === undefined,
      'SCHEMA', 'Cleanup-only recovery cannot claim candidate Review or runtime evidence');
  } else {
    draftReasons(report.attempt, report.cleanup);
  }
  requireThat(report.attempt.status !== 'Preparing' || (report.reviewId && !report.runtimeEvidenceDigest),
    'SCHEMA', 'Runtime preparation must bind qualifying Review without claiming runtime execution');
  if (report.cleanupRef !== undefined) {
    id(report.cleanupRef, 'original unresolved runtime cleanup report ID');
    requireThat(!cleanupVerified(report.cleanup) && report.cleanupRef !== report.id &&
      report.cleanupRef !== report.priorCleanup?.reportId,
    'SCHEMA', 'A refreshed runtime report can retain only its original unresolved cleanup reference');
  }
  if (report.priorCleanup !== undefined) {
    priorCleanupReason(report.priorCleanup);
    id(report.priorCleanup.reportId, 'prior unresolved runtime cleanup report ID');
    requireThat(report.priorCleanup.reportId !== report.id && report.cleanup.resolves === undefined,
      'SCHEMA', 'Unresolved runtime cleanup must refer to an earlier, unresolved report');
  }
  requireThat(report.cleanup.resolves !== report.id, 'SCHEMA', 'Runtime cleanup cannot resolve its own report');
  if (report.cleanup.settles !== undefined) {
    requireThat(![report.id, report.cleanupRef, report.priorCleanup?.reportId].includes(report.cleanup.settles),
      'SCHEMA', 'Runtime cleanup settlement must refer only to the replaced preparation');
  }
  if (report.executionPreparationId !== undefined) {
    id(report.executionPreparationId, 'runtime execution preparation ID');
    requireThat(report.executionPreparationId !== report.id && report.cleanup.settles === undefined &&
      report.attempt.status !== 'Preparing', 'SCHEMA', 'Runtime execution must refer to an earlier preparation');
  }
  text(record.section, 'runtime report section', 2400);
}

export function latestRuntimeDraftReport(records, repositoryId) {
  const latest = records.find(record => record.type === 'runtime-draft-report' && record.repositoryId === repositoryId);
  return latest ? { ...latest, id: latest.runtimeReport.id } : null;
}

/** A finished or blocked attempt never sends an unattended run back to DEV, because without an adapter the DEV case itself
 * cannot pass. Each repository reports its own attempt, and another attempt starts with a new preparation. */
export function runtimeAttemptEnded(cycle, records) {
  return cycle.sources.every(({ repositoryId }) => {
    const report = latestRuntimeDraftReport(records, repositoryId);
    return report?.cycleId === cycle.id && ['Completed', 'Blocked'].includes(report.runtimeReport.attempt.status);
  });
}

export function runtimeDraftReviewMatches(report, review) {
  return Boolean(review && report?.runtimeReport.reviewId === review.id &&
    Date.parse(report.observedAt) >= Date.parse(review.finalizedAt));
}

function runtimeReportArchive(store, workItemId, reportId) {
  return path.join(store.workPath(workItemId), 'evidence', `${id(reportId, 'runtime cleanup report ID')}.json`);
}

function executionPreparationId(report) {
  return report?.cleanup.settles ?? report?.executionPreparationId;
}

async function readRuntimePreparation(store, report) {
  const preparationId = executionPreparationId(report.runtimeReport);
  const preparation = await readJson(runtimeReportArchive(store, report.workItemId, preparationId),
    { optional: true, limit: LIMITS.record + 1 });
  if (preparation?.type !== 'runtime-draft-report' ||
      preparation.workItemId !== report.workItemId || preparation.repositoryId !== report.repositoryId ||
      preparation.runtimeReport?.id !== preparationId || preparation.runtimeReport?.attempt?.status !== 'Preparing')
    return null;
  validateRuntimeDraftRecord(preparation);
  return preparation;
}

function settlementMatchesPreparation(report, preparation, cycle) {
  return Boolean(preparation && sameCandidateRevision(cycle, report.repositoryId, report.sourceRevision, preparation.sourceRevision) &&
    report.cycleId === preparation.cycleId && report.runtimeReport.reviewId === preparation.runtimeReport.reviewId);
}

export async function runtimeDraftPreparationCurrent(store, report, cycle, records) {
  if (executionPreparationId(report?.runtimeReport) === undefined) return true;
  const preparation = await readRuntimePreparation(store, report);
  return settlementMatchesPreparation(report, preparation, cycle) &&
    (report.runtimeReport.runtimeEvidenceDigest === undefined ||
      evaluateRuntimeValidation(cycle, records, store.clock, preparation).evidenceDigest ===
        report.runtimeReport.runtimeEvidenceDigest);
}

async function archivedCleanupReport(store, owner, { reportId, status }) {
  const record = await readJson(runtimeReportArchive(store, owner.workItemId, reportId),
    { optional: true, limit: LIMITS.record + 1 });
  const report = record?.runtimeReport;
  requireThat(record?.type === 'runtime-draft-report' &&
    record.workItemId === owner.workItemId && record.repositoryId === owner.repositoryId &&
    report?.id === reportId && report.cleanup?.status === status &&
    unresolvedCleanupStatuses.includes(status) && report.cleanupRef === undefined,
  'EVIDENCE', 'A retained runtime cleanup reference is missing or inconsistent');
  validateRuntimeDraftRecord(record);
  return report;
}

async function retainedCleanupChain(store, owner) {
  const chain = [];
  const visited = new Set();
  let report = owner.runtimeReport;
  let link = unresolvedCleanup(report);
  while (link) {
    const { reportId, status } = link;
    requireThat(!visited.has(reportId), 'EVIDENCE', 'Retained runtime cleanup history contains a cycle');
    visited.add(reportId);
    // Refreshes keep the original reference; settlements only carry priorCleanup.
    if (reportId !== report.id) report = await archivedCleanupReport(store, owner, link);
    chain.push({ repositoryId: owner.repositoryId, reportId, status });
    link = report.priorCleanup;
  }
  return chain;
}

export async function runtimeCleanupDisclosure(store, records, workItemId, repositoryId) {
  const owners = records.filter(record => record.type === 'runtime-draft-report' &&
    record.workItemId === workItemId).sort((left, right) => left.repositoryId.localeCompare(right.repositoryId, 'en'));
  let own = [];
  const peers = [];
  for (const owner of owners) {
    const chain = await retainedCleanupChain(store, owner);
    if (owner.repositoryId === repositoryId) own = chain;
    else if (chain.length) peers.push(chain);
  }
  const outstanding = [...own, ...peers.flat()].sort((left, right) =>
    left.repositoryId.localeCompare(right.repositoryId, 'en') ||
    left.reportId.localeCompare(right.reportId, 'en'));
  if (!outstanding.length) return;
  const cleanupDigest = digest(outstanding);
  const listed = [...own.slice(0, 2),
    ...(peers.length === 1 ? peers[0].slice(0, 2) : peers.slice(0, 2).map(chain => chain[0]))];
  const omitted = outstanding.length - listed.length;
  return { digest: cleanupDigest, section: [
    '**Outstanding runtime cleanup (by originating member):**',
    ...listed.map(item => `- \`${item.repositoryId}\`: ${item.status} (retained report \`${item.reportId}\`)`),
    ...(omitted ? [`- ${omitted} more; see originating members' retained runtime reports.`] : []),
    '',
    `Complete cleanup digest: \`${cleanupDigest}\``,
    '',
    'Merge sign-off is blocked until the owning members verify cleanup.',
  ].join('\n') };
}

export function appendRuntimeCleanupDisclosure(section, disclosure) {
  return disclosure ? `${section}\n\n${disclosure.section}` : section;
}

function otherMemberRuntimeCleanup(records, workItemId, repositoryId) {
  // Keep the report and cleanup attestation in the owning repository slot, but
  // don't let a different publication member mask that work item's residue.
  return records.filter(record => record.type === 'runtime-draft-report' &&
    record.workItemId === workItemId && record.repositoryId !== repositoryId)
    .flatMap(record => {
      const outstanding = unresolvedCleanup(record.runtimeReport);
      return outstanding ? [{
        repositoryId: record.repositoryId, status: outstanding.status, reportId: outstanding.reportId,
      }] : [];
    }).sort((left, right) => left.repositoryId.localeCompare(right.repositoryId, 'en'));
}

export function otherMemberRuntimeCleanupGaps(records, workItemId, repositoryId) {
  return otherMemberRuntimeCleanup(records, workItemId, repositoryId).map(({ repositoryId, status }) =>
    `RUNTIME_CLEANUP_${status.toUpperCase()}:${repositoryId}`).sort();
}

export function runtimeCleanupGap(runtimeReport) {
  const outstanding = unresolvedCleanup(runtimeReport);
  return outstanding ? `RUNTIME_CLEANUP_${outstanding.status.toUpperCase()}` : undefined;
}

function peerCleanupDigest(peers) {
  return peers.length ? digest(peers) : undefined;
}

export function runtimeDraftPeerCleanupMatches(report, records) {
  const peers = otherMemberRuntimeCleanup(records, report.workItemId, report.repositoryId);
  return report.runtimeReport.peerCleanupDigest === peerCleanupDigest(peers);
}

function peerCleanupSummary(peers) {
  if (!peers.length) return [];
  return ['', "**Other work-item members' runtime cleanup is unresolved:**",
    ...unresolvedCleanupStatuses.flatMap(status => {
      const owners = peers.filter(peer => peer.status === status);
      if (!owners.length) return [];
      const listed = owners.slice(0, 2).map(({ repositoryId }) => `\`${repositoryId}\``);
      const remaining = owners.length - listed.length;
      return [`- ${status}: ${listed.join(', ')}${remaining ? ` (and ${remaining} more; see PR sign-off evaluation)` : ''}`];
    })];
}

export function runtimeDraftReadinessGaps(report, {
  cycle, sourceRevision, review, evidenceDigest, latest, settlementCurrent,
}) {
  if (report === undefined) return ['RUNTIME_REPORT_MISSING'];
  object(report, reportFields, ['id', 'sourceRevision', 'cycleId', 'attempt', 'cleanup']);
  if (!cycle || latest?.workItemId !== cycle.workItemId || report.cycleId !== cycle.id || report.sourceRevision !== sourceRevision ||
      digest(report) !== digest(latest.runtimeReport))
    return ['RUNTIME_REPORT_STALE'];
  const gaps = [];
  if (report.attempt.status !== 'Completed') gaps.push(`RUNTIME_ATTEMPT_${report.attempt.status.toUpperCase()}`);
  const cleanupGap = runtimeCleanupGap(report);
  if (cleanupGap) gaps.push(cleanupGap);
  if (!runtimeDraftReviewMatches(latest, review) ||
      (executionPreparationId(report) !== undefined && !settlementCurrent) ||
      (evidenceDigest && report.attempt.status === 'Completed' &&
        report.runtimeEvidenceDigest !== evidenceDigest)) gaps.push('RUNTIME_REPORT_STALE');
  return gaps;
}

export function renderRuntimeDraftReport(cycle, records, {
  repositoryId, sourceRevision, candidateCurrent, attempt, cleanup, priorCleanup, cleanupRef, stalePreparation, preparation,
  openReview,
}, clock = Date) {
  requireThat(typeof sourceRevision === 'string' && fullRevision.test(sourceRevision),
    'INPUT', 'A runtime draft report requires the exact committed source revision');
  const [reportedAttempt, reportedCleanup] = draftReasons(attempt, cleanup);
  const review = candidateCurrent ? qualifyingRuntimeReview(cycle, records, clock) : null;
  const validation = attempt.status === 'Completed' && candidateCurrent ?
    evaluateRuntimeValidation(cycle, records, clock, preparation) : null;
  let testingStatus = attempt.status;
  let testingReason = reportedAttempt;
  if (attempt.status === 'Completed') {
    testingStatus = validation?.ready ? 'Passed' :
      validation?.gaps.some(gap => gap.code === 'RUNTIME_FAILED') ? 'Failed' : 'Unverified';
    const proofDetail = validation?.ready ? 'Current runtime evidence passed for this candidate.' :
      validation ? [...(validation.passed ? [`Passed: ${validation.passed.slice(0, 3).join(', ')}`] : []),
        ...validation.gaps.slice(0, 3).map(gap => `${gap.testId ? `${gap.testId}: ` : ''}${gap.message}`)].join('; ') :
        'No matching verified runtime evidence for this committed candidate.';
    testingReason = [proofDetail, reportedAttempt].filter(Boolean).join(' ');
  }
  const peers = repositoryId ? otherMemberRuntimeCleanup(records,
    stalePreparation?.workItemId ?? cycle?.workItemId, repositoryId) : [];
  const peersDigest = peerCleanupDigest(peers);
  const cycleId = stalePreparation?.cycleId ?? cycle?.id;
  const runtimeReport = { sourceRevision, ...(cycleId ? { cycleId } : {}), attempt, cleanup,
    ...(review ? { reviewId: review.id } : {}),
    ...(priorCleanup ? { priorCleanup } : {}),
    ...(cleanupRef ? { cleanupRef } : {}),
    ...(preparation && cleanup.settles === undefined ? { executionPreparationId: preparation.runtimeReport.id } : {}),
    ...(peersDigest ? { peerCleanupDigest: peersDigest } : {}),
    ...(validation?.ready ? { runtimeEvidenceDigest: validation.evidenceDigest } : {}) };
  const outstanding = unresolvedCleanup(runtimeReport);
  const inherited = Boolean(priorCleanup && cleanupVerified(cleanup));
  const cleanupStatus = outstanding?.status ?? cleanup.status;
  const cleanupLabel = cleanupStatus === 'NotNeeded' ? 'Not needed' : cleanupStatus;
  const cleanupReason = inherited ? priorCleanupReason(priorCleanup) : reportedCleanup || {
    Passed: 'The test owner verified removal of test-owned resources.',
    NotNeeded: 'The runtime attempt created no test-owned resources.',
  }[cleanupStatus];
  const runtimeReady = testingStatus === 'Passed' && !outstanding && !peers.length;
  const continuity = inherited ?
    `This attempt's reported cleanup: ${cleanup.status === 'NotNeeded' ? 'Not needed' : cleanup.status}. Earlier cleanup remains unresolved.` :
    priorCleanup ? 'Earlier cleanup also remains unresolved.' :
      cleanup.resolves ? 'The test owner attests that all outstanding cleanup for this member was verified.' : '';
  const disposition = stalePreparation ?
    '**Diagnostic only:** the settled preparation is no longer current; this report cannot be published.' :
    cycle?.automaticReview && !review ?
    '**Diagnostic only:** no current qualifying candidate Review; this report cannot be published.' :
    attempt.status === 'Preparing' ? '**Preparation only:** record the runtime attempt and teardown outcome before publication.' :
      peers.length ? '**Draft only:** merge sign-off is blocked until the owning members verify cleanup.' :
        !runtimeReady ? '**Draft only:** runtime testing or cleanup has not passed.' : '';
  return { sourceRevision, testingStatus, cleanupStatus, runtimeReady, runtimeReport, section: [
    '## Runtime validation',
    '',
    `**Runtime testing: ${testingStatus}** - ${testingReason}`,
    '',
    `**Runtime cleanup: ${cleanupLabel}** - ${cleanupReason}`,
    ...(continuity ? ['', continuity] : []),
    ...(priorCleanup ? ['', `Earlier cleanup reference: \`${priorCleanup.reportId}\``] : []),
    ...peerCleanupSummary(peers),
    '',
    `Candidate: \`${sourceRevision}\``,
    ...(openReview ? ['', `**Document reviews:** ${openReview}`] : []),
    ...(disposition ? ['', disposition] : []),
  ].join('\n') };
}

async function persistRuntimeDraftReport(store, tx, workItemId, repositoryId, previous, rendered) {
  const slot = runtimeReportSlot(repositoryId);
  if (previous) {
    await immutableJson(runtimeReportArchive(store, workItemId, previous.id),
      { ...previous, id: slot });
  }
  const runtimeReport = { ...rendered.runtimeReport, id: newId('runtime-report') };
  const { sourceRevision, cycleId } = runtimeReport;
  tx.put({ type: 'runtime-draft-report', id: slot, workItemId, repositoryId,
    sourceRevision, cycleId, observedAt: now(store.clock), runtimeReport, section: rendered.section });
  return runtimeDraftResult(store, tx, repositoryId, rendered, runtimeReport);
}

async function runtimeDraftResult(store, tx, repositoryId, rendered, runtimeReport) {
  const cleanup = await runtimeCleanupDisclosure(store, tx.all(), tx.metadata.workItemId, repositoryId);
  return { ...rendered, ...runtimeReportReference(runtimeReport),
    section: appendRuntimeCleanupDisclosure(rendered.section, cleanup) };
}

function renderRuntimeCleanupRecovery(previous, cleanup, reason, peers) {
  // Keep the originating identity; this is not proof of execution on any candidate.
  const { sourceRevision, cycleId } = previous.runtimeReport;
  const peersDigest = peerCleanupDigest(peers);
  const preparationId = previous.runtimeReport.attempt.status === 'Preparing' ?
    previous.id : executionPreparationId(previous.runtimeReport);
  return { sourceRevision, testingStatus: 'NotRun', cleanupStatus: 'Passed', runtimeReady: false,
    runtimeReport: { sourceRevision, cycleId, attempt: { status: cleanupOnlyStatus }, cleanup,
      ...(preparationId ? { executionPreparationId: preparationId } : {}),
      ...(peersDigest ? { peerCleanupDigest: peersDigest } : {}) },
    section: [
      '## Runtime validation',
      '',
      '**Runtime testing: Not run** - Cleanup recovery did not record a runtime execution.',
      '',
      `**Runtime cleanup: Passed** - ${reason || 'The test owner verified removal of all outstanding test-owned resources for this member.'}`,
      ...peerCleanupSummary(peers),
      '',
      '**Diagnostic only:** this cleanup recovery cannot be published as a runtime draft report.',
    ].join('\n') };
}

export async function recordRuntimeDraftReport(store, input) {
  object(input, ['workItemId', 'sessionId', 'repositoryId', 'attempt', 'cleanup'],
    ['workItemId', 'repositoryId']);
  const { workItemId, sessionId, repositoryId, attempt, cleanup } = input;
  if (attempt === undefined && cleanup === undefined) {
    const { records, metadata } = await store.load(workItemId);
    requireThat(metadata.members.some(member => member.repositoryId === repositoryId),
      'BINDING', 'Runtime report recovery requires a bound repository');
    return runtimeReportReference(latestRuntimeDraftReport(records, repositoryId)?.runtimeReport ?? null);
  }
  const cleanupOnly = attempt === undefined;
  const cleanupReason = cleanupOnly ? cleanupOnlyReason(cleanup) : undefined;
  if (!cleanupOnly) draftReasons(attempt, cleanup);
  const preparing = attempt?.status === 'Preparing';
  const { automaticReviewMode, openSpecificationReview, readDocReviewSession, validateAutomaticCandidateInputs,
    withSessionStartupLock } = await import('./doc-review.mjs');
  const { committedSourceSnapshot } = await import('./validation.mjs');
  const persist = () => store.transaction(workItemId, async tx => {
    const records = tx.all();
    const cycle = currentCycle(records, tx.checkpoint);
    const member = tx.metadata.members.find(candidate => candidate.repositoryId === repositoryId);
    requireThat(member, 'BINDING', 'Runtime draft report requires the bound publication repository');
    const { head: sourceRevision } = await validateBinding(member);
    const previous = latestRuntimeDraftReport(records, repositoryId);
    const outstanding = unresolvedCleanup(previous?.runtimeReport);
    if (cleanupOnly) {
      const replay = previous?.runtimeReport.attempt.status === cleanupOnlyStatus &&
        digest(previous.runtimeReport.cleanup) === digest(cleanup);
      requireThat(replay || cleanup.resolves === outstanding?.reportId, 'STALE',
        'Cleanup recovery must resolve the current unresolved report in the originating member');
      const peers = otherMemberRuntimeCleanup(records, workItemId, repositoryId);
      const rendered = renderRuntimeCleanupRecovery(previous, cleanup, cleanupReason, peers);
      if (replay && previous.section === rendered.section &&
          previous.runtimeReport.peerCleanupDigest === rendered.runtimeReport.peerCleanupDigest)
        return runtimeDraftResult(store, tx, repositoryId, rendered, previous.runtimeReport);
      return persistRuntimeDraftReport(store, tx, workItemId, repositoryId, previous, rendered);
    }
    requireThat(previous?.runtimeReport.attempt.status !== 'Preparing' || cleanup.settles !== undefined,
      'EVIDENCE', 'Record the pending runtime preparation teardown outcome with cleanup.settles before replacing it');
    const settling = cleanup.settles !== undefined;
    const replaySettlement = settling && previous?.runtimeReport.cleanup.settles === cleanup.settles &&
      digest(previous.runtimeReport.attempt) === digest(attempt) &&
      digest(previous.runtimeReport.cleanup) === digest(cleanup);
    let preparation;
    if (settling) {
      requireThat(replaySettlement || (cleanup.settles === previous?.id &&
        previous.runtimeReport.attempt.status === 'Preparing'), 'STALE',
      'Cleanup settlement must reference the latest runtime preparation for this member');
      preparation = replaySettlement ? await readRuntimePreparation(store, previous) : previous;
      requireThat(preparation, 'EVIDENCE', 'The settled runtime preparation is missing or inconsistent');
    }
    const session = sessionId ? await readDocReviewSession(store, sessionId) : null;
    const automatic = cycle?.automaticReview && automaticReviewMode(records, tx.checkpoint, cycle, session);
    requireThat(settling || automatic, 'PROVENANCE',
      'Runtime draft reporting requires the current automatic validation cycle');
    const preparationCurrent = !settling || (automatic &&
      sameCandidateRevision(cycle, repositoryId, preparation.sourceRevision, sourceRevision) &&
      preparation.cycleId === cycle.id && runtimeDraftReviewMatches(preparation,
        qualifyingRuntimeReview(cycle, records, store.clock)) &&
      (!replaySettlement || settlementMatchesPreparation(previous, preparation, cycle)));
    const source = cycle?.sources.find(candidate => candidate.repositoryId === repositoryId);
    const committedCandidate = preparationCurrent && source?.revision === sourceRevision &&
      (await committedSourceSnapshot(member, tx.manifest, sourceRevision)).contentDigest === source.contentDigest;
    requireThat(settling || committedCandidate, 'STALE',
      'Runtime draft reporting requires the exact committed validation candidate');
    const candidateCurrent = committedCandidate && await validateAutomaticCandidateInputs(store, tx, cycle);
    requireThat(!preparing || (candidateCurrent && qualifyingRuntimeReview(cycle, records, store.clock)),
      'EVIDENCE', 'Prepare runtime setup only after the current qualifying candidate Review');
    const headUnchanged = (await validateBinding(member)).head === sourceRevision;
    requireThat(settling || headUnchanged, 'STALE', 'Publication source changed while preparing the runtime draft report');
    const review = qualifyingRuntimeReview(cycle, records, store.clock);
    let executionPreparation = preparation;
    if (!settling && !preparing && previous?.cycleId === cycle?.id &&
        executionPreparationId(previous?.runtimeReport)) {
      const inherited = await readRuntimePreparation(store, previous);
      requireThat(inherited, 'EVIDENCE', 'The originating runtime preparation is missing or inconsistent');
      // A diagnostic at another revision in the same cycle must not erase the original Review's execution floor.
      if (inherited.cycleId === cycle.id && (!review ||
          (sameCandidateRevision(cycle, repositoryId, inherited.sourceRevision, sourceRevision) && runtimeDraftReviewMatches(inherited, review)))) {
        executionPreparation = inherited;
      }
    }
    const openReview = await openSpecificationReview(store, workItemId);
    const render = (priorCleanup, cleanupRef, current = candidateCurrent && headUnchanged) => renderRuntimeDraftReport(cycle, records, {
      repositoryId, sourceRevision: preparationCurrent ? sourceRevision : preparation.sourceRevision,
      candidateCurrent: current, attempt, cleanup, priorCleanup, cleanupRef, openReview,
      stalePreparation: current ? undefined : preparation, preparation: executionPreparation,
    }, store.clock);
    let rendered;
    if (previous && !preparing) {
      const { peerCleanupDigest: previousPeers, ...previousLocal } = previous.runtimeReport;
      const retry = render(previousLocal.priorCleanup, previousLocal.cleanupRef);
      const { peerCleanupDigest: currentPeers, ...retryLocal } = retry.runtimeReport;
      if (digest(previousLocal) === digest({ ...retryLocal, id: previous.id })) {
        if ((previous.section === retry.section && previousPeers === currentPeers) ||
            (replaySettlement && !retry.runtimeReport.reviewId))
          return runtimeDraftResult(store, tx, repositoryId, retry, previous.runtimeReport);
        // A description refresh isn't a new local failure or cleanup attestation.
        rendered = cleanupVerified(cleanup) ? retry : render(previousLocal.priorCleanup, outstanding.reportId);
      } else if (replaySettlement && !(candidateCurrent && previousLocal.sourceRevision !== sourceRevision &&
          digest(previousLocal) === digest({ ...retryLocal, id: previous.id, sourceRevision: previousLocal.sourceRevision }))) {
        // A replay may report lost applicability, but cannot replace a terminal result with new credit.
        return runtimeDraftResult(store, tx, repositoryId,
          render(previousLocal.priorCleanup, previousLocal.cleanupRef, false), previous.runtimeReport);
      } else if (replaySettlement) {
        // Only the commit is new, and it holds the same candidate: the report names it now.
        rendered = retry;
      }
    }
    if (!rendered) {
      // Check links under the same lock as supersession. Exact local replays above need no new attestation.
      if (settling) {
        rendered = render(preparation.runtimeReport.priorCleanup);
      } else {
        if (cleanup.resolves !== undefined) requireThat(cleanup.resolves === outstanding?.reportId, 'STALE',
          'Cleanup resolution must reference the latest unresolved cleanup report and cover all outstanding cleanup');
        rendered = render(cleanup.resolves === undefined ? outstanding : undefined);
      }
    }
    return persistRuntimeDraftReport(store, tx, workItemId, repositoryId, previous, rendered);
  }, { skipUnchanged: true });
  return sessionId ? withSessionStartupLock(store, sessionId, persist) : persist();
}
