#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { parseArgs } from 'node:util';
import { Onshape } from '../src/api.mjs';
import { collect } from '../src/collect.mjs';
import { buildStats } from '../src/stats.mjs';
import { demoYear } from '../src/demo.mjs';
import { render } from '../src/render.mjs';

const HELP = `Onshape Wrapped: your year in CAD, as a page you can tap through.

  npx github:parthkgupta11-hue/onshape-wrapped [options]

  --year <year>     Year to wrap (default: this year, or last year in January)
  --out <file>      Where to save the page (default: onshape-wrapped-<year>.html)
  --budget <n>      Most API calls to make (default: 400)
  --base <url>      Your company's Onshape address, if it is not cad.onshape.com
  --demo            Make a sample page from made-up data. No key needed
  --help            Show this help

Set ONSHAPE_ACCESS_KEY and ONSHAPE_SECRET_KEY, or type them in when asked.
Make a key in Onshape under My account > Developer. It only needs read access.`;

const { values: opt } = parseArgs({ options: {
  year: { type: 'string' }, out: { type: 'string' }, budget: { type: 'string', default: '400' },
  base: { type: 'string', default: 'https://cad.onshape.com' }, demo: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
} });

async function ask(question) {
  if (!process.stdin.isTTY) return '';
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const answer = new Promise(resolve => rl.question(question, resolve));
  rl._writeToOutput = () => {}; // keep the key off the screen
  const text = (await answer).trim();
  rl.close();
  process.stdout.write('\n');
  return text;
}

async function main() {
  if (opt.help) return console.log(HELP);
  const now = new Date();
  const year = opt.year ? Number(opt.year) : now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const budget = Number(opt.budget);
  if (!Number.isInteger(year) || year < 2014 || year > now.getFullYear()) throw new Error(`--year should be a year from 2014 to ${now.getFullYear()}.`);
  if (!Number.isInteger(budget) || budget < 20) throw new Error('--budget should be a whole number of at least 20.');

  let raw;
  if (opt.demo) raw = demoYear(year);
  else {
    const accessKey = process.env.ONSHAPE_ACCESS_KEY || await ask('Onshape access key (hidden): ');
    const secretKey = process.env.ONSHAPE_SECRET_KEY || await ask('Onshape secret key (hidden): ');
    if (!accessKey || !secretKey) throw new Error('An Onshape API key is needed. Run with --help to see how, or try --demo.');
    const api = new Onshape({ accessKey, secretKey, base: opt.base, budget, cacheDir: path.join(os.homedir(), '.onshape-wrapped', 'cache'), log: console.log });
    raw = await collect(api, { year, log: console.log });
    console.log(`Done: ${api.calls} API calls, ${api.cached} answers from the cache.`);
  }

  const stats = buildStats(raw);
  if (!stats.totals.edits) throw new Error(`No edits of yours found in ${year}.`);
  if (stats.unfinished) console.log(`${stats.unfinished} busy documents were only partly read. Run again to continue from the cache, or raise --budget.`);
  const file = path.resolve(opt.out || `onshape-wrapped-${year}${opt.demo ? '-demo' : ''}.html`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, render(stats));
  console.log(`\nYour Wrapped is ready: ${file}`);
}

main().catch(e => {
  const known = { 401: 'Onshape rejected that API key.', 402: 'Your Onshape plan has used up its API calls for the year.', 403: 'That API key is not allowed to read documents.' };
  console.error(known[e.status] || e.message);
  process.exitCode = 1;
});
