import { execFile } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { canonicalPath, safePath, readBytes } from './files.mjs';
import { requireThat, id, object, text, digest, SdlcError, LIMITS } from './core.mjs';
import { sameNativePath, withinNativePath } from './platform.mjs';

const execute = promisify(execFile);
export function gitEnvironment(environment = process.env) {
  return { ...environment, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C', LANG: 'C' };
}
export async function git(cwd, args, { optional = false, maxBuffer = LIMITS.artifact, trim = true,
  localObjects = false, timeout = 5000, encoding = 'utf8' } = {}) {
  try {
    const result = await execute('git', ['--no-pager', '--no-optional-locks',
      ...(localObjects ? ['--no-replace-objects'] : []), ...args], {
      cwd, encoding, maxBuffer, timeout,
      env: gitEnvironment(localObjects ?
        { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' } : process.env),
    });
    return trim && encoding === 'utf8' ? result.stdout.trimEnd() : result.stdout;
  } catch (error) {
    if (optional && error.code === 1) return null;
    throw new SdlcError('GIT', `Git ${args[0]} failed`, { cause: String(error.stderr ?? '').trim() || error.message });
  }
}
export async function repositoryPaths(cwd, directGitDirectories = false) {
  const paths = (await git(cwd, ['rev-parse', '--path-format=absolute',
    '--show-toplevel', '--git-common-dir', '--absolute-git-dir'])).split(/\r?\n/u);
  // Individual outputs preserve paths whose line breaks make the combined framing ambiguous.
  const root = await canonicalPath(paths.length === 3 ? paths[0].trimEnd() :
    await git(cwd, ['rev-parse', '--show-toplevel']));
  const commonPath = paths.length === 3 ? paths[1].trimEnd() :
    await git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const gitPath = paths.length === 3 ? paths[2].trimEnd() :
    await git(root, ['rev-parse', '--absolute-git-dir']);
  const commonDir = await canonicalPath(commonPath);
  const gitDir = await canonicalPath(gitPath);
  if (directGitDirectories) {
    for (const [raw, canonical] of [[commonPath, commonDir], [gitPath, gitDir]]) {
      requireThat(path.isAbsolute(raw) && sameNativePath(raw, canonical) && (await lstat(canonical)).isDirectory(),
        'PATH', 'Automatic worktree Git metadata must use direct directories, not symlinks');
    }
  }
  return { root, commonDir, gitDir };
}
export async function identity(cwd, repositoryId, branchHint) {
  const { gitDir, ...binding } = await checkoutIdentity(cwd, repositoryId, branchHint);
  return binding;
}
export async function checkoutIdentity(cwd, repositoryId, branchHint, directGitDirectories) {
  id(repositoryId, 'repository ID');
  const { root, commonDir, gitDir } = await repositoryPaths(cwd, directGitDirectories);
  let branch;
  let head;
  // A stored branch is only a lookup hint, never evidence of the current checkout.
  if (typeof branchHint === 'string' && branchHint.length <= 4096 &&
      /^refs\/heads\/[A-Za-z0-9._/-]+$/u.test(branchHint)) {
    const current = (await git(root, ['for-each-ref', '--count=1',
      '--format=%(HEAD)%00%(refname)%00%(objectname)', '--', branchHint])).split('\0');
    if (current.length === 3 && current[0] === '*' && current[1] === branchHint &&
        /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u.test(current[2])) {
      branch = current[1];
      head = current[2];
    }
  }
  branch ??= await git(root, ['symbolic-ref', '-q', 'HEAD'], { optional: true });
  requireThat(branch?.startsWith('refs/heads/'), 'BINDING', 'Detached HEAD requires an explicitly selected branch/worktree');
  head ??= await git(root, ['rev-parse', '--verify', '-q', 'HEAD'], { optional: true });
  return { repositoryId, root, commonDir, gitDir, branch, head, linkedWorktree: !sameNativePath(gitDir, commonDir),
    defaultBranch: null };
}
export function validateRemoteName(name) {
  requireThat(typeof name === 'string' && name.length > 0 &&
    name.length <= 128 && /^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(name) &&
    name !== '.' && name !== '..' && !name.endsWith('.lock'), 'INPUT',
  'Select an actual Git remote by name');
  return name;
}
async function selectedRemoteName(member, configuredName, requestedName, direction) {
  await validateWorktreeBinding(member);
  if (configuredName !== undefined) validateRemoteName(configuredName);
  if (requestedName !== undefined) validateRemoteName(requestedName);
  requireThat(!configuredName || !requestedName || configuredName === requestedName,
    'CONFIG', 'Selected Git remote conflicts with repository configuration');
  const readURLs = name => git(member.root, ['remote', 'get-url',
    ...(direction === 'push' ? ['--push'] : []), '--all', name]);
  const selected = configuredName ?? requestedName;
  if (selected) {
    try {
      return { name: selected, urls: await readURLs(selected) };
    } catch (error) {
      if (error.code !== 'GIT' ||
          error.details?.cause !== `error: No such remote '${selected}'`) throw error;
    }
  }
  const names = (await git(member.root, ['remote'])).split(/\r?\n/u).filter(Boolean);
  const name = selected ?? (names.length === 1 ? names[0] : undefined);
  requireThat(name, 'EVIDENCE',
    `Select a Git remote: no unique current ${direction} destination is available`);
  requireThat(names.includes(name), 'EVIDENCE', 'Selected Git remote does not exist');
  return { name, urls: await readURLs(name) };
}
export async function selectedFetchRemote(member, configuredName, requestedName) {
  const { name, urls } = await selectedRemoteName(member, configuredName, requestedName, 'fetch');
  const fetchURLs = urls.split(/\r?\n/u).filter(Boolean);
  return { selectedRemoteName: name, fetchURLs };
}
export async function selectedPushRemote(member, configuredName, requestedName) {
  const { name, urls } = await selectedRemoteName(member, configuredName, requestedName, 'push');
  const pushURLs = urls.split(/\r?\n/u).filter(Boolean);
  return { selectedRemoteName: name, pushURLs };
}
export function bindingKey(member) { return digest({ root: member.root, commonDir: member.commonDir, branch: member.branch }); }
export function sameBinding(left, right) {
  return left.repositoryId === right.repositoryId &&
    sameNativePath(left.root, right.root) &&
    sameNativePath(left.commonDir, right.commonDir) &&
    left.branch === right.branch;
}
export async function validateBinding(member) {
  const current = await identity(member.root, member.repositoryId, member.branch);
  requireThat(sameBinding(member, current), 'BINDING', 'Repository/worktree/branch changed; explicitly bind and resume before mutation');
  return current;
}
export async function cachedDefaultBranch(root, remote) {
  const cached = (await git(root, ['for-each-ref', '--format=%(refname)%00%(symref)',
    remote ? `refs/remotes/${remote}/HEAD` : 'refs/remotes/']))
    .split('\n').map(line => line.split('\0'))
    .filter(([ref, target]) => (remote ? ref === `refs/remotes/${remote}/HEAD` :
      ref.endsWith('/HEAD')) && target?.startsWith(ref.slice(0, -4)))
    .map(([ref, target]) => `refs/heads/${target.slice(ref.length - 4)}`);
  return new Set(cached).size === 1 ? cached[0] : null;
}
const worktreeAttribute = /^(?:worktree |HEAD |branch |detached$|bare$|locked(?: |$)|prunable(?: |$))/u;
export async function listWorktrees(cwd) {
  let entries;
  try {
    entries = (await git(cwd, ['worktree', 'list', '--porcelain', '-z']))
      .split('\0\0').map(entry => entry.split('\0'));
  } catch (error) {
    // Git before 2.36 has no NUL framing. Its line framing is only ambiguous when a value contains a line break.
    if (error.code !== 'GIT' || !/unknown switch [`']z'/u.test(error.details?.cause ?? '')) throw error;
    entries = (await git(cwd, ['worktree', 'list', '--porcelain']))
      .split('\n\n').map(entry => entry.split('\n'));
    requireThat(entries.every(entry => entry[0].startsWith('worktree ') &&
      entry.every((line, index) => worktreeAttribute.test(line) && (index === 0 || !line.startsWith('worktree ')))),
    'GIT', 'This Git version cannot list worktree paths that contain line breaks unambiguously; use Git 2.36 or later');
  }
  return entries.filter(entry => entry[0]?.startsWith('worktree '));
}
export async function requireCompleteHistory(cwd, purpose, options = {}) {
  requireThat(await git(cwd, ['rev-parse', '--is-shallow-repository'], options) === 'false', 'EVIDENCE',
    `${purpose} needs the complete local Git history, but this is a shallow clone; run \`git fetch --unshallow\` and retry`);
}
export async function validateAutomaticWorktree(member, { defaultBranch, remote } = {}) {
  requireThat(!['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE']
    .some(name => process.env[name]), 'BINDING',
  'Automatic writing cannot redirect Git worktree or index state through the environment');
  const current = await checkoutIdentity(member.root, member.repositoryId, member.branch, true);
  requireThat(sameBinding(member, current), 'BINDING', 'Repository/worktree/branch changed; explicitly bind and resume before mutation');
  requireThat(current.linkedWorktree && current.head, 'BINDING',
    'Automatic writing requires a dedicated linked Git worktree on its own feature branch');
  requireThat(sameNativePath(path.dirname(current.gitDir), path.join(current.commonDir, 'worktrees')) &&
    (await lstat(path.join(current.root, '.git'))).isFile(), 'PATH',
  'Automatic writing requires a direct linked worktree Git directory and non-link .git file');
  const entries = await listWorktrees(current.root);
  const matching = entries.filter(entry => entry.includes(`branch ${current.branch}`));
  requireThat(matching.length === 1 &&
    sameNativePath(await canonicalPath(matching[0][0].slice('worktree '.length)), current.root),
  'BINDING', 'Automatic writing requires a feature branch checked out only in the bound worktree');
  const otherRoots = await Promise.all(entries
    .filter(entry => entry !== matching[0])
    .map(entry => canonicalPath(entry[0].slice('worktree '.length))));
  requireThat(!otherRoots.some(root => withinNativePath(root, current.root) ||
    withinNativePath(current.root, root)), 'BINDING',
  'Automatic writing requires a worktree outside all other checkouts of the repository');
  defaultBranch ||= await cachedDefaultBranch(current.root, remote);
  requireThat(current.branch !== defaultBranch, 'BINDING',
    'The repository default branch cannot be an automatic writing branch');
  return current;
}
export async function validateWorktreeBinding(member) {
  id(member.repositoryId, 'repository ID');
  const { root, commonDir } = await repositoryPaths(member.root);
  const branch = await git(root, ['symbolic-ref', '-q', 'HEAD'], { optional: true });
  requireThat(branch?.startsWith('refs/heads/'), 'BINDING',
    'Detached HEAD requires an explicitly selected branch/worktree');
  requireThat(sameBinding(member, { repositoryId: member.repositoryId, root, commonDir, branch }),
    'BINDING', 'Repository/worktree/branch changed; explicitly bind and resume before mutation');
}
export async function reviewMergeBase(member, revision, targetRef, verifiedTargetRevision) {
  const fullCommit = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u;
  const local = { localObjects: true };
  const why = message => `Candidate review base for ${member.repositoryId}: ${message}`;
  requireThat(fullCommit.test(revision), 'EVIDENCE', why('the exact candidate commit is required'));
  await requireCompleteHistory(member.root, `Candidate review of ${member.repositoryId}`, local);
  const targetRevision = await git(member.root,
    ['rev-parse', '--verify', '-q', '--end-of-options', `${targetRef}^{commit}`],
    { ...local, optional: true });
  requireThat(targetRevision && fullCommit.test(targetRevision), 'EVIDENCE',
    why(`the intended target has no local commit; fetch ${targetRef} from the selected remote and retry`));
  requireThat(verifiedTargetRevision === undefined || targetRevision === verifiedTargetRevision,
    'EVIDENCE', why('the local tracking commit does not match the verified target revision'));
  const baseRevision = await git(member.root, ['merge-base', '--all', targetRevision, revision],
    { ...local, optional: true }).catch(error => {
    if (error.code !== 'GIT') throw error;
    return null;
  });
  requireThat(baseRevision && fullCommit.test(baseRevision), 'EVIDENCE',
    why('no unique merge base is verifiable from the local commits'));
  return { targetRevision, baseRevision };
}
export async function publicationPaths(member, sourceRevision, targetRevision) {
  for (const [label, revision] of [['source', sourceRevision], ['target', targetRevision]]) {
    requireThat(typeof revision === 'string' && /^[a-f0-9]{40,64}$/u.test(revision), 'INPUT',
      `Early draft ${label} revision must be a full commit ID`);
    await git(member.root, ['cat-file', '-e', `${revision}^{commit}`]);
  }
  requireThat((await git(member.root, ['rev-parse', 'HEAD'])) === sourceRevision,
    'STALE', 'Early draft source revision is no longer the bound worktree HEAD');
  return (await git(member.root, ['diff', '--name-only', '-z', `${targetRevision}..${sourceRevision}`, '--']))
    .split('\0').filter(Boolean).sort();
}
export async function verifyPublicationBase(member, remote, baseRef, targetRevision,
  records, clock = Date, destination = {}) {
  requireThat(/^[A-Za-z0-9._-]+$/u.test(remote), 'INPUT', 'Early draft push needs a configured remote name');
  requireThat(typeof baseRef === 'string' && /^refs\/heads\/[A-Za-z0-9._/-]+$/u.test(baseRef) &&
    !baseRef.includes('..') && !baseRef.endsWith('/'),
    'INPUT', 'Early draft push needs the intended PR target branch');
  await git(member.root, ['check-ref-format', baseRef]);
  object(destination, ['actionClass', 'remoteRepositoryURL', 'configuredRemote']);
  const publicationClass = destination.actionClass ?? 'push';
  requireThat(['push', 'pr-create', 'pr-update'].includes(publicationClass),
    'INPUT', 'Early draft requires a push or PR publication action');
  let selectedURL;
  if (publicationClass === 'push') {
    const push = await selectedPushRemote(member, undefined, remote);
    requireThat(push.pushURLs.length === 1 &&
      (destination.remoteRepositoryURL === undefined ||
        push.pushURLs[0] === destination.remoteRepositoryURL), 'EVIDENCE',
    'Early draft requires the current selected push destination');
    selectedURL = push.pushURLs[0];
  } else {
    requireThat(typeof destination.remoteRepositoryURL === 'string', 'EVIDENCE',
      'Early draft PR requires an exact approved hosting URL');
    const { selectedPublicationRepositoryURL } =
      await import('./repository-observations.mjs');
    selectedURL = (await selectedPublicationRepositoryURL(member,
      destination.configuredRemote, destination.remoteRepositoryURL,
      remote)).remoteRepositoryURL;
  }
  requireThat(Array.isArray(records), 'EVIDENCE',
    'Early draft requires a trusted hosted branch observation');
  const observations = records.filter(record =>
    record.type === 'repository-observation' &&
    record.repositoryId === member.repositoryId &&
    record.localRepositoryPath === member.root &&
    record.remoteRepositoryURL === selectedURL)
    .sort((left, right) => right.observedAt.localeCompare(left.observedAt));
  const latest = observations[0];
  requireThat(latest && (observations.length === 1 ||
    observations[1].observedAt !== latest.observedAt ||
    digest(observations[1]) === digest(latest)), 'EVIDENCE',
  'Early draft has no unambiguous current hosted branch observation');
  requireThat(latest.verifiedBranch?.branchRef === baseRef &&
    latest.verifiedBranch.revision === targetRevision, 'EVIDENCE',
  'Early draft base branch and revision are not proven for the selected hosted destination');
  const age = clock.now() - Date.parse(latest.observedAt);
  requireThat(Number.isFinite(age) && age >= 0 && age <= 60_000, 'STALE',
    'Early draft hosted branch observation is older than 60 seconds or from the future');
  await git(member.root, ['cat-file', '-e', `${targetRevision}^{commit}`]);
  return latest.verifiedBranch.revision;
}
export async function contentSnapshot(member, relative) {
  const file = await safePath(member.root, relative);
  const bytes = await readBytes(file, LIMITS.artifact);
  return { repositoryId: member.repositoryId, path: relative, digest: digest(bytes), bytes };
}
export async function history(member, boundary = null) {
  const current = await validateBinding(member);
  if (!member.head && !current.head) return [];
  if (boundary) text(boundary, 'history boundary', 128);
  const range = boundary ? `${boundary}..HEAD` : 'HEAD';
  requireThat(!range.startsWith('-'), 'INPUT', 'Invalid revision');
  const output = await git(member.root, ['log', '--reverse', '--format=%H%x00%B%x00%x1e', range, '--']);
  return output.split('\x1e').map(row => row.trim()).filter(Boolean).map(row => {
    const [commit, message] = row.split('\0');
    return { repositoryId: member.repositoryId, commit, message };
  });
}
export async function commitMessage(member, commit) {
  requireThat(/^[a-f0-9]{40,64}$/u.test(commit), 'INPUT', 'Use a full Git commit ID');
  await git(member.root, ['merge-base', '--is-ancestor', commit, 'HEAD']);
  return git(member.root, ['show', '-s', '--format=%B', commit, '--']);
}
