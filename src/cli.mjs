import path from 'node:path';
import { LIMITS, SUMMARY_MAX_OFFSET, SUMMARY_PAGE_LIMIT, parseJson, requireThat, safeSummary, SdlcError } from './core.mjs';
import { canonicalPath, readBytes, readJson } from './files.mjs';
import { Store } from './store.mjs';
import { loadConfig, registerArtifact } from './artifacts.mjs';
import { captureReceipt, prepareDecision, applyDecision } from './decisions.mjs';
import { prepareOperation, markDispatching, recordOperation, addConflict, resolveConflict, pruneWork } from './operations.mjs';
import { preparePr, preparePrDescription, adoptPr, updatePrFacts, evaluateReadiness } from './pr.mjs';
import { associateMonitor, attachMonitor, refreshMonitorCapabilities, claimMonitor, beginPoll, observeMonitor, verifyMonitorLink, monitorNotice, interruptMonitor, dueMonitors, pruneMonitor } from './monitors.mjs';
import { formatAudit, recordAudit, replayAudit } from './audit.mjs';
import { status, resume, acknowledgeContext } from './recovery.mjs';
import { startCycle, recordTest, recordTests, recordArtifact, stagingHandoff } from './validation.mjs';
import { readTestEvidence, retainTestEvidence } from './validation-evidence.mjs';
import { gate } from './gate.mjs';
import { handleHook } from './hooks.mjs';
import { check } from './checks.mjs';
import { observeRepository, validateSelectedFetchRemote } from './repository-observations.mjs';
import { cleanInstall, install, uninstall, doctor, selectMaintenanceSource } from './install.mjs';
import { currentCycle } from './authority.mjs';
import { requireCurrentSourceRevision } from './current-evidence.mjs';
import { selectedFetchRemote } from './git.mjs';
import { sameNativePath } from './platform.mjs';
import { runCoverageCommand } from './coverage-cli.mjs';
import { runReadinessCommand } from './readiness-cli.mjs';
import { parseArguments } from './cli-arguments.mjs';
import { DEFAULT_HOST, HOSTS, resolveHostHome, resolveSessionId, validateCliHost } from './hosts.mjs';
export { parseArguments };
async function stdinJson(stream) {
  if (stream.isTTY) return {};
  let size = 0;
  const chunks = [];
  for await (const chunk of stream) {
    size += Buffer.byteLength(chunk);
    requireThat(size <= LIMITS.input, 'CAPACITY', 'Standard input exceeds 1 MiB');
    chunks.push(Buffer.from(chunk));
  }
  const input = Buffer.concat(chunks).toString('utf8').trim();
  return input ? parseJson(input) : {};
}
const packageMetadata = await readJson(new URL('../package.json', import.meta.url));
const helpFor = ({ homeVariable }) => `AI SDLC Framework ${packageMetadata.version}
Usage: sdlc <command> [subcommand] [--work-item ID] [--session ID] [--json|--human]
Commands:
  doctor | install [--purge-existing] | update | uninstall [--purge] | maintenance select
  init | create | adopt | member bind | artifact register
  status [--offset N --limit N] | resume | context ack
  receipt latest|capture | decision prepare|apply
  op show|prepare|mark-dispatching|record|reconcile | conflict add|resolve
  cycle start | evidence test|tests|retain|show|artifact | handoff staging
  coverage prepare|inspect (in-memory PR-description metadata; no provider write)
  readiness evaluate|report (offline; origin gaps remain NotRun without a trusted host)
  pr description-prepare|prepare|create-result|adopt|update|evaluate
  repository observe (requires a verified hosting-service observation)
  monitor attach|associate|refresh-capabilities|claim|begin-poll|observe [--evidence-file FILE]|link|notice|interrupt|due|prune
  audit format|record|replay | gate | hook EVENT
  check artifacts|state|history|evidence|all [--offset N --limit N] [--finding N] | prune
JSON mutations read stdin or --input-file FILE. No network, commit or push commands.
Use --host copilot|claude (default: copilot) to select the integration.
Use --home for isolated ${homeVariable}; --cwd, --session, --repository identify context.
See docs/reference/cli.md (installed: <${homeVariable}>/sdlc/cli.md) for contracts.`;
export const HELP = helpFor(HOSTS[DEFAULT_HOST]);

export async function runCli(argv = process.argv.slice(2), io = process, { createStore } = {}) {
  const { flags, words } = parseArguments(argv);
  const cliHost = validateCliHost(flags.host);
  const [command, subcommand] = words;
  if (!command || flags.help || command === 'help') {
    const help = cliHost === DEFAULT_HOST ? HELP : helpFor(HOSTS[cliHost]);
    return { result: { help }, exitCode: 0, human: true };
  }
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
  const selectedHome = await canonicalPath(resolveHostHome(cliHost, flags.home));
  const store = createStore ? await createStore(selectedHome, { cliHost }) : new Store(selectedHome, { cliHost });
  requireThat(store instanceof Store && store.cliHost === cliHost &&
    sameNativePath(await canonicalPath(store.home), selectedHome),
  'ADAPTER', 'Trusted CLI Store must use the selected host and home');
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
  await store.ready({ create: false });
  const readOnly = ['status', 'check'].includes(command) ||
    (command === 'receipt' && subcommand === 'latest') ||
    (command === 'op' && subcommand === 'show') ||
    (command === 'monitor' && subcommand === 'due') ||
    (command === 'audit' && ['format', 'replay'].includes(subcommand));
  return store.withRuntimeLease({ mutate: !readOnly }, () =>
    runOperationalCommand(store, command, subcommand, flags, io, pageOptions));
}

async function runOperationalCommand(store, command, subcommand, flags, io, pageOptions) {
  const { cliHost } = store;
  const cwd = path.resolve(flags.cwd ?? process.cwd());
  const sessionId = resolveSessionId(flags, cliHost);
  const needsInput = ['init', 'create', 'adopt', 'member', 'artifact', 'receipt', 'decision', 'op', 'conflict', 'cycle', 'evidence', 'pr', 'repository', 'monitor', 'audit', 'context', 'gate', 'hook', 'maintenance'].includes(command);
  const body = needsInput ? flags['input-file'] ? parseJson((await readBytes(path.resolve(cwd, flags['input-file']))).toString('utf8')) : await stdinJson(io.stdin) : {};
  requireThat(body && typeof body === 'object' && !Array.isArray(body), 'INPUT', 'Command input must be a JSON object');
  if (command === 'gate') return { result: await gate(store, body), exitCode: 0, cliHost };
  if (command === 'hook') return { result: await handleHook(store, subcommand, body), exitCode: 0, cliHost, hookEvent: subcommand };
  let workItemId = flags['work-item'] ?? body.workItemId;
  const independent = ['init', 'create', 'adopt', 'receipt', 'monitor', 'maintenance'].includes(command);
  if (!independent && !workItemId) {
    requireThat(sessionId || body.sessionId, 'INPUT', 'Use --session (or SDLC_SESSION_ID) and bind the work item, or provide --work-item');
    workItemId = (await store.resolve(cwd, sessionId ?? body.sessionId)).workItemId;
  }
  const work = { ...body, ...(workItemId ? { workItemId } : {}) };
  const session = { ...work, sessionId: body.sessionId ?? sessionId };
  if (flags['work-item'] && ['check', 'status', 'member', 'op'].includes(command)) {
    await store.requireKnownWorkItem(workItemId, cwd);
  }
  requireThat(!flags['evidence-file'] || (command === 'monitor' && subcommand === 'observe'),
    'INPUT', '--evidence-file is supported only with monitor observe');
  requireThat(command !== 'monitor' || subcommand !== 'observe' ||
    body.evidenceFilePath === undefined, 'INPUT',
  'Supply the evidence file only through --evidence-file');
  let result;
  switch (command) {
    case 'init': case 'create': case 'adopt':
      result = await store.init({ ...session, cwd: body.cwd ?? cwd, repositoryId: body.repositoryId ?? flags.repository,
        ...(command === 'adopt' || flags.adopt ? { adopt: true } : {}) }); break;
    case 'member': requireThat(subcommand === 'bind', 'INPUT', 'Use member bind');
      result = await store.bindMember({ ...session, cwd: body.cwd ?? cwd, repositoryId: body.repositoryId ?? flags.repository }); break;
    case 'artifact': requireThat(subcommand === 'register', 'INPUT', 'Use artifact register'); result = await registerArtifact(store, work); break;
    case 'status': result = await status(store, workItemId, pageOptions); break;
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
      result = await (subcommand === 'prepare' ? prepareDecision : applyDecision)(store, session); break;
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
    case 'cycle': requireThat(subcommand === 'start', 'INPUT', 'Use cycle start'); result = await startCycle(store, work); break;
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
    case 'handoff': requireThat(subcommand === 'staging', 'INPUT', 'Use handoff staging'); result = await stagingHandoff(store, workItemId); break;
    case 'pr':
      if (subcommand === 'description-prepare') result = await preparePrDescription(store, work);
      else if (subcommand === 'prepare') result = await preparePr(store, work);
      else if (['adopt', 'create-result'].includes(subcommand)) result = await adoptPr(store, work);
      else if (subcommand === 'update') result = await updatePrFacts(store, work);
      else if (subcommand === 'evaluate') {
        const { workItemId: ignored, ...evaluation } = work;
        const state = await store.load(workItemId);
        const cycle = currentCycle(state.records, state.checkpoint);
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
          clock: store.clock, cycle,
        });
      } else throw new SdlcError('INPUT', 'Use pr description-prepare|prepare|create-result|adopt|update|evaluate');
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
    case 'check': result = await check(store, workItemId, subcommand, pageOptions); return { result, exitCode: result.exitCode, human: flags.human };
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
