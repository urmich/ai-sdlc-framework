import path from 'node:path';
import * as fs from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { LIMITS, byteSize, digest, fingerprint, id, isHeld, now, object, requireThat, safeRecord, text } from './core.mjs';
import { canonicalPath, exists, immutableJson, readJson, updateJson, writeJson } from './files.mjs';
import { READ_TOOLS, classifyTool, isReadOnlyHook, isReadOnlyReviewTask, normalizeCommandHook,
  normalizeHook, publicHookInvocationEvents } from './gate.mjs';
import { pruneWork, recordOperation } from './operations.mjs';
import { currentCycle, stagePassed } from './authority.mjs';
import { invalidateCycleAssurance, invalidateEnvironmentAssurance, startCycle } from './validation.mjs';
import { loadConfig } from './artifacts.mjs';
import { resolveActionEnvironment } from './policy.mjs';
import { matchHostInvocation } from './host-invocations.mjs';
import { activeStartupGeneration, applySessionStartupConfig, autonomousSessionStartContext, isAutonomousDocReviewActive,
  docReviewStartupIsCurrent, extractDocReviewAttemptId, failOpenDocReviewAttempt,
  markDocReviewStartup, matchesPreparedReviewDispatch, matchesSelectedReviewDispatch, passesSessionModel,
  persistSessionGeneration, plannedReviewModel,
  readDocReviewSession, recordObservedReviewVerdict, reviewDispatchFromToolArgs, reviewDispatchMismatch,
  sessionRequestsFile, withSessionStartupLock } from './doc-review.mjs';
import { startGuides } from './guides.mjs';
import { saysUndelivered } from './review-task.mjs';
import { sessionMode } from './unattended.mjs';
import { noteEarlyChanges, withDeliveredTask } from './unattended-rules.mjs';

// A CLI can run the session-start and first-prompt hooks together, and both update
// the session record. If either gave up, the session would silently start without
// unattended mode or without the user's instruction. A busy disk can hold the lock for
// a while. The time limits of the hooks leave room for every wait.
const SESSION_LOCK = { waitMs: 3000 };
const RECOVERY_WAIT_MS = 20_000;
// Records that cannot be archived must not start the clean-up after every tool call.
const TIDY_STEP = 16 * 1024;

async function persistReceipt(store, input, captureProvenance) {
  object(input, ['sessionId', 'source', 'input', 'timestamp', 'pendingDecisionId', 'sourceRef'],
    ['sessionId', 'source', 'input']);
  requireThat(['userPromptSubmitted', 'ask_user'].includes(input.source), 'PROVENANCE', 'Unsupported input source; documents and agent-authored text cannot authorize work');
  id(input.sessionId);
  text(input.input, 'complete user input', LIMITS.input);
  const sessionFile = store.sessionPath(input.sessionId);
  let receipt;
  await updateJson(sessionFile, { schemaVersion: 1, revision: 0, sessionId: input.sessionId, orientationGeneration: 1, acknowledgedToken: null }, async session => {
    const pendingDecisionId = input.pendingDecisionId ?? session.pendingDecisionId ?? null;
    requireThat(!input.pendingDecisionId || input.pendingDecisionId === session.pendingDecisionId, 'PROVENANCE', 'Receipt pending decision differs from session');
    const capturedAt = input.timestamp ?? now(store.clock);
    requireThat(Number.isFinite(Date.parse(capturedAt)), 'INPUT', 'Invalid input capture timestamp');
    if (session.unmanagedInputHookRequests?.length ||
        session.unmanagedInputHookOverflow) {
      captureProvenance = 'direct-uncredited';
    }
    receipt = { type: 'receipt', schemaVersion: 1, id: `receipt-${digest({ sessionId: input.sessionId, source: input.source, capturedAt, inputDigest: digest(input.input), pendingDecisionId, captureProvenance }).slice(0, 40)}`,
      sessionId: input.sessionId, source: input.source, capturedAt, inputDigest: digest(input.input), pendingDecisionId, captureProvenance };
    if (input.sourceRef) receipt.sourceRef = text(input.sourceRef, 'source reference');
    safeRecord(receipt);
    await immutableJson(path.join(store.runtime, 'sessions', input.sessionId, 'receipts', `${receipt.id}.json`), receipt);
    session.lastReceiptId = receipt.id;
    return session;
  }, SESSION_LOCK);
  // The reviewer gets the user's own words, so they are kept next to the receipts of this session. A text without credit
  // can be from the agent.
  if (input.source === 'userPromptSubmitted' && captureProvenance === 'supported-input-hook') {
    await aside(() => updateJson(sessionRequestsFile(store, input.sessionId), { schemaVersion: 1, revision: 0, requests: [] },
      known => ({ ...known, requests: known.requests.includes(input.input) ? known.requests : [...known.requests, input.input] }), SESSION_LOCK));
  }
  return receipt;
}

export async function captureReceipt(store, input) {
  return persistReceipt(store, input, 'direct-uncredited');
}

async function completeInputHookInvocation(store, event, hook) {
  const file = store.sessionPath(hook.sessionId);
  const session = await readJson(file, { optional: true });
  if (!session?.unmanagedInputHookRequests?.length || !hook.cwd || !hook.toolName) return;
  const requestFingerprint = fingerprint(hook.toolName, hook.toolArgs,
    await canonicalPath(hook.cwd));
  const publicHookEvents = await publicHookInvocationEvents(hook);
  await updateJson(file, {}, current => {
    // Caller-supplied completion fields cannot credit an active public callback.
    if (current.unmanagedInputHookRequests?.some(request =>
      request.publicHookEvents?.includes(event))) return current;
    const index = current.unmanagedInputHookRequests?.findIndex(request =>
      request.requestFingerprint === requestFingerprint) ?? -1;
    if (index >= 0 && !publicHookEvents.includes(event)) {
      current.unmanagedInputHookRequests.splice(index, 1);
    }
    return current;
  }, SESSION_LOCK);
}

// `sdlc resume` holds the work item for a moment. A tool that ended meanwhile changed nothing by that.
async function whenRecovered(store, workItemId, action) {
  const deadline = Date.now() + RECOVERY_WAIT_MS;
  for (;;) {
    try { return await action(); } catch (error) {
      if (!isHeld(error) || Date.now() >= deadline || !await store.isRecovering(workItemId)) throw error;
      await sleep(100);
    }
  }
}

// Stores a hint for later. The hook has more important work than to fail for it.
async function noteInSession(store, sessionId, hint) {
  try {
    await updateJson(store.sessionPath(sessionId), {}, current => ({ ...current, ...hint }), SESSION_LOCK);
  } catch (error) {
    if (error.code !== 'LOCK_BUSY') throw error;
  }
}

// After a passed review a user often just goes on, for example with "Commit it". Then nobody
// has confirmed the result, and the record of the work lacks the review.
const DELIVERS = /\bgit\b[^\n;|&]*\s(?:commit|push)\b|\bpr\s+create\b/u;
async function remindOfReview(store, session, { toolArgs }) {
  if (!DELIVERS.test(toolArgs?.command ?? '')) return '';
  const { records, checkpoint } = await store.load(session.workItemId);
  const cycle = currentCycle(records, checkpoint);
  if (!cycle || cycle.automaticReview || cycle.reviewRef || session.reviewReminder === cycle.id ||
      !stagePassed(cycle, records, 'local', store.clock)) return '';
  await noteInSession(store, session.sessionId, { reviewReminder: cycle.id });
  const { reviewCommand } = store.host;
  return `No result of ${reviewCommand} is recorded for this candidate. If it has passed, ask the user in your next message to confirm ` +
    'that the review is complete, and record the answer as a review-result decision. If it has not run, tell the user. Nothing was blocked.';
}

// No hook reports the end of a command that the user declined. The log of the session can.
async function forgetEndedRequests(store, sessionId) {
  const file = store.sessionPath(sessionId);
  const waiting = (await readJson(file, { optional: true }))?.unmanagedInputHookRequests ?? [];
  const calls = waiting.map(request => request.toolCallId).filter(Boolean);
  if (!calls.length || !store.host.endedCalls) return;
  const ended = await store.host.endedCalls({ home: store.home, sessionId, calls });
  if (!ended.size) return;
  await updateJson(file, {}, current => ({ ...current, unmanagedInputHookRequests:
    (current.unmanagedInputHookRequests ?? []).filter(request => !ended.has(request.toolCallId)) }), SESSION_LOCK);
}

// No command of the turn is running any more, although nobody reported its end.
async function forgetInputHookRequests(store, sessionId) {
  const file = store.sessionPath(sessionId);
  const session = await readJson(file, { optional: true });
  if (!session?.unmanagedInputHookRequests?.length && !session?.unmanagedInputHookOverflow) return;
  await updateJson(file, newSession(sessionId), ({ unmanagedInputHookRequests, unmanagedInputHookOverflow, ...rest }) => rest, SESSION_LOCK);
}

// Only an unattended session starts reviewers, and it can change its model at any time.
export async function rememberSessionModel(store, sessionId, model) {
  const session = await readJson(store.sessionPath(sessionId), { optional: true });
  if (!isAutonomousDocReviewActive(session) || digest(session.hostModel ?? null) === digest(model)) return;
  // If the file is busy, the next tool call tries again.
  await noteInSession(store, sessionId, { hostModel: model });
}

const newSession = sessionId => ({ schemaVersion: 1, revision: 0, sessionId, orientationGeneration: 1, acknowledgedToken: null });

// Stores the mode of the session, which the user chose with its first message.
async function decideSessionMode(store, sessionId, settings, { startupToken, source, firstMessage = false }) {
  let context = '';
  await withSessionStartupLock(store, sessionId, async () => {
    await updateJson(store.sessionPath(sessionId), newSession(sessionId), async session => {
      if (!await docReviewStartupIsCurrent(store, sessionId, startupToken)) return session;
      if (firstMessage && session.awaitsFirstMessage?.token !== startupToken) return session;
      delete session.awaitsFirstMessage;
      const credited = !(session.unmanagedInputHookRequests?.length || session.unmanagedInputHookOverflow);
      const result = applySessionStartupConfig(session, settings, { source, clock: store.clock, credited });
      if (result?.credited && result.activeGeneration) {
        await persistSessionGeneration(store, sessionId, result.activeGeneration);
        session.docReviewStartupToken = startupToken;
      }
      context = autonomousSessionStartContext(session, startGuides(store, session));
      return session;
    }, SESSION_LOCK);
  }, { waitMs: 1000 });
  return context && await docReviewStartupIsCurrent(store, sessionId, startupToken) ? context : '';
}

const typedMode = (store, message) => sessionMode(typeof message === 'string' ? store.host.typedMessage(message) : undefined);
const reviewerSettings = (store, settings) => ({ ...settings,
  models: store.host.reviewerModels, efforts: store.host.reviewerEfforts });

const scheduledPromptsFile = store => path.join(store.runtime, 'scheduled-prompts.json');
const promptDigest = prompt => digest(prompt.trim());

// The agent can schedule a prompt, which later arrives like a message of the user.
async function rememberScheduledPrompts(store, prompts) {
  const digests = prompts.filter(prompt => typeof prompt === 'string' && prompt.trim()).map(promptDigest);
  const known = digests.length ? (await readJson(scheduledPromptsFile(store), { optional: true }))?.digests ?? [] : [];
  if (digests.every(value => known.includes(value))) return;
  await updateJson(scheduledPromptsFile(store), { schemaVersion: 1, revision: 0, digests: [] }, current => ({
    ...current, digests: [...new Set([...current.digests, ...digests])].slice(-1000) }), SESSION_LOCK);
}
const isScheduledPrompt = async (store, prompt) =>
  (await readJson(scheduledPromptsFile(store), { optional: true }))?.digests.includes(promptDigest(prompt)) === true;

// A reviewer may hand back its report before the host reports the end of its run.
const agentReportFile = (store, sessionId, agentId) =>
  path.join(store.runtime, 'sessions', id(sessionId), 'agent-reports', `${digest(agentId).slice(0, 40)}.json`);
async function withAgentReport(store, sessionId, agentId, payload) {
  const file = agentReportFile(store, sessionId, agentId);
  const saved = await readJson(file, { optional: true });
  if (!saved) return payload;
  await fs.rm(file, { force: true });
  return { ...payload, toolResult: { ...payload.toolResult, content: [{ type: 'text', text: saved.report }] } };
}

const undeliveredNote = review => `The reviewer did not get the task of review ${review}, so its answer does not count. ` +
  'Nothing is lost: start the same review again in the same way.';

const BASE_CONTEXT = host => `AI SDLC lifecycle stages are advisory while the user approves each step: classify the request and honor an explicit user stage override after at most one warning. For managed assurance on existing development, run sdlc resume, read relevant artifacts and acknowledge the orientation token. Other framework findings make actions unmanaged/uncredited but never block the tool; other enforcement remains with ${host.name} and host/external controls. Reported pipeline monitoring alone needs no development work item.`;

/**
 * `options` tells what the payload cannot, and comes from the adapter in hosts.mjs:
 * whether the session still waits for its first message or only continues, which
 * prompts the agent scheduled, and which sub-agent's report belongs to the result.
 */
export async function handleHook(store, event, payload, options = {}) {
  const result = await processHook(store, event, payload, options);
  if (!['postToolUse', 'postToolUseFailure'].includes(event)) return result;
  const { sessionId, toolName } = normalizeHook(payload);
  await aside(() => tidyRecords(store, sessionId));
  // If the files cannot be compared now, preparing the next review does it again.
  const early = READ_TOOLS.has(toolName) ? '' : await aside(() => noteEarlyChanges(store, sessionId)) ?? '';
  return early ? { ...result, additionalContext: [result.additionalContext, early].filter(Boolean).join(' ') } : result;
}

// A step beside the real work of a hook. If it failed the hook, the message to the agent or the words of the user would be lost.
async function aside(step) {
  try { return await step(); } catch { return undefined; }
}

// The end of a turn archives finished records. An unattended session can work for hours in one turn.
async function tidyRecords(store, sessionId) {
  const session = await readJson(store.sessionPath(sessionId), { optional: true });
  if (!session?.workItemId || await exists(store.assurancePath(session.workItemId))) return;
  const size = async () => byteSize(await store.records(session.workItemId));
  if (await size() < Math.max(LIMITS.workingSet / 2, (session.tidiedSize ?? 0) + TIDY_STEP)) return;
  await pruneWork(store, session.workItemId);
  await noteInSession(store, sessionId, { tidiedSize: await size() });
}

async function processHook(store, event, payload, options) {
  const { sessionId } = normalizeHook(payload);
  const reviewCommand = store.host.words.REVIEW_COMMAND;
  requireThat(sessionId, 'HOOK', 'Hook payload needs a session ID');
  if (options.scheduled) await rememberScheduledPrompts(store, options.scheduled);
  // Whatever form the text has: a message, or what looks like the result of a reviewer.
  if (options.rejectScheduled !== undefined && await isScheduledPrompt(store, options.rejectScheduled)) {
    return { additionalContext: 'AI SDLC: this text was scheduled by an agent, so it is not recorded as a message of the user and approves nothing.' };
  }
  if (options.handedBack) {
    const { agentId, report } = options.handedBack;
    await writeJson(agentReportFile(store, sessionId, agentId), { report });
  }
  if (options.reportOf) payload = await withAgentReport(store, sessionId, options.reportOf, payload);
  const rawNormalized = normalizeHook(payload);
  let preloadedSession;
  let assuranceToken;
  if (['postToolUse', 'postToolUseFailure'].includes(event)) {
    await completeInputHookInvocation(store, event, rawNormalized);
  }
  if (['userPromptSubmitted', 'postToolUse', 'postToolUseFailure'].includes(event)) await aside(() => forgetEndedRequests(store, sessionId));
  if (['postToolUse', 'postToolUseFailure'].includes(event) &&
      rawNormalized.toolName !== 'ask_user') {
    preloadedSession = await readJson(store.sessionPath(sessionId), { optional: true });
    if (preloadedSession?.workItemId) {
      assuranceToken = await store.markAssurancePending(preloadedSession.workItemId,
        `Recheck candidate after ${event}:${rawNormalized.toolName ?? 'unknown-tool'}`);
    }
  }
  let normalized;
  try {
    normalized = await normalizeCommandHook(rawNormalized);
  } catch (error) {
    if (preloadedSession?.workItemId) {
      try {
        await invalidateEnvironmentAssurance(store, preloadedSession.workItemId,
          ['DEV', 'STAGING'],
          `Shell normalization failed after tool execution (${error.code ?? 'ERROR'})`);
      } catch {
        await store.markAssurancePending(preloadedSession.workItemId,
          `Shell normalization and environment invalidation failed (${error.code ?? 'ERROR'})`,
          { forceNewCycle: true });
      }
    }
    throw error;
  }
  if (event === 'sessionStart' && options.continues) {
    const session = await readDocReviewSession(store, sessionId);
    return { additionalContext: `${BASE_CONTEXT(store.host)}${autonomousSessionStartContext(session, startGuides(store, session))}` };
  }
  if (['sessionStart', 'preCompact', 'sessionEnd'].includes(event)) {
    const startupToken = event === 'sessionStart' ? await markDocReviewStartup(store, sessionId) : null;
    await store.invalidateSession(sessionId, event, startupToken ?
      () => docReviewStartupIsCurrent(store, sessionId, startupToken) : undefined, SESSION_LOCK);
    if (event === 'sessionStart') {
      const source = typeof payload?.source === 'string' ? payload.source : 'startup';
      let autoContext = '';
      if (options.awaitsFirstMessage) {
        await updateJson(store.sessionPath(sessionId), newSession(sessionId), async session => {
          if (await docReviewStartupIsCurrent(store, sessionId, startupToken)) {
            session.awaitsFirstMessage = { token: startupToken, source };
          }
          return session;
        }, SESSION_LOCK);
      } else {
        const settings = options.startup ?? typedMode(store, payload?.initialPrompt);
        autoContext = await decideSessionMode(store, sessionId, reviewerSettings(store, settings), { startupToken, source });
      }
      return { additionalContext: `${BASE_CONTEXT(store.host)}${autoContext}` };
    }
    return {};
  }
  if (event === 'userPromptSubmitted') {
    const prompt = normalized.prompt;
    requireThat(typeof prompt === 'string', 'HOOK', 'userPromptSubmitted requires the actual user prompt');
    if (store.host.isOwnMessage(prompt)) return {};
    const timestamp = typeof normalized.timestamp === 'number' ?
      new Date(normalized.timestamp).toISOString() :
      normalized.timestamp ?? now(store.clock);
    await persistReceipt(store, { sessionId, source: 'userPromptSubmitted', input: store.host.typedMessage(prompt), timestamp },
      'supported-input-hook');
    const { awaitsFirstMessage: awaited } = await readJson(store.sessionPath(sessionId));
    const context = awaited && await decideSessionMode(store, sessionId, reviewerSettings(store, typedMode(store, prompt)),
      { startupToken: awaited.token, source: awaited.source, firstMessage: true });
    return context ? { additionalContext: context.trim() } : {};
  }
  if (event === 'postToolUse' && normalized.toolName === 'ask_user') {
    const result = normalized.toolResult?.textResultForLlm ?? normalized.toolResult?.text_result_for_llm;
    requireThat(typeof result === 'string', 'HOOK', 'Unsupported ask_user response payload; use a plain user prompt instead');
    if (store.host.isOwnAnswer(result) || isAutonomousDocReviewActive(await readDocReviewSession(store, sessionId))) return {};
    const answer = store.host.typedAnswer(result);
    if (answer) await persistReceipt(store, { sessionId, source: 'ask_user', input: answer }, 'supported-input-hook');
    return {};
  }
  if (!['postToolUse', 'postToolUseFailure', 'agentStop'].includes(event)) return {};
  if (options.turnEnded) await forgetInputHookRequests(store, sessionId);
  const session = preloadedSession ??
    await readJson(store.sessionPath(sessionId), { optional: true });
  if (!session?.workItemId) return {};
  if (event === 'agentStop') { await pruneWork(store, session.workItemId); return {}; }
  assuranceToken ??= await store.markAssurancePending(session.workItemId,
    `Recheck candidate after ${event}:${normalized.toolName ?? 'unknown-tool'}`);
  let state;
  try {
    state = await store.load(session.workItemId);
  } catch (error) {
    await store.markAssurancePending(session.workItemId,
      `Candidate verification could not load framework state (${error.code ?? 'ERROR'})`,
      { forceNewCycle: true });
    throw error;
  }
  const { hook: delivered, undelivered } = await withDeliveredTask(store, state.records, normalized);
  normalized = delivered;
  const requestFingerprint = fingerprint(rawNormalized.toolName, rawNormalized.toolArgs,
    await canonicalPath(rawNormalized.cwd));
  const matchingOperations = state.records.filter(r => r.type === 'operation' &&
    r.requestFingerprint === requestFingerprint &&
    r.sessionId === sessionId &&
    r.status === 'dispatching' &&
    r.dispatchBound === true &&
    !session.unmanagedFingerprintOverflow &&
    !session.unmanagedRequestFingerprints?.includes(requestFingerprint));
  const operation = matchingOperations.length === 1 ?
    matchingOperations[0] : null;
  if (operation && operation.hostInvocation) {
    const result = await matchHostInvocation(operation.hostInvocation, {
      sessionId, toolName: rawNormalized.toolName,
      toolArgs: rawNormalized.toolArgs, cwd: rawNormalized.cwd,
    });
    if (result.status === 'mismatch') {
      await store.transaction(session.workItemId, tx => {
        const current = tx.get(operation.id);
        if (current.status === 'dispatching') {
          current.status = 'uncertain';
          current.resultGap = result.reason;
          tx.put(current);
        }
      });
    }
  }
  for (const pending of matchingOperations) {
    await recordOperation(store, {
      workItemId: session.workItemId,
      operationId: pending.id,
      status: 'uncertain',
    });
  }
  const reviewTextFields = ['textResultForLlm', 'text_result_for_llm', 'content', 'text', 'output', 'message', 'summary'];
  const reviewTextParts = value => Array.isArray(value) ? value
    .map(item => typeof item === 'string' ? item : item?.text)
    .filter(part => typeof part === 'string') : [];
  const extractReviewTextSources = value => {
    if (!value || typeof value !== 'object') return { groups: [[String(value ?? '')]], blocks: [] };
    const groups = [];
    const blocks = [];
    let primaryField;
    for (const field of reviewTextFields) {
      const entry = value[field];
      const parts = typeof entry === 'string' ? [entry] : reviewTextParts(entry);
      if (parts.length) {
        primaryField ??= field;
        groups.push(parts);
      }
      if (Array.isArray(entry)) {
        for (const item of entry) if (item && typeof item === 'object') blocks.push(item);
      }
    }
    return { groups, blocks, primaryField };
  };
  const parseJsonObjectFromText = raw => {
    if (typeof raw !== 'string') return null;
    let candidate = raw.trim();
    if (!candidate) return null;
    const fence = /^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```\s*$/iu.exec(candidate);
    if (fence) candidate = fence[1].trim();
    if (!candidate.startsWith('{') || !candidate.endsWith('}')) return null;
    try {
      const parsed = JSON.parse(candidate);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };
  const VALID_VERDICTS = new Set(['Passed', 'ChangesRequired', 'Blocked']);
  const NONTERMINAL_REVIEW_STATUSES = new Set(['running', 'pending', 'queued', 'started']);
  const FAILED_REVIEW_STATUSES = new Set(['failed', 'error', 'cancelled', 'canceled', 'timed_out', 'timeout']);
  const COMPLETED_REVIEW_STATUSES = new Set(['completed', 'done', 'finished', 'success', 'succeeded', 'idle']);
  const reviewExecutionState = value => {
    const status = typeof value === 'string' ? value.toLowerCase() : '';
    if (NONTERMINAL_REVIEW_STATUSES.has(status)) return 'running';
    if (FAILED_REVIEW_STATUSES.has(status)) return 'failed';
    if (status === 'interrupted') return 'interrupted';
    if (COMPLETED_REVIEW_STATUSES.has(status)) return 'completed';
    return null;
  };
  const isUnsuccessfulReviewState = state => state === 'failed' || state === 'interrupted';
  const hasDeclaredVerdict = value => value?.verdict !== undefined || VALID_VERDICTS.has(value?.status);
  const hasReviewFields = value => hasDeclaredVerdict(value) ||
    value?.findingsCount !== undefined || value?.findings !== undefined;
  const structuredReviewStates = value => [
    reviewExecutionState(value?.status), ...(value?.background === true ? ['running'] : []),
  ].filter(Boolean);
  const transportAliases = {
    agentId: ['agent_id', 'agentId'],
    agentType: ['agent_type', 'agentType'],
    model: ['model'],
    reasoningEffort: ['reasoning_effort', 'reasoningEffort'],
  };
  const nativeFields = new Map(Object.entries(transportAliases).flatMap(([field, aliases]) =>
    aliases.map(alias => [alias.toLowerCase(), field])));
  nativeFields.set('reasoning effort', 'reasoningEffort');
  nativeFields.set('effort', 'reasoningEffort');
  nativeFields.set('status', 'status');
  const reportedValues = (sources, field) => sources.flatMap(source =>
    transportAliases[field].map(alias => source?.[alias]).filter(value => value !== undefined));
  const agreesWith = (reported, expected) => reported.every(value =>
    typeof value === 'string' && value.length > 0 && value === (expected ?? reported[0]));
  const nativeTurnFrame = /^(?:\r?\n)*\[Turn 0\](?:\r?\n([\s\S]*))?$/u;
  const readNativeReviewTransport = raw => {
    if (typeof raw !== 'string') return null;
    const text = raw.trim();
    const shortAck = /^(?:Agent )?(?:started|running|dispatched) in background \(\s*agent_id:\s*([A-Za-z0-9.:-][A-Za-z0-9._:-]{0,127})\s*\)[.!]?$/iu.exec(text) ??
      /^Agent started in background with agent_id: ([A-Za-z0-9:-](?:[A-Za-z0-9._:-]{0,126}[A-Za-z0-9:-])?)\.(?:\s|$)/u.exec(text);
    if (shortAck) return {
      fields: { agentId: shortAck[1] }, ack: true, status: 'running',
      executionStates: ['running'], invalid: false, diagnostics: [],
    };
    const ack = /^Agent moved to background \(([^()\r\n]*)\)\. The agent is actively working \(([^()\r\n]*)\)/u.exec(text);
    // An agent CLI can end a sub-agent after its answer to free memory. The answer stays readable.
    const collection = !ack && /^Agent (is [^\r\n.]+|completed|failed|was retired after completing its turn[^\r\n.]*)\. ((?=[\w ]+:)[^\r\n]+)(?:\r?\n([\s\S]*))?$/u.exec(text);
    if (!ack && !collection) return null;
    const retired = collection?.[1]?.startsWith('was retired') === true;
    const prefix = retired ? 'completed' : collection?.[1]?.replace(/^is /u, '');
    const prefixStatus = ack || /^(?:(?:currently|actively) )?working\b/u.test(prefix ?? '') ?
      'running' : prefix?.split(/[\s(]/u, 1)[0];
    const executionStates = [reviewExecutionState(prefixStatus)];
    const fields = {};
    const diagnostics = [];
    let invalid = false;
    const header = ack ? `${ack[1]}, ${ack[2]}` : collection[2];
    for (const part of header.split(',')) {
      const match = /^\s*([\w ]+):[ \t]*(.*)$/u.exec(part);
      if (!match) continue;
      const name = match[1].trim().toLowerCase();
      const rawValue = match[2];
      const value = rawValue.trim();
      if (['error', 'reason', 'message'].includes(name)) diagnostics.push(value);
      const field = nativeFields.get(name);
      if (!field) continue;
      const pattern = field === 'agentId' ? /^[A-Za-z0-9._:-]{1,128}$/u :
        field === 'model' ? /^[A-Za-z0-9][A-Za-z0-9._:/-]*$/u : /^[\w.-]+$/u;
      if (Object.hasOwn(fields, field) || !pattern.test(value)) invalid = true;
      fields[field] = field === 'status' ? value.toLowerCase() : value;
      if (field === 'status') executionStates.push(reviewExecutionState(value));
    }
    if (!fields.agentId || (collection && (!fields.agentType || !reviewExecutionState(fields.status)))) invalid = true;
    if (ack && Object.hasOwn(fields, 'status') && !reviewExecutionState(fields.status)) invalid = true;
    const turn = nativeTurnFrame.exec(collection?.[3] ?? '');
    const terminalCollection = ((collection?.[1] === 'completed' || retired) && COMPLETED_REVIEW_STATUSES.has(fields.status)) ||
      (/^is idle(?: \([^\r\n]+\))?$/u.test(collection?.[1] ?? '') && fields.status === 'idle');
    return {
      fields, ack: Boolean(ack), status: ack ? 'running' : fields.status, executionStates, invalid,
      body: turn ? turn[1] ?? '' : undefined, diagnostics, terminalCollection,
    };
  };
  const startsJsonEnvelope = text => /^(?:\{|```(?:json)?(?:\s|$))/iu.test(text.trimStart());
  const finishJsonEnvelope = (parts, end, text) => {
    if (!startsJsonEnvelope(text) || parseJsonObjectFromText(text)) return end;
    let candidate = text;
    for (let index = end; index < parts.length; index++) {
      candidate += `\n${parts[index]}`;
      if (parseJsonObjectFromText(candidate)) return index + 1;
    }
    return end;
  };
  const nextReviewTextPart = (parts, start) => parts.findIndex((part, index) => index >= start && part.trim());
  const partitionReviewText = parts => {
    const first = nextReviewTextPart(parts, 0);
    if (first < 0) return { text: parts.join('\n'), native: null, supplemental: [] };
    let end = first + 1;
    let text = parts.slice(0, end).join('\n');
    let native = readNativeReviewTransport(text);
    let diagnostic;
    // Only an incomplete JSON object or a native turn frame consumes continuation blocks.
    if (native && !native.ack) {
      const next = nextReviewTextPart(parts, end);
      if (native.body === undefined && nativeTurnFrame.test(parts[next] ?? '')) {
        end = next + 1;
        text = parts.slice(0, end).join('\n');
        native = readNativeReviewTransport(text);
      }
      if (native.body !== undefined) {
        if (!native.body.trim()) {
          const body = nextReviewTextPart(parts, end);
          if (body >= 0) {
            end = body + 1;
            text = parts.slice(0, end).join('\n');
            native = readNativeReviewTransport(text);
          }
        }
        const bodyEnd = finishJsonEnvelope(parts, end, native.body);
        if (bodyEnd > end) {
          end = bodyEnd;
          text = parts.slice(0, end).join('\n');
          native = readNativeReviewTransport(text);
        }
      } else if (native.executionStates.includes('failed') && native.diagnostics.length === 0 && next >= 0 &&
          !startsJsonEnvelope(parts[next]) && !readNativeReviewTransport(parts[next])) {
        diagnostic = parts[next];
        end = next + 1;
      }
    } else if (!native) {
      end = finishJsonEnvelope(parts, end, text);
      text = parts.slice(0, end).join('\n');
    }
    return { text, native, diagnostic, supplemental: parts.slice(end) };
  };
  const failureAliases = ['cause', 'error', 'toolError', 'detail', 'reason'];
  const readReviewFailure = (roots, {
    metadataAliases = [], textGroups = [], blocks = [], ackAliasMetadataOnly = false, rootsAreAliases = false,
    readDiagnostics = true,
  } = {}) => {
    const sources = [];
    const executionStates = [];
    const messages = new Set();
    const visitedByRole = { plain: new Map(), block: new Map(), alias: new Map() };
    let invalid = false;
    const visit = (value, includeText, role = 'plain') => {
      const visitChild = child => visit(child, includeText);
      const visitSameRole = child => visit(child, includeText, role);
      if (typeof value === 'string') {
        const native = readNativeReviewTransport(value);
        if (native) {
          sources.push(native.fields);
          executionStates.push(...native.executionStates);
          invalid ||= native.invalid;
          if (!ackAliasMetadataOnly && native.executionStates.includes('failed')) native.diagnostics.forEach(visitChild);
          return;
        }
        const parsed = parseJsonObjectFromText(value);
        if (parsed) return visitSameRole(parsed);
        if (includeText && value.trim()) messages.add(value.trim());
        return;
      }
      if (!value || typeof value !== 'object') return;
      const states = structuredReviewStates(value);
      const declaredVerdict = hasDeclaredVerdict(value);
      if (declaredVerdict) includeText = false;
      const visited = visitedByRole[role];
      const previous = visited.get(value);
      if (previous === true || previous === includeText) return;
      visited.set(value, includeText);
      if (Array.isArray(value)) return value.forEach(visitSameRole);
      failureAliases.forEach(field => visit(value[field], includeText, 'alias'));
      // A statusless verdict cannot establish transport metadata, but its nested blocks can veto it.
      if (!declaredVerdict || states.length || role === 'block' || ackAliasMetadataOnly) sources.push(value);
      if (ackAliasMetadataOnly) return;
      // Alternate representations can contradict the failure but cannot classify it.
      let primary = true;
      for (const field of reviewTextFields) {
        if (role === 'block' && field === 'text') continue;
        const entry = value[field];
        if (typeof entry !== 'string' && (!entry || typeof entry !== 'object')) continue;
        if (Array.isArray(entry) && !entry.length) continue;
        const parts = reviewTextParts(entry);
        if (parts.length) {
          visitTextParts(parts, includeText && primary);
          entry.forEach(visitBlockMetadata);
        } else {
          visit(entry, includeText && primary);
        }
        primary = false;
      }
    };
    const visitTextParts = (parts, includeText) => {
      while (parts.length) {
        const part = partitionReviewText(parts);
        visit(part.text, includeText);
        visit(part.diagnostic, includeText);
        parts = part.supplemental;
        includeText = false;
      }
    };
    const visitBlockMetadata = item => {
      if (item && typeof item === 'object') visit(item, false, typeof item.text === 'string' ? 'block' : 'plain');
    };
    roots.forEach(root => visit(root, readDiagnostics && !ackAliasMetadataOnly, rootsAreAliases ? 'alias' : 'plain'));
    metadataAliases.forEach(alias => visit(alias, false, 'alias'));
    textGroups.forEach(parts => visitTextParts(parts, false));
    blocks.forEach(visitBlockMetadata);
    return { sources, executionStates, text: [...messages].join(': '), invalid };
  };
  const adviseReviewFallback = async failed => {
    await store.clearAssurancePending(session.workItemId, assuranceToken);
    const model = failed.fallbackModel ? `model=${failed.fallbackModel}` : 'no model override';
    return {
      additionalContext: `Automatic document review ${failed.attemptId} encountered ${failed.fallbackCategory}. Start the same review once more in the same way. The framework then starts it with ${model}, no reasoning_effort override. A failed retry is Blocked.`,
    };
  };
  const settleReviewRuntimeFailure = async (error, correlation) => {
    const failed = await failOpenDocReviewAttempt(store, session.workItemId, sessionId, error, correlation);
    if (failed?.retryFallback) return adviseReviewFallback(failed);
    if (failed?.blocked) {
      await store.clearAssurancePending(session.workItemId, assuranceToken);
      return {
        additionalContext: `Automatic document review attempt ${failed.attemptId} failed at runtime and was recorded as Blocked; prior passing reviews and dependent delegated approvals for this scope were invalidated.`,
      };
    }
    if (failed?.queuedForRecovery) {
      return {
        additionalContext: `Automatic document review attempt ${failed.attemptId} failed while recovery was in progress; the failure was durably queued and will be settled during sdlc resume before delegated advancement is permitted.`,
      };
    }
    return null;
  };
  const normalizeReviewEnvelope = (result, { collectionAgentId, dispatch, isBackgroundMode }) => {
    const { groups: [primaryParts = [], ...alternateGroups], blocks, primaryField } =
      extractReviewTextSources(result);
    const { text: primaryText, native: nativeEnvelope, diagnostic, supplemental: trailingParts } =
      partitionReviewText(primaryParts);
    const hostText = [result?.textResultForLlm, result?.text_result_for_llm]
      .find(value => typeof value === 'string');
    const native = nativeEnvelope?.ack === !collectionAgentId ? nativeEnvelope : null;
    const matchesCollection = Boolean(collectionAgentId && native?.fields.agentId === collectionAgentId);
    const parsedEnvelope = parseJsonObjectFromText(native ?
      (matchesCollection ? native.body : null) : primaryText);
    const outerStatus = typeof result?.status === 'string' ? result.status : '';
    const innerStatus = typeof parsedEnvelope?.status === 'string' ? parsedEnvelope.status : '';
    const structuredStatus = outerStatus.toLowerCase();
    const outerExecutionState = reviewExecutionState(outerStatus);
    const failureCallback = event === 'postToolUseFailure';
    const innerExecutionState = native ? null : reviewExecutionState(innerStatus);
    const innerAcknowledgment = innerExecutionState === 'running' ||
      (!nativeEnvelope && parsedEnvelope?.background === true);
    const acknowledgedRunning = result?.background === true || innerAcknowledgment;
    const statuses = [outerStatus, nativeEnvelope?.status, !native && innerStatus, acknowledgedRunning && 'running']
      .filter(Boolean).map(status => status.toLowerCase());
    const statusLower = statuses.find(status => FAILED_REVIEW_STATUSES.has(status)) ??
      statuses.find(status => reviewExecutionState(status)) ?? '';
    const executionState = reviewExecutionState(statusLower);
    const outerHostFailure = isUnsuccessfulReviewState(outerExecutionState);
    const innerHostFailure = isUnsuccessfulReviewState(innerExecutionState);
    const nativeFailure = native?.executionStates.some(isUnsuccessfulReviewState) === true;
    const outerAgentId = result?.agent_id ?? result?.agentId;
    const echoedCollection = Boolean(collectionAgentId && outerAgentId === collectionAgentId);
    const wrappedReviewFields = !native && hasReviewFields(parsedEnvelope);
    const resultDeclaresVerdict = hasDeclaredVerdict(result);
    const parsedDeclaresVerdict = hasDeclaredVerdict(parsedEnvelope);
    const primaryIds = reportedValues(nativeEnvelope ? [] : [parsedEnvelope], 'agentId');
    // An explicit execution status is transport metadata even when the envelope carries a verdict.
    const structuredPrimary = !nativeEnvelope && parsedEnvelope && (innerExecutionState || innerAcknowledgment ||
      (!parsedDeclaresVerdict &&
        Object.values(transportAliases).some(aliases => aliases.some(alias => Object.hasOwn(parsedEnvelope, alias)))));
    const correlatedOuterCompletion = !failureCallback && outerExecutionState === 'completed';
    const correlatedNativeCompletion = matchesCollection && !native.invalid &&
      native.executionStates[0] === 'completed' && COMPLETED_REVIEW_STATUSES.has(native.status);
    const correlatedCompletion = correlatedOuterCompletion || correlatedNativeCompletion ||
      (!failureCallback && innerExecutionState === 'completed');
    // A wrapper or a saved collection handle separates outer model metadata from the verdict.
    const unreportedTransportCompletion = !failureCallback && outerExecutionState === null &&
      (wrappedReviewFields || (Boolean(collectionAgentId) && hasReviewFields(result)));
    // Only the primary host envelope can supply a collectable handle.
    const parsedAck = innerAcknowledgment || !parsedDeclaresVerdict ? parsedEnvelope : null;
    const effectiveAgentId = nativeEnvelope?.fields.agentId ?? outerAgentId ??
      parsedAck?.agent_id ?? parsedAck?.agentId ?? null;
    const backgroundDispatch = !collectionAgentId && (!executionState || executionState === 'running') && (
        executionState === 'running' ||
        (isBackgroundMode && !resultDeclaresVerdict && !parsedDeclaresVerdict &&
          typeof effectiveAgentId === 'string' &&
          (result?.background === true || parsedEnvelope?.background === true || !primaryText.trim() ||
            Boolean(parsedEnvelope) || /\b(?:started|running|dispatched) in background\b/iu.test(primaryText)))
      );
    const structuredHostResult = outerExecutionState !== null ||
      (Boolean(outerAgentId) && (Boolean(collectionAgentId) || result.background === true));
    const wrappedResult = hostText !== undefined || nativeEnvelope || backgroundDispatch || structuredHostResult ||
      wrappedReviewFields || structuredPrimary;
    const explicitHostFailure = outerHostFailure || innerHostFailure || nativeFailure;
    const includeResultFailure = explicitHostFailure || (failureCallback && !resultDeclaresVerdict);
    const readResultAliasDiagnostics = wrappedResult || includeResultFailure;
    const validateOuterTransport = readResultAliasDiagnostics || unreportedTransportCompletion;
    const resultFailureAliases = failureAliases.map(field => result?.[field]);
    const wrappedFailureAliases = !nativeEnvelope && parsedEnvelope ?
      failureAliases.map(field => parsedEnvelope[field]) : [];
    // Statusless verdicts do not establish transport identity, but their wrapper metadata can veto it.
    const decodedText = !nativeEnvelope && parsedEnvelope ?
      extractReviewTextSources(parsedEnvelope) : { groups: [], blocks: [] };
    const nativeModel = matchesCollection ? native.fields.model : undefined;
    const outerReportedModel = correlatedCompletion || unreportedTransportCompletion ? result?.model : undefined;
    const terminalReportedModel = nativeModel ?? outerReportedModel ??
      (structuredPrimary ? parsedEnvelope.model : undefined);
    const primaryFailure = readReviewFailure(includeResultFailure ? [primaryText, diagnostic] : [], {
      readDiagnostics: !resultDeclaresVerdict || (primaryField !== 'message' && primaryField !== 'summary'),
    });
    const errors = readReviewFailure([
      payload?.error, payload?.toolError, payload?.reason,
      ...(readResultAliasDiagnostics ? resultFailureAliases : []),
      ...(innerHostFailure ? wrappedFailureAliases : []),
    ], {
      metadataAliases: innerHostFailure ? [] : wrappedFailureAliases,
      rootsAreAliases: true,
      readDiagnostics: failureCallback || explicitHostFailure,
    });
    const inspectAcknowledgment = !collectionAgentId && (backgroundDispatch || acknowledgedRunning);
    // Supplemental metadata can veto a verdict or handle, but cannot supply a rejection reason.
    const supplemental = readReviewFailure([], {
      metadataAliases: readResultAliasDiagnostics ? [] : resultFailureAliases,
      textGroups: [trailingParts, ...alternateGroups, ...decodedText.groups],
      blocks: [...blocks, ...decodedText.blocks],
    });
    const primarySources = [
      ...(validateOuterTransport ? [result] : []),
      ...(nativeEnvelope ? [nativeEnvelope.fields] : structuredPrimary ? [parsedEnvelope] : []),
      ...primaryFailure.sources,
    ];
    const supplementalSources = [
      ...supplemental.sources,
      ...errors.sources,
    ];
    const reportedStates = ({ executionStates, sources }) =>
      [...executionStates, ...sources.flatMap(structuredReviewStates)].filter(Boolean);
    const errorStates = reportedStates(errors);
    const supplementalStates = [...reportedStates(supplemental), ...errorStates];
    // The notification rules out success or running but does not override a reported interruption.
    const callbackInterrupted = (executionState ?? (errorStates.includes('interrupted') ? 'interrupted' : null)) ===
      'interrupted';
    const callbackState = failureCallback ? (callbackInterrupted ? 'interrupted' : 'failed') : null;
    const primaryStates = new Set([
      callbackState,
      outerExecutionState,
      innerExecutionState,
      ...(acknowledgedRunning ? ['running'] : []),
      ...(nativeEnvelope?.executionStates ?? []),
      ...primaryFailure.executionStates,
      ...primarySources.flatMap(structuredReviewStates),
    ].filter(Boolean));
    const executionStates = new Set([...primaryStates, ...supplementalStates]);
    const allowsExecutionState = expected =>
      executionStates.size === 0 || (executionStates.size === 1 && executionStates.has(expected));
    const matchesTransport = (sources, additionalIds = [], expectedModel = dispatch?.model) =>
      agreesWith([...reportedValues(sources, 'agentId'), ...additionalIds], collectionAgentId) &&
      agreesWith(reportedValues(sources, 'agentType'), dispatch?.agentType) &&
      agreesWith(reportedValues(sources, 'model'), expectedModel) &&
      agreesWith(reportedValues(sources, 'reasoningEffort'), dispatch?.effort);
    const primaryCollectionUnambiguous = !nativeEnvelope?.invalid && primaryStates.size <= 1 &&
      agreesWith([...reportedValues(primarySources, 'agentId'), ...primaryIds], collectionAgentId) &&
      agreesWith(reportedValues(primarySources, 'model'));
    const primaryCompletion = (correlatedCompletion && primaryStates.has('completed')) ||
      (unreportedTransportCompletion && primaryStates.size === 0);
    // An exact completed collection's independently wrong model still blocks if echoed in supplemental metadata.
    const primaryModelMismatch = Boolean(collectionAgentId && primaryCollectionUnambiguous && primaryCompletion &&
      typeof dispatch?.model === 'string' && typeof terminalReportedModel === 'string' &&
      dispatch.model !== terminalReportedModel && matchesTransport(primarySources, primaryIds, terminalReportedModel));
    const allSources = [...primarySources, ...supplementalSources];
    const identitiesAgree = matchesTransport(allSources, primaryIds);
    // Explicit ACK aliases can veto a handle but cannot classify a terminal response.
    const ackMetadata = inspectAcknowledgment && !failureCallback ?
      readReviewFailure([...resultFailureAliases, ...wrappedFailureAliases], { ackAliasMetadataOnly: true }) : null;
    const ackSources = [...supplementalSources, ...(ackMetadata?.sources ?? [])];
    const ackAliasVeto = ackMetadata && (ackMetadata.invalid ||
      !matchesTransport(ackSources) ||
      Object.keys(transportAliases).some(field => {
        const aliases = reportedValues(ackSources, field);
        return aliases.length > 0 && !agreesWith([
          ...reportedValues(primarySources, field), ...(field === 'agentId' ? primaryIds : []), ...aliases,
        ]);
      }) ||
      [...ackMetadata.executionStates, ...ackMetadata.sources.flatMap(structuredReviewStates)]
        .some(state => state !== 'running'));
    const supplementalAgrees = primaryModelMismatch ?
      matchesTransport(allSources, primaryIds, terminalReportedModel) : matchesTransport(supplementalSources);
    const expectedState = callbackState ?? executionState ??
      (backgroundDispatch ? 'running' : hasReviewFields(result) || hasReviewFields(parsedEnvelope) ? 'completed' : null);
    const supplementalVeto = errors.invalid || supplemental.invalid || ackAliasVeto ||
      supplementalStates.some(state => state !== expectedState) ||
      !supplementalAgrees ||
      (!identitiesAgree && matchesTransport(primarySources, primaryIds));
    const identityMatches = !nativeEnvelope?.invalid && !primaryFailure.invalid && !supplementalVeto &&
      executionStates.size <= 1 && identitiesAgree;
    const verdicts = [result?.verdict, parsedEnvelope?.verdict,
      ...[outerStatus, innerStatus].filter(status => VALID_VERDICTS.has(status))]
      .filter(value => value !== undefined);
    const counts = [result?.findingsCount, parsedEnvelope?.findingsCount]
      .filter(value => value !== undefined);
    const outerFindings = result?.findings;
    const innerFindings = parsedEnvelope?.findings;
    const findings = outerFindings === undefined ? innerFindings : innerFindings === undefined ? outerFindings :
      Array.isArray(outerFindings) && Array.isArray(innerFindings) &&
      outerFindings.length === innerFindings.length &&
      outerFindings.every((finding, index) => finding === innerFindings[index]) ? outerFindings : null;
    const [status] = verdicts;
    const [findingsCount] = counts;
    const verdict = identityMatches && allowsExecutionState('completed') &&
      VALID_VERDICTS.has(status) && verdicts.every(value => value === status) &&
      Number.isSafeInteger(findingsCount) && findingsCount >= 0 &&
      counts.every(value => value === findingsCount) &&
      (status !== 'Passed' || findingsCount === 0) &&
      (status !== 'ChangesRequired' || findingsCount > 0) ?
      { status, findingsCount, ...(findings !== undefined ? { findings } : {}) } : null;
    // A correlated terminal model can invalidate an inherited dispatch without confirming the effective model.
    const terminalModel = dispatch?.model === null && verdict && !failureCallback && !backgroundDispatch &&
      terminalReportedModel !== undefined ? {
        value: terminalReportedModel,
        canConfirm: nativeModel !== undefined ?
          native.terminalCollection && !native.diagnostics.length &&
            (!outerStatus || COMPLETED_REVIEW_STATUSES.has(structuredStatus)) :
          outerReportedModel !== undefined && correlatedOuterCompletion && wrappedReviewFields &&
            (!collectionAgentId || echoedCollection),
      } : null;
    const failureText = failureCallback || explicitHostFailure ?
      [primaryFailure.text, errors.text].filter(Boolean).join(': ') : '';
    return {
      verdict,
      undelivered: saysUndelivered(native ? native.body ?? '' : primaryText),
      terminalModel,
      effectiveAgentId,
      backgroundDispatch: identityMatches && backgroundDispatch && allowsExecutionState('running'),
      running: executionStates.has('running'),
      identityMatches,
      supplementalVeto,
      reportedFailure: explicitHostFailure || [...executionStates].some(isUnsuccessfulReviewState),
      hostFailed: explicitHostFailure,
      correlatedHostFailure: (matchesCollection && nativeFailure) || (outerHostFailure && echoedCollection) ||
        (innerHostFailure && Boolean(collectionAgentId) && primaryIds.includes(collectionAgentId)),
      failureText,
      rejectionText: executionStates.has('interrupted') ? '' : failureText,
    };
  };
  const preparedReviewAttempt = correlation => {
    const attemptId = extractDocReviewAttemptId(correlation.attemptId, correlation.prompt);
    const attempt = state.records.find(record => record.id === attemptId);
    return attempt?.sessionId === sessionId && attempt.workItemId === session.workItemId &&
      matchesPreparedReviewDispatch(attempt, correlation.dispatch) ? attempt : null;
  };
  const actualModelOf = async ({ collectionAgentId, ranModel }) => ranModel ?? options.ranModel ??
    store.host.ranModel?.({ home: store.home, sessionId, toolCallId: payload.toolCallId, agentId: collectionAgentId });
  // If the framework passed on the session's own model, the CLI's report may name another one.
  const readEnvelope = (correlation, attempt) => normalizeReviewEnvelope(normalized.toolResult,
    attempt && passesSessionModel(attempt) ? { ...correlation, dispatch: { ...correlation.dispatch, model: null } } : correlation);
  const settleCompletedReviewResult = async (envelope, correlation) => {
    let conflict;
    const {
      verdict,
      terminalModel,
      effectiveAgentId: bgAgentId,
      backgroundDispatch: isBackgroundDispatch,
      identityMatches,
      supplementalVeto,
      reportedFailure,
      hostFailed,
      correlatedHostFailure,
      failureText,
      rejectionText,
    } = envelope;
    if (supplementalVeto || (reportedFailure && !identityMatches)) return null;
    const attemptId = extractDocReviewAttemptId(correlation.attemptId, correlation.prompt);
    if (isBackgroundDispatch && preparedReviewAttempt(correlation) && typeof bgAgentId === 'string' &&
        /^[A-Za-z0-9.:-][A-Za-z0-9._:-]{0,127}$/u.test(bgAgentId)) {
      try {
        await updateJson(store.sessionPath(sessionId), {}, current => {
          if (current.workItemId !== session.workItemId) return current;
          const map = current.backgroundDocReviewAgents && typeof current.backgroundDocReviewAgents === 'object' ?
            { ...current.backgroundDocReviewAgents } : {};
          if (Object.hasOwn(map, bgAgentId)) return current;
          map[bgAgentId] = { attemptId, dispatch: correlation.dispatch,
            ...(options.ranModel ? { ranModel: options.ranModel } : {}) };
          const keys = Object.keys(map);
          while (keys.length > 32) delete map[keys.shift()];
          current.backgroundDocReviewAgents = map;
          return current;
        }, SESSION_LOCK);
        return null;
      } catch (error) {
        if (error.code !== 'LOCK_BUSY') throw error;
      }
    }
    if (correlation.failureOnly && !hostFailed) return null;
    if (hostFailed) {
      const rejectionCorrelated = correlation.collectionAgentId ? correlatedHostFailure : hostFailed;
      return settleReviewRuntimeFailure(
        failureText || 'Review subagent reported unsuccessful terminal execution',
        { ...correlation, rejectionReason: correlation.failureOnly || !rejectionCorrelated ? '' : rejectionText },
      );
    }
    if (verdict && !isBackgroundDispatch) {
      if (!correlation.collectionAgentId) {
        const currentAttempt = preparedReviewAttempt(correlation);
        if (currentAttempt && Object.values(reviewSession.backgroundDocReviewAgents ?? {}).some(entry =>
          entry?.attemptId === attemptId && matchesPreparedReviewDispatch(currentAttempt, entry.dispatch))) return null;
      }
      try {
        const observed = await recordObservedReviewVerdict(store, session.workItemId, sessionId, attemptId, verdict,
          correlation.dispatch, terminalModel, await actualModelOf(correlation));
        const planned = observed?.modelConfirmedByHost && plannedReviewModel(preparedReviewAttempt(correlation));
        const otherModel = planned ? `The reviewer of ${attemptId} ran on ${observed.actualModel} instead of ${planned}. The record says so. ` : '';
        if (observed?.waitingFor) {
          await store.clearAssurancePending(session.workItemId, assuranceToken);
          return { additionalContext: `The result of ${correlation.dispatch.agentType} is recorded. This review also needs that of ${
            observed.waitingFor.join(' and ')}. Record the verdict and fix findings only after all of them have answered.` };
        }
        if (otherModel && !observed.findingsPartial) {
          await store.clearAssurancePending(session.workItemId, assuranceToken);
          return { additionalContext: otherModel.trim() };
        }
        if (observed?.findingsPartial) {
          await store.clearAssurancePending(session.workItemId, assuranceToken);
          return {
            additionalContext: `${otherModel}Review ${attemptId} reported ${observed.findingsCount} blocking findings, but some details could not be retained (${observed.findingsOmitted} omitted; others may be redacted or shortened). Fix every finding from the reviewer's reply now. The next review covers the complete scope.`,
          };
        }
        return null;
      } catch (error) {
        if (!['ID_CONFLICT', 'PROVENANCE'].includes(error.code)) throw error;
        conflict = error.message;
      }
    }
    if (!isBackgroundDispatch && !verdict && identityMatches && envelope.undelivered) {
      await store.clearAssurancePending(session.workItemId, assuranceToken);
      return { additionalContext: undeliveredNote(preparedReviewAttempt(correlation)?.sequence) };
    }
    if (attemptId) {
      const failed = await failOpenDocReviewAttempt(
        store,
        session.workItemId,
        sessionId,
        !identityMatches ? 'Review subagent identity conflicted with the correlated review' :
          isBackgroundDispatch ? 'Review subagent returned no collectable background handle' :
          verdict ? conflict ?? 'Reviewer dispatch or verdict conflicted with the prepared attempt' :
          'Review subagent completed without a valid verdict (Passed|ChangesRequired|Blocked)',
        correlation,
      );
      if (failed?.blocked) {
        await store.clearAssurancePending(session.workItemId, assuranceToken);
        return {
          additionalContext: `Automatic document review attempt ${failed.attemptId} completed without a valid verdict or matching dispatch and was recorded as Blocked${conflict ? ` (${conflict})` : ''}; prior passing reviews and dependent delegated approvals for this scope were invalidated.`,
        };
      }
      if (failed?.queuedForRecovery) {
        return {
          additionalContext: `Automatic document review attempt ${failed.attemptId} completed without a valid verdict or matching dispatch while recovery was in progress; the failure was durably queued and will be settled during sdlc resume before delegated advancement is permitted.`,
        };
      }
    }
    return null;
  };
  const reviewSession = ['task', 'read_agent'].includes(normalized.toolName) ?
    await readDocReviewSession(store, sessionId) : null;
  const trustedReviewCallback = reviewSession?.workItemId === session.workItemId &&
    !reviewSession.unmanagedInputHookRequests?.length && !reviewSession.unmanagedInputHookOverflow;
  const activeGeneration = activeStartupGeneration(reviewSession);
  const isCurrentReviewAttempt = attempt => activeGeneration?.enabled === true &&
    attempt.startupGenerationId === activeGeneration.generationId &&
    attempt.startupConfigDigest === activeGeneration.configDigest;
  const reviewTask = trustedReviewCallback && (isReadOnlyReviewTask(normalized) ||
    await matchesSelectedReviewDispatch(store, normalized, { allowInvalidBreadth: true }));
  const taskCorrelation = trustedReviewCallback && normalized.toolName === 'task' ? {
    attemptId: normalized.toolArgs?.attemptId ?? null,
    prompt: normalized.toolArgs?.prompt ?? '',
    dispatch: reviewDispatchFromToolArgs(normalized.toolArgs),
    isBackgroundMode: normalized.toolArgs?.mode === 'background',
  } : null;
  const taskAttempt = taskCorrelation && preparedReviewAttempt(taskCorrelation);
  const delayedTask = Boolean(taskAttempt && !isCurrentReviewAttempt(taskAttempt));
  let mismatchNote = undelivered ? undeliveredNote(undelivered) : '';
  if (event === 'postToolUse' && taskCorrelation && !taskAttempt) {
    const attemptId = extractDocReviewAttemptId(taskCorrelation.attemptId, taskCorrelation.prompt);
    const attempt = state.records.find(record => record.id === attemptId && record.sessionId === sessionId);
    const reason = attempt && reviewDispatchMismatch(attempt, taskCorrelation.dispatch);
    if (reason) {
      mismatchNote = `The result of this reviewer does not count for review ${attemptId}: ${reason}. Start the reviewer again with the line and the agent type that \`prepare\` returned.`;
      await noteInSession(store, sessionId, { reviewMismatch: { attemptId, reason } });
    }
  }
  if (reviewTask || (delayedTask && taskAttempt.reviewer)) {
    const envelope = readEnvelope(taskCorrelation, taskAttempt);
    if (event === 'postToolUse') {
      const settled = await settleCompletedReviewResult(envelope, { ...taskCorrelation, failureOnly: delayedTask });
      if (settled) return settled;
    } else if (event === 'postToolUseFailure' && envelope.identityMatches) {
      const settled = await settleReviewRuntimeFailure(
        envelope.failureText || 'Review subagent failed at runtime (postToolUseFailure)',
        { ...taskCorrelation, rejectionReason: delayedTask ? '' : envelope.rejectionText },
      );
      if (settled) return settled;
    }
  }
  if (trustedReviewCallback && normalized.toolName === 'read_agent') {
    const { agent_id: nativeId, agentId: alternateId } = normalized.toolArgs ?? {};
    const readAgentId = nativeId ?? alternateId;
    const backgroundAgents = reviewSession.backgroundDocReviewAgents ?? {};
    const bgEntry = typeof readAgentId === 'string' &&
      (nativeId === undefined || alternateId === undefined || nativeId === alternateId) &&
      Object.hasOwn(backgroundAgents, readAgentId) ? backgroundAgents[readAgentId] : null;
    const attempt = bgEntry?.attemptId && preparedReviewAttempt(bgEntry);
    if (attempt) {
      const failureOnly = !isCurrentReviewAttempt(attempt);
      const correlation = { ...bgEntry, collectionAgentId: readAgentId, failureOnly };
      const envelope = readEnvelope(correlation, attempt);
      // A failed collection call does not prove an old-generation agent itself failed.
      const admissible = failureOnly ? envelope.identityMatches && envelope.correlatedHostFailure :
        envelope.identityMatches || (event === 'postToolUse' && !envelope.reportedFailure);
      const collectionFailure = event === 'postToolUseFailure' && !failureOnly;
      if (!envelope.supplementalVeto && admissible && !envelope.running) {
        const settled = collectionFailure ? await settleReviewRuntimeFailure(
          envelope.failureText || 'Background review agent collection failed (postToolUseFailure)',
          { ...bgEntry, rejectionReason: envelope.correlatedHostFailure ? envelope.rejectionText : '' },
        ) : await settleCompletedReviewResult(envelope, correlation);
        if (settled || !failureOnly) {
          await updateJson(store.sessionPath(sessionId), {}, current => {
            const entry = current.backgroundDocReviewAgents?.[readAgentId];
            if (entry && digest(entry) === digest(bgEntry)) delete current.backgroundDocReviewAgents[readAgentId];
            return current;
          }, SESSION_LOCK);
        }
        if (settled) return settled;
      }
    }
  }
  if (['postToolUse', 'postToolUseFailure'].includes(event)) {
    const cycle = currentCycle(state.records, state.checkpoint);
    if (cycle) {
      const member = state.metadata.members.find(item => item.repositoryId === session.repositoryId);
      if (member) {
        // The recheck stays open, and `sdlc resume` compares the files. Nothing says that they changed.
        const stillOpen = error => ({ additionalContext: `${mismatchNote && `${mismatchNote} `}AI SDLC could not check the candidate after the tool action, because the work item is ${
          error.code === 'RECOVERY' ? 'not restored yet' : 'in use'}. Previous results are kept. Run sdlc resume next; it checks the files.` });
        let cause = 'Observed tool completion; rechecked candidate and Test Plan identity';
        let actions = [];
        let unknownEnvironmentRisk = false;
        try {
          const configuration = await loadConfig(state.metadata,
            member.repositoryId);
          const classified = await classifyTool(store, normalized, state,
            member, configuration);
          const resolutions = classified.map(action =>
            resolveActionEnvironment(action, configuration));
          actions = resolutions.map(resolution => resolution.action);
          if (resolutions.some(resolution => !resolution.resolved)) {
            unknownEnvironmentRisk = true;
          }
          if (actions.some(action => ['code', 'configuration', 'document'].includes(action.class))) {
            cause = 'Observed implementation/test/configuration mutation';
          } else if (actions.some(action => action.class === 'unknown')) {
            cause = 'Observed unmanaged tool action; conservatively rechecked candidate identity';
            unknownEnvironmentRisk = true;
          }
        } catch (error) {
          cause = `Tool classification was unavailable (${error.code ?? 'ERROR'}); conservatively rechecked candidate identity`;
          unknownEnvironmentRisk = !isReadOnlyHook(normalized);
        }
        const environmentUncertainty = unknownEnvironmentRisk ? ['DEV', 'STAGING'] :
          actions.flatMap(action =>
          action.class === 'deploy' || action.class === 'pipeline' ||
          action.implicitEnvironments?.length ?
            [action.environment, ...(action.stages ?? []),
              ...(action.implicitEnvironments ?? [])].filter(Boolean) : []);
        if (environmentUncertainty.length &&
            (!operation?.environmentBoundaryApplied ||
              unknownEnvironmentRisk)) {
          try {
            await whenRecovered(store, session.workItemId, () => invalidateEnvironmentAssurance(store, session.workItemId,
              environmentUncertainty,
              'Observed deployment-capable tool action without attempt-specific result identity'));
          } catch (error) {
            // With the recheck still open, `sdlc resume` resets the environments.
            if (isHeld(error)) return stillOpen(error);
            await store.markAssurancePending(session.workItemId,
              `Environment invalidation failed (${error.code ?? 'ERROR'})`,
              { forceNewCycle: true });
            throw error;
          }
        }
        let result;
        try {
          result = await whenRecovered(store, session.workItemId, () => startCycle(store, {
            workItemId: session.workItemId, sessionId, configDigest: cycle.configDigest, cause, assuranceToken }));
        } catch (error) {
          if (isHeld(error)) return stillOpen(error);
          await invalidateCycleAssurance(store, session.workItemId,
            `Candidate verification failed after tool execution (${error.code ?? 'ERROR'})`);
          return { additionalContext: `${mismatchNote && `${mismatchNote} `}AI SDLC could not re-derive the candidate or Test Plan after the tool action. Previous tests, artifacts, deployments and ${reviewCommand} are now historical/unverified. Repair the artifacts and start a new validation cycle; the completed tool action was not blocked.` };
        }
        if (result.reset) return { additionalContext: result.cycle.automaticReview ?
          'Validation inputs changed: run the unit-first local checkpoint and independently review the new candidate. Previous results are historical; no remote pipelines were queued.' :
          `Candidate or Test Plan changed: current tests reset to NotRun and prior ${reviewCommand} evidence is stale. Run the full local unit suite first, then remaining local tests and ${reviewCommand}. No remote pipelines were queued.` };
        const reminder = event === 'postToolUse' && await remindOfReview(store, session, normalized);
        if (reminder) return { additionalContext: `${mismatchNote && `${mismatchNote} `}${reminder}` };
      }
    } else {
      await store.clearAssurancePending(session.workItemId, assuranceToken);
    }
  }
  return mismatchNote ? { additionalContext: mismatchNote } : {};
}
