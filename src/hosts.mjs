// The agent CLIs that the framework supports. Each has an adapter of its own that
// knows no other one, and the rest of the framework works with whichever is selected.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { choice, digest, requireThat } from './core.mjs';
import { readJson } from './files.mjs';
import { claude } from './host-claude.mjs';
import { copilot } from './host-copilot.mjs';

const EXECUTING_COPY = fileURLToPath(new URL('..', import.meta.url));

export const HOSTS = Object.freeze({ copilot, claude });
// What a command without --host works with, as before the option existed.
export const DEFAULT_HOST = HOSTS.copilot;

/**
 * A guide marks the parts that are for the users of one agent CLI, so that an
 * installation contains only its own. `repository` marks what no installation needs.
 */
const PART = /^<!-- for ([a-z]+) -->\n([\s\S]*?)^<!-- end -->\n(\n?)/gmu;
export function guideFor(host, text) {
  const own = text.replace(PART, (match, reader, part, gap) => {
    requireThat(reader === 'repository' || Object.hasOwn(HOSTS, reader), 'INSTALL', `Unknown reader of a guide: ${reader}`);
    return reader === host.id ? part + gap : '';
  });
  requireThat(!/^<!-- (?:for\b|end -->)/mu.test(own), 'INSTALL', 'A guide has an incomplete part');
  return own;
}
export const isGuideOfAnother = (host, file) => Object.values(HOSTS).some(other => other !== host && other.guide === file);

export const hostHome = (host, home) => path.resolve(home ??
  (process.env[host.homeVariable] || path.join(os.homedir(), host.homeDirectory)));

/** Whether `input` is what the user wrote for this receipt, whichever words the CLI put around it. */
export function holdsInput(host, receipt, input) {
  if (typeof input !== 'string') return false;
  // An answer that an earlier version captured is stored as the CLI reported it.
  const texts = receipt.source === 'ask_user' ? [host.typedAnswer(input), input] : [host.typedMessage(input)];
  return texts.some(text => digest(text) === receipt.inputDigest);
}

const manifestFile = home => path.join(home, 'sdlc', 'install-manifest.json');
export const manifestHost = manifest => manifest?.host ?? DEFAULT_HOST.id;

// The installed package.json tells it too, in case the manifest is lost or damaged.
export async function installedHost(home) {
  const read = file => readJson(file, { optional: true }).catch(() => null);
  const manifest = await read(manifestFile(home));
  return manifest ? manifestHost(manifest) : (await read(path.join(home, 'sdlc', 'package.json')))?.installedFor ?? null;
}

/** Finds the host and the home of a command. An installed copy belongs to one of each. */
export async function selectHost({ host, home } = {}, { executingCopy = EXECUTING_COPY } = {}) {
  if (host === undefined && home === undefined) {
    const own = path.dirname(executingCopy.replace(/[\\/]+$/u, ''));
    const owner = path.basename(path.resolve(executingCopy)) !== 'sdlc' ? null : await installedHost(own);
    if (Object.hasOwn(HOSTS, owner ?? '')) return { host: HOSTS[owner], home: own };
  }
  const selected = HOSTS[host === undefined ? DEFAULT_HOST.id : choice(host, Object.keys(HOSTS), '--host')];
  const directory = hostHome(selected, home);
  const owner = await installedHost(directory);
  if (host === undefined && home !== undefined && Object.hasOwn(HOSTS, owner ?? '')) return { host: HOSTS[owner], home: directory };
  requireThat(owner === null || owner === selected.id, 'HOST_MISMATCH',
    `${directory} belongs to the installation for another agent CLI, not for ${selected.name}. Choose another --home or --host`);
  return { host: selected, home: directory };
}
