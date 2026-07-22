/* eslint-disable no-console */
/**
 * Runs all end-to-end smoke suites sequentially, with a short pause between
 * them so the anti-spam flood window (6 msgs / 5s per user) resets between
 * suites. Exits non-zero if any suite fails.
 *
 *   npm run smoke   (API must be running on :3001)
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const suites = [
  'ws-smoke-test.js',
  'phase3-smoke-test.js',
  'phase4-smoke-test.js',
  'phase5-smoke-test.js',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = false;

for (const suite of suites) {
  console.log(`\n\x1b[1m▶ ${suite}\x1b[0m`);
  const res = spawnSync('node', [join(here, suite)], { stdio: 'inherit' });
  if (res.status !== 0) failed = true;
  await sleep(6000); // let the anti-spam window fully reset
}

console.log(failed ? '\n\x1b[31m✖ Some smoke suites failed\x1b[0m' : '\n\x1b[32m✔ All smoke suites passed\x1b[0m');
process.exit(failed ? 1 : 0);
