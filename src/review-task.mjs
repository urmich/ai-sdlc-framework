// The task of a review, from the records of the framework to the reviewer. The agent whose work is
// reviewed starts the reviewer with a short line only. The hook puts the task in its place.
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { planWithoutResults } from './artifacts.mjs';
import { LIMITS, digest, id, now, requireThat } from './core.mjs';
import { readBytes, readJson, writeJson } from './files.mjs';
import { git } from './git.mjs';

const UNDELIVERED = 'NOT DELIVERED';
const TASK_LIMIT = 4 * 1024 * 1024;
const MAX_CHANGED_FILES = 20_000;

/** What the agent writes. If no hook replaces it, the reviewer learns from it what to do: nothing. */
export const reviewCall = number => `Review ${number}. If this line is your whole task, the task was not delivered. ` +
  `Then answer only ${UNDELIVERED} and do nothing else.`;
/** The number in such a line, whatever follows it. */
export const reviewNumber = prompt =>
  Number(/^\s*Review (\d{1,9})\s*(?:[.:]|$)/u.exec(typeof prompt === 'string' ? prompt : '')?.[1]) || null;
export const saysUndelivered = text => new RegExp(`^\\W*${UNDELIVERED}\\W*$`, 'u').test(text);

const reviewFile = (store, workItemId, name) => path.join(store.workPath(workItemId), 'doc-reviews', `${name}.json`);
const taskFile = (store, attempt) => reviewFile(store, attempt.workItemId, `task-${id(attempt.id)}`);
const deliveryFile = (store, attempt, agentType) =>
  reviewFile(store, attempt.workItemId, `delivered-${id(attempt.id)}-${digest(agentType).slice(0, 16)}`);

export const saveReviewTask = (store, attempt, prompt, files) => writeJson(taskFile(store, attempt), { prompt, files });
export const readReviewTask = (store, attempt) => readJson(taskFile(store, attempt), { optional: true, limit: TASK_LIMIT });

/** The proof that the hook gave a reviewer its task, together with the options that it set. */
export const recordDelivery = (store, attempt, agentType, options) =>
  writeJson(deliveryFile(store, attempt, agentType), { agentType, ...options, deliveredAt: now(store.clock) });
export const readDelivery = (store, attempt, agentType) =>
  readJson(deliveryFile(store, attempt, agentType), { optional: true });

/** The arguments of a call that starts a reviewer, with exactly this task, model and effort. */
export function withTask(args, prompt, { model, effort }) {
  const { model: ignoredModel, reasoning_effort: ignoredEffort, reasoningEffort: ignoredAlias, ...rest } = args;
  return { ...rest, prompt, ...(model ? { model } : {}), ...(effort ? { reasoning_effort: effort } : {}) };
}

const names = output => output.split('\0').filter(Boolean);
const isProjectFile = name => !name.startsWith('.sdlc/') || name === '.sdlc/config.json';
/** The files that differ from the commit `base`, with those that Git does not know yet. */
export async function changedFiles(root, base) {
  const [tracked, untracked] = await Promise.all([
    base === null ? '' :
      git(root, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--name-only', '-z', base, '--'], { trim: false }),
    git(root, ['ls-files', '--others', '--exclude-standard', '-z'], { trim: false }),
  ]);
  const changed = [...new Set([...names(tracked), ...names(untracked)])].filter(isProjectFile).sort();
  requireThat(changed.length <= MAX_CHANGED_FILES, 'CAPACITY', 'Too many changed files to compare');
  return changed;
}

async function fileState(root, name) {
  const file = path.resolve(root, name);
  try {
    const stat = await fs.lstat(file);
    if (stat.isSymbolicLink()) return `link ${await fs.readlink(file)}`;
    if (!stat.isFile()) return 'folder';
    return stat.size > LIMITS.artifact ? `${stat.size} ${stat.mtimeMs}` : digest((await readBytes(file, LIMITS.artifact)).toString('base64'));
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes(error.code)) return 'deleted';
    throw error;
  }
}

// The framework itself writes the results into a Test Plan, also while a review runs. Null: only results differ from the commit.
async function planState(root, head, name) {
  try {
    const definition = contents => planWithoutResults(contents.replaceAll('\r\n', '\n'));
    const plan = definition((await readBytes(path.resolve(root, name), LIMITS.artifact)).toString('utf8'));
    const committed = head && await git(root, ['show', `${head}:${name}`], { trim: false, optional: true });
    return committed && definition(committed) === plan ? null : digest(plan);
  } catch { return fileState(root, name); }
}

/** Every project file as it is now: the commit, and the content of each file that differs from it. */
export async function captureFiles(metadata, manifest) {
  const plans = manifest.artifacts.filter(({ role, path: file }) => role === 'test-plan' && file);
  const members = {};
  for (const { repositoryId, root } of metadata.members) {
    const head = await git(root, ['rev-parse', '--verify', '-q', 'HEAD'], { optional: true });
    const changed = await changedFiles(root, head);
    const files = {};
    for (const name of changed) {
      const isPlan = plans.some(plan => plan.repositoryId === repositoryId && plan.path === name);
      const state = await (isPlan ? planState(root, head, name) : fileState(root, name));
      if (state !== null) files[name] = state;
    }
    members[repositoryId] = { head, files };
  }
  return members;
}

/** What changed between two of these captures, as names for a message. */
export function changedSince(before, after) {
  return Object.keys({ ...before, ...after }).flatMap(repositoryId => {
    const [old, current] = [before[repositoryId], after[repositoryId]];
    if (!old || !current) return [`repository ${repositoryId}`];
    if (old.head !== current.head) return [`the last commit of ${repositoryId}`];
    return Object.keys({ ...old.files, ...current.files }).filter(name => old.files[name] !== current.files[name]).sort();
  });
}

export const listed = (values, most = 5) => values.length <= most ? values.join(', ') :
  `${values.slice(0, most).join(', ')} and ${values.length - most} more`;
