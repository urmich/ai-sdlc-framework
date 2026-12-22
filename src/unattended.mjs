import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { requireThat } from './core.mjs';
import { exists, readJson, updateJson } from './files.mjs';
import { parseReviewerSettings } from './doc-review.mjs';

const execute = promisify(execFile);
const MAX_ANCESTORS = 8;
const LOOKUP_TIMEOUT_MS = 10_000;
// One entry per supported agent CLI: how to recognize its process, and the
// options that say whether a person is at the terminal. A prompt follows its own
// option, so the first of these options decides even when the prompt quotes one.
const HOSTS = [{
  process: /(?:^|[\\/"])copilot(?:\.exe)?(?:["\s]|$)|[\\/]@github[\\/]copilot[\\/][^\\/\s"]+\.js(?:["\s]|$)/iu,
  option: /\s(?:--(prompt|interactive)(?=[\s=]|$)|-s?([pi]))/u,
  unattended: ['prompt', 'p'],
}];

const settingsFile = store => path.join(store.runtime, 'settings.json');

export async function readUnattendedSetting(store) {
  const { unattended } = await readJson(settingsFile(store), { optional: true }) ?? {};
  return { unattended: unattended?.enabled === true,
    ...(unattended?.model ? { model: unattended.model } : {}),
    ...(unattended?.reasoningEffort ? { reasoningEffort: unattended.reasoningEffort } : {}) };
}

export async function unattendedCommand(store, value = 'status', { model, reasoningEffort } = {}, env = process.env) {
  requireThat(['on', 'off', 'status'].includes(value), 'INPUT', 'Use unattended on|off|status');
  requireThat(value === 'on' || (model === undefined && reasoningEffort === undefined), 'INPUT',
    '--model and --reasoning-effort are supported only with unattended on');
  if (value === 'status') return readUnattendedSetting(store);
  requireThat(!env.COPILOT_AGENT_SESSION_ID, 'AUTHORITY',
    'Only a person can change this setting; run the command in a terminal, outside an agent session');
  requireThat(value === 'off' || await exists(path.join(store.home, 'sdlc', 'install-manifest.json')), 'INSTALL',
    `The framework is not installed in ${store.home}; install it first or select its Copilot home with --home`);
  const parsed = parseReviewerSettings({ unattended: value === 'on', model, reasoningEffort });
  requireThat(parsed.modelState !== 'invalid', 'INPUT', 'Invalid --model; use a model ID of your agent CLI');
  requireThat(parsed.effortState !== 'invalid', 'INPUT', 'Invalid --reasoning-effort');
  await updateJson(settingsFile(store), { schemaVersion: 1, revision: 0 }, settings => ({ ...settings,
    unattended: { enabled: parsed.enabled, model: parsed.requestedModel, reasoningEffort: parsed.requestedReasoningEffort } }));
  return readUnattendedSetting(store);
}

// Returns true or false for a known agent CLI, or null when none is recognized.
export function startedUnattended(commandLines) {
  for (const line of commandLines) {
    const host = HOSTS.find(candidate => candidate.process.test(line));
    if (!host) continue;
    const [, long, short] = host.option.exec(line) ?? [];
    return host.unattended.includes(long ?? short);
  }
  return null;
}

async function processEntry(pid, platform) {
  if (platform === 'linux') {
    const [command, status] = await Promise.all([readFile(`/proc/${pid}/cmdline`, 'utf8'),
      readFile(`/proc/${pid}/status`, 'utf8')]);
    return [Number(/^PPid:\s+(\d+)/mu.exec(status)?.[1]), command.replaceAll('\0', ' ')];
  }
  const { stdout } = await execute('/bin/ps', ['-ww', '-o', 'ppid=,args=', '-p', String(pid)],
    { timeout: LOOKUP_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 });
  const [, parent, command] = /^\s*(\d+)\s([\s\S]*)$/u.exec(stdout) ?? [];
  return [Number(parent), command ?? ''];
}

// The command lines of the processes that started this one, nearest first.
async function ancestorCommandLines(pid, platform = process.platform) {
  if (platform === 'win32') {
    const script = `[Console]::OutputEncoding=[Text.Encoding]::UTF8;$p=${pid};$r=@();` +
      `for($i=0;$i -lt ${MAX_ANCESTORS} -and $p;$i++){$c=Get-CimInstance Win32_Process -Filter "ProcessId=$p";` +
      'if(!$c){break};$r+=[string]$c.CommandLine;$p=$c.ParentProcessId};ConvertTo-Json -Compress -InputObject $r';
    const shell = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const { stdout } = await execute(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: LOOKUP_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024, windowsHide: true });
    return JSON.parse(stdout);
  }
  const lines = [];
  for (let current = pid; current > 1 && lines.length < MAX_ANCESTORS;) {
    let command;
    [current, command] = await processEntry(current, platform);
    lines.push(command);
  }
  return lines;
}

// Decides one session at its start. Only the user's saved setting can turn the
// mode on, and only for a session that nobody is sitting at. A program that runs
// the framework's hooks itself says so with `attended` in the sessionStart
// payload. Otherwise the agent CLI's own command line decides; an unknown one or
// a failed lookup leaves every approval with the person.
export async function unattendedStartup(store, payload, { commandLines = () => ancestorCommandLines(process.ppid) } = {}) {
  const { unattended, ...reviewer } = await readUnattendedSetting(store);
  if (!unattended) return { settings: { unattended: false } };
  let started = null;
  if (typeof payload?.attended === 'boolean') started = !payload.attended;
  else try { started = startedUnattended(await commandLines()); } catch { /* Undetermined. */ }
  return { settings: started ? { unattended: true, ...reviewer } : { unattended: false }, undetermined: started === null };
}
