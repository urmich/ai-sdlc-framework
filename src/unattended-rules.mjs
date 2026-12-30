// In unattended mode nobody approves the stages, so the framework keeps their order itself.
// Nothing here ever stops a session in which the user decides.
import path from 'node:path';
import { artifactPath } from './artifacts.mjs';
import { applicableOverride, currentCycle, reviewPassed } from './authority.mjs';
import { activeStartupGeneration, extractDocReviewAttemptId, isAutonomousDocReviewActive, missingReviewers, plannedReviewOptions,
  readDocReviewSession, reviewerTypes, selectedReviewAgent } from './doc-review.mjs';
import { changedTooEarly, earlyChangesReason, STAGES, WAY_OUT } from './early-changes.mjs';
import { canonicalPath, exists, readJson, updateJson } from './files.mjs';
import { repositoryPaths } from './git.mjs';
import { sameNativePath, withinNativePath } from './platform.mjs';
import { listed, readDelivery, readReviewTask, recordDelivery, reviewNumber, withTask } from './review-task.mjs';

const refuse = reason => ({ permissionDecision: 'deny', permissionDecisionReason: `AI SDLC, unattended mode: ${reason}`, enforced: true });

const WORDS = /(?:"[^"]*"|'[^']*'|[^\s"'])+/gu;
const nameOf = word => path.basename(word.replaceAll(/["']/gu, '').replaceAll('\\', '/')).toLowerCase().replace(/\.(?:exe|cmd|ps1|mjs)$/u, '');
/** The program that a command starts, without its folder and what stands before it, and the rest of the command. */
function programOf(code) {
  const command = code.trim().replace(/^(?:[&({]\s*|(?:env|command|exec|nohup|time|sudo)\s+|[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|[^\s"'])*\s+)+/u, '');
  const [program = ''] = command.match(WORDS) ?? [];
  return { name: nameOf(program), rest: command.slice(program.length) };
}
const VALUED_OPTIONS = new Set(['-R', '--repo', '--hostname', '--org', '--organization', '--subscription', '-o', '--output', '--query']);
/** The first words of a command that are no options. */
function subcommands(rest, count) {
  const found = [];
  const words = rest.match(WORDS) ?? [];
  for (let index = 0; index < words.length && found.length < count; index++) {
    if (!words[index].startsWith('-')) found.push(words[index].replace(/[)}"]+$/u, ''));
    else if (VALUED_OPTIONS.has(words[index])) index++;
  }
  return found;
}
const PULL_REQUEST_TOOL = /(?:create|open)[_-]?(?:draft[_-]?)?(?:pull|merge)[_-]?request|(?:pull|merge)[_-]?requests?[_-]?create/iu;
const PULL_REQUEST_COMMAND = /^(?:gh pr (?:create|new)|az repos pr create|glab mr (?:create|new))$/u;
const PULL_REQUEST_API = /^\s*api\b(?=[\s\S]*\/pulls(?![\w/]))(?=[\s\S]*(?:\s-X\s*POST|\s--method[\s=]+POST|\s-[fF]\b|\s--(?:raw-)?field\b|\s--input\b))/u;
// A quoted here-document is only text, for example a commit message in `$(cat <<'EOF' … EOF)`.
const QUOTED_DOCUMENT = /\$\(\s*cat\s+-?\s*['\\]([\w-]+)'?\s[\s\S]*?\s\1\s*\)/gu;
const opensPullRequest = ({ toolName }, commands) => PULL_REQUEST_TOOL.test(toolName) ||
  // A command can stand inside another one, for example in `url=$(gh pr create)`. In PowerShell a backtick only escapes.
  commands.some(({ code }) => (toolName === 'powershell' ? code.split(/(?<!`)\$\(/u) :
    code.replace(QUOTED_DOCUMENT, '$(cat)').split(/(?<!\\)(?:\$\(|`)/u)).some(part => {
    const { name, rest } = programOf(part);
    return PULL_REQUEST_COMMAND.test([name, ...subcommands(rest, name === 'az' ? 3 : 2)].join(' ')) ||
      name === 'gh' && PULL_REQUEST_API.test(rest);
  }));

// What takes a change back, and what only looks at it.
const UNDOING = new Set(['git', 'sdlc', 'rm', 'rmdir', 'del', 'erase', 'rd', 'ri', 'remove-item', 'mv', 'move', 'mi', 'move-item',
  'cd', 'set-location', 'ls', 'dir', 'get-childitem', 'pwd', 'cat', 'type', 'get-content', 'echo', 'printf', 'write-output',
  'head', 'tail', 'grep', 'findstr', 'select-string', 'mkdir', 'test-path']);
function undoes({ code, writes }) {
  const { name, rest } = programOf(code);
  return !writes && UNDOING.has(name === 'node' ? nameOf(rest.match(WORDS)?.[0] ?? '') : name);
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

// The review that a call of the agent means, or null if the agent wrote a task of its own. The reviewer gets the stored task
// whatever was sent, so a miscopied task of the open review does no harm.
function calledReview(records, session, prompt = '') {
  const number = reviewNumber(prompt);
  if (number) return { name: number, attempt: openReview(records, session, record => record.sequence === number) };
  const attemptId = extractDocReviewAttemptId(null, prompt);
  if (!attemptId && !/^\s*\[SDLC /u.test(prompt)) return null;
  return { name: attemptId, copied: true, attempt: openReview(records, session, record => record.id === attemptId) ??
    openReview([...records].sort((a, b) => (b.sequence ?? 0) - (a.sequence ?? 0)), session, () => true) };
}

// The reviewer gets its task from the records. What the agent wrote does not reach it.
async function deliverReview(store, session, hook) {
  const agentType = selectedReviewAgent(hook.toolArgs);
  const prepare = 'Run `sdlc doc-review prepare` or `sdlc candidate-review prepare`, and start each reviewer with the line in its answer.';
  const called = calledReview(session.workItemId ? await store.records(session.workItemId) : [], session, hook.toolArgs?.prompt);
  if (!called) {
    return agentType?.toLowerCase().includes('review') ?
      refuse(`the framework writes the task of a review, not the agent whose work is reviewed. ${prepare}`) : null;
  }
  const { name, attempt } = called;
  if (!attempt) return refuse(`no review ${name} is open in this session. ${prepare}`);
  const types = reviewerTypes(attempt);
  if (!agentType || (types.length && !types.includes(agentType))) {
    return refuse(`review ${attempt.sequence} was prepared for ${types.join(' and ')}, not for ${agentType ?? 'an unnamed agent'}. ` +
      'Start it with that agent type, or prepare it again with the reviewer that you want.');
  }
  const missing = attempt.reviewers ? await missingReviewers(store, attempt) : types;
  if (types.length && !missing.includes(agentType)) {
    return refuse(`${agentType} has already answered review ${attempt.sequence}. ${missing.length ?
      `Start only ${missing.join(' and ')}.` : 'Record the verdict with `finalize`.'}`);
  }
  const task = await readReviewTask(store, attempt);
  if (!task) return null;
  const options = plannedReviewOptions(attempt);
  await recordDelivery(store, attempt, agentType, options);
  return { replacedArgs: withTask({ prompt: '' }, task.prompt, options) };
}

/** The call as the reviewer got it, if a CLI reports the arguments that the agent wrote. */
export async function withDeliveredTask(store, records, hook) {
  const session = hook.toolName === 'task' && await readDocReviewSession(store, hook.sessionId);
  const called = session && isAutonomousDocReviewActive(session) ? calledReview(records, session, hook.toolArgs?.prompt) : null;
  if (!called) return { hook };
  const { name, copied, attempt } = called;
  const agentType = selectedReviewAgent(hook.toolArgs);
  const [task, delivery] = attempt && agentType ? [await readReviewTask(store, attempt), await readDelivery(store, attempt, agentType)] : [];
  // A whole task that no hook delivered is compared with the review like in a session without these rules.
  if (!task || !delivery) return copied ? { hook } : { hook, undelivered: name };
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
    if (pullRequest) return refuse('the pull request comes after the code review, and this session has no work item yet. ' +
      'Create the worktree and run `sdlc init` in it first.');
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
