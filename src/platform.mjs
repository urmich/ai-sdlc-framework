import path from 'node:path';
import * as fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execute = promisify(execFile);
export const HOST_PLATFORMS = ['darwin', 'win32', 'linux'];
export const SHELL_FAMILIES = ['bash', 'powershell', 'cmd'];

export function normalizeToolName(value, {
  platform = process.platform,
  shellHint,
} = {}) {
  if (typeof value !== 'string' || !value) return value;
  const stripped = value.replace(/^functions\./u, '');
  if (stripped === 'Bash' && platform === 'win32') {
    const hinted = normalizeToolName(shellHint, { platform });
    return SHELL_FAMILIES.includes(hinted) ? hinted : 'ambiguous-shell';
  }
  const key = stripped.toLowerCase().replace(/[\s_.-]/gu, '');
  const aliases = {
    bash: 'bash',
    shell: 'bash',
    read: 'view',
    write: 'create',
    edit: 'edit',
    glob: 'glob',
    grep: 'grep',
    webfetch: 'web_fetch',
    websearch: 'web_search',
    askuserquestion: 'ask_user',
    powershell: 'powershell',
    powershellextension: 'powershell',
    powershellcore: 'powershell',
    powershellexe: 'powershell',
    pwsh: 'powershell',
    cmd: 'cmd',
    cmdexe: 'cmd',
    commandprompt: 'cmd',
  };
  return aliases[key] ?? stripped;
}

export function shellWords(command) {
  if (typeof command !== 'string' || /[;&|<>`$\n\r]/u.test(command)) return null;
  const words = [];
  let word = '', quote = null, started = false;
  for (let index = 0; index < command.length; index++) {
    const char = command[index];
    if (quote) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"' && ['"', '\\'].includes(command[index + 1])) word += command[++index];
      else word += char;
      started = true;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/u.test(char)) {
      if (started) {
        words.push(word);
        word = '';
        started = false;
      }
    } else if (char === '\\') {
      if (++index >= command.length) return null;
      word += command[index];
      started = true;
    } else {
      word += char;
      started = true;
    }
  }
  if (quote) return null;
  if (started) words.push(word);
  return words;
}

export function powerShellWords(command) {
  if (typeof command !== 'string' || /[;&|<>`$\n\r]/u.test(command)) return null;
  if (/^\s*["']/u.test(command)) return null;
  const words = [];
  let word = '', quote = null, started = false, justClosedQuote = false;
  for (let index = 0; index < command.length; index++) {
    const char = command[index];
    if (quote) {
      if (char === quote && command[index + 1] === quote) {
        word += quote;
        index++;
      } else if (char === quote) {
        quote = null;
        justClosedQuote = true;
      } else {
        word += char;
      }
      started = true;
    } else if (char === '"' || char === "'") {
      if (justClosedQuote) return null;
      quote = char;
      started = true;
    } else if (/\s/u.test(char)) {
      if (started) {
        if (word === '') return null;
        words.push(word);
        word = '';
        started = false;
      }
      justClosedQuote = false;
    } else {
      if (justClosedQuote) return null;
      word += char;
      started = true;
    }
  }
  if (quote) return null;
  if (started) {
    if (word === '') return null;
    words.push(word);
  }
  if (words.some(value => value.startsWith('-') && value.includes(':'))) return null;
  return words;
}

export function cmdWords(command) {
  if (typeof command !== 'string' ||
      !/^[\x09\x20-\x7e]*$/u.test(command) ||
      /[&|<>^%!()\n\r]/u.test(command)) return null;
  const words = [];
  let word = '', quoted = false, started = false, justClosedQuote = false;
  for (let index = 0; index < command.length; index++) {
    const char = command[index];
    if (quoted) {
      if (char === '"') {
        if (word.endsWith('\\')) return null;
        quoted = false;
        justClosedQuote = true;
      } else {
        word += char;
      }
      started = true;
    } else if (char === '"') {
      if (started || justClosedQuote) return null;
      quoted = true;
      started = true;
    } else if (char === ' ' || char === '\t') {
      if (started) {
        words.push(word);
        word = '';
        started = false;
      }
      justClosedQuote = false;
    } else {
      if (justClosedQuote) return null;
      word += char;
      started = true;
    }
  }
  if (quoted) return null;
  if (started) words.push(word);
  if (['call', 'cmd', 'cmd.exe', 'start'].includes(words[0]?.toLowerCase())) return null;
  return words;
}

export function commandWords(shell, command) {
  if (shell === 'bash') return shellWords(command);
  if (shell === 'powershell') return powerShellWords(command);
  if (shell === 'cmd') return cmdWords(command);
  return null;
}

const shellSyntax = ({ comment = '(?!)', document = '(?!)', quoted, escape = '(?!)', join, plain }) => new RegExp(
  `(?<comment>${comment})|(?<document>${document})|` +
  `(?<redirect><<<|&>>?|>\\||>>|[<>]&?)[ \\t]*(?<target>(?:${quoted}|${escape}|${plain})+)|` +
  `(?<join>${join})|(?<quoted>${quoted})|(?<escape>${escape})|(?<plain>[^\\S\\r\\n]+|${plain})`, 'uy');
const COMMENT = String.raw`(?<![^\s;|&(])#[^\r\n]*`;
const SHELL_SYNTAX = {
  bash: shellSyntax({ comment: COMMENT,
    document: String.raw`<<(?<tabs>-?)[ \t]*(?:'(?<literal>[^'\r\n]+)'|"(?<alsoLiteral>[^"\r\n]+)"|(?<expanded>[\w-]+))`,
    quoted: String.raw`"(?:\\[\s\S]|[^"\\])*"|'[^']*'`, escape: String.raw`\\(?:\r\n|[\s\S])`,
    join: String.raw`\|\||&&|\|&?|[;&]|\r?\n`, plain: String.raw`[^\s"'\\;|&<>]+` }),
  powershell: shellSyntax({ comment: COMMENT,
    quoted: "@'\\r?\\n[\\s\\S]*?\\r?\\n'@|@\"\\r?\\n[\\s\\S]*?\\r?\\n\"@|\"(?:`[\\s\\S]|\"\"|[^\"`\u2018-\u201f])*\"|'(?:''|[^'\u2018-\u201f])*'",
    escape: '`(?:\\r\\n|[\\s\\S])',
    // A single "&" calls the command after it, and curly quotes are quotes too.
    join: String.raw`\|\||&&|[|;]|\r?\n`, plain: "(?:(?!&&)[^\\s\"'`;|<>\u2018-\u201f])+" }),
  cmd: shellSyntax({ quoted: '"[^"]*"', join: String.raw`\|\||&&|[|&]|\r?\n`, plain: String.raw`[^\s"|&<>]+` }),
};

// Whether the shell runs a command inside this text.
const runsCommand = (shell, text) => shell === 'powershell' ? /\$\(/u.test(text.replace(/`[\s\S]/gu, '')) :
  shell === 'bash' && /`|[$<>]\(/u.test(text.replace(/\\[\s\S]/gu, ''));

function hereDocument(command, start, { tabs, delimiter }) {
  for (let at = start; at < command.length;) {
    const next = command.indexOf('\n', at);
    const end = next < 0 ? command.length : next;
    const line = command.slice(at, end).replace(/\r$/u, '');
    if ((tabs ? line.replace(/^\t+/u, '') : line) === delimiter) return { text: command.slice(start, at), end: end + 1 };
    at = end + 1;
  }
  return null;
}

/**
 * Splits a shell command into its pipelines, or returns null if it cannot be read. Of each pipeline: its `text`
 * without comments, whether the shell `runsText` that it quotes, and its commands. A command has its `code` without
 * redirections and with neutral text in quotes, its `bare` code without that text, and `writes` if its output
 * goes to a file.
 */
export function shellPipelines(shell, command) {
  const syntax = SHELL_SYNTAX[shell];
  if (!syntax || typeof command !== 'string') return null;
  const pipelines = [];
  let pipeline;
  let current;
  let documents = [];
  const startCommand = () => pipeline.commands.push(current = { code: '', bare: '', writes: false });
  const startPipeline = () => {
    pipelines.push(pipeline = { text: '', runsText: false, commands: [] });
    startCommand();
  };
  startPipeline();
  for (let at = 0; at < command.length;) {
    syntax.lastIndex = at;
    const match = syntax.exec(command);
    if (!match) return null;
    at = syntax.lastIndex;
    const { comment, document, redirect, target, join, quoted, escape, plain } = match.groups;
    if (comment !== undefined) continue;
    if (join !== undefined) {
      const started = /\n/u.test(join) ? documents.splice(0) : [];
      for (const { owner, ...rest } of started) {
        const body = hereDocument(command, at, rest);
        if (!body) return null;
        owner.text += `\n${body.text}`;
        owner.runsText ||= !rest.literal && runsCommand(shell, body.text);
        at = body.end;
      }
      if (/^\|&?$/u.test(join)) {
        pipeline.text += join;
        startCommand();
      } else if (current.code.trim() || pipeline.commands.length === 1) startPipeline();
      continue;
    }
    pipeline.text += match[0];
    if (document !== undefined) {
      const { tabs, literal, alsoLiteral, expanded } = match.groups;
      documents.push({ owner: pipeline, tabs: Boolean(tabs), literal: expanded === undefined,
        delimiter: literal ?? alsoLiteral ?? expanded });
    } else if (redirect !== undefined) {
      // The number of a stream belongs to the redirection.
      for (const key of ['code', 'bare']) current[key] = current[key].replace(/(^|\s)(?:\d|\*)$/u, '$1');
      current.writes ||= redirect.includes('>') && !(redirect.endsWith('&') && /^[\d-]$/u.test(target)) &&
        !/^(?:\/dev\/null|\$null|nul)$/iu.test(target);
      pipeline.runsText ||= runsCommand(shell, match[0]);
    } else if (quoted !== undefined) {
      const mark = quoted.startsWith('@') ? quoted[1] : quoted[0];
      const text = quoted.startsWith('@') ? quoted.slice(2, -2).replaceAll(mark, ' ') : quoted.slice(1, -1);
      current.code += mark + text.replace(mark === "'" ? /[;|&<>`$\r\n]/gu : /[;|&<>\r\n]/gu, ' ') + mark;
      current.bare += text === 'hook' ? text : '""';
      pipeline.runsText ||= mark === '"' && runsCommand(shell, text);
    } else if (!escape?.endsWith('\n')) {
      current.code += escape ?? plain;
      current.bare += escape ?? plain;
    }
  }
  return documents.length ? null : pipelines.filter(({ text }) => text.trim());
}

export function isWindowsDevicePath(value) {
  if (typeof value !== 'string') return false;
  return /^\\\\[?.]\\/u.test(value.replaceAll('/', '\\'));
}

export function isUncPath(value) {
  if (typeof value !== 'string' || isWindowsDevicePath(value)) return false;
  return /^\\\\[^\\?][^\\]*\\[^\\]+/u.test(value.replaceAll('/', '\\'));
}

function normalizedPath(value, platform) {
  const api = platform === 'win32' ? path.win32 : path.posix;
  return api.normalize(value);
}

export function sameNativePath(left, right, platform = process.platform) {
  return normalizedPath(left, platform) === normalizedPath(right, platform);
}

export function withinNativePath(root, file, platform = process.platform) {
  const api = platform === 'win32' ? path.win32 : path.posix;
  const normalizedRoot = normalizedPath(root, platform);
  const normalizedFile = normalizedPath(file, platform);
  const rootParts = normalizedRoot.slice(api.parse(normalizedRoot).root.length)
    .split(api.sep).filter(Boolean);
  const fileParts = normalizedFile.slice(api.parse(normalizedFile).root.length)
    .split(api.sep).filter(Boolean);
  if (api.parse(normalizedRoot).root !== api.parse(normalizedFile).root ||
      rootParts.length > fileParts.length) return false;
  return rootParts.every((part, index) => part === fileParts[index]);
}

export function repositoryRelativePath(root, file, platform = process.platform) {
  const api = platform === 'win32' ? path.win32 : path.posix;
  return api.relative(root, file).split(api.sep).join('/');
}

async function executableVersion(command, args) {
  try {
    const result = await execute(command, args, {
      encoding: 'utf8',
      timeout: 2000,
      windowsHide: true,
      env: process.env,
    });
    return { available: true, version: `${result.stdout}${result.stderr}`.trim().split(/\r?\n/u)[0] || 'available' };
  } catch (error) {
    if (error.code === 'ENOENT') return { available: false, reason: 'not found' };
    return { available: false, reason: error.code ?? error.message };
  }
}

export async function platformCapabilities({
  platform = process.platform,
  arch = process.arch,
  nodeVersion = process.version,
} = {}) {
  const shells = {};
  if (platform === 'win32') {
    const systemRoot = process.env.SystemRoot ?? 'C:\\Windows';
    const windowsPowerShell = path.win32.join(systemRoot,
      'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    shells.cmd = await executableVersion(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'ver']);
    shells.powershell = await executableVersion(windowsPowerShell,
      ['-NoLogo', '-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']);
    shells.bash = { available: false, reason: 'not a required Windows adapter' };
  } else {
    shells.bash = await executableVersion('/bin/sh', ['-c', 'printf %s \"$0\"']);
    shells.powershell = await executableVersion('pwsh',
      ['-NoLogo', '-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()']);
    shells.cmd = { available: false, reason: 'Windows-only adapter' };
  }
  return {
    platform,
    arch,
    nodeVersion,
    nodeSupported: Number(process.versions.node.split('.')[0]) >= 22,
    shells,
    paths: {
      spaces: true,
      driveLetters: platform === 'win32',
      unc: platform === 'win32',
      cmdUncCwd: false,
      deviceNamespaces: false,
      caseComparison: 'case-preserving canonical ancestry',
    },
    filesystem: {
      atomicReplace: true,
      boundedWindowsReplaceRetry: true,
      posixModes: platform !== 'win32',
      reparsePoints: platform === 'win32' ? 'canonicalize-and-recheck' : 'not-applicable',
    },
    verification: {
      status: 'unverified',
      source: 'Native host checkpoints are external evidence; installation does not manufacture a pass.',
    },
  };
}

export async function isDirectorySymbolicLinkOrJunction(file) {
  const stat = await fs.lstat(file);
  return stat.isSymbolicLink();
}
