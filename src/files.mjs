import * as fs from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { canonical, digest, newId, parseJson, persistedJsonBudget, LIMITS, requireThat } from './core.mjs';
import { isWindowsDevicePath, sameNativePath, withinNativePath } from './platform.mjs';
import { beginInstallActivity, finishInstallActivity } from './install-progress.mjs';

export function resolveCopilotHome(home = process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot')) {
  return path.resolve(home);
}

export async function exists(file) {
  try { await fs.lstat(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}
export async function canonicalPath(file) {
  requireThat(process.platform !== 'win32' || !isWindowsDevicePath(file),
    'PATH', 'Windows device namespace paths are unsupported');
  const absolute = path.resolve(file);
  try { return await fs.realpath(absolute); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const parent = path.dirname(absolute);
    if (parent === absolute) throw error;
    return path.join(await canonicalPath(parent), path.basename(absolute));
  }
}
export function within(root, file) {
  return withinNativePath(root, file);
}
const swapAsciiCase = name => name.replace(/[A-Za-z]/gu, char =>
  char === char.toLowerCase() ? char.toUpperCase() : char.toLowerCase());
async function caseAliases(file, stat) {
  try {
    const alias = await fs.lstat(path.join(path.dirname(file), swapAsciiCase(path.basename(file))), { bigint: true });
    return alias.dev === stat.dev && alias.ino === stat.ino;
  } catch (error) { if (error.code !== 'ENOENT') throw error; return false; }
}
async function caseInsensitiveVolume(directory) {
  const device = (await fs.lstat(directory, { bigint: true })).dev;
  for (let current = directory; path.dirname(current) !== current; current = path.dirname(current)) {
    const parent = await fs.lstat(path.dirname(current), { bigint: true });
    if (parent.dev !== device) break;
    if (/[A-Za-z]/u.test(path.basename(current))) return caseAliases(current, await fs.lstat(current, { bigint: true }));
  }
  for (const entry of await fs.readdir(directory)) {
    if (!/[A-Za-z]/u.test(entry)) continue;
    const file = path.join(directory, entry);
    const stat = await fs.lstat(file, { bigint: true });
    if (stat.dev === device) return caseAliases(file, stat);
  }
  requireThat(false, 'PATH', 'Cannot establish Test Plan filesystem case behavior on this volume');
}
export async function destinationIdentity(target, { platform = process.platform } = {}) {
  const canonical = await canonicalPath(target);
  let existingDir = path.dirname(canonical);
  while (true) {
    try {
      requireThat((await fs.lstat(existingDir)).isDirectory(), 'PATH', 'Test Plan parent is not a directory');
      break;
    } catch (error) {
      if (error.code !== 'ENOENT' || path.dirname(existingDir) === existingDir) throw error;
      existingDir = path.dirname(existingDir);
    }
  }
  const key = platform === 'win32' ? path.win32.normalize(canonical).toLowerCase() :
    platform === 'darwin' && await caseInsensitiveVolume(existingDir) ? canonical.toLowerCase() : path.posix.normalize(canonical);
  return { canonicalPath: canonical, existingDir, keyDigest: digest(key) };
}
export async function safePath(root, relative) {
  requireThat(typeof relative === 'string' && relative && !path.isAbsolute(relative), 'PATH', 'Expected a relative path');
  const canonicalRoot = await canonicalPath(root);
  return resolveSafePath(canonicalRoot, relative);
}
async function resolveSafePath(canonicalRoot, relative) {
  const absolute = path.resolve(canonicalRoot, relative);
  let current = canonicalRoot;
  for (const part of path.relative(canonicalRoot, absolute).split(path.sep)) {
    if (!part || part === '.') continue;
    const candidate = path.join(current, part);
    try {
      const stat = await fs.lstat(candidate);
      if (stat.isSymbolicLink()) {
        const target = path.resolve(path.dirname(candidate),
          await fs.readlink(candidate));
        const resolvedTarget = await canonicalPath(target);
        requireThat(within(canonicalRoot, resolvedTarget), 'PATH',
          `Path escapes its root through a symlink: ${relative}`);
        current = resolvedTarget;
      } else {
        current = candidate;
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      current = candidate;
    }
  }
  const result = await canonicalPath(absolute);
  requireThat(within(canonicalRoot, result), 'PATH', `Path escapes its root: ${relative}`);
  return result;
}
export async function privateDirectory(directory) {
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
}
async function boundedHandleBytes(handle, limit, file, expectedSize) {
  const chunks = [];
  let size = 0;
  const expectedBytes = Number(expectedSize);
  while (true) {
    const remaining = expectedBytes - size;
    const chunk = Buffer.alloc(Math.min(65536, limit + 1 - size,
      remaining >= 0 ? remaining + 1 : 65536));
    const { bytesRead } = await handle.read(chunk, 0, chunk.length, size);
    if (!bytesRead) break;
    size += bytesRead;
    requireThat(size <= limit, 'CAPACITY', `File grew beyond ${limit} bytes: ${file}`);
    chunks.push(chunk.subarray(0, bytesRead));
  }
  return Buffer.concat(chunks, size);
}
export async function readBytes(file, limit = LIMITS.input) {
  if (file instanceof URL) file = fileURLToPath(file);
  requireThat(sameNativePath(await canonicalPath(file), path.resolve(file)), 'PATH', `Refusing an unresolved symlink read: ${file}`);
  const before = await fs.lstat(file, { bigint: true });
  requireThat(before.isFile() && !before.isSymbolicLink(), 'PATH', 'Read requires a regular non-link file');
  // Parent-directory/junction races still require a stronger host filesystem contract.
  const handle = await fs.open(file, fsConstants.O_RDONLY |
    (process.platform === 'win32' ? 0 : fsConstants.O_NOFOLLOW));
  try {
    const stat = await handle.stat({ bigint: true });
    requireThat(stat.isFile() && stat.dev === before.dev && stat.ino === before.ino,
      'STALE', 'File identity changed while opening');
    requireThat(stat.size <= BigInt(limit), 'CAPACITY', `File exceeds ${limit} bytes: ${file}`);
    const bytes = await boundedHandleBytes(handle, limit, file, stat.size);
    let after = await handle.stat({ bigint: true });
    if (after.mtimeNs !== stat.mtimeNs || after.ctimeNs !== stat.ctimeNs) {
      let settled = false;
      // Bound metadata settling; content or identity changes are never retried.
      for (let confirmation = 0; confirmation < 2; confirmation++) {
        const confirmationStart = after;
        const confirmed = await boundedHandleBytes(handle, limit, file, confirmationStart.size);
        const confirmationEnd = await handle.stat({ bigint: true });
        requireThat(confirmationEnd.isFile() &&
          confirmationEnd.dev === stat.dev &&
          confirmationEnd.ino === stat.ino &&
          confirmationEnd.size === stat.size &&
          confirmationEnd.size === confirmationStart.size,
        'STALE', 'File identity or size changed during bounded confirmation');
        requireThat(bytes.equals(confirmed), 'STALE', 'File content changed during bounded read');
        after = confirmationEnd;
        if (confirmationEnd.mtimeNs === confirmationStart.mtimeNs &&
            confirmationEnd.ctimeNs === confirmationStart.ctimeNs) {
          settled = true;
          break;
        }
      }
      requireThat(settled, 'STALE', 'File metadata did not settle during bounded confirmation');
    }
    const selected = await fs.lstat(file, { bigint: true });
    requireThat(after.size === stat.size && BigInt(bytes.length) === stat.size &&
      selected.dev === stat.dev &&
      selected.ino === stat.ino && !selected.isSymbolicLink() &&
      sameNativePath(await canonicalPath(file), path.resolve(file)),
    'STALE', 'File changed during bounded read');
    return bytes;
  } finally { await handle.close(); }
}
export async function readJson(file, { optional = false, limit = LIMITS.input } = {}) {
  try { return parseJson((await readBytes(file, limit)).toString('utf8'), limit); }
  catch (error) { if (optional && error.code === 'ENOENT') return null; throw error; }
}
async function syncDirectory(directory) {
  const activity = beginInstallActivity('directory-flush');
  let handle;
  try {
    handle = await fs.open(directory, 'r');
    await handle.sync();
  } catch (error) {
    if (!['EINVAL', 'ENOTSUP', 'EISDIR', ...(process.platform === 'win32' ? ['EPERM', 'EACCES'] : [])].includes(error.code)) throw error;
  } finally { if (handle) await handle.close(); }
  finishInstallActivity(activity);
}
export async function atomicWrite(file, content, {
  fault = async () => {},
  mode = 0o600,
  platform = process.platform,
  rename = fs.rename,
  sleep = delay,
  replaceRetryMs = 100,
} = {}) {
  await privateDirectory(path.dirname(file));
  requireThat(sameNativePath(await canonicalPath(file), path.resolve(file)), 'PATH', `Refusing symlink destination: ${file}`);
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}.${newId('write')}`);
  let handle;
  try {
    handle = await fs.open(temporary, 'wx', mode);
    await fault('created');
    const write = beginInstallActivity('file-write');
    await handle.writeFile(content);
    finishInstallActivity(write);
    await fault('written');
    const flush = beginInstallActivity('file-flush');
    await handle.sync();
    finishInstallActivity(flush);
    await handle.close();
    handle = undefined;
    await fault('flushed');
    const deadline = Date.now() + replaceRetryMs;
    while (true) {
      try {
        await rename(temporary, file);
        break;
      } catch (error) {
        if (platform !== 'win32' || !['EACCES', 'EBUSY', 'EPERM'].includes(error.code) ||
            Date.now() >= deadline) throw error;
        await sleep(10);
      }
    }
    await fault('replaced');
    await syncDirectory(path.dirname(file));
    await fault('directory-flushed');
  } finally {
    if (handle) await handle.close();
    await fs.rm(temporary, { force: true });
  }
}
export async function writeJson(file, value, { limit = LIMITS.input, ...options } = {}) {
  await atomicWrite(file, `${canonical(persistedJsonBudget(value, limit, 'Persisted JSON'))}\n`, options);
}

export async function publishExclusiveJson(file, value, limit = LIMITS.input) {
  const bytes = `${canonical(persistedJsonBudget(value, limit, 'Persisted JSON'))}\n`;
  const directory = path.dirname(file);
  await privateDirectory(directory);
  requireThat(sameNativePath(await canonicalPath(file), path.resolve(file)), 'PATH',
    'Exclusive publication must not traverse symlinks');
  const temporary = `${file}.${newId('publish')}.candidate`;
  let handle;
  try {
    handle = await fs.open(temporary, 'wx', 0o600);
    await handle.writeFile(bytes);
    await handle.sync();
    await handle.close();
    handle = undefined;
    await fs.link(temporary, file);
    await syncDirectory(directory);
  } finally {
    if (handle) await handle.close();
    await fs.rm(temporary, { force: true });
  }
}

function confirmedDead(owner) {
  if (!owner || owner.host !== os.hostname() || !Number.isSafeInteger(owner.pid) || owner.pid <= 0 || !owner.token) return false;
  try { process.kill(owner.pid, 0); return false; }
  catch (error) { if (error.code === 'ESRCH') return true; if (error.code === 'EPERM') return false; throw error; }
}
export function currentHostDigest() { return digest(os.hostname()).slice(0, 16); }
export function isLocalPidDead(owner) {
  return owner && Object.hasOwn(owner, 'h') ?
    owner.h === currentHostDigest() && owner.p <= 0x7fffffff &&
      confirmedDead({ host: os.hostname(), pid: owner.p, token: 'guard' }) :
    confirmedDead(owner);
}
function competingWindowsLockRead(error) {
  return process.platform === 'win32' &&
    ['EACCES', 'EBADF', 'EBUSY', 'EPERM', 'PATH'].includes(error.code);
}
async function recoverDeadLockGuarded(file) {
  let current;
  try { current = await readJson(file, { optional: true, limit: 2048 }); }
  catch (error) {
    if (error.code !== 'STALE' && !competingWindowsLockRead(error)) throw error;
    return false;
  }
  if (!confirmedDead(current)) return false;
  const recovery = `${file}.${newId('recovery')}.stale`;
  try {
    try { await fs.rename(file, recovery); }
    catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    const moved = await readJson(recovery, { limit: 2048 });
    requireThat(moved.token === current.token && confirmedDead(moved),
      'LOCK_OWNER', 'Lock ownership changed during dead-owner recovery');
    await fs.unlink(recovery);
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return true;
  }
}
async function withRecoveryGuard(file, action) {
    const guard = `${file}.recovery-guard`;
    try { await fs.mkdir(guard, { mode: 0o700 }); }
    catch (error) {
      let existingGuard = error.code === 'EEXIST';
      if (!existingGuard && process.platform === 'win32' && error.code === 'EPERM') {
        // A guard being removed can still occupy its name on Windows.
        let stat;
        try { stat = await fs.lstat(guard); }
        catch (inspectionError) {
          if (inspectionError.code !== 'ENOENT') throw error;
        }
        existingGuard = stat?.isDirectory() && !stat.isSymbolicLink();
      }
      if (existingGuard) {
        const owner = await readJson(path.join(guard, 'owner.json'), {
          optional: true,
          limit: 2048,
        }).catch(readError => {
          if (['ENOENT', 'JSON', 'STALE'].includes(readError.code)) return null;
          // A Windows reader can race with removal of the guard directory.
          if (competingWindowsLockRead(readError)) return null;
          throw readError;
        });
        if (!confirmedDead(owner)) return { acquired: false };
        let claim;
        try {
          claim = await fs.open(path.join(guard, 'reclaim'), 'wx', 0o600);
        } catch (claimError) {
          if (['EEXIST', 'ENOENT'].includes(claimError.code)) {
            return { acquired: false };
          }
          throw claimError;
        }
        await claim.close();
        const confirmed = await readJson(path.join(guard, 'owner.json'), {
          optional: true,
          limit: 2048,
        });
        if (confirmed?.token !== owner.token || !confirmedDead(confirmed)) {
          await fs.unlink(path.join(guard, 'reclaim'));
          return { acquired: false };
        }
        await fs.rm(guard, { recursive: true, maxRetries: 5, retryDelay: 10 });
        return withRecoveryGuard(file, action);
      }
      throw error;
    }
    try {
      await writeJson(path.join(guard, 'owner.json'), {
        token: newId('recovery'),
        host: os.hostname(),
        pid: process.pid,
        acquiredAt: new Date().toISOString(),
      });
      return { acquired: true, value: await action() };
    } finally {
      await fs.rm(guard, { recursive: true, maxRetries: 5, retryDelay: 10 });
    }
}
export async function recoverDeadLock(file) {
  const guarded = await withRecoveryGuard(file, () =>
    recoverDeadLockGuarded(file));
  return guarded.acquired ? guarded.value : false;
}
async function recoverStaleQuarantines(file) {
  const directory = path.dirname(file);
  const prefix = `${path.basename(file)}.`;
  for (const name of await fs.readdir(directory)) {
    if (!name.startsWith(prefix) || !name.endsWith('.stale')) continue;
    const stale = path.join(directory, name);
    const owner = await readJson(stale, { optional: true, limit: 2048 });
    if (confirmedDead(owner)) await fs.unlink(stale);
  }
}
export async function withLock(file, action, {
  waitMs = 250,
  retryMs = 10,
  clock = Date,
  sleep = delay,
  fault = async () => {},
} = {}) {
  await privateDirectory(path.dirname(file));
  requireThat(sameNativePath(await canonicalPath(file), path.resolve(file)), 'PATH', 'Lock path is a symlink');
  const owner = { token: newId('owner'), host: os.hostname(), pid: process.pid, acquiredAt: new Date(clock.now()).toISOString() };
  const deadline = clock.now() + waitMs;
  const candidate = `${file}.${owner.token}.candidate`;
  let published = false;
  try {
    while (!published) {
      let handle;
      try {
        handle = await fs.open(candidate, 'wx', 0o600);
        await handle.writeFile(canonical(owner));
        await handle.sync();
        await handle.close();
        handle = undefined;
        const guarded = await withRecoveryGuard(file, async () => {
          await recoverStaleQuarantines(file);
          try {
            await fs.link(candidate, file);
            return true;
          } catch (error) {
            if (error.code !== 'EEXIST') throw error;
            if (!await recoverDeadLockGuarded(file)) return false;
            await fs.link(candidate, file);
            return true;
          }
        });
        requireThat(guarded.acquired && guarded.value, 'LOCK_BUSY',
          'State is locked or lock recovery is in progress');
        published = true;
      } catch (error) {
        if (error.code !== 'LOCK_BUSY') throw error;
        requireThat(clock.now() < deadline, 'LOCK_BUSY', 'State is locked or ownership is unverifiable; retry recovery', { lock: file });
        await sleep(Math.min(retryMs, Math.max(1, deadline - clock.now())));
      } finally {
        if (handle) await handle.close();
        if (published) await fault('candidate-published');
        try { await fs.unlink(candidate); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
    }
    return await action();
  } finally {
    if (published) {
      const current = await readJson(file, { optional: true, limit: 2048 });
      requireThat(current?.token === owner.token, 'LOCK_OWNER', 'Lock ownership changed; refusing to remove another owner');
      await fs.unlink(file);
    }
  }
}
export async function updateJson(file, initial, update, { expectedRevision, limit = LIMITS.input, ...lockOptions } = {}) {
  return withLock(`${file}.lock`, async () => {
    const before = await readJson(file, { optional: true, limit }) ?? structuredClone(initial);
    requireThat(Number.isSafeInteger(before.revision), 'SCHEMA', 'Mutable record requires a revision');
    if (expectedRevision !== undefined) requireThat(before.revision === expectedRevision, 'STALE', 'Revision changed; recompute the update');
    const after = await update(structuredClone(before));
    after.revision = before.revision + 1;
    await writeJson(file, after, { limit });
    return after;
  }, lockOptions);
}
async function readDirectory(directory, options) {
  try { return await fs.readdir(directory, options); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}
export async function listJson(directory) {
  const names = await readDirectory(directory);
  return names.filter(name => name.endsWith('.json')).sort();
}
export async function* readJsonEntries(directory, { limit = LIMITS.input } = {}) {
  const canonicalDirectory = await canonicalPath(directory);
  const entries = (await readDirectory(canonicalDirectory, { withFileTypes: true }))
    .filter(entry => entry.name.endsWith('.json'))
    .sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);
  const batchSize = 16;
  for (let offset = 0; offset < entries.length; offset += batchSize) {
    const batch = await Promise.allSettled(entries.slice(offset, offset + batchSize).map(async entry => {
      const name = entry.name;
      requireThat(path.basename(name) === name && !path.isAbsolute(name),
        'PATH', 'JSON directory entries must be relative basenames');
      const file = entry.isSymbolicLink() ? await resolveSafePath(canonicalDirectory, name) :
        path.join(canonicalDirectory, name);
      return { name, record: await readJson(file, { limit }) };
    }));
    // Drain every dispatched read before yielding, even when a read or caller fails.
    for (const result of batch) {
      if (result.status === 'rejected') throw result.reason;
      yield result.value;
    }
  }
}
export async function immutableJson(file, value, { trailingNewline = true, limit = LIMITS.input, ...options } = {}) {
  const old = await readJson(file, { optional: true, limit });
  requireThat(!old || digest(old) === digest(value), 'ID_CONFLICT', 'Immutable identifier reused with different content');
  if (!old) {
    if (trailingNewline) await writeJson(file, value, { limit, ...options });
    else {
      const content = canonical(value);
      requireThat(Buffer.byteLength(content, 'utf8') <= limit, 'CAPACITY', 'Immutable JSON exceeds its limit');
      await atomicWrite(file, content, options);
    }
  }
  return old ?? value;
}
