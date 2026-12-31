// Coding begins after the design is finished. This finds project files that an unattended run changed before that.
import path from 'node:path';
import { loadConfig } from './artifacts.mjs';
import { phaseGeneration } from './authority.mjs';
import { requireThat } from './core.mjs';
import { readJson, updateJson } from './files.mjs';
import { git } from './git.mjs';
import { changedFiles, listed } from './review-task.mjs';

export const STAGES = { requirements: 'Requirements', 'test-design': 'Test Design', 'technical-design': 'Technical Design', coding: 'Coding' };
export const WAY_OUT = 'If the reviews do not come to an end or the budget is nearly used, do not go on without them: ' +
  'commit what is finished, report the open findings and stop.';

const startFile = (store, workItemId) => path.join(store.workPath(workItemId), 'unattended-start.json');
// The files as the run found them. What was there before is not its work, so nobody is told to undo it.
export async function rememberStart(store, { workItemId, members }) {
  const file = startFile(store, workItemId);
  const known = (await readJson(file, { optional: true }))?.members ?? {};
  const missing = members.filter(({ repositoryId }) => !known[repositoryId]);
  if (!missing.length) return known;
  const found = {};
  for (const { repositoryId, root } of missing) {
    const head = await git(root, ['rev-parse', '--verify', '-q', 'HEAD'], { optional: true });
    found[repositoryId] = { head, files: await changedFiles(root, head) };
  }
  return (await updateJson(file, { schemaVersion: 1, revision: 0, members: {} }, current =>
    ({ ...current, members: { ...found, ...current.members } }))).members;
}

/** The project files that this run changed although Coding has not begun, by any means: a tool, a command or a commit. */
export async function changedTooEarly(store, { checkpoint, records, metadata, manifest }) {
  if (checkpoint.phase === 'coding' || phaseGeneration(records, { phase: 'coding' })) return [];
  const start = await rememberStart(store, metadata);
  const early = [];
  for (const { repositoryId, root } of metadata.members) {
    const { head, files } = start[repositoryId];
    const documents = manifest.artifacts.filter(item => item.kind === 'git' && item.repositoryId === repositoryId).map(item => item.path);
    const changed = (await changedFiles(root, head)).filter(name => name !== '.sdlc/config.json' && !documents.includes(name) && !files.includes(name));
    if (!changed.length) continue;
    // A merge or an update brings the work of others. Only commits that were made on this branch count.
    const { defaultBranch, remote = 'origin' } = await loadConfig(metadata, repositoryId);
    const upstream = defaultBranch?.replace('refs/heads/', `refs/remotes/${remote}/`);
    const known = upstream && await git(root, ['rev-parse', '--verify', '-q', upstream], { optional: true });
    const now = await git(root, ['rev-parse', '--verify', '-q', 'HEAD'], { optional: true });
    const committed = !now || now === head ? '' : await git(root, ['log', '--first-parent', '--no-merges', '--no-renames', '--format=', '--name-only', '-z',
      head ? `${head}..HEAD` : 'HEAD', ...(known ? [`^${known}`] : []), '--'], { trim: false });
    const own = new Set([...committed.split('\0').map(name => name.trim()), ...await changedFiles(root, now)]);
    early.push(...changed.filter(name => own.has(name)).map(name => metadata.members.length > 1 ? `${repositoryId}:${name}` : name));
  }
  return early;
}

export const earlyChangesReason = (files, phase) => `these project files changed before Coding began: ${listed(files)}. ` +
  'Undo that first, and nothing else until then: restore the changed files with git, and delete the new ones or move them out of the project. ' +
  `If they were committed, commit the undo too. If one of them is a document of this work, register it. Then go on with ${STAGES[phase]}. ${WAY_OUT}`;

export async function requireNoEarlyChanges(store, state) {
  const files = await changedTooEarly(store, state);
  requireThat(!files.length, 'PHASE', `In unattended mode ${earlyChangesReason(files, state.checkpoint.phase)}`);
}
