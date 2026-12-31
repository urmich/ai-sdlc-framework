import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCalculatorServer } from '../server.mjs';

test('T-007: loopback server serves browser assets and rejects other paths/methods', async (t) => {
  const server = createCalculatorServer();
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeAllConnections();
  }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  for (const [path, type, expected] of [
    ['/', 'text/html', '<form id="calculator">'],
    ['/index.html', 'text/html', 'aria-live="polite"'],
    ['/browser.mjs', 'text/javascript', 'initializeCalculator'],
    ['/calculator.mjs', 'text/javascript', 'export function calculate'],
    ['/styles.css', 'text/css', 'focus-visible'],
  ]) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type').startsWith(type));
    assert.ok((await response.text()).includes(expected));
  }
  for (const path of ['/missing', '/README.md', '/%2e%2e/NOTES.md', '/..%5cNOTES.md']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 404, path);
    assert.equal(await response.text(), 'Not found');
  }
  const head = await fetch(base, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const post = await fetch(base, { method: 'POST' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, HEAD');
});

test('T-007: actual server entry point reports a responsive ephemeral URL', { timeout: 10000 }, async (t) => {
  const child = spawn(process.execPath, [
    fileURLToPath(new URL('../server.mjs', import.meta.url)), '0',
  ], { stdio: ['ignore', 'pipe', 'pipe'] });
  const exit = once(child, 'exit');
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await exit;
  });
  const url = await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('Server readiness timeout')), 5000);
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('exit', () => {
      clearTimeout(timer);
      reject(new Error(`Server exited before readiness: ${stderr}`));
    });
    child.stdout.setEncoding('utf8').on('data', (chunk) => {
      output += chunk;
      const match = /http:\/\/127\.0\.0\.1:\d+/.exec(output);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
  });
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<title>Calculator<\/title>/);
  assert.equal(stderr, '');
});
