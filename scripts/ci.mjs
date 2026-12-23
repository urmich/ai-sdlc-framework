import { execFile } from 'node:child_process';
import * as fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { parseTestPlan } from '../src/artifacts.mjs';
import { requireThat } from '../src/core.mjs';
import { compileCoverage, inspectCoverage, prepareCoverage, renderCoverageSection } from '../src/coverage.mjs';
import { nativeBootstrapRequirements } from './native-bootstrap-capability.mjs';
import { aggregateNativeReadiness, nativeDefinitionInputs, nativeFrameworkShardPlan, nativePrParts,
  verifyNativeEvidence } from './native-validation.mjs';
import { repositoryRoot } from './test-runner.mjs';
import { validationPlatforms } from './validation-inventory.mjs';

const execute = promisify(execFile);
const specification = 'docs/sdlc/public-readiness';
const testPrefix = name => /^(T-[A-Z0-9]+(?:-[A-Z0-9]+)*)(?:\s|$)/u.exec(name)?.[1];

// The parts that each system runs: first the units, then everything else in parallel.
export function planParts({ inventory, plan, bootstrapProtocol: protocol }) {
  return Object.fromEntries(validationPlatforms.map(target => {
    const assignment = nativeFrameworkShardPlan({ inventory, plan, target });
    const parts = nativePrParts.filter(part => part.target === target).map(({ role, component, shard = null }) => {
      const { go, python } = nativeBootstrapRequirements({ target, profile: 'pr', component, shard, role,
        protocol, inventory, plan, assignment });
      return { role, go, python,
        options: `--component ${component}${shard === null ? '' : ` --framework-shard ${shard}`}` };
    });
    const units = part => part.role === `${target}-framework-units`;
    return [target, { units: parts.filter(units), tests: parts.filter(part => !units(part)) }];
  }));
}

// Planned tests that CI should run but that no test in the source implements.
export function unimplementedPlannedTests({ inventory, plan }) {
  const implemented = new Set(inventory.cases.flatMap(test =>
    [...(test.plannedCases ?? []), ...[...test.parents, test.name].map(testPrefix)]));
  return parseTestPlan(plan).filter(test => !test.outOfScope && test.location === 'github-pr-matrix' &&
    !test.implementation.startsWith('procedure:') && !implemented.has(test.id)).map(test => test.id);
}

// Re-running failed jobs keeps the evidence of the jobs that passed before, so each part
// may come from a different attempt of this run. The newest attempt of a part counts.
export function selectEvidence(names, { runId }) {
  const roles = nativePrParts.map(part => part.role);
  const selected = new Map();
  for (const name of names) {
    const match = /^native-evidence-([a-z0-9-]+)-([1-9]\d*)-([1-9]\d*)$/u.exec(name);
    requireThat(match && roles.includes(match[1]) && match[2] === runId, 'EVIDENCE',
      `Unexpected test evidence: ${name}`);
    const attempt = Number(match[3]);
    if (attempt > (selected.get(match[1])?.attempt ?? 0)) selected.set(match[1], { name, attempt });
  }
  const missing = roles.filter(role => !selected.has(role));
  requireThat(missing.length === 0, 'EVIDENCE', `Missing test evidence: ${missing.join(', ')}`);
  return selected;
}

export async function verifyParts({ candidateDir, evidenceDir, sourceCommit, runId }) {
  const selected = selectEvidence(await fs.readdir(evidenceDir), { runId });
  const evaluations = [];
  let artifacts;
  for (const part of nativePrParts) {
    const { name, attempt } = selected.get(part.role);
    const result = await verifyNativeEvidence({ ...part, profile: 'pr', candidateDir,
      evidenceDir: path.join(evidenceDir, name), expectedSourceCommit: sourceCommit,
      expectedRunId: runId, expectedAttempt: String(attempt) });
    evaluations.push({ ...part, attempt, ...result });
    artifacts = result.artifacts;
  }
  const { inventory, plan, sources, bootstrapProtocol } = await nativeDefinitionInputs('linux-x64', 'pr');
  const readiness = aggregateNativeReadiness(evaluations, { sourceRevision: sourceCommit,
    artifacts, executions: evaluations, inventory, plan, goSources: sources, bootstrapProtocol });
  const blockers = [...readiness.blockers, ...unimplementedPlannedTests({ inventory, plan })
    .map(id => `Planned test ${id} has no implementation`)];
  return { status: blockers.length ? 'Failed' : 'Passed', blockers,
    parts: evaluations.map(({ role, attempt, evaluation }) => ({ role, attempt, status: evaluation.status,
      tests: evaluation.cases.reduce((count, test) => count + (test.assertions?.length ?? 0), 0) })) };
}

// The description must match the head's own Requirements and Test Plan, and the head may
// not drop an acceptance condition that the base branch still requires.
export function checkCoverage({ body, head, base }) {
  const { complete, diagnostics } = inspectCoverage({ ...head, body: body ?? '' });
  const conditions = ({ sourceRevision, ...source }) =>
    compileCoverage(source).coverage.map(item => `${item.requirement} ${item.condition}`);
  const current = new Set(conditions(head));
  const dropped = conditions(base).filter(condition => !current.has(condition));
  return { complete: complete && dropped.length === 0, diagnostics: [...diagnostics,
    ...(dropped.length ? [{ code: 'DROPPED_CRITERIA', ids: dropped,
      message: 'The base branch requires these acceptance conditions' }] : [])] };
}

async function coverageSource(revision) {
  const read = async name => {
    const file = `${specification}/${name}`;
    const { stdout } = await execute('git', ['show', `${revision}:${file}`],
      { cwd: repositoryRoot, maxBuffer: 4 * 1024 * 1024 });
    return [{ artifactId: 'public-readiness', path: file, contents: stdout }];
  };
  return { repositoryId: 'primary', sourceRevision: revision,
    requirements: await read('requirements.md'), testPlans: await read('test-plan.md') };
}

async function report(title, lines) {
  const text = [`## ${title}`, '', ...lines, ''].join('\n');
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, text);
}

const commands = {
  async plan() {
    const parts = planParts(await nativeDefinitionInputs('linux-x64', 'pr'));
    await fs.appendFile(process.env.GITHUB_OUTPUT, `parts=${JSON.stringify(parts)}\n`);
  },
  async verify(args) {
    requireThat(args.length === 4 && args[0] === '--candidate-dir' && args[2] === '--evidence-dir', 'INPUT',
      'Use: verify --candidate-dir <directory> --evidence-dir <directory>');
    const result = await verifyParts({ candidateDir: path.resolve(args[1]), evidenceDir: path.resolve(args[3]),
      sourceCommit: process.env.EXPECTED_SOURCE_COMMIT, runId: process.env.GITHUB_RUN_ID });
    await report(`Tests: ${result.status}`, ['| Part | Result | Tests | Attempt |', '| --- | --- | ---: | ---: |',
      ...result.parts.map(part => `| ${part.role} | ${part.status} | ${part.tests} | ${part.attempt} |`),
      ...(result.blockers.length ? ['', ...result.blockers.map(blocker => `- ${blocker}`)] : [])]);
    return result.status === 'Passed';
  },
  async coverage() {
    const { pull_request: pr } = JSON.parse(await fs.readFile(process.env.GITHUB_EVENT_PATH, 'utf8'));
    const { complete, diagnostics } = checkCoverage({ body: pr.body,
      head: await coverageSource(pr.head.sha), base: await coverageSource(pr.base.sha) });
    await report(`Requirements coverage: ${complete ? 'Passed' : 'Failed'}`, complete ?
      ['Every required acceptance condition has a planned test, and the description is up to date.'] :
      [...diagnostics.map(item => `- ${item.code}: ${item.message}${item.ids ? ` (${item.ids.join(', ')})` : ''}`),
        '', 'Replace the section of the description with the output of `node scripts/ci.mjs describe`.']);
    return complete;
  },
  // For contributors: the section for the description of a pull request with the current commit.
  async describe() {
    const { stdout } = await execute('git', ['rev-parse', 'HEAD'], { cwd: repositoryRoot });
    console.log(renderCoverageSection(prepareCoverage(await coverageSource(stdout.trim()))));
  },
};

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [command, ...args] = process.argv.slice(2);
  requireThat(Object.hasOwn(commands, command), 'INPUT', 'Use: ci.mjs plan|verify|coverage|describe');
  if (await commands[command](args) === false) process.exitCode = 1;
}
