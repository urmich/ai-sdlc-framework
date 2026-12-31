import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

test('T-014: browser error styling is red with readable contrast on its background', async () => {
  const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
  const errorRule = /#feedback\.error\s*\{([^}]+)\}/.exec(css);
  const mainRule = /(?:^|\n)main\s*\{([^}]+)\}/.exec(css);
  assert.ok(errorRule, 'Error styling must target the browser feedback');
  assert.ok(mainRule, 'Feedback background comes from the main container');
  const foreground = /(?:^|;)\s*color:\s*#([0-9a-f]{6})\s*(?:;|$)/i.exec(errorRule[1]);
  assert.ok(foreground, 'Error foreground must specify a six-digit hex color');
  assert.match(mainRule[1], /(?:^|;)\s*background:\s*white\s*(?:;|$)/);
  const [red, green, blue] = foreground[1].match(/../g).map((value) => parseInt(value, 16));
  assert.ok(red > green && red > blue, 'Error foreground must be red-dominant');
  const [r, g, b] = [red, green, blue].map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const contrast = 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
  assert.ok(contrast >= 4.5, `Error contrast ${contrast} must be at least 4.5:1`);
});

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
