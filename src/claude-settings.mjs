// Claude Code reads its hooks from settings.json, which belongs to the user. This
// module adds the framework's hooks to that file and takes them out again.
import path from 'node:path';
import * as fs from 'node:fs/promises';
import { LIMITS, digest, requireThat, SdlcError } from './core.mjs';
import { exists, readBytes } from './files.mjs';
import { sameNativePath } from './platform.mjs';

export const SETTINGS_FILE = 'settings.json';
// Claude Code event, the framework's command for it, and its time limit in seconds.
export const CLAUDE_HOOKS = [
  ['SessionStart', 'sessionStart', 15],
  ['UserPromptSubmit', 'userPromptSubmitted', 60],
  ['PreToolUse', 'gate', 5],
  ['PostToolUse', 'postToolUse', 60],
  ['PostToolUseFailure', 'postToolUseFailure', 60],
  ['PreCompact', 'preCompact', 5],
  ['Stop', 'agentStop', 5],
  ['SessionEnd', 'sessionEnd', 5],
];
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const installedEntry = home => path.join(home, 'sdlc', 'bin', 'sdlc.mjs');

function handlerFor(home, event, timeout) {
  return { type: 'command', command: process.execPath,
    args: [installedEntry(home), ...(event === 'gate' ? ['gate'] : ['hook', event]), '--host', 'claude', '--home', home],
    timeout, onFailure: 'continue' };
}

// A handler is ours if it runs the installed command of this home, however the user changed or moved it.
const isOwn = (home, handler) => isObject(handler) && Array.isArray(handler.args) &&
  typeof handler.args[0] === 'string' && path.isAbsolute(handler.args[0]) &&
  sameNativePath(handler.args[0], installedEntry(home));

function parse(content) {
  if (content === null) return {};
  let settings;
  try { settings = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(content)); }
  catch { throw new SdlcError('SETTINGS_INVALID', 'settings.json is not valid JSON. Repair it, then try again; nothing was changed'); }
  const groups = isObject(settings) && settings.hooks !== undefined && isObject(settings.hooks) ? Object.values(settings.hooks) : [];
  requireThat(isObject(settings) && (settings.hooks === undefined || isObject(settings.hooks)) &&
    groups.every(entries => Array.isArray(entries) && entries.every(group => isObject(group) && Array.isArray(group.hooks))),
  'SETTINGS_INVALID', 'The hooks in settings.json have an unknown form. Repair them, then try again; nothing was changed');
  return settings;
}

function withoutOwnHooks(home, settings) {
  if (!settings.hooks) return { settings, found: false };
  let found = false;
  const hooks = {};
  for (const [event, groups] of Object.entries(settings.hooks)) {
    const kept = [];
    for (const group of groups) {
      const handlers = group.hooks.filter(handler => !isOwn(home, handler));
      if (handlers.length === group.hooks.length) { kept.push(group); continue; }
      found = true;
      if (handlers.length) kept.push({ ...group, hooks: handlers });
    }
    if (kept.length || !groups.length) hooks[event] = kept;
  }
  if (!found) return { settings, found };
  const { hooks: ignored, ...rest } = settings;
  // Keeps the position of `hooks` among the other settings.
  return { found, settings: Object.keys(hooks).length ? { ...settings, hooks } : rest };
}

const indentation = content => /\n([ \t]+)"/u.exec(content?.toString('utf8') ?? '')?.[1] ?? '  ';
const serialize = (settings, before) => Buffer.from(`${JSON.stringify(settings, null, indentation(before))}\n`);

/** Returns the new content, or the given content if the hooks are already in place. */
export function settingsWithHooks(home, before) {
  const current = parse(before);
  if (!hookProblems(home, current).length) return before;
  const { settings } = withoutOwnHooks(home, current);
  const hooks = { ...settings.hooks };
  for (const [claudeEvent, event, timeout] of CLAUDE_HOOKS) {
    hooks[claudeEvent] = [...(hooks[claudeEvent] ?? []), { hooks: [handlerFor(home, event, timeout)] }];
  }
  const content = serialize({ ...settings, hooks }, before);
  requireThat(content.length <= LIMITS.artifact, 'CAPACITY', 'settings.json would exceed the installed size limit');
  return content;
}

/** Returns the content without our hooks, or null if nothing but our file is left. */
export function settingsWithoutHooks(home, before, { createdByUs = false } = {}) {
  if (before === null) return null;
  const { settings, found } = withoutOwnHooks(home, parse(before));
  if (!found) return before;
  return createdByUs && !Object.keys(settings).length ? null : serialize(settings, before);
}

// The installed hooks may run with another Node than the one that checks them.
const sameHandler = (left, right, { anyNode }) => digest({ ...left, ...(anyNode ? { command: right.command } : {}) }) === digest(right);

function hookProblems(home, settings, options = {}) {
  const problems = [];
  for (const [claudeEvent, event, timeout] of CLAUDE_HOOKS) {
    const own = (settings.hooks?.[claudeEvent] ?? []).flatMap(group => group.hooks
      .filter(handler => isOwn(home, handler)).map(handler => ({ group, handler })));
    if (!own.length) problems.push(`Missing hook in settings.json: ${claudeEvent}`);
    else if (own.length > 1 || ![undefined, '', '*'].includes(own[0].group.matcher) ||
      !sameHandler(own[0].handler, handlerFor(home, event, timeout), options)) {
      problems.push(`Changed hook in settings.json: ${claudeEvent}`);
    }
  }
  return problems;
}

export async function inspectSettings(home) {
  const file = path.join(home, SETTINGS_FILE);
  let settings;
  try { settings = parse(await exists(file) ? await readBytes(file, LIMITS.artifact) : null); }
  catch (error) { return [error.message]; }
  return [...hookProblems(home, settings, { anyNode: true }),
    ...(settings.disableAllHooks === true ? ['settings.json turns off all hooks (disableAllHooks)'] : [])];
}

export async function readSettings(file) {
  if (!await exists(file)) return null;
  requireThat(!(await fs.lstat(file)).isSymbolicLink(), 'PATH',
    'settings.json is a symbolic link. The framework does not change files outside its home');
  return readBytes(file, LIMITS.artifact);
}
