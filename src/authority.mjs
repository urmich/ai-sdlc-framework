import { PHASES, choice, digest, id, object, requireThat, strings, text, timestamp } from './core.mjs';
import { currentDeployment, hasCurrentExecutionProof, operationMatchesCurrentSource,
  publicationDestination } from './current-evidence.mjs';
import { cycleTests } from './validation-catalog.mjs';
import { HOSTS } from './hosts.mjs';
import { executionSourceEligible, retainedExecutionProofEligible, lookupOperation, observationAfterReset,
  reduceTestHistory, testHistory } from './validation-evidence.mjs';

export const KINDS = ['approval', 'stage-completion', 'override', 'out-of-scope-execution',
  'out-of-scope-documentation', 'scope-inclusion', 'pr-publication', 'dev-authorization',
  'review-result', 'staging-promotion', 'staging-result', 'revocation', 'permission', 'work-completion'];
// Every rule that a check looks up when it searches for an override.
export const OVERRIDE_RULES = Object.freeze([
  'active-work', 'adopted-history', 'allowed-stages', 'artifact-provenance', 'artifact-role', 'auto-merge',
  'candidate-identity', 'candidate-review', 'checkpoint', 'configuration-prod-policy', 'configured-target',
  'coverage-depth', 'cycle-assurance', 'deployment-before-test', 'dev-authorization', 'dev-completion',
  'dev-validation', 'early-draft-documents', 'environment-resolution', 'event-sequence', 'force-push',
  'history-authority', 'local-validation', 'merge', 'monitor-capability', 'orientation',
  'out-of-scope-documentation', 'out-of-scope-execution', 'phase', 'policy-bypass', 'pr-candidate-provenance',
  'pr-publication', 'pr-readiness', 'prod-execution', 'prod-pr-readiness', 'protect-existing-changes', 'push',
  'record-budgets', 'remote-ref-delete', 'repository-workflow', 'requirement-ids', 'review-completion',
  'review-findings', 'stage-evidence', 'staging-authorization', 'staging-completion', 'staging-execution-contract',
  'staging-user-handoff', 'state-schema', 'supported-operation', 'test-ids', 'test-owner', 'test-specification',
  'test-specification-identity', 'test-target', 'uncertain-retry', 'unit-first', 'validation-cycle',
]);
// These end with an ID, for example `status:T-01`.
export const OVERRIDE_RULE_FAMILIES = Object.freeze(['artifact', 'audit', 'conflict', 'coverage', 'document-ids', 'dod',
  'evidence', 'implementation', 'mode', 'operation', 'provenance', 'reference', 'status', 'test']);
function requireOverrideRules({ rules, transition }) {
  const unknown = rules.filter(rule => !OVERRIDE_RULES.includes(rule) &&
    !OVERRIDE_RULE_FAMILIES.some(family => rule.startsWith(`${family}:`) && rule.length > family.length + 1));
  requireThat(unknown.length === 0, 'INPUT',
    `An override of ${unknown.join(', ')} would have no effect, because no check asks for it. ${transition ?
      'To leave out or return to a stage, use the rule "phase"' : `Use one of: ${OVERRIDE_RULES.join(', ')}; or, with an ID after the colon: ${
        OVERRIDE_RULE_FAMILIES.map(family => `${family}:`).join(', ')}`}`);
  requireThat(!transition || rules.includes('phase'), 'INPUT',
    'An override with a transition needs the rule "phase". Without it the next stage has no authority');
}
/** Whether the decision permits a push or a pull request, which only an observed hosted repository can back. */
export const isPublicationDecision = (kind, effect) =>
  kind === 'pr-publication' || (kind === 'permission' && effect?.grant === 'push');
export function requireObservedRepository(kind, effect, records) {
  requireThat(!isPublicationDecision(kind, effect) || records.some(record => record.type === 'repository-observation'), 'ADAPTER',
    `This permission for a ${kind === 'permission' ? 'push' : 'pull request'} cannot be recorded, and other fields do not change that: ` +
    'no trusted hosting-service adapter has observed the hosted repository. Do not try again. The message of the user is the permission. ' +
    'Do exactly what it allows, and tell the user that the framework has no record of it');
}
const missingFields = (effect, fields) => fields.filter(field => effect[field] === undefined).join(', ');
// A new decision names the `host` that made it. A stored one can come from any.
export function validateEffect(kind, effect, { strict = false, host } = {}) {
  choice(kind, KINDS, 'decision kind');
  object(effect, ['transition', 'completedStage', 'cycleId', 'candidateDigest', 'testSpecDigest', 'target',
    'configDigest', 'deploymentId', 'artifactId', 'outcome', 'rules', 'scope', 'lifetime', 'grant', 'repositoryId',
    'sourceRef', 'targetRef', 'draft', 'itemId', 'revokes', 'lifecycleStatus', 'reason', 'confirmation', 'host', 'testIds',
    'owner', 'status', 'evidenceRef', 'summary', 'blockingFindings', 'remoteUrlDigest', 'sourceRevision', 'force', 'delete',
    'localRepositoryPath', 'remoteRepositoryURL', 'sourceRepositoryURL',
    'publicationAction', 'prId', 'descriptionDigest', 'coverageDigest',
    'previousDescriptionDigest', 'descriptionVersion']);
  const cycleFields = ['cycleId', 'candidateDigest', 'testSpecDigest', 'configDigest', 'target'];
  const kindFields = {
    approval: ['transition'],
    'stage-completion': [...cycleFields, 'completedStage', 'deploymentId'],
    override: ['rules', 'transition'],
    'out-of-scope-execution': ['itemId'],
    'out-of-scope-documentation': ['itemId'],
    'scope-inclusion': ['itemId'],
    'pr-publication': ['repositoryId', 'sourceRef', 'targetRef', 'draft',
      'localRepositoryPath', 'remoteRepositoryURL', 'sourceRepositoryURL', 'target',
      'publicationAction', 'sourceRevision', 'prId', 'descriptionDigest',
      'coverageDigest', 'previousDescriptionDigest', 'descriptionVersion'],
    'dev-authorization': [...cycleFields, 'completedStage'],
    'review-result': ['cycleId', 'candidateDigest', 'testSpecDigest', 'configDigest', 'status', 'evidenceRef', 'summary', 'blockingFindings', 'completedStage'],
    'staging-promotion': [...cycleFields, 'completedStage', 'deploymentId'],
    'staging-result': [...cycleFields, 'deploymentId', 'artifactId',
      'testIds', 'outcome', 'owner', 'host', 'evidenceRef'],
    revocation: ['revokes'],
    permission: ['grant', 'target', 'remoteUrlDigest', 'sourceRef', 'targetRef', 'sourceRevision', 'force', 'delete',
      'localRepositoryPath', 'remoteRepositoryURL'],
    'work-completion': ['lifecycleStatus'],
  };
  object(effect, [...kindFields[kind], 'scope', 'lifetime', 'reason']);
  if (effect.completedStage) {
    choice(effect.completedStage, ['local', 'review', 'DEV', 'STAGING'], 'completed stage');
    if (kind === 'dev-authorization') requireThat(['local', 'review'].includes(effect.completedStage), 'INPUT', 'DEV authorization can only combine local or Review completion');
    if (kind === 'staging-promotion') requireThat(effect.completedStage === 'DEV', 'INPUT', 'STAGING promotion can only combine DEV completion');
  }
  if (effect.transition) {
    object(effect.transition, ['from', 'to'], ['from', 'to']);
    choice(effect.transition.from, PHASES, 'source phase');
    choice(effect.transition.to, PHASES, 'destination phase');
    requireThat(kind === 'approval' || kind === 'override', 'AUTHORITY', 'Only approval or explicit override may advance phases');
    if (kind === 'approval') requireThat(PHASES.indexOf(effect.transition.to) === PHASES.indexOf(effect.transition.from) + 1, 'TRANSITION', 'Approval advances exactly one phase');
  }
  if (kind === 'approval') requireThat(effect.transition, 'INPUT', 'Approval requires a transition');
  if (effect.rules) strings(effect.rules, 'rule identifiers', 30);
  if (kind === 'override') {
    requireThat(effect.rules?.length && effect.reason, 'INPUT', 'Override requires identified rules and consequence/reason');
    if (strict) requireOverrideRules(effect);
  }
  if (effect.reason) text(effect.reason, 'reason', 600);
  if (effect.scope) {
    object(effect.scope, ['repositoryIds', 'paths', 'actions', 'itemId',
      'operationId', 'environment', 'target', 'owner', 'host']);
    for (const key of ['repositoryIds', 'paths', 'actions']) if (effect.scope[key]) strings(effect.scope[key], key, 30);
    for (const key of ['owner', 'host']) {
      if (effect.scope[key]) text(effect.scope[key], `scope ${key}`);
    }
  }
  if (kind === 'override' &&
      effect.rules?.includes('staging-execution-contract')) {
    requireThat(effect.scope?.environment === 'STAGING' &&
      effect.scope.owner && effect.scope.host &&
      effect.scope.target &&
      effect.scope.repositoryIds?.length === 1 &&
      effect.scope.actions?.length > 0 &&
      effect.lifetime?.kind === 'cycle',
    'INPUT',
    'STAGING execution fallback requires cycle lifetime, environment, owner, host, target, one repository and action scope');
    choice(effect.scope.owner, ['user', 'agent', 'provider',
      'external-system'], 'STAGING fallback owner');
  }
  if (effect.lifetime) {
    object(effect.lifetime, ['kind', 'expiresAt', 'cycleId'], ['kind']);
    choice(effect.lifetime.kind, ['work-item', 'cycle', 'once', 'until'], 'lifetime');
    if (effect.lifetime.kind === 'until') timestamp(effect.lifetime.expiresAt);
    if (effect.lifetime.kind === 'cycle') id(effect.lifetime.cycleId);
  }
  if (kind === 'revocation') strings(effect.revokes, 'revoked events', 30);
  if (['out-of-scope-execution', 'out-of-scope-documentation', 'scope-inclusion'].includes(kind)) id(effect.itemId, 'scope item');
  if (kind === 'pr-publication') {
    const missing = strict && missingFields(effect, ['repositoryId', 'sourceRef', 'targetRef', 'draft', 'target',
      'localRepositoryPath', 'remoteRepositoryURL', 'sourceRepositoryURL']);
    requireThat(!missing, 'INPUT', `PR publication consent also needs ${missing}. The target is the name of the Git remote`);
    for (const field of ['repositoryId', 'sourceRef', 'targetRef']) text(effect[field], field);
    requireThat(typeof effect.draft === 'boolean', 'INPUT', 'PR authority must identify draft or ready intent');
    for (const field of ['target', 'localRepositoryPath', 'remoteRepositoryURL',
      'sourceRepositoryURL']) if (effect[field] !== undefined) text(effect[field], field, 4096);
    if (['publicationAction', 'sourceRevision', 'prId', 'descriptionDigest',
      'coverageDigest', 'previousDescriptionDigest', 'descriptionVersion']
      .some(field => effect[field] !== undefined)) {
      choice(effect.publicationAction, ['pr-create', 'pr-update'], 'description publication action');
      requireThat(typeof effect.sourceRevision === 'string' &&
        /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(effect.sourceRevision),
      'INPUT', 'Description consent requires the full source revision');
      for (const field of ['descriptionDigest', 'coverageDigest']) requireThat(
        typeof effect[field] === 'string' && /^[a-f0-9]{64}$/u.test(effect[field]),
      'INPUT', `Description consent requires ${field}`);
      requireThat(effect.scope?.actions?.length === 1 &&
        effect.scope.actions[0] === effect.publicationAction, 'INPUT',
      'Description consent must separately scope PR creation or update');
      if (effect.publicationAction === 'pr-update') {
        text(effect.prId, 'PR ID');
        text(effect.descriptionVersion, 'current PR description version', 200);
        requireThat(typeof effect.previousDescriptionDigest === 'string' &&
          /^[a-f0-9]{64}$/u.test(effect.previousDescriptionDigest), 'INPUT',
        'Description update consent requires the previous body digest');
      } else requireThat(effect.prId === undefined &&
        effect.previousDescriptionDigest === undefined &&
        effect.descriptionVersion === undefined, 'INPUT',
      'PR creation consent cannot identify an existing description');
    }
  }
  if (kind === 'permission') {
    choice(effect.grant, ['push', 'merge', 'auto-merge', 'policy-bypass', 'prod-execution', 'artifact-location'], 'permission');
    if (effect.grant === 'push') {
      const required = effect.delete === true ?
        ['target', 'remoteUrlDigest', 'targetRef', 'force', 'delete', 'localRepositoryPath', 'remoteRepositoryURL'] :
        ['target', 'remoteUrlDigest', 'sourceRef', 'targetRef', 'sourceRevision', 'force', 'delete',
          'localRepositoryPath', 'remoteRepositoryURL'];
      const missing = strict && missingFields(effect, required);
      requireThat(!missing, 'INPUT', `Push permission also needs ${missing}. The target is the name of the Git remote, and ` +
        'remoteUrlDigest the SHA-256 of the JSON list of its push URLs');
      for (const field of ['target', 'remoteUrlDigest', 'sourceRef', 'targetRef']) if (effect[field] !== undefined) text(effect[field], field);
      for (const field of ['localRepositoryPath', 'remoteRepositoryURL']) if (effect[field] !== undefined) text(effect[field], field, 4096);
      if (effect.remoteUrlDigest !== undefined) requireThat(/^[a-f0-9]{64}$/u.test(effect.remoteUrlDigest), 'INPUT', 'Push permission remote URL digest is invalid');
      for (const field of ['sourceRef', 'targetRef']) if (effect[field] !== undefined) requireThat(effect[field].startsWith('refs/heads/'), 'INPUT', 'Push permission refs must be branch refs');
      if (effect.sourceRevision) requireThat(/^[a-f0-9]{40,64}$/u.test(effect.sourceRevision), 'INPUT', 'Push permission source revision is invalid');
      for (const field of ['force', 'delete']) if (effect[field] !== undefined) requireThat(typeof effect[field] === 'boolean', 'INPUT', `Push permission ${field} must be boolean`);
    }
  }
  if (kind === 'review-result') {
    choice(effect.status, ['Passed', 'ChangesRequired', 'Blocked'], 'review outcome');
    text(effect.evidenceRef, 'review evidence reference');
    requireThat((host ? [host] : Object.values(HOSTS)).some(({ reviewReference }) =>
      effect.evidenceRef.startsWith(reviewReference) && /^(?:$|[:/])/u.test(effect.evidenceRef.slice(reviewReference.length))),
    'PROVENANCE', `Review evidence must reference the built-in review${host ? `: ${host.reviewReference}` : ''}`);
    text(effect.summary, 'review summary', 600);
    strings(effect.blockingFindings, 'blocking review findings', 20);
    requireThat(effect.status !== 'Passed' || (effect.blockingFindings.length === 0 && effect.completedStage === 'review'),
      'EVIDENCE', 'A passed review needs no blocking findings and must complete the Review stage');
    requireThat(effect.status !== 'ChangesRequired' || effect.blockingFindings.length > 0,
      'EVIDENCE', 'ChangesRequired must identify at least one blocking finding');
    requireThat(effect.status === 'Passed' || effect.completedStage === undefined,
      'EVIDENCE', 'Only a passed review can complete the Review stage');
  }
  if (kind === 'staging-result') {
    strings(effect.testIds, 'STAGING test IDs');
    requireThat(effect.testIds.length > 0, 'INPUT', 'STAGING result must identify at least one planned test');
    choice(effect.outcome, ['Passed', 'Failed', 'NotRun'], 'STAGING outcome');
    choice(effect.owner, ['user', 'agent', 'provider', 'external-system'],
      'STAGING execution owner');
    text(effect.host, 'STAGING execution host');
    text(effect.evidenceRef, 'STAGING result evidence');
  }
  if (kind === 'work-completion') choice(effect.lifecycleStatus, ['active', 'paused', 'completed'], 'lifecycle status');
  return effect;
}
export function activeEvents(records, { cycleId, clock = Date } = {}) {
  const events = records.filter(record => record.type === 'event');
  const revoked = new Set(events.flatMap(event => event.effect.revokes ?? []));
  return events.filter(event => {
    if (revoked.has(event.id)) return false;
    const lifetime = event.effect.lifetime;
    if (lifetime?.kind === 'until' && Date.parse(lifetime.expiresAt) <= clock.now()) return false;
    if (lifetime?.kind === 'cycle' && lifetime.cycleId !== cycleId) return false;
    return true;
  });
}
export function matchesScope(event, action, records = []) {
  const scope = event.effect.scope ?? {};
  if (event.kind === 'pr-publication') {
    const fields = ['target', 'localRepositoryPath', 'remoteRepositoryURL',
      'sourceRepositoryURL'];
    if (!fields.every(field => event.effect[field] !== undefined)) return false;
    if (action.class === 'push' &&
        digest([action.remoteRepositoryURL]) !== action.remoteUrlDigest) return false;
    if (!fields.every(field => event.effect[field] === action[field]) ||
        !publicationDestination(records, action,
          { push: action.class === 'push' })) return false;
    const descriptionFields = ['descriptionDigest', 'coverageDigest',
      'previousDescriptionDigest', 'descriptionVersion'];
    if (descriptionFields.some(field => action[field] !== undefined ||
      event.effect[field] !== undefined)) {
      if (event.effect.publicationAction !== action.class ||
          ['sourceRevision', 'prId', ...descriptionFields].some(field =>
            event.effect[field] !== action[field])) return false;
    }
  }
  for (const key of ['itemId', 'operationId', 'environment', 'target',
    'owner', 'host']) {
    if (scope[key] && scope[key] !== action[key]) return false;
  }
  if (scope.repositoryIds && !scope.repositoryIds.includes(action.repositoryId)) return false;
  if (scope.actions && !scope.actions.includes(action.class)) return false;
  if (scope.paths && (!action.paths?.length || !action.paths.every(file => scope.paths.includes(file)))) return false;
  if (event.effect.lifetime?.kind === 'once') {
    if (!action.operationId) return false;
    const reservation = records.find(record => record.type === 'reservation' && record.eventId === event.id);
    if (reservation && reservation.operationId !== action.operationId) return false;
  }
  return true;
}
export function findAuthority(records, kind, action, context = {}) {
  return activeEvents(records, context).find(event => event.kind === kind && matchesScope(event, action, records));
}
export function applicableOverride(records, rule, action, context = {}) {
  return activeEvents(records, context).find(event => event.kind === 'override' && event.effect.rules?.includes(rule) && matchesScope(event, action, records));
}
export function permissionMatches(event, grant, action, records = []) {
  if (event.kind !== 'permission' || event.effect.grant !== grant ||
    (event.effect.target && event.effect.target !== action.target) ||
    !matchesScope(event, action, records)) return false;
  if (grant !== 'push') return true;
  const required = event.effect.delete === true ?
    ['target', 'remoteUrlDigest', 'targetRef', 'force', 'delete', 'localRepositoryPath', 'remoteRepositoryURL'] :
    ['target', 'remoteUrlDigest', 'sourceRef', 'targetRef', 'sourceRevision', 'force', 'delete',
      'localRepositoryPath', 'remoteRepositoryURL'];
  if (!required.every(field => event.effect[field] !== undefined)) return false;
  if (!action.localRepositoryPath || !action.remoteRepositoryURL ||
      digest([action.remoteRepositoryURL]) !== action.remoteUrlDigest) return false;
  return publicationDestination(records, action, { push: true }) &&
    ['localRepositoryPath', 'remoteRepositoryURL', 'remoteUrlDigest', 'sourceRef',
      'targetRef', 'sourceRevision', 'force', 'delete'].every(field =>
      event.effect[field] === undefined || event.effect[field] === action[field]);
}
export function currentCycle(records, checkpoint) {
  return records.find(record => record.id === checkpoint.validationCycleRef && record.type === 'cycle') ?? null;
}
export function phaseAuthority(records, checkpoint, action = null, context = {}) {
  if (checkpoint.phase === 'requirements' && !records.some(record => record.type === 'event' && record.effect.transition)) {
    return { active: true, eventId: null };
  }
  const event = records.filter(record => record.type === 'event' && record.effect.transition)
    .sort((left, right) => right.sequence - left.sequence)[0];
  const delegatedVerified = !event?.delegatedDocReview ||
    context.delegatedProvenance?.[event.id] === 'verified';
  const transitionAuthority = event?.kind === 'approval' || (event?.kind === 'override' &&
    event.effect.rules?.includes('phase') && (!action || applicableOverride(records, 'phase', action, context)?.id === event.id));
  const active = event && delegatedVerified &&
    activeEvents(records, context).some(candidate => candidate.id === event.id) &&
    (!action || matchesScope(event, action, records)) && transitionAuthority;
  return {
    active: Boolean(active),
    eventId: event?.id ?? null,
    ...(event?.delegatedDocReview && !delegatedVerified ? {
      delegatedProvenance: context.delegatedProvenance?.[event.id] ?? 'unverified',
    } : {}),
  };
}
export function boundToCycle(effect, cycle) {
  return cycle && effect.cycleId === cycle.id && effect.candidateDigest === cycle.candidateDigest &&
    effect.testSpecDigest === cycle.testSpecDigest && effect.configDigest === cycle.configDigest;
}
export function isCycleBoundEvent(event) {
  return ['stage-completion', 'dev-authorization', 'review-result',
    'staging-promotion', 'staging-result'].includes(event.kind);
}
export function eventAppliesToCycle(event, cycle) {
  return !isCycleBoundEvent(event) || boundToCycle(event.effect, cycle);
}
function latestResultEvent(events, records, cycle, testId) {
  const selected = reduceTestHistory(events.filter(event =>
    event.effect.testIds?.includes(testId)).map(event => ({
    id: event.id, eventId: event.id, testId, sequence: event.sequence,
    observedAt: event.occurredAt, status: event.effect.outcome,
  })), { eligible: evidence => observationAfterReset(cycle, records, evidence) });
  return selected ? events.find(event => event.id === selected.id) : null;
}
export function currentStagingResultEventIds(records, cycle, clock = Date) {
  const deployment = records.find(record => record.id === cycle?.deployments.STAGING);
  if (!currentDeployment(cycle, records, deployment, 'STAGING')) return new Set();
  const candidates = records.filter(event => event.type === 'event' &&
    event.kind === 'staging-result' && boundToCycle(event.effect, cycle) &&
    event.effect.deploymentId === deployment.id && event.effect.artifactId === deployment.artifactId);
  const activeIds = new Set(activeEvents(records, {
    cycleId: cycle.id,
    clock,
  }).map(event => event.id));
  const result = new Set();
  for (const test of cycleTests(cycle).filter(item => testCheckpoint(item) === 'STAGING')) {
    const latest = latestResultEvent(candidates, records, cycle, test.id);
    if (latest && activeIds.has(latest.id)) result.add(latest.id);
  }
  return result;
}
export function latestStagingResultEvent(records, cycle, testId, clock = Date) {
  const deployment = records.find(record => record.id === cycle?.deployments.STAGING);
  if (!currentDeployment(cycle, records, deployment, 'STAGING')) return null;
  const candidates = records.filter(event => event.type === 'event' &&
    event.kind === 'staging-result' && boundToCycle(event.effect, cycle) &&
    event.effect.deploymentId === deployment.id && event.effect.artifactId === deployment.artifactId &&
    event.effect.testIds?.includes(testId));
  const latest = latestResultEvent(candidates, records, cycle, testId);
  if (!latest) return null;
  return activeEvents(records, {
    cycleId: cycle.id,
    clock,
  }).some(event => event.id === latest.id) ? latest : null;
}
export function testCheckpoint(test) {
  if (test.checkpoint) return test.checkpoint;
  if (test.environment === 'DEV') return 'DEV';
  if (test.environment === 'STAGING') return 'STAGING';
  return test.level === 'review' ? 'review' : 'pre-review';
}
export function isInteractiveReviewTest(test) {
  return testCheckpoint(test) === 'review' && /(?:^|[\s/])\/(?:code-)?review(?:$|[\s/:])/u.test(test.implementation);
}
function unexpiredTestEvidence(evidence, clock) {
  if (evidence?.sourceObservedAt !== undefined &&
      (!Number.isFinite(Date.parse(evidence.sourceObservedAt)) ||
        Date.parse(evidence.sourceObservedAt) > clock.now())) return null;
  if (evidence?.sourceExpiresAt !== undefined && evidence.sourceExpiresAt !== null &&
      (!Number.isFinite(Date.parse(evidence.sourceExpiresAt)) ||
        Date.parse(evidence.sourceExpiresAt) < clock.now())) return null;
  return evidence;
}
export function currentTestEvidence(cycle, records, test, clock = Date) {
  if (assurancePending(cycle, records)) return null;
  if (cycle?.invalidatedEnvironments?.includes(test.environment)) return null;
  if (records.some(record => record.type === 'operation' &&
      record.class === 'test' && record.cycleId === cycle?.id &&
      record.action?.testId === test.id &&
      operationMatchesCurrentSource(cycle, record) &&
      ['dispatching', 'submitted', 'running', 'uncertain']
        .includes(record.status))) return null;
  const history = testHistory(cycle, records, test.id);
  const provenance = result => result.operationId ? `operation:${result.operationId}` :
    result.eventId ? `event:${result.eventId}` : null;
  const normalized = result => Boolean(result.retainedPayloadRef &&
    result.executionProducerKey && result.sourceObservedAt !== undefined);
  const normalizedCompanions = new Set(history.filter(normalized).map(provenance).filter(Boolean));
  const currentProvenance = result => normalized(result) ||
    !normalizedCompanions.has(provenance(result));
  const retainedProof = result => test.mode !== 'automated' || result.status === 'NotRun' ||
    retainedExecutionProofEligible(result);
  const evidence = reduceTestHistory(history, {
    sourceTime: result => result.sourceObservedAt ?? (result.operationId ?
      lookupOperation(records, result.operationId)?.updatedAt ?? result.observedAt :
      result.eventId ? records.find(record => record.id === result.eventId)?.occurredAt ?? result.observedAt :
        result.observedAt),
    eligible: result => currentProvenance(result) && retainedProof(result) && result.cycleId === cycle.id &&
      result.candidateDigest === cycle.candidateDigest &&
      result.testSpecDigest === cycle.testSpecDigest &&
      !(result.status === 'NotRun' && ['dispatching', 'submitted', 'running'].includes(result.operationState) &&
        ['succeeded', 'failed', 'cancelled'].includes(lookupOperation(records, result.operationId)?.status)) &&
      executionSourceEligible(cycle, result) && observationAfterReset(cycle, records, result),
  });
  if (isInteractiveReviewTest(test)) {
    const review = activeEvents(records, { cycleId: cycle?.id, clock }).find(record =>
      record.id === cycle?.reviewRef && record.kind === 'review-result' && boundToCycle(record.effect, cycle));
    if (!review) return null;
    if (review.effect.status === 'Blocked') return null;
    return { type: 'test-evidence', id: `derived-${review.id}-${test.id}`, workItemId: review.workItemId,
      cycleId: cycle.id, testId: test.id, candidateDigest: cycle.candidateDigest,
      testSpecDigest: cycle.testSpecDigest, environment: 'local', implementation: test.implementation,
      status: review.effect.status === 'Passed' ? 'Passed' : 'Failed',
      evidenceRef: review.effect.evidenceRef, expectedMet: review.effect.status === 'Passed',
      owner: 'user', host: test.location, eventId: review.id, observedAt: review.occurredAt,
      activity: 'complete' };
  }
  if (test.environment === 'STAGING') {
    const deployment = records.find(record =>
      record.id === cycle?.deployments.STAGING &&
      record.type === 'operation' && record.status === 'succeeded');
    if (!currentDeployment(cycle, records, deployment, 'STAGING')) return null;
    const observations = [];
    for (const candidate of history.filter(record =>
      currentProvenance(record) && retainedProof(record) && record.type === 'test-evidence' &&
      record.testId === test.id &&
      record.cycleId === cycle.id &&
      record.candidateDigest === cycle.candidateDigest &&
      record.testSpecDigest === cycle.testSpecDigest &&
      record.deploymentId === deployment.id &&
      record.artifactId === deployment.artifactId &&
      record.environment === 'STAGING' && executionSourceEligible(cycle, record) &&
      observationAfterReset(cycle, records, record))) {
      if (candidate.operationId) {
        const operation = lookupOperation(records, candidate.operationId);
        const matching = operation &&
          ['succeeded', 'failed', 'cancelled'].includes(operation.status) &&
          operation.class === 'test' &&
          operation.cycleId === cycle.id &&
          operation.candidateDigest === cycle.candidateDigest &&
          operation.action?.testId === test.id &&
          operation.action.environment === 'STAGING' &&
          operation.action.configDigest === cycle.configDigest &&
          hasCurrentExecutionProof(operation, records) &&
          operation.resultProof?.status === operation.status &&
          operation.resultProof.dispatchId === operation.id &&
          operation.resultProof.intendedOutcomeDigest === operation.intendedOutcome?.digest &&
          operation.action.deploymentId === deployment.id &&
          operation.action.artifactId === deployment.artifactId &&
          operation.action.target === deployment.target &&
          operation.target === deployment.target &&
          operation.action.owner === candidate.owner &&
          operation.action.host === candidate.host &&
          (candidate.status === 'Passed' ?
            operation.status === 'succeeded' &&
              operation.expectedMet === true :
            candidate.status === 'Failed' ?
              (operation.status === 'failed' ||
                operation.expectedMet === false) :
              candidate.status === 'NotRun' &&
                operation.status === 'cancelled');
        if (!matching || !Number.isFinite(Date.parse(operation.updatedAt))) {
          continue;
        }
        observations.push({
          evidence: candidate,
          observedAt: candidate.sourceObservedAt ?? operation.updatedAt,
        });
        continue;
      }
      if (candidate.eventId) {
        const event = activeEvents(records, {
          cycleId: cycle.id,
          clock,
        }).find(record => record.id === candidate.eventId &&
          record.kind === 'staging-result' &&
          boundToCycle(record.effect, cycle) &&
          record.effect.deploymentId === deployment.id &&
          record.effect.artifactId === deployment.artifactId &&
          record.effect.testIds?.includes(test.id) &&
          record.effect.outcome === candidate.status);
        if (event) observations.push({
          evidence: candidate,
          observedAt: candidate.sourceObservedAt ?? event.occurredAt,
        });
      }
    }
    for (const event of activeEvents(records, {
      cycleId: cycle.id,
      clock,
    }).filter(record => record.kind === 'staging-result' &&
      boundToCycle(record.effect, cycle) &&
      record.effect.deploymentId === deployment.id &&
      record.effect.artifactId === deployment.artifactId &&
      record.effect.testIds?.includes(test.id) &&
      ['Failed', 'NotRun'].includes(record.effect.outcome))) {
      observations.push({
        observedAt: event.occurredAt,
        evidence: {
          type: 'test-evidence',
          id: `derived-${event.id}-${test.id}`,
          workItemId: event.workItemId,
          cycleId: cycle.id,
          testId: test.id,
          candidateDigest: cycle.candidateDigest,
          testSpecDigest: cycle.testSpecDigest,
          environment: 'STAGING',
          implementation: test.implementation,
          deploymentId: deployment.id,
          artifactId: event.effect.artifactId,
          status: event.effect.outcome,
          evidenceRef: event.effect.evidenceRef ??
            `receipt:${event.sourceReceiptId}`,
          expectedMet: false,
          owner: event.effect.owner,
          host: event.effect.host,
          eventId: event.id,
          observedAt: event.occurredAt,
          activity: event.effect.outcome === 'Failed' ?
            'complete' : 'pending',
        },
      });
    }
    const allEvents = records.filter(record => record.type === 'event' &&
      record.kind === 'staging-result' &&
      boundToCycle(record.effect, cycle) &&
      record.effect.deploymentId === deployment.id &&
      record.effect.artifactId === deployment.artifactId &&
      record.effect.testIds?.includes(test.id));
    const latestAll = latestResultEvent(allEvents, records, cycle, test.id);
    const activeIds = new Set(activeEvents(records, {
      cycleId: cycle.id,
      clock,
    }).map(event => event.id));
    if (latestAll && !activeIds.has(latestAll.id)) {
      observations.push({
        observedAt: latestAll.occurredAt,
        evidence: {
          type: 'test-evidence',
          id: `derived-expired-${latestAll.id}-${test.id}`,
          workItemId: latestAll.workItemId,
          cycleId: cycle.id,
          testId: test.id,
          candidateDigest: cycle.candidateDigest,
          testSpecDigest: cycle.testSpecDigest,
          environment: 'STAGING',
          implementation: test.implementation,
          deploymentId: deployment.id,
          artifactId: deployment.artifactId,
          status: 'NotRun',
          evidenceRef: latestAll.effect.evidenceRef,
          expectedMet: false,
          owner: latestAll.effect.owner,
          host: latestAll.effect.host,
          eventId: latestAll.id,
          observedAt: latestAll.occurredAt,
          activity: 'pending',
        },
      });
    }
    return unexpiredTestEvidence(reduceTestHistory(observations.map(item =>
      ({ ...item.evidence, observedAt: item.observedAt })),
    { eligible: result => observationAfterReset(cycle, records, result) }), clock);
  }
  if (!evidence || evidence.cycleId !== cycle.id || evidence.candidateDigest !== cycle.candidateDigest ||
    evidence.testSpecDigest !== cycle.testSpecDigest) return null;
  if (evidence.environment !== test.environment ||
      evidence.owner !== test.owner ||
      evidence.host !== test.location) return null;
  if (test.environment !== 'local') {
    const deployment = records.find(record => record.id === cycle.deployments[test.environment]);
    if (!currentDeployment(cycle, records, deployment, test.environment) ||
        evidence.deploymentId !== deployment.id ||
        evidence.artifactId !== deployment.artifactId) return null;
    if (evidence.operationId) {
      const operation = lookupOperation(records, evidence.operationId);
      if (!operation || !hasCurrentExecutionProof(operation, records) ||
          operation.resultProof?.status !== operation.status ||
          operation.resultProof.dispatchId !== operation.id ||
          operation.resultProof.intendedOutcomeDigest !== operation.intendedOutcome?.digest ||
          operation.cycleId !== cycle.id || operation.candidateDigest !== cycle.candidateDigest ||
          operation.action?.configDigest !== cycle.configDigest ||
          operation.action?.deploymentId !== deployment.id ||
          operation.action?.artifactId !== deployment.artifactId ||
          operation.target !== deployment.target) return null;
    }
  }
  return unexpiredTestEvidence(evidence, clock);
}
export function stagePassed(cycle, records, environment, clock = Date) {
  if (cycle?.pendingPlanSync || assurancePending(cycle, records)) return false;
  if (cycle?.invalidatedEnvironments?.includes(environment)) return false;
  const checkpoint = environment === 'local' ? 'pre-review' : environment;
  const tests = cycleTests(cycle).filter(test => testCheckpoint(test) === checkpoint);
  return tests.length > 0 && tests.every(test => {
    const evidence = currentTestEvidence(cycle, records, test, clock);
    return evidence?.status === 'Passed';
  });
}
export function assurancePending(cycle, records) {
  return Boolean(cycle?.assuranceInvalidated ||
    records.some(record => record.type === 'assurance-marker' &&
      record.workItemId === cycle?.workItemId));
}
/** Whether both commits hold this candidate: the commits between them added only records. */
export function sameCandidateRevision(cycle, repositoryId, left, right) {
  if (left === right) return true;
  const revisions = [...cycle?.earlierRevisions?.[repositoryId] ?? [],
    cycle?.sources.find(source => source.repositoryId === repositoryId)?.revision];
  return [left, right].every(revision => typeof revision === 'string' && revisions.includes(revision));
}
export function candidateReviewIdentity(cycle, records, comparisonBasesDigest, clock = Date) {
  if (!cycle?.automaticReview || !cycle.reviewSpecDigest ||
      !/^[a-f0-9]{64}$/u.test(comparisonBasesDigest) ||
      !stagePassed(cycle, records, 'local', clock)) return null;
  return digest({
    cycleId: cycle.id, candidate: cycle.candidateDigest, specification: cycle.reviewSpecDigest,
    // A review stays valid while the commits after it add only records.
    sources: cycle.sources.map(source =>
      ({ ...source, revision: cycle.earlierRevisions?.[source.repositoryId]?.[0] ?? source.revision })), comparisonBasesDigest,
    tests: cycle.testSpecDigest, configuration: cycle.configDigest,
    localResults: cycleTests(cycle).filter(test => testCheckpoint(test) === 'pre-review')
      .map(test => [test.id, currentTestEvidence(cycle, records, test, clock)?.id]).sort(),
  });
}
export function latestCandidateReviewAttempt(cycle, records) {
  if (!cycle?.automaticReview) return null;
  return records.filter(record => record.type === 'doc-review' && record.scope === 'candidate' &&
    record.candidateCycleId === cycle.id && record.sequence >= (cycle.candidateReviewSequence ?? 0))
    .sort((left, right) => right.sequence - left.sequence)[0] ?? null;
}
const candidateReviewEvidence = new WeakMap();
export function bindCandidateReviewEvidence(records, evidence) {
  candidateReviewEvidence.set(records, evidence);
  return records;
}
export function candidateReviewObservation(review, records) {
  const proof = candidateReviewEvidence.get(records)?.proof;
  return proof && proof.reviewDigest === digest(review) ? proof.observed : null;
}
export function phaseGeneration(records, checkpoint) {
  return Math.max(0, ...records.filter(record =>
    record.type === 'event' && record.effect?.transition?.to === checkpoint.phase)
    .map(record => record.sequence));
}
export function currentAutomaticReview(cycle, records, clock = Date) {
  const latest = latestCandidateReviewAttempt(cycle, records);
  if (!latest || candidateReviewEvidence.get(records)?.phase !== 'coding' ||
      latest.phaseGeneration !== phaseGeneration(records, { phase: 'coding' })) return null;
  if (latest.state === 'finalized' &&
      (latest.status !== 'Blocked' || latest.observedReview === true || latest.terminalObservationDigest) &&
      !candidateReviewObservation(latest, records)) return null;
  const identity = candidateReviewIdentity(cycle, records, latest?.comparisonBasesDigest, clock);
  return identity && latest.candidateIdentity === identity ? latest : null;
}
/** The most full reviews that all three specifications together get in one work item. */
export const MAX_FULL_SPECIFICATION_REVIEWS = 3;
/** Whether a review passed that completes its stage. All three documents together need a full pass while one is left. */
export function isQualifyingReviewPass(review) {
  return review?.state === 'finalized' && review.status === 'Passed' && (review.scope !== 'final-3doc' ||
    review.passKind !== 'focused' || review.earlierFullReviews >= MAX_FULL_SPECIFICATION_REVIEWS);
}
export function reviewPassed(cycle, records, clock = Date) {
  if (cycle?.automaticReview) {
    const review = currentAutomaticReview(cycle, records, clock);
    return isQualifyingReviewPass(review) && review.observedReview === true && review.passKind !== undefined &&
      review.observedPassKind === review.passKind;
  }
  if (!stagePassed(cycle, records, 'local', clock)) return false;
  const review = activeEvents(records, { cycleId: cycle?.id, clock }).find(record =>
    record.id === cycle?.reviewRef && record.kind === 'review-result');
  return Boolean(review && review.effect.status === 'Passed' && boundToCycle(review.effect, cycle));
}
export function hasStageCompletion(records, cycle, stage, clock = Date) {
  if (stage === 'review' && cycle?.automaticReview) return reviewPassed(cycle, records, clock);
  return activeEvents(records, { cycleId: cycle?.id, clock }).some(event =>
    event.effect.completedStage === stage && boundToCycle(event.effect, cycle) &&
    (!['DEV', 'STAGING'].includes(stage) ||
      (currentDeployment(cycle, records,
        records.find(record => record.id === cycle?.deployments?.[stage]), stage) &&
        event.effect.deploymentId === cycle.deployments[stage] &&
        (event.kind === 'staging-promotion' && stage === 'DEV' ||
          event.effect.target === records.find(record =>
            record.id === cycle.deployments[stage])?.target))));
}
export function hasEnvironmentGrant(records, cycle, environment, action, clock = Date) {
  const kind = environment === 'DEV' ? 'dev-authorization' : 'staging-promotion';
  return activeEvents(records, { cycleId: cycle?.id, clock }).find(event => event.kind === kind &&
    boundToCycle(event.effect, cycle) && event.effect.target === action.target &&
    event.effect.configDigest === action.configDigest && matchesScope(event, action, records));
}
export function hasStagingCompletion(records, cycle, clock = Date) {
  return stagePassed(cycle, records, 'STAGING', clock) &&
    hasStageCompletion(records, cycle, 'STAGING', clock);
}
