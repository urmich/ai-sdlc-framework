import * as fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readTarGzip, sha256 } from '../packaging/standalone/archive.mjs';
import { emptyDirectory, options, releaseRepository } from './release-bundle.mjs';
import { githubRequest } from './publish-release.mjs';
import { verifyArchiveWithGh } from './release-retention.mjs';

const hash = value => /^[a-f0-9]{64}$/u.test(value ?? '');
const parts = version => version.split(/[+-]/u)[0].split('.').map(Number);
function precedes(left, right) {
  const [a, b] = [parts(left), parts(right)];
  const index = a.findIndex((part, position) => part !== b[position]);
  return index >= 0 && a[index] < b[index];
}

/**
 * Finds the version from which a release tests the update: the newest public stable release
 * before it. Its digests come from the test report that this repository's release workflow
 * signed at that time, so replacing files of an old release cannot change them.
 */
export async function findPreviousRelease({ version, repository, directory, api = githubRequest,
  verifyArchive = verifyArchiveWithGh }) {
  releaseRepository(repository);
  const prefix = `/repos/${repository}/releases`;
  const releases = [];
  for (let page = 1; ; page++) {
    const { value } = await api(`${prefix}?per_page=100&page=${page}`);
    if (!Array.isArray(value)) throw new Error('The public releases are unavailable');
    releases.push(...value);
    if (value.length < 100) break;
  }
  const release = releases.filter(item => !item.draft && !item.prerelease &&
    /^v\d+\.\d+\.\d+$/u.test(item.tag_name) && precedes(item.tag_name.slice(1), version))
    .reduce((newest, item) => !newest || precedes(newest.tag_name.slice(1), item.tag_name.slice(1)) ? item : newest, null);
  if (!release) throw new Error(`No public release precedes ${version}, so its update cannot be tested`);
  const previous = release.tag_name.slice(1);

  await emptyDirectory(directory);
  const download = async (name, expectedSha256) => {
    const asset = release.assets.find(item => item.name === name);
    const bytes = asset && (await api(`${prefix}/assets/${asset.id}`, { binary: true })).value;
    if (!bytes || expectedSha256 && sha256(bytes) !== expectedSha256) {
      throw new Error(`Release ${previous} has no unchanged file ${name}`);
    }
    await fs.writeFile(path.join(directory, name), bytes, { flag: 'wx' });
    return bytes;
  };
  // Each signed report has a record that names the report, its signature and the source commit.
  // The record itself is not trusted. A wrong one only makes the signature check below fail.
  let signed;
  for (const { name } of release.assets.filter(item => /^release-trust-[A-Za-z0-9_-]+\.json$/u.test(item.name))) {
    const record = JSON.parse(await download(name));
    if (/^release-prepublication-[A-Za-z0-9_-]+\.tar\.gz$/u.test(record.subject?.filename ?? '')) signed = record;
  }
  if (!signed || !hash(signed.subject.sha256) || !hash(signed.attestation?.sha256) ||
      !/^release-attestation-[A-Za-z0-9_-]+\.jsonl$/u.test(signed.attestation.filename ?? '')) {
    throw new Error(`Release ${previous} has no signed test report`);
  }
  const report = await download(signed.subject.filename, signed.subject.sha256);
  await download(signed.attestation.filename, signed.attestation.sha256);
  await verifyArchive({ archive: path.join(directory, signed.subject.filename),
    attestationBundle: path.join(directory, signed.attestation.filename),
    expectedArchiveSha256: signed.subject.sha256, expectedSourceCommit: signed.sourceCommit });

  const context = JSON.parse(readTarGzip(report).find(entry => entry.path === 'context.json')?.data ?? 'null');
  const identity = context?.identity;
  if (identity?.version !== previous || identity.sourceCommit !== signed.sourceCommit ||
      context.releaseRepository !== repository || !hash(identity.descriptorSha256) || !hash(identity.checksumsSha256)) {
    throw new Error(`The signed test report belongs to another release than ${previous}`);
  }
  return { version: previous, descriptorSha256: identity.descriptorSha256, checksumsSha256: identity.checksumsSha256 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const previous = await findPreviousRelease(options(process.argv.slice(2)));
  if (process.env.GITHUB_ENV) await fs.appendFile(process.env.GITHUB_ENV,
    `SUPPORTED_PREVIOUS_VERSION=${previous.version}\n` +
    `SUPPORTED_PREVIOUS_DESCRIPTOR_SHA256=${previous.descriptorSha256}\n` +
    `SUPPORTED_PREVIOUS_CHECKSUMS_SHA256=${previous.checksumsSha256}\n`);
  console.log(JSON.stringify(previous));
}
