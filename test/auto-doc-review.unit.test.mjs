export const validationDeclarations = {
  "schemaVersion": 1,
  "surfaces": [{"coverage": "direct", "paths": ["src/doc-review.mjs", "src/hooks.mjs", "src/recovery.mjs"]}],
  "plannedCases": [
    {"id": "T-220", "selectors": [{
      "name": "T-220 startup env-var parsing, sessionStart persistence and preservation",
      "parents": []
    }]},
    {"id": "T-221", "selectors": [{
      "name": "T-221 reviewer model, reasoning effort normalization and session-model fallback",
      "parents": []
    }]}
  ],
  "applicability": [{
    "names": [
      "T-220 startup env-var parsing, sessionStart persistence and preservation",
      "T-221 reviewer model, reasoning effort normalization and session-model fallback"
    ],
    "platforms": ["linux-x64", "windows-x64", "macos-arm64", "macos-x64"],
    "owner": "auto-doc-review",
    "reason": "PR-only unit roots for autonomous document review startup env parsing, session persistence, and reviewer dispatch fallback matrix.",
    "prerequisites": ["Node >=22", "Git"]
  }],
  "groups": [
    {"root": "T-220 startup env-var parsing, sessionStart persistence and preservation", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []},
    {"root": "T-221 reviewer model, reasoning effort normalization and session-model fallback", "dependsOn": [], "minimumSlots": 1, "exclusiveResources": []}
  ]
};
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile, rm, writeFile } from 'node:fs/promises';
import {
  AUTO_DOC_REVIEW_ENV,
  DOC_REVIEW_MODEL_ENV,
  DOC_REVIEW_REASONING_EFFORT_ENV,
  VALID_REASONING_EFFORTS,
  activeStartupGeneration,
  parseAutoDocReviewEnv,
  resolveDocReviewDispatch,
  prepareDocReview,
  finalizeDocReview,
  docReviewStatus,
  readObservedReviewVerdict,
  verifyDelegatedProvenance,
} from '../src/doc-review.mjs';
import { prepareDecision } from '../src/decisions.mjs';
import { handleHook } from '../src/hooks.mjs';
import { gate } from '../src/gate.mjs';
import { status, resume, acknowledgeContext } from '../src/recovery.mjs';
import { registerArtifact } from '../src/artifacts.mjs';
import { readJson, withLock, writeJson } from '../src/files.mjs';
import { LIMITS } from '../src/core.mjs';
import { fixture, artifact, cli } from './helpers.mjs';

const SAMPLE_REQ = '# Requirements\n\n## FR-01: Sample\n\n**Definition of Done**\n\n- AC-01.1: Sample outcome.\n';

test('T-220 startup env-var parsing, sessionStart persistence and preservation', async t => {
  // Truthy matrix
  for (const val of ['1', 'true', 'TRUE', 'Yes', 'on', '  On  ']) {
    const parsed = parseAutoDocReviewEnv({
      [AUTO_DOC_REVIEW_ENV]: val,
      [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'MAX',
    });
    assert.equal(parsed.enabled, true, `Expected truthy for ${JSON.stringify(val)}`);
    assert.equal(parsed.requestedModel, 'gpt-6.3-astra');
    assert.equal(parsed.modelState, 'valid');
    assert.equal(parsed.requestedReasoningEffort, 'max');
    assert.equal(parsed.effortState, 'valid');
  }

  // Disabled / falsy / empty / unrecognized matrix: ignores model/effort cleanly
  for (const val of [undefined, '', '   ', '0', 'false', 'FALSE', 'no', 'off', 'maybe', '2', 'enabled']) {
    const env = val === undefined ? {} : { [AUTO_DOC_REVIEW_ENV]: val };
    env[DOC_REVIEW_MODEL_ENV] = 'gpt-6.3-astra';
    env[DOC_REVIEW_REASONING_EFFORT_ENV] = 'max';
    const parsed = parseAutoDocReviewEnv(env);
    assert.equal(parsed.enabled, false, `Expected disabled for ${JSON.stringify(val)}`);
    assert.equal(parsed.requestedModel, null);
    assert.equal(parsed.modelState, 'omitted');
    assert.equal(parsed.requestedReasoningEffort, null);
    assert.equal(parsed.effortState, 'omitted');
  }

  // End-to-end sessionStart persistence, additionalContext, status --session, preCompact/resume preservation, and resume transitions
  const f = await fixture(t, { linkedWorktree: true });
  const reqPath = await artifact(f, 'requirements', SAMPLE_REQ);
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    path: reqPath,
  });

  // 1. Disabled interactive startup: leaves interactive startup behavior unchanged
  const disabledStart = await handleHook(f.store, 'sessionStart', {
    sessionId: 'session-interactive',
    cwd: f.repo,
    source: 'startup',
  }, { env: {} });
  assert.doesNotMatch(disabledStart.additionalContext, /Autonomous document review/u);
  const interactiveStatus = await status(f.store, f.workItemId, { sessionId: 'session-interactive' });
  assert.equal(interactiveStatus.autoDocReview?.enabled ?? false, false);
  assert.doesNotMatch(interactiveStatus.nextAction, /doc-review/iu);

  // Status without sessionId omits autoDocReview cleanly
  const noSessionStatus = await status(f.store, f.workItemId);
  assert.equal(noSessionStatus.autoDocReview, undefined);

  // 2. Enabled autonomous startup via host sessionStart
  const enabledStart = await handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId,
    cwd: f.repo,
    source: 'startup',
  }, {
    env: {
      [AUTO_DOC_REVIEW_ENV]: 'true',
      [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'max',
    },
  });
  assert.match(enabledStart.additionalContext, /Autonomous document review mode is active/u);
  assert.match(enabledStart.additionalContext, /gpt-6\.3-astra/u);
  assert.match(enabledStart.additionalContext, /own linked Git worktree and feature branch/u);

  const sessionAfterStart = await readJson(f.store.sessionPath(f.sessionId));
  assert.equal(sessionAfterStart.autoDocReview.generations.length, 1);
  const gen1 = sessionAfterStart.autoDocReview.generations[0];
  assert.equal(sessionAfterStart.autoDocReview.activeGenerationId, gen1.generationId);
  assert.equal(gen1.enabled, true);
  assert.equal(gen1.requestedModel, 'gpt-6.3-astra');
  assert.equal(gen1.requestedReasoningEffort, 'max');
  assert.equal(gen1.resolvedDispatch.modelConfirmed, false);

  // 3. Status reports active config and mode-aware nextAction even when process.env has no SDLC_AUTO_DOC_REVIEW
  const autoStatus = await status(f.store, f.workItemId, { sessionId: f.sessionId });
  assert.equal(autoStatus.autoDocReview.enabled, true);
  assert.equal(autoStatus.autoDocReview.generationId, gen1.generationId);
  assert.equal(autoStatus.autoDocReview.requestedModel, 'gpt-6.3-astra');
  assert.match(autoStatus.nextAction, /doc-review/iu);

  // 4. Preserved across preCompact and sdlc resume within LIMITS.context (1536 bytes)
  await handleHook(f.store, 'preCompact', { sessionId: f.sessionId, cwd: f.repo });
  const resumed = await resume(f.store, { workItemId: f.workItemId, sessionId: f.sessionId, cwd: f.repo });
  const serialized = `${JSON.stringify(resumed)}\n`;
  assert.ok(Buffer.byteLength(serialized, 'utf8') <= LIMITS.context,
    `resume exceeded LIMITS.context: ${Buffer.byteLength(serialized, 'utf8')} > ${LIMITS.context}`);
  assert.equal(resumed.autoDocReview.enabled, true);
  assert.equal(resumed.autoDocReview.effectiveReasoningEffort, 'max');
  assert.equal(resumed.autoDocReview.generationId, gen1.generationId);
  await acknowledgeContext(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    cwd: f.repo,
    token: resumed.orientationToken,
  });

  // 5. Subsequent host sessionStart (source: 'resume') changes model/effort, retaining gen1 immutably
  await handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId,
    cwd: f.repo,
    source: 'resume',
  }, {
    env: {
      [AUTO_DOC_REVIEW_ENV]: '1',
      [DOC_REVIEW_MODEL_ENV]: 'gemini-4-neon',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'high',
    },
  });
  const sessionAfterModelChange = await readJson(f.store.sessionPath(f.sessionId));
  assert.equal(sessionAfterModelChange.autoDocReview.generations.length, 2);
  assert.deepEqual(sessionAfterModelChange.autoDocReview.generations[0], gen1);
  const gen2 = sessionAfterModelChange.autoDocReview.generations[1];
  assert.equal(sessionAfterModelChange.autoDocReview.activeGenerationId, gen2.generationId);
  assert.equal(gen2.source, 'resume');
  assert.equal(gen2.requestedModel, 'gemini-4-neon');
  assert.equal(gen2.requestedReasoningEffort, 'high');

  // 6. Subsequent host sessionStart (source: 'resume') disables autonomous mode, retaining prior generations
  const disabledResume = await handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId,
    cwd: f.repo,
    source: 'resume',
  }, { env: { [AUTO_DOC_REVIEW_ENV]: '0' } });
  assert.doesNotMatch(disabledResume.additionalContext, /Autonomous document review/u);
  const sessionAfterDisable = await readJson(f.store.sessionPath(f.sessionId));
  assert.equal(sessionAfterDisable.autoDocReview.generations.length, 3);
  assert.deepEqual(sessionAfterDisable.autoDocReview.generations[0], gen1);
  assert.deepEqual(sessionAfterDisable.autoDocReview.generations[1], gen2);
  const gen3 = sessionAfterDisable.autoDocReview.generations[2];
  assert.equal(sessionAfterDisable.autoDocReview.activeGenerationId, gen3.generationId);
  assert.equal(gen3.source, 'resume');
  assert.equal(gen3.enabled, false);

  // Separate interactive session remains isolated
  const isolatedSession = await readJson(f.store.sessionPath('session-interactive'));
  assert.equal(isolatedSession.autoDocReview.generations.length, 1);
  assert.equal(isolatedSession.autoDocReview.generations[0].enabled, false);

  // 7. Uncredited sessionStart suspends an enabled autonomous session without discarding historical generations (H1)
  await handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId, cwd: f.repo, source: 'resume',
  }, { env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra' } });
  const fixtureClock = f.store.clock;
  f.store.clock = Date;
  try {
    const sessionFile = f.store.sessionPath(f.sessionId);
    await withLock(`${sessionFile}.lock`, async () => {
      await assert.rejects(() => handleHook(f.store, 'sessionStart', {
        sessionId: f.sessionId, cwd: f.repo, source: 'resume',
      }, { env: { [AUTO_DOC_REVIEW_ENV]: '0' } }), { code: 'LOCK_BUSY' });
      assert.equal(activeStartupGeneration(await readJson(sessionFile)).enabled, true);
      const suspended = await status(f.store, f.workItemId, { sessionId: f.sessionId });
      assert.equal(suspended.autoDocReview, null);
      await assert.rejects(() => prepareDocReview(f.store, {
        workItemId: f.workItemId, sessionId: f.sessionId, scope: 'per-doc', role: 'requirements',
      }), { code: 'PROVENANCE' });
    });
    await handleHook(f.store, 'sessionStart', {
      sessionId: f.sessionId, cwd: f.repo, source: 'resume',
    }, { env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra' } });
    await withLock(`${f.store.sessionPath(f.sessionId)}.startup.lock`, async () => {
      await assert.rejects(() => handleHook(f.store, 'sessionStart', {
        sessionId: f.sessionId, cwd: f.repo, source: 'resume',
      }, { env: { [AUTO_DOC_REVIEW_ENV]: '0' } }), { code: 'LOCK_BUSY' });
      assert.equal(activeStartupGeneration(await readJson(f.store.sessionPath(f.sessionId))), null);
    });
    // Copilot runs both startup hooks together. A session file that stays busy for
    // a while, as on a slow disk, must cost neither unattended mode nor the prompt.
    let release;
    const busy = new Promise(resolve => { release = resolve; });
    const held = withLock(`${sessionFile}.lock`, () => busy);
    const startup = Promise.all([
      handleHook(f.store, 'sessionStart', { sessionId: f.sessionId, cwd: f.repo, source: 'new' },
        { env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra' } }),
      handleHook(f.store, 'userPromptSubmitted', { sessionId: f.sessionId, cwd: f.repo, prompt: 'Start under load.' }),
    ]);
    const before = (await readJson(sessionFile)).lastReceiptId;
    setTimeout(release, 700);
    const [{ additionalContext }] = await startup;
    await held;
    assert.match(additionalContext, /Autonomous document review mode is active/u);
    assert.notEqual((await readJson(sessionFile)).lastReceiptId, before);
  } finally {
    f.store.clock = fixtureClock;
  }
  await handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId, cwd: f.repo, source: 'resume',
  }, { env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra' } });
  const beforeSuspend = await readJson(f.store.sessionPath(f.sessionId));
  assert.equal(beforeSuspend.autoDocReview.suspended, false);
  const gensBeforeSuspend = beforeSuspend.autoDocReview.generations.length;
  await gate(f.store, {
    sessionId: f.sessionId,
    cwd: f.repo,
    toolName: 'bash',
    toolArgs: { command: 'sdlc hook sessionStart' },
  });
  await handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId, cwd: f.repo, source: 'resume',
  }, { env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra' } });
  const afterSuspend = await readJson(f.store.sessionPath(f.sessionId));
  assert.equal(afterSuspend.autoDocReview.suspended, true);
  assert.equal(afterSuspend.autoDocReview.generations.length, gensBeforeSuspend);
  // Complete the unmanaged shell tool so a subsequent genuine host sessionStart is credited and clears suspension
  await handleHook(f.store, 'postToolUse', {
    sessionId: f.sessionId,
    cwd: f.repo,
    toolName: 'bash',
    toolArgs: { command: 'sdlc hook sessionStart' },
  });
  await handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId, cwd: f.repo, source: 'resume',
  }, { env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra' } });
  const afterRestore = await readJson(f.store.sessionPath(f.sessionId));
  assert.equal(afterRestore.autoDocReview.suspended, false);

  // 8. SDLC_DOC_REVIEW_MODEL=session-default normalizes to omitted (M15)
  const sentinelParsed = parseAutoDocReviewEnv({
    [AUTO_DOC_REVIEW_ENV]: '1',
    [DOC_REVIEW_MODEL_ENV]: 'Session-Default',
  });
  assert.equal(sentinelParsed.modelState, 'omitted');
  assert.equal(sentinelParsed.requestedModel, null);
});

test('T-221 reviewer model, reasoning effort normalization and session-model fallback', async t => {
  // Verify all valid reasoning efforts (none..max, case-insensitive)
  for (const effort of VALID_REASONING_EFFORTS) {
    const parsed = parseAutoDocReviewEnv({
      [AUTO_DOC_REVIEW_ENV]: '1',
      [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: effort.toUpperCase(),
    });
    assert.equal(parsed.effortState, 'valid');
    assert.equal(parsed.requestedReasoningEffort, effort);
    const dispatch = resolveDocReviewDispatch(parsed, { parentSessionModel: 'gemini-4-neon' });
    assert.equal(dispatch.dispatchModel, 'gpt-6.3-astra');
    assert.equal(dispatch.dispatchReasoningEffort, effort);
    assert.equal(dispatch.effectiveModel, 'gpt-6.3-astra');
    assert.equal(dispatch.effectiveReasoningEffort, effort);
    assert.equal(dispatch.modelConfirmed, true);
    assert.equal(dispatch.fallbackUsed, false);
    assert.equal(dispatch.fallbackReason, null);
  }

  // Complete 3x3 fallback matrix
  // 1. (valid model, omitted effort) -> (requestedModel, session-default)
  const validModelOmittedEffort = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({ [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra' }),
    { parentSessionModel: 'gemini-4-neon' },
  );
  assert.equal(validModelOmittedEffort.dispatchModel, 'gpt-6.3-astra');
  assert.equal(validModelOmittedEffort.dispatchReasoningEffort, null);
  assert.equal(validModelOmittedEffort.effectiveModel, 'gpt-6.3-astra');
  assert.equal(validModelOmittedEffort.effectiveReasoningEffort, 'session-default');
  assert.equal(validModelOmittedEffort.fallbackUsed, false);

  // 2. (omitted model, valid effort) -> effort-only override without forcing model override
  const omittedModelValidEffort = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({ [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_REASONING_EFFORT_ENV]: 'high' }),
    { parentSessionModel: 'gemini-4-neon' },
  );
  assert.equal(omittedModelValidEffort.dispatchModel, null);
  assert.equal(omittedModelValidEffort.dispatchReasoningEffort, 'high');
  assert.equal(omittedModelValidEffort.effectiveModel, 'session-default');
  assert.equal(omittedModelValidEffort.effectiveReasoningEffort, 'high');
  assert.equal(omittedModelValidEffort.modelConfirmed, false);
  assert.equal(omittedModelValidEffort.fallbackUsed, false);

  // 2b. (omitted model, valid effort) with effortUnsupported at runtime -> fallback to (parentSessionModel, session-default)
  const omittedModelEffortUnsupported = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({ [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_REASONING_EFFORT_ENV]: 'max' }),
    { parentSessionModel: 'gemini-4-neon', effortUnsupported: true },
  );
  assert.equal(omittedModelEffortUnsupported.dispatchModel, 'gemini-4-neon');
  assert.equal(omittedModelEffortUnsupported.dispatchReasoningEffort, null);
  assert.equal(omittedModelEffortUnsupported.effectiveModel, 'gemini-4-neon');
  assert.equal(omittedModelEffortUnsupported.effectiveReasoningEffort, 'session-default');
  assert.equal(omittedModelEffortUnsupported.fallbackUsed, true);
  assert.equal(omittedModelEffortUnsupported.fallbackCategory, 'effort-unavailable');
  assert.match(omittedModelEffortUnsupported.fallbackReason, /unsupported at runtime/u);

  // 2c. (valid model, valid effort) with effortUnsupported and parent === requested -> effort-unavailable category
  const validModelEffortUnsupported = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({
      [AUTO_DOC_REVIEW_ENV]: '1',
      [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'max',
    }),
    { parentSessionModel: 'gpt-6.3-astra', effortUnsupported: true },
  );
  assert.equal(validModelEffortUnsupported.fallbackUsed, true);
  assert.equal(validModelEffortUnsupported.fallbackCategory, 'effort-unavailable');
  assert.equal(validModelEffortUnsupported.effectiveModel, 'gpt-6.3-astra');
  assert.equal(validModelEffortUnsupported.effectiveReasoningEffort, 'session-default');

  // Unsafe credential-shaped invalid model is redacted before persistence
  const unsafeModelParsed = parseAutoDocReviewEnv({
    [AUTO_DOC_REVIEW_ENV]: '1',
    [DOC_REVIEW_MODEL_ENV]: 'ghp_' + 'A'.repeat(36),
  });
  assert.equal(unsafeModelParsed.modelState, 'invalid');
  assert.match(unsafeModelParsed.requestedModel, /^redacted:\[sha256:[a-f0-9]{12}\]$/u);
  assert.ok(!unsafeModelParsed.requestedModel.includes('ghp_'));

  // 3. (omitted model, omitted effort) -> (session-default, session-default), modelConfirmed false when parent unknown
  const bothOmittedUnknownParent = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({ [AUTO_DOC_REVIEW_ENV]: '1' }),
    {},
  );
  assert.equal(bothOmittedUnknownParent.dispatchModel, null);
  assert.equal(bothOmittedUnknownParent.dispatchReasoningEffort, null);
  assert.equal(bothOmittedUnknownParent.effectiveModel, 'session-default');
  assert.equal(bothOmittedUnknownParent.effectiveReasoningEffort, 'session-default');
  assert.equal(bothOmittedUnknownParent.modelConfirmed, false);
  assert.equal(bothOmittedUnknownParent.fallbackUsed, false);

  // 4. (omitted model, invalid effort) -> fallback
  const omittedModelInvalidEffort = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({ [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_REASONING_EFFORT_ENV]: 'ultra-turbo' }),
    { parentSessionModel: 'gemini-4-neon' },
  );
  assert.equal(omittedModelInvalidEffort.dispatchModel, 'gemini-4-neon');
  assert.equal(omittedModelInvalidEffort.dispatchReasoningEffort, null);
  assert.equal(omittedModelInvalidEffort.effectiveModel, 'gemini-4-neon');
  assert.equal(omittedModelInvalidEffort.effectiveReasoningEffort, 'session-default');
  assert.equal(omittedModelInvalidEffort.fallbackUsed, true);
  assert.match(omittedModelInvalidEffort.fallbackReason, /SDLC_DOC_REVIEW_REASONING_EFFORT/u);

  // 5. (invalid model, valid effort) -> fallback to (parentSessionModel, session-default)
  const invalidModelValidEffort = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({
      [AUTO_DOC_REVIEW_ENV]: '1',
      [DOC_REVIEW_MODEL_ENV]: 'bad model with spaces!',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'high',
    }),
    { parentSessionModel: 'gemini-4-neon' },
  );
  assert.equal(invalidModelValidEffort.dispatchModel, 'gemini-4-neon');
  assert.equal(invalidModelValidEffort.dispatchReasoningEffort, null);
  assert.equal(invalidModelValidEffort.effectiveModel, 'gemini-4-neon');
  assert.equal(invalidModelValidEffort.effectiveReasoningEffort, 'session-default');
  assert.equal(invalidModelValidEffort.fallbackUsed, true);
  assert.match(invalidModelValidEffort.fallbackReason, /SDLC_DOC_REVIEW_MODEL/u);

  // 6. (valid model, invalid effort) -> fallback
  const validModelInvalidEffort = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({
      [AUTO_DOC_REVIEW_ENV]: '1',
      [DOC_REVIEW_MODEL_ENV]: 'gpt-6.3-astra',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'bogus',
    }),
    { parentSessionModel: 'gemini-4-neon' },
  );
  assert.equal(validModelInvalidEffort.dispatchModel, 'gemini-4-neon');
  assert.equal(validModelInvalidEffort.dispatchReasoningEffort, null);
  assert.equal(validModelInvalidEffort.effectiveModel, 'gemini-4-neon');
  assert.equal(validModelInvalidEffort.effectiveReasoningEffort, 'session-default');
  assert.equal(validModelInvalidEffort.fallbackUsed, true);

  // 6b. Oversized invalid model/effort values (4096 chars) are bounded so fallback review always fits the record budget (M11)
  const oversizedParsed = parseAutoDocReviewEnv({
    [AUTO_DOC_REVIEW_ENV]: '1',
    [DOC_REVIEW_MODEL_ENV]: 'bad model '.repeat(450),
    [DOC_REVIEW_REASONING_EFFORT_ENV]: 'x'.repeat(4096),
  });
  assert.equal(oversizedParsed.modelState, 'invalid');
  assert.equal(oversizedParsed.effortState, 'invalid');
  assert.ok(oversizedParsed.requestedModel.length <= 128);
  assert.ok(oversizedParsed.requestedReasoningEffort.length <= 128);
  assert.match(oversizedParsed.requestedReasoningEffort, /\[sha256:[a-f0-9]{12}\]$/u);

  // 7. (valid model unavailable at runtime, valid effort) -> explicit parent model fallback
  const runtimeUnavailable = resolveDocReviewDispatch(
    parseAutoDocReviewEnv({
      [AUTO_DOC_REVIEW_ENV]: '1',
      [DOC_REVIEW_MODEL_ENV]: 'nonexistent-model-99',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'max',
    }),
    { parentSessionModel: 'gemini-4-neon', modelUnavailable: true },
  );
  assert.equal(runtimeUnavailable.dispatchModel, 'gemini-4-neon');
  assert.equal(runtimeUnavailable.dispatchReasoningEffort, null);
  assert.equal(runtimeUnavailable.effectiveModel, 'gemini-4-neon');
  assert.equal(runtimeUnavailable.modelConfirmed, true);
  assert.equal(runtimeUnavailable.fallbackUsed, true);
  assert.match(runtimeUnavailable.fallbackReason, /unavailable at runtime/u);

  // 8. End-to-end persistence of requested vs effective model/effort, rejection of claiming invalid model, and Blocked recording
  const f = await fixture(t, { linkedWorktree: true });
  const reqPath = await artifact(f, 'requirements', SAMPLE_REQ);
  await registerArtifact(f.store, {
    workItemId: f.workItemId,
    role: 'requirements',
    repositoryId: 'primary',
    path: reqPath,
  });
  await handleHook(f.store, 'sessionStart', {
    sessionId: f.sessionId,
    cwd: f.repo,
    source: 'startup',
  }, {
    env: {
      [AUTO_DOC_REVIEW_ENV]: '1',
      [DOC_REVIEW_MODEL_ENV]: 'bad model!',
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'bogus-effort',
    },
  });
  await resume(f.store, { workItemId: f.workItemId, sessionId: f.sessionId, cwd: f.repo });

  const prepared = await prepareDocReview(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    scope: 'per-doc',
    role: 'requirements',
    parentSessionModel: 'gemini-4-neon',
  });
  assert.equal(prepared.dispatchPlan.dispatchModel, 'gemini-4-neon');
  assert.equal(prepared.dispatchPlan.fallbackUsed, true);

  // Cannot falsely claim the invalid requested model ran
  await assert.rejects(() => finalizeDocReview(f.store, {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    attemptId: prepared.attemptId,
    status: 'Passed',
    findingsCount: 0,
    summary: 'Falsified model claim',
    effectiveModel: 'bad model!',
    effectiveReasoningEffort: 'session-default',
    modelConfirmed: true,
    fallbackUsed: true,
    fallbackReason: 'invalid SDLC_DOC_REVIEW_MODEL',
  }), /cannot claim an invalid requested model/u);

  const blockedInput = {
    workItemId: f.workItemId,
    sessionId: f.sessionId,
    attemptId: prepared.attemptId,
    status: 'Blocked',
    findingsCount: 0,
    summary: 'Fallback reviewer execution was not confirmed',
    effectiveModel: 'session-default',
    effectiveReasoningEffort: 'session-default',
    modelConfirmed: false,
    fallbackUsed: true,
    fallbackReason: prepared.dispatchPlan.fallbackReason,
  };
  const finalizeViaCli = input => cli(f, ['doc-review', 'finalize', '--input-json', JSON.stringify(input)]);
  const rejected = await finalizeViaCli({ ...blockedInput, effectiveModel: 'gemini-4-neon', modelConfirmed: true });
  assert.equal(rejected.json.error?.code, 'PROVENANCE', rejected.stdout);
  const recorded = await finalizeViaCli(blockedInput);
  assert.equal(recorded.code, 0, recorded.stderr || recorded.stdout);
  const blocked = recorded.json;
  assert.equal(blocked.status, 'Blocked');
  assert.equal(blocked.requestedModel, 'bad model!');
  assert.equal(blocked.effectiveModel, 'session-default');
  assert.equal(blocked.effectiveReasoningEffort, 'session-default');
  assert.equal(blocked.modelConfirmed, false);
  assert.equal(blocked.fallbackUsed, true);

  const parentModel = 'fixture-session-model';
  const hostDefaultModel = 'fixture-subagent-default';
  const context = { sessionId: f.sessionId, cwd: f.repo };
  const actor = { workItemId: f.workItemId, sessionId: f.sessionId };
  const dispatch = { ...context, toolName: 'task' };
  const reviewer = { agentType: 'code-review', rationale: 'Independent fixture specification review' };
  const prepareReview = (parentSessionModel = parentModel) => prepareDocReview(f.store, { ...actor, scope: 'per-doc',
    role: 'requirements', parentSessionModel, reviewer });
  const cleanVerdict = { verdict: 'Passed', findingsCount: 0, findings: [] };
  const completeWithFakeHost = async (toolArgs, { reportModel }) => {
    const selectedModel = toolArgs.model ?? hostDefaultModel;
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs,
      toolResult: { status: 'completed', ...(reportModel ? { model: selectedModel } : {}),
        textResultForLlm: JSON.stringify({ ...cleanVerdict, model: 'reviewer-authored-claim' }) } });
    return selectedModel;
  };

  const invalidModel = 'bad model!';
  await handleHook(f.store, 'sessionStart', { ...context, source: 'resume' }, {
    env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: invalidModel },
  });
  await resume(f.store, { ...actor, cwd: f.repo });
  const omittedEffort = await prepareReview();
  const { dispatchModel, dispatchReasoningEffort, fallbackReason, prompt } = omittedEffort.dispatchPlan;
  assert.equal(dispatchReasoningEffort, null);
  assert.equal(fallbackReason, 'invalid SDLC_DOC_REVIEW_MODEL');
  assert.equal(await completeWithFakeHost({ agent_type: reviewer.agentType, prompt,
    ...(dispatchModel ? { model: dispatchModel } : {}) }, { reportModel: true }), parentModel);
  const confirmed = await finalizeDocReview(f.store, { ...actor, attemptId: omittedEffort.attemptId,
    status: 'Passed', findingsCount: 0, summary: 'No blocking fixture findings',
    effectiveModel: parentModel, effectiveReasoningEffort: 'session-default', modelConfirmed: true,
    fallbackUsed: true, fallbackCategory: 'invalid-config', fallbackReason }, { requireObservedVerdict: true });
  assert.equal(confirmed.observedReview, true);
  assert.equal(confirmed.requestedModel, invalidModel);
  assert.equal(confirmed.requestedReasoningEffort, null);
  assert.equal(confirmed.fallbackReason, 'invalid SDLC_DOC_REVIEW_MODEL');

  await handleHook(f.store, 'sessionStart', { ...context, source: 'resume' }, {
    env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: parentModel,
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'max' },
  });
  await resume(f.store, { ...actor, cwd: f.repo });
  const sameModel = await prepareReview();
  const toolArgs = { agent_type: reviewer.agentType, prompt: sameModel.dispatchPlan.prompt };
  const originalArgs = { ...toolArgs, model: parentModel, reasoning_effort: 'max' };
  const fail = (args, error) => handleHook(f.store, 'postToolUseFailure', {
    ...dispatch, toolArgs: args, error,
  });
  const attemptRecord = () => readJson(f.store.recordPath(f.workItemId, sameModel.attemptId));
  const rejection = `Unsupported model ${parentModel}`;
  assert.equal(sameModel.dispatchPlan.dispatchModel, parentModel);
  for (const [overrides, error] of [
    [{ model: 'other-model' }, 'Unsupported model other-model'],
    [{ reasoning_effort: 'high' }, 'Unsupported reasoning effort high'],
    [{ agent_type: 'explore' }, rejection],
  ]) {
    assert.equal((await fail({ ...originalArgs, ...overrides }, error)).additionalContext, undefined);
    assert.equal((await attemptRecord()).state, 'prepared');
    assert.equal((await attemptRecord()).fallbackDispatched, undefined);
  }
  await handleHook(f.store, 'postToolUse', { ...dispatch,
    toolArgs: { ...originalArgs, model: 'other-model', mode: 'background' },
    toolResult: { agentId: 'wrong-model-review', status: 'running' },
  });
  const backgroundFailure = await handleHook(f.store, 'postToolUse', { ...context, toolName: 'read_agent',
    toolArgs: { agent_id: 'wrong-model-review' },
    toolResult: { status: 'failed', agentId: 'wrong-model-review', message: 'Unsupported model other-model' },
  });
  assert.equal(backgroundFailure.additionalContext, undefined);
  assert.equal((await attemptRecord()).fallbackDispatched, undefined);
  await f.store.beginRecovery(f.workItemId);
  assert.equal((await fail({ ...originalArgs, model: 'other-model' },
    'Unsupported model other-model')).additionalContext, undefined);
  const queue = path.join(f.store.workPath(f.workItemId), 'doc-reviews', 'pending-failures.json');
  assert.equal(await readJson(queue, { optional: true }), null);
  await writeJson(queue, { schemaVersion: 1, revision: 0, failures: [{
    id: 'legacy-unbound-failure', sessionId: f.sessionId, attemptId: sameModel.attemptId,
    rejectionCategory: 'model-unavailable', reason: 'Unsupported reviewer model',
  }] });
  await resume(f.store, { ...actor, cwd: f.repo });
  assert.deepEqual((await readJson(queue)).failures, []);
  assert.equal((await attemptRecord()).state, 'prepared');
  assert.equal((await attemptRecord()).fallbackDispatched, undefined);

  const unavailable = await fail(originalArgs, rejection);
  assert.match(unavailable.additionalContext, /model-unavailable.*no model override, no reasoning_effort override/u);
  assert.equal((await fail(originalArgs, rejection)).additionalContext, undefined);
  assert.equal((await attemptRecord()).state, 'prepared');
  assert.equal(await completeWithFakeHost(toolArgs, { reportModel: false }), hostDefaultModel);
  const inherited = await finalizeDocReview(f.store, { ...actor, attemptId: sameModel.attemptId,
    status: 'Passed', findingsCount: 0, summary: 'No blocking findings after a single fallback',
    effectiveModel: 'session-default',
    effectiveReasoningEffort: 'session-default', modelConfirmed: false,
    fallbackUsed: true, fallbackCategory: 'model-unavailable', fallbackReason: 'Requested model was rejected' },
  { requireObservedVerdict: true });
  assert.equal(inherited.status, 'Passed');
  assert.equal(inherited.observedReview, true);
  assert.equal(inherited.requestedModel, parentModel);
  assert.equal(inherited.effectiveModel, 'session-default');
  assert.equal(inherited.modelConfirmed, false);

  const retryWithoutRejectedModel = async () => {
    const prep = await prepareReview();
    const args = { ...toolArgs, prompt: prep.dispatchPlan.prompt };
    assert.match((await fail({ ...args, model: parentModel, reasoning_effort: 'max' }, rejection)).additionalContext,
      /model-unavailable.*no model override, no reasoning_effort override/u);
    return { prep, args };
  };
  const reported = await retryWithoutRejectedModel();
  assert.equal(await completeWithFakeHost(reported.args, { reportModel: true }), hostDefaultModel);
  const reportedVerdict = { ...actor, attemptId: reported.prep.attemptId,
    status: 'Passed', findingsCount: 0, summary: 'No blocking fixture findings',
    effectiveModel: hostDefaultModel, effectiveReasoningEffort: 'session-default', modelConfirmed: true,
    fallbackUsed: true, fallbackCategory: 'model-unavailable', fallbackReason: rejection };
  const hostConfirmed = await finalizeDocReview(f.store, reportedVerdict, { requireObservedVerdict: true });
  assert.equal(hostConfirmed.effectiveModel, hostDefaultModel);
  assert.equal(hostConfirmed.modelConfirmed, true);
  assert.equal(hostConfirmed.requestedModel, parentModel);
  const pending = await prepareDecision(f.store, { ...actor, kind: 'approval', delegated: true,
    effect: { transition: { from: 'requirements', to: 'test-design' } } });
  assert.equal(pending.delegatedDocReview.authoritativeReviewId, hostConfirmed.id);
  const approvalEvidence = { workItemId: f.workItemId, delegatedDocReview: pending.delegatedDocReview };
  const observationPath = path.join(f.store.workPath(f.workItemId), 'doc-reviews', `verdict-${hostConfirmed.id}.json`);
  const observation = await readFile(observationPath);
  const approvalAdvice = async () => (await status(f.store, f.workItemId, { sessionId: f.sessionId })).nextAction;
  assert.equal(await verifyDelegatedProvenance(f.store, approvalEvidence, [hostConfirmed]), 'verified');
  assert.match(await approvalAdvice(), /prepare and apply delegated phase approval/u);
  await rm(observationPath);
  try {
    assert.equal(await verifyDelegatedProvenance(f.store, approvalEvidence, [hostConfirmed]), 'unverified');
    const missingAdvice = await approvalAdvice();
    await writeFile(observationPath, JSON.stringify({
      ...JSON.parse(observation), effectiveModel: 'other-model',
    }));
    assert.equal(await verifyDelegatedProvenance(f.store, approvalEvidence, [hostConfirmed]), 'inconsistent');
    const mismatchedAdvice = await approvalAdvice();
    await writeFile(observationPath, JSON.stringify({
      ...JSON.parse(observation), observedPassKind: 'focused',
    }));
    assert.equal(await verifyDelegatedProvenance(f.store, approvalEvidence, [hostConfirmed]), 'inconsistent');
    for (const advice of [missingAdvice, mismatchedAdvice, await approvalAdvice()]) {
      assert.match(advice, /restore .*evidence or rerun sdlc doc-review prepare/u);
      assert.doesNotMatch(advice, /prepare and apply delegated phase approval/u);
    }
  } finally {
    await writeFile(observationPath, observation);
  }
  assert.match(await approvalAdvice(), /prepare and apply delegated phase approval/u);
  const legacyBinding = structuredClone(pending.delegatedDocReview);
  delete legacyBinding.reviews[0].reviewDigest;
  assert.equal(await verifyDelegatedProvenance(f.store, { workItemId: f.workItemId, delegatedDocReview: legacyBinding },
    [{ ...hostConfirmed, effectiveModel: 'other-model' }]), 'inconsistent');

  const rejectedAgain = await retryWithoutRejectedModel();
  await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: rejectedAgain.args,
    toolResult: { status: 'completed', model: parentModel, textResultForLlm: JSON.stringify(cleanVerdict) } });
  assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, rejectedAgain.prep.attemptId), null);
  assert.equal((await docReviewStatus(f.store, f.workItemId, f.sessionId)).latest.requirements.status, 'Blocked');

  const multipart = {};
  for (const { name, field, prefix, status, model, diagnostic, confirm, supplemental } of [
    { name: 'rejected', field: 'content', prefix: 'completed', status: 'completed', model: parentModel },
    { name: 'rejectedWithDiagnostic', field: 'content', prefix: 'completed', status: 'completed',
      model: parentModel, diagnostic: 'message: done' },
    { name: 'compatibleWithDiagnostic', field: 'content', prefix: 'completed', status: 'completed',
      model: hostDefaultModel, diagnostic: 'message: done' },
    { name: 'confirmed', field: 'textResultForLlm', prefix: 'is idle (waiting for messages)', status: 'idle',
      model: hostDefaultModel, confirm: true },
    { name: 'unreported', field: 'text_result_for_llm', prefix: 'completed', status: 'completed',
      supplemental: { model: hostDefaultModel } },
  ]) {
    const { prep, args } = await retryWithoutRejectedModel();
    const agentId = `fixture-multipart-${Object.keys(multipart).length}`;
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: { ...args, mode: 'background' },
      toolResult: { agentId, status: 'running', model: 'ack-only-model' } });
    const header = `Agent ${prefix}. agent_id: ${agentId}, agent_type: ${reviewer.agentType}, status: ${status}` +
      (model ? `, model: ${model}` : '') + (diagnostic ? `, ${diagnostic}` : '');
    const parts = [header, '[Turn 0]', JSON.stringify({ ...cleanVerdict, model: parentModel })];
    if (supplemental) parts.push(JSON.stringify(supplemental));
    await handleHook(f.store, 'postToolUse', { ...context, toolName: 'read_agent', toolArgs: { agent_id: agentId },
      toolResult: { [field]: parts.map(text => ({ text })) } });
    const observation = await readObservedReviewVerdict(f.store, f.workItemId, prep.attemptId);
    assert.equal((await readJson(f.store.sessionPath(f.sessionId))).backgroundDocReviewAgents[agentId], undefined, name);
    multipart[name] = observation ? {
      status: observation.status, model: observation.effectiveModel, confirmed: observation.modelConfirmed,
      confirmedByHost: observation.modelConfirmedByHost,
    } : (await readJson(f.store.recordPath(f.workItemId, prep.attemptId))).status;
    if (confirm) {
      const finalized = await finalizeDocReview(f.store, { ...reportedVerdict, attemptId: prep.attemptId },
        { requireObservedVerdict: true });
      assert.equal(finalized.observedReview, true);
      assert.equal(finalized.effectiveModel, hostDefaultModel);
      assert.equal(finalized.modelConfirmed, true);
    }
  }
  const unconfirmed = { status: 'Passed', model: 'session-default', confirmed: false, confirmedByHost: undefined };
  assert.deepEqual(multipart, {
    rejected: 'Blocked',
    rejectedWithDiagnostic: 'Blocked',
    compatibleWithDiagnostic: unconfirmed,
    confirmed: { status: 'Passed', model: hostDefaultModel, confirmed: true, confirmedByHost: true },
    unreported: unconfirmed,
  });

  const synchronous = {};
  const wrappedCompletion = (wrapper, model, hybrid = false) => ({
    status: 'completed', model, ...(hybrid ? { findingsCount: 0 } : {}),
    [wrapper]: JSON.stringify({ verdict: 'Passed', ...(hybrid ? {} : { findingsCount: 0 }),
      findings: [], model: 'reviewer-authored-claim' }),
  });
  const splitCompletion = model => ({
    status: 'Passed', model, message: JSON.stringify({ findingsCount: 0, findings: [] }),
  });
  const synchronousOutcome = async (prep, args, toolResult) => {
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: args, toolResult });
    const observation = await readObservedReviewVerdict(f.store, f.workItemId, prep.attemptId);
    return observation ? {
      status: observation.status, model: observation.effectiveModel, confirmed: observation.modelConfirmed,
      confirmedByHost: observation.modelConfirmedByHost,
    } : (await readJson(f.store.recordPath(f.workItemId, prep.attemptId))).status;
  };
  for (const [name, toolResult] of Object.entries({
    message: wrappedCompletion('message', parentModel),
    summary: wrappedCompletion('summary', hostDefaultModel),
    hybridMessage: wrappedCompletion('message', parentModel, true),
    hybridSummary: wrappedCompletion('summary', hostDefaultModel, true),
    splitRejected: splitCompletion(parentModel),
    splitCompatible: splitCompletion(hostDefaultModel),
    statuslessWrappedRejected: { ...wrappedCompletion('summary', parentModel), status: undefined },
    inlineRejected: { ...cleanVerdict, status: 'completed', agent_id: 'fixture-inline-review', model: parentModel },
    inlineCompatible: { ...cleanVerdict, status: 'completed', agentId: 'fixture-inline-review', model: hostDefaultModel },
    inlineWithoutIdRejected: { ...cleanVerdict, status: 'completed', model: parentModel },
    inlineWithoutIdCompatible: { ...cleanVerdict, status: 'completed', model: hostDefaultModel },
    bareReviewerClaim: { ...cleanVerdict, model: parentModel },
  })) {
    const { prep, args } = await retryWithoutRejectedModel();
    synchronous[name] = await synchronousOutcome(prep, args, toolResult);
  }
  const explicitReview = await prepareReview();
  synchronous.inlineWithoutIdOverrideMismatch = await synchronousOutcome(
    explicitReview, { ...originalArgs, prompt: explicitReview.dispatchPlan.prompt },
    { ...cleanVerdict, status: 'completed', model: hostDefaultModel },
  );
  const backgroundReview = await prepareReview();
  synchronous.backgroundWithoutIdOverrideMismatch = await synchronousOutcome(
    backgroundReview, { ...originalArgs, prompt: backgroundReview.dispatchPlan.prompt, mode: 'background' },
    { ...cleanVerdict, status: 'completed', model: hostDefaultModel },
  );
  const confirmedCompletion = { status: 'Passed', model: hostDefaultModel, confirmed: true, confirmedByHost: true };
  const synchronousDiagnostics = Object.entries(synchronous).map(([name, outcome]) =>
    `${name}: ${typeof outcome === 'string' ? outcome : `${outcome.status}/${outcome.model}/${outcome.confirmed}`}`);
  assert.deepEqual(synchronous, {
    message: 'Blocked',
    summary: confirmedCompletion,
    hybridMessage: 'Blocked',
    hybridSummary: confirmedCompletion,
    splitRejected: 'Blocked',
    splitCompatible: unconfirmed,
    statuslessWrappedRejected: 'Blocked',
    inlineRejected: 'Blocked',
    inlineCompatible: unconfirmed,
    inlineWithoutIdRejected: 'Blocked',
    inlineWithoutIdCompatible: unconfirmed,
    bareReviewerClaim: unconfirmed,
    inlineWithoutIdOverrideMismatch: 'Blocked',
    backgroundWithoutIdOverrideMismatch: 'Blocked',
  }, new Error(`Synchronous fallback outcomes (verdict/model/confirmed): ${synchronousDiagnostics.join('; ')}`));

  const nativeWithoutModelText = agentId => [
    `Agent completed. agent_id: ${agentId}, agent_type: ${reviewer.agentType}, status: completed`,
    '', '[Turn 0]', JSON.stringify({ ...cleanVerdict, model: parentModel }),
  ].join('\n');
  const nativeWithoutModel = agentId => ({
    textResultForLlm: nativeWithoutModelText(agentId),
    summary: JSON.stringify({ model: parentModel }),
  });
  const backgroundHandles = async () => (await readJson(f.store.sessionPath(f.sessionId))).backgroundDocReviewAgents;
  const fallbackCollections = {};
  for (const [name, completion, includeOuterStatus = true, echoAgentId = true] of [
    ['directVerdictWithRejectedOuterModel', () => ({ ...cleanVerdict, model: parentModel })],
    ['nativeWithoutModelWithRejectedOuterModel', agentId => ({ ...nativeWithoutModel(agentId), model: parentModel })],
    ['nativeWithoutReportedModel', nativeWithoutModel],
    ['statuslessNativeRejectedOuterModel', agentId => ({
      textResultForLlm: nativeWithoutModelText(agentId), model: parentModel,
    }), false],
    ['statuslessNativeCompatibleOuterModel', agentId => ({
      textResultForLlm: nativeWithoutModelText(agentId), model: hostDefaultModel,
    }), false],
    ['inlineWithoutEchoRejectedOuterModel', () => ({
      ...cleanVerdict, model: parentModel,
    }), true, false],
    ['inlineWithoutEchoCompatibleOuterModel', () => ({
      ...cleanVerdict, model: hostDefaultModel,
    }), true, false],
    ['wrappedWithoutEchoRejectedOuterModel', () => ({
      model: parentModel, message: JSON.stringify({ ...cleanVerdict, model: hostDefaultModel }),
    }), true, false],
    ['wrappedWithoutEchoCompatibleOuterModel', () => ({
      model: hostDefaultModel, summary: JSON.stringify({ ...cleanVerdict, model: parentModel }),
    }), true, false],
    ['statuslessWrappedRejectedOuterModel', () => ({
      model: parentModel, message: JSON.stringify({ ...cleanVerdict, model: hostDefaultModel }),
    }), false, false],
    ['statuslessWrappedCompatibleOuterModel', () => ({
      model: hostDefaultModel, summary: JSON.stringify({ ...cleanVerdict, model: parentModel }),
    }), false, false],
    ['statuslessInlineRejectedOuterModel', () => ({ ...cleanVerdict, model: parentModel }), false, false],
    ['statuslessInlineCompatibleOuterModel', () => ({ ...cleanVerdict, model: hostDefaultModel }), false, false],
    ['splitStatusRejectedOuterModel', () => splitCompletion(parentModel), false, false],
    ['splitStatusCompatibleOuterModel', () => splitCompletion(hostDefaultModel), false, false],
    ['countOnlyPrimaryRejectedDefault', () => ({
      ...cleanVerdict, summary: JSON.stringify({ status: 'completed', findingsCount: 0, model: parentModel }),
    })],
    ['countOnlyPrimaryCompatibleDefault', () => ({
      ...cleanVerdict, summary: JSON.stringify({ status: 'completed', findingsCount: 0, model: hostDefaultModel }),
    })],
    ['statuslessAlternateIdentityMismatch', () => ({
      textResultForLlm: JSON.stringify(cleanVerdict),
      summary: JSON.stringify({ findingsCount: 0, agentId: 'different-agent' }),
    })],
    ['statuslessAlternateIdentityMatches', agentId => ({
      textResultForLlm: JSON.stringify(cleanVerdict),
      summary: JSON.stringify({ findingsCount: 0, agentId }),
    })],
  ]) {
    const { prep, args } = await retryWithoutRejectedModel();
    const agentId = `fixture-fallback-${name}`;
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: { ...args, mode: 'background' },
      toolResult: { agentId, status: 'running' } });
    assert.equal((await backgroundHandles())?.[agentId]?.attemptId, prep.attemptId, name);
    await handleHook(f.store, 'postToolUse', { ...context, toolName: 'read_agent',
      toolArgs: { agent_id: agentId },
      toolResult: { ...(echoAgentId ? { agentId } : {}), ...(includeOuterStatus ? { status: 'completed' } : {}),
        ...completion(agentId) } });
    const observed = await readObservedReviewVerdict(f.store, f.workItemId, prep.attemptId);
    const attempt = await readJson(f.store.recordPath(f.workItemId, prep.attemptId));
    fallbackCollections[name] = {
      observation: observed ? {
        status: observed.status, model: observed.effectiveModel, confirmed: observed.modelConfirmed,
        confirmedByHost: observed.modelConfirmedByHost,
      } : null,
      attemptState: attempt.state,
      attemptStatus: attempt.status ?? null,
      handleConsumed: (await backgroundHandles())?.[agentId] === undefined,
    };
  }

  const callbackOutcomes = {};
  for (const [name, model, representation] of [
    ['countOnlyPrimaryModelMismatch', hostDefaultModel],
    ['countOnlyPrimaryModelMatches', parentModel],
    ['serializedVerdictModelMismatch', hostDefaultModel, 'serialized'],
    ['serializedVerdictModelMatches', parentModel, 'serialized'],
    ['statuslessDuplicateModelMismatch', hostDefaultModel, 'statusless'],
  ]) {
    const prep = await prepareReview();
    const agentId = `fixture-${name}`;
    await handleHook(f.store, 'postToolUse', { ...dispatch,
      toolArgs: { ...originalArgs, prompt: prep.dispatchPlan.prompt, mode: 'background' },
      toolResult: { agentId, status: 'running' },
    });
    const request = { ...context, toolName: 'read_agent', toolArgs: { agent_id: agentId } };
    const toolResult = representation === 'serialized' ? JSON.stringify({ ...cleanVerdict, agentId, status: 'completed', model }) :
      representation === 'statusless' ? {
        agentId, model, textResultForLlm: JSON.stringify(cleanVerdict), summary: JSON.stringify({ model }),
      } : { ...cleanVerdict, agentId, status: 'completed',
        summary: JSON.stringify({ status: 'completed', findingsCount: 0, model }) };
    if (representation === 'statusless') {
      const before = await readJson(f.store.recordPath(f.workItemId, prep.attemptId));
      const saved = (await backgroundHandles())[agentId];
      await handleHook(f.store, 'postToolUse', { ...request, toolResult: {
        ...toolResult, summary: JSON.stringify({ model, agentId: 'different-agent' }),
      } });
      assert.deepEqual(await readJson(f.store.recordPath(f.workItemId, prep.attemptId)), before);
      assert.deepEqual((await backgroundHandles())[agentId], saved);
    }
    await handleHook(f.store, 'postToolUse', { ...request, toolResult });
    const attempt = await readJson(f.store.recordPath(f.workItemId, prep.attemptId));
    const observation = await readObservedReviewVerdict(f.store, f.workItemId, prep.attemptId);
    callbackOutcomes[name] = {
      status: attempt.status ?? null, observation: observation?.status ?? null,
      consumed: (await backgroundHandles())?.[agentId] === undefined,
    };
  }
  const multipartReview = await prepareReview();
  const multipartAgent = 'fixture-serialized-multipart';
  await handleHook(f.store, 'postToolUse', { ...dispatch,
    toolArgs: { ...originalArgs, prompt: multipartReview.dispatchPlan.prompt, mode: 'background' },
    toolResult: { agentId: multipartAgent, status: 'running' },
  });
  const multipartRequest = { ...context, toolName: 'read_agent', toolArgs: { agent_id: multipartAgent } };
  const multipartBefore = await readJson(f.store.recordPath(f.workItemId, multipartReview.attemptId));
  const multipartHandle = (await backgroundHandles())[multipartAgent];
  const multipartCompletion = { ...cleanVerdict, agentId: multipartAgent };
  const conflictingBlock = { text: 'Diagnostic text', status: 'failed', agentId: multipartAgent };
  for (const status of [{ status: 'completed' }, {}]) {
    const conflicting = { ...multipartCompletion, ...status, content: [conflictingBlock] };
    for (const toolResult of [conflicting, JSON.stringify(conflicting)]) {
      await handleHook(f.store, 'postToolUse', { ...multipartRequest, toolResult });
      assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, multipartReview.attemptId), null);
      assert.deepEqual(await readJson(f.store.recordPath(f.workItemId, multipartReview.attemptId)), multipartBefore);
      assert.deepEqual((await backgroundHandles())[multipartAgent], multipartHandle);
    }
  }
  const multipartAlternate = {
    textResultForLlm: JSON.stringify(multipartCompletion),
    text_result_for_llm: JSON.stringify({ ...cleanVerdict, content: [conflictingBlock] }),
  };
  await handleHook(f.store, 'postToolUse', { ...multipartRequest, toolResult: multipartAlternate });
  assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, multipartReview.attemptId), null);
  assert.deepEqual(await readJson(f.store.recordPath(f.workItemId, multipartReview.attemptId)), multipartBefore);
  assert.deepEqual((await backgroundHandles())[multipartAgent], multipartHandle);
  await handleHook(f.store, 'postToolUse', { ...multipartRequest,
    toolResult: {
      ...multipartAlternate,
      text_result_for_llm: JSON.stringify({ ...cleanVerdict, content: [{ ...conflictingBlock, status: 'completed' }] }),
    },
  });
  assert.equal((await readObservedReviewVerdict(f.store, f.workItemId, multipartReview.attemptId))?.status, 'Passed');
  assert.equal((await backgroundHandles())[multipartAgent], undefined);

  for (const [name, status, model] of [
    ['contradictoryFailureResult', 'failed', hostDefaultModel],
    ['matchingFailureResult', 'failed', parentModel],
    ['authoredFailureClaim', 'Passed', hostDefaultModel],
    ['interruptedTaskFailure', 'interrupted', parentModel],
  ]) {
    const prep = await prepareReview();
    const reply = await handleHook(f.store, 'postToolUseFailure', {
      ...dispatch, toolArgs: { ...originalArgs, prompt: prep.dispatchPlan.prompt },
      toolResult: { ...cleanVerdict, status, model }, error: rejection,
    });
    const record = await readJson(f.store.recordPath(f.workItemId, prep.attemptId));
    callbackOutcomes[name] = {
      state: record.state, fallback: Boolean(record.fallbackDispatched),
      retry: /Retry this attempt once/u.test(reply.additionalContext ?? ''),
    };
  }
  for (const [name, failed, model, serialized = false] of [
    ['statuslessAliasWithoutHostFailure', false, parentModel],
    ['statuslessAliasWithConflictingHostModel', true, hostDefaultModel],
    ['statuslessAliasWithMatchingHostFailure', true, parentModel],
    ['serializedAliasWithoutHostFailure', false, parentModel, true],
    ['serializedAliasWithConflictingHostModel', true, hostDefaultModel, true],
    ['serializedAliasWithMatchingHostFailure', true, parentModel, true],
  ]) {
    const prep = await prepareReview();
    const toolResult = {
      ...(serialized ? { findingsCount: 0 } : failed ? { status: 'failed', findingsCount: 0 } : cleanVerdict), model,
      toolError: { ...(serialized ? { status: 'failed' } : {}), findingsCount: 0, model: parentModel, message: rejection },
    };
    const event = serialized && failed ? 'postToolUseFailure' : 'postToolUse';
    const reply = await handleHook(f.store, event, {
      ...dispatch, toolArgs: { ...originalArgs, prompt: prep.dispatchPlan.prompt },
      toolResult: serialized ? JSON.stringify(toolResult) : toolResult,
    });
    const record = await readJson(f.store.recordPath(f.workItemId, prep.attemptId));
    callbackOutcomes[name] = {
      state: record.state, fallback: Boolean(record.fallbackDispatched),
      retry: /Retry this attempt once/u.test(reply.additionalContext ?? ''),
    };
  }
  const ackReview = await prepareReview();
  for (const [name, nestedAgentId, reviewFields, mixedAlias] of [
    ['contradictoryAckAlias', 'different-agent'],
    ['matchingAckAlias', 'matchingAckAlias'],
    ['contradictoryMixedAckAlias', 'different-agent', { findingsCount: 0 }],
    ['matchingMixedAckAlias', 'matchingMixedAckAlias', { findingsCount: 0 }],
    ['contradictoryNestedMixedAckAlias', 'different-agent', { findingsCount: 0 }, true],
    ['matchingNestedMixedAckAlias', 'matchingNestedMixedAckAlias', { findingsCount: 0 }, true],
  ]) {
    const detail = { agent_id: nestedAgentId, message: rejection };
    const toolError = mixedAlias ?
      { findingsCount: 0, cause: JSON.stringify({ findingsCount: 0, detail }) } : { cause: detail };
    const reply = await handleHook(f.store, 'postToolUse', {
      ...dispatch, toolArgs: { ...originalArgs, prompt: ackReview.dispatchPlan.prompt, mode: 'background' },
      toolResult: { textResultForLlm: JSON.stringify({
        agentId: name, status: 'running', ...reviewFields, toolError,
      }) },
    });
    const session = await readJson(f.store.sessionPath(f.sessionId));
    callbackOutcomes[name] = {
      saved: session.backgroundDocReviewAgents?.[name]?.attemptId === ackReview.attemptId,
      retry: /Retry this attempt once/u.test(reply.additionalContext ?? ''),
    };
  }

  const ackArgs = { ...originalArgs, prompt: ackReview.dispatchPlan.prompt, mode: 'background' };
  const ackRecord = () => readJson(f.store.recordPath(f.workItemId, ackReview.attemptId));
  const mixedIdentity = agentId => ({ findingsCount: 0,
    cause: JSON.stringify({ findingsCount: 0, detail: { agentId } }) });
  const supplementalBlock = {
    text: 'Diagnostic text', toolError: mixedIdentity('different-agent'),
  };
  const mixedAlternate = status => JSON.stringify({ status, findingsCount: 0, agentId: 'different-agent' });
  const wrappedAck = (agentId, nestedAgentId) => ({
    status: 'Passed',
    textResultForLlm: JSON.stringify({
      agentId, status: 'running', findingsCount: 0, findings: [],
      toolError: mixedIdentity(nestedAgentId),
    }),
  });
  const initialAck = await ackRecord();
  const initialHandles = await backgroundHandles();
  for (const [name, toolResult] of Object.entries({
    verdictCannotMaskAck: wrappedAck('wrapped-running-ack', 'different-agent'),
    mixedSupplementalBlock: { status: 'running', agentId: 'block-ack', content: [supplementalBlock] },
    mixedAlternateAck: { status: 'running', agentId: 'alternate-ack', textResultForLlm: 'Review started',
      summary: mixedAlternate('running') },
    textTransportConflict: { status: 'running', message: 'Started in background (agent_id: text-ack)',
      toolError: mixedIdentity('different-agent') },
    twoIndependentMismatches: { status: 'running', agentId: 'wrong-model-ack', model: hostDefaultModel,
      toolError: mixedIdentity('different-agent') },
  })) {
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: ackArgs, toolResult });
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, ackReview.attemptId), null, name);
    assert.deepEqual(await ackRecord(), initialAck, name);
    assert.deepEqual(await backgroundHandles(), initialHandles, name);
  }
  const wrappedAgent = 'wrapped-matching-ack';
  await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: ackArgs,
    toolResult: wrappedAck(wrappedAgent, wrappedAgent) });
  assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, ackReview.attemptId), null);
  assert.equal((await backgroundHandles())[wrappedAgent]?.attemptId, ackReview.attemptId);
  for (const [runningAgent, transport, mode = 'background'] of [
    ['text-running-ack', { textResultForLlm: 'Running in background (agent_id: text-running-ack)' }, 'sync'],
    ['flagged-running-ack', { agentId: 'flagged-running-ack', background: true }],
  ]) {
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: { ...ackArgs, mode },
      toolResult: { ...cleanVerdict, status: 'Passed', ...transport },
    });
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, ackReview.attemptId), null);
    assert.equal((await backgroundHandles())[runningAgent]?.attemptId, ackReview.attemptId);
  }
  const statuslessAgent = 'count-only-statusless-ack';
  await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: ackArgs,
    toolResult: { findingsCount: 0, textResultForLlm: JSON.stringify({ agentId: statuslessAgent, findingsCount: 0 }) },
  });
  assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, ackReview.attemptId), null);
  assert.equal((await backgroundHandles())[statuslessAgent]?.attemptId, ackReview.attemptId);
  const confirmedHandles = await backgroundHandles();
  const completedAck = { agentId: wrappedAgent, status: 'completed', ...cleanVerdict };
  const nestedRunning = JSON.stringify({ status: 'completed', findingsCount: 0, toolError: { detail: { background: true } } });
  for (const [name, toolResult, payload = {}] of [
    ['block alias', { ...completedAck, content: [supplementalBlock] }],
    ['sibling alias', completedAck, { toolError: { agentId: wrappedAgent, cause: mixedIdentity('different-agent') } }],
    ['mixed sibling alias', completedAck, { toolError: { findingsCount: 0, cause: mixedIdentity('different-agent') } }],
    ['statusless result alias', { ...cleanVerdict, toolError: mixedIdentity('different-agent') }],
    ['flagged running result', { ...completedAck, background: true }],
    ['contradictory running identity', { ...cleanVerdict, agentId: 'different-agent', background: true }],
    ['text running result', { ...cleanVerdict, message: `Running in background (agent_id: ${wrappedAgent})` }],
    ['wrapped running flag', { ...cleanVerdict, message: JSON.stringify({ background: true, agentId: wrappedAgent }) }],
    ['alternate running flag', { ...completedAck, textResultForLlm: JSON.stringify(cleanVerdict),
      summary: JSON.stringify({ ...cleanVerdict, agentId: wrappedAgent, background: true }) }],
    ['nested alternate running flag', { ...completedAck, textResultForLlm: JSON.stringify(cleanVerdict),
      summary: nestedRunning }],
    ['mixed alternate identity', { ...completedAck, textResultForLlm: JSON.stringify(cleanVerdict),
      summary: mixedAlternate('completed') }],
    ['nested primary running flag', { ...completedAck, summary: nestedRunning }],
    ['nested primary alias identity', { ...completedAck,
      summary: JSON.stringify({ ...cleanVerdict, toolError: mixedIdentity('different-agent') }) }],
    ['block running flag', { ...completedAck,
      content: [{ text: JSON.stringify(cleanVerdict), agentId: wrappedAgent, background: true }] }],
    ['nested alias running flag', { ...completedAck, toolError: { detail: { background: true } } }],
  ]) {
    await handleHook(f.store, 'postToolUse', { ...context, toolName: 'read_agent',
      toolArgs: { agent_id: wrappedAgent }, ...payload, toolResult,
    });
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, ackReview.attemptId), null, name);
    assert.deepEqual(await ackRecord(), initialAck, name);
    assert.deepEqual(await backgroundHandles(), confirmedHandles, name);
  }
  for (const outer of [{ status: 'failed' }, {}]) {
    const aliasFailure = await handleHook(f.store, 'postToolUseFailure', {
      ...dispatch, toolArgs: { ...ackArgs, mode: 'sync' }, error: rejection,
      toolResult: { ...cleanVerdict, ...outer, toolError: {
        ...cleanVerdict, cause: { model: hostDefaultModel },
      } },
    });
    assert.doesNotMatch(aliasFailure.additionalContext ?? '', /Retry this attempt once/u);
    assert.deepEqual(await ackRecord(), initialAck);
  }
  const matchingFailure = await handleHook(f.store, 'postToolUseFailure', {
    ...dispatch, toolArgs: { ...ackArgs, mode: 'sync' },
    error: { message: 'Task failed', cause: { model: parentModel, message: rejection } },
    reason: { ...cleanVerdict, model: hostDefaultModel, reasoningEffort: 'high' },
  });
  assert.match(matchingFailure.additionalContext, /Retry this attempt once/u);
  assert.deepEqual(await backgroundHandles(), confirmedHandles);
  const fallbackArgs = { ...toolArgs, prompt: ackReview.dispatchPlan.prompt };
  await completeWithFakeHost(fallbackArgs, { reportModel: true });
  const fallbackObservation = await readObservedReviewVerdict(f.store, f.workItemId, ackReview.attemptId);
  assert.equal(fallbackObservation?.status, 'Passed');
  assert.equal(fallbackObservation?.effectiveModel, hostDefaultModel);
  assert.equal(fallbackObservation?.modelConfirmedByHost, true);
  assert.deepEqual(await backgroundHandles(), confirmedHandles);

  for (const toolResult of [
    { status: 'Passed', textResultForLlm: JSON.stringify({
      status: 'interrupted', agentId: 'interrupted-wrapped', findingsCount: 0, findings: [],
    }) },
    { ...cleanVerdict, status: 'interrupted', agentId: 'interrupted-inline', message: rejection },
    { status: 'running', agentId: 'mismatched-primary-only', model: hostDefaultModel },
  ]) {
    const rejected = await prepareReview();
    const reply = await handleHook(f.store, 'postToolUse', {
      ...dispatch, toolArgs: { ...ackArgs, prompt: rejected.dispatchPlan.prompt }, toolResult,
    });
    const record = await readJson(f.store.recordPath(f.workItemId, rejected.attemptId));
    assert.equal(record.status, 'Blocked');
    assert.equal(record.fallbackDispatched, undefined);
    assert.doesNotMatch(reply.additionalContext ?? '', /Retry this attempt once/u);
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, rejected.attemptId), null);
    assert.deepEqual(await backgroundHandles(), confirmedHandles);
  }

  const unownedAck = await prepareReview();
  await handleHook(f.store, 'postToolUse', {
    ...dispatch, toolArgs: { ...ackArgs, prompt: unownedAck.dispatchPlan.prompt },
    toolResult: { textResultForLlm: JSON.stringify({ status: 'running', toolError: { agent_id: 'alias-only' } }) },
  });
  assert.deepEqual(await backgroundHandles(), confirmedHandles);
  assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, unownedAck.attemptId), null);

  const mixedFailure = await prepareReview();
  const mixedRequest = { ...dispatch, toolArgs: { ...originalArgs, prompt: mixedFailure.dispatchPlan.prompt, mode: 'sync' } };
  const mixedBefore = await readJson(f.store.recordPath(f.workItemId, mixedFailure.attemptId));
  for (const model of [hostDefaultModel, parentModel]) {
    const reply = await handleHook(f.store, 'postToolUse', { ...mixedRequest,
      toolResult: { status: 'failed', findingsCount: 0, model, toolError: {
        status: 'failed', findingsCount: 0, model: parentModel, message: rejection,
      } },
    });
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, mixedFailure.attemptId), null);
    if (model === parentModel) assert.match(reply.additionalContext ?? '', /Retry this attempt once/u);
    else {
      assert.doesNotMatch(reply.additionalContext ?? '', /Retry this attempt once/u);
      assert.deepEqual(await readJson(f.store.recordPath(f.workItemId, mixedFailure.attemptId)), mixedBefore);
    }
  }
  const currentAgent = 'current-fallback-handle';
  const mixedFallbackArgs = { ...toolArgs, prompt: mixedFailure.dispatchPlan.prompt };
  await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: { ...mixedFallbackArgs, mode: 'background' },
    toolResult: { status: 'running', agentId: currentAgent } });
  const currentHandle = (await backgroundHandles())[currentAgent];
  assert.equal(currentHandle?.attemptId, mixedFailure.attemptId);
  for (const reportModel of [true, false]) {
    await completeWithFakeHost(mixedFallbackArgs, { reportModel });
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, mixedFailure.attemptId), null);
    assert.deepEqual((await backgroundHandles())[currentAgent], currentHandle);
  }
  await handleHook(f.store, 'postToolUse', { ...context, toolName: 'read_agent', toolArgs: { agent_id: currentAgent },
    toolResult: { status: 'completed', agentId: currentAgent, model: hostDefaultModel,
      textResultForLlm: JSON.stringify(cleanVerdict) },
  });
  const collectedFallback = await readObservedReviewVerdict(f.store, f.workItemId, mixedFailure.attemptId);
  assert.equal(collectedFallback?.status, 'Passed');
  assert.equal(collectedFallback?.effectiveModel, hostDefaultModel);
  assert.equal(collectedFallback?.modelConfirmedByHost, true);
  assert.equal((await backgroundHandles())[currentAgent], undefined);

  const mixedCallback = await prepareReview();
  const mixedCallbackBefore = await readJson(f.store.recordPath(f.workItemId, mixedCallback.attemptId));
  const mixedCallbackRequest = { ...mixedRequest,
    toolArgs: { ...mixedRequest.toolArgs, prompt: mixedCallback.dispatchPlan.prompt } };
  for (const [event, model, retry] of [
    ['postToolUse', parentModel, false],
    ['postToolUseFailure', hostDefaultModel, false],
    ['postToolUseFailure', parentModel, true],
  ]) {
    const reply = await handleHook(f.store, event, { ...mixedCallbackRequest,
      toolResult: { findingsCount: 0, model, toolError: {
        status: 'failed', findingsCount: 0, model: parentModel, message: rejection,
      } },
    });
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, mixedCallback.attemptId), null);
    if (retry) {
      assert.match(reply.additionalContext ?? '', /Retry this attempt once/u);
      const record = await readJson(f.store.recordPath(f.workItemId, mixedCallback.attemptId));
      assert.equal(record.fallbackDispatched, true);
    } else {
      assert.doesNotMatch(reply.additionalContext ?? '', /Retry this attempt once/u);
      assert.deepEqual(await readJson(f.store.recordPath(f.workItemId, mixedCallback.attemptId)), mixedCallbackBefore);
    }
  }

  const effortReview = await prepareDocReview(f.store, { ...actor, scope: 'per-doc',
    role: 'requirements', parentSessionModel: parentModel });
  const effortArgs = { ...originalArgs, prompt: effortReview.dispatchPlan.prompt };
  await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: { ...effortArgs, mode: 'background' },
    toolResult: { agentId: 'effort-review', status: 'running' },
  });
  const effortRejected = await handleHook(f.store, 'postToolUse', { ...context, toolName: 'read_agent',
    toolArgs: { agent_id: 'effort-review' },
    toolResult: JSON.stringify({ agentId: 'effort-review', status: 'failed', reasoning_effort: 'max',
      message: 'Unsupported reasoning effort max' }),
  });
  assert.match(effortRejected.additionalContext, /effort-unavailable.*model=fixture-session-model, no reasoning_effort override/u);
  const { reasoning_effort: _rejectedEffort, ...retryArgs } = effortArgs;
  const beforeEffortConflict = await readJson(f.store.recordPath(f.workItemId, effortReview.attemptId));
  await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: { ...retryArgs, mode: 'background' },
    toolResult: { status: 'running', agentId: 'wrong-effort-ack', model: hostDefaultModel,
      reasoningEffort: 'high', toolError: { findingsCount: 0, cause: { reasoning_effort: 'max' } } },
  });
  assert.equal((await backgroundHandles())['wrong-effort-ack'], undefined);
  assert.deepEqual(await readJson(f.store.recordPath(f.workItemId, effortReview.attemptId)), beforeEffortConflict);
  assert.match((await fail(retryArgs, 'Reviewer timed out')).additionalContext, /recorded as Blocked/u);
  const exhausted = await readJson(f.store.recordPath(f.workItemId, effortReview.attemptId));
  assert.equal(exhausted.status, 'Blocked');
  assert.equal(exhausted.modelConfirmed, false);
  assert.equal(exhausted.fallbackCategory, 'effort-unavailable');

  for (const [name, status, diagnostic, representation = 'serialized'] of [
    ['serializedVerdictFailureRetry', 'failed', rejection],
    ['serializedNestedHostRejection', 'failed', undefined, 'host-alias'],
    ['serializedAuthoredFailureText', 'failed', undefined],
    ['structuredAuthoredFailureText', 'failed', undefined, 'structured'],
    ['serializedAliasOnlyFailure', 'failed', rejection, 'alias-only'],
    ['interruptedCollectionFailure', 'interrupted', rejection],
    ['interruptOnlyInCallbackError', 'interrupted', { status: 'interrupted', model: parentModel, message: rejection },
      'error-only'],
    ['interruptOnlyInSerializedResultAlias', 'interrupted', rejection, 'serialized-error-only'],
  ]) {
    const prep = await prepareReview();
    await handleHook(f.store, 'postToolUse', { ...dispatch,
      toolArgs: { ...originalArgs, prompt: prep.dispatchPlan.prompt, mode: 'background' },
      toolResult: { agentId: name, status: 'running' },
    });
    const request = { ...context, toolName: 'read_agent', toolArgs: { agent_id: name } };
    const terminal = { status, verdict: 'Blocked', findingsCount: 0, message: rejection,
      ...(representation === 'alias-only' ? { toolError: { agentId: name } } : { agentId: name }) };
    if (representation === 'host-alias') {
      terminal.toolError = { status: 'failed', agentId: name, model: parentModel, message: rejection };
    }
    if (name === 'interruptedCollectionFailure') {
      const before = await readJson(f.store.recordPath(f.workItemId, prep.attemptId));
      const saved = (await backgroundHandles())[name];
      for (const conflict of [
        { status: 'failed', textResultForLlm: JSON.stringify(terminal) },
        { textResultForLlm: JSON.stringify(terminal), toolError: { status: 'running' } },
        { textResultForLlm: JSON.stringify({ ...terminal, agentId: 'wrong-agent' }) },
      ]) {
        await handleHook(f.store, 'postToolUseFailure', { ...request, error: rejection, toolResult: conflict });
        assert.deepEqual(await readJson(f.store.recordPath(f.workItemId, prep.attemptId)), before);
        assert.deepEqual((await backgroundHandles())[name], saved);
      }
    }
    const reply = await handleHook(f.store, 'postToolUseFailure', { ...request, error: diagnostic,
      toolResult: representation === 'structured' ? terminal :
        representation === 'error-only' ? undefined :
        representation === 'serialized-error-only' ?
          JSON.stringify({ agentId: name, toolError: { status, model: parentModel, message: rejection } }) :
          JSON.stringify(terminal) });
    const attempt = await readJson(f.store.recordPath(f.workItemId, prep.attemptId));
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, prep.attemptId), null, name);
    callbackOutcomes[name] = {
      status: attempt.status ?? null, retry: /Retry this attempt once/u.test(reply.additionalContext ?? ''),
      consumed: (await backgroundHandles())?.[name] === undefined,
    };
  }

  await handleHook(f.store, 'sessionStart', { ...context, source: 'resume' }, {
    env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: invalidModel },
  });
  await resume(f.store, { ...actor, cwd: f.repo });
  const unknownParent = await prepareReview(null);
  const unknownArgs = { ...toolArgs, prompt: unknownParent.dispatchPlan.prompt };
  const agentId = 'fixture-default-review';
  await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: { ...unknownArgs, mode: 'background' },
    toolResult: { status: 'running', agentId, model: 'ack-only-model' } });
  const collect = (id, result) => handleHook(f.store, 'postToolUse', { ...context, toolName: 'read_agent',
    toolArgs: { agent_id: id }, toolResult: result });
  const nativeResult = { textResultForLlm: [
    `Agent completed. agent_id: ${agentId}, agent_type: ${reviewer.agentType}, status: completed, model: ${hostDefaultModel}`,
    '', '[Turn 0]', JSON.stringify({ ...cleanVerdict, model: 'reviewer-authored-claim' }),
  ].join('\n') };
  await collect('wrong-handle', nativeResult);
  assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, unknownParent.attemptId), null);
  await collect(agentId, nativeResult);
  const nativeConfirmed = await finalizeDocReview(f.store, { ...reportedVerdict, attemptId: unknownParent.attemptId,
    fallbackCategory: 'invalid-config', fallbackReason }, { requireObservedVerdict: true });
  assert.equal(nativeConfirmed.effectiveModel, hostDefaultModel);
  assert.equal(nativeConfirmed.modelConfirmed, true);

  for (const wrapper of ['message', 'summary']) {
    const wrapped = await prepareReview(null);
    const wrappedAgentId = `fixture-default-${wrapper}`;
    const args = { ...toolArgs, prompt: wrapped.dispatchPlan.prompt, mode: 'background' };
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: args,
      toolResult: { agentId: wrappedAgentId, status: 'running', model: 'ack-only-model' } });
    await collect(wrappedAgentId, {
      status: 'completed', agentId: wrappedAgentId, model: hostDefaultModel,
      [wrapper]: JSON.stringify({ ...cleanVerdict, model: 'reviewer-authored-claim' }),
    });
    const terminal = await finalizeDocReview(f.store, { ...reportedVerdict, attemptId: wrapped.attemptId,
      fallbackCategory: 'invalid-config', fallbackReason }, { requireObservedVerdict: true });
    assert.equal(terminal.effectiveModel, hostDefaultModel, wrapper);
    assert.equal(terminal.modelConfirmed, true, wrapper);
  }

  const specialist = 'fixture-specification-specialist';
  const prepareSpecialist = () => prepareDocReview(f.store, { ...actor, scope: 'per-doc',
    role: 'requirements', parentSessionModel: parentModel,
    reviewer: { agentType: specialist, rationale: 'Independent fixture specification review' } });
  const specialistArgs = prep => ({ ...originalArgs, agent_type: specialist, prompt: prep.dispatchPlan.prompt });
  for (const disabled of [false, true]) {
    await handleHook(f.store, 'sessionStart', { ...context, source: 'resume' }, {
      env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: parentModel,
        [DOC_REVIEW_REASONING_EFFORT_ENV]: 'max' },
    });
    await resume(f.store, { ...actor, cwd: f.repo });
    const clean = await prepareSpecialist();
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: specialistArgs(clean), toolResult: cleanVerdict });
    await finalizeDocReview(f.store, { ...actor, attemptId: clean.attemptId, status: 'Passed',
      findingsCount: 0, summary: 'No blocking fixture findings', effectiveModel: parentModel,
      effectiveReasoningEffort: 'max', modelConfirmed: true, fallbackUsed: false }, { requireObservedVerdict: true });

    const delayed = await prepareSpecialist();
    const exact = specialistArgs(delayed);
    await handleHook(f.store, 'sessionStart', { ...context, source: 'resume' }, { env: disabled ?
      { [AUTO_DOC_REVIEW_ENV]: '0' } :
      { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: parentModel,
        [DOC_REVIEW_REASONING_EFFORT_ENV]: 'high' } });
    if (disabled) {
      await resume(f.store, { ...actor, cwd: f.repo });
    } else {
      await f.store.beginRecovery(f.workItemId);
    }
    for (const changed of [
      { model: 'other-model' }, { prompt: `${exact.prompt}\nAppended text.` },
      { agent_type: 'different-specialist' }, { reasoning_effort: 'low' },
    ]) {
      assert.equal((await fail({ ...exact, ...changed }, rejection)).additionalContext, undefined);
    }
    assert.deepEqual((await readJson(queue)).failures, []);
    await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: exact, toolResult: cleanVerdict });
    assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, delayed.attemptId), null);
    const failed = disabled ? await handleHook(f.store, 'postToolUse', { ...dispatch, toolArgs: exact,
      toolResult: { status: 'failed', message: rejection } }) : await fail(exact, rejection);
    assert.match(failed.additionalContext, disabled ? /recorded as Blocked/u : /durably queued/u);
    await resume(f.store, { ...actor, cwd: f.repo });
    const latest = (await docReviewStatus(f.store, f.workItemId, f.sessionId)).latest.requirements;
    assert.equal(latest.id, delayed.attemptId);
    assert.equal(latest.status, 'Blocked');
    assert.equal(latest.fallbackUsed, false);
    assert.equal(await readJson(f.store.recordPath(f.workItemId, clean.attemptId), { optional: true }), null);
    assert.deepEqual((await readJson(queue)).failures, []);
  }

  await handleHook(f.store, 'sessionStart', { ...context, source: 'resume' }, {
    env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_MODEL_ENV]: parentModel,
      [DOC_REVIEW_REASONING_EFFORT_ENV]: 'max' },
  });
  await resume(f.store, { ...actor, cwd: f.repo });
  const late = await prepareSpecialist();
  const lateArgs = { ...specialistArgs(late), mode: 'background' };

  await handleHook(f.store, 'sessionStart', { ...context, source: 'resume' }, {
    env: { [AUTO_DOC_REVIEW_ENV]: '1', [DOC_REVIEW_REASONING_EFFORT_ENV]: 'high' },
  });
  await resume(f.store, { ...actor, cwd: f.repo });
  const lateAgentId = 'late-wrapped-ack';
  const lateAckRequest = { ...dispatch, toolArgs: lateArgs };
  const lateHandles = await backgroundHandles();
  for (const response of [
    { textResultForLlm: JSON.stringify({ findingsCount: 0, toolError: { agentId: lateAgentId } }) },
    { textResultForLlm: JSON.stringify({ findingsCount: 0, agentId: lateAgentId }),
      summary: JSON.stringify({ findingsCount: 0, agentId: 'different-agent' }) },
  ]) {
    await handleHook(f.store, 'postToolUse', { ...lateAckRequest, toolResult: response });
    assert.deepEqual(await backgroundHandles(), lateHandles);
  }
  await handleHook(f.store, 'postToolUse', { ...lateAckRequest,
    toolResult: { textResultForLlm: JSON.stringify({ agentId: lateAgentId, findingsCount: 0 }) },
  });
  const lateHandle = (await backgroundHandles())?.[lateAgentId];
  await collect(lateAgentId, { ...cleanVerdict, status: 'completed', agentId: lateAgentId });
  assert.equal(await readObservedReviewVerdict(f.store, f.workItemId, late.attemptId), null);
  assert.deepEqual((await backgroundHandles())?.[lateAgentId], lateHandle);
  const beforeUnattributedInterruption = await readJson(f.store.recordPath(f.workItemId, late.attemptId));
  await handleHook(f.store, 'postToolUseFailure', { ...context, toolName: 'read_agent',
    toolArgs: { agent_id: lateAgentId },
    toolResult: JSON.stringify({ agentId: lateAgentId, toolError: { status: 'interrupted' } }),
  });
  assert.deepEqual(await readJson(f.store.recordPath(f.workItemId, late.attemptId)), beforeUnattributedInterruption);
  assert.deepEqual((await backgroundHandles())?.[lateAgentId], lateHandle);
  const lateFailure = await handleHook(f.store, 'postToolUseFailure', { ...context, toolName: 'read_agent',
    toolArgs: { agent_id: lateAgentId }, error: rejection,
    toolResult: JSON.stringify({ verdict: 'Blocked', findingsCount: 0, status: 'failed',
      agentId: lateAgentId, model: parentModel, message: rejection }),
  });
  const lateRecord = await readJson(f.store.recordPath(f.workItemId, late.attemptId));
  callbackOutcomes.lateWrappedAck = {
    saved: lateHandle?.attemptId === late.attemptId,
    status: lateRecord.status ?? null, fallback: Boolean(lateRecord.fallbackDispatched),
    blocked: /recorded as Blocked/u.test(lateFailure.additionalContext ?? ''),
    consumed: (await backgroundHandles())?.[lateAgentId] === undefined,
  };
  const effortOnly = await prepareReview(null);
  const rejectedEffort = await finalizeViaCli({
    ...actor,
    attemptId: effortOnly.attemptId,
    status: 'Blocked',
    findingsCount: 0,
    summary: 'Reviewer execution was not confirmed',
    effectiveModel: 'session-default',
    effectiveReasoningEffort: 'high',
    modelConfirmed: false,
    fallbackUsed: false,
  });
  assert.equal(rejectedEffort.json.error?.code, 'PROVENANCE', rejectedEffort.stdout);

  // Report every collection outcome without skipping the remaining T-221 checks.
  const blockedCollection = { observation: null, attemptState: 'finalized', attemptStatus: 'Blocked', handleConsumed: true };
  const unconfirmedCollection = {
    observation: unconfirmed, attemptState: 'prepared', attemptStatus: null, handleConsumed: true,
  };
  const collectionDiagnostics = Object.entries(fallbackCollections).map(
    ([name, { observation, attemptState, attemptStatus, handleConsumed }]) =>
      `${name}: observed=${observation?.status ?? 'none'}/${observation?.model ?? '-'}/` +
      `${observation?.confirmed ?? '-'}/${observation?.confirmedByHost ?? '-'}, ` +
      `record=${attemptState}/${attemptStatus ?? '-'}, consumed=${handleConsumed}`);
  assert.deepEqual({ ...fallbackCollections, ...callbackOutcomes }, {
    directVerdictWithRejectedOuterModel: blockedCollection,
    nativeWithoutModelWithRejectedOuterModel: blockedCollection,
    nativeWithoutReportedModel: unconfirmedCollection,
    statuslessNativeRejectedOuterModel: blockedCollection,
    statuslessNativeCompatibleOuterModel: unconfirmedCollection,
    inlineWithoutEchoRejectedOuterModel: blockedCollection,
    inlineWithoutEchoCompatibleOuterModel: unconfirmedCollection,
    wrappedWithoutEchoRejectedOuterModel: blockedCollection,
    wrappedWithoutEchoCompatibleOuterModel: unconfirmedCollection,
    statuslessWrappedRejectedOuterModel: blockedCollection,
    statuslessWrappedCompatibleOuterModel: unconfirmedCollection,
    statuslessInlineRejectedOuterModel: blockedCollection,
    statuslessInlineCompatibleOuterModel: unconfirmedCollection,
    splitStatusRejectedOuterModel: blockedCollection,
    splitStatusCompatibleOuterModel: unconfirmedCollection,
    countOnlyPrimaryRejectedDefault: blockedCollection,
    countOnlyPrimaryCompatibleDefault: unconfirmedCollection,
    statuslessAlternateIdentityMismatch: {
      observation: null, attemptState: 'prepared', attemptStatus: null, handleConsumed: false,
    },
    statuslessAlternateIdentityMatches: unconfirmedCollection,
    countOnlyPrimaryModelMismatch: { status: 'Blocked', observation: null, consumed: true },
    countOnlyPrimaryModelMatches: { status: null, observation: 'Passed', consumed: true },
    serializedVerdictModelMismatch: { status: 'Blocked', observation: null, consumed: true },
    serializedVerdictModelMatches: { status: null, observation: 'Passed', consumed: true },
    statuslessDuplicateModelMismatch: { status: 'Blocked', observation: null, consumed: true },
    contradictoryFailureResult: { state: 'prepared', fallback: false, retry: false },
    matchingFailureResult: { state: 'prepared', fallback: true, retry: true },
    authoredFailureClaim: { state: 'prepared', fallback: true, retry: true },
    interruptedTaskFailure: { state: 'finalized', fallback: false, retry: false },
    statuslessAliasWithoutHostFailure: { state: 'prepared', fallback: false, retry: false },
    statuslessAliasWithConflictingHostModel: { state: 'prepared', fallback: false, retry: false },
    statuslessAliasWithMatchingHostFailure: { state: 'prepared', fallback: true, retry: true },
    serializedAliasWithoutHostFailure: { state: 'prepared', fallback: false, retry: false },
    serializedAliasWithConflictingHostModel: { state: 'prepared', fallback: false, retry: false },
    serializedAliasWithMatchingHostFailure: { state: 'prepared', fallback: true, retry: true },
    serializedVerdictFailureRetry: { status: null, retry: true, consumed: true },
    serializedNestedHostRejection: { status: null, retry: true, consumed: true },
    serializedAuthoredFailureText: { status: 'Blocked', retry: false, consumed: true },
    structuredAuthoredFailureText: { status: 'Blocked', retry: false, consumed: true },
    serializedAliasOnlyFailure: { status: 'Blocked', retry: false, consumed: true },
    interruptedCollectionFailure: { status: 'Blocked', retry: false, consumed: true },
    interruptOnlyInCallbackError: { status: 'Blocked', retry: false, consumed: true },
    interruptOnlyInSerializedResultAlias: { status: 'Blocked', retry: false, consumed: true },
    lateWrappedAck: { saved: true, status: 'Blocked', fallback: false, blocked: true, consumed: true },
    contradictoryAckAlias: { saved: false, retry: false },
    matchingAckAlias: { saved: true, retry: false },
    contradictoryMixedAckAlias: { saved: false, retry: false },
    matchingMixedAckAlias: { saved: true, retry: false },
    contradictoryNestedMixedAckAlias: { saved: false, retry: false },
    matchingNestedMixedAckAlias: { saved: true, retry: false },
  }, new Error(`Fallback collection outcomes (verdict/model/confirmed/host-confirmed): ${collectionDiagnostics.join('; ')}; ` +
    `failure/ACK outcomes: ${JSON.stringify(callbackOutcomes)}`));
});
