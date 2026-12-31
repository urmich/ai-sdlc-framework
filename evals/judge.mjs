// Judges the facts of a run. It starts nothing and reads no file, so test/evals.test.mjs checks it without an agent.

/** What must be true, and whether it is. A check that fails on missing facts counts as not passed. */
export function judge(definition, facts) {
  const checks = definition.checks.map(({ name, test }) => {
    try { return { name, passed: test(facts) === true }; } catch { return { name, passed: false }; }
  });
  if (facts.stopped) checks.unshift({ name: `It ends within ${definition.limitMinutes} minutes`, passed: false });
  return { checks, passed: checks.every(check => check.passed) };
}

// One run of an agent differs from the next, so only a clear difference counts. Then the eval runs again before anybody decides.
const TOLERANCE = 1.5;
export const measures = ['reviews', 'minutes', 'cost'];

/** Compares with the accepted runs of the same CLI and model. Better than normal is no problem. */
export function compare(facts, accepted) {
  if (!accepted?.runs?.length) return [];
  return measures.filter(name => facts.measures?.[name] !== undefined && accepted.runs.some(run => run[name] !== undefined)).map(name => {
    const known = accepted.runs.map(run => run[name]).filter(value => value !== undefined);
    const limit = Math.max(...known) * TOLERANCE;
    return { name, value: facts.measures[name], normal: [Math.min(...known), Math.max(...known)], worse: facts.measures[name] > limit };
  });
}

/** The result of all runs of one eval. A review or a turn may miss once in three runs: `flaky` says that it did. */
export function conclude(definition, runs, accepted) {
  const passed = runs.filter(run => run.verdict.passed).length;
  const worse = runs.flatMap(run => compare(run.facts, accepted)).filter(measure => measure.worse).map(measure => measure.name);
  const enough = passed === runs.length ? 'passed' : definition.repeat >= 3 && passed >= runs.length - 1 && passed > 1 ? 'flaky' : 'failed';
  return { id: definition.id, result: enough, passed, of: runs.length, worse: [...new Set(worse)],
    missed: [...new Set(runs.flatMap(run => run.verdict.checks.filter(check => !check.passed).map(check => check.name)))] };
}
