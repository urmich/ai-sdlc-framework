import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ownedReservationPreload = ['--import', import.meta.url];

const sourceRoot = realpathSync(fileURLToPath(new URL('../../', import.meta.url)));
const fixtureRoot = path.join(sourceRoot, '.test-data');
const reservationLock = 'sdlc-automatic-worktrees.json.lock';
const { lstat, link } = fs;

function contains(root, file) {
  const relative = path.relative(root, file);
  return !path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..';
}

function assertOwnedLock(file) {
  if (typeof file === 'string' && path.basename(file) === reservationLock) {
    assert.ok(contains(fixtureRoot, file), `Reservation lock outside the disposable Git fixtures: ${file}`);
  }
}

// Git discovery and explicit ancestor probes must both stop at the fixture boundary.
const ceilings = process.env.GIT_CEILING_DIRECTORIES;
if (!ceilings?.split(path.delimiter).includes(fixtureRoot)) {
  process.env.GIT_CEILING_DIRECTORIES = [fixtureRoot, ceilings].filter(value => value !== undefined).join(path.delimiter);
}
fs.lstat = async (file, ...args) => {
  if (typeof file === 'string' && path.basename(file) === '.git' && contains(path.dirname(file), fixtureRoot)) {
    throw Object.assign(new Error('Outside the disposable Git fixtures'), { code: 'ENOENT' });
  }
  // Check before the lock implementation creates its candidate or recovery guard.
  assertOwnedLock(file);
  return lstat(file, ...args);
};
fs.link = async (from, to) => {
  assertOwnedLock(to);
  return link(from, to);
};
syncBuiltinESMExports();
