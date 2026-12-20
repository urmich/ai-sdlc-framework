// Invert only the changed source ranges from the Claude feature. The replay
// fixtures authenticate the reconstructed bytes against the existing digests.
const splices = {
  'test/decisions.test.mjs': [[0, 91], "  const f = await fixture(t);\n", [92, 91],
    "  const f = await fixture(t);\n", [184, 258]],
  'test/instructions.test.mjs': [[0, 11], [12, 146],
    "  const global = await fs.readFile('assets/instructions.md', 'utf8');\n", [175, 157]],
  'test/multi-repository-artifacts.test.mjs': [[0, 842],
    "  const externalA = path.join(f.root, 'external plan a.md');\n  const externalB = path.join(f.root, 'external plan b.md');\n",
    [847, 132]],
  'test/multiline-summary.test.mjs': [[0, 5], "import { fixture } from './helpers.mjs';\n", [6, 41],
    "    const store = { home: f.home, load: async () => {\n", [48, 1], "    } };\n", [50, 49]],
  'test/observation-retention-regression.test.mjs': [[0, 183], [184, 2], [187, 574]],
  'test/pr-facts-archive-recovery.test.mjs': [[0, 406], [407, 2], [410, 139]],
  'test/storage.test.mjs': [[0, 441], [442, 11], [454, 1083]],
  'test/summary-bounds.test.mjs': [[0, 9], "import { fixture } from './helpers.mjs';\n", [10, 44],
    "  const store = { home: f.home, load: async () => { throw error; } };\n", [55, 47],
    "  const visible = await status({ home: f.home, clock: f.clock,\n    load: async () => state }, f.workItemId);\n",
    [103, 3], "  const checked = await check({ home: f.home,\n    load: async () => { throw error; } }, f.workItemId, 'state');\n",
    [108, 2], "  const detailed = await check({ home: f.home,\n    load: async () => { throw error; } }, f.workItemId, 'state',\n  { finding: 0 });\n",
    [111, 86], "  const projected = await status({ ...f.store, load: async () => state }, f.workItemId);\n",
    [198, 12], "  const store = { home: f.home, load: async () => {\n", [211, 1], "  } };\n", [213, 55],
    "  const store = { ...f.store, clock: f.clock, load: async () => state };\n", [269, 27],
    "  const store = { ...f.store, load: async () => state };\n", [297, 63],
    "  const result = await status({ clock: f.clock, load: async () => state }, f.workItemId);\n", [361, 66],
    "  const projected = await status({ ...f.store, load: async () => state }, f.workItemId);\n", [428, 17],
    "  const checked = await check({ home: f.home, load: async () => {\n", [446, 1],
    "  } }, f.workItemId, 'state');\n", [449, 3],
    "  const detail = await check({ home: f.home, load: async () => {\n    throw Object.assign(new Error(`${payload}; ${url}`), { code: 'PROVIDER' });\n  } }, f.workItemId, 'state', { finding: 0 });\n",
    [453, 18], "  const store = { ...f.store, load: async () => { loads++; return state; } };\n", [472, 19],
    "  const store = { ...f.store, load: async () => { loads++; return state; } };\n", [492, 94],
    "  const store = { ...f.store, load: async () => {\n", [587, 4], "  } };\n", [592, 54]],
  'test/validation-evidence.unit.test.mjs': [[0, 157], [158, 706]],
  'test/winget-launcher-native.test.mjs': [[0, 120], [127, 64]],
};

export function preClaudeQualificationSource(contents, file) {
  if (file === 'test/public-readiness-native.test.mjs') {
    return contents
      .replace("import { preClaudeQualificationSource } from './fixtures/pre-claude-qualification.mjs';\n", '')
      .replace('async function qualifiedIntelSourceFiles({ surfacePathsOnly = false } = {}) {\n',
        'async function qualifiedIntelSourceFiles() {\n')
      .replace('  if (surfacePathsOnly) return { surfacePaths: frozen.surfacePaths };\n', '')
      .replace('  // All three snapshots share the archived executable tree, not the current one.\n' +
        '  const { surfacePaths } = await qualifiedIntelSourceFiles({ surfacePathsOnly: true });\n' +
        '  const inventory = compileValidationSourceInventory({ files, surfacePaths });\n',
      '  const inventory = compileValidationSourceInventory({ files,\n' +
        '    surfacePaths: [...new Set(actual.surfaces.map(surface => surface.path))] });\n')
      .replace('  contents = preClaudeQualificationSource(contents, file);\n', '');
  }
  const parts = splices[file];
  if (!parts) return contents;
  const lines = contents.match(/[^\n]*\n|[^\n]+$/gu) ?? [];
  return parts.map(part => typeof part === 'string' ? part :
    lines.slice(part[0], part[0] + part[1]).join('')).join('');
}
