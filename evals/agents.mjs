// How an eval starts each agent CLI, and where it finds what the agent said and what the run cost.
import * as fs from 'node:fs';
import path from 'node:path';

const lines = file => fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } }) : [];

export const agents = {
  copilot: {
    variable: 'COPILOT_HOME', folder: '.copilot', install: [],
    arguments: ({ kind, message, session, first, model, effort }) => [...(kind === 'review' ? ['--agent', 'code-review', '--no-ask-user'] : kind === 'delivery' ? ['--autopilot'] : []),
      ...(model ? ['--model', model] : []), ...(effort ? ['--reasoning-effort', effort] : []), '--yolo', '--no-color',
      first ? `--session-id=${session}` : `--resume=${session}`, '-p', message],
    facts({ home, session, output }) {
      const events = lines(path.join(home, 'session-state', session, 'events.jsonl'));
      const own = events.filter(event => event.type === 'assistant.message' && !event.data?.parentToolCallId && event.data?.content?.trim());
      return { text: own.at(-1)?.data.content ?? output, cost: Number(/AI Credits\s+([\d.]+)/u.exec(output)?.[1]) || undefined,
        model: own.at(-1)?.data.model };
    },
  },
  claude: {
    variable: 'CLAUDE_CONFIG_DIR', folder: '.claude', install: ['--host', 'claude'],
    arguments: ({ message, session, first, model, effort }) => ['-p', message, '--dangerously-skip-permissions', '--output-format', 'json',
      ...(model ? ['--model', model] : []), ...(effort ? ['--effort', effort] : []), ...(first ? ['--session-id', session] : ['--resume', session])],
    facts({ output }) {
      const result = events(output).findLast(event => event.type === 'result');
      // The main model costs the most. The others are small helpers.
      const [model] = Object.entries(result?.modelUsage ?? {}).sort((left, right) => right[1].costUSD - left[1].costUSD)[0] ?? [];
      return { text: result?.result ?? output, cost: result?.total_cost_usd, model };
    },
  },
};

function events(output) {
  return output.split('\n').flatMap(line => { try { const value = JSON.parse(line); return Array.isArray(value) ? value : [value]; } catch { return []; } });
}

/** The last JSON object with a verdict in what a reviewer wrote. */
export function verdictIn(text) {
  let found;
  for (let start = text.indexOf('{'); start >= 0; start = text.indexOf('{', start + 1)) {
    let depth = 0, quoted = false;
    for (let at = start; at < text.length; at++) {
      const letter = text[at];
      if (quoted) { if (letter === '\\') at++; else if (letter === '"') quoted = false; continue; }
      if (letter === '"') quoted = true;
      else if (letter === '{') depth++;
      else if (letter === '}' && --depth === 0) {
        try {
          const value = JSON.parse(text.slice(start, at + 1));
          if (value.verdict) { found = value; start = at; }
        } catch { /* Not this one. */ }
        break;
      }
    }
  }
  return found;
}

/** Every finished review of the work item in this folder, as the framework recorded it. */
export function recordedReviews(home, root) {
  const work = path.join(home, 'sdlc', 'runtime', 'work-items');
  if (!fs.existsSync(work)) return [];
  const own = fs.readdirSync(work).filter(name => {
    const file = path.join(work, name, 'binding.json');
    return fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).members.some(member => member.root.startsWith(root));
  });
  const records = new Map();
  for (const name of own) for (const folder of ['records', 'doc-review-archive']) {
    const place = path.join(work, name, folder);
    for (const file of fs.existsSync(place) ? fs.readdirSync(place) : []) {
      if (!/^doc-review-[a-f0-9]{40}\.json$/u.test(file)) continue;
      const record = JSON.parse(fs.readFileSync(path.join(place, file), 'utf8'));
      if (record.state === 'finalized') records.set(record.id, { at: record.finalizedAt,
        of: record.scope === 'per-doc' ? record.roleKey : record.scope, status: record.status, findings: record.findingsCount });
    }
  }
  return [...records.values()].sort((left, right) => left.at < right.at ? -1 : 1);
}
