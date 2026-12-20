import path from 'node:path';
import { canonical, digest, LIMITS, requireThat, SdlcError } from './core.mjs';
import { readBytes, within } from './files.mjs';
import { CLAUDE_HOOK_EVENTS, isFrameworkHook, statOrMissing } from './hosts.mjs';
import { commandWords, parsePowerShellCallInvocation } from './platform.mjs';

const events = Object.keys(CLAUDE_HOOK_EVENTS);
const plainObject = value => value !== null && typeof value === 'object' &&
  Object.getPrototypeOf(value) === Object.prototype;
const has = (object, key) => Object.hasOwn(object, key);
const matcher = value => ['', '*'].includes(value?.trim() ?? '') ? null : value.trim();

function render(home) {
  const entry = installedEntry(home);
  return Object.fromEntries(Object.entries(CLAUDE_HOOK_EVENTS).map(([event, internal]) =>
    [event, {
      type: 'command', command: process.execPath,
      args: [entry, ...(internal === 'gate' ? ['gate'] : ['hook', internal]), '--host', 'claude', '--home', home],
      onFailure: 'continue',
    }]));
}
const installedEntry = home => path.join(home, 'sdlc', 'bin', 'sdlc.mjs');

function validateSettings(data) {
  requireThat(plainObject(data) && (!has(data, 'hooks') || plainObject(data.hooks)),
    'SETTINGS_INVALID', 'Claude settings and its hooks container must be JSON objects');
  for (const event of events) {
    if (!has(data.hooks ?? {}, event)) continue;
    const groups = data.hooks[event];
    requireThat(Array.isArray(groups) && groups.every(group => plainObject(group) &&
      (!has(group, 'matcher') || typeof group.matcher === 'string') && Array.isArray(group.hooks)),
    'SETTINGS_INVALID', `Invalid Claude hook groups for ${event}`);
  }
}

export function validateClaudeHooks(ownership) {
  requireThat(plainObject(ownership) && Object.keys(ownership).length === 5 &&
    typeof ownership.settingsExistedBeforeInstall === 'boolean' &&
    typeof ownership.preExistingHooksContainer === 'boolean' &&
    Array.isArray(ownership.preExistingEventArrays) &&
    ownership.preExistingEventArrays.every(event => events.includes(event)) &&
    new Set(ownership.preExistingEventArrays).size === ownership.preExistingEventArrays.length &&
    typeof ownership.entryPath === 'string' && path.isAbsolute(ownership.entryPath) &&
    Array.isArray(ownership.handlers) && ownership.handlers.every(entry => plainObject(entry) &&
      Object.keys(entry).length === 3 && events.includes(entry.event) &&
      (entry.matcher === null || typeof entry.matcher === 'string') &&
      /^[a-f0-9]{64}$/u.test(entry.handlerDigest)) &&
    new Set(ownership.handlers.map(item => item.event)).size === ownership.handlers.length,
  'INSTALL_CONFLICT', 'Invalid Claude hook ownership inventory');
}

async function snapshot(target) {
  const stat = await statOrMissing(target);
  requireThat(!stat || (stat.isFile() && !stat.isSymbolicLink()),
    'PATH', 'Claude settings.json must be a regular non-link file');
  return parseSnapshot(stat ? await readBytes(target, LIMITS.artifact) : null);
}
function parseSnapshot(before) {
  let data;
  try { data = before ? JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(before)) : {}; }
  catch { throw new SdlcError('SETTINGS_INVALID', 'Malformed Claude settings.json'); }
  validateSettings(data);
  return { before, data };
}

function scan(home, data, ownership) {
  const entries = [installedEntry(home), ...(ownership ? [ownership.entryPath] : [])];
  const claims = new Map(ownership?.handlers.map(item => [item.event, item]));
  return events.map(event => {
    const claim = claims.get(event);
    const candidates = [];
    for (const group of data.hooks?.[event] ?? []) {
      for (const [index, handler] of group.hooks.entries()) {
        const exact = claim && digest(handler) === claim.handlerDigest;
        if (exact || isFrameworkHook(handler, entries)) {
          candidates.push({ group, index, owned: exact && matcher(group.matcher) === claim.matcher });
        }
      }
    }
    const issue = candidates.length > 1 ? 'ambiguous' :
      candidates.length === 1 && !candidates[0].owned ? 'modified' : null;
    return { event, claim, candidates, issue };
  });
}

function change(target, before, data, removeFile = false) {
  const content = removeFile ? null : Buffer.from(`${JSON.stringify(data, null, 2)}\n`);
  requireThat(!content || content.length <= LIMITS.artifact, 'CAPACITY', 'Claude settings exceed the installed size limit');
  if (!before && !content || before && content?.equals(before)) return null;
  return { relative: 'settings.json', target, before, content };
}

export async function planSettingsInstall(home, target, previous, { projected } = {}) {
  const { before, data } = projected === undefined ? await snapshot(target) : parseSnapshot(projected);
  if (previous) validateClaudeHooks(previous);
  const handlers = render(home);
  const groups = scan(home, data, previous);
  requireThat(groups.every(group => !group.issue), 'INSTALL_CONFLICT',
    `Modified or unowned Claude hook preserved: ${groups.filter(group => group.issue).map(group => group.event).join(', ')}`);
  const provenance = previous ? {
    settingsExistedBeforeInstall: previous.settingsExistedBeforeInstall,
    preExistingHooksContainer: previous.preExistingHooksContainer,
    preExistingEventArrays: previous.preExistingEventArrays,
  } : {
    settingsExistedBeforeInstall: before !== null,
    preExistingHooksContainer: has(data, 'hooks'),
    preExistingEventArrays: events.filter(event => has(data.hooks ?? {}, event)),
  };
  let changed = false;
  data.hooks ??= {};
  for (const { event, candidates } of groups) {
    const [selected] = candidates;
    if (selected) {
      if (digest(selected.group.hooks[selected.index]) !== digest(handlers[event])) {
        selected.group.hooks[selected.index] = handlers[event];
        changed = true;
      }
    } else {
      (data.hooks[event] ??= []).push({ hooks: [handlers[event]] });
      changed = true;
    }
  }
  const ownership = { ...provenance, entryPath: installedEntry(home),
    handlers: events.map(event => ({ event, matcher: null, handlerDigest: digest(handlers[event]) })) };
  return { ownership, change: changed ? change(target, before, data) : null };
}

function removeHandlers(data, event, candidates, ownership) {
  if (!candidates.length) return;
  const affected = new Set(candidates.map(candidate => candidate.group));
  for (const { group, index } of candidates.toReversed()) group.hooks.splice(index, 1);
  data.hooks[event] = data.hooks[event].filter(group => group.hooks.length || !affected.has(group));
  if (!data.hooks[event].length && !ownership?.preExistingEventArrays.includes(event)) delete data.hooks[event];
  if (!Object.keys(data.hooks).length && !ownership?.preExistingHooksContainer) delete data.hooks;
}

function possiblyDependsOnRuntime(home, data, entry) {
  const runtime = path.join(home, 'sdlc');
  const refersTo = value => typeof value === 'string' &&
    (path.isAbsolute(value) && (within(runtime, value) || (entry && within(path.dirname(path.dirname(entry)), value))));
  return Object.values(data.hooks ?? {}).some(groups => !Array.isArray(groups) || groups.some(group =>
    !Array.isArray(group?.hooks) || group.hooks.some(handler => {
      if (handler?.type !== 'command') return false;
      if (Array.isArray(handler.args)) return [handler.command, ...handler.args].some(refersTo);
      const shell = handler.shell ?? (process.platform === 'win32' ? 'powershell' : 'bash');
      const words = (shell === 'powershell' && parsePowerShellCallInvocation(handler.command)) ||
        commandWords(shell, handler.command);
      if (words) return words.some(refersTo);
      return typeof handler.command !== 'string' ||
        /(?:sdlc|sdlc\.mjs)/iu.test(handler.command);
    })));
}

async function planRemoval(home, target, ownership, purge) {
  if (ownership) validateClaudeHooks(ownership);
  if (!purge && (await statOrMissing(target))?.isSymbolicLink()) {
    return { change: null, retained: ownership?.handlers ?? [],
      preserved: ['settings.json:symlink'], preserveRuntime: true };
  }
  const { before, data } = await snapshot(target);
  if (!purge && !ownership) {
    const preserveRuntime = possiblyDependsOnRuntime(home, data);
    return { change: null, retained: [],
      preserved: preserveRuntime ? ['settings.json:unowned-hooks'] : [], preserveRuntime };
  }
  const retained = [], preserved = [];
  let changed = false;
  for (const { event, claim, candidates, issue } of scan(home, data, ownership)) {
    if (!purge && issue) {
      preserved.push(`settings.json:${issue}-hook:${event}`);
      if (claim) retained.push(claim);
      continue;
    }
    if (!candidates.length) continue;
    removeHandlers(data, event, candidates, ownership);
    changed = true;
  }
  return { change: changed ? change(target, before, data,
    ownership?.settingsExistedBeforeInstall === false && !Object.keys(data).length) : null,
  retained, preserved, preserveRuntime: !purge && possiblyDependsOnRuntime(home, data, ownership?.entryPath) };
}

export function planSettingsUninstall(home, target, ownership) {
  return planRemoval(home, target, ownership, false);
}
export function planSettingsPurge(home, target, ownership) {
  return planRemoval(home, target, ownership, true);
}

export async function inspectSettingsDoctor(home, target, ownership) {
  const findings = [];
  try {
    if (ownership) validateClaudeHooks(ownership);
    const { data } = await snapshot(target);
    if (data.disableAllHooks === true) findings.push('Claude settings.json disableAllHooks disables framework hooks');
    if (data.allowManagedHooksOnly === true) findings.push('Claude settings.json allowManagedHooksOnly excludes personal framework hooks');
    for (const { event, issue, candidates } of scan(home, data, ownership)) {
      if (issue) findings.push(`Claude settings.json ${issue} hook registration: ${event}`);
      else if (ownership && !candidates.length) findings.push(`Claude settings.json missing hook registration: ${event}`);
    }
  } catch (error) {
    findings.push(`Cannot verify Claude hook settings: ${error.code ?? 'ERROR'}`);
  }
  return findings;
}
