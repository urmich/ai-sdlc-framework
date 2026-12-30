import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/calculator.mjs', ['calculator.mjs', 'text/javascript; charset=utf-8']],
  ['/browser.mjs', ['browser.mjs', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['styles.css', 'text/css; charset=utf-8']],
]);

export function createCalculatorServer() {
  return createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' });
      response.end('Method not allowed');
      return;
    }
    const asset = assets.get(request.url.split('?')[0]);
    if (!asset) {
      response.writeHead(404);
      response.end('Not found');
      return;
    }
    try {
      const content = await readFile(new URL(asset[0], import.meta.url));
      response.writeHead(200, {
        'Content-Type': asset[1],
        'Content-Length': content.length,
        'X-Content-Type-Options': 'nosniff',
      });
      response.end(request.method === 'HEAD' ? undefined : content);
    } catch {
      response.writeHead(500);
      response.end('Cannot load asset');
    }
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const argument = process.argv[2] ?? '3000';
  const port = Number(argument);
  if (!/^\d+$/.test(argument) || !Number.isInteger(port) || port > 65535
    || process.argv.length > 3) {
    console.error('Port must be an integer from 0 to 65535');
    process.exitCode = 1;
  } else {
    const server = createCalculatorServer();
    server.on('error', (error) => {
      console.error(`Cannot start server: ${error.message}`);
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () => {
      console.log(`Calculator: http://127.0.0.1:${server.address().port}`);
    });
    for (const signal of ['SIGINT', 'SIGTERM']) {
      process.on(signal, () => server.close());
    }
  }
}
