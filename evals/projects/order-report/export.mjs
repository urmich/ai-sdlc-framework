import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const toCsv = orders => ['number;customer;amount',
  ...orders.map(({ number, customer, amount }) => `${number};${customer};${amount}`)].join('\n') + '\n';

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [input = 'orders.json', output = 'report.csv'] = process.argv.slice(2);
  writeFileSync(output, toCsv(JSON.parse(readFileSync(input, 'utf8'))));
}
