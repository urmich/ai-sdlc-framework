import { AsyncLocalStorage } from 'node:async_hooks';
import * as fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { choice, installedClaudeCommand, LIMITS, newId, requireThat, SdlcError } from './core.mjs';
import { canonicalPath, exists, isLocalPidDead, publishExclusiveJson, readBytes, readJson,
  recoverDeadLock, resolveCopilotHome, withLock } from './files.mjs';
import { commandWords, parsePowerShellCallInvocation, sameNativePath } from './platform.mjs';

export const SUPPORTED_HOSTS = Object.freeze(['copilot', 'claude']);
export const DEFAULT_HOST = 'copilot';
export const INSTALL_LOCK = '.ai-sdlc-framework.install.lock';
const LEASES = '.ai-sdlc-framework.leases';
const OWNER = 'ai-sdlc-framework';
const BLOCK_START = '<!-- ai-sdlc-framework:start -->';
const waitMs = 250;
const activeLeases = new AsyncLocalStorage();

export const CLAUDE_HOOK_EVENTS = Object.freeze({
  SessionStart: 'sessionStart',
  UserPromptSubmit: 'userPromptSubmitted',
  PreToolUse: 'gate',
  PostToolUse: 'postToolUse',
  PostToolUseFailure: 'postToolUseFailure',
  PermissionDenied: 'permissionDenied',
  PreCompact: 'preCompact',
  Stop: 'agentStop',
  SessionEnd: 'sessionEnd',
});

export const HOSTS = Object.freeze({
  copilot: Object.freeze({
    displayName: 'GitHub Copilot CLI', shortName: 'Copilot',
    instructionsFile: 'copilot-instructions.md', homeVariable: 'COPILOT_HOME',
    reviewDisplay: 'GitHub Copilot CLI /review',
  }),
  claude: Object.freeze({
    displayName: 'Claude Code CLI', shortName: 'Claude Code',
    instructionsFile: 'CLAUDE.md', homeVariable: 'CLAUDE_CONFIG_DIR',
    reviewDisplay: 'Claude Code /code-review (/review)',
  }),
});

export function validateCliHost(cliHost = DEFAULT_HOST) {
  return choice(cliHost, SUPPORTED_HOSTS, '--host');
}

export function resolveHostHome(cliHost, explicitHome) {
  return validateCliHost(cliHost) === DEFAULT_HOST ? resolveCopilotHome(explicitHome) :
    path.resolve(explicitHome ?? (process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')));
}

export function resolveSessionId(flags, cliHost, env = process.env) {
  return flags.session ?? env.SDLC_SESSION_ID ??
    (cliHost === 'claude' ? env.CLAUDE_CODE_SESSION_ID : undefined);
}
export function isCreditedReceiptSource(cliHost, source) {
  return source === 'userPromptSubmitted' || (cliHost !== 'claude' && source === 'ask_user');
}
export const manifestHost = value => value.host ?? DEFAULT_HOST;
export const eventHost = event => event.cliHost ?? DEFAULT_HOST;
export const eventMatchesBinding = (event, binding) =>
  event.workItemId === binding.workItemId && eventHost(event) === manifestHost(binding) &&
  event.workItemInstanceId === binding.workItemInstanceId;
export function assertWorkItemEvent(event, binding) {
  requireThat(eventHost(event) === manifestHost(binding), 'HOST_MISMATCH',
    'Effective event belongs to another CLI integration');
  requireThat(event.workItemInstanceId === binding.workItemInstanceId, 'BINDING',
    'Effective event belongs to a different work-item instance');
}

export function renderHostProse(text, cliHost, home, { instructions = false, renderPaths = part => part } = {}) {
  if (cliHost !== 'claude') return text;
  // Older Copilot installers render these same assets without host substitutions.
  const terms = new Map([
    ['GitHub Copilot CLI `/review`', 'Claude Code CLI `/code-review` (alias `/review`)'],
    ['Copilot CLI\n   `/review`', 'Claude Code CLI\n   `/code-review` (alias `/review`)'],
    ['Copilot home', 'Claude config home'],
    ['Copilot', 'Claude Code'],
    ['built-in /review', 'built-in /code-review'],
    ['`/review`', '`/code-review`'],
    ['`sdlc doctor`', `\`${installedClaudeCommand('doctor', home).replaceAll('`', '\\u0060')}\``],
  ]);
  // Transform only original template fragments, never a path or command inserted by the other renderer.
  const rendered = text.split(
    /(GitHub Copilot CLI `\/review`|Copilot CLI\n {3}`\/review`|Copilot home|\bCopilot\b|built-in \/review|`\/review`|`sdlc doctor`)/gu,
  ).map((part, index) => index % 2 ? terms.get(part) : renderPaths(part)).join('');
  if (!instructions) return rendered;
  const flags = `--host claude --home ${JSON.stringify(home).replaceAll('`', '\\u0060')}`;
  return rendered.trimEnd() +
    `\n\nAppend the literal arguments \`${flags}\` to every installed CLI invocation; do not use a bare \`sdlc\` launcher.` +
    '\n\nCapture approvals and overrides only from a direct user prompt (`UserPromptSubmit`), never from `AskUserQuestion`. The offline ledger cannot establish human origin for unmarked host-initiated turns. For native Review, explicitly target `<comparisonBase>..HEAD` plus the uncommitted working tree and untracked candidate files. Include nits and pre-existing findings; Claude Code >=2.1.339 provides `--include-nits --include-pre-existing`. Record the result as user-attested, not vendor-authenticated.\n';
}

export function formatHookOutput(cliHost, command, event, result) {
  const advisory = command === 'gate' && result.advisory && result.advisoryReason &&
    `AI SDLC advisory: ${String(result.advisoryReason).replace(/\s+/gu, ' ').slice(0, 500)}`;
  if (cliHost === DEFAULT_HOST) {
    if (command !== 'gate' || (!result.advisory && !result.unmanaged)) return `${JSON.stringify(result)}\n`;
    return advisory ? `${JSON.stringify({ type: 'progress', message: advisory })}\n{}\n` : '{}\n';
  }
  if (advisory) return `${JSON.stringify({
    systemMessage: advisory,
    hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: advisory },
  })}\n`;
  if (command === 'hook' && result.additionalContext &&
    ['sessionStart', 'postToolUse', 'postToolUseFailure'].includes(event)) {
    const hookEventName = Object.keys(CLAUDE_HOOK_EVENTS).find(key => CLAUDE_HOOK_EVENTS[key] === event);
    return `${JSON.stringify({ hookSpecificOutput: { hookEventName, additionalContext: result.additionalContext } })}\n`;
  }
  return '{}\n';
}

export async function statOrMissing(file) {
  try { return await fs.lstat(file); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return null; }
}

export function isFrameworkHook(handler, entries) {
  if (handler?.type !== 'command') return false;
  const match = args => typeof args?.[0] === 'string' && ['gate', 'hook'].includes(args[1]) &&
    path.isAbsolute(args[0]) && entries.some(entry => sameNativePath(args[0], entry));
  if (Array.isArray(handler.args)) return match(handler.args);
  const shell = handler.shell ?? (process.platform === 'win32' ? 'powershell' : 'bash');
  const words = (shell === 'powershell' && parsePowerShellCallInvocation(handler.command)) ||
    commandWords(shell, handler.command);
  return Boolean(words && (match(words) || match(words.slice(1))));
}

export const hostRecord = cliHost => ({ schemaVersion: 1, owner: OWNER, host: validateCliHost(cliHost) });

async function childDirectory(parent, name, allowRedirectedParents) {
  const child = path.join(parent, name);
  const stat = await statOrMissing(child);
  if (!stat) return null;
  if (stat.isSymbolicLink() && allowRedirectedParents) return null;
  requireThat(stat.isDirectory() && !stat.isSymbolicLink(), 'PATH', `${name} must be a physical directory`);
  return child;
}

async function optionalInventory(sdlc, allowRedirectedParents) {
  try { return await readJson(path.join(sdlc, 'install-manifest.json'), { optional: true }); }
  catch (error) {
    if (['JSON', 'CAPACITY'].includes(error.code) || (allowRedirectedParents && error.code === 'PATH')) return null;
    throw error;
  }
}

async function markedInstructions(home, file) {
  const target = path.join(home, file);
  if (!(await statOrMissing(target))?.isFile()) return false;
  try { return (await readBytes(target, LIMITS.artifact)).includes(BLOCK_START); }
  catch (error) { if (error.code !== 'CAPACITY') throw error; return false; }
}

async function markedClaudeSettings(home) {
  const target = path.join(home, 'settings.json');
  if (!(await statOrMissing(target))?.isFile()) return false;
  let settings;
  try { settings = await readJson(target, { limit: LIMITS.artifact }); }
  catch (error) { if (!['CAPACITY', 'JSON'].includes(error.code)) throw error; return false; }
  const entry = path.join(home, 'sdlc', 'bin', 'sdlc.mjs');
  return Object.values(settings?.hooks ?? {}).some(groups => Array.isArray(groups) &&
    groups.some(group => Array.isArray(group?.hooks) &&
      group.hooks.some(handler => isFrameworkHook(handler, [entry]))));
}

export async function inspectHostOwnership(home, { allowRedirectedParents = false } = {}) {
  const sdlc = await childDirectory(home, 'sdlc', allowRedirectedParents);
  const runtime = sdlc && await childDirectory(sdlc, 'runtime', allowRedirectedParents);
  let recorded = null;
  if (runtime) {
    try {
      const file = path.join(runtime, 'host.json');
      if (await exists(file)) {
        recorded = await readJson(file, { limit: LIMITS.record });
        requireThat(recorded?.schemaVersion === 1 && recorded.owner === OWNER &&
          SUPPORTED_HOSTS.includes(recorded.host) && Object.keys(recorded).length === 3,
        'INSTALL_CONFLICT', 'Invalid runtime host owner');
      }
    } catch (error) {
      if (error.code === 'INSTALL_CONFLICT') throw error;
      throw new SdlcError('INSTALL_CONFLICT', 'Cannot verify runtime host ownership', { causeCode: error.code });
    }
  }
  const inventory = sdlc && await optionalInventory(sdlc, allowRedirectedParents);
  const known = new Set();
  if (recorded) known.add(recorded.host);
  if (inventory?.owner === OWNER && inventory.schemaVersion === 1) {
    if (SUPPORTED_HOSTS.includes(inventory.host)) known.add(inventory.host);
    else if (inventory.host === undefined) known.add(DEFAULT_HOST);
  }
  const hooks = await statOrMissing(path.join(home, 'hooks'));
  if ((hooks?.isDirectory() && (await statOrMissing(path.join(home, 'hooks', 'sdlc.json')))?.isFile()) ||
    await markedInstructions(home, HOSTS.copilot.instructionsFile)) known.add(DEFAULT_HOST);
  if (await markedInstructions(home, HOSTS.claude.instructionsFile) || await markedClaudeSettings(home)) known.add('claude');
  if (!known.size && runtime) {
    for (const name of ['registry.json', 'sessions', 'work-items', 'pipeline-monitors',
      'pipeline-monitor-associations', 'pipeline-monitor-notices']) {
      if (await exists(path.join(runtime, name))) { known.add(DEFAULT_HOST); break; }
    }
  }
  requireThat(known.size <= 1, 'HOST_MISMATCH', 'Multiple integrations claim the same framework home');
  return { cliHost: [...known][0] ?? null, recorded: Boolean(recorded) };
}

export async function requireHostOwnership(home, cliHost, options) {
  const owner = await inspectHostOwnership(home, options);
  requireThat(owner.cliHost === null || owner.cliHost === cliHost, 'HOST_MISMATCH',
    'Selected home belongs to a different CLI integration');
  return owner;
}

async function unlinkLease(file) {
  const deadline = Date.now() + waitMs;
  while (true) {
    try { await fs.unlink(file); return; }
    catch (error) {
      if (error.code === 'ENOENT') return;
      if (process.platform !== 'win32' || !['EPERM', 'EBUSY'].includes(error.code) || Date.now() >= deadline) throw error;
      await delay(10);
    }
  }
}

async function bootstrapOwnership(home, runtime, cliHost, mutate) {
  const inspected = await requireHostOwnership(home, cliHost);
  if (inspected.recorded || (!mutate && inspected.cliHost)) return false;
  return withLock(path.join(home, LEASES, 'bootstrap.lock'), async () => {
    const current = await requireHostOwnership(home, cliHost);
    if (mutate && !current.recorded) {
      await publishExclusiveJson(path.join(runtime, 'host.json'), hostRecord(cliHost), LIMITS.record);
    }
    return !mutate && current.cliHost === null;
  });
}

export async function withRuntimeLease(runtime, cliHost, mutate, fn) {
  const canonical = await canonicalPath(runtime);
  requireThat(sameNativePath(canonical, runtime), 'PATH', 'Runtime storage must not traverse symlinks');
  const home = path.dirname(path.dirname(canonical));
  const key = process.platform === 'win32' ? canonical.toLowerCase() : canonical;
  const active = activeLeases.getStore();
  const enclosing = active?.get(key);
  if (enclosing?.live) {
    requireThat(enclosing.cliHost === cliHost, 'HOST_MISMATCH', 'Nested runtime operation selected another CLI integration');
    if (mutate && !enclosing.mutate) {
      await bootstrapOwnership(home, canonical, cliHost, true);
      enclosing.mutate = true;
    }
    return fn();
  }
  await requireHostOwnership(home, cliHost);
  const lock = path.join(home, INSTALL_LOCK);
  const token = newId('lease');
  const file = path.join(home, LEASES, `${token}.lease`);
  const deadline = Date.now() + waitMs;
  while (true) {
    if (!await exists(lock)) {
      const data = { schemaVersion: 1, token, cliHost, host: os.hostname(),
        pid: process.pid, acquiredAt: new Date().toISOString() };
      try {
        await publishExclusiveJson(file, data, LIMITS.record);
        if (!await exists(lock)) break;
      } catch (error) {
        if (error.code !== 'EEXIST') await unlinkLease(file);
        throw error;
      }
      await unlinkLease(file);
    } else {
      await recoverDeadLock(lock);
    }
    requireThat(Date.now() < deadline, 'LOCK_BUSY', 'Framework maintenance is in progress');
    await delay(10);
  }
  const lease = { live: true, cliHost, mutate };
  try {
    const observedUnowned = await bootstrapOwnership(home, canonical, cliHost, mutate);
    const result = await activeLeases.run(new Map([...(active ?? []), [key, lease]]), fn);
    if (observedUnowned) await requireHostOwnership(home, cliHost);
    return result;
  } finally {
    lease.live = false;
    await unlinkLease(file);
  }
}

export async function drainRuntimeLeases(home) {
  const directory = await childDirectory(home, LEASES, false);
  if (!directory) return;
  const deadline = Date.now() + waitMs;
  while (true) {
    let live = false;
    for (const name of await fs.readdir(directory)) {
      if (!/^lease-[a-f0-9-]+\.lease(?:\.publish-[a-f0-9-]+\.candidate)?$/u.test(name)) continue;
      const file = path.join(directory, name);
      const before = await statOrMissing(file);
      if (!before) continue;
      const stale = Date.now() - before.mtimeMs >= 1000;
      if (name.endsWith('.candidate') && !stale) continue;
      let owner;
      try { owner = await readJson(file, { optional: true, limit: LIMITS.record }); }
      catch (error) {
        if (error.code === 'STALE' || (process.platform === 'win32' && ['EPERM', 'EBUSY', 'EACCES', 'EBADF'].includes(error.code))) {
          live = true;
          continue;
        }
        if (!['JSON', 'CAPACITY'].includes(error.code)) throw error;
      }
      if (owner && isLocalPidDead(owner) && name.endsWith('.lease')) {
        if (!await recoverDeadLock(file)) live = true;
      } else if (stale && (!owner || (name.endsWith('.candidate') && isLocalPidDead(owner)))) {
        const current = await statOrMissing(file);
        if (!current) continue;
        if (current.ino === before.ino && current.dev === before.dev && current.mtimeMs === before.mtimeMs &&
          current.size === before.size) await unlinkLease(file);
        else live = true;
      } else if (name.endsWith('.lease')) live = true;
    }
    if (!live) return;
    requireThat(Date.now() < deadline, 'LOCK_BUSY', 'An operational framework lease has not drained');
    await delay(10);
  }
}
