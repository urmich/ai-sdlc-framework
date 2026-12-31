import path from 'node:path';
import { digest, id, object, requireThat, safeRecord, text, timestamp } from './core.mjs';
import { sameExecutionIdentity, validateCurrentExecutionIdentity } from './provider-adapters.mjs';
import { git, reviewMergeBase, selectedFetchRemote,
  selectedPushRemote, validateBinding } from './git.mjs';
import { archiveSupersededObservations, withObservationRetention } from './observation-retention.mjs';

async function repositoryConfiguration(metadata, repositoryId) {
  // Schema validation imports the pure helpers in this module; defer configuration loading.
  const { loadConfig } = await import('./artifacts.mjs');
  return loadConfig(metadata, repositoryId);
}

const fullRevision = /^[a-f0-9]{40,64}$/u;
const sha256 = /^[a-f0-9]{64}$/u;
const branchRef = /^refs\/heads\/(?!\/|.*(?:\/{2}|\.\.|@\{|\/\.|\.lock(?:\/|$)))[A-Za-z0-9._/-]+$/u;
const repositoryAdapters = new Map();

export function registerRepositoryObservationAdapter(adapter) {
  object(adapter, ['provider', 'verify'], ['provider', 'verify']);
  text(adapter.provider, 'hosting service');
  requireThat(typeof adapter.verify === 'function' &&
    !repositoryAdapters.has(adapter.provider), 'ADAPTER',
  'Repository observation requires one unique hosting-service verifier');
  repositoryAdapters.set(adapter.provider, adapter.verify);
  return adapter.provider;
}

export async function verifyAdapterRepository(context) {
  const adapter = repositoryAdapters.get(context.provider);
  requireThat(adapter, 'ADAPTER',
    'A trusted hosting-service repository verifier is required before recording an observation');
  return adapter(context);
}

function repositoryPath(value) {
  text(value, 'canonical local repository path', 4096);
  requireThat(path.isAbsolute(value) && path.normalize(value) === value &&
    !value.endsWith(path.sep) && !value.includes('\0'), 'INPUT',
  'Local repository path must be an absolute, canonical checkout path');
  return value;
}

function remoteUrl(value) {
  text(value, 'remote repository URL', 2048);
  requireThat(!/\s/u.test(value) && !/[?#]/u.test(value), 'INPUT',
    'Remote repository URL must not contain a query, fragment, or whitespace');
  if (/^git@[^@:\/]+:[^:]+$/u.test(value)) {
    requireThat(!value.includes('\\') && !value.includes('..') &&
      !value.endsWith('/'), 'INPUT', 'Invalid SSH remote repository URL');
    return value;
  }
  let parsed;
  try { parsed = new URL(value); }
  catch { requireThat(false, 'INPUT', 'Invalid remote repository URL'); }
  requireThat(['https:', 'ssh:'].includes(parsed.protocol) &&
    !!parsed.hostname && parsed.pathname.length > 1 &&
    !parsed.password && (!parsed.username ||
      (parsed.protocol === 'ssh:' && parsed.username === 'git')) &&
    parsed.href === value && !/%(?:2e|2f|5c)/iu.test(value), 'INPUT',
  'Remote repository URL must be a canonical, credential-free HTTPS or Git SSH URL');
  return value;
}

function revision(value, label) {
  requireThat(typeof value === 'string' && fullRevision.test(value), 'INPUT',
    `${label} must be a full Git commit ID`);
  return value;
}

function branch(value, label) {
  requireThat(typeof value === 'string' && branchRef.test(value) &&
    !value.endsWith('/') && !value.endsWith('.'), 'INPUT',
  `${label} must be a full refs/heads branch`);
  return value;
}

function observationTime(value) {
  timestamp(value);
  requireThat(new Date(value).toISOString() === value, 'INPUT',
    'Observation time must be a canonical ISO timestamp');
  return value;
}

function validateSelectedRemoteURL(input, urls, direction) {
  text(input.selectedRemoteName, 'selected Git remote name');
  requireThat(!/[\s:/\\]/u.test(input.selectedRemoteName) &&
    input.selectedRemoteName !== '.' && input.selectedRemoteName !== '..',
  'INPUT', 'Selected Git remote name is invalid');
  requireThat(Array.isArray(urls) && urls.length === 1,
    'EVIDENCE', `Selected Git remote requires exactly one current ${direction} URL`);
  return remoteUrl(urls[0]);
}

export function validateSelectedFetchRemote(input) {
  object(input, ['selectedRemoteName', 'fetchURLs'],
    ['selectedRemoteName', 'fetchURLs']);
  return validateSelectedRemoteURL(input, input.fetchURLs, 'fetch');
}

// A folder or any other address at which no hosting service can be verified. Local commits
// still give the code review its base, and only a verified address enters a record.
function hostedFetchURL(selected) {
  try { return validateSelectedFetchRemote(selected); }
  catch (error) {
    if (error.code !== 'INPUT') throw error;
    return undefined;
  }
}

export function validateSelectedPushRemote(input) {
  object(input, ['selectedRemoteName', 'pushURLs'],
    ['selectedRemoteName', 'pushURLs']);
  return validateSelectedRemoteURL(input, input.pushURLs, 'push');
}

export async function selectedPublicationRepositoryURL(member, configuredRemote,
  remoteRepositoryURL, requestedRemote) {
  const fetch = await selectedFetchRemote(member, configuredRemote, requestedRemote);
  const selectedURL = fetch.fetchURLs.length === 1 &&
    fetch.fetchURLs[0] === remoteRepositoryURL ?
    validateSelectedFetchRemote(fetch) :
    validateSelectedPushRemote(await selectedPushRemote(member, configuredRemote,
      requestedRemote));
  requireThat(selectedURL === remoteRepositoryURL, 'EVIDENCE',
    'Publication destination differs from the selected Git fetch or push URL');
  return { selectedRemoteName: fetch.selectedRemoteName,
    remoteRepositoryURL: selectedURL };
}

function publicationSourceObservations(metadata, records,
  hostedObservation, sourceRepositoryURL) {
  return metadata.members.map(member => latestRepositoryObservation(records,
    member.repositoryId, member.root, sourceRepositoryURL))
    .filter(record => record?.provider === hostedObservation.provider);
}

export async function requirePublicationSourceObservation(metadata, records,
  hostedObservation, sourceRepositoryURL) {
  if (sourceRepositoryURL === hostedObservation.remoteRepositoryURL) return hostedObservation;
  const sources = publicationSourceObservations(metadata, records, hostedObservation,
    sourceRepositoryURL);
  requireThat(sources.length > 0, 'EVIDENCE',
    'Fork source repository requires an independent trusted repository observation');
  const verified = [];
  for (const source of sources) {
    const member = metadata.members.find(candidate =>
      candidate.repositoryId === source.repositoryId &&
      candidate.root === source.localRepositoryPath);
    const config = await repositoryConfiguration(metadata, member.repositoryId);
    try {
      await selectedPublicationRepositoryURL(member, config.remote,
        sourceRepositoryURL);
      verified.push(source);
    } catch (error) {
      if (error.code !== 'EVIDENCE') throw error;
    }
  }
  requireThat(verified.length > 0, 'EVIDENCE',
    'Fork source repository observation no longer matches a selected Git fetch or push URL');
  requireThat(verified.every(source => sameHostedRepository(source, verified[0])), 'EVIDENCE',
    'Current fork source repository observations disagree on the hosted identity');
  return verified.reduce((latest, source) => source.observedAt > latest.observedAt ? source : latest);
}

// Verification comes from the caller's current Git binding and provider adapter, not the observation itself.
export function validateRepositoryIdentity(input, verification) {
  object(input, ['localRepositoryPath', 'remoteRepositoryURL', 'provider',
    'connection', 'repositoryRef'],
  ['localRepositoryPath', 'remoteRepositoryURL', 'provider', 'connection', 'repositoryRef']);
  object(verification, ['canonicalLocalRepositoryPath', 'verifiedRemoteRepositoryURL',
    'verifiedProvider', 'verifiedConnection', 'verifiedRepositoryRef', 'verifiedBranch'],
  ['canonicalLocalRepositoryPath', 'verifiedRemoteRepositoryURL',
    'verifiedProvider', 'verifiedConnection', 'verifiedRepositoryRef']);
  repositoryPath(input.localRepositoryPath);
  remoteUrl(input.remoteRepositoryURL);
  for (const field of ['provider', 'connection', 'repositoryRef']) text(input[field], field);
  requireThat(input.localRepositoryPath === repositoryPath(verification.canonicalLocalRepositoryPath),
    'EVIDENCE', 'Observation does not belong to the current canonical Git checkout');
  requireThat(input.remoteRepositoryURL === remoteUrl(verification.verifiedRemoteRepositoryURL),
    'EVIDENCE', 'Observation does not belong to the verified hosted repository URL');
  requireThat(input.repositoryRef === text(verification.verifiedRepositoryRef, 'verified repository reference'),
    'EVIDENCE', 'Provider repository reference differs from the observation');
  requireThat(input.provider === text(verification.verifiedProvider, 'verified provider') &&
    input.connection === text(verification.verifiedConnection, 'verified connection'),
  'EVIDENCE', 'Provider or connection differs from the verified repository observation');
  return {
    localRepositoryPath: input.localRepositoryPath,
    remoteRepositoryURL: input.remoteRepositoryURL,
    provider: input.provider,
    connection: input.connection,
    repositoryRef: input.repositoryRef,
  };
}

export function repositoryIdentityKey(input, verification) {
  return `repository-${digest(validateRepositoryIdentity(input, verification)).slice(0, 40)}`;
}

export function validateRepositoryObservation(input, verification) {
  object(input, ['localRepositoryPath', 'remoteRepositoryURL', 'provider',
    'connection', 'repositoryRef', 'revision', 'defaultBranchRef', 'verifiedBranch', 'observedAt',
    'evidenceRef'],
  ['localRepositoryPath', 'remoteRepositoryURL', 'provider', 'connection',
    'repositoryRef', 'revision', 'observedAt', 'evidenceRef']);
  const identity = validateRepositoryIdentity({
    localRepositoryPath: input.localRepositoryPath,
    remoteRepositoryURL: input.remoteRepositoryURL,
    provider: input.provider,
    connection: input.connection,
    repositoryRef: input.repositoryRef,
  }, verification);
  revision(input.revision, 'observed revision');
  if (input.defaultBranchRef !== undefined) branch(input.defaultBranchRef, 'default branch');
  if (input.verifiedBranch !== undefined) {
    object(input.verifiedBranch, ['branchRef', 'revision'], ['branchRef', 'revision']);
    branch(input.verifiedBranch.branchRef, 'provider-verified branch');
    revision(input.verifiedBranch.revision, 'provider-verified branch revision');
    requireThat(verification.verifiedBranch !== undefined, 'EVIDENCE',
      'Hosting-service adapter did not verify the branch-to-commit association');
    object(verification.verifiedBranch, ['branchRef', 'revision'], ['branchRef', 'revision']);
    requireThat(verification.verifiedBranch.branchRef === input.verifiedBranch.branchRef &&
      verification.verifiedBranch.revision === input.verifiedBranch.revision, 'EVIDENCE',
    'Hosting-service adapter did not verify the branch-to-commit association');
  } else {
    requireThat(verification.verifiedBranch === undefined, 'EVIDENCE',
      'Provider branch-to-commit evidence must be recorded with its branch and revision');
  }
  observationTime(input.observedAt);
  text(input.evidenceRef, 'repository evidence reference');
  return { ...identity, revision: input.revision,
    ...(input.defaultBranchRef === undefined ? {} : { defaultBranchRef: input.defaultBranchRef }),
    ...(input.verifiedBranch === undefined ? {} : { verifiedBranch: input.verifiedBranch }),
    observedAt: input.observedAt, evidenceRef: input.evidenceRef };
}

export function repositoryObservationKey(input, verification) {
  return `repository-observation-${digest(validateRepositoryObservation(input, verification)).slice(0, 40)}`;
}

export function resolveDefaultBranch(input) {
  object(input, ['configuredDefaultBranchRef', 'selectedFetchRemote',
    'repositoryObservation', 'verification']);
  if (input.configuredDefaultBranchRef !== undefined) {
    branch(input.configuredDefaultBranchRef, 'configured default branch');
  }
  const selectedUrl = input.selectedFetchRemote === undefined ? undefined :
    validateSelectedFetchRemote(input.selectedFetchRemote);
  const observation = input.repositoryObservation === undefined ? undefined :
    validateRepositoryObservation(input.repositoryObservation, input.verification);
  if (observation && selectedUrl && selectedUrl !== observation.remoteRepositoryURL) {
    return { resolved: false,
      reason: 'Selected Git remote fetch URL differs from the current hosted repository observation' };
  }
  if (observation?.defaultBranchRef && input.configuredDefaultBranchRef &&
      observation.defaultBranchRef !== input.configuredDefaultBranchRef) {
    return { resolved: false,
      reason: 'Configured and provider-observed default branches conflict' };
  }
  if (input.configuredDefaultBranchRef) {
    return { resolved: true, branchRef: input.configuredDefaultBranchRef,
      source: 'configuration' };
  }
  if (!selectedUrl) {
    return { resolved: false, reason: 'Select a Git remote and verify its current fetch URL' };
  }
  if (!observation?.defaultBranchRef) {
    return { resolved: false,
      reason: 'Current provider observation does not prove the selected hosted repository default branch' };
  }
  return { resolved: true, branchRef: observation.defaultBranchRef,
    source: 'provider-observation' };
}

export function assertRepositoryObservationCompatible(previous, current,
  previousVerification, currentVerification) {
  const left = validateRepositoryObservation(previous, previousVerification);
  const right = validateRepositoryObservation(current, currentVerification);
  if (left.localRepositoryPath === right.localRepositoryPath &&
      left.remoteRepositoryURL === right.remoteRepositoryURL) {
    requireThat(left.provider === right.provider &&
      left.repositoryRef === right.repositoryRef, 'ID_CONFLICT',
    'The same local path and hosted URL have conflicting provider repository evidence');
    if (left.observedAt === right.observedAt && left.connection === right.connection) {
      requireThat(digest(left) === digest(right), 'ID_CONFLICT',
        'Duplicate repository observation contains contradictory evidence');
    }
  }
  return right;
}

function prIdentity(input, verification) {
  return validateRepositoryIdentity({
    localRepositoryPath: input.localRepositoryPath,
    remoteRepositoryURL: input.remoteRepositoryURL,
    provider: input.provider,
    connection: input.connection,
    repositoryRef: input.repositoryRef,
  }, {
    canonicalLocalRepositoryPath: verification?.canonicalLocalRepositoryPath,
    verifiedRemoteRepositoryURL: verification?.verifiedRemoteRepositoryURL,
    verifiedProvider: verification?.verifiedProvider,
    verifiedConnection: verification?.verifiedConnection,
    verifiedRepositoryRef: verification?.verifiedRepositoryRef,
  });
}

export function hostedRepositoryIdentity({ provider, connection, repositoryRef }) {
  return { provider, connection, repositoryRef };
}

export function sameHostedRepository(left, right) {
  return Boolean(left?.repositoryRef !== undefined && right?.repositoryRef !== undefined &&
    ['provider', 'connection', 'repositoryRef'].every(field => left[field] === right[field]));
}

export function verifiedPullRequestSourceIdentity(verification) {
  const { verifiedSourceRepositoryRef, verifiedSourceRepositoryProvider,
    verifiedSourceRepositoryConnection } = verification;
  if (verifiedSourceRepositoryRef === undefined) {
    requireThat(verifiedSourceRepositoryProvider === undefined &&
      verifiedSourceRepositoryConnection === undefined, 'EVIDENCE',
    'A PR source namespace requires a verified source repository reference');
    return undefined;
  }
  return {
    provider: text(verifiedSourceRepositoryProvider === undefined ? verification.verifiedProvider :
      verifiedSourceRepositoryProvider, 'verified PR source provider'),
    connection: text(verifiedSourceRepositoryConnection === undefined ? verification.verifiedConnection :
      verifiedSourceRepositoryConnection, 'verified PR source connection'),
    repositoryRef: text(verifiedSourceRepositoryRef, 'verified PR source repository'),
  };
}

// Reconstruct persisted verification for schema/digest checks, not for observation admission.
export function pullRequestObservationVerification(observation) {
  const source = observation.sourceRepositoryIdentity;
  return {
    canonicalLocalRepositoryPath: observation.localRepositoryPath,
    verifiedRemoteRepositoryURL: observation.remoteRepositoryURL,
    verifiedProvider: observation.provider,
    verifiedConnection: observation.connection,
    verifiedRepositoryRef: observation.repositoryRef,
    verifiedPullRequestRef: observation.pullRequestRef,
    verifiedSourceRepositoryURL: observation.sourceRepositoryURL,
    verifiedDraftDescriptionDigest: observation.draftDescriptionDigest,
    ...(source === undefined ? {} : {
      verifiedSourceRepositoryRef: source?.repositoryRef,
      verifiedSourceRepositoryProvider: source?.provider,
      verifiedSourceRepositoryConnection: source?.connection,
    }),
  };
}

export function validatePullRequestObservation(input, verification) {
  object(input, ['localRepositoryPath', 'remoteRepositoryURL', 'provider',
    'connection', 'repositoryRef', 'pullRequestRef', 'sourceRepositoryURL',
    'sourceRepositoryIdentity',
    'sourceBranchRef', 'targetBranchRef', 'sourceRevision', 'targetRevision', 'draftDescriptionDigest',
    'state', 'sequence', 'previousObservationKey', 'observedAt', 'evidenceRef'],
  ['localRepositoryPath', 'remoteRepositoryURL', 'provider', 'connection',
    'repositoryRef', 'pullRequestRef', 'sourceBranchRef', 'targetBranchRef',
    'sourceRevision', 'targetRevision', 'state', 'sequence', 'observedAt', 'evidenceRef']);
  const identity = prIdentity(input, verification);
  text(input.pullRequestRef, 'pull request reference');
  requireThat(input.pullRequestRef === text(verification.verifiedPullRequestRef,
    'provider-verified pull request reference'), 'EVIDENCE',
  'Provider observation identifies a different pull request');
  if (input.sourceRepositoryURL !== undefined) {
    remoteUrl(input.sourceRepositoryURL);
    requireThat(input.sourceRepositoryURL === remoteUrl(verification.verifiedSourceRepositoryURL),
      'EVIDENCE', 'Fork source repository URL is not provider-verified');
  } else {
    requireThat(verification.verifiedSourceRepositoryURL === undefined,
      'EVIDENCE', 'Provider reports a fork source repository that is absent from the PR observation');
  }
  const verifiedSource = verifiedPullRequestSourceIdentity(verification);
  if (input.sourceRepositoryIdentity !== undefined) {
    const fields = ['provider', 'connection', 'repositoryRef'];
    object(input.sourceRepositoryIdentity, fields, fields);
    requireThat(sameHostedRepository(input.sourceRepositoryIdentity, verifiedSource),
      'EVIDENCE', 'PR source repository identity is not provider-verified');
  }
  // A verifier can supply the exact body digest only for a PR observed as draft.
  const draftDescriptionDigest = verification.verifiedDraftDescriptionDigest;
  if (draftDescriptionDigest !== undefined || input.draftDescriptionDigest !== undefined) {
    requireThat(typeof draftDescriptionDigest === 'string' && sha256.test(draftDescriptionDigest) &&
      (input.draftDescriptionDigest === undefined || input.draftDescriptionDigest === draftDescriptionDigest),
    'EVIDENCE', 'Draft PR description digest is not provider-verified');
  }
  branch(input.sourceBranchRef, 'PR source branch');
  branch(input.targetBranchRef, 'PR target branch');
  revision(input.sourceRevision, 'PR source revision');
  revision(input.targetRevision, 'PR target revision');
  text(input.state, 'PR state');
  requireThat(Number.isSafeInteger(input.sequence) && input.sequence > 0,
    'INPUT', 'PR observation sequence must be a positive integer');
  requireThat((input.sequence === 1) === (input.previousObservationKey === undefined),
    'INPUT', 'A PR refresh must name the previous observation');
  if (input.previousObservationKey !== undefined) {
    requireThat(/^pr-observation-[a-f0-9]{40}$/u.test(input.previousObservationKey),
      'INPUT', 'Invalid previous PR observation key');
  }
  observationTime(input.observedAt);
  text(input.evidenceRef, 'PR evidence reference');
  return { ...identity, pullRequestRef: input.pullRequestRef,
    ...(input.sourceRepositoryURL === undefined ? {} :
      { sourceRepositoryURL: input.sourceRepositoryURL }),
    ...(verifiedSource === undefined ? {} : { sourceRepositoryIdentity: verifiedSource }),
    ...(draftDescriptionDigest === undefined ? {} : { draftDescriptionDigest }),
    sourceBranchRef: input.sourceBranchRef, targetBranchRef: input.targetBranchRef,
    sourceRevision: input.sourceRevision, targetRevision: input.targetRevision,
    state: input.state, sequence: input.sequence,
    ...(input.previousObservationKey === undefined ? {} :
      { previousObservationKey: input.previousObservationKey }),
    observedAt: input.observedAt, evidenceRef: input.evidenceRef };
}

export function pullRequestIdentityKey(input, verification) {
  const pr = validatePullRequestObservation(input, verification);
  return `pr-${digest({
    localRepositoryPath: pr.localRepositoryPath, remoteRepositoryURL: pr.remoteRepositoryURL,
    provider: pr.provider, connection: pr.connection, repositoryRef: pr.repositoryRef,
    pullRequestRef: pr.pullRequestRef,
  }).slice(0, 40)}`;
}

export function pullRequestObservationKey(input, verification) {
  return `pr-observation-${digest(validatePullRequestObservation(input, verification)).slice(0, 40)}`;
}

function sameObservedPullRequest(left, right) {
  return left.repositoryId === right.repositoryId && left.provider === right.provider &&
    left.connection === right.connection && left.repositoryRef === right.repositoryRef &&
    left.pullRequestRef === right.pullRequestRef;
}

function samePullRequestEndpoint(left, right) {
  return left.localRepositoryPath === right.localRepositoryPath &&
    left.remoteRepositoryURL === right.remoteRepositoryURL;
}

export function latestPrObservationAtEndpoint(records, candidate) {
  return records.reduce((latest, record) => record.type === 'pr-observation' &&
    sameObservedPullRequest(record, candidate) && samePullRequestEndpoint(record, candidate) &&
    (!latest || record.sequence >= latest.sequence) ? record : latest, undefined);
}

function prObservationCurrency(records, record) {
  if (record?.type !== 'pr-observation') return 'stale';
  let currency = 'current';
  for (const other of records) {
    if (other.type !== 'pr-observation' || other.id === record.id ||
        !sameObservedPullRequest(other, record)) continue;
    // Sequence numbers restart at each endpoint; only provider observation time orders migrations.
    const field = samePullRequestEndpoint(other, record) ? 'sequence' : 'observedAt';
    if (other[field] > record[field]) return 'stale';
    if (other[field] === record[field]) currency = 'ambiguous';
  }
  return currency;
}

export function isCurrentPrObservation(records, record) {
  return prObservationCurrency(records, record) === 'current';
}

export function effectivePullRequestSourceURL(observation) {
  return observation.sourceRepositoryURL ?? observation.remoteRepositoryURL;
}

export function effectivePullRequestSourceIdentity(observation) {
  return observation.sourceRepositoryIdentity ??
    (effectivePullRequestSourceURL(observation) === observation.remoteRepositoryURL ?
      hostedRepositoryIdentity(observation) : undefined);
}

function pullRequestSourceBinding(observation) {
  const source = effectivePullRequestSourceIdentity(observation);
  // URL-only fork evidence is usable for Review of this exact observation,
  // never as a stable identity that a later observation can inherit.
  return source ? { sourceRepositoryIdentity: source } :
    { sourcePrObservationKey: observation.id };
}

export function pullRequestMatchesComparisonSource(observation, comparison) {
  const source = effectivePullRequestSourceIdentity(observation);
  return Boolean(comparison &&
    effectivePullRequestSourceURL(observation) === comparison.sourceRepositoryURL &&
    (source ? sameHostedRepository(source, comparison.sourceRepositoryIdentity) :
      observation.id === comparison.sourcePrObservationKey));
}

export function validatePullRequestTransition(previous, current,
  previousVerification, currentVerification) {
  const prior = validatePullRequestObservation(previous, previousVerification);
  const next = validatePullRequestObservation(current, currentVerification);
  requireThat(pullRequestIdentityKey(prior, previousVerification) ===
    pullRequestIdentityKey(next, currentVerification), 'ID_CONFLICT',
  'PR refresh identifies a different hosted pull request');
  requireThat(next.sequence === prior.sequence + 1 &&
    next.previousObservationKey === pullRequestObservationKey(prior, previousVerification),
  'STALE', 'PR refresh does not follow the current observation');
  return next;
}

export function validateArtifactObservation(input, verification, attemptCapability) {
  object(input, ['localRepositoryPath', 'remoteRepositoryURL', 'provider',
    'connection', 'repositoryRef', 'producingExecution', 'artifactRef', 'name',
    'sourceRevision', 'configurationDigest', 'contentDigest', 'immutableVersion',
    'retrievalContext', 'evidenceRef', 'observedAt'],
  ['localRepositoryPath', 'remoteRepositoryURL', 'provider', 'connection',
    'repositoryRef', 'producingExecution', 'artifactRef', 'name',
    'sourceRevision', 'configurationDigest', 'evidenceRef', 'observedAt']);
  const identity = prIdentity(input, verification);
  const producingExecution = validateCurrentExecutionIdentity(input.producingExecution,
    attemptCapability);
  requireThat(producingExecution.provider === identity.provider &&
    producingExecution.connection === identity.connection, 'EVIDENCE',
  'Artifact producer provider or connection does not match its hosted repository');
  requireThat(producingExecution.attemptKind !== 'unknown', 'EVIDENCE',
    'Unknown producing attempt cannot prove a new artifact');
  requireThat(sameExecutionIdentity(producingExecution,
    validateCurrentExecutionIdentity(verification.verifiedProducingExecution,
      attemptCapability)), 'EVIDENCE',
  'Artifact producer does not match the provider-verified execution');
  text(input.artifactRef, 'hosted artifact reference');
  requireThat(input.artifactRef === text(verification.verifiedArtifactRef,
    'provider-verified artifact reference'), 'EVIDENCE',
  'Provider observation identifies a different artifact');
  text(input.name, 'logical artifact name');
  revision(input.sourceRevision, 'artifact source revision');
  requireThat(input.sourceRevision === revision(verification.verifiedSourceRevision,
    'verified artifact source revision'), 'EVIDENCE',
  'Artifact source revision does not match producing run provenance');
  requireThat(typeof input.configurationDigest === 'string' &&
    sha256.test(input.configurationDigest), 'INPUT',
  'Artifact build configuration requires a SHA-256 digest');
  requireThat(input.configurationDigest === verification.verifiedConfigurationDigest,
    'EVIDENCE', 'Artifact build configuration is not provider-verified');
  requireThat((input.contentDigest !== undefined) !== (input.immutableVersion !== undefined),
    'INPUT', 'Artifact requires exactly one immutable content digest or proven version');
  if (input.contentDigest !== undefined) {
    requireThat(typeof input.contentDigest === 'string' && sha256.test(input.contentDigest),
      'INPUT', 'Artifact content digest must be SHA-256');
    requireThat(input.contentDigest === verification.verifiedContentDigest,
      'EVIDENCE', 'Artifact content digest is not verified');
  } else {
    text(input.immutableVersion, 'immutable artifact version');
    text(input.retrievalContext, 'immutable artifact retrieval context');
    requireThat(input.immutableVersion === verification.verifiedImmutableVersion &&
      input.retrievalContext === verification.verifiedRetrievalContext, 'EVIDENCE',
    'Provider has not proven the immutable artifact version and retrieval context');
  }
  observationTime(input.observedAt);
  text(input.evidenceRef, 'artifact evidence reference');
  return { ...identity, producingExecution, artifactRef: input.artifactRef,
    name: input.name, sourceRevision: input.sourceRevision,
    configurationDigest: input.configurationDigest,
    ...(input.contentDigest === undefined ? {
      immutableVersion: input.immutableVersion, retrievalContext: input.retrievalContext,
    } : { contentDigest: input.contentDigest }),
    observedAt: input.observedAt, evidenceRef: input.evidenceRef };
}

export function artifactObservationKey(input, verification, attemptCapability) {
  const { observedAt, evidenceRef, ...identity } =
    validateArtifactObservation(input, verification, attemptCapability);
  void observedAt;
  void evidenceRef;
  return `artifact-observation-${digest(identity).slice(0, 40)}`;
}

export function artifactMatchesCandidate(input, verification, attemptCapability, candidate) {
  const artifact = validateArtifactObservation(input, verification, attemptCapability);
  object(candidate, ['localRepositoryPath', 'remoteRepositoryURL',
    'sourceRevision', 'configurationDigest'],
  ['localRepositoryPath', 'remoteRepositoryURL', 'sourceRevision', 'configurationDigest']);
  repositoryPath(candidate.localRepositoryPath);
  remoteUrl(candidate.remoteRepositoryURL);
  revision(candidate.sourceRevision, 'candidate source revision');
  requireThat(typeof candidate.configurationDigest === 'string' &&
    sha256.test(candidate.configurationDigest), 'INPUT',
  'Candidate build configuration requires a SHA-256 digest');
  return artifact.localRepositoryPath === candidate.localRepositoryPath &&
    artifact.remoteRepositoryURL === candidate.remoteRepositoryURL &&
    artifact.sourceRevision === candidate.sourceRevision &&
    artifact.configurationDigest === candidate.configurationDigest;
}

function memberFor(state, repositoryId) {
  const idToFind = repositoryId ?? state.metadata.coordinatorId;
  id(idToFind, 'repository ID');
  const member = state.metadata.members.find(candidate => candidate.repositoryId === idToFind);
  requireThat(member, 'BINDING', 'Repository is not bound to this work item');
  return member;
}

function repositoryObservationFromRecord(record) {
  const { type, id: recordId, workItemId, repositoryId, ...observation } = record;
  void type; void recordId; void workItemId; void repositoryId;
  return observation;
}

export function latestRepositoryObservation(records, repositoryId, localRepositoryPath, remoteRepositoryURL) {
  return records.filter(record => record.type === 'repository-observation' &&
    record.repositoryId === repositoryId &&
    record.localRepositoryPath === localRepositoryPath &&
    record.remoteRepositoryURL === remoteRepositoryURL)
    .sort((left, right) => left.observedAt.localeCompare(right.observedAt) ||
      left.id.localeCompare(right.id)).at(-1) ?? null;
}

function adapterVerification(verification, observation) {
  object(verification, ['canonicalLocalRepositoryPath', 'verifiedRemoteRepositoryURL',
    'verifiedProvider', 'verifiedConnection', 'verifiedRepositoryRef',
    'verifiedRevision', 'verifiedDefaultBranchRef', 'verifiedBranch', 'verifiedObservedAt',
    'verifiedEvidenceRef'],
  ['canonicalLocalRepositoryPath', 'verifiedRemoteRepositoryURL',
    'verifiedProvider', 'verifiedConnection', 'verifiedRepositoryRef',
    'verifiedRevision', 'verifiedObservedAt', 'verifiedEvidenceRef']);
  for (const [field, expected] of [
    ['verifiedRevision', observation.revision],
    ['verifiedObservedAt', observation.observedAt],
    ['verifiedEvidenceRef', observation.evidenceRef],
    ['verifiedDefaultBranchRef', observation.defaultBranchRef],
    ['verifiedBranch', observation.verifiedBranch],
  ]) {
    requireThat(field === 'verifiedBranch' ?
      digest(verification[field] ?? null) === digest(expected ?? null) :
      verification[field] === expected, 'EVIDENCE',
      `Hosting-service adapter did not verify ${field}`);
  }
  return {
    canonicalLocalRepositoryPath: verification.canonicalLocalRepositoryPath,
    verifiedRemoteRepositoryURL: verification.verifiedRemoteRepositoryURL,
    verifiedProvider: verification.verifiedProvider,
    verifiedConnection: verification.verifiedConnection,
    verifiedRepositoryRef: verification.verifiedRepositoryRef,
    ...(verification.verifiedBranch === undefined ? {} :
      { verifiedBranch: verification.verifiedBranch }),
  };
}

// pushURL selects the effective Git push URL; ordinary observations use the fetch URL.
// Only a trusted in-process adapter can supply verification; CLI input is untrusted.
export async function observeRepository(store, input) {
  object(input, ['workItemId', 'repositoryId', 'selectedRemoteName', 'pushURL',
    'localRepositoryPath', 'remoteRepositoryURL', 'provider', 'connection',
    'repositoryRef', 'revision', 'defaultBranchRef', 'verifiedBranch', 'observedAt',
    'evidenceRef', 'adapterObservation'],
  ['workItemId', 'localRepositoryPath', 'remoteRepositoryURL', 'provider',
    'connection', 'repositoryRef', 'revision', 'observedAt', 'evidenceRef']);
  id(input.workItemId, 'work item ID');
  requireThat(input.pushURL === undefined || typeof input.pushURL === 'boolean',
    'INPUT', 'Push URL selection must be a boolean');
  requireThat(typeof store.verifyRepository === 'function', 'ADAPTER',
    'A trusted hosting-service repository verifier is required before recording an observation');
  return withObservationRetention(store, input.workItemId, async (tx, monitorDependencies) => {
    const member = memberFor(tx, input.repositoryId);
    const current = await validateBinding(member);
    const config = await repositoryConfiguration(tx.metadata, member.repositoryId);
    const selectedURL = input.pushURL === true ?
      async () => validateSelectedPushRemote(await selectedPushRemote(member,
        config.remote, input.selectedRemoteName)) :
      async () => validateSelectedFetchRemote(await selectedFetchRemote(member,
        config.remote, input.selectedRemoteName));
    const currentURL = await selectedURL();
    const { workItemId, repositoryId, selectedRemoteName, pushURL, adapterObservation,
      ...candidate } = input;
    void workItemId; void repositoryId; void selectedRemoteName; void pushURL;
    requireThat(candidate.localRepositoryPath === current.root &&
      candidate.remoteRepositoryURL === currentURL, 'EVIDENCE',
    `Observation must identify the currently bound checkout and selected Git ${input.pushURL ? 'push' : 'fetch'} URL`);
    const verified = adapterVerification(await store.verifyRepository({
      provider: candidate.provider, adapterObservation,
      localRepositoryPath: current.root, remoteRepositoryURL: currentURL,
    }), candidate);
    const observation = validateRepositoryObservation(candidate, verified);
    safeRecord(observation);
    requireThat(await selectedURL() === currentURL,
      'STALE', `Selected Git ${input.pushURL ? 'push' : 'fetch'} URL changed during hosting-service verification`);
    await validateBinding(member);
    const previous = latestRepositoryObservation(tx.all(), member.repositoryId,
      current.root, currentURL);
    if (previous) {
      assertRepositoryObservationCompatible(repositoryObservationFromRecord(previous),
        observation, {
          canonicalLocalRepositoryPath: previous.localRepositoryPath,
          verifiedRemoteRepositoryURL: previous.remoteRepositoryURL,
          verifiedProvider: previous.provider,
          verifiedConnection: previous.connection,
          verifiedRepositoryRef: previous.repositoryRef,
          ...(previous.verifiedBranch === undefined ? {} :
            { verifiedBranch: previous.verifiedBranch }),
        }, verified);
      requireThat(previous.observedAt <= observation.observedAt, 'STALE',
        'Repository observation is older than the current verified observation');
      requireThat(previous.observedAt !== observation.observedAt ||
        digest(repositoryObservationFromRecord(previous)) === digest(observation),
      'ID_CONFLICT', 'Repository refresh contradicts an observation at the same time');
    }
    const observationId = repositoryObservationKey(observation, verified);
    const existing = tx.get(observationId);
    if (existing) {
      requireThat(digest(repositoryObservationFromRecord(existing)) ===
        digest(observation), 'ID_CONFLICT',
      'Repository observation ID contains different evidence');
      await archiveSupersededObservations(store, tx, { monitorDependencies });
      return existing;
    }
    const record = { type: 'repository-observation', id: observationId,
      workItemId: input.workItemId, repositoryId: member.repositoryId,
      ...observation };
    tx.put(record);
    await archiveSupersededObservations(store, tx, { monitorDependencies });
    return record;
  }, { skipUnchanged: true });
}

export async function currentRepositoryObservation(store, workItemId, repositoryId,
  requestedRemoteName) {
  const state = await store.load(workItemId);
  const member = memberFor(state, repositoryId);
  const config = await repositoryConfiguration(state.metadata, member.repositoryId);
  const selected = await selectedFetchRemote(member, config.remote, requestedRemoteName);
  const currentURL = validateSelectedFetchRemote(selected);
  const observation = latestRepositoryObservation(state.records, member.repositoryId,
    member.root, currentURL);
  return { selectedFetchRemote: selected, observation,
    ...(observation ? {} : {
      reason: 'Verify this checkout and selected hosted repository with a hosting-service adapter',
    }) };
}

export async function resolveRepositoryDefaultBranch(store, workItemId,
  repositoryId, requestedRemoteName) {
  const state = await store.load(workItemId);
  const member = memberFor(state, repositoryId);
  const config = await repositoryConfiguration(state.metadata, member.repositoryId);
  return resolveBoundDefaultBranch(member, config, state.records, requestedRemoteName);
}

export async function resolveBoundDefaultBranch(member, config, records, requestedRemoteName) {
  let selected;
  try {
    selected = await selectedFetchRemote(member, config.remote, requestedRemoteName);
  } catch (error) {
    if (error.code !== 'EVIDENCE') throw error;
    if (!config.defaultBranch) return { resolved: false, reason: error.message };
  }
  return boundDefaultBranch(member, config, records, selected);
}

function boundDefaultBranch(member, config, records, selectedRemote) {
  const url = selectedRemote ? hostedFetchURL(selectedRemote) : undefined;
  const selected = url ? selectedRemote : undefined;
  const observation = selected ? latestRepositoryObservation(records, member.repositoryId,
    member.root, url) : null;
  return resolveDefaultBranch({
    ...(config.defaultBranch ? { configuredDefaultBranchRef: config.defaultBranch } : {}),
    ...(selected ? { selectedFetchRemote: selected } : {}),
    ...(observation ? {
      repositoryObservation: repositoryObservationFromRecord(observation),
      verification: {
        canonicalLocalRepositoryPath: member.root,
        verifiedRemoteRepositoryURL: observation.remoteRepositoryURL,
        verifiedProvider: observation.provider,
        verifiedConnection: observation.connection,
        verifiedRepositoryRef: observation.repositoryRef,
        ...(observation.verifiedBranch === undefined ? {} :
          { verifiedBranch: observation.verifiedBranch }),
      },
    } : {}),
  });
}

function activeReviewPullRequests(records, member) {
  return records.filter(record => {
    if (record.type !== 'pr-observation' || record.repositoryId !== member.repositoryId ||
        record.state !== 'active' || record.sourceBranchRef !== member.branch) return false;
    const currency = prObservationCurrency(records, record);
    requireThat(currency !== 'ambiguous', 'EVIDENCE',
      `Candidate review base for ${member.repositoryId}: current PR observations are ambiguous`);
    if (currency !== 'current') return false;
    requireThat(record.localRepositoryPath === member.root, 'EVIDENCE',
      `Candidate review base for ${member.repositoryId}: an active PR is still bound to a former checkout`);
    return true;
  });
}

// The user can name another branch for the pull request than the default branch. `gh pr create` reads the same setting
// of the feature branch, so the settings of the repository stay as they are.
async function namedPullRequestBase({ root, branch: ref }) {
  const name = ref?.startsWith('refs/heads/') && await git(root,
    ['config', '--get', `branch.${ref.slice('refs/heads/'.length)}.gh-merge-base`], { optional: true });
  return name ? `refs/heads/${name.replace(/^refs\/heads\//u, '')}` : undefined;
}

export async function candidateReviewBase(metadata, member, revision, records, publicationTargets) {
  const config = await repositoryConfiguration(metadata, member.repositoryId);
  const why = message => `Candidate review base for ${member.repositoryId}: ${message}`;
  const publications = publicationTargets.filter(effect =>
    effect.repositoryId === member.repositoryId && effect.localRepositoryPath === member.root &&
    effect.sourceRef === member.branch && effect.target &&
    effect.remoteRepositoryURL && effect.sourceRepositoryURL &&
    (effect.sourceRevision === undefined || effect.sourceRevision === revision) &&
    (!effect.scope?.repositoryIds || effect.scope.repositoryIds.includes(member.repositoryId)) &&
    (!effect.scope?.target || effect.scope.target === effect.target));
  const pullRequests = activeReviewPullRequests(records, member);
  const remotes = new Set(publications.map(effect => effect.target).filter(Boolean));
  requireThat(remotes.size <= 1, 'EVIDENCE', why('the intended target repository is ambiguous'));
  const [publicationRemote] = remotes;
  let selected;
  try {
    selected = await selectedFetchRemote(member, config.remote, publicationRemote);
  } catch (error) {
    if (error.code !== 'EVIDENCE') throw error;
    requireThat(!publicationRemote && !config.remote && !await git(member.root, ['remote']), 'EVIDENCE',
      why('there is no unambiguous configured Git remote'));
  }
  const url = selected ? hostedFetchURL(selected) : undefined;
  const hosted = url ? latestRepositoryObservation(records, member.repositoryId, member.root, url) : null;
  const targets = new Set();
  const sourceURLs = new Set();
  const targetRevisions = new Set();
  const publicationSources = new Map();
  const observedSources = new Map();
  for (const effect of publications) {
    requireThat(hosted && effect.remoteRepositoryURL === url, 'EVIDENCE',
      why('the authorized PR target does not match the selected Git fetch repository'));
    const source = hostedRepositoryIdentity(await requirePublicationSourceObservation(
      metadata, records, hosted, effect.sourceRepositoryURL));
    publicationSources.set(digest(source), source);
    targets.add(effect.targetRef);
    sourceURLs.add(effect.sourceRepositoryURL);
  }
  for (const record of pullRequests) {
    requireThat(record.remoteRepositoryURL === url && sameHostedRepository(record, hosted),
    'EVIDENCE', why('the observed PR target does not match the selected Git fetch repository'));
    const source = pullRequestSourceBinding(record);
    requireThat(effectivePullRequestSourceURL(record) !== url ||
      sameHostedRepository(source.sourceRepositoryIdentity, hosted),
    'EVIDENCE', why('the PR source identity contradicts the verified repository at its URL'));
    observedSources.set(digest(source), source);
    targets.add(record.targetBranchRef);
    sourceURLs.add(effectivePullRequestSourceURL(record));
    targetRevisions.add(record.targetRevision);
  }
  requireThat(targets.size <= 1, 'EVIDENCE', why('the intended target branch is ambiguous'));
  requireThat(sourceURLs.size <= 1, 'EVIDENCE', why('the intended PR source repository is ambiguous'));
  requireThat(publicationSources.size <= 1 && observedSources.size <= 1, 'EVIDENCE',
    why('the intended PR source repository identity is ambiguous'));
  let [publicationSource] = publicationSources.values();
  const [observedSource] = observedSources.values();
  requireThat(!publicationSource || !observedSource?.sourceRepositoryIdentity ||
    sameHostedRepository(publicationSource, observedSource.sourceRepositoryIdentity), 'EVIDENCE',
  why('the observed and intended PR source repository identities disagree'));
  if (!sourceURLs.size && selected) {
    try {
      sourceURLs.add(validateSelectedPushRemote(await selectedPushRemote(member,
        config.remote, selected.selectedRemoteName)));
    } catch (error) {
      // A local comparison can still run, but cannot pre-bind an unknown hosted source.
      if (!['EVIDENCE', 'INPUT'].includes(error.code)) throw error;
    }
  }
  const [sourceURL] = sourceURLs;
  if (!observedSource && !publicationSource && sourceURL && hosted) {
    const source = sourceURL === url ? hosted :
      latestRepositoryObservation(records, member.repositoryId, member.root, sourceURL);
    if (source?.provider === hosted.provider) publicationSource = hostedRepositoryIdentity(source);
  }
  let [targetRef = await namedPullRequestBase(member)] = targets;
  if (!targetRef) {
    const resolved = boundDefaultBranch(member, config, records, selected);
    requireThat(resolved.resolved, 'EVIDENCE',
      why(`no known intended or default target branch: ${resolved.reason}. ` +
        'Set "defaultBranch" in .sdlc/config.json'));
    targetRef = resolved.branchRef;
  }
  if (targetRef === member.branch) {
    requireThat(hosted && sourceURL && sourceURL !== url, 'EVIDENCE',
      why('equal branch refs require distinct verified hosted and fork repositories'));
    const sources = publicationSourceObservations(metadata, records, hosted, sourceURL);
    // Adopting an equal-ref PR already requires a verified independent fork identity,
    // including when its adapter proved it without a separate repository observation.
    requireThat((pullRequests.length > 0 || sources.length > 0) &&
      sources.every(source => source.repositoryRef !== hosted.repositoryRef), 'EVIDENCE',
    why('equal branch refs require distinct verified hosted and fork repositories'));
  }
  branch(targetRef, 'candidate review target branch');
  if (hosted?.verifiedBranch?.branchRef === targetRef) {
    targetRevisions.add(hosted.verifiedBranch.revision);
  }
  requireThat(targetRevisions.size <= 1, 'EVIDENCE', why('verified target revisions disagree'));
  const [verifiedTargetRevision] = targetRevisions;
  const trackingRef = selected ?
    `refs/remotes/${selected.selectedRemoteName}/${targetRef.slice('refs/heads/'.length)}` : targetRef;
  return { repositoryId: member.repositoryId, targetRef,
    ...await reviewMergeBase(member, revision, trackingRef, verifiedTargetRevision),
    ...(url ? { targetRepositoryURL: url } : {}),
    ...(hosted ? { targetRepositoryIdentity: hostedRepositoryIdentity(hosted) } : {}),
    ...(sourceURL ? { sourceRepositoryURL: sourceURL } : {}),
    ...(observedSource ?? (publicationSource ? { sourceRepositoryIdentity: publicationSource } : {})) };
}
