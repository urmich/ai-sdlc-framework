import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { prepareDocReview as prepare } from '../src/doc-review.mjs';

const run = promisify(execFile);
const NEEDS_COMMIT = /^Commit .* first, then prepare|^The commit message (does not name finding|has only a title)/u;
const NOTES = Array.from({ length: 100 }, (_, index) => `Finding ${index + 1}: named by the fixture. Fix: made by the fixture.`).join('\n');

// A document is reviewed only after a commit that says what changed and why. Most tests are about something else,
// so this commits the documents when the review asks for it.
export async function commitDocuments(store, workItemId) {
  const { manifest, metadata } = await store.manifest(workItemId);
  for (const member of metadata.members) {
    const documents = manifest.artifacts.filter(item => item.path && ['requirements', 'test-plan', 'technical-design'].includes(item.role) &&
      (item.repositoryId ?? member.repositoryId) === member.repositoryId).map(item => item.path);
    if (!documents.length) continue;
    const git = (...args) => run('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.com', ...args], { cwd: member.root });
    await git('add', '-A', '--', ...documents);
    const open = (await git('diff', '--cached', '--name-only', '--', ...documents)).stdout.trim();
    await git('commit', '-q', '--no-verify', '--allow-empty', '-m', 'Change the documents', '-m', `The fixture needs these texts for its test.\n${NOTES}`,
      ...(open ? ['--only', '--', ...documents] : []));
  }
}

export async function prepareDocReview(store, input) {
  try {
    return await prepare(store, input);
  } catch (error) {
    if (!NEEDS_COMMIT.test(error?.message ?? '')) throw error;
    await commitDocuments(store, input.workItemId);
    return prepare(store, input);
  }
}
