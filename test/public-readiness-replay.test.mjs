export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [
    {"coverage": "direct", "paths": ["scripts/native-validation.mjs"]}
  ]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import { digest } from '../src/core.mjs';
import { replayNativeEvidence, validateNativePreviousLifecycle } from '../scripts/native-validation.mjs';
import { nativeReplayCandidateFixture, nativeReplayFixture } from './native-evidence-fixture.mjs';

test('T-PRD074 archived native reconstruction uses original source and commands at an explicit as-of time without renewing current credit', async () => {
  const { candidate } = nativeReplayCandidateFixture();
  const { definition, data, context } = nativeReplayFixture({ candidate, asOf: '2026-10-18T10:01:00.000Z' });
  const original = structuredClone(data['execution.json']);
  const definitionDigest = digest(definition);
  const reportDigest = digest(data.texts['execution.json']);
  const verifyArchive = input => {
    assert.equal(input.definitionDigest, definitionDigest);
    assert.equal(input.reportDigest, reportDigest);
    return { verifierId: 'authenticated-original-archive-fixture', definitionDigest, reportDigest,
      context, sourceTime: original.observedAt, sourceSequence: original.sequence };
  };
  const input = { definition, data, candidate,
    asOf: '2026-10-18T10:10:00.000Z', verifyArchive };
  const restored = await replayNativeEvidence(input);
  assert.equal(restored.evaluation.status, 'Passed', JSON.stringify(restored.diagnostics));
  assert.equal(restored.historical, true);
  assert.equal(restored.currentCredit, 'NotRun');
  assert.equal(restored.evaluatedAsOf, input.asOf);
  const expired = await replayNativeEvidence({ ...input, asOf: '2026-10-20T10:10:00.000Z' });
  assert.equal(expired.evaluation.status, 'NotRun', 'The explicit clock does not waive the original 24-hour window');
  await assert.rejects(replayNativeEvidence({ ...input, verifyArchive: { verified: true, status: 'Passed' } }),
    { code: 'EVIDENCE' });
  await assert.rejects(replayNativeEvidence({ ...input, verifyArchive: () => null }), { code: 'EVIDENCE' });
  const changed = structuredClone(definition);
  changed.sourceFiles.find(source => source.file.endsWith('fixture-unplanned.unit.test.mjs')).contents +=
    '\ntest("unadopted extra assertion",()=>{});\n';
  await assert.rejects(replayNativeEvidence({ ...input, definition: changed }),
    error => ['EVIDENCE', 'INVENTORY'].includes(error.code));
  const changedData = structuredClone(data);
  changedData['required-units-command.json'].command = ['/controlled-fixture/node', 'scripts/test-runner.mjs', 'unit'];
  await assert.rejects(replayNativeEvidence({ ...input, data: changedData }), { code: 'EVIDENCE' });
  assert.deepEqual(data['execution.json'], original);
});

test('T-PRD074 archived scheduling reconstructs only its authenticated captured literal policy without current-credit fallback', async () => {
  const { candidate } = nativeReplayCandidateFixture();
  const currentSource = await fs.readFile(new URL('../scripts/test-scheduling.mjs', import.meta.url), 'utf8');
  const sourceV8 = currentSource.replace("  'public-readiness-native.test.mjs',\n", '')
    .replace("schemaVersion: 9, algorithm: 'source-bound-ready-root-v9'",
      "schemaVersion: 8, algorithm: 'source-bound-ready-root-v8'");
  const replayedSources = new Set();
  const source65 = currentSource.replace("  'public-readiness-pr-description.test.mjs',\n", '')
    .replace("  'public-readiness-native.test.mjs',\n", '')
    .replace("schemaVersion: 9, algorithm: 'source-bound-ready-root-v9'",
      "schemaVersion: 7, algorithm: 'source-bound-ready-root-v7'");
  const source64 = source65.replace("schemaVersion: 7, algorithm: 'source-bound-ready-root-v7'",
    "schemaVersion: 6, algorithm: 'source-bound-ready-root-v6'")
    .replace('; demand-first-ready-backfill', '');
  const source63 = ['github-provider-consumers.test.mjs', 'package.test.mjs', 'pr-facts-archive-recovery.test.mjs',
    'distribution-channels.test.mjs', 'test-runner.test.mjs'].reduce((contents, file) =>
    contents.replace(`  '${file}',\n`, ''), source64)
    .replace("schemaVersion: 6, algorithm: 'source-bound-ready-root-v6'",
      "schemaVersion: 5, algorithm: 'source-bound-ready-root-v5'");
  const previousSource = source63.replace("  'public-readiness-ci.test.mjs',\n", '')
    .replace("  'public-readiness-evidence.test.mjs',\n", '')
    .replace("schemaVersion: 5, algorithm: 'source-bound-ready-root-v5'",
      "schemaVersion: 4, algorithm: 'source-bound-ready-root-v4'");
  const middleSource = previousSource.replace("  'winget-launcher-native.test.mjs',\n", '')
    .replace("  'public-readiness-release-report.test.mjs',\n", '')
    .replace("schemaVersion: 4, algorithm: 'source-bound-ready-root-v4'",
      "schemaVersion: 3, algorithm: 'source-bound-ready-root-v3'");
  const legacySource = middleSource.replace("  'validation-catalog.test.mjs',\n", '')
    .replace("schemaVersion: 3, algorithm: 'source-bound-ready-root-v3'",
      "schemaVersion: 2, algorithm: 'source-bound-ready-root-v2'");
  for (const schedulingSource of [legacySource, middleSource, previousSource, source63, source64, source65, sourceV8, currentSource]) {
    const captured = nativeReplayFixture({ candidate,
      asOf: '2026-10-18T10:00:00.000Z', schedulingSource });
    const files = captured.definition.stages.find(stage=>stage.name==='regression').files;
    const retainedIndex = files.indexOf('test/github-retained-identity-acceptance.test.mjs');
    const catalogIndex = files.indexOf('test/validation-catalog.test.mjs');
    assert.ok(retainedIndex >= 0 && catalogIndex > retainedIndex);
    if (schedulingSource === legacySource) assert.ok(catalogIndex > retainedIndex + 1);
    else assert.equal(catalogIndex, retainedIndex + 1);
    const launcherIndex = files.indexOf('test/winget-launcher-native.test.mjs');
    const reportIndex = files.indexOf('test/public-readiness-release-report.test.mjs');
    assert.ok(launcherIndex >= 0 && reportIndex >= 0);
    if ([currentSource, sourceV8, source65, source64, source63, previousSource].includes(schedulingSource)) {
      assert.equal(launcherIndex, catalogIndex + 1);
      assert.equal(reportIndex, launcherIndex + 1);
    }
    const ciIndex = files.indexOf('test/public-readiness-ci.test.mjs');
    const evidenceIndex = files.indexOf('test/public-readiness-evidence.test.mjs');
    assert.ok(ciIndex >= 0 && evidenceIndex >= 0);
    if ([currentSource, sourceV8, source65, source64, source63].includes(schedulingSource)) {
      assert.equal(evidenceIndex, ciIndex + 1);
      assert.ok(ciIndex < retainedIndex && evidenceIndex < retainedIndex);
    } else {
      assert.ok(ciIndex > retainedIndex && evidenceIndex > retainedIndex);
    }
    const tailIndexes = ['github-provider-consumers.test.mjs', 'package.test.mjs',
      'pr-facts-archive-recovery.test.mjs', 'distribution-channels.test.mjs', 'test-runner.test.mjs']
      .map(file => files.indexOf(`test/${file}`));
    assert.ok(tailIndexes.every(index => index >= 0));
    if ([currentSource, sourceV8, source65, source64].includes(schedulingSource)) {
      assert.deepEqual(tailIndexes, tailIndexes.map((_, index) => evidenceIndex + index + 1));
      assert.equal(retainedIndex, tailIndexes.at(-1) + 1);
    }
    const definitionDigest = digest(captured.definition), reportDigest = digest(captured.data.texts['execution.json']);
    const verifyArchive = input => {
      assert.equal(input.definitionDigest, definitionDigest);
      assert.equal(input.reportDigest, reportDigest);
      return { verifierId: 'source-bound-scheduling-archive', definitionDigest, reportDigest,
        context: captured.context, sourceTime: captured.data['execution.json'].observedAt,
        sourceSequence: captured.data['execution.json'].sequence };
    };
    const input = { ...captured, candidate, asOf: '2026-10-18T10:10:00.000Z', verifyArchive };
    const restored = await replayNativeEvidence(input);
    assert.equal(restored.evaluation.status, 'Passed', JSON.stringify(restored.diagnostics));
    assert.equal(restored.currentCredit, 'NotRun');
    replayedSources.add(captured.definition.sourceFiles.find(source =>
      source.file === 'scripts/test-scheduling.mjs').contents);
    if (schedulingSource === sourceV8) {
      assert.equal(captured.data['unit.json'].groupExecution.policyDigest,
        'fed0e6652b9cad17576fdfb26e86369da226b82beb9a09fd100980460a02a80b');
    }
    const badSource = structuredClone(captured.definition);
    badSource.sourceFiles.find(source=>source.file==='scripts/test-scheduling.mjs').contents =
      currentSource.replace('maxWorkers: 32','maxWorkers: 31');
    await assert.rejects(replayNativeEvidence({ ...input, definition: badSource }), { code: 'EVIDENCE' });
    const badGroup = structuredClone(captured.data);
    badGroup['unit.json'].groupExecution.policyDigest = schedulingSource === legacySource ?
      '6274c99ad21f86dff3a67164c7f486bcb35cae3e9fcf67fb71deec2c72859c3f' :
      '0217489f1d88ac4649cee4e85b81777276297c70c140e4ab9346eef2770ee6db';
    await assert.rejects(replayNativeEvidence({ ...input, data: badGroup }), { code: 'EVIDENCE' });
    if (schedulingSource === currentSource) {
      const previousAdmission = structuredClone(captured.data);
      previousAdmission['unit.json'].groupExecution.policyDigest =
        'abc5f21ad9e5b998a0f0ce3341ced66f3784d7122e8d72d7cd5a6b67e9fb609a';
      await assert.rejects(replayNativeEvidence({ ...input, data: previousAdmission }), { code: 'EVIDENCE' });
      previousAdmission['unit.json'].groupExecution.policyDigest =
        '996e99fc1a5c05e4e92048ab18142395859e0f158fb25091d1d37479a0e6acfc';
      await assert.rejects(replayNativeEvidence({ ...input, data: previousAdmission }), { code: 'EVIDENCE' });
    }
    await assert.rejects(replayNativeEvidence({ ...input, verifyArchive: () => null }), { code: 'EVIDENCE' });
  }
  assert.ok(replayedSources.has(sourceV8), 'The exact v8 source must pass genuine archival SDK replay');
});

test('T-PRD079-WX native previous-current evidence requires both real-host shell outcomes and independently pinned original metadata', () => {
  const { candidate } = nativeReplayCandidateFixture();
  const fixture = nativeReplayFixture({ candidate, target: 'windows-x64', profile: 'r-pre',
    asOf: '2026-10-18T10:01:00.000Z' });
  const original = fixture.data['native-previous-current.json'];
  const expected = { candidate, target: 'windows-x64' };
  assert.equal(validateNativePreviousLifecycle(original, expected).status, 'Passed');
  for (const change of [
    value => { value.shells.pop(); },
    value => { value.shells[1].status = 'Failed'; },
    value => { value.previousIdentity.sourceCommit = 'f'.repeat(40); },
    value => { value.previousMetadata.checksums += 'tampered\n'; },
    value => { value.previousIdentity.version = value.currentIdentity.version; },
    value => { value.publicAcceptance = 'Passed'; },
  ]) {
    const report = structuredClone(original);
    change(report);
    assert.throws(() => validateNativePreviousLifecycle(report, expected), { code: 'EVIDENCE' });
  }
});
