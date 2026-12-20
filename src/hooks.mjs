import path from 'node:path';
import * as fs from 'node:fs/promises';
import { LIMITS, digest, fingerprint, id, installedClaudeCommand, now, object,
  persistedJsonBytes, requireThat, safeRecord, text } from './core.mjs';
import { canonicalPath, currentHostDigest, immutableJson, isLocalPidDead, readJson,
  updateJson, withLock, writeJson } from './files.mjs';
import { CLAUDE_HOOK_EVENTS, HOSTS, statOrMissing } from './hosts.mjs';
import { SHELL_FAMILIES } from './platform.mjs';
import { classifyTool, isReadOnlyHook, normalizeCommandHook,
  normalizeHook, publicHookInvocationEvents } from './gate.mjs';
import { pruneWork, recordOperation } from './operations.mjs';
import { currentCycle } from './authority.mjs';
import { invalidateCycleAssurance, invalidateEnvironmentAssurance, startCycle } from './validation.mjs';
import { loadConfig } from './artifacts.mjs';
import { resolveActionEnvironment } from './policy.mjs';
import { matchHostInvocation } from './host-invocations.mjs';

async function persistReceipt(store, input, captureProvenance, guardObservation) {
  object(input, ['sessionId', 'source', 'input', 'timestamp', 'pendingDecisionId', 'sourceRef'],
    ['sessionId', 'source', 'input']);
  requireThat(['userPromptSubmitted', 'ask_user'].includes(input.source), 'PROVENANCE', 'Unsupported input source; documents and agent-authored text cannot authorize work');
  id(input.sessionId);
  text(input.input, 'complete user input', LIMITS.input);
  const sessionFile = store.sessionPath(input.sessionId);
  let receipt;
  await updateJson(sessionFile, { schemaVersion: 1, revision: 0, sessionId: input.sessionId, orientationGeneration: 1, acknowledgedToken: null }, async session => {
    if (guardObservation && (hasActiveInputHookGuard(session) ||
      !await guardObservationStillCurrent(store, input.sessionId, guardObservation))) {
      requireThat(false, 'PROVENANCE', 'Claude input provenance changed during receipt capture');
    }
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
  });
  return receipt;
}

export async function captureReceipt(store, input) {
  return store.withRuntimeLease({ mutate: true }, () => persistReceipt(store, input, 'direct-uncredited'));
}

const guardEvents = Object.values(CLAUDE_HOOK_EVENTS);
const shortDigest = value => digest(value).slice(0, 32);
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{32}$/u.test(value);
const union = (...inputs) => [...new Set(inputs.flat())].sort();
const mask = item => item.ev ?? [];
const asynchronous = entry => entry.st === 'b' || entry.st === 'm';
const mirrored = entry => asynchronous(entry) || mask(entry).length > 0;
const guardPath = store => path.join(store.runtime, 'sessions', 'input-guards');
const pendingGuardFile = 'pending-transition.json';
const validPid = value => Number.isInteger(value) && value > 0 && value <= 0x7fffffff;
const guardSessionFile = sessionId => `session-${id(sessionId)}.json`;
const validGuardFile = name => typeof name === 'string' &&
  /^(?:session-[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}|pid-[a-f0-9]{16}-[1-9][0-9]{0,9}|handoff-bg)\.json$/u.test(name);
const emptyGuards = () => ({ schemaVersion: 1, revision: 0, entries: [] });
const emptyHandoff = () => ({ ...emptyGuards(), overflowSessions: [] });
const MAX_GUARD_COUNT = 999999;
const nextCount = value => Math.min(MAX_GUARD_COUNT, value);
const validCount = value => Number.isInteger(value) && value >= 0 && value <= MAX_GUARD_COUNT;

function validateMask(events) {
  requireThat(Array.isArray(events) && events.length <= guardEvents.length &&
    new Set(events).size === events.length && events.every(event => guardEvents.includes(event)), 'HOOK', 'Invalid input guard event mask');
}
function validateGuardOwner(owner) {
  object(owner, ['h', 'p'], ['h', 'p']);
  requireThat(typeof owner.h === 'string' && /^[a-f0-9]{16}$/u.test(owner.h) &&
    validPid(owner.p), 'HOOK', 'Invalid input guard owner');
}
function validateGuardData(name, data) {
  const handoff = name === 'handoff-bg.json';
  const sharedFields = ['schemaVersion', 'revision', 'entries'];
  const localFields = ['overflowForegroundCount', 'overflowBackgroundCount',
    'overflowPublicHookEvents', 'inheritedOverflowEvents', 'inheritedHandoffGuard', 'host', 'pid'];
  const handoffFields = ['overflowSessions', 'overflowGlobal', 'overflowEventsGlobal',
    'overflowGlobalEvents', 'globalOverflowOwners', 'globalOverflowOwnersOverflow'];
  object(data, [...sharedFields, ...(handoff ? handoffFields : localFields)], sharedFields);
  requireThat(data.schemaVersion === 1 && validCount(data.revision) &&
    Array.isArray(data.entries) && data.entries.length <= (handoff ? 4 : 12) &&
    persistedJsonBytes(data) <= LIMITS.record, 'HOOK', 'Invalid input guard inventory');
  for (const entry of data.entries) {
    object(entry, ['fp', 'tid', 'st', 'bg', 'ev', ...(handoff ? ['sidDigest', 'owner'] : [])],
      ['fp', 'st', ...(handoff ? ['sidDigest'] : [])]);
    requireThat(isDigest(entry.fp) && ['a', 'b', 'm'].includes(entry.st) &&
      (!Object.hasOwn(entry, 'tid') || isDigest(entry.tid)) &&
      (!Object.hasOwn(entry, 'bg') || isDigest(entry.bg)) &&
      (!handoff || isDigest(entry.sidDigest)), 'HOOK', 'Invalid input guard detail');
    if (Object.hasOwn(entry, 'ev')) validateMask(entry.ev);
    if (Object.hasOwn(entry, 'owner')) validateGuardOwner(entry.owner);
  }
  if (!handoff) {
    for (const field of ['overflowForegroundCount', 'overflowBackgroundCount']) {
      requireThat(!Object.hasOwn(data, field) || validCount(data[field]), 'HOOK', 'Invalid input guard count');
    }
    for (const field of ['overflowPublicHookEvents', 'inheritedOverflowEvents']) {
      if (Object.hasOwn(data, field)) validateMask(data[field]);
    }
    requireThat(!Object.hasOwn(data, 'inheritedHandoffGuard') || typeof data.inheritedHandoffGuard === 'boolean',
      'HOOK', 'Invalid inherited guard flag');
    if (Object.hasOwn(data, 'host') || Object.hasOwn(data, 'pid')) validateGuardOwner({ h: data.host, p: data.pid });
    return;
  }
  requireThat(Array.isArray(data.overflowSessions) && data.overflowSessions.length <= 6 &&
    new Set(data.overflowSessions.map(item => item?.sidDigest)).size === data.overflowSessions.length,
  'HOOK', 'Invalid input guard overflow inventory');
  for (const item of data.overflowSessions) {
    object(item, ['sidDigest', 'owner', 'bg', 'ev'], ['sidDigest']);
    requireThat(isDigest(item.sidDigest) && (!Object.hasOwn(item, 'bg') || typeof item.bg === 'boolean'),
      'HOOK', 'Invalid input guard overflow');
    if (Object.hasOwn(item, 'owner')) validateGuardOwner(item.owner);
    if (Object.hasOwn(item, 'ev')) validateMask(item.ev);
  }
  for (const field of ['overflowGlobal', 'overflowEventsGlobal', 'globalOverflowOwnersOverflow']) {
    requireThat(!Object.hasOwn(data, field) || typeof data[field] === 'boolean', 'HOOK', 'Invalid global guard overflow flag');
  }
  if (Object.hasOwn(data, 'overflowGlobalEvents')) validateMask(data.overflowGlobalEvents);
  if (Object.hasOwn(data, 'globalOverflowOwners')) {
    requireThat(Array.isArray(data.globalOverflowOwners) && data.globalOverflowOwners.length <= 16,
      'HOOK', 'Invalid global guard owner inventory');
    data.globalOverflowOwners.forEach(validateGuardOwner);
  }
}
async function readGuard(dir, name) {
  const file = path.join(dir, name);
  if (!await statOrMissing(file)) return null;
  const data = await readJson(file, { limit: LIMITS.record });
  validateGuardData(name, data);
  return data;
}

function validateGuardTransition(journal) {
  object(journal, ['schemaVersion', 'operations'], ['schemaVersion', 'operations']);
  requireThat(journal.schemaVersion === 1 && Array.isArray(journal.operations) &&
    journal.operations.length >= 1 && journal.operations.length <= 3 &&
    new Set(journal.operations.map(item => item?.name)).size === journal.operations.length,
  'HOOK', 'Invalid input guard transition');
  for (const operation of journal.operations) {
    object(operation, ['name', 'op', 'payload'], ['name', 'op']);
    requireThat(validGuardFile(operation.name) && (operation.op === 'write' ||
      (operation.op === 'delete' && !Object.hasOwn(operation, 'payload') && operation.name.startsWith('pid-'))),
    'HOOK', 'Invalid input guard transition operation');
    if (operation.op === 'write') validateGuardData(operation.name, operation.payload);
  }
}
async function publishGuardTransition(store, dir, journal) {
  for (const operation of journal.operations) {
    const target = path.join(dir, operation.name);
    if (operation.op === 'write') await writeJson(target, operation.payload, { limit: LIMITS.record });
    else await fs.rm(target, { force: true });
    await store.fault(`input-guard:${operation.name === 'handoff-bg.json' ? 'handoff' :
      operation.name.startsWith('pid-') ? 'pid' : 'session'}`);
  }
  await fs.unlink(path.join(dir, pendingGuardFile));
}
async function withInputGuards(store, action) {
  const dir = guardPath(store);
  return withLock(path.join(dir, 'guards.lock'), async () => {
    const file = path.join(dir, pendingGuardFile);
    if (await statOrMissing(file)) {
      const journal = await readJson(file, { limit: LIMITS.checkpoint });
      validateGuardTransition(journal);
      await publishGuardTransition(store, dir, journal);
    }
    return action(dir);
  });
}
function handoffMask(handoff) {
  return union(handoff.entries.flatMap(mask), handoff.overflowSessions.flatMap(mask),
    handoff.overflowEventsGlobal ? handoff.overflowGlobalEvents ?? guardEvents : []);
}
function projectGuards(state, handoff) {
  return { ...state, liveInheritedEvents: (state.inheritedOverflowEvents ?? [])
    .filter(event => !handoff || handoffMask(handoff).includes(event)) };
}
async function guardObservationStillCurrent(store, sessionId, expected) {
  const dir = guardPath(store);
  if (await statOrMissing(path.join(dir, pendingGuardFile))) return false;
  const local = await readGuard(dir, guardSessionFile(sessionId));
  const handoff = await readGuard(dir, 'handoff-bg.json');
  return !await statOrMissing(path.join(dir, pendingGuardFile)) &&
    expected === digest([local, handoff]);
}
function hasTargetGuard(state, event) {
  return state.entries.some(entry => mask(entry).includes(event)) ||
    (state.overflowPublicHookEvents ?? []).includes(event) || state.liveInheritedEvents.includes(event);
}
export function hasActiveInputHookGuard(session, state) {
  return Boolean(session?.unmanagedInputHookRequests?.length || session?.unmanagedInputHookOverflow ||
    state?.entries.length || state?.overflowForegroundCount || state?.overflowBackgroundCount ||
    state?.overflowPublicHookEvents?.length || state?.liveInheritedEvents?.length || state?.inheritedHandoffGuard);
}
function compactSession(state) {
  while (state.entries.length > 12 || persistedJsonBytes(state) > LIMITS.record) {
    const entry = state.entries.shift();
    requireThat(entry, 'CAPACITY', 'Cannot retain input hook guards');
    const key = asynchronous(entry) ? 'overflowBackgroundCount' : 'overflowForegroundCount';
    state[key] = nextCount((state[key] ?? 0) + 1);
    if (mask(entry).length) state.overflowPublicHookEvents = union(state.overflowPublicHookEvents ?? [], mask(entry));
  }
}
function spillHandoff(handoff, source) {
  const other = handoff.overflowSessions.find(item => item.sidDigest === source.sidDigest);
  const events = union(mask(other ?? {}), mask(source));
  const result = { sidDigest: source.sidDigest };
  if (source.owner ?? other?.owner) result.owner = source.owner ?? other.owner;
  if (asynchronous(source) || other?.bg || source.bg === true) result.bg = true;
  if (events.length) result.ev = events;
  handoff.overflowSessions = handoff.overflowSessions.filter(item => item.sidDigest !== result.sidDigest);
  handoff.overflowSessions.push(result);
}
function compactHandoff(handoff) {
  while (handoff.overflowSessions.length > 6 || persistedJsonBytes(handoff) > LIMITS.record) {
    const item = handoff.overflowSessions.shift();
    requireThat(item, 'CAPACITY', 'Cannot retain background handoff guards');
    if (item.bg) handoff.overflowGlobal = true;
    if (mask(item).length) {
      handoff.overflowEventsGlobal = true;
      handoff.overflowGlobalEvents = union(handoff.overflowGlobalEvents ?? [], mask(item));
    }
    const owners = (handoff.globalOverflowOwners ?? []).filter(owner => !isLocalPidDead(owner));
    if (!item.owner || owners.length >= 16 && !owners.some(owner => owner.h === item.owner.h && owner.p === item.owner.p)) {
      handoff.globalOverflowOwnersOverflow = true;
    } else if (!isLocalPidDead(item.owner) && !owners.some(owner => owner.h === item.owner.h && owner.p === item.owner.p)) {
      owners.push(item.owner);
    }
    handoff.globalOverflowOwners = owners;
  }
}
const backgroundGuarded = state => state.entries.some(mirrored) ||
  state.overflowBackgroundCount > 0 || state.overflowPublicHookEvents?.length > 0;

async function pruneHandoff(dir, handoff, sessionName, state) {
  const owners = handoff.globalOverflowOwners ?? [];
  const dead = handoff.overflowSessions.filter(item => item.owner && isLocalPidDead(item.owner));
  const globalCheck = (handoff.overflowGlobal || handoff.overflowEventsGlobal) &&
    !handoff.globalOverflowOwnersOverflow && owners.every(isLocalPidDead);
  if (dead.length || globalCheck) {
    const retired = new Set();
    let anyBackground = false;
    for await (const entry of await fs.opendir(dir)) {
      const name = entry.name;
      if (!validGuardFile(name)) continue;
      if (name.startsWith('pid-')) {
        const [, h, pid] = /^pid-([a-f0-9]{16})-(\d+)\.json$/u.exec(name);
        if (isLocalPidDead({ h, p: Number(pid) }) && entry.isFile()) await fs.unlink(path.join(dir, name));
        continue;
      }
      if (!name.startsWith('session-')) continue;
      const sidDigest = shortDigest(name.slice(8, -5));
      if (!globalCheck && !dead.some(item => item.sidDigest === sidDigest)) continue;
      const data = name === sessionName ? state : await readGuard(dir, name);
      if (!data || backgroundGuarded(data)) anyBackground = true;
      else retired.add(sidDigest);
    }
    handoff.overflowSessions = handoff.overflowSessions.filter(item =>
      !retired.has(item.sidDigest) || !dead.includes(item));
    if (globalCheck && !anyBackground && !backgroundGuarded(state)) {
      for (const key of ['overflowGlobal', 'overflowEventsGlobal', 'overflowGlobalEvents',
        'globalOverflowOwners', 'globalOverflowOwnersOverflow']) delete handoff[key];
    }
  }
  if (handoff.globalOverflowOwners) handoff.globalOverflowOwners = owners.filter(owner => !isLocalPidDead(owner));
}

function projectHandoffSource(handoff, sidDigest, state, owner) {
  handoff.entries = handoff.entries.filter(entry => entry.sidDigest !== sidDigest);
  for (const entry of state.entries.filter(mirrored)) {
    handoff.entries.push({ ...entry, sidDigest, ...(owner ? { owner } : {}) });
  }
  while (handoff.entries.length > 4 || (handoff.entries.length && persistedJsonBytes(handoff) > LIMITS.record)) {
    spillHandoff(handoff, handoff.entries.shift());
  }
  const unprojected = state.entries.filter(entry => mirrored(entry) && !handoff.entries.some(row =>
    row.sidDigest === sidDigest && (entry.tid ? row.tid === entry.tid : !row.tid && row.fp === entry.fp &&
      state.entries.filter(other => other.fp === entry.fp).length === 1)));
  const ev = union(unprojected.flatMap(mask), state.overflowPublicHookEvents ?? []);
  const bg = unprojected.some(asynchronous) || state.overflowBackgroundCount > 0;
  handoff.overflowSessions = handoff.overflowSessions.filter(item => item.sidDigest !== sidDigest);
  if (ev.length || bg) handoff.overflowSessions.push({ sidDigest, ...(owner ? { owner } : {}),
    ...(ev.length ? { ev } : {}), ...(bg ? { bg } : {}) });
  compactHandoff(handoff);
}

export function normalizeStopBackgroundTaskIds(raw) {
  if (!Array.isArray(raw) || !raw.every(item => item && Object.getPrototypeOf(item) === Object.prototype &&
    typeof item.id === 'string' && item.id.trim())) return { authoritative: false, activeDigests: null };
  return { authoritative: true, activeDigests: new Set(raw.map(item => shortDigest(item.id.trim()))) };
}
const commandBacked = hook => typeof hook.toolArgs?.command === 'string' &&
  (SHELL_FAMILIES.includes(hook.toolName) || hook.toolName === 'Monitor');
const guardFingerprint = async hook => hook.cwd && hook.toolName ?
  shortDigest(fingerprint(hook.toolName, hook.toolArgs, await canonicalPath(hook.cwd))) : null;
const toolUseDigest = hook => typeof hook.toolUseId === 'string' && hook.toolUseId ? shortDigest(hook.toolUseId) : undefined;
function completion(hook) {
  const result = hook.toolResult;
  const structuredTask = result?.backgroundTaskId ?? result?.task_id ?? result?.shell_id;
  const backgroundText = typeof result === 'string' ?
    /(?:command running in background with ID|background task (?:with )?ID):\s*([a-zA-Z0-9_-]+)/iu.exec(result) : null;
  const task = (typeof structuredTask === 'string' && structuredTask.trim()) || backgroundText?.[1];
  return { task, background: Boolean(task || hook.background || result?.background === true || result?.status === 'running'),
    terminal: ['exit_code', 'exitCode', 'returnCode'].some(key => Number.isInteger(result?.[key])) ||
      ['completed', 'exited', 'failed'].includes(result?.status) };
}
function promoteOverflow(state) {
  if (!state.overflowForegroundCount) return;
  state.overflowBackgroundCount = nextCount((state.overflowBackgroundCount ?? 0) + state.overflowForegroundCount);
  delete state.overflowForegroundCount;
}
const promoteForeground = state => {
  for (const entry of state.entries) if (entry.st === 'a') entry.st = 'm';
  promoteOverflow(state);
};

async function transitionInputGuard(store, event, hook) {
  const name = guardSessionFile(hook.sessionId);
  const sidDigest = shortDigest(hook.sessionId);
  const pid = Number(process.env.CLAUDE_PID);
  const owner = validPid(pid) ? { h: currentHostDigest(), p: pid } : null;
  const pidName = owner && `pid-${owner.h}-${owner.p}.json`;
  return withInputGuards(store, async dir => {
    const previous = await readGuard(dir, name);
    const previousPid = pidName && await readGuard(dir, pidName);
    const previousHandoff = await readGuard(dir, 'handoff-bg.json');
    const inheritPid = !previous && ['clear', 'fork'].includes(hook.source) && event === 'sessionStart';
    const state = structuredClone(previous ?? (inheritPid ? previousPid : null) ?? emptyGuards());
    if (inheritPid && hook.source === 'fork') {
      // Background and targeted obligations stay attributed to the source session.
      state.entries = state.entries.filter(entry => !mirrored(entry));
      delete state.overflowBackgroundCount;
      delete state.overflowPublicHookEvents;
    }
    const handoff = structuredClone(previousHandoff ?? emptyHandoff());
    const projected = projectGuards(state, previousHandoff);
    const active = hasActiveInputHookGuard(null, projected);
    if (event === 'userPromptSubmitted') return { active, observation: digest([previous, previousHandoff]) };
    const targeted = hasTargetGuard(projected, event);
    if (targeted && !['agentStop', 'gate'].includes(event)) return { active, targeted };
    let promotion = false;
    if (event === 'gate') {
      if (targeted || !commandBacked(hook)) return { active, targeted };
      const fp = await guardFingerprint(hook);
      requireThat(fp, 'HOOK', 'Input guard needs a working directory');
      const tid = toolUseDigest(hook);
      const ev = await publicHookInvocationEvents(hook, store);
      state.entries.push({ fp, ...(tid ? { tid } : {}), st: hook.background ? 'b' : 'a', ...(ev.length ? { ev } : {}) });
      promotion = true;
    } else if (['postToolUse', 'postToolUseFailure', 'permissionDenied'].includes(event)) {
      if (!commandBacked(hook)) return { active, targeted };
      const fp = await guardFingerprint(hook);
      const tid = toolUseDigest(hook);
      const matches = state.entries.filter(entry => hook.toolUseId !== undefined ? tid && entry.tid === tid : fp && entry.fp === fp);
      const entry = matches.length === 1 ? matches[0] : null;
      const done = completion(hook);
      if (entry && (event !== 'postToolUse' || (entry.st !== 'b' && done.terminal && !done.background))) {
        state.entries.splice(state.entries.indexOf(entry), 1);
      } else if (event === 'postToolUse') {
        if (entry && (done.background || entry.st === 'b')) {
          entry.st = 'b';
          if (done.task) entry.bg = shortDigest(done.task);
          promotion = true;
        } else if (entry?.st === 'a') {
          entry.st = 'm';
          promotion = true;
        } else if (!entry && (done.background || !done.terminal) && state.overflowForegroundCount) {
          promoteOverflow(state);
          promotion = true;
        }
      }
    } else if (event === 'agentStop') {
      const { authoritative, activeDigests } = normalizeStopBackgroundTaskIds(hook.backgroundTasks);
      if (authoritative && !targeted && !activeDigests.size) {
        state.entries = state.entries.filter(entry => mask(entry).length);
        delete state.overflowForegroundCount;
        if (!state.overflowPublicHookEvents?.length) delete state.overflowBackgroundCount;
        delete state.inheritedHandoffGuard;
        delete state.inheritedOverflowEvents;
      } else {
        if (authoritative && !targeted) state.entries = state.entries.filter(entry =>
          mask(entry).length || entry.st !== 'b' || !entry.bg || activeDigests.has(entry.bg));
        promoteForeground(state);
        promotion = true;
      }
    } else if (event === 'sessionStart' && hook.source === 'fork') {
      const inherited = handoffMask(handoff);
      if (handoff.entries.length || handoff.overflowSessions.some(item => item.bg) || handoff.overflowGlobal || inherited.length) {
        state.inheritedHandoffGuard = true;
        state.inheritedOverflowEvents = union(state.inheritedOverflowEvents ?? [], inherited);
      }
      promotion = true;
    } else if (event === 'sessionEnd' && ['prompt_input_exit', 'logout'].includes(hook.reason)) {
      state.entries = state.entries.filter(entry => mirrored(entry));
      delete state.overflowForegroundCount;
    }
    if (owner) {
      state.host = owner.h;
      state.pid = owner.p;
    }
    compactSession(state);
    // A fork's event mask is a reference to live source guards, not a new local obligation.
    if (!inheritPid || previous) projectHandoffSource(handoff, sidDigest, state,
      owner ?? (state.host ? { h: state.host, p: state.pid } : null));
    await pruneHandoff(dir, handoff, name, state);
    const operations = [];
    const add = (name, payload, old) => {
      if (old && digest(payload) === digest(old)) return;
      payload.revision = nextCount((old?.revision ?? 0) + 1);
      operations.push({ name, op: 'write', payload });
    };
    add(name, state, previous);
    if (pidName) add(pidName, { ...state, revision: previousPid?.revision ?? 0 }, previousPid);
    if (previousHandoff || handoff.entries.length || handoff.overflowSessions.length) add('handoff-bg.json', handoff, previousHandoff);
    if (operations.length) {
      if (promotion) operations.reverse();
      const journal = { schemaVersion: 1, operations };
      validateGuardTransition(journal);
      await writeJson(path.join(dir, pendingGuardFile), journal, { limit: LIMITS.checkpoint });
      await store.fault('input-guard:journal');
      await publishGuardTransition(store, dir, journal);
    }
    return { active, targeted };
  });
}

export async function trackClaudeInputInvocation(store, hook) {
  return (await transitionInputGuard(store, 'gate', hook)).targeted;
}
export async function inspectInputGuards(store) {
  const dir = guardPath(store);
  const findings = [];
  try {
    const file = path.join(dir, pendingGuardFile);
    if (await statOrMissing(file)) {
      validateGuardTransition(await readJson(file, { limit: LIMITS.checkpoint }));
      findings.push('Claude input guard transition is pending reconciliation');
    }
    const handoff = await readGuard(dir, 'handoff-bg.json');
    if (handoff?.overflowGlobal || handoff?.overflowEventsGlobal) {
      findings.push('Claude input guard handoff overflow remains active; receipt credit is conservative');
    }
  } catch (error) {
    findings.push(`Cannot verify Claude input guard state: ${error.code ?? 'ERROR'}`);
  }
  return findings;
}

function requireClaudeUserPrompt(payload) {
  requireThat(typeof payload.session_id === 'string' && typeof payload.prompt === 'string' &&
    !Object.hasOwn(payload, 'agent_id') && payload.is_synthetic !== true &&
    ['cron_id', 'schedule_id', 'sender_session_id', 'task_id'].every(key => !Object.hasOwn(payload, key)) &&
    ['source', 'trigger', 'origin'].every(key => !Object.hasOwn(payload, key) || payload[key] === 'user') &&
    !/^\s*<(?:task-notification|teammate-message|scheduled-task|background-task-notification)(?:\s|>)/u.test(payload.prompt),
  'PROVENANCE', 'Claude prompt does not have a supported user-input origin');
}

async function completeInputHookInvocation(store, event, hook) {
  const file = store.sessionPath(hook.sessionId);
  const session = await readJson(file, { optional: true });
  if (!session?.unmanagedInputHookRequests?.length || !hook.cwd || !hook.toolName) return session;
  const requestFingerprint = fingerprint(hook.toolName, hook.toolArgs,
    await canonicalPath(hook.cwd));
  const publicHookEvents = await publicHookInvocationEvents(hook);
  return updateJson(file, {}, current => {
    // Caller-supplied completion fields cannot credit an active public callback.
    if (current.unmanagedInputHookRequests?.some(request =>
      request.publicHookEvents?.includes(event))) return current;
    const index = current.unmanagedInputHookRequests?.findIndex(request =>
      request.requestFingerprint === requestFingerprint) ?? -1;
    if (index >= 0 && !publicHookEvents.includes(event)) {
      current.unmanagedInputHookRequests.splice(index, 1);
    }
    return current;
  });
}

export async function handleHook(store, event, payload) {
  return store.withRuntimeLease({ mutate: true }, () => applyHook(store, event, payload));
}
async function applyHook(store, event, payload) {
  const claude = store.cliHost === 'claude';
  const rawNormalized = normalizeHook(payload, { cliHost: store.cliHost });
  const sessionId = rawNormalized.sessionId;
  requireThat(sessionId, 'HOOK', 'Hook payload needs a session ID');
  let guardObservation;
  if (claude) {
    event = CLAUDE_HOOK_EVENTS[event] ?? event;
    requireThat(typeof payload.session_id === 'string' && payload.session_id === sessionId &&
      CLAUDE_HOOK_EVENTS[rawNormalized.hookEventName] === event &&
      event !== 'gate', 'HOOK', 'Claude callback does not match its registered hook event');
    if (event === 'userPromptSubmitted') requireClaudeUserPrompt(payload);
    const guard = await transitionInputGuard(store, event, rawNormalized);
    if (guard.targeted) return {};
    if (event === 'userPromptSubmitted' &&
      (guard.active || hasActiveInputHookGuard(await readJson(store.sessionPath(sessionId), { optional: true })))) return {};
    guardObservation = guard.observation;
    if (rawNormalized.toolName === 'ask_user' || event === 'permissionDenied') return {};
  }
  let preloadedSession;
  let assuranceToken;
  if (!claude && ['postToolUse', 'postToolUseFailure'].includes(event)) {
    preloadedSession = await completeInputHookInvocation(store, event, rawNormalized);
  }
  if (['postToolUse', 'postToolUseFailure'].includes(event) &&
      rawNormalized.toolName !== 'ask_user') {
    preloadedSession ??= await readJson(store.sessionPath(sessionId), { optional: true });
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
  if (['sessionStart', 'preCompact', 'sessionEnd'].includes(event)) {
    await store.invalidateSession(sessionId, event);
    if (event === 'sessionStart') return { additionalContext: `AI SDLC lifecycle stages are advisory: classify the request and honor an explicit user stage override after at most one warning. For managed assurance on existing development, run ${claude ? installedClaudeCommand('resume', store.home) : 'sdlc resume'}, read relevant artifacts and acknowledge the orientation token. Other framework findings make actions unmanaged/uncredited but never block the tool; actual enforcement remains with ${HOSTS[store.cliHost ?? 'copilot'].shortName} and host/external controls. Reported pipeline monitoring alone needs no development work item.` };
    return {};
  }
  if (event === 'userPromptSubmitted') {
    const prompt = normalized.prompt;
    requireThat(typeof prompt === 'string', 'HOOK', 'userPromptSubmitted requires the actual user prompt');
    const timestamp = typeof normalized.timestamp === 'number' ?
      new Date(normalized.timestamp).toISOString() :
      normalized.timestamp ?? now(store.clock);
    await persistReceipt(store, { sessionId, source: 'userPromptSubmitted', input: prompt, timestamp },
      'supported-input-hook', guardObservation);
    return {};
  }
  if (event === 'postToolUse' && normalized.toolName === 'ask_user') {
    const result = normalized.toolResult?.textResultForLlm ?? normalized.toolResult?.text_result_for_llm;
    requireThat(typeof result === 'string', 'HOOK', 'Unsupported ask_user response payload; use a plain user prompt instead');
    await persistReceipt(store, { sessionId, source: 'ask_user', input: result },
      'supported-input-hook');
    return {};
  }
  if (!['postToolUse', 'postToolUseFailure', 'agentStop'].includes(event)) return {};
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
    }, { cliHost: store.cliHost });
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
  if (['postToolUse', 'postToolUseFailure'].includes(event)) {
    const cycle = currentCycle(state.records, state.checkpoint);
    if (cycle) {
      const member = state.metadata.members.find(item => item.repositoryId === session.repositoryId);
      if (member) {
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
            await invalidateEnvironmentAssurance(store, session.workItemId,
              environmentUncertainty,
              'Observed deployment-capable tool action without attempt-specific result identity');
          } catch (error) {
            await store.markAssurancePending(session.workItemId,
              `Environment invalidation failed (${error.code ?? 'ERROR'})`,
              { forceNewCycle: true });
            throw error;
          }
        }
        let result;
        try {
          result = await startCycle(store, { workItemId: session.workItemId,
            configDigest: cycle.configDigest, cause, assuranceToken });
        } catch (error) {
          await invalidateCycleAssurance(store, session.workItemId,
            `Candidate verification failed after tool execution (${error.code ?? 'ERROR'})`);
          return { additionalContext: `AI SDLC could not re-derive the candidate or Test Plan after the tool action. Previous tests, artifacts, deployments and ${claude ? '/code-review' : '/review'} are now historical/unverified. Repair the artifacts and start a new validation cycle; the completed tool action was not blocked.` };
        }
        const review = claude ? '/code-review' : '/review';
        if (result.reset) return { additionalContext: `Candidate or Test Plan changed: current tests reset to NotRun and prior ${review} evidence is stale. Run the full local unit suite first, then remaining local tests and ${review}. No remote pipelines were queued.` };
      }
    } else {
      await store.clearAssurancePending(session.workItemId, assuranceToken);
    }
  }
  return {};
}
