// In unattended mode nobody approves the stages, so the framework keeps their order itself.
// Nothing here ever stops a session in which the user decides.
import path from 'node:path';
import { artifactPath } from './artifacts.mjs';
import { applicableOverride, currentCycle, reviewPassed } from './authority.mjs';
import { activeStartupGeneration, extractDocReviewAttemptId, isAutonomousDocReviewActive, plannedReviewOptions,
  readDocReviewSession, reviewerTypes, selectedReviewAgent } from './doc-review.mjs';
import { changedTooEarly, earlyChangesReason, STAGES, WAY_OUT } from './early-changes.mjs';
import { canonicalPath, exists, readJson, updateJson } from './files.mjs';
import { repositoryPaths } from './git.mjs';
import { sameNativePath, withinNativePath } from './platform.mjs';
import { listed, readDelivery, readReviewTask, recordDelivery, reviewNumber, withTask } from './review-task.mjs';

const refuse = reason => ({ permissionDecision: 'deny', permissionDecisionReason: `AI SDLC, unattended mode: ${reason}`, enforced: true });

const PULL_REQUEST_TOOL = /(?:create|open)[_-]?(?:draft[_-]?)?(?:pull|merge)[_-]?request|(?:pull|merge)[_-]?requests?[_-]?create/iu;
const PULL_REQUEST_COMMAND = /^\s*(?:gh(?:\.exe)?\s+pr\s+(?:create|new)|az(?:\.cmd)?\s+repos\s+pr\s+create|glab(?:\.exe)?\s+mr\s+create)\b/u;
const PULL_REQUEST_API = /^\s*gh(?:\.exe)?\s+api\b(?=[\s\S]*\/pulls(?![\w/]))(?=[\s\S]*(?:\s-X\s*POST|\s--method[\s=]+POST|\s-[fF]\b|\s--(?:raw-)?field\b|\s--input\b))/u;
const opensPullRequest = ({ toolName }, commands) => PULL_REQUEST_TOOL.test(toolName) ||
  commands.some(({ code, bare }) => PULL_REQUEST_COMMAND.test(bare) || PULL_REQUEST_API.test(code));

// What takes a change back, and what only looks at it.
const UNDOING = new Set(['git', 'sdlc', 'rm', 'rmdir', 'del', 'erase', 'rd', 'ri', 'remove-item', 'mv', 'move', 'mi', 'move-item',
  'cd', 'set-location', 'ls', 'dir', 'get-childitem', 'pwd', 'cat', 'type', 'get-content', 'echo', 'printf', 'write-output',
  'head', 'tail', 'grep', 'findstr', 'select-string', 'mkdir', 'test-path']);
function undoes({ code, writes }) {
  const [program, script = ''] = code.trim().replace(/^&\s*|^(?:[A-Za-z_]\w*=\S*\s+)+/u, '').match(/"[^"]*"|'[^']*'|\S+/gu) ?? [''];
  const nameOf = word => path.basename(word.replace(/^["']|["']$/gu, '').replaceAll('\\', '/')).toLowerCase().replace(/\.(?:exe|cmd|ps1|mjs)$/u, '');
  const name = nameOf(program) === 'node' ? nameOf(script) : nameOf(program);
  return !writes && UNDOING.has(name);
}

async function repositoryOf(file) {
  let folder = path.dirname(file);
  while (!await exists(folder) && path.dirname(folder) !== folder) folder = path.dirname(folder);
  return repositoryPaths(folder).catch(() => null);
}

async function documentsOf(store, { checkpoint, manifest, metadata }) {
  return Promise.all(manifest.artifacts.map(locator => artifactPath(store, checkpoint.workItemId, locator, metadata)));
}

// The files of a call that belong to the project and are none of its documents.
async function projectFiles(store, cwd, paths, state) {
  const found = [];
  const documents = state ? await documentsOf(store, state) : [];
  const members = state?.metadata.members ?? [];
  const here = members.length ? null : await repositoryPaths(cwd).catch(() => null);
  for (const name of paths) {
    const file = await canonicalPath(path.resolve(cwd, name));
    if (documents.some(document => sameNativePath(document, file))) continue;
    const member = members.find(({ root }) => withinNativePath(root, file));
    const repository = member ?? await repositoryOf(file);
    if (!repository || sameNativePath(path.join(repository.root, '.sdlc', 'config.json'), file)) continue;
    const others = members.length ? members : here ? [here] : [];
    // A file in a repository that has nothing to do with this work is not ours to judge.
    if (member || !others.length || others.some(({ commonDir }) => sameNativePath(commonDir, repository.commonDir))) {
      found.push(path.relative(repository.root, file).split(path.sep).join('/'));
    }
  }
  return found;
}

/** Compares the files after a tool call, because a shell command can write them too, and a slow hook may have been skipped. */
export async function noteEarlyChanges(store, sessionId) {
  const session = await readDocReviewSession(store, sessionId);
  if (!session?.workItemId || !isAutonomousDocReviewActive(session)) return '';
  const checkpoint = await readJson(path.join(store.workPath(session.workItemId), 'checkpoint.json'), { optional: true });
  if (!checkpoint || (checkpoint.phase === 'coding' && !session.changedTooEarly)) return '';
  const state = await store.load(session.workItemId);
  const files = await changedTooEarly(store, state);
  if (Boolean(files.length) !== Boolean(session.changedTooEarly)) {
    await updateJson(store.sessionPath(sessionId), {}, ({ changedTooEarly: ignored, ...current }) =>
      ({ ...current, ...(files.length ? { changedTooEarly: true } : {}) }), { waitMs: 3000 });
  }
  return files.length ? `AI SDLC, unattended mode: ${earlyChangesReason(files, state.checkpoint.phase)}` : '';
}

const openReview = (records, session, matches) => {
  const generation = activeStartupGeneration(session);
  return records.find(record => record.type === 'doc-review' && record.state === 'prepared' && record.sessionId === session.sessionId &&
    record.startupGenerationId === generation?.generationId && matches(record));
};

// The reviewer gets its task from the records. What the agent wrote does not reach it.
async function deliverReview(store, session, hook) {
  const number = reviewNumber(hook.toolArgs?.prompt);
  const attemptId = number ? null : extractDocReviewAttemptId(null, hook.toolArgs?.prompt);
  const agentType = selectedReviewAgent(hook.toolArgs);
  const prepare = 'Run `sdlc doc-review prepare` or `sdlc candidate-review prepare`, and start each reviewer with the line in its answer.';
  if (!number && !attemptId) {
    return agentType?.toLowerCase().includes('review') ?
      refuse(`the framework writes the task of a review, not the agent whose work is reviewed. ${prepare}`) : null;
  }
  const records = session.workItemId ? await store.records(session.workItemId) : [];
  const attempt = openReview(records, session, record => number ? record.sequence === number : record.id === attemptId);
  if (!attempt) return refuse(`no review ${number ?? attemptId} is open in this session. ${prepare}`);
  const types = reviewerTypes(attempt);
  if (!agentType || (types.length && !types.includes(agentType))) {
    return refuse(`review ${attempt.sequence} was prepared for ${types.join(' and ')}, not for ${agentType ?? 'an unnamed agent'}. ` +
      'Start it with that agent type, or prepare it again with the reviewer that you want.');
  }
  const task = await readReviewTask(store, attempt);
  if (!task) return null;
  const options = plannedReviewOptions(attempt);
  await recordDelivery(store, attempt, agentType, options);
  return { replacedArgs: withTask({ prompt: '' }, task.prompt, options) };
}

/** The call as the reviewer got it, if a CLI reports the arguments that the agent wrote. */
export async function withDeliveredTask(store, records, hook) {
  const number = hook.toolName === 'task' ? reviewNumber(hook.toolArgs?.prompt) : null;
  const session = number && await readDocReviewSession(store, hook.sessionId);
  if (!session || !isAutonomousDocReviewActive(session)) return { hook };
  const attempt = openReview(records, session, record => record.sequence === number);
  const agentType = selectedReviewAgent(hook.toolArgs);
  const [task, delivery] = attempt && agentType ? [await readReviewTask(store, attempt), await readDelivery(store, attempt, agentType)] : [];
  if (!task || !delivery) return { hook, undelivered: number };
  return { hook: { ...hook, toolArgs: withTask(hook.toolArgs, task.prompt, delivery) } };
}

/**
 * What the hook answers before a tool call of an unattended session, or null if nothing speaks against the call.
 * `call` says what the tool does: `reads`, the `paths` that it writes, or the `commands` of a shell.
 */
export async function unattendedRule(store, hook, call) {
  const session = await readDocReviewSession(store, hook.sessionId);
  if (!isAutonomousDocReviewActive(session) || call.reads) return null;
  // A reviewer may start helpers of its own.
  if (hook.toolName === 'task' && hook.agentId !== undefined) return null;
  if (hook.toolName === 'task' && !session.changedTooEarly) return deliverReview(store, session, hook);
  const { paths = [], commands = [] } = call;
  const pullRequest = opensPullRequest(hook, commands);
  if (!session.workItemId) {
    const files = await projectFiles(store, hook.cwd, paths);
    return files.length ? refuse(`the work item has not begun, so project files stay unchanged: ${listed(files)}. ` +
      'Create the worktree and run `sdlc init` in it first. Only .sdlc/config.json may be written before that.') : null;
  }
  const acts = commands.length || paths.length || pullRequest || hook.toolName === 'task';
  if (!acts || (!session.changedTooEarly && !paths.length && !pullRequest)) return null;
  const state = await store.load(session.workItemId);
  const { phase } = state.checkpoint;
  if (session.changedTooEarly) {
    const early = await changedTooEarly(store, state);
    const members = state.metadata.members;
    const undoing = commands.length ? commands.every(undoes) :
      paths.length > 0 && paths.every(name => early.some(file => members.some(({ root }) =>
        sameNativePath(path.resolve(root, file.replace(/^[^/]*:/u, '')), path.resolve(hook.cwd, name)))));
    if (early.length && !undoing) return refuse(earlyChangesReason(early, phase));
    if (early.length) return null;
  }
  if (hook.toolName === 'task') return deliverReview(store, session, hook);
  if (phase !== 'coding' && paths.length) {
    const files = await projectFiles(store, hook.cwd, paths, state);
    if (files.length) {
      return refuse(`this work is at ${STAGES[phase]}, so project files stay unchanged until Coding begins: ${listed(files)}. ` +
        'Only its registered documents change now, and `sdlc status` names the next step. Register a new document with ' +
        `\`planned: true\` before you write it. Write temporary files outside the project. ${WAY_OUT}`);
    }
  }
  if (pullRequest) {
    const cycle = currentCycle(state.records, state.checkpoint);
    const action = { class: 'pr-create', repositoryId: session.repositoryId };
    const lifted = ['candidate-review', 'review-completion'].some(rule =>
      applicableOverride(state.records, rule, action, { cycleId: cycle?.id, clock: store.clock }));
    if (!lifted && !(phase === 'coding' && reviewPassed(cycle, state.records, store.clock))) {
      return refuse(`the pull request comes after the code review, and none has passed for this candidate. \`sdlc status\` names the next step. ${WAY_OUT}`);
    }
  }
  return null;
}
