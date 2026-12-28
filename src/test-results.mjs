/** Reads the results of any test tool from the two formats that most tools can write: JUnit XML and TAP. */

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const XML_TOKEN = new RegExp([
  String.raw`<!\[CDATA\[(?<data>[\s\S]*?)\]\]>`,
  String.raw`<!--[\s\S]*?-->`,
  String.raw`<\?[\s\S]*?\?>`,
  String.raw`<(?<close>\/?)(?<tag>[A-Za-z_][\w:.-]*)(?<attributes>(?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(?<empty>\/?)>`,
  String.raw`(?<text>[^<]+)`,
].join('|'), 'gu');
const TAP_RESULT = /^(?<indent>\s*)(?<not>not )?ok\b(?:\s+\d+)?(?:\s+-)?(?:\s+(?<rest>.*))?$/u;
const TAP_DIRECTIVE = /(?<!\\)#\s*(?:SKIP|TODO)\b.*$/iu;
// Vitest writes the time after a name, and opens a group with a brace before the tests that it holds.
const TAP_TIME = /\s*(?<!\\)#\s*time=[\d.]+ms$/u;
const TAP_GROUP = /\s*\{$/u;

const decode = value => value.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/giu, (entity, decimal, hex, name) => {
  if (name) return ENTITIES[name] ?? entity;
  const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
  return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
});

function parseJUnit(contents) {
  const results = [];
  const suites = [];
  let test = null;
  let reason = null;
  for (const { groups } of contents.matchAll(XML_TOKEN)) {
    if (reason && (groups.data ?? groups.text) !== undefined) {
      reason.text += groups.data ?? decode(groups.text);
      continue;
    }
    if (!groups.tag) continue;
    const { tag } = groups;
    if (groups.close) {
      if (tag === 'testsuite') suites.pop();
      else if (tag === 'testcase' && test) { results.push(test); test = null; }
      else if (reason?.tag === tag) {
        test.error = [reason.message, reason.text.trim()].filter(Boolean)
          .filter((part, index, parts) => !index || !part.startsWith(parts[0])).join('\n') || test.error;
        reason = null;
      }
      continue;
    }
    const attributes = Object.fromEntries([...groups.attributes.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu)]
      .map(([, name, double, single]) => [name, decode(double ?? single)]));
    if (tag === 'testsuite' && !groups.empty) suites.push(attributes.name ?? '');
    if (tag === 'testcase') {
      const skipped = /^(?:notrun|disabled|skipped|ignored)$/iu.test(attributes.status ?? attributes.result ?? '');
      test = { name: attributes.name ?? '', groups: [...suites, attributes.classname].filter(Boolean),
        status: skipped ? 'Skipped' : 'Passed', error: '' };
      if (groups.empty) { results.push(test); test = null; }
    } else if (test && ['failure', 'error', 'skipped'].includes(tag)) {
      if (tag === 'skipped') { if (test.status === 'Passed') test.status = 'Skipped'; }
      else {
        test.status = 'Failed';
        test.error ||= attributes.message ?? '';
        if (!groups.empty) reason = { tag, message: attributes.message ?? '', text: '' };
      }
    }
  }
  return results;
}

/** The value of `error` or `message` in the YAML block that may follow a TAP result. */
function tapError(block) {
  for (const [index, line] of block.entries()) {
    const found = /^(\s*)(?:error|message):\s*(.*)$/u.exec(line);
    // Vitest puts a name and a message under an empty `error`.
    if (!found?.[2].trim()) continue;
    if (!/^[|>][+-]?\d*$/u.test(found[2].trim())) return found[2].trim().replace(/^(["'])([\s\S]*)\1$/u, '$2');
    const value = [];
    for (const next of block.slice(index + 1)) {
      if (next.trim() && next.search(/\S/u) <= found[1].length) break;
      value.push(next.slice(found[1].length + 2));
    }
    return value.join('\n').trim();
  }
  return '';
}

function parseTap(contents) {
  const lines = contents.split(/\r?\n/u);
  const results = [];
  const open = [];
  const around = [];
  for (let index = 0; index < lines.length; index++) {
    if (around.length && lines[index].trim() === '}') around.pop();
    const found = TAP_RESULT.exec(lines[index]);
    if (!found) continue;
    const { indent, not } = found.groups;
    const opens = TAP_GROUP.test(found.groups.rest ?? '') && /^\s+1\.\.\d+\s*$/u.test(lines[index + 1] ?? '');
    const rest = (found.groups.rest ?? '').replace(opens ? TAP_GROUP : '', '').replace(TAP_TIME, '');
    const block = [];
    if (lines[index + 1]?.trim() === '---') {
      for (index += 2; index < lines.length && lines[index].trim() !== '...'; index++) block.push(lines[index]);
    }
    const skipped = TAP_DIRECTIVE.test(rest);
    const result = { name: rest.replace(TAP_DIRECTIVE, '').replace(/\\([#\\])/gu, '$1').trim(), groups: [],
      status: skipped ? 'Skipped' : not ? 'Failed' : 'Passed', error: not && !skipped ? tapError(block) : '' };
    if (opens || around.length) {
      result.groups = around.map(group => group.name);
      if (result.status === 'Failed') for (const group of around) group.failedInside = true;
      if (opens) around.push(result);
      results.push(result);
      continue;
    }
    // Other tools report a group after the tests that it holds.
    while (open.length && open.at(-1).depth > indent.length) {
      const { result: child } = open.pop();
      child.groups.unshift(result.name);
      if (child.status === 'Failed') result.failedInside = true;
    }
    open.push({ depth: indent.length, result });
    results.push(result);
  }
  return results;
}

/** Every test that the text reports: its name, the names of its groups, `Passed`, `Failed` or `Skipped`, and its error. */
export function readTestResults(contents) {
  const xml = contents.search(/<testsuites?\b/u);
  return xml >= 0 ? parseJUnit(contents.slice(xml)) : parseTap(contents);
}

const comparable = value => value.toUpperCase().replaceAll('-', '_');

function startOf(name, testIds) {
  const text = name.trim().replace(/^tests?[\s_]*(?=T[-_])/iu, '');
  const testId = testIds.find(value => comparable(text).startsWith(comparable(value)) &&
    !/^(?:[a-z\d]|\.\d)/iu.test(text.slice(value.length)));
  return testId ? { testId, explained: /[\p{L}\p{N}]/u.test(text.slice(testId.length)) } : null;
}

/**
 * The planned test to which a result belongs, and whether its name says more than the ID. The ID stands at
 * the beginning of the name, or directly after a prefix such as `test_`. Some tools write the names of the
 * groups before the name of the test. The tests in a group whose name has the ID belong to it too.
 */
export function plannedTestOf({ name, groups }, testIds) {
  const ids = [...testIds].sort((left, right) => right.length - left.length);
  const names = [name];
  for (const group of groups) if (names.at(-1).startsWith(`${group} `)) names.push(names.at(-1).slice(group.length + 1));
  names.push(...name.split(/\s*[>›»]\s*|::/u).slice(1), ...[...groups].reverse());
  for (const start of names) {
    const found = startOf(start, ids);
    if (found) return found;
  }
  return null;
}
