import { fstatSync } from 'node:fs';
import path from 'node:path';
import { LIMITS, SUMMARY_MAX_OFFSET, SUMMARY_PAGE_LIMIT, object, parseJson, requireThat, safeSummary, SdlcError } from './core.mjs';
import { canonicalPath, readBytes, readJson } from './files.mjs';
import { Store } from './store.mjs';
import { selectHost } from './hosts.mjs';
import { loadConfig, registerArtifact } from './artifacts.mjs';
import { captureReceipt, prepareDecision, applyDecision } from './decisions.mjs';
import { prepareOperation, markDispatching, recordOperation, addConflict, makeRoom, resolveConflict, pruneWork } from './operations.mjs';
import { preparePr, preparePrDescription, adoptPr, updatePrFacts, evaluateReadiness } from './pr.mjs';
import { associateMonitor, attachMonitor, refreshMonitorCapabilities, claimMonitor, beginPoll, observeMonitor, verifyMonitorLink, monitorNotice, interruptMonitor, dueMonitors, pruneMonitor } from './monitors.mjs';
import { formatAudit, recordAudit, replayAudit } from './audit.mjs';
import { status, resume, acknowledgeContext } from './recovery.mjs';
import { committedSourceSnapshot, moveTestsAfterReview, recheckCandidate, startCycle, recordObservedTest, recordTest, recordTests, recordArtifact,
  stagingHandoff } from './validation.mjs';
import { readTestEvidence, retainTestEvidence } from './validation-evidence.mjs';
import { gate } from './gate.mjs';
import { handleHook, rememberSessionModel } from './hooks.mjs';
import { check } from './checks.mjs';
import { observeRepository, validateSelectedFetchRemote } from './repository-observations.mjs';
import { cleanInstall, install, uninstall, doctor, selectMaintenanceSource } from './install.mjs';
import { currentCycle } from './authority.mjs';
import { requireCurrentSourceRevision } from './current-evidence.mjs';
import { selectedFetchRemote } from './git.mjs';
import { sameNativePath } from './platform.mjs';
import { runCoverageCommand } from './coverage-cli.mjs';
import { runPlannedTests } from './planned-tests.mjs';
import { runReadinessCommand } from './readiness-cli.mjs';
import { latestRuntimeDraftReport, recordRuntimeDraftReport,
  runtimeDraftPreparationCurrent } from './runtime-validation.mjs';
import { parseArguments, validateCommandOptions } from './cli-arguments.mjs';
import { stageGuides } from './guides.mjs';
import { automaticReviewMode, candidateReviewStatus, docReviewStatus, finalizeDocReview,
  inspectAutomaticCandidateReview, isAutonomousDocReviewActive, prepareDocReview,
  readDocReviewSession } from './doc-review.mjs';
export { parseArguments };
// The shell of an agent CLI can hand a command an open socket to which nobody ever writes.
// A pipeline is no socket: its input may come late, so the command waits for it.
const SILENT_SOCKET_MS = 1000;
function isSocket(stream) {
  try { return Number.isInteger(stream.fd) && fstatSync(stream.fd).isSocket(); } catch { return false; }
}
// The writer may also keep the stream open after the input, so a complete object ends it.
async function stdinJson(stream, { always = false } = {}) {
  if (stream.isTTY) return {};
  let size = 0;
  const chunks = [];
  const iterator = stream[Symbol.asyncIterator]();
  let timer;
  const silence = always || !isSocket(stream) ? null :
    new Promise(resolve => { timer = setTimeout(resolve, SILENT_SOCKET_MS, { done: true }); });
  try {
    for (;;) {
      const next = iterator.next();
      const { done, value } = await (silence && !chunks.length ? Promise.race([next, silence]) : next);
      if (done) break;
      const chunk = Buffer.from(value);
      size += chunk.length;
      requireThat(size <= LIMITS.input, 'CAPACITY', 'Standard input exceeds 1 MiB');
      chunks.push(chunk);
      if (/\}\s*$/u.test(chunk.subarray(-64).toString('latin1')) && isJson(Buffer.concat(chunks))) break;
    }
  } finally {
    clearTimeout(timer);
    // Otherwise a stream that stays open would keep the finished command running.
    stream.pause?.();
    stream.unref?.();
  }
  const input = Buffer.concat(chunks).toString('utf8').trim();
  return input ? parseJson(input) : {};
}
function isJson(bytes) {
  try { JSON.parse(bytes.toString('utf8')); return true; } catch { return false; }
}
const advisoryText = result => result.advisory && result.advisoryReason ?
  `AI SDLC advisory: ${String(result.advisoryReason).replace(/\s+/gu, ' ').slice(0, 500)}` : null;
// A command that finds the records locked can be repeated. A hook sees its event only
// once: if it gives up, the result of a reviewer is lost. Hooks run at the same time,
// for example those of a sub-agent and of the agent that started it.
const HOOK_LOCK = { waitMs: 2000 };
// A hook after a tool compares the candidate again. If it gave up, a review that has just
// passed would count for nothing. With a slow disk or Git, another hook can hold the
// records for many seconds. The time limits of these hooks leave room for every wait.
// Every command waits as long for such a hook.
const TOOL_HOOK_LOCK = { waitMs: 20_000, retryMs: 50 };
// What the agent needs to start the reviewers. The task itself goes to them directly, from the records.
const forAgent = ({ review, scope, roleKey, passKind, reviewers, dispatchPlan }) => ({ review, scope,
  ...(scope === 'per-doc' ? { role: roleKey } : {}), passKind, start: dispatchPlan.prompt, reviewers,
  dispatchModel: dispatchPlan.dispatchModel, dispatchReasoningEffort: dispatchPlan.dispatchReasoningEffort,
  ...(dispatchPlan.fallbackUsed ? { fallbackCategory: dispatchPlan.fallbackCategory, fallbackReason: dispatchPlan.fallbackReason } : {}),
  nextAction: `Start ${reviewers.length > 1 ? 'each of these reviewers at the same time' : 'the reviewer'} with the text in \`start\` as its whole prompt. ` +
    'The framework replaces that text with the complete task, which is intended. Your history may then show the long task as if you had written it: never write such a text, send only the line. Change no file until the review has ended.' });
const packageMetadata = await readJson(new URL('../package.json', import.meta.url));
export const HELP = `AI SDLC Framework ${packageMetadata.version}
Usage: sdlc <command> [subcommand] [--work-item ID] [--session ID] [--json|--human]
Commands:
  doctor | install [--purge-existing] | update | uninstall [--purge] | maintenance select
  init | create | adopt | member bind | artifact register
  worktree list|release (unattended reservations of this repository)
  status [--offset N --limit N] | resume | context ack
  receipt latest|capture | decision prepare|apply [--delegated]
  doc-review prepare|finalize|status [--scope per-doc|final-3doc] [--role ROLE]
  candidate-review prepare|finalize|status (unattended mode; code that passed its local tests)
  op show|prepare|mark-dispatching|record|reconcile | conflict add|resolve
  cycle start | evidence test|tests|retain|show|artifact | handoff staging
  test run --command COMMAND [--kind unit|local|runtime] [--results PATH] [--repository ID] [--test ID ...] [--artifact PATH] [--timeout-minutes N] (records the results by the names of the tests)
  test later --kind runtime|DEV|STAGING --test ID ... (these tests run after the code review)
  test record ({testId,status,did,saw}; only for a test that cannot be automated)
  coverage prepare|inspect (in-memory PR-description metadata; no provider write)
  readiness evaluate|report (offline; origin gaps remain NotRun without a trusted host)
  pr description-prepare|prepare|create-result|adopt|update|evaluate|runtime-report
  repository observe (requires a verified hosting-service observation)
  monitor attach|associate|refresh-capabilities|claim|begin-poll|observe [--evidence-file FILE]|link|notice|interrupt|due|prune
  audit format|record|replay | gate | hook EVENT
  check artifacts|state|history|evidence|all [--offset N --limit N] [--finding N] | prune
JSON mutations read stdin or --input-file FILE. No network, commit or push commands.
Use --host for the agent CLI, as your installation guide says, and --home for another framework
home; --cwd, --session, --repository identify context.
See docs/reference/cli.md (installed: sdlc/cli.md in the framework home) for contracts.`;

export async function runCli(argv = process.argv.slice(2), io = process, { createStore } = {}) {
  const parsed = parseArguments(argv);
  const { flags, words } = parsed;
  const [command, subcommand] = words;
  if (!command || flags.help || command === 'help') return { result: { help: HELP }, exitCode: 0, human: true };
  requireThat(words.length <= 2, 'INPUT', 'Unexpected positional arguments');
  if (['doctor', 'install', 'update', 'uninstall', 'init', 'create',
    'adopt', 'status', 'resume', 'gate', 'prune'].includes(command)) {
    requireThat(subcommand === undefined, 'INPUT',
      `${command} does not accept a positional subcommand`);
  }
  requireThat(!flags.purge || command === 'uninstall', 'INPUT',
    '--purge is supported only with uninstall');
  requireThat(!flags['purge-existing'] || command === 'install', 'INPUT',
    '--purge-existing is supported only with install');
  const hasPageFlags = flags.offset !== undefined || flags.limit !== undefined;
  requireThat(!hasPageFlags || ['status', 'check'].includes(command), 'INPUT',
    '--offset and --limit are supported only with status and check');
  requireThat(flags.finding === undefined || command === 'check', 'INPUT',
    '--finding is supported only with check');
  validateCommandOptions(parsed);
  const inlineInput = flags['input-json'];
  const pageNumber = (name, fallback, maximum, minimum) => {
    const value = flags[name];
    if (value === undefined) return fallback;
    requireThat(/^(0|[1-9][0-9]*)$/u.test(value) &&
      Number.isSafeInteger(Number(value)) && Number(value) >= minimum &&
      Number(value) <= maximum, 'INPUT', `Invalid --${name}; expected ${minimum}..${maximum}`);
    return Number(value);
  };
  const isFindingDetail = flags.finding !== undefined;
  const pageOptions = hasPageFlags || isFindingDetail ? {
    offset: pageNumber('offset', 0, isFindingDetail ? Number.MAX_SAFE_INTEGER : SUMMARY_MAX_OFFSET, 0),
    limit: pageNumber('limit', isFindingDetail ? 65536 : 100,
      isFindingDetail ? 65536 : SUMMARY_PAGE_LIMIT, 1),
    ...(isFindingDetail ? { finding: pageNumber('finding', undefined,
      Number.MAX_SAFE_INTEGER, 0) } : {}),
  } : undefined;
  requireThat(createStore === undefined || typeof createStore === 'function',
    'ADAPTER', 'Trusted CLI Store factory must be a function');
  const { host, home } = await selectHost({ host: flags.host, home: flags.home });
  const store = createStore ? await createStore(home, { host }) : new Store(home, { host });
  const selectedHome = await canonicalPath(home);
  requireThat(store instanceof Store &&
    sameNativePath(await canonicalPath(store.home), selectedHome),
  'ADAPTER', 'Trusted CLI Store must use the selected framework home');
  store.host = host;
  if (command === 'doctor') return { result: await doctor(store), exitCode: 0, human: flags.human };
  if (['install', 'update'].includes(command)) {
    const options = flags['source-root'] ?
      { sourceRoot: path.resolve(flags['source-root']) } : {};
    return {
      result: command === 'install' && flags['purge-existing'] ?
        await cleanInstall(store, options) : await install(store, options),
      exitCode: 0,
      human: flags.human,
    };
  }
  if (command === 'uninstall') return {
    result: await uninstall(store, { purge: flags.purge === true }),
    exitCode: 0,
    human: flags.human,
  };
  if (['coverage', 'readiness'].includes(command)) {
    const cwd = path.resolve(flags.cwd ?? process.cwd());
    let input;
    try {
      input = flags['input-file'] ?
        parseJson((await readBytes(path.resolve(cwd, flags['input-file']))).toString('utf8')) :
        await stdinJson(io.stdin);
    } catch (error) {
      if (!(error instanceof SdlcError) || error.code !== 'JSON') throw error;
      throw new SdlcError('JSON', `Malformed ${command} command input`);
    }
    const execution = command === 'coverage' ?
      await runCoverageCommand(store, { subcommand, cwd, flags, input }) :
      await runReadinessCommand({ subcommand, cwd, input });
    return { ...execution,
      human: flags.human };
  }
  await store.ready();
  const cwd = path.resolve(flags.cwd ?? process.cwd());
  const hostSessions = host.sessionVariables.map(name => process.env[name]).filter(Boolean);
  const sessionId = flags.session ?? process.env.SDLC_SESSION_ID ?? hostSessions[0];
  const needsInput = (command === 'worktree' && subcommand === 'release') || (command === 'test' && subcommand === 'record') || ['init', 'create', 'adopt', 'member', 'artifact', 'receipt', 'decision', 'doc-review', 'candidate-review', 'op', 'conflict', 'cycle', 'evidence', 'pr', 'repository', 'monitor', 'audit', 'context', 'gate', 'hook', 'maintenance'].includes(command);
  const body = !needsInput ? {} : inlineInput ? parseJson(inlineInput) :
    flags['input-file'] ? parseJson((await readBytes(path.resolve(cwd, flags['input-file']))).toString('utf8')) :
      await stdinJson(io.stdin, { always: ['gate', 'hook'].includes(command) });
  requireThat(body && typeof body === 'object' && !Array.isArray(body), 'INPUT', 'Command input must be a JSON object');
  if (command === 'gate' || command === 'hook') {
    const event = command === 'gate' ? 'gate' : subcommand;
    const call = host.readHook(event, body);
    if (command === 'hook') store.lockOptions = ['postToolUse', 'postToolUseFailure'].includes(call?.event) ? TOOL_HOOK_LOCK : HOOK_LOCK;
    if (call?.sessionModel) await rememberSessionModel(store, call.payload.sessionId, call.sessionModel);
    const result = !call ? {} : command === 'gate' ? await gate(store, call.payload) :
      await handleHook(store, call.event, call.payload, call.options);
    return { result, output: host.writeHook(event, result, advisoryText(result), body), exitCode: 0 };
  }
  // `sdlc resume` leaves the recheck of a running hook to that hook.
  store.waitsForRechecks = command !== 'resume';
  store.lockOptions = TOOL_HOOK_LOCK;
  let workItemId = flags['work-item'] ?? body.workItemId;
  const independent = ['init', 'create', 'adopt', 'receipt', 'monitor', 'maintenance', 'worktree'].includes(command);
  if (!independent && !workItemId) {
    requireThat(sessionId || body.sessionId, 'INPUT', 'Use --session (or SDLC_SESSION_ID) and bind the work item, or provide --work-item');
    workItemId = (await store.resolve(cwd, sessionId ?? body.sessionId)).workItemId;
  }
  const work = { ...body, ...(workItemId ? { workItemId } : {}) };
  if (['cycle', 'test', 'evidence', 'doc-review', 'candidate-review', 'decision'].includes(command)) await makeRoom(store, workItemId);
  const session = { ...work, sessionId: body.sessionId ?? sessionId };
  requireThat(!flags['evidence-file'] || (command === 'monitor' && subcommand === 'observe'),
    'INPUT', '--evidence-file is supported only with monitor observe');
  requireThat(command !== 'monitor' || subcommand !== 'observe' ||
    body.evidenceFilePath === undefined, 'INPUT',
  'Supply the evidence file only through --evidence-file');
  // The next stage has other guides, and they depend on the mode of the session.
  const withGuides = async (value, stage) => {
    const guides = stage && stageGuides(await readDocReviewSession(store, session.sessionId), stage);
    return guides ? { ...value, guides } : value;
  };
  let result;
  switch (command) {
    case 'init': case 'create': case 'adopt':
      result = await store.init({ ...session, cwd: body.cwd ?? cwd, repositoryId: body.repositoryId ?? flags.repository,
        ...(command === 'adopt' || flags.adopt ? { adopt: true } : {}) }); break;
    case 'member': requireThat(subcommand === 'bind', 'INPUT', 'Use member bind');
      result = await store.bindMember({ ...session, cwd: body.cwd ?? cwd, repositoryId: body.repositoryId ?? flags.repository }); break;
    case 'worktree':
      if (subcommand === 'list') result = await store.listReservations(cwd);
      else if (subcommand === 'release') {
        const actors = [body.sessionId, sessionId, process.env[host.words.SESSION_VARIABLE], ...hostSessions].filter(Boolean);
        const sessions = await Promise.all(actors.map(actor => readDocReviewSession(store, actor)));
        requireThat(!body.abandon || !sessions.some(isAutonomousDocReviewActive), 'AUTHORITY',
        'Only a person can abandon a work item; run this command outside unattended mode');
        const { sessionId: ignored, ...release } = body;
        result = await store.releaseReservation({ ...release, cwd: body.cwd ?? cwd });
      } else throw new SdlcError('INPUT', 'Use worktree list|release');
      break;
    case 'artifact': requireThat(subcommand === 'register', 'INPUT', 'Use artifact register'); result = await registerArtifact(store, work, { sessionId }); break;
    case 'status': result = await status(store, workItemId,
      pageOptions || sessionId ? { ...(pageOptions ?? {}), ...(sessionId ? { sessionId } : {}) } : undefined); break;
    case 'resume': result = await resume(store, { workItemId, sessionId, cwd }); break;
    case 'context': requireThat(subcommand === 'ack', 'INPUT', 'Use context ack'); result = await acknowledgeContext(store, { ...session, cwd, token: flags.token ?? body.token }); break;
    case 'receipt':
      if (subcommand === 'capture') result = await captureReceipt(store, { ...body, sessionId: body.sessionId ?? sessionId });
      else if (subcommand === 'latest') {
        const current = await readJson(store.sessionPath(body.sessionId ?? sessionId));
        result = { sessionId: current.sessionId, receiptId: current.lastReceiptId ?? null, pendingDecisionId: current.pendingDecisionId ?? null };
      } else throw new SdlcError('INPUT', 'Use receipt latest|capture');
      break;
    case 'decision':
      requireThat(['prepare', 'apply'].includes(subcommand), 'INPUT', 'Use decision prepare|apply');
      result = await (subcommand === 'prepare' ? prepareDecision : applyDecision)(store, {
        ...session,
        ...(flags.delegated ? { delegated: true } : {}),
      });
      if (subcommand === 'apply') {
        const { kind, effect } = result.event ?? {};
        result = await withGuides(result, effect?.transition?.to ??
          (kind === 'review-result' && effect.status === 'Passed' ? 'publishing' : null));
      }
      break;
    case 'doc-review':
      if (subcommand === 'prepare') {
        const scope = flags.scope ?? session.scope;
        requireThat(scope !== 'candidate', 'INPUT', 'Use candidate-review prepare for code review');
        result = forAgent(await prepareDocReview(store, {
          ...session,
          scope,
          ...(flags.role ? { role: flags.role } : {}),
        }));
      } else if (subcommand === 'finalize') {
        result = await finalizeDocReview(store, session, { requireObservedVerdict: true, candidate: false });
      } else if (subcommand === 'status') {
        result = await docReviewStatus(store, workItemId, body.sessionId ?? sessionId);
      } else throw new SdlcError('INPUT', 'Use doc-review prepare|finalize|status');
      break;
    case 'candidate-review':
      if (subcommand === 'prepare') {
        // One tool call can commit and ask for the review, so no hook has seen the commit.
        await recheckCandidate(store, session);
        result = forAgent(await prepareDocReview(store, { ...session, scope: 'candidate' }));
      } else if (subcommand === 'finalize') {
        result = await finalizeDocReview(store, session, { requireObservedVerdict: true, candidate: true });
        if (session.status === 'Passed') result = await withGuides(result, 'publishing');
      } else if (subcommand === 'status') result = await candidateReviewStatus(store, workItemId);
      else throw new SdlcError('INPUT', 'Use candidate-review prepare|finalize|status');
      break;
    case 'op':
      if (subcommand === 'show') {
        const operationId = flags.operation ?? body.operationId;
        const record = (await store.records(workItemId)).find(record => record.id === operationId);
        requireThat(record?.type === 'operation', 'OPERATION', 'Active operation is unavailable; consult archived terminal evidence');
        result = { operation: safeSummary(record), nextAction: record.status === 'prepared' ? 'Dispatch only while current authority still applies.' : 'Query the provider read-only using the recorded handle/target/correlation key; never infer no effect from an absent response.' };
      } else if (subcommand === 'prepare') result = await prepareOperation(store, session);
      else if (subcommand === 'mark-dispatching') result = await markDispatching(store, workItemId, flags.operation ?? body.operationId);
      else if (['record', 'reconcile'].includes(subcommand)) result = await recordOperation(store, work, { reconcile: subcommand === 'reconcile' });
      else throw new SdlcError('INPUT', 'Use op prepare|mark-dispatching|record|reconcile');
      break;
    case 'conflict':
      requireThat(['add', 'resolve'].includes(subcommand), 'INPUT', 'Use conflict add|resolve');
      result = await (subcommand === 'add' ? addConflict : resolveConflict)(store, work); break;
    case 'cycle':
      requireThat(subcommand === 'start', 'INPUT', 'Use cycle start');
      result = await startCycle(store, { ...work, ...(session.sessionId ? { sessionId: session.sessionId } : {}) });
      break;
    case 'evidence':
      requireThat(['test', 'tests', 'retain', 'show', 'artifact'].includes(subcommand), 'INPUT', 'Use evidence test|tests|retain|show|artifact');
      result = await ({ test: recordTest, tests: recordTests, retain: retainTestEvidence,
        show: readTestEvidence, artifact: recordArtifact }[subcommand])(store, work);
      if (subcommand === 'tests') {
        const recorded = result;
        const state = await store.load(workItemId);
        result = { recorded: recorded.length, cycleId: work.cycleId,
          resultIdsDigest: (await import('./core.mjs')).digest(recorded.map(item => item.id)),
          outcomeRef: currentCycle(state.records, state.checkpoint)?.testOutcomeRef ?? null,
          detail: 'Use evidence show with each required testId; batch recording does not grant lifecycle completion.' };
      }
      break;
    case 'test': {
      requireThat(['run', 'later', 'record'].includes(subcommand), 'INPUT', 'Use test run|later|record');
      if (subcommand === 'later') { result = await moveTestsAfterReview(store, { workItemId, kind: flags.kind, testIds: flags.test }); break; }
      if (subcommand === 'record') { result = await recordObservedTest(store, work); break; }
      const execution = await runPlannedTests(store, { workItemId,
        ...Object.fromEntries(['kind', 'command', 'results', 'artifact'].filter(name => flags[name]).map(name => [name, flags[name]])),
        ...(flags.test ? { testIds: flags.test } : {}), ...(flags.repository ? { repositoryId: flags.repository } : {}),
        ...(flags['timeout-minutes'] ? { timeoutMinutes: Number(flags['timeout-minutes']) } : {}) });
      return { ...execution, human: flags.human };
    }
    case 'handoff': requireThat(subcommand === 'staging', 'INPUT', 'Use handoff staging'); result = await stagingHandoff(store, workItemId); break;
    case 'pr':
      if (subcommand === 'description-prepare') result = await preparePrDescription(store, work);
      else if (subcommand === 'prepare') result = await preparePr(store, session);
      else if (['adopt', 'create-result'].includes(subcommand)) result = await adoptPr(store, work);
      else if (subcommand === 'update') result = await updatePrFacts(store, work);
      else if (subcommand === 'runtime-report') result = await recordRuntimeDraftReport(store, {
        ...work, ...(session.sessionId ? { sessionId: session.sessionId } : {}),
      });
      else if (subcommand === 'evaluate') {
        const { workItemId: ignored, sessionId: inputSessionId, ...evaluation } = work;
        const state = await store.load(workItemId);
        const cycle = currentCycle(state.records, state.checkpoint);
        const evaluatingSession = evaluation.purpose === 'sign-off' && (inputSessionId ?? sessionId) ?
          await readDocReviewSession(store, inputSessionId ?? sessionId) : null;
        const automatic = cycle?.automaticReview === true ||
          automaticReviewMode(state.records, state.checkpoint, cycle, evaluatingSession);
        let committedCandidateMember;
        let candidateReviewInspection;
        if (evaluation.purpose === 'sign-off' && automatic && cycle) {
          const member = state.metadata.members.find(member => member.repositoryId === evaluation.repositoryId);
          const source = cycle.sources.find(source => source.repositoryId === evaluation.repositoryId);
          if (member && source?.revision && source.revision === evaluation.sourceRevision &&
              evaluation.localRepositoryPath && sameNativePath(member.root, evaluation.localRepositoryPath)) {
            const committed = await committedSourceSnapshot(member, state.manifest, source.revision);
            if (committed.contentDigest === source.contentDigest) committedCandidateMember = member;
          }
          candidateReviewInspection = await inspectAutomaticCandidateReview(store, state, cycle);
        }
        const artifactEnvironment = evaluation.environment === 'PROD' ?
          'STAGING' : evaluation.environment;
        const selectedArtifact = state.records.find(record =>
          record.type === 'artifact' &&
          record.id === cycle?.artifacts[artifactEnvironment]);
        const evidenceRepositoryId = selectedArtifact?.repositoryId ??
          (evaluation.localRepositoryPath && evaluation.remoteRepositoryURL ?
            evaluation.repositoryId ?? state.metadata.members.find(member =>
              member.root === evaluation.localRepositoryPath)?.repositoryId : undefined);
        if (evaluation.requireArtifact && cycle && evidenceRepositoryId) {
          await requireCurrentSourceRevision(state.metadata, cycle,
            evidenceRepositoryId);
          const member = state.metadata.members.find(candidate =>
            candidate.repositoryId === evidenceRepositoryId);
          requireThat(member, 'STALE', 'Selected artifact checkout is no longer bound');
          const config = await loadConfig(state.metadata, member.repositoryId);
          const selected = await selectedFetchRemote(member, config.remote);
          requireThat(validateSelectedFetchRemote(selected) ===
            (selectedArtifact?.remoteRepositoryURL ?? evaluation.remoteRepositoryURL), 'STALE',
          'Selected artifact hosted URL differs from the current Git fetch destination');
        }
        result = evaluateReadiness(state.records, evaluation, {
          clock: store.clock, cycle, automatic, committedCandidateMember, candidateReviewInspection,
          runtimeSettlementCurrent: evaluation.purpose === 'sign-off' && automatic &&
            evaluation.runtimeReport !== undefined && await runtimeDraftPreparationCurrent(store,
              latestRuntimeDraftReport(state.records, evaluation.repositoryId), cycle, state.records),
        });
      } else throw new SdlcError('INPUT', 'Use pr description-prepare|prepare|create-result|adopt|update|evaluate|runtime-report');
      break;
    case 'repository':
      requireThat(subcommand === 'observe', 'INPUT', 'Use repository observe');
      result = await observeRepository(store, { ...work,
        repositoryId: body.repositoryId ?? flags.repository }); break;
    case 'monitor': {
      const handlers = { attach: attachMonitor, associate: associateMonitor, 'refresh-capabilities': refreshMonitorCapabilities,
        claim: claimMonitor, 'begin-poll': beginPoll, observe: observeMonitor,
        link: verifyMonitorLink, notice: monitorNotice, interrupt: interruptMonitor, due: dueMonitors, prune: pruneMonitor };
      requireThat(handlers[subcommand], 'INPUT', 'Unknown monitor operation');
      result = await handlers[subcommand](store, subcommand === 'observe' &&
        flags['evidence-file'] ? { ...body,
          evidenceFilePath: path.resolve(cwd, flags['evidence-file']) } : body); break;
    }
    case 'maintenance':
      requireThat(subcommand === 'select', 'INPUT', 'Use maintenance select');
      result = await selectMaintenanceSource(store, {
        ...body,
        sessionId: body.sessionId ?? sessionId,
      });
      break;
    case 'audit':
      if (subcommand === 'format') result = await formatAudit(store, workItemId, body.eventIds);
      else if (subcommand === 'record') result = await recordAudit(store, { ...work, repositoryId: body.repositoryId ?? flags.repository, commit: body.commit ?? flags.commit });
      else if (subcommand === 'replay') result = await replayAudit(store, workItemId, { persist: false });
      else throw new SdlcError('INPUT', 'Use audit format|record|replay');
      break;
    case 'check': result = await check(store, workItemId, subcommand ?? 'all', pageOptions); return { result, exitCode: result.exitCode, human: flags.human };
    case 'prune': result = await pruneWork(store, workItemId); break;
    default: throw new SdlcError('INPUT', `Unknown command: ${command}`);
  }
  return { result, exitCode: 0, human: flags.human };
}
export function humanOutput(result) {
  if (result.help) return result.help;
  if (result.trailers) return result.trailers;
  if (result.finding !== undefined && result.detail !== undefined) return JSON.stringify(result);
  if (result.total !== undefined && (result.items || result.findings)) return JSON.stringify(result);
  if (result.summary && result.findings) return [result.summary,
    ...result.findings.filter(f => f.verdict !== 'satisfied').map(f =>
      `${f.verdict} ${f.rule}: ${f.reason}`)].join('\n');
  if (result.message) return result.message;
  if (result.nextAction) return `${result.phase ?? 'SDLC'}: ${result.nextAction}${result.orientationToken ? `\nOrientation token: ${result.orientationToken}` : ''}`;
  return JSON.stringify(result, null, 2);
}
