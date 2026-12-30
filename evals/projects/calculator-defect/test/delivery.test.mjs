import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

test('T-009: documented launch/test commands and dependency-free assets ship together', async () => {
  const root = new URL('../', import.meta.url);
  const read = (path) => readFile(new URL(path, root), 'utf8');
  const files = await readdir(root);
  assert.equal(files.includes('node_modules'), false);
  if (files.includes('package.json')) {
    const manifest = JSON.parse(await read('package.json'));
    for (const key of ['dependencies', 'devDependencies', 'optionalDependencies']) {
      assert.deepEqual(Object.keys(manifest[key] ?? {}), []);
    }
  }
  const html = await read('index.html');
  const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(references.sort(), ['./browser.mjs', './styles.css']);
  for (const path of ['calculator.mjs', 'browser.mjs', 'cli.mjs', 'server.mjs']) {
    const source = await read(path);
    for (const match of source.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      assert.ok(match[1].startsWith('node:') || match[1].startsWith('./'), match[1]);
    }
  }
  const readme = await read('README.md');
  for (const content of [
    'node .\\cli.mjs', 'node .\\server.mjs', 'node --test',
    '0.1 + 0.2', 'Cannot divide by zero', '15 significant', 'parentheses',
  ]) assert.ok(readme.includes(content), content);
});
