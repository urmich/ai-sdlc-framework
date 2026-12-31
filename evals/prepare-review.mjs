// usage: node prepare-review.mjs <framework folder> <copilot|claude> <JSON file>
// Lets the framework in that folder write the task for the first review of one document, as an unattended session would get it.
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [framework, host, file] = process.argv.slice(2);
const { repository, worktree, home, request, name, text } = JSON.parse(fs.readFileSync(file, 'utf8'));
const source = module => import(pathToFileURL(path.join(framework, 'src', module)));
const [{ Store }, { handleHook }, { resume }, { registerArtifact }, { prepareDocReview }, { HOSTS }] = await Promise.all(
  ['store.mjs', 'hooks.mjs', 'recovery.mjs', 'artifacts.mjs', 'doc-review.mjs', 'hosts.mjs'].map(source));
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });

git(repository, 'worktree', 'add', '-q', '-b', 'feature/eval', worktree);
const store = await new Store(home, { host: HOSTS[host] }).ready();
const session = { sessionId: 'eval-review', workItemId: 'eval-review' };
await handleHook(store, 'sessionStart', { sessionId: session.sessionId, cwd: worktree, source: 'startup' }, { startup: { unattended: true } });
await handleHook(store, 'userPromptSubmitted', { sessionId: session.sessionId, cwd: worktree, prompt: request });
await store.init({ ...session, repositoryId: 'project', cwd: worktree });
await resume(store, { ...session, cwd: worktree });
fs.mkdirSync(path.dirname(path.join(worktree, name)), { recursive: true });
fs.writeFileSync(path.join(worktree, name), text);
await registerArtifact(store, { workItemId: session.workItemId, role: 'requirements', repositoryId: 'project', path: name });
git(worktree, 'add', '.');
git(worktree, 'commit', '-qm', 'Describe the requirements', '-m', 'These are the requirements as I understood the request. The technical design follows after their review.');
const { task } = await prepareDocReview(store, { ...session, scope: 'per-doc', role: 'requirements',
  reviewer: { agentType: 'code-review', rationale: 'It judges documents' } });
process.stdout.write(task);
