# Technical Design - Claude Code support

Status: Reviewed design baseline for the authorized implementation.

Canonical role: technical-design

Canonical inputs:

- [Requirements](requirements.md) (`FR-220`–`FR-225`, 13 acceptance conditions)
- [Living Test Plan](test-plan.md) (`T-CCS01`–`T-CCS05`)
- [Core framework technical design](../core-framework/technical-design.md)
- [Public readiness technical design](../public-readiness/technical-design.md)

## 1. Architectural intent and design constraints

Add **Claude Code CLI** support alongside **GitHub Copilot CLI** from the
existing single `ai-sdlc-framework` **npm** package (zero runtime dependencies)
while preserving every existing Copilot CLI behavior, command, hook contract,
distribution channel (`npm`, standalone, Homebrew, WinGet), and retained
schema-1 work-item record.

Core design boundaries:

1. **One shared engine, thin host boundary:** Keep the entire lifecycle ledger,
   transaction engine, git/artifact snapshots, decision authority, operations,
   PR/monitor tooling, and validation catalog host-neutral. Isolate CLI-specific
   differences behind three small, cohesive modules (`src/hosts.mjs`,
   `src/claude-settings.mjs`, `src/claude-review.mjs`) and narrow host-aware
   touchpoints in existing modules. Do not duplicate the CLI runtime, add a
   second package, build a free-text natural-language review parser, or build a
   second installation rollback system.
2. **Native extension points only (`FR-223`):** Use Claude Code's documented
   user-level extension points (`CLAUDE.md`, `skills/<name>/SKILL.md`, and
   `settings.json` exec-form command hooks with `"onFailure": "continue"`) and
   native `/code-review` (`/review`). Never wrap either CLI binary, modify
   vendor files, synthesize fake parity, or ship a Claude plugin/marketplace
   bundle.
3. **Host-local sessions, shared repository documents (`FR-223`):** Each CLI
   owns its own configuration home (`COPILOT_HOME` / `~/.copilot` vs
   `CLAUDE_CONFIG_DIR` / `~/.claude`), `sdlc/runtime/` state (including durable
   runtime host ownership at `sdlc/runtime/host.json`), session receipts, and
   work-item bindings. Both CLIs may work in the same repository checkout and
   read/maintain ordinary repository documents without discovering, colliding
   with, overwriting, or resuming each other's sessions or work items.
4. **Advisory, fail-open hooks with honest trust boundaries (`FR-224`):**
   Framework hooks never emit a host permission decision or block verdict in
   either CLI and exit fail-open (`{}` + exit `0`). Claude hook entries set
   `"onFailure": "continue"` on exec-form command hooks (`Claude Code >=2.1.295`,
   explicitly covering Code Mode timeouts on `>=2.1.329`). Framework-controlled
   stdout behavior, host-controlled startup/timeout handling, and upstream
   host provenance boundaries (`UserPromptSubmit` host-initiated turns,
   user-attested `/code-review` evidence, live CLI execution) are disclosed
   truthfully rather than claimed as offline guarantees.
5. **Deterministic, agent-free validation:** All new tests (`T-CCS01`–`T-CCS05`)
   are deterministic Node tests running inside existing repository discovery
   and the 4 existing native OS lanes (`linux-x64`, `windows-x64`,
   `macos-arm64`, `macos-x64`) with explicit literal `surfaces` declarations,
   without expanding the local 27-root / 27-assertion `criticalProfileBudget`
   or adding CI jobs.

## 2. Component architecture and module change map

### 2.1 New cohesive modules (3 files)

| Module | Responsibility | External / state dependencies |
| --- | --- | --- |
| `src/hosts.mjs` | Declarative CLI-host descriptor registry (`SUPPORTED_HOSTS = ['copilot', 'claude']`, `DEFAULT_HOST = 'copilot'`), `cliHost` validation, `resolveHostHome(cliHost, explicitHome)`, `resolveSessionId(flags, cliHost, env)`, durable runtime owner helpers (`sdlc/runtime/host.json`), host-aware hook stdout formatting (`formatHookOutput`), host prose tokens, and host-accurate review/display strings. Keeps `cliHost` strictly distinct from existing STAGING/provider `host` fields. | `node:os`, `node:path`, `src/core.mjs`, `src/files.mjs`. |
| `src/claude-settings.mjs` | Shared `<claude-home>/settings.json` per-handler ownership planner (`planSettingsInstall`, `planSettingsUninstall`, `planSettingsPurge`, `inspectSettingsDoctor`): literal symlink pre-check (`purgeOwnedPath` + `fs.lstat`), strict JSON/shape validation and serialized output size bound (`LIMITS.artifact`, 4 MiB, verified in preflight before any write), exec-form handler rendering with `"onFailure": "continue"`, exact per-handler `{ event, matcher, handlerDigest }` ownership plus pre-existing empty-container provenance (zero custom keys in `settings.json`), conservative ambiguity/conflict handling (`INSTALL_CONFLICT` / `preserved`), and read-only `doctor` inspection (`disableAllHooks`, `allowManagedHooksOnly`). Integrates directly into `src/install.mjs`'s existing compare-before-write & compare-before-rollback journal (no duplicate rollback engine). | `node:fs/promises`, `node:path`, `src/core.mjs`, `src/files.mjs`, `src/platform.mjs`. |
| `src/claude-review.mjs` | Deterministic structured Claude `/code-review` (`/review`) attestation validator, per-repository comparison-base resolver (configured `defaultBranch` / single remote `HEAD` merge-base, never `@{upstream}`), complete effective candidate change-set calculator (committed + staged + unstaged + deleted + renamed + untracked, using shared async `resolveMemberRegisteredDocumentPaths`), index-aware `candidateStamp` + `requiredPathsDigest` + `reviewedPathsDigest` binder (persisting bounded content-addressed reviewed-path membership evidence in dedicated `<home>/sdlc/runtime/work-items/<id>/review-scopes/<digest>.json` outside flat `evidence/` enumeration), closed discriminated `effect.reviewScope` projector (`user-attested-native-review` vs `native-review-unavailable`), apply-time revalidator, and unified async `evaluateLiveReviewCurrentness()` post-admission validator. Performs **zero** natural-language free-text parsing. | `src/core.mjs`, `src/git.mjs`, `src/platform.mjs`, `src/validation.mjs`. |

### 2.2 Narrow extensions to existing modules

| Existing file | Change summary | Copilot baseline impact |
| --- | --- | --- |
| `bin/sdlc.mjs` | Preserve command-first hook detection (`gate` or `hook` at `process.argv` index 2), delegate hook/gate stdout formatting to `formatHookOutput`, keep **no top-level `import`**, never emit `permissionDecision: 'deny'`, and fail open with `{}\n` + exit `0` on hook errors (`scripts/check.mjs` invariant preserved). | Copilot `gate` NDJSON and `hook` JSON output remain byte-identical. |
| `src/cli-arguments.mjs` | Add `'host'` to the `valued` option allowlist. | Existing flags unchanged. |
| `src/cli.mjs` | Validate `--host` (`copilot` \| `claude`), default omitted `--host` strictly to `'copilot'` (§3.2), resolve `sessionId` via `resolveSessionId(flags, cliHost)` (falling back to `CLAUDE_CODE_SESSION_ID` **only** when `cliHost === 'claude'`), validate `createStore` against both `home` and `cliHost` (preserving 1-argument `createStore(home)` Copilot test compatibility), enforce `LIMITS.input` (1 MiB) consistently on `--input-file` for `decision prepare`, pass `cliHost` through `Store`/install/gate/hook/coverage paths, pass `cwd` to explicit-ID store checks (`op show`, `status`, `check`, `resume`), and update `HELP` cleanly. | Omitted `--host` always selects `'copilot'`; existing Copilot CLI contracts and test hooks remain intact. |
| `src/core.mjs` | Keep canonical `byteSize(value)`, `budget(value, limit, label)`, and `safeRecord(value, limit)` unchanged for legacy read/replay compatibility and raw newline-free `validation/objects/*.json` (`src/validation-catalog.mjs:23-34,141`); separately export `persistedJsonBytes(value) = Buffer.byteLength(canonical(value), 'utf8') + 1` and `persistedJsonBudget(value, limit, label)` for newline-framed JSON writes (`writeJson()`, `publishExclusiveJson()`, `updateJson()`, `Store._transactionLocked()` newly written active records & `checkpoint.json`, `tx.canCommitWith()`, plus `manifest` and `binding.json` writers); extend `detailCommand(command, workItemId, home, cliHost = 'copilot')` (`src/core.mjs:371-374`) so `'claude'` emits a shell-valid installed-entry invocation (`& '<node>' '<entry>' ...` on `win32` PowerShell; `'<node>' '<entry>' ...` on POSIX) with `--host claude --home "<claude-home>"` rather than bare `sdlc` (preventing collision with a Copilot-only `sdlc` launcher on `PATH`). | Default `'copilot'` keeps `detailCommand` output byte-identical; keeping `safeRecord()`/`budget()` canonical preserves exact-limit legacy schema-1 replay and raw 4 MiB validation objects while `persistedJsonBudget()` eliminates the 1-byte newline cliff on all new newline-framed writes. |
| `src/coverage-cli.mjs` | Resolve session ID through `resolveSessionId(flags, store.cliHost)` instead of `flags.session ?? process.env.SDLC_SESSION_ID`. | Copilot session lookup unchanged. |
| `src/files.mjs` | Keep `resolveCopilotHome()` unchanged (`sameNativePath()` remains in `src/platform.mjs`). Add persisted JSON budgets, physical `destinationIdentity()`, host-aware `isLocalPidDead()` without changing `confirmedDead()`, and complete-before-publication `publishExclusiveJson()` (§§5.4, 6.2). | Existing exports remain compatible. |
| `src/platform.mjs` | Add optional `cliHost = 'copilot'` parameter to `normalizeToolName(value, { platform, shellHint, cliHost })` so `Bash` on `win32` returns `'bash'` for `'claude'` while remaining `'ambiguous-shell'` for `'copilot'`; add `notebookedit: 'edit'` and `multiedit: 'edit'` aliases; keep `powerShellWords()` strictly unchanged for general commands (`test/platform.test.mjs:67-75`) and export a pure narrow tokenizer `parsePowerShellCallInvocation(command)` recognizing ONLY literal `& '<exe>' '<script>' <literal-args...>` calls (zero shell operators/expansions), decoupled from entry-path authorization so both framework CLI commands and receipt-selected maintenance source entries work identically. | Default (`cliHost = 'copilot'`) and `powerShellWords()` preserve `test/platform.test.mjs` verbatim. |
| `src/git.mjs` | Preserve numeric exit code (`exitCode: Number.isInteger(error.code) ? error.code : null`, noting Node's `promisify(execFile)` populates numeric exit status on `error.code`, not `error.status`) in `git()` error `details` (`src/git.mjs:11-21`) AND support `{ stripRepoRedirection = false }` (deleting inherited `GIT_DIR`, `GIT_WORK_TREE`, `GIT_COMMON_DIR`, `GIT_INDEX_FILE`, `GIT_OBJECT_DIRECTORY`, `GIT_ALTERNATE_OBJECT_DIRECTORIES`, and `GIT_CEILING_DIRECTORIES` via `gitDiscoveryEnvironment()`) so physical destination classification always probes the destination's true Git directory and combines `error.details?.exitCode === 128` with `isNonRepositoryWorkspace()` (`src/store.mjs:291-311`) without misclassifying corrupt `.git` metadata or operational Git failures as non-Git. | Existing `git()` return values, `gitEnvironment()` default behavior, and `SdlcError('GIT', ...)` error code remain unchanged. |
| `src/operations.mjs` & `src/host-invocations.mjs` | Propagate `cliHost` into `normalizeToolName` and atomic-dispatch `normalizeHook()`. Compute live Review currentness in `prepareOperation()` and `dispatchOperationInTransaction()`, including both `markDispatching()` and `claimOperationDispatch()`. Existing sync callers use centralized ownership deferral; `pruneWork()` (`src/operations.mjs:924-1017`) retires eligible ownership pending records and archives audited, dependency-free ownership events (§§5.3, 6.2, 7.1). | Copilot dispatch and evidence contracts are preserved. |
| `src/monitors.mjs` | Wrap exported mutating monitor functions (`associateMonitor`, `attachMonitor`, `claimMonitor`, `refreshMonitorCapabilities`, `beginPoll`, `observeMonitor`, `verifyMonitorLink`, `monitorNotice`, `interruptMonitor`, `pruneMonitor`, plus direct `withMonitorLocks`) in `store.withRuntimeLease({ mutate: true }, ...)` and exported read-only monitor lookups (`readMonitor`, `readActiveMonitor`, `readMonitorAssociation`, `dueMonitors`) in `store.withRuntimeLease({ mutate: false }, ...)` so standalone monitor-only homes are protected from concurrent maintenance/purge and cannot silently cross host boundaries (including nested cross-host calls on the same runtime). Keep `monitorDependencyRecords()` relying on `Store.metadata()`'s unchanged `ENOENT` contract (`test/monitor-lifecycle-boundaries.test.mjs:504-506` `T-126`). | Copilot monitor lifecycle, retention boundaries, and `T-126` assertions stay 100% unchanged. |
| `src/schemas.mjs` | Extend `validateManifest()` (`src/schemas.mjs:330-365`) allowlist with optional `host` (`'copilot' \| 'claude'`, legacy omitted value defaults to `'copilot'`) and optional `workItemInstanceId` (random instance ID differentiating same-host competing homes while keeping pre-Claude schema-1 manifests valid). Keep `FIELDS.event` strictly as the required event field list and declare a separate optional `OPTIONAL_EVENT_FIELDS = ['cliHost', 'workItemInstanceId']` allowlist (validating both when present without modifying legacy event bytes before checking `digest(content)`). Extend `FIELDS.cycle` (`src/schemas.mjs:23-27`) with optional `'planSyncConflicts'` (array of `1..16` bounded conflict records, zero host paths) and optional `'planSyncConflictOverflowCount'` (positive integer, permitted alongside `planSyncConflicts` OR standalone under capacity trimming) valid on BOTH inline and `storageVersion === 2` referenced cycles (deleted when clean so zero-conflict cycles remain byte-identical to schema-1). In `validateRecord()` (`src/schemas.mjs:104-124`), compute `eventHost(record) = record.cliHost ?? 'copilot'` on `record.type === 'event'` and pass `{ cliHost: eventHost(record) }` to `validateEffect(record.kind, record.effect, { cliHost })`. | Pre-Claude schema-1 manifests, inline/referenced cycles, and Copilot event records (and their original digests) validate identically. |
| `src/authority.mjs` | Extend `validateEffect(kind, effect, { strict = false, cliHost = null })` allowlist and `kindFields['review-result']` with optional closed discriminated `reviewScope` (`user-attested-native-review` including `candidateStamp` + `requiredPathsDigest` + `reviewedPathsDigest` + `memberConfigDigest` + `specBindingDigest` vs `native-review-unavailable`), plus closed `'test-plan-ownership'` decision kind (`reclaim-owner` with deterministic `nextClaimId` and optional `supersedesInterruptedDecisionId` + bounded `supersededInterruptedDecisionIds` (`<= 8` IDs) / `sync-non-git-external` with `repositoryId` + `expectedBindingDigest` + `authorizationId` + `expectedOriginalDigest` + `intendedContentDigest` + `lastEvidenceSequence` and optional `supersedesInterruptedDecisionId` + `supersededInterruptedDecisionIds` (`<= 8` IDs)). Exclude `'test-plan-ownership'` from `activeEvents()` (`src/authority.mjs:164-173`) so consumed ownership actions remain historical facts that archive after audit and are never re-imported as standing grants during replay. Enforce envelope-to-effect consistency when `cliHost` is supplied (`eventHost(event)`). Make `currentTestEvidence` review checkpoint projection (`src/authority.mjs:343`) match only an immediately adjacent host qualifier per `/review` or `/code-review` token AND bind both spaced and immediately attached parenthetical aliases (`(/review)`, `(alias /review)`, `(or /review)`) to their primary command's host so `Claude Code /code-review (/review)` and `Claude Code /code-review(/review)` stay Claude-only. Accept `reviewCurrentness` in `reviewPassed()` and `currentTestEvidence()`, **failing closed (`false`) whenever an active Claude Shape A `Passed` review is evaluated with omitted `reviewCurrentness`**. | Copilot `copilot-cli:/review` rules and checkpoint projection stay 100% unchanged. |
| `src/decisions.mjs` | Stamp `cliHost: store.cliHost` and (when present on `tx.metadata`) `workItemInstanceId` onto every newly created durable `event` record; keep `verifyEvent()` checking `OPTIONAL_EVENT_FIELDS` and `validateEffect(event.kind, event.effect, { cliHost: eventHost(event) })`; accept optional transient `review` input on `prepareDecision` strictly for Claude `review-result` (persisting bounded content-addressed reviewed-path membership evidence in dedicated `<home>/sdlc/runtime/work-items/<id>/review-scopes/<reviewedPathsDigest>.json` outside flat `evidence/` enumeration, rejecting direct caller-supplied `effect.reviewScope`) and optional transient `ownershipTarget` on `prepareDecision` for `'test-plan-ownership'` (preflighting `validateRenderedTestPlanBudget()` for `sync-non-git-external` so rendered bytes fit BOTH raw `LIMITS.artifact` AND `resolveTestSpecification()`'s `specification-snapshot` JSON wrapper, persisting path-length-independent pure-metadata `pending-targets/<decisionId>.json` (`<= LIMITS.record`, preflighting its exact worst-case `in-progress` admitted form via `persistedJsonBudget`!) plus separate content-addressed `pending-ownership-objects/<stagedObjectDigest>.bin` (`<= LIMITS.artifact`) and `pending-ownership-objects/path-<canonicalPathDigest>.json` (`<= LIMITS.checkpoint` for `reclaim-owner`, while `sync-non-git-external` references `locatorId`), and computing the complete bounded `supersededChain` (`<= 8` IDs) for `supersedesInterruptedDecisionId` / `supersededInterruptedDecisionIds` when superseding interrupted `in-progress` targets, binding `reclaim-owner` supersession to whatever live claim currently sits on disk — whether original pre-takeover or `headTarget.nextClaimId`); require matching `pending-decision` (`decisionId`) for new Claude `review-result` and `'test-plan-ownership'` events in `applyDecision`; enforce shared `isCreditedReceiptSource(store.cliHost, receipt.source)` AND `receipt.captureProvenance === 'supported-input-hook'`; pass `{ strict: !existing, cliHost: store.cliHost }` to `validateEffect`; execute `'test-plan-ownership'` mutations crash-idempotently inside `applyDecision` — revalidating exact live unresolved `in-progress` supersession ancestry set equality under the work-item `.lock` (`STALE` if another decision entered `in-progress` since `prepareDecision`!), running exact `tx.canCommitWith(...)` (`persistedJsonBytes` + simulated `recoveredRecordIds` + side-effect-free `projectCycleEvidence()`) preflight strictly **before** setting `mutationState: 'in-progress'` (stamping `admittedReceiptId`/`admittedReceiptDigest`/`admittedPolicyGeneration`/`admittedSequence`/`admittedAt`) or performing any external write/claim mutation, enforcing **exact equality** of `admittedReceiptId`, `admittedReceiptDigest`, and `admittedPolicyGeneration` on every `in-progress` retry (never crediting an existing side effect to a different receipt!), handling ALL THREE destination-lock states on `in-progress` retry (original still present -> complete physical write; intended already present -> idempotent complete; else fail closed `CONFLICT`/`STALE`), revalidating live `artifact-location` authority & fresh claim (`stripRepoRedirection: true`) on `reclaim-owner`, and revalidating live registered `external-file` locator `bindingDigest` + `authorizationId` + unexpired `artifact-location` authority + `destinationIdentity().keyDigest === canonicalPathDigest` + `stripRepoRedirection: true` non-Git classification + `validateRenderedTestPlanBudget()` + `expectedOriginalDigest`/`intendedContentDigest` + verified `pending-ownership-objects/<stagedObjectDigest>.bin` inside co-located `withNonGitExternalLock(canonicalPath)` on `sync-non-git-external` — WITHOUT clearing `cycle.pendingPlanSync` before `tx.put(event)` commits, scheduling ALL `pending-targets/` and `pending-ownership-objects/` reference-checked unlinks strictly inside `tx.afterCommit(...)` under the work-item `.lock`, and then invoking post-commit `synchronizeTestPlan()` alongside `staging-result`/`review-result`/`revocation` (`src/decisions.mjs:302-305`); revalidate live candidate/spec/config (plus exact `requiredPathsDigest`, `memberConfigDigest`, `specBindingDigest`, `requireCatalogSpecification`, and index-aware `candidateStamp` for Shape A) + receipt at `applyDecision`; compute live `reviewCurrentness` before `dev-authorization` / `stage-completion`; preserve idempotent replay and admission-time `review-findings` semantics (`src/decisions.mjs:172-178`). | Copilot `decision prepare` / `decision apply` and `verifyEvent()` behavior remain unchanged. |
| `src/audit.mjs` | Keep one work item per audited commit (`src/audit.mjs:13,24-46`), emit optional `SDLC-Work-Item-Instance: <workItemInstanceId>` in `formatEvents()` when events carry `workItemInstanceId`, keep `parseEvents()` validating both valid Copilot and valid Claude single-work-item commits via `verifyEvent()` (which verifies each event's own `eventHost(event)` and `workItemInstanceId`), filter replayed/recorded events across **all** decision kinds by `event.workItemId === workItemId`, `eventHost(event) === store.cliHost`, AND strict instance match (`manifest.workItemInstanceId !== undefined ? event.workItemInstanceId === manifest.workItemInstanceId : event.workItemInstanceId === undefined`), and avoid re-importing completed `'test-plan-ownership'` events as standing active grants during replay (`activeEvents()` exclusion), isolating both cross-host and same-host competing homes sharing repository history without rehashing historical schema-1 events. | Copilot audit formatting, recording, and replay remain compatible with legacy and shared repos. |
| `src/artifacts.mjs` | Resolve physical Test Plan ownership and common candidate-document exclusions. Preflight rendered bytes and ledger capacity; keep already-current destinations a no-op and defer automatic ownership conflicts. For pending ownership, require exact event attribution or a superseding event strictly newer than the validated `target.admittedSequence`; retire matching pending records before removing markers. See §6.2 for recovery, non-Git locks, and manifest-verified rollback. | Uncontested Copilot Git and external Test Plan sync remain compatible. |
| `src/store.mjs` | Carry `this.cliHost` (`'copilot' \| 'claude'`, distinct from STAGING `host`) and bind runtime leases + ownership checks strictly to the immutable canonical runtime owner (`this.runtime` / derived storage home, NEVER post-construction mutated `this.home`, preserving `test/summary-bounds.test.mjs:638-649` `T-112`); export shared `validateTransactionBudget(...)` using `persistedJsonBytes` on newly written newline-framed records/checkpoint and expose `tx.canCommitWith(candidateWrites, candidateRemovals)` (preflighting the exact final transaction projection including `recoveredRecordIds` + side-effect-free `projectCycleEvidence(candidateCycle, liveCycle)` preserving `catalogs`/`views` WeakMap bindings without mutating `cycle`, `view`, or `tx.validationObjects` + persisted pre-removal peak + `persistedJsonBytes(projected) <= LIMITS.checkpoint`), `tx.abortLedgerCommit(result)` (`allowNoLedgerCommit: true`, returning cleanly before `stageCycleEvidence`/`flushValidationObjects`/record/checkpoint writes), and `tx.afterCommit(fn)` (running strictly inside `withLock(workItemLock)` after `checkpoint.json` and record removals commit, serializing `plan-sync-deferred.json`, `pending-targets/`, and `pending-ownership-objects/` cleanup against concurrent `prepareDecision`); enforce `persistedJsonBudget` on newly written active records, `checkpoint.json`, `binding.json`, and `.sdlc/work-items/<id>.json` (`Store.init()`, `Store.bindMember()`, `Store._transactionLocked()`) while keeping historical read/replay compatibility; wrap top-level operational commands/hooks (including outer `gate()`, `status`, `check`, and exported `monitors.mjs` operations) in one **request-scoped `AsyncLocalStorage` (`node:async_hooks`) runtime lease** (`store.withRuntimeLease({ mutate }, fn)`) keyed by `canonicalRuntimePath` AND enforcing `existing.cliHost === this.cliHost` on nested reuse (immediately throwing `HOST_MISMATCH` on cross-host nesting), published via `publishExclusiveJson` under `<storageHome>/.ai-sdlc-framework.leases/<token>.lease` outside removable `sdlc/runtime/`; serialize fresh-home `host.json` bootstrap via brief `bootstrap.lock` and re-verify `inspectHostOwnership(storageHome)` post-`fn` on initially-`'unowned'` read-only leases before returning results (closing the fresh-home cross-host read race) while keeping `Store.ready()` read-only against foreign homes; keep `Store.metadata()` propagating `ENOENT` verbatim for internal/retention callers (`monitors.mjs:662-665` / `T-126`) and perform foreign-host / missing-binding `HOST_MISMATCH` / `BINDING` translation strictly at the user-facing CLI/discovery boundary (`Store.resolve()`, explicit-ID CLI lookup); require `workItemInstanceId` equality whenever present in `Store.manifest()` and `Store.bindMember()`; in `Store.init()`, locate existing coordinator strictly by `repositoryId === oldBinding.coordinatorId` (never `members[0]`), validate any surviving `init-intent.json` against its recorded `coordinatorRoot` before Case 3 discard (failing closed `RECOVERY` on an unresolved different-root intent!), distinguish Case 1/2/3 cleanly, persist `init-intent.json` before `publishExclusiveJson`, and retain it until `registry.json` commits or shared-locator absence is confirmed; enforce shared `isCreditedReceiptSource(this.cliHost, receipt.source)` + `supported-input-hook` in Claude `Store.init()` (`src/store.mjs:645-649`). | Legacy Copilot manifests/bindings omitting `host` or `workItemInstanceId` default to `'copilot'` and remain 100% recoverable on Copilot; `T-112` and `T-126` pass unchanged. |
| `src/install.mjs` | Split `REQUIRED_INSTALLED_FILES` into shared runtime/docs (`sdlc/src/{hosts,claude-settings,claude-review}.mjs` shipped for both hosts) and host-specific extension files; separate `renderPathTokens` (JSON-quoted paths) from `renderHostProse` (plain prose on the 6 host-referencing assets only, leaving `assets/instructions/*.md` untouched and keeping `docs/reference/cli.md` as the single `sdlc/cli.md` source); retain existing `<home>/.ai-sdlc-framework.install.lock` (`INSTALL_LOCK`, preserving Copilot `T-46` and legacy `sdlc/.install.lock` recovery verbatim), drain active leases in `<home>/.ai-sdlc-framework.leases/`, AND **re-evaluate `inspectHostOwnership(home)` AFTER draining leases** inside the maintenance lock immediately before any install/update/replacement/uninstall/purge mutation (rejecting newly established foreign ownership with `HOST_MISMATCH`, and passing `{ allowRedirectedParents: true }` strictly on explicitly authorized `--purge` / `--purge-existing` so literal `fs.lstat()` parent inspection skips redirected `sdlc` / `sdlc/runtime` symlinks without following them, preserving `T-46` while still failing closed on malformed `host.json` in genuine runtime directories); include monitor-only runtime artifacts in legacy Copilot ownership detection; apply shared `isCreditedReceiptSource(store.cliHost, receipt.source)` in `selectMaintenanceSource()` (`src/install.mjs:210-234`); apply explicit `LIMITS.artifact` (4 MiB) read and serialized-output preflight bounds to both `settings.json` and `CLAUDE.md`; journal `settings.json`, `sdlc/runtime/host.json`, AND `sdlc/install-manifest.json` conditionally (preserving `changedFiles: []` on no-op reinstalls and retaining unified `manifest.claudeHooks` provenance across updates, covering `inFlightChange` and isolating per-file rollback errors); in ordinary `uninstall --host claude`, preflight `settings.json` **before** unlinking runtime files — whenever `settings.json` is a symlink or any retained modified/ambiguous hook entry still references `<claudeHome>/sdlc/`, preserve the complete runtime dependency set (`sdlc/package.json`, `sdlc/bin/**`, `sdlc/src/**`, plus updated `sdlc/install-manifest.json` with `remaining` hashes), return `uninstalled: false` with explicit `preserved` entries and actionable `reason` so retained Claude hooks never fail on deleted executables; persist `sdlc/runtime/host.json` across ordinary `uninstall` (removed only on `--purge` / `--purge-existing`); preserve `cleanInstall` `purgedExisting: true` failure diagnostics; extend `doctor` with Claude settings/matcher/duplicate-candidate/`disableAllHooks`/unsupported-scope `allowManagedHooksOnly` findings and honest trust disclosures. | Copilot layout, `hooks/sdlc.json`, `copilot-instructions.md`, `test/cli-install.test.mjs` (including `T-46` and no-op `changedFiles: []`), and pre-Claude upgrade path remain intact. |
| `src/documentation-links.mjs` | Add optional `instructionsFile = 'copilot-instructions.md'` parameter to `checkPackagedDocumentation(files, { managedInstructions, instructionsFile })`. | Default `'copilot-instructions.md'` preserves all existing callers. |
| `src/gate.mjs` | Wrap the outer **`gate()`** entry point (`src/gate.mjs:872-898`, covering `evaluateGate()`, `recordUnmanagedInvocation()`, and `recordStageAdvisory()`) in `store.withRuntimeLease({ mutate: true }, ...)`; pass `store.cliHost` to `normalizeHook(payload, { cliHost })`; capture Claude snake_case fields (`tool_response`, `tool_use_id`, `error`, `is_interrupt`, `agent_id`, `agent_type`, `source`, `reason`, `trigger`, `origin`, `is_synthetic`, `cron_id`, `schedule_id`, `task_id`, `hook_event_name`, `tool_input.run_in_background`, `background_tasks`); include `args.notebook_path` in `affectedPaths`; add `'coverage'` to `FRAMEWORK_COMMANDS`; run pure `parsePowerShellCallInvocation(command)` (BEFORE `/[(){}@]/u` and ASCII checks) and route BOTH framework CLI matching AND `trustedMaintenanceInvocation` (including receipt-selected maintenance source entries!) through BOTH `evaluateGate` AND `classifyTool` (the actual `PostToolUse` seam at `src/hooks.mjs:179-185`) plus `inputHookInvocationEvent`; classify command-backed Claude `Monitor` requests identically to `Bash`/`PowerShell` background requests for provenance guards without granting managed execution authority; extend `inputHookInvocationEvent` to catch `'node.exe'`, `--host`, PascalCase/canonical event names, and lifecycle events; isolate Claude input-hook guards outside `sessions/<sessionId>.json` in dedicated byte-bounded `<claude-home>/sdlc/runtime/sessions/input-guards/{session-<id>,pid-<host>-<pid>,handoff-bg}.json` files serialized under ONE leaf `guards.lock` with a bounded write-ahead `pending-transition.json` journal (`<= LIMITS.checkpoint`, replayed deterministically on next entry and evaluated conservatively fail-closed if read-only/corrupt, enforcing mathematically proven pre-spill caps below `LIMITS.record` = 4 KiB so every write fits guaranteed and never drops guard obligations, covering supervisor PID restarts, same-PID `/clear`/`/branch`, AND `SessionStart('fork')` background handoffs where both `session_id` and `CLAUDE_PID` change with attributable per-session overflow retirement); allow validated `--host` in `trustedMaintenanceInvocation`. | Copilot tool normalization, classification, `sessions/<sessionId>.json` format, and advisories remain unchanged. |
| `src/hooks.mjs` | Unconditionally require `payload.hook_event_name === 'UserPromptSubmit'` on Claude `userPromptSubmitted`; disqualify subagents (`Boolean(agent_id)` — allowing named main-agent `--agent` sessions without `agent_id`), locally observable automated/non-user callbacks, and active/overflowing shell guards via one canonical `hasActiveInputHookGuard(session, guardState)` predicate without mutating `session.lastReceiptId` even while `pendingDecisionId` is active; exclude Claude `AskUserQuestion` from authority credit; serialize all guard reads/writes under `sessions/input-guards/guards.lock` (never nested with `sessions/<sid>.json.lock` or `workPath/.lock`) with atomic write-ahead `pending-transition.json` recovery; normalize Claude `Stop` `background_tasks` via `normalizeStopBackgroundTaskIds(raw)` handling Anthropic's object-shaped task entries (`{ id: 'task-001', ... }`, failing closed conservatively if ANY element lacks a valid non-empty string ID); enforce strict `toolUseId` matching via 32-hex `shortDigest()` (unique-fingerprint fallback only when `toolUseId` is absent), promote spilled `overflowForegroundCount` immediately on unmatched background/ambiguous `PostToolUse` (never relying on a later `Stop`!), run deterministic post-mutation `persistedJsonBytes <= LIMITS.record` recompaction on every guard write, inherit `handoff-bg.json` conservatively on `SessionStart('fork')` without requiring `cwd` equality (`CwdChanged`-safe), and use exported host-aware `isLocalPidDead({ h, p })` strictly for dead-PID carry-over / global-overflow retirement (never clearing a surviving session's guards merely because originating `CLAUDE_PID` exited); pass `{ deferOnOwnershipConflict: true }` through `startCycle()` on `PostToolUse` so Test Plan ownership conflicts never trigger `invalidateCycleAssurance()`; use host descriptor for `sessionStart` and stale-cycle `additionalContext`. | Copilot `userPromptSubmitted`, `ask_user` (`textResultForLlm`), and all context strings remain identical. |
| `src/checks.mjs`, `src/policy.mjs`, `src/recovery.mjs`, `src/validation.mjs`, `src/validation-catalog.mjs`, `src/validation-evidence.mjs`, `src/github/store-bridge.mjs` | Use `store.cliHost` descriptor for review command wording (`GitHub Copilot CLI /review` vs `Claude Code /code-review (/review)`) and route follow-up detail commands through `detailCommand(..., store.cliHost)`; export pure `catalogSpecificationMatches(cycle, specification)` in `src/validation-catalog.mjs` so identical-content single-plan rebinds on `storageVersion === 2` referenced cycles cleanly reset the cycle in `startCycle()` (`src/validation.mjs:184-190`) and `resume()` (`src/recovery.mjs:372-375`) instead of throwing `STALE` in a loop, and report `test-specification-identity` truthfully as `'unverified'` in `check` (`src/checks.mjs:163-171`) while keeping `requireCatalogSpecification()` throwing `STALE` on `recordTest`/`recordTests`/`decisions`/`operations`; export pure, side-effect-free `projectCycleEvidence(candidateCycle, liveCycle)` in `src/validation-evidence.mjs` (shared by BOTH dry-run `tx.canCommitWith()` and real `stageCycleEvidence()`, reading `views`/`catalogs` WeakMaps strictly on `liveCycle` without mutating `liveCycle`, `view`, or `tx.validationObjects`); compute live `reviewCurrentness` (always verifying live `candidateContentDigest(await candidateSnapshot(...))` BEFORE accepting any path!) once at EVERY async boundary (`status`, `check`, `resume`, `synchronizeTestPlan`, `applyDecision`, `evaluateGate`, `prepareOperation`, `dispatchOperationInTransaction`, AND `readTestEvidence` at `src/validation-evidence.mjs:1086-1112`) and pass it uniformly into synchronous `reviewPassed`, `currentTestEvidence`, `nextAction`, and `evaluatePolicy`, preserving `reviewCurrent: false` and `reviewInvalidationReason` in BOTH full AND paginated `status()` (`src/recovery.mjs:256-258,319-323`); keep `review-scopes/<digest>.json` outside flat `evidence/` enumeration (`src/validation-evidence.mjs:258-278`); check both `cycle.pendingPlanSync` and any home-local `plan-sync-deferred.json` fallback marker fail-closed across `status`, `check`, `resume`, `policy`, and `stagePassed`; rely on `synchronizeTestPlan()`'s default `{ deferOnOwnershipConflict = true }` across ALL 8 automatic callers (`startCycle`/`PostToolUse`, `recordTests`, `importNormalizedResults`, `markDispatching`/`claimOperationDispatch`, `recordOperation`, `applyDecision`, `github/store-bridge.mjs`, and `resume` with `{ deferPlanSync: true }` on `startCycle`), and add a guaranteed-fit final overflow tier in `resume()` (`src/recovery.mjs:418-460`) compacting oversized `detailCommand`/`nextAction` so even long Claude home paths stay strictly within `LIMITS.context` (1,536 bytes); share async `resolveMemberRegisteredDocumentPaths()` across `candidateSnapshot`, `committedSourceSnapshot`, `candidateStamp`, and `claude-review.mjs`. | Copilot messages, check exit codes (`0`/`2`/`3`/`4`), detail commands, paginated `status()` on current/Copilot reviews, and 1,536-byte `resume()` summary budget remain unchanged. |
| `packaging/standalone/runtime.mjs` | In both `launch` and `install-channel` (including `--channel-only`), reject any explicit `--host` other than `'copilot'` immediately after `parseArguments(args)` (stderr + exit `1`, no Claude advertising), resolve canonical `layout` via `validateChannelHome(...)` first, then run a read-only `assertCopilotChannelHome(layout.home)` check **before** `activateChannel()` / `invokeFramework()`. Preserve exact forwarded `args` unchanged (no `--host copilot` injection, preserving `test/standalone-runtime.unit.test.mjs:205-213` and relying on `src/cli.mjs`'s strict `'copilot'` default). | Standalone, Homebrew, and WinGet Copilot channels remain strictly Copilot-only and preserve existing exact argument-forwarding tests. |
| `cmd/sdlc-launcher/main.go` | Validate raw `args` (up to `--`) **before `findNode()`** (`cmd/sdlc-launcher/main.go:125,137-165`), rejecting any explicit `--host` (`--host <val>` / `--host=<val>`) other than `'copilot'` with Copilot-only plain stderr + exit `1` without probing or spawning Node. Forward exact `args` unchanged (no `--host copilot` injection, preserving `test/winget-launcher-native.test.mjs:92-97,115` and delegating foreign-home rejection on omitted/`--host copilot` calls to `src/cli.mjs`'s strict `'copilot'` default -> `HOST_MISMATCH` JSON + exit `4` before any mutation). | Windows standalone and WinGet native launcher remains strictly Copilot-only and passes existing native exact-argument tests verbatim. |
| `assets/` | Apply plain prose tokens strictly to the 6 source files that contain Copilot-specific prose (`assets/instructions.md`, `assets/lifecycle-intent.md`, `assets/skills/sdlc/SKILL.md`, `assets/skills/sdlc-coding/SKILL.md`, `assets/skills/sdlc-test-design/SKILL.md`, `assets/templates/test-plan.md`). Keep `assets/instructions/*.md`, `assets/hooks/sdlc.json`, and other templates untouched. (No `assets/cli.md` exists; `docs/reference/cli.md` remains the single CLI reference source.) | Copilot rendered assets remain byte-equivalent to baseline; `assets/instructions/*.md` stay raw-identical. |
| `test/instructions.test.mjs` | Move host-specific wording checks (`restart Copilot` / `restart Claude Code`) to rendered `distribution()` output for both hosts while keeping shared advisory invariant assertions intact. | Preserves full Copilot instruction regression coverage. |
| `test/multi-repository-artifacts.test.mjs` | Isolate `T-45`'s external Test Plan path inside a fixture-owned initialized sibling Git repository under `f.root` (cleaned up in `t.after()`) so `git rev-parse --absolute-git-dir` never walks up past `.test-data/<uuid>` into the enclosing framework checkout's `.git/`. | Preserves `T-45` external Test Plan registration and synchronization semantics while guaranteeing zero host/repo `.git/` pollution. |
| `test/effect-reconciliation.test.mjs`, `test/hosted-configuration-proof.test.mjs`, `test/summary-bounds.test.mjs`, `test/multiline-summary.test.mjs` | Preserve mandatory production `store.withRuntimeLease(...)` enforcement (zero permissive production bypass) by adding explicit fixture-only `withRuntimeLease: async (_opts, fn) => fn()` on every plain in-memory mock `store` double across all four files (`test/effect-reconciliation.test.mjs:433,492,538` `T-107`, `test/hosted-configuration-proof.test.mjs:116`, `test/multiline-summary.test.mjs:48`, and ALL 8 inline plain-object doubles in `test/summary-bounds.test.mjs:55,103,108,112,214,364,449,455` covering both successful `status` projections and error `check` doubles) and replacing ALL 7 `{ ...f.store, ... }` object spreads in `test/summary-bounds.test.mjs:201,272,300,431,476,496,591` (`T-112`) with `Object.assign(Object.create(f.store), ...)` so `Store.prototype.withRuntimeLease` is inherited cleanly. | Preserves exact `T-107`, `T-112`, hosted-configuration, and multiline-summary regression semantics without weakening production lease checks. |
| `scripts/test-runner.mjs` | Preserve the pre-override host OS temp directory in `SDLC_TEST_OUTSIDE_GIT_TMPDIR` (only when strictly outside `repositoryRoot` and outside any Git repo) before coverage mode redirects `TMPDIR`/`TMP`/`TEMP` into `.test-data` (`scripts/test-runner.mjs:443-446`), so `T-CCS03` can allocate a verified genuinely outside-Git fixture under both `npm test` and `npm run test:coverage` without weakening `stripRepoRedirection: true`. | Coverage scratch files remain inside `.test-data`; all existing test profiles unchanged. |
| `test/winget-launcher-native.test.mjs` | Add explicit negative assertions for both `--host claude` and `--host=claude` with missing Node on `PATH`, proving the native Go launcher rejects non-Copilot hosts before `findNode()` without invoking the payload fixture. | Preserves existing `T-51` exact argument-forwarding coverage verbatim. |
| `scripts/check-docs.mjs` | Add `'claude-code-support'` to `knownFeatures` during Coding once guides are updated. | Existing doc checks preserved. |
| Public docs | Add dedicated `docs/installation/claude-code.md` and update `README.md`, `docs/installation/README.md` (strictly outside `T-42` Copilot section boundaries), `docs/getting-started/README.md`, and `docs/reference/cli.md` per §8. | Preserves `inspectReaderContracts` and `test/advisory-gate.test.mjs` (`T-42`) Copilot assertions verbatim. |

## 3. Host selection, home resolution, and non-npm channel isolation

### 3.1 Host descriptor contract (`src/hosts.mjs`)

| Field | `copilot` (`DEFAULT_HOST`) | `claude` |
| --- | --- | --- |
| `id` (`cliHost`) | `'copilot'` | `'claude'` |
| `displayName` | `'GitHub Copilot CLI'` | `'Claude Code CLI'` |
| `shortName` | `'Copilot'` | `'Claude Code'` |
| `envHomeVar` | `'COPILOT_HOME'` | `'CLAUDE_CONFIG_DIR'` |
| `envSessionVars` | `['SDLC_SESSION_ID']` | `['SDLC_SESSION_ID', 'CLAUDE_CODE_SESSION_ID']` |
| `defaultHomeDirName` | `'.copilot'` | `'.claude'` |
| `instructionsFile` | `'copilot-instructions.md'` | `'CLAUDE.md'` |
| `skillsDir` | `'skills'` | `'skills'` |
| `hookConfigType` | `'dedicated-file'` (`hooks/sdlc.json`) | `'shared-settings'` (`settings.json`) |
| `reviewCommand` | `'/review'` | `'/code-review'` (alias `'/review'`) |
| `reviewCommandDisplay` | `'GitHub Copilot CLI /review'` | `'Claude Code /code-review (/review)'` |
| `reviewEvidencePattern` | `/^copilot-cli:\/review(?::\|\/\|$)/u` | `/^claude-code:\/(?:code-review\|review)(?::\|\/\|$)/u` |
| `distributionChannels` | `['npm', 'standalone', 'homebrew', 'winget']` | `['npm']` |
| `win32BashTool` | `'ambiguous-shell'` (unless `shellHint`) | `'bash'` |

### 3.2 CLI host, home, durable runtime ownership, and session resolution

1. **`--host` validation and explicit default (`AC-222.2`):**
   - When `--host` is supplied, it must be `'copilot'` or `'claude'`; any other
     value fails immediately with `SdlcError('INPUT', ...)` before touching any
     directory.
   - When `--host` is **omitted**, `cliHost` **always defaults strictly to
     `'copilot'`** across all maintenance (`install`, `update`, `doctor`,
     `uninstall`) and operational commands — the CLI never auto-infers
     `'claude'` from an explicit `--home`. If a caller points an implicit-host
     command (default `'copilot'`) at a Claude-owned `--home`, host ownership
     verification rejects it cleanly with `SdlcError('HOST_MISMATCH', ...)`
     without mutating disk.
2. **Home resolution (`resolveHostHome(cliHost, explicitHome)`):**
   - If `--home <dir>` is supplied, resolve `path.resolve(explicitHome)`.
   - Otherwise, for `'copilot'`, resolve
     `process.env.COPILOT_HOME || path.join(os.homedir(), '.copilot')`.
   - Otherwise, for `'claude'`, resolve
     `process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')`.
3. **Durable runtime host ownership (`<home>/sdlc/runtime/host.json`) and
   strictly read-only preflight verification:**
   - Ordinary `uninstall` deletes `sdlc/install-manifest.json` while retaining
     `sdlc/runtime/`. To prevent host ownership from vanishing after ordinary
     uninstall, the framework persists a tiny durable owner record at
     `<home>/sdlc/runtime/host.json`:
     ```json
     { "schemaVersion": 1, "owner": "ai-sdlc-framework", "host": "claude" }
     ```
   - **Retained external maintenance lock + request-scoped reentrant runtime
     leases outside removable `sdlc/runtime/` (preserving Copilot `T-46` and
     protecting in-flight runtime operations from `--purge` / replacement
     `install`):**
     - **Retain `<home>/.ai-sdlc-framework.install.lock` (`INSTALL_LOCK`,
       `src/install.mjs:14,54-56`)** as the exact exclusive maintenance lock
       (and preserve the separate legacy `sdlc/.install.lock` recovery path
       verbatim, keeping `test/cli-install.test.mjs:890-948` `T-46` 100%
       intact!).
     - **Operational runtime lease directory (`<home>/.ai-sdlc-framework.leases/`):**
       Placed strictly outside removable `sdlc/runtime/` so recursive removal
       of `sdlc/runtime/` never disturbs active leases. Each lease file
       `<home>/.ai-sdlc-framework.leases/<token>.lease` is published atomically
       via **`publishExclusiveJson`** (write + `fsync` unique `.candidate`,
       atomic `fs.link(candidate, leasePath)`, unlink `.candidate` — never raw
       `wx` partial writes) using a schema directly compatible with
       `confirmedDead()` (`src/files.mjs:196-200`):
       ```json
       { "schemaVersion": 1, "token": "lease-...", "host": "<os.hostname()>", "pid": 12345, "cliHost": "claude", "acquiredAt": "..." }
       ```
     - **Request-scoped `AsyncLocalStorage` runtime lease bound to immutable
       runtime storage identity (`store.withRuntimeLease({ mutate }, fn)`):**
       Separate **storage identity** (`this.runtime` and derived canonical
       `storageHome = path.dirname(path.dirname(this.runtime))`, updated only by
       `Store.ready()`) from the display home path (`this.home`, used for
       `detailCommand` rendering). Always key leases, `.ai-sdlc-framework.leases/`,
       and `inspectHostOwnership()` on `storageHome` / `this.runtime` — NEVER on
       a post-construction mutated `this.home`! This preserves
       `test/summary-bounds.test.mjs:638-649` (`T-112`, which appends padding to
       `f.store.home` solely for 1,536-byte `detailCommand` boundary sizing
       without modifying `f.store.runtime`) so leases always protect the real
       runtime directory and never hit overlong-path errors before compaction.
       Acquire ONE lease at every top-level operational entry point — explicitly
       including the **outer `gate()`** entry point (`src/gate.mjs:872-898`,
       covering `evaluateGate()`, `recordUnmanagedInvocation()`, and
       `recordStageAdvisory()`), `handleHook`, `Store.init`, `prepareDecision`,
       `applyDecision`, `status`, `check`, `resume`, `acknowledgeContext`,
       `registerArtifact`, `synchronizeTestPlan`, `bindMember`,
       `prepareOperation`, `markDispatching`, `claimOperationDispatch`,
       `recordOperation`, `recordTests`, `importNormalizedResults`,
       `readTestEvidence`, `selectMaintenanceSource`, **and all exported
       `src/monitors.mjs` functions** (mutating: `associateMonitor`,
       `attachMonitor`, `claimMonitor`, `refreshMonitorCapabilities`,
       `beginPoll`, `observeMonitor`, `verifyMonitorLink`, `monitorNotice`,
       `interruptMonitor`, `pruneMonitor`, plus `withMonitorLocks`; read-only:
       `readMonitor`, `readActiveMonitor`, `readMonitorAssociation`,
       `dueMonitors`) — **before the first operational read** and release it in
       `finally` **after the final mutation**! Production callers MUST invoke
       `store.withRuntimeLease(...)` unconditionally (zero permissive fallback
       bypass in production code); the four existing programmatic test files
       that pass plain/spread mock `store` doubles (`test/effect-reconciliation.test.mjs:433,492,538`
       `T-107`, `test/hosted-configuration-proof.test.mjs:116`,
       `test/multiline-summary.test.mjs:48`, and ALL 8 plain-object doubles +
       7 spreads in `test/summary-bounds.test.mjs` `T-112`, including both
       successful `status` projections at lines `103, 364` and `check` error
       doubles at lines `55, 108, 112, 214, 449, 455`) preserve their adapter
       seams strictly via fixture-only `withRuntimeLease: async (_opts, fn) => fn()`
       or `Object.assign(Object.create(f.store), ...)` prototype inheritance. Track
       active leases via a module-level **`AsyncLocalStorage`**
       (`node:async_hooks`, zero dependencies) storing a
       `Map<canonicalRuntimePath, { leasePath, token, mutate, cliHost }>` per
       async request execution context (NEVER an instance-wide
       `_activeLeaseDepth` counter on `Store`, which would let concurrent async
       requests sharing one `Store` instance — such as
       `test/github-host-authority.test.mjs:272-287` — piggyback on a peer
       request's lease and lose protection when that peer's `finally` unlinks
       its file!):
       1. If the current `AsyncLocalStorage` request context already holds an
          active lease entry `existing` for `this.runtime`: **FIRST assert
          `existing.cliHost === this.cliHost`** (throwing `HOST_MISMATCH`
          immediately before invoking `fn()` if a nested operation attempts to
          access the same canonical runtime under a different `cliHost`, e.g.,
          a Claude `readMonitor()` nested inside a Copilot operation!); once
          host equality is confirmed, run `fn()` directly inside that enclosing
          request lease (zero nested reacquisition or maintenance deadlock for
          nested `store.transaction`, `updateJson`, `bindSession`,
          `clearAssurancePending`, etc.); if an outer read-only lease invokes a
          nested mutating call on an `'unowned'` home, perform the atomic
          `bootstrap.lock`-serialized `publishExclusiveJson` `host.json`
          bootstrap inside that held lease.
       2. Otherwise (top-level request or independent concurrent request on the
          same `Store` instance):
          - Run strictly read-only `inspectHostOwnership(storageHome)` FIRST
            (`Store.ready()` ALSO runs read-only ownership inspection before
            creating `sdlc/runtime/` so a foreign host NEVER creates
            directories or writes into the other host's home). If owner is the
            opposite host, fail closed immediately with `HOST_MISMATCH`.
          - Verify `<storageHome>/.ai-sdlc-framework.install.lock` is absent ->
            publish this request's own `<token>.lease` via
            `publishExclusiveJson` -> re-check `.ai-sdlc-framework.install.lock`
            is absent (Dekker/Peterson double-check; if maintenance lock
            appeared, unlink this lease and retry boundedly / fail `LOCK_BUSY`,
            failing open on hooks).
          - **Fresh-home atomic ownership bootstrap AND read-isolation guard
            (programmatic / pre-install `new Store(emptyHome, { cliHost })`):**
            Re-check `inspectHostOwnership(storageHome)` inside the live lease
            (tracking `observedUnowned = false`):
            - If owner matches `this.cliHost`: proceed;
            - If owner is the opposite host: unlink lease and throw
              `HOST_MISMATCH`;
            - If owner is `'unowned'` (fresh empty directory with no prior
              `install` and no legacy Copilot markers): acquire brief leaf lock
              `<storageHome>/.ai-sdlc-framework.leases/bootstrap.lock` (ONLY
              ever acquired when `host.json` is absent — zero contention once a
              home is owned — and always released strictly **before** `fn()`
              executes so it never nests with `registry.json.lock`!), re-check
              `inspectHostOwnership(storageHome)` inside `bootstrap.lock`:
              - If now owned by the opposite host: release `bootstrap.lock`,
                unlink lease, and throw `HOST_MISMATCH`;
              - If `mutate === true` and still `'unowned'`: atomically establish
                first-use ownership via
                `publishExclusiveJson(hostJsonPath, { schemaVersion: 1, owner: 'ai-sdlc-framework', host: this.cliHost })`,
                then release `bootstrap.lock` (if an `EEXIST` race occurred,
                re-read `host.json`, release `bootstrap.lock`, unlink lease, and
                throw `HOST_MISMATCH` if opposite host won);
              - If `mutate === false` and still `'unowned'`: set
                `observedUnowned = true` and release `bootstrap.lock` without
                writing `host.json`.
          - Execute `const result = await fn()` inside a fresh
            `AsyncLocalStorage.run(...)` scope binding `this.runtime -> {
            leasePath, token, mutate, cliHost: this.cliHost }`; **whenever
            `observedUnowned === true` (read-only lease started on an unowned
            home), re-verify `inspectHostOwnership(storageHome)` strictly AFTER
            `fn()` finishes while this lease is STILL held (preventing any
            concurrent `--purge` from deleting `host.json` mid-check!) BEFORE
            returning `result`** — if an opposite host established ownership
            while `fn()` was reading (e.g., racing `readMonitor` vs opposite-host
            `attachMonitor`), discard `result` and throw `HOST_MISMATCH`!
          - Unlink this request's own `leasePath` in `finally` (retrying
            boundedly on transient Windows `EPERM`/`EBUSY`).
     - **Maintenance draining AND post-drain ownership re-evaluation under
       `.ai-sdlc-framework.install.lock`:**
       Before mutating or removing `sdlc/runtime/`, maintenance acquires
       `<home>/.ai-sdlc-framework.install.lock` (using existing `withLock` /
       `recoverDeadLockGuarded` dead-lock recovery), scans
       `<home>/.ai-sdlc-framework.leases/*.lease` (skipping active transient
       `.candidate`/`.stale` files and reaping stale `.candidate` older than
       `INVALID_LOCK_STALE_MS`), reaps proven-dead PID leases via
       `recoverDeadLockGuarded` (`confirmedDead`), quarantines/reaps malformed
       or unparseable lease files older than `INVALID_LOCK_STALE_MS` after
       bounded Windows `competingWindowsLockRead` retries, waits boundedly
       (failing cleanly with `LOCK_BUSY` before deleting `sdlc/runtime/` if any
       live operational lease persists past the lock timeout), **AND THEN
       re-evaluates `inspectHostOwnership(home)` AFTER all active leases have
       drained immediately before performing any install, update, replacement,
       uninstall, or purge mutation**! Because an operational request that
       published its lease just before maintenance took `.install.lock` could
       have atomically claimed an unowned home for the opposite host while
       maintenance waited for leases to drain, this mandatory post-drain
       ownership re-check closes the race completely — rejecting newly
       established foreign ownership with `HOST_MISMATCH` without touching or
       deleting any file.
     - **Maintenance flows (no premature writes, no double-locking):**
       - `install` / `update`: run pure read-only `inspectHostOwnership(home)`
         before `.ai-sdlc-framework.install.lock`, acquire the lock, drain any
         active runtime leases, **re-verify `inspectHostOwnership(home)` after
         drain**, complete all preflight validations (`settings.json` and
         `CLAUDE.md` serialized size bounds), and journal `sdlc/runtime/host.json`
         and `sdlc/install-manifest.json` conditionally inside `installLocked`
         (only when bytes differ; zero premature `host.json` on preflight
         failure).
       - Ordinary `uninstall`: acquire `.ai-sdlc-framework.install.lock`, drain
         active leases, **re-verify `inspectHostOwnership(home)` read-only after
         drain** without calling `store.ready()` or creating `host.json`; retain
         existing `sdlc/runtime/` and `host.json`.
       - `install --purge-existing` (`cleanInstallOperation`): acquire the
         single `.ai-sdlc-framework.install.lock`, drain active runtime leases,
         **re-verify `inspectHostOwnership(home, { allowRedirectedParents: true })`
         read-only after drain**, run `purgeLocked`, then run replacement
         `installLocked`.
       - `uninstall --purge`: acquire `.ai-sdlc-framework.install.lock`, drain
         active runtime leases, **re-verify `inspectHostOwnership(home,
         { allowRedirectedParents: true })` after drain**, remove framework
         files + `sdlc/runtime/`, and best-effort remove empty
         `.ai-sdlc-framework.leases/` (with bounded Windows `EPERM`/`EBUSY`
         retries) after releasing `.ai-sdlc-framework.install.lock`.
     - **Global lock order (deadlock-free):**
       `request-scoped operational lease (or .ai-sdlc-framework.install.lock)`
       -> `registry.json.lock` -> `home work-item lock` -> `checkout-local Test
       Plan owner lock`.
   - **Legacy compatibility (including monitor-only Copilot homes):** If
     `<home>/sdlc/runtime/` already contains pre-Claude state (`registry.json`,
     `sessions/`, `work-items/`, **or standalone monitor state under
     `pipeline-monitors/`, `pipeline-monitor-associations/`, or
     `pipeline-monitor-notices/` including `archive/` subdirectories**, per
     `src/monitors.mjs:49-68,249-315` and `test/monitors.test.mjs:273-284`) or
     legacy Copilot markers (`hooks/sdlc.json` / Copilot block in
     `copilot-instructions.md`) without `sdlc/runtime/host.json`, runtime
     ownership resolves to `'copilot'` (and Copilot `update` / mutating runtime
     use stamps `host.json: 'copilot'`).
   - **Corrupt ownership vs Copilot `T-46` corrupt-manifest & redirected-parent
     purge recovery:**
     Separate **runtime host ownership** (`sdlc/runtime/host.json` + positive
     host-exclusive home markers) from **installation inventory**
     (`sdlc/install-manifest.json`), and add an explicit
     `{ allowRedirectedParents = false }` mode to `inspectHostOwnership(home,
     { allowRedirectedParents })` used **strictly** during explicitly authorized
     `uninstall --purge` and `install --purge-existing` (never during normal
     `install`, `update`, `uninstall`, or operational runtime access):
     - **Redirected-parent exception strictly for authorized purge (`T-46`
       preservation):** Before probing descendants inside `<home>/sdlc/` or
       `<home>/sdlc/runtime/`, when `allowRedirectedParents === true`, inspect
       literal parent entries via `fs.lstat()` first:
       - If `<home>/sdlc` is a symbolic link (`stat.isSymbolicLink()`), **do NOT
         traverse into `<home>/sdlc/*`** (skipping `sdlc/install-manifest.json`
         and `sdlc/runtime/*` so `readBytes()` never throws `PATH` on redirected
         parents, while still checking non-symlink top-level host markers such
         as `hooks/sdlc.json`, `copilot-instructions.md`, `CLAUDE.md`, and
         `settings.json` so a foreign host home with a symlinked `sdlc/` still
         fails `HOST_MISMATCH`!);
       - Else if `<home>/sdlc/runtime` is a symbolic link, **do NOT traverse
         into `<home>/sdlc/runtime/*`** (skipping `sdlc/runtime/host.json` and
         runtime subdirectories so `purgeLocked()` can unlink the symlinked
         `sdlc/runtime` entry itself via `purgeOwnedPath()` without following
         it, preserving `test/cli-install.test.mjs:863-871,897-905` verbatim,
         while still inspecting genuine `sdlc/install-manifest.json` and
         top-level markers!).
       - When `<home>/sdlc` and `<home>/sdlc/runtime` are genuine non-symlink
         directories, `sdlc/runtime/host.json` is probed normally and a
         malformed/unreadable `host.json` **continues to fail closed on all
         operations (including `--purge` and `--purge-existing`) with
         `INSTALL_CONFLICT`**.
     - If positive host ownership (from valid `host.json`, readable
       `install-manifest.json.host`, or host-exclusive markers such as
       `hooks/sdlc.json` / Copilot managed block vs Claude `CLAUDE.md` managed
       block / Claude `settings.json` framework handler) establishes the
       **other** host, reject with `HOST_MISMATCH` before any mutation or purge
       (including `--purge` and `--purge-existing`).
     - On ordinary `update` / `uninstall`, a corrupt or redirected
       `install-manifest.json` fails conservatively (`INSTALL_CONFLICT` /
       `preserved`).
     - On explicit `uninstall --purge` and `install --purge-existing`, preserve
       Copilot's existing `T-46` recovery guarantee
       (`test/cli-install.test.mjs:838-871,897-905`, `src/install.mjs:611-642`):
       when `install-manifest.json` is corrupt or redirected (or `<home>/sdlc` /
       `<home>/sdlc/runtime` is a symlinked redirect) **and** positive host
       ownership does not establish the other host (and genuine non-redirected
       `host.json` is valid for this host or absent), purge proceeds cleanly and
       unlinks redirected framework-owned links without following them!
4. **Operational command handoff for Claude (`init`, `resume`, `context ack`,
   `status`, `check`, `decision`, `coverage`):**
   - Rendered Claude `CLAUDE.md`, every rendered Claude skill that references
     the CLI, `{{DOCTOR_COMMAND}}`, and `detailCommand()` (`src/core.mjs:371-374`)
     ALL emit shell-valid installed-entry invocations (never bare `sdlc`,
     preventing collision with a Copilot-only WinGet/Homebrew `sdlc` launcher
     on `PATH`):
     - On POSIX / Git Bash: `'<node-executable>' '<claude-home>/sdlc/bin/sdlc.mjs' <cmd> --host claude --home '<claude-home>'`
     - On Windows PowerShell: `& '<node-executable>' '<claude-home>\sdlc\bin\sdlc.mjs' <cmd> --host claude --home '<claude-home>'`
       (using PowerShell's required call operator `&` with single-quoted literal
       paths).
   - `resolveSessionId(flags, cliHost, env = process.env)` resolves
     `flags.session ?? env.SDLC_SESSION_ID ?? (cliHost === 'claude' ? env.CLAUDE_CODE_SESSION_ID : undefined)`.
     Claude Code natively exposes `CLAUDE_CODE_SESSION_ID` to bash/tool
     subprocesses (`https://code.claude.com/docs/en/env-vars`), so normal
     Claude operational commands (`init`, `resume`, `context ack`, `status`,
     `decision`, `coverage`) work transparently across custom homes, restarts,
     and `/clear` without Copilot ever reading `CLAUDE_CODE_SESSION_ID`.
   - Generated detail/follow-up commands emitted by `src/checks.mjs` and
     `src/recovery.mjs` delegate to `detailCommand(..., store.cliHost)` so
     Claude commands emit valid native OS installed-entry invocations with
     `--host claude --home "<home>"` while Copilot's `sdlc <command> ...`
     output stays byte-for-byte unchanged.
5. **Custom `createStore` test hook (`src/cli.mjs:96-101`):**
   - Pass `(selectedHome, { cliHost })` to `createStore` (existing 1-argument
     Copilot test factories ignore the second argument and return a default
     `'copilot'` `Store`).
   - Validate both `sameNativePath(await canonicalPath(store.home), selectedHome)`
     and `store.cliHost === cliHost`.

### 3.3 Non-npm channel launcher guards (`packaging/standalone/runtime.mjs` & `cmd/sdlc-launcher/main.go`)

Both standalone entry paths — the Node runtime wrapper
(`packaging/standalone/runtime.mjs`) and the Windows native Go launcher used by
standalone Windows archives and WinGet (`cmd/sdlc-launcher/main.go:41-44,125,137-165`,
which invokes `node.exe` + `package/bin/sdlc.mjs` directly without calling
`runtimeMain()`) — enforce Copilot-only isolation **without** injecting extra
`--host copilot` arguments onto forwarded `args`, preserving existing exact
argument-forwarding assertions in `test/winget-launcher-native.test.mjs:92-97,115`
and `test/standalone-runtime.unit.test.mjs:205-213` and relying on `src/cli.mjs`'s
mandatory strict `'copilot'` default whenever `--host` is omitted:

1. **Windows native Go launcher (`cmd/sdlc-launcher/main.go`):**
   - Validate raw `args` (up to `--`) **before `findNode()`**
     (`cmd/sdlc-launcher/main.go:125,137-165`): scan for `--host`
     (`--host <val>` or `--host=<val>`). If any value other than `'copilot'` is
     supplied, write
     `sdlc: standalone distribution supports GitHub Copilot CLI only\n` to
     stderr and exit `1` natively without probing or spawning Node.
   - Forward exact `args` unchanged (preserving
     `assert.deepEqual(output.args, args)`). Because the Go launcher performs
     no channel activation or home writes itself, foreign-home rejection on an
     omitted or `--host copilot` call pointing at a Claude home via `--home` or
     `COPILOT_HOME` is delegated cleanly to the launched framework CLI
     (`HOST_MISMATCH` structured JSON + exit `4` before any mutation).
2. **Standalone runtime (`packaging/standalone/runtime.mjs`):**
   - In **both** `launch` and `install-channel` (including `--channel-only`):
     1. Immediately after `const { flags } = parseArguments(args)`, reject any
        explicit `--host` value other than `'copilot'` with plain stderr +
        exit `1` (strictly Copilot-only message; never enables or advertises
        Claude installation):
        ```js
        if (flags.host !== undefined && flags.host !== 'copilot') {
          throw new Error('Standalone distribution supports GitHub Copilot CLI only');
        }
        ```
     2. Resolve the canonical channel `layout` via `validateChannelHome(...)`
        first (`packaging/standalone/runtime.mjs:110-117,268-305`), then run a
        read-only host-ownership pre-check on `layout.home`
        (`assertCopilotChannelHome(layout.home)`) inspecting
        `sdlc/runtime/host.json`, readable `install-manifest.json.host`, and
        positive Claude markers (`CLAUDE.md` managed block / Claude
        `settings.json` framework handler) **BEFORE `activateChannel()`** —
        rejecting any Claude-owned home (including on
        `install-channel --channel-only`) with plain stderr + exit `1` before
        channel activation or any disk mutation.
     3. Forward exact arguments unchanged (keeping `[action, '--home', home]`
        intact for `test/standalone-runtime.unit.test.mjs:205-213`), relying on
        `src/cli.mjs`'s strict `'copilot'` default whenever `--host` is omitted.
3. Keep standalone, Homebrew, and WinGet help text, manifests, and packaging
   scripts strictly Copilot-only (`AC-222.2`).

## 4. Installation layout, asset rendering, and `settings.json` state machine

### 4.1 Installed file layout per host

**Claude Code home (`<claude-home>` = `$CLAUDE_CONFIG_DIR` or `~/.claude`):**

- `CLAUDE.md` — shared user memory file; framework owns **only** the delimited
  block `<!-- ai-sdlc-framework:start -->` … `<!-- ai-sdlc-framework:end -->`,
  preserving all unrelated user instructions outside the markers.
- `settings.json` — shared user settings file; framework owns **only** its 9
  exact exec-form hook handlers inside `settings.json.hooks.<Event>` (§4.3, §5.1).
- `skills/<name>/SKILL.md` — 5 personal skills (`sdlc`, `sdlc-requirements`,
  `sdlc-test-design`, `sdlc-technical-design`, `sdlc-coding`) rendered with
  Claude host prose and explicit `--host claude --home "<claude-home>"` flags.
- `sdlc/` — framework runtime (`bin/sdlc.mjs`, `src/*.mjs` including
  `hosts.mjs`, `claude-settings.mjs`, `claude-review.mjs`, `src/github/*.mjs`,
  `package.json`), `instructions/*.md`, `templates/*`, `lifecycle-intent.md`,
  `cli.md` (derived from `docs/reference/cli.md`), `provider-adapters.md`,
  `github-adapters.md`, `install-manifest.json`, and host-local `runtime/`
  (including durable `runtime/host.json`).

**Strictly excluded from `<claude-home>`:** `copilot-instructions.md`,
`hooks/sdlc.json`, any `.claude-plugin/` manifest.
**Strictly excluded from `<copilot-home>`:** `CLAUDE.md`, `settings.json`.

### 4.2 Host-scoped asset rendering (`src/install.mjs`)

Keep **path substitution** and **prose substitution** strictly separate so path
JSON-quoting (`JSON.stringify`) is never applied to prose tokens:

- `renderPathTokens(text, pathMap)` — replaces path markers (`{{NODE_EXECUTABLE}}`,
  `{{SDLC_ENTRY}}`, `{{SDLC_HOME}}`, `{{*_INSTRUCTIONS}}`,
  `{{LIFECYCLE_INTENT_INSTRUCTIONS}}`) using `JSON.stringify(value).replaceAll('`', '\\u0060')`
  (unchanged from current `src/install.mjs:253-260`).
- `renderHostProse(text, proseMap)` — replaces host prose tokens with plain
  UTF-8 strings supplied by `src/hosts.mjs`:

| Token | `copilot` value | `claude` value |
| --- | --- | --- |
| `{{HOST_NAME}}` | `Copilot` | `Claude Code` |
| `{{HOST_CLI_FULL}}` | `GitHub Copilot CLI` | `Claude Code CLI` |
| `{{HOST_HOME_LABEL}}` | `Copilot home` | `Claude config home` |
| `{{REVIEW_COMMAND}}` | `` `/review` `` | `` `/code-review` (alias `/review`) `` |
| `{{REVIEW_COMMAND_SHORT}}` | `` `/review` `` | `` `/code-review` `` |
| `{{REVIEW_CLI_COMMAND}}` | `` GitHub Copilot CLI `/review` `` | `` Claude Code `/code-review` (alias `/review`) `` |
| `{{HOST_CLI_FLAGS}}` | `""` (empty) | `--host claude --home "<claude-home>"` |
| `{{DOCTOR_COMMAND}}` | `` `sdlc doctor` `` | Shell-valid installed-entry command: POSIX/Git Bash `'<node-executable>' '<claude-home>/sdlc/bin/sdlc.mjs' doctor --host claude --home '<claude-home>'`; Windows PowerShell `& '<node-executable>' '<claude-home>\sdlc\bin\sdlc.mjs' doctor --host claude --home '<claude-home>'`. |
| `{{HOST_INPUT_GUIDANCE}}` | `""` | Concise note directing approvals/overrides through a direct user prompt (`UserPromptSubmit`, not `AskUserQuestion`) and instructing `/code-review` users to explicitly target `<comparisonBase>..HEAD` plus uncommitted working-tree and untracked candidate files whenever default `/code-review` scoping may differ (e.g., pushed branches on Opus 5, stacked branches on v2.1.347+, or untracked files; `--include-nits --include-pre-existing` on Claude Code `>=2.1.339`). |

**Exact rendering scope (6 files only):**

1. `assets/instructions.md` -> `copilot-instructions.md` / `CLAUDE.md`
   (`renderHostProse` + `renderPathTokens`; Claude block defines the installed
   Node executable + `<claude-home>/sdlc/bin/sdlc.mjs` + `--host claude --home "<claude-home>"`
   invocation rule so every skill inherits it without bare `sdlc` calls)
2. `assets/lifecycle-intent.md` -> `sdlc/lifecycle-intent.md`
   (`renderHostProse`)
3. `assets/skills/sdlc/SKILL.md` -> `skills/sdlc/SKILL.md`
   (`renderHostProse` + `renderPathTokens`, rendering explicit installed Node +
   entry + `--host claude --home "<claude-home>"` for every CLI subcommand)
4. `assets/skills/sdlc-coding/SKILL.md` -> `skills/sdlc-coding/SKILL.md`
   (`renderHostProse` + `renderPathTokens`)
5. `assets/skills/sdlc-test-design/SKILL.md` -> `skills/sdlc-test-design/SKILL.md`
   (`renderHostProse` + `renderPathTokens`)
6. `assets/templates/test-plan.md` -> `sdlc/templates/test-plan.md`
   (`renderHostProse`)

All other skills (`sdlc-requirements`, `sdlc-technical-design` — neither of
which invokes bare `sdlc` subcommands directly) receive `renderPathTokens` as
today and inherit `CLAUDE.md`'s installed-entry contract; all 5 focused
engineering guides (`assets/instructions/*.md`) and other templates are copied
verbatim via `canonicalInstalledText` (preserving
`test/cli-install.test.mjs:163-166`); `assets/hooks/sdlc.json` stays untouched;
and `docs/reference/cli.md` remains the single canonical CLI reference rebased
into `sdlc/cli.md` (`src/install.mjs:304-312`, no `assets/cli.md`). For
`cliHost === 'copilot'`, every rendered file remains byte-equivalent to
baseline. Update `test/instructions.test.mjs:157-165` to assert host-specific
phrases (`restart Copilot` / `restart Claude Code`) on rendered
`distribution()` output for both hosts while keeping shared advisory assertions
intact.

### 4.3 Shared `settings.json` per-handler ownership and journaled rollback (`src/claude-settings.mjs`)

`src/claude-settings.mjs` manages framework hook handlers inside shared
`<claude-home>/settings.json` while reusing `src/install.mjs`'s existing
`changes`/`applied` compare-before-write & compare-before-rollback journal
(`src/install.mjs:374-403`) — no second rollback system is introduced.

1. **Literal symlink pre-check, strict preflight validation, and output size
   bound (read-only):**
   - Inspect `<claude-home>/settings.json` via `purgeOwnedPath(store.home, 'settings.json')`
     and `fs.lstat()` **before** canonical resolution, rejecting any symlink or
     non-regular file with `PATH` / `INSTALL_CONFLICT` (`safePath` resolves
     in-home symlinks, so pre-check must precede resolution).
   - If absent, snapshot `before = null`, `data = {}`, `existed = false`.
   - If present, read bounded UTF-8 (`LIMITS.artifact`, **4 MiB**) via
     `readBytes`, parse with `JSON.parse`, and reject immediately with
     `SdlcError('SETTINGS_INVALID', ...)` without mutating disk if JSON is
     invalid, root is not a plain object, `data.hooks` is present and not a
     plain object, any target event entry in `data.hooks` is present and not an
     array, or any matcher-group element is not a plain object or lacks an
     array `hooks` field.
   - During `planSettingsInstall` and `installLocked` preflight (BEFORE any
     file write):
     - Read existing `CLAUDE.md` with explicit `LIMITS.artifact` (**4 MiB**,
       overriding `readBytes`'s 1 MiB default at `src/files.mjs:85`) and verify
       both `Buffer.byteLength(nextSettingsJson, 'utf8') <= LIMITS.artifact`
       AND `Buffer.byteLength(nextInstructions, 'utf8') <= LIMITS.artifact`,
       failing cleanly with `SdlcError('CAPACITY', ...)` before any write so
       rollback's `readBytes(target, LIMITS.artifact)` can never abort due to
       size growth (`src/install.mjs:346-351,376-403`).
   - **Conditional journaled writes including `install-manifest.json` and
     `host.json` (preserving zero-change no-op reinstalls) + isolated rollback
     (`src/install.mjs:374-403`):**
     - Retain original provenance metadata (`instructionsOriginallyExisted`
       and unified `manifest.claudeHooks` container-provenance fields
       `settingsExistedBeforeInstall`, `preExistingHooksContainer`,
       `preExistingEventArrays`) verbatim from `previous` across reinstalls and
       updates so an unchanged reinstall produces byte-identical serialized
       `nextHostBytes` and `nextManifestBytes`.
     - Append `sdlc/runtime/host.json` to `changes` **only** when its bytes
       differ from on-disk bytes (or file is absent).
     - Construct `nextManifestBytes` during preflight and append
       `sdlc/install-manifest.json` as the **final entry of `changes`** (wrapped
       with `observeInstallPhase('manifest', ...)`) **only** when
       `changes.length > 0` OR `!previousManifestBytes?.equals(nextManifestBytes)`!
       Exclude `sdlc/install-manifest.json` and `sdlc/runtime/host.json` from
       the user-facing returned `changedFiles` list so an unchanged reinstall
       strictly returns `changedFiles: []` (`test/cli-install.test.mjs:150`,
       `scripts/verify-package.mjs:332-333`) while BOTH files still participate
       in compare-before-write & compare-before-rollback whenever written!
     - Track `inFlightChange` before calling `atomicWrite` / `unlink`, so on
       failure rollback inspects `[...applied, inFlightChange].reverse()`
       (closing the `atomicWrite` post-rename / pre-`applied.push` window on
       every file including `install-manifest.json`).
     - Wrap each per-file rollback check/restore in its own `try/catch` so a
       read/size error on one concurrently-modified file records a
       `rollbackFailures` entry without aborting restoration of earlier
       unrelated files; rollback restores `change.before` **only** when current
       on-disk bytes equal `change.content` (protecting concurrent user edits
       in `preservedConcurrentEdits`). Rollback is best-effort
       compare-before-restore recovery, not hardware-transactional ACID.
2. **Exact per-handler + matcher ownership and pre-existing container
   provenance (zero non-schema keys in `settings.json`):**
   - Never inject custom properties into `settings.json`.
   - Store exact per-handler ownership records and pre-existing empty-container
     provenance in `install-manifest.json` (`schemaVersion: 1`, optional fields
     backward-compatible with pre-Claude Copilot manifests):
     ```json
     "host": "claude",
     "instructionsFile": "CLAUDE.md",
     "claudeHooks": {
       "settingsExistedBeforeInstall": true,
       "preExistingHooksContainer": true,
       "preExistingEventArrays": ["PreToolUse"],
       "entryPath": "<claude-home>/sdlc/bin/sdlc.mjs",
       "handlers": [
         {
           "event": "PreToolUse",
           "matcher": null,
           "handlerDigest": "<sha256(canonical(handler))>"
         }
       ]
     }
     ```
   - Normalize effective group matcher via `normalizeMatcher(group.matcher)`:
     omitted, `""`, or `"*"` normalizes to `null` (catch-all); any narrowed
     pattern (such as `"Edit"`) normalizes to its exact trimmed string.
   - **Handler classification (per registered event, enumerating ALL
     framework-signature candidates BEFORE deciding ownership so a valid
     handler can NEVER conceal a modified or narrowed duplicate):**
     - First scan **every** matcher group and handler across `hooks.<Event>` and
       collect ALL framework-owned candidates: any handler matching EITHER
       recorded `handlerDigest` OR the framework's exact installed hook command
       (`handler.type === 'command'` AND exact exec-form `args[0]` matches
       `<claude-home>/sdlc/bin/sdlc.mjs` or `manifest.claudeHooks.entryPath` via
       `sameNativePath` AND `args[1]` is strictly `'gate'` or `'hook'`, or
       literal parsed shell form invoking `<exact-entry> (gate|hook) ...`). Never
       use loose substring matching and never claim a user hook invoking another
       CLI subcommand such as `sdlc status` or `sdlc doctor`.
     - **Healthy unchanged ownership (`candidates.length === 1` AND that single
       candidate has BOTH `canonical(handler)` digest === recorded
       `handlerDigest` AND `normalizeMatcher(group.matcher) === recorded.matcher`):**
       Unambiguously unchanged framework-owned handler. Adding an unrelated user
       handler to the same catch-all matcher group or reordering groups leaves
       `candidates.length === 1`, `handlerDigest`, and `matcher` intact (zero
       false conflicts).
     - **Multiple candidates (`candidates.length > 1`, whether identical
       duplicates OR one exact handler plus a second modified/narrowed
       duplicate):** Ambiguous/conflicting ownership -> `doctor` flags a
       duplicate-registration finding, `update` rejects preflight with
       `INSTALL_CONFLICT` without partial overwrite, and ordinary `uninstall`
       leaves all ambiguous candidates untouched, records
       `settings.json:ambiguous-hook:<Event>` in `preserved`, AND preserves the
       owned runtime dependency set below if any retained handler still
       references `<claudeHome>/sdlc/` (never deleting only the exact one and
       leaving a broken hook behind!).
     - **Single drifted candidate (`candidates.length === 1` with modified
       handler digest OR narrowed group `matcher`, e.g., `"Edit"`):**
       - `doctor`: reports registration integrity failure.
       - `update`: fails preflight with `INSTALL_CONFLICT` without partial
         overwrite.
       - Ordinary `uninstall`: leaves the drifted handler untouched, adds
         `settings.json:modified-hook:<Event>` to `preserved`, retains its
         record in `install-manifest.json`, retains `sdlc/runtime/`, AND
         preserves the owned runtime dependency set below if the retained
         handler still references `<claudeHome>/sdlc/`.
     - **Runtime-dependency preservation during ordinary `uninstall --host claude`
       (never leaving broken hooks pointing at deleted scripts):** Before
       unlinking any owned runtime files (`sdlc/package.json`, `sdlc/bin/**`,
       `sdlc/src/**`), ordinary `uninstall --host claude` inspects the
       post-removal `settings.json` state (or detects a symlinked
       `settings.json` that cannot be safely inspected/cleaned). Whenever
       `settings.json` is symlinked OR any retained modified/ambiguous hook
       handler still references `<claudeHome>/sdlc/` (or cannot be proven
       independent of `<claudeHome>/sdlc/bin/sdlc.mjs`), ordinary `uninstall`
       **preserves the complete runtime dependency set** (`sdlc/package.json`,
       `sdlc/bin/**`, `sdlc/src/**`, plus `sdlc/install-manifest.json` updated
       with all `remaining` hashes so a later uninstall removes them cleanly
       once the user edits/removes the custom hook), sets **`uninstalled:
       false`** (matching `src/install.mjs:469`), lists both the retained hook
       entries and the preserved runtime files in `preserved`, and returns an
       explicit `reason` explaining which retained hook(s) kept the runtime
       intact and how to complete removal (edit/remove the custom hook in
       `settings.json` and re-run `uninstall`, or run `uninstall --purge`).
     - **Explicit `uninstall --purge` / `install --purge-existing`:** removes
       ALL framework-signature candidates (whether exact, modified, narrowed, or
       duplicated) and all owned runtime files, preserving every unrelated user
       handler even inside the same matcher group and preserving non-hook
       `sdlc status` hooks.
     - **Zero candidates (`candidates.length === 0`):** On `update`, re-adds the
       missing framework hook cleanly; if `install-manifest.json` is absent or
       corrupt during `update` / ordinary `uninstall`, fails conservatively with
       `INSTALL_CONFLICT` / preserves `settings.json` untouched (`reason: 'No
       ownership manifest was present.'`).
     - **Container pruning during `uninstall` / `--purge`:** remove an empty
       matcher-group only when it became empty by removing framework handlers;
       remove an empty `hooks.<Event>` array **only** if `<Event>` is NOT in
       `preExistingEventArrays`; remove an empty `hooks` object **only** if
       `!preExistingHooksContainer`; and delete `settings.json` **only** if
       `!settingsExistedBeforeInstall` and the resulting object is `{}`
       (preserving pre-existing empty containers verbatim!).
3. **Operation matrix (all under `.ai-sdlc-framework.install.lock`: read-only host ownership pre-check -> acquire lock -> drain `.ai-sdlc-framework.leases/` -> mandatory post-drain host ownership re-check immediately before any mutation or purge):**

| Operation | Unrelated keys, pre-existing empty containers & same-event user hooks | Unchanged framework-owned files & handlers | Modified / narrowed-matcher / ambiguous framework-owned file or handler | `settings.json` lifecycle | `sdlc/runtime/` & `host.json` |
| --- | --- | --- | --- | --- | --- |
| `install` / `update` | Preserved verbatim (including sibling handlers in same catch-all group) | Replaced in place via `changes` journal (idempotent; zero duplicates) | Preflight `INSTALL_CONFLICT`; zero files modified | Preflight size check (`<= 4 MiB`); compare-before-write via `installLocked` journal; rollback restores **only** if bytes still equal installer-written content (concurrent edits reported in `preservedConcurrentEdits` inside `INSTALL_FAILED`) | **Preserved**; `host.json` journaled after preflight |
| Ordinary `uninstall` | Preserved verbatim | Removed cleanly **except** owned runtime dependencies (`sdlc/package.json`, `sdlc/bin/**`, `sdlc/src/**`, `sdlc/install-manifest.json`) are preserved whenever a retained hook in `settings.json` (or symlinked `settings.json`) still depends on `<claudeHome>/sdlc/`, returning `uninstalled: false` with explicit `preserved` + `reason`; only framework-created empty matcher-groups / event arrays / `hooks` pruned | Preserved and reported in `preserved` (never overwritten or purged; keeps dependent runtime files intact so retained hooks do not crash) | Deleted **only** if `!settingsExistedBeforeInstall` and resulting object is `{}` | **Retained** (including `host.json`) |
| `uninstall --purge` | Preserved verbatim (user handler in shared matcher-group & non-hook `sdlc status` hooks kept) | Removed cleanly | Removed cleanly (even if modified, narrowed matcher, or manifest corrupt/missing — preserving Copilot `T-46` corrupt-manifest purge whenever host ownership is not the other host) | Framework-created empties pruned; deleted **only** if manifest recorded `settingsExistedBeforeInstall === false` and resulting object is `{}` (retain `{}` if manifest missing/corrupt) | **Removed** (including `host.json`) |
| `install --purge-existing` (`cleanInstall`) | Preserved verbatim | Irreversibly purged first under single `installLock`, then freshly installed | Purged (preserving Copilot `T-46` corrupt-manifest recovery), then freshly installed | Purged and rewritten with fresh 9-event entries; passes `doctor`. If replacement install fails after purge, throws `INSTALL_FAILED` with `{ purgedExisting: true, purge, causeCode }` truthfully (matching `src/install.mjs:420-461` and `test/cli-install.test.mjs:968-987`). | **Removed**, fresh runtime + `host.json` created during replacement install |

### 4.4 `doctor` and packaged documentation verification

- `doctorOperation(store)` resolves `cliHost`, verifies host ownership
  (`install-manifest.json` and `sdlc/runtime/host.json`), checks every
  `manifest.files` hash and the managed block in `host.instructionsFile`
  (`CLAUDE.md` vs `copilot-instructions.md`), and for `cliHost === 'claude'`
  additionally inspects `settings.json` (read-only) to verify:
  - All 9 framework-owned hook handlers exist with exact recorded digests **and**
    expected catch-all effective matcher (`matcher: null`) (**registration
    integrity**);
  - Locally observable hook-policy settings in user `<claude-home>/settings.json`
    are reported accurately as diagnostic `findings` without modifying user
    settings:
    - `settings.disableAllHooks === true`: active user-scope hook-disable
      finding;
    - `settings.allowManagedHooksOnly === true`: reported separately as an
      **unsupported-scope setting** (Anthropic documents `allowManagedHooksOnly`
      is honored only in managed/enterprise settings, not personal
      `settings.json`: `https://code.claude.com/docs/en/settings-reference#allowmanagedhooksonly`),
      while actual enterprise/managed policy enforcement remains explicitly
      reported as `unverified` offline.
- `doctor` retains the existing separation between diagnostic `findings` (exit
  `0`) and fatal execution errors, separates registration integrity from live
  effectiveness (`unverified` offline), and includes honest host capability
  disclosures (`host: 'copilot' | 'claude'`, minimum Claude Code version
  `>=2.1.295` for `"onFailure": "continue"`, `UserPromptSubmit` host-initiated
  turn boundary, `AskUserQuestion` exclusion from authority credit, and
  user-attested `/code-review` boundary).
- `checkPackagedDocumentation(files, { managedInstructions, instructionsFile })`
  verifies packaged markdown links rooted at `CLAUDE.md` for Claude installs
  and `copilot-instructions.md` for Copilot installs.

## 5. Native Claude Code hook contract, tool normalization, and provenance

### 5.1 Registered hook events, exec-form schema, and `"onFailure": "continue"`

Register **9** Claude Code hook events in `settings.json` (preserving Copilot's
exact **8** `HOOK_EVENTS` in `hooks/sdlc.json` unchanged):

| Claude Code event | Matcher | CLI `args` elements (command strictly at index 1) | Internal event |
| --- | --- | --- | --- |
| `SessionStart` | omitted (all) | `"<entry>", "hook", "sessionStart", "--host", "claude", "--home", "<claude-home>"` | `sessionStart` |
| `UserPromptSubmit` | omitted | `"<entry>", "hook", "userPromptSubmitted", "--host", "claude", "--home", "<claude-home>"` | `userPromptSubmitted` |
| `PreToolUse` | omitted (all) | `"<entry>", "gate", "--host", "claude", "--home", "<claude-home>"` | `gate` |
| `PostToolUse` | omitted (all) | `"<entry>", "hook", "postToolUse", "--host", "claude", "--home", "<claude-home>"` | `postToolUse` |
| `PostToolUseFailure` | omitted (all) | `"<entry>", "hook", "postToolUseFailure", "--host", "claude", "--home", "<claude-home>"` | `postToolUseFailure` |
| `PermissionDenied` | omitted (all) | `"<entry>", "hook", "permissionDenied", "--host", "claude", "--home", "<claude-home>"` | `permissionDenied` |
| `PreCompact` | omitted (all) | `"<entry>", "hook", "preCompact", "--host", "claude", "--home", "<claude-home>"` | `preCompact` |
| `Stop` | omitted | `"<entry>", "hook", "agentStop", "--host", "claude", "--home", "<claude-home>"` | `agentStop` |
| `SessionEnd` | omitted (all) | `"<entry>", "hook", "sessionEnd", "--host", "claude", "--home", "<claude-home>"` | `sessionEnd` |

- **Argument ordering invariant (`bin/sdlc.mjs:3`):** The hook launcher detects
  fail-open hook mode by checking whether `process.argv` at index 2 is
  `'gate'` or `'hook'`. Every rendered `args` entry places `"gate"` or `"hook"`
  strictly at `args` index 1 (`process.argv` index 2), BEFORE `--host` and
  `--home`. Passing `--host` before `gate`/`hook` is unsupported for fail-open
  launcher mode.
- **Why `PreSkillShellCommand` is not registered:** Official Claude Code docs
  mark `PreSkillShellCommand` as v2.1.332+, older versions show an unknown
  event warning, and our 5 skills do not use inline shell-command injection.

**Exec form (`command` + `args`) WITH `"onFailure": "continue"` (`AC-224.1`):**

Each rendered matcher-group in `settings.json.hooks.<Event>` has the exact shape:

```json
{
  "hooks": [
    {
      "type": "command",
      "command": "<resolved-node-executable>",
      "args": [
        "<claude-home>/sdlc/bin/sdlc.mjs",
        "gate",
        "--host",
        "claude",
        "--home",
        "<claude-home>"
      ],
      "onFailure": "continue"
    }
  ]
}
```

Per Anthropic's Claude Code Hooks reference (`https://code.claude.com/docs/en/hooks`)
and Code Mode documentation (`https://code.claude.com/docs/en/code-mode#tool-call-ran-after-a-hook-failed`):

- Exec form (`command` + `args`) spawns `node` / `node.exe` directly with no
  shell, handling spaces in both the Node executable and `<claude-home>` across
  macOS, Linux, and Windows and avoiding shell-form Git Bash startup traps on
  Windows.
- Anthropic documents that on Claude Code `v2.1.329+` in Code Mode, a timed-out
  `PreToolUse` command hook with `onFailure` unset can **refuse the tool call**;
  explicitly setting `"onFailure": "continue"` instructs Claude Code to let
  the action proceed through normal permissions on hook failure, startup error,
  or timeout.
- **Supported Claude Code version floor & honest host boundary:** `"onFailure"`
  requires **Claude Code `>=2.1.295`** (and Code Mode fail-open timeout
  handling on `>=2.1.329`). Offline tests verify the exact registered handler
  schema and framework stdout/exit behavior (`{}` + exit `0`), while live host
  startup/timeout enforcement remains host-controlled and unverified offline.

### 5.2 Host-aware hook stdout protocol (`formatHookOutput`)

Official Claude Code hook documentation requires **one single JSON object** on
stdout (multi-line NDJSON fails JSON parsing), treats non-JSON stdout on
`PreCompact` as compaction instructions, and uses `Stop` decision control to
continue turns when non-empty control fields are returned. Returning `{}` on
`Stop` is therefore a **deliberate framework non-blocking policy** (never
forcing unsolicited turn continuation).

`formatHookOutput(cliHost, command, internalEvent, result)` in `src/hosts.mjs`
enforces exact per-host output:

| `cliHost` | Command / Event | Result shape | Exact stdout (always exit `0`) |
| --- | --- | --- | --- |
| `copilot` | `gate` | `result.advisory && result.advisoryReason` | `{"type":"progress","message":"AI SDLC advisory: ..."}\n{}\n` (unchanged NDJSON) |
| `copilot` | `gate` | `result.unmanaged` or `{}` | `{}\n` (unchanged) |
| `copilot` | `hook` | any | `JSON.stringify(result) + "\n"` (unchanged) |
| `claude` | `gate` (`PreToolUse`) | `result.advisory && result.advisoryReason` | `{"systemMessage":"AI SDLC advisory: <msg>","hookSpecificOutput":{"hookEventName":"PreToolUse","additionalContext":"AI SDLC advisory: <msg>"}}\n` (no `permissionDecision`, no `decision`, no `continue: false`) |
| `claude` | `gate` (`PreToolUse`) | `result.unmanaged` or `{}` | `{}\n` |
| `claude` | `hook` (`sessionStart`, `postToolUse`, `postToolUseFailure`) | `result.additionalContext` present | `{"hookSpecificOutput":{"hookEventName":"<SessionStart\|PostToolUse\|PostToolUseFailure>","additionalContext":"<text>"}}\n` |
| `claude` | `hook` (`userPromptSubmitted`, `permissionDenied`, `preCompact`, `agentStop`, `sessionEnd`, or empty) | any | `{}\n` (deliberate silent fail-open policy; never `retry: true` on `PermissionDenied`, never turn continuation on `Stop`) |
| Either | Any uncaught error in `gate` or `hook` | thrown error | `{}\n` + exit `0` (`failOpen` in `bin/sdlc.mjs`) |

`bin/sdlc.mjs` NEVER emits `permissionDecision` (`allow`, `deny`, `ask`, or
`defer`), top-level `decision: "block"`, `continue: false`, or exit code `2` on
any hook path. Note that fail-open stdout prevents blocking the CLI tool call
on error; it does not roll back state already durably persisted by earlier
completed hook transactions (`src/hooks.mjs:65`).

### 5.3 Payload normalization, tool mapping, and framework command recognition

In `normalizeHook(payload, { cliHost = 'copilot' } = {})` (`src/gate.mjs`):

- Extract Claude snake_case fields alongside existing Copilot camelCase /
  PascalCase fields: `session_id`, `cwd`, `prompt`, `tool_name`, `tool_input`,
  `tool_response` (mapped into `toolResult` when `cliHost === 'claude'`),
  `tool_use_id` (`toolUseId`), `error` (`toolError`), `is_interrupt`
  (`isInterrupt`), `hook_event_name` (`hookEventName`), `agent_id` (`agentId`),
  `agent_type` (`agentType`), `source`, `reason`, `trigger`, `origin`,
  `is_synthetic` (`isSynthetic`), `cron_id` (`cronId`), `schedule_id`
  (`scheduleId`), `sender_session_id` (`senderSessionId`), `task_id`
  (`taskId`), `background_tasks`, and
  `Boolean(tool_input?.run_in_background)` (`background`).
- Call `normalizeToolName(rawName, { shellHint, cliHost })` consistently across
  `src/gate.mjs`, `src/operations.mjs`, and `src/host-invocations.mjs`:
  - `Read` -> `'view'`, `Write` -> `'create'`, `Edit` / `MultiEdit` -> `'edit'`,
    `NotebookEdit` -> `'edit'` (with `args.notebook_path` included in
    `affectedPaths`), `Glob` -> `'glob'`, `Grep` -> `'grep'`,
    `WebFetch` -> `'web_fetch'`, `WebSearch` -> `'web_search'`,
    `AskUserQuestion` -> `'ask_user'` (read-only; **non-crediting** on Claude),
    `PowerShell` -> `'powershell'`.
  - `Bash` on `win32`: returns `'bash'` when `cliHost === 'claude'` (Claude
    Code exposes `Bash` strictly for Git Bash and registers `PowerShell`
    separately); remains `'ambiguous-shell'` when `cliHost === 'copilot'`
    (default) unless `shellHint` disambiguates it.
  - **Command-backed Claude `Monitor` tool (`https://code.claude.com/docs/en/hooks#match-monitor-commands`):**
    When `cliHost === 'claude'`, `tool_name === 'Monitor'`, and
    `typeof tool_input?.command === 'string'`, classify it as an **unmanaged
    asynchronous shell-capable request** for provenance-guard accounting ONLY
    (inspecting `tool_input.command` through `inputHookInvocationEvent` and
    recording an `unmanagedInputHookRequests` guard entry with
    `background: true` — never granting managed execution authority).
    Non-command `Monitor` sources (without `tool_input.command`) remain
    ordinary unmanaged non-shell tools.
  - Unknown tools (`Agent`, `Skill`, `LSP`, `mcp__*`, etc.) remain unmapped and
    classify as unmanaged in `gate.mjs` without blocking.
- **Framework CLI recognition in `src/gate.mjs` & `src/platform.mjs` (`FRAMEWORK_COMMANDS` + narrow PowerShell call operator):**
  - Add `'coverage'` to `FRAMEWORK_COMMANDS` (`src/gate.mjs:42-45`) so
    `coverage prepare` and `coverage inspect` classify as trusted framework
    bookkeeping instead of unmanaged shell commands (`src/hooks.mjs:192-212`).
  - Keep general `powerShellWords(command)` (`src/platform.mjs:78-82`) strictly
    unchanged (preserving `test/platform.test.mjs:67-75` verbatim). Export a
    pure, narrow tokenizer **`parsePowerShellCallInvocation(command)`**
    decoupled from entry-path authorization: it accepts ONLY a trimmed string
    beginning with `& ` followed by a single simple invocation of literal
    single/double-quoted path/flag tokens with zero shell operators/expansions
    (`[;&|<>$\n\r]`), allowing literal parentheses/non-ASCII characters inside
    quoted path tokens (such as `C:\Program Files (x86)\...`).
  - **Call-site ordering & decoupled entry authorization
    (`src/gate.mjs:435-439,586-608,670-708`, `src/hooks.mjs:179-185`):**
    Because `PostToolUse` / `PostToolUseFailure` (`src/hooks.mjs:179-185`)
    routes completion classification directly through **`classifyTool()`**, run
    `parsePowerShellCallInvocation(command)` BEFORE the earlier ASCII and
    `/[(){}@]/u` expression checks and pass the tokenized `words` into:
    1. Framework CLI command matching (`words[0]` resolves to Node and
       `words[1]` resolves via `sameNativePath` to `FRAMEWORK_ENTRY` or
       `<home>/sdlc/bin/sdlc.mjs`) in `evaluateGate()`, `classifyTool()`, and
       `inputHookInvocationEvent()`; AND
    2. `trustedMaintenanceInvocation(store, hook, words)` in **both**
       `evaluateGate()` AND `classifyTool()` — allowing BOTH installed entries
       AND receipt-selected maintenance source entries (`test/advisory-gate.test.mjs:1346-1385`)
       quoted with Windows PowerShell `& '<node>' '<selected-entry>' ...`
       without ever falsely triggering `unknownEnvironmentRisk = true` or
       invalidating DEV/STAGING assurance on `PostToolUse`, while shell-invoked
       hook spoofing via `& '<node.exe>' '<entry>' hook ...` is caught
       identically to POSIX `Bash`!

### 5.4 Receipt provenance hardening and stale-guard recovery (`FR-224`)

1. **`UserPromptSubmit` positive checks, observable-automation rejection,
   consume-site provenance enforcement, and honest upstream limitation
   (`AC-224.2`):**
   - **Copilot baseline:** Preserve `src/hooks.mjs:104-120`'s
     `userPromptSubmitted` string prompt and `postToolUse` `ask_user` string
     `textResultForLlm` / `text_result_for_llm` inputs. Other tool results or
     missing input text are not supported receipts. Preserve
     `persistReceipt()`'s `direct-uncredited` downgrade when
     `unmanagedInputHookRequests` or `unmanagedInputHookOverflow` is active
     (`src/hooks.mjs:24-30`) and the existing receipt, session and decision
     binding checks. Do not assume Copilot sends Claude automation metadata or
     add its filter to the Copilot path.
   - On `cliHost === 'claude'`, `handleHook` for `userPromptSubmitted`:
     - **Unconditionally requires** `payload.hook_event_name === 'UserPromptSubmit'`
       (matching Anthropic's documented common hook input fields:
       `https://code.claude.com/docs/en/hooks#common-input-fields`); missing or
       mismatched `hook_event_name` (such as `PostToolUse` or `Stop`) fails open
       with `{}` + exit `0`, writes **no** receipt, and leaves
       `session.lastReceiptId` unchanged.
     - Requires `prompt` to be a non-empty string within `LIMITS.input` (1 MiB)
       and a valid `session_id`.
     - Disqualifies any locally observable automated/non-user callback:
       - **Subagent identity (`Boolean(payload.agent_id)`):** Anthropic
         documents that `agent_type` is ALSO set on the main session when
         Claude Code is launched with `--agent <name>`, whereas subagent
         callbacks carry `agent_id`
         (`https://code.claude.com/docs/en/hooks#common-input-fields`).
         Disqualify whenever `agent_id` is present; do **not** reject a valid
         typed main-session prompt solely because `--agent` populated
         `agent_type` when `agent_id` is absent!
       - Automation/non-user metadata (`is_synthetic === true`, `cron_id`,
         `schedule_id`, `sender_session_id`, `task_id`, or `source`/`trigger`/
         `origin` present with any value other than `'user'`);
       - Trimmed `prompt` starting with host automation envelopes
         (`<task-notification>`, `<teammate-message>`, `<scheduled-task>`,
         `<background-task-notification>`);
       - Active shell-spoofing guard evaluated through ONE single canonical
         predicate **`hasActiveInputHookGuard(session, guardState)`**: returns
         `true` iff
         `(session?.unmanagedInputHookRequests ?? []).length > 0 ||
         session?.unmanagedInputHookOverflow === true ||
         (guardState?.entries ?? []).length > 0 ||
         (guardState?.overflowForegroundCount ?? 0) > 0 ||
         (guardState?.overflowBackgroundCount ?? 0) > 0 ||
         (guardState?.overflowPublicHookEvents ?? []).length > 0 ||
         (guardState?.liveInheritedEvents ?? []).length > 0 ||
         guardState?.inheritedHandoffGuard === true`
         (preserving `session.unmanagedInputHookRequests` /
         `unmanagedInputHookOverflow` strictly for Copilot backward
         compatibility, defaulting every optional array/counter safely, and
         storing all Claude guard obligations strictly inside the dedicated
         isolated guard files under `sessions/input-guards/` below so
         `sessions/<sessionId>.json` never grows by a single byte on Claude!).
     - Whenever a Claude `UserPromptSubmit` callback is disqualified (wrong/
       missing `hook_event_name`, subagent `agent_id`, observable automation/
       non-user signal, or `hasActiveInputHookGuard(session, guardState)`),
       **never mint a `supported-input-hook` receipt and never overwrite
       `session.lastReceiptId`** — even when `session.pendingDecisionId` is
       active.
   - **Uniform consume-site enforcement (`Store.init()`, `applyDecision()`, AND
     `selectMaintenanceSource()`):**
     - Share one host-aware helper `isCreditedReceiptSource(cliHost, source)`
       (`['userPromptSubmitted', 'ask_user']` for `'copilot'`; strictly
       `['userPromptSubmitted']` for `'claude'`).
     - Call `isCreditedReceiptSource(store.cliHost, receipt.source)` AND require
       `receipt.captureProvenance === 'supported-input-hook'` across **all
       three** receipt consumers on Claude: `Store.init()` (`src/store.mjs:645-649`),
       `applyDecision()` (`src/decisions.mjs`), AND `selectMaintenanceSource()`
       (`src/install.mjs:210-234`), rejecting `ask_user`, `direct-uncredited`,
       or missing provenance with `PROVENANCE`. Copilot's existing consumers
       and historical Copilot replay stay unchanged.
   - **Honest upstream Claude Code boundary (aligned across Requirements,
     `doctor`, and docs):** Anthropic documents that `UserPromptSubmit` also
     fires on turns Claude Code starts on its own without guaranteeing a
     human-origin discriminator field on every such turn. An unmarked
     host-initiated turn carrying no distinguishing payload field cannot be
     separated from a typed prompt by an offline hook. A prompt capture alone
     never advances phase or grants override credit without an explicit
     `decision apply` binding, and `doctor --host claude` discloses this
     upstream host limitation explicitly rather than claiming offline
     human-origin proof.
2. **`AskUserQuestion` excluded from Claude authority credit (`AC-224.2`):**
   - For `cliHost === 'copilot'`, preserve exact `ask_user`
     `textResultForLlm` / `text_result_for_llm` handling unchanged.
   - For `cliHost === 'claude'`, Anthropic documents that `PreToolUse` hooks
     can programmatically supply `AskUserQuestion` answers via
     `hookSpecificOutput.updatedInput.answers` without an interactive-origin
     field in `PostToolUse`. Therefore, Claude `PostToolUse` on
     `AskUserQuestion` **never** mints a `supported-input-hook` receipt and
     never mutates `session.lastReceiptId` (whether programmatic, partial,
     empty, complete, or mismatched event name). Rendered Claude guidance
     directs approvals and explicit overrides through a direct user prompt
     (`UserPromptSubmit`).
3. **Shell-invoked hook spoofing, isolated `LIMITS.record`-guaranteed
   `Bash`/`PowerShell`/`Monitor` guards covering supervisor restarts AND
   dual-key-changing background forks, and mutually exclusive transition table
   (`src/gate.mjs`, `src/hooks.mjs`):**
   - Extend `inputHookInvocationEvent` to recognize `'node.exe'` alongside
     `'node'` and `process.execPath`, narrow PowerShell `& '<node>' '<entry>'`
     invocations via `parsePowerShellCallInvocation` (before broad ASCII /
     expression checks), `--host <copilot|claude>` via `parseArguments`, and
     both canonical and Claude PascalCase hook event names — including input
     events (`userPromptSubmitted`, `postToolUse`, `postToolUseFailure`,
     `UserPromptSubmit`, `PostToolUse`, `PostToolUseFailure`) **and**
     cleanup/lifecycle events (`permissionDenied`, `PermissionDenied`,
     `agentStop`, `Stop`, `sessionStart`, `SessionStart`, `preCompact`,
     `PreCompact`, `sessionEnd`, `SessionEnd`).
   - **Dedicated isolated guard storage (`<claude-home>/sdlc/runtime/sessions/input-guards/`)
     — zero competition with `sessions/<sessionId>.json` & coverage for all
     three survival mechanisms:**
     Anthropic documents three distinct background-shell survival mechanisms:
     1. `/branch` and `/clear` switch the running Claude process to a new
        `session_id` on the **same `CLAUDE_PID`** without guaranteeing a
        preceding `SessionEnd`
        (`https://code.claude.com/docs/en/sessions#branch-a-session`);
     2. Under Agent View's supervisor process, running background shells survive
        supervisor-driven **`CLAUDE_PID` restarts on the same `session_id`**
        (`https://code.claude.com/docs/en/agent-view#the-supervisor-process`);
     3. Backgrounding an interactive conversation triggers **`SessionStart` with
        `source: "fork"`** (`https://code.claude.com/docs/en/hooks#sessionstart`)
        while **running background shell commands carry over**
        (`https://code.claude.com/docs/en/agent-view#what-carries-over-when-you-background`),
        which can change **BOTH `session_id` AND `CLAUDE_PID` simultaneously**
        with no guaranteed parent-session identifier in the hook payload!
     Moreover, `sessions/<sessionId>.json` already stores 32-entry
     `unmanagedRequestFingerprints` + `stageAdvisories` arrays that can reach
     `> 4,096` bytes on their own (`src/gate.mjs:913-963`), so cramming Claude
     guards into `sessions/<sessionId>.json` risks overflow under
     `LIMITS.record`. Therefore, store Claude input-hook guards strictly in isolated files under
     **`<claude-home>/sdlc/runtime/sessions/input-guards/`** (storing ONLY
     compact guard metadata — zero receipts, zero `lastReceiptId`, zero
     `pendingDecisionId`, zero cross-session authority), serialized under ONE
     shared leaf directory lock **`guards.lock`** with crash-atomic write-ahead
     journaling:
     - **Single-lock concurrency & crash-atomic multi-file publish (`guards.lock`
       + `pending-transition.json`):** Every guard read-modify-write transition
       AND every guard-consuming read (`UserPromptSubmit`, `PreToolUse`,
       `PostToolUse`, `PostToolUseFailure`, `PermissionDenied`, `Stop`,
       `PreCompact`, `SessionStart`, `SessionEnd`) executes inside
       `withLock(path.join(guardsDir, 'guards.lock'), fn)` — strictly a leaf
       lock inside `store.withRuntimeLease`, NEVER nested with
       `sessions/<sessionId>.json.lock` or `workPath/.lock` (e.g.,
       `UserPromptSubmit` checks guard state and releases `guards.lock` BEFORE
       calling `updateJson(sessionPath, ...)`). Inside `guards.lock`, every
       multi-file transition runs a deterministic 5-step crash-atomic protocol:
       1. **Reconcile on entry (`recoverPendingGuardTransition()`):** If
          `pending-transition.json` exists, read and validate its closed
          envelope `{ schemaVersion: 1, operations: [{ name, op: 'write' |
          'delete', payload? }, ...] }` (`<= LIMITS.checkpoint` = `16,384` B;
          worst-case 3-file journal with the three documented max compacted
          payloads `3,897 + 3,897 + 3,950` canonical B, 100-char `sessionId`,
          and 7-digit `pid` is **`12,048` persisted bytes** — `12,051` B with a
          10-digit `pid`, and **`12,592` B** even at the absolute theoretical
          3 × `4,095`-canonical-byte ceiling — comfortably `<= 16,384` B),
          idempotently apply each validated target entry (allowing strictly
          `session-<id>.json`, `pid-<host>-<pid>.json`, or `handoff-bg.json`),
          and unlink `pending-transition.json`. If recovery cannot write
          (`EACCES`/`ENOSPC`/read-only FS), evaluate the in-memory reconciled
          state unioned conservatively with on-disk files; if
          `pending-transition.json` itself is corrupt/unreadable, **fail closed**
          (reporting active guard so no receipt is credited, while `doctor
          --host claude` surfaces a read-only advisory without mutating disk).
       2. **Compute & compact** exact next snapshots (`nextSession`, optional
          `nextPid`, optional `nextHandoff`), asserting `persistedJsonBytes <=
          LIMITS.record` on every written file.
       3. **Write-ahead journal:** Atomically write `pending-transition.json`
          (`persistedJsonBudget(..., LIMITS.checkpoint)`) containing the exact
          ordered operations.
       4. **Apply in conservative write order:** On admission/promotion
          (`PreToolUse`, `PostToolUse` `'b'`/`'m'`/overflow promotion, `Stop`
          `'a' -> 'm'`/overflow promotion), write `handoff-bg.json` FIRST,
          `pid-<host>-<pid>.json` SECOND, `session-<sid>.json` LAST; on
          retirement (`PostToolUse` terminal, `PostToolUseFailure`,
          `PermissionDenied`, `Stop(background_tasks: [])`, `SessionEnd`),
          write `session-<sid>.json` FIRST, `pid-<host>-<pid>.json` SECOND,
          `handoff-bg.json` LAST.
       5. **Commit:** Unlink `pending-transition.json` before releasing
          `guards.lock`.
       Thus a crash before step 3 leaves all three files unchanged, a crash at
       ANY inter-file boundary in step 4 or before step 5 is deterministically
       completed on the very next lock acquisition (zero partial mirror states,
       zero dropped `SessionStart('fork')` obligations), and concurrent
       background completions vs `SessionStart('fork')` are strictly serialized!
     - **`session-<sessionId>.json`**: authoritative guard state for that
       `session_id` (survives supervisor `CLAUDE_PID` restarts, `PreCompact`,
       and `SessionStart('resume' | 'compact')` — NEVER cleared merely because
       an earlier `CLAUDE_PID` died);
     - **`pid-<host>-<pid>.json`** (when `CLAUDE_PID` is a valid positive
       integer): eagerly mirrored live-process carry-over file so same-PID
       `/clear` and `/branch` inherit active guard obligations across
       `session_id` changes (the exported host-aware `isLocalPidDead({ h, p })`
       helper in `src/files.mjs` — distinct from private lock-owner
       `confirmedDead()` — is used **strictly for garbage-collecting dead-PID
       `pid-*.json` files and retired handoff owners**, NEVER to clear a
       surviving session's guards);
     - **`handoff-bg.json`**: home-scoped index of **every** unresolved `'b'`
       (background) and `'m'` (ambiguous) obligation across sessions using
       compact 128-bit `shortDigest()` (`sha256(...).slice(0, 32)`) for
       `sidDigest`/`fp`/`tid`/`bg` and compact host-aware owner pairs
       `owner = { h: hostDigest16, p: pid }` (`hostDigest16 =
       sha256(os.hostname()).slice(0, 16)`) — zero raw paths, zero raw hostnames,
       zero raw session IDs, and **NO `cwdDigest` filter** (because Claude Code
       supports `CwdChanged` / subdirectory `cd` / worktree changes between
       spawning a background shell and forking!):
       - `entries`: up to `<= 4` detailed `{ sidDigest, fp, tid?, st, bg?, ev?,
         owner? }` records;
       - `overflowSessions`: unified per-session overflow list of up to `<= 6`
         compact `{ sidDigest, owner?, bg?: boolean, ev?: string[] }` records
         (storing BOTH background/ambiguous overflow `bg` AND locally spawned
         targeted overflow events `ev` attributed strictly to `sidDigest`);
       - Conservative extreme-overflow fallback (reachable only when `> 6`
         distinct sessions simultaneously overflow or compaction triggers):
         `overflowGlobal` (boolean), `overflowEventsGlobal` (boolean),
         `overflowGlobalEvents` (fixed 9-event canonical enum),
         `globalOverflowOwners` (up to `<= 16` live `{ h, p }` owners, pruning
         `isLocalPidDead(owner)` slots before spilling), and
         `globalOverflowOwnersOverflow` (boolean set if `> 16` live owners
         simultaneously spill so dead-PID retirement never fires prematurely!).
       **Mirror the source session's remaining obligations, not its history.**
       Under `guards.lock`, update the source session and PID mirror, then
       upsert detailed `'b'`, `'m'` or targeted entries in the handoff index
       on admission/promotion and remove their detailed mirrors on
       attributable retirement. After the first handoff compaction pass,
       rebuild the updated source's `overflowSessions[sidDigest]` from its
       verified next session state: consider detailed local entries not
       represented by a detailed handoff row for that source (`sidDigest`
       plus the same `tid` or uniquely matched `fp`). Set `bg` if any such
       entry is `'b'`/`'m'` or `overflowBackgroundCount > 0`; set `ev` to
       those unrepresented entries' event union plus local
       `overflowPublicHookEvents`. Replace the old `bg`/`ev` summary,
       deleting it when both are empty. An exact terminal callback can
       therefore retire an event after handoff-only compaction while its
       local detail still exists. Never infer retirement from missing or
       invalid source state. Compaction can add to other sources' summaries
       conservatively, but this hook cannot subtract from them or the global
       overflow summary. Publish all three snapshots in the same journal.
       Whenever **`SessionStart(source: 'fork')`** arrives — even with BOTH a
       brand-new `session_id` AND a new `CLAUDE_PID`, even after `CwdChanged`,
       and with no parent-session ID — conservatively inspect **ALL** active
       entries and `overflowSessions` records in `handoff-bg.json` (no `cwd`
       equality requirement!), computing the **full union of targeted lifecycle
       event obligations**
       `inheritedEvents = uniqueUnion([...(handoff.entries ?? []).flatMap(e => e.ev ?? []), ...(handoff.overflowSessions ?? []).flatMap(r => r.ev ?? []), ...(handoff.overflowEventsGlobal ? (handoff.overflowGlobalEvents ?? []) : [])])`!
       Whenever `(handoff.entries?.length ?? 0) > 0 ||
       (handoff.overflowSessions ?? []).some(r => r.bg) ||
       handoff.overflowGlobal === true || inheritedEvents.length > 0`, the
       forked session conservatively sets `inheritedHandoffGuard: true` and
       records the bounded event mask in `inheritedOverflowEvents`. The
       persisted mask is not evidence that those events are still guarded.
       At every guard read or transition, after journal recovery and under
       `guards.lock`, derive `liveInheritedEvents` by intersecting that mask
       with the current union of targeted handoff entries, per-session
       overflow, and global overflow. A targeted event stays guarded until
       the last live source for that event is independently retired; two
       sources for the same event cannot clear each other's obligation. An
       unavailable or invalid handoff index does not establish retirement:
       retain the mask conservatively (a drained handoff index is written
       empty, not deleted). Never copy this derived union into the child's
       local entries or `overflowPublicHookEvents` or mirror it back to the
       handoff index. An independent `SessionStart('startup')` with a new
       session ID and PID does not inherit the index.
     - **Attributable targeted-overflow retirement & irreducible global-overflow
       recovery (never letting targeted callbacks clear themselves):**
       1. Untargeted terminal completion (`PostToolUse` with explicit exit
          status, `PostToolUseFailure`, or `PermissionDenied` when
          `!hasTargetGuard(state, incomingEvent)`) retires the exact matched
          entry from `session-<sid>.json`, `pid-*.json`, AND `handoff-bg.json`
          (even if that entry's `ev` targeted a different event such as
          `'agentStop'`). Reproject that source's handoff overflow from the
          surviving local obligations, including when its detailed handoff
          row was already compacted;
       2. Untargeted `Stop(background_tasks: [])` (when `!hasTargetGuard(state,
          'agentStop')`) clears non-`ev` entries, `overflowForegroundCount`,
          and `inheritedHandoffGuard`. Clear `overflowBackgroundCount` only
          when `overflowPublicHookEvents` is empty; if the local overflow
          lost exact task identity, preserve targeted events and their
          potentially associated background count together. Remove that
          source's non-targeted detailed handoff rows even if they no longer
          have local detail. Reproject the source summary and leave other
          concurrent sessions untouched.
          Test `hasTargetGuard(state, 'agentStop')` against the reconciled
          live inherited set, not the raw mask; after parent completion
          removes the last live targeted source, an authoritative empty child
          `Stop` can clear its remaining generic handoff guard and the next
          genuine user prompt can be credited;
       3. Untargeted `SessionEnd` retires only untargeted foreground state.
          The source projection retains every unresolved detailed or
          locally compacted background or targeted obligation; logout is not
          evidence that the originating shell stopped;
       4. Host-aware dead-PID pruning & irreducible global-overflow recovery
          (`overflowGlobal` / `overflowEventsGlobal`): NEVER cleared by a
          targeted hook callback or agent-callable CLI command; uses exported
          `isLocalPidDead(owner)` (`src/files.mjs`, requiring `owner.h ===
          currentHostDigest()`, positive integer `owner.p`, and
          `process.kill(owner.p, 0)` throwing `ESRCH`; returns `false` on
          `EPERM` or foreign hosts). On every `handoff-bg.json` update, drop
          dead `{ h, p }` slots from `globalOverflowOwners` and retire any
          `overflowSessions` record whose `owner` satisfies
          `isLocalPidDead(owner)` AND whose verified originating
          `session-*.json` has no `'b'`/`'m'`, targeted entries, background
          count or targeted overflow. A missing source file is not proof
          of completion. Automatically clear
          `overflowGlobal`, `overflowEventsGlobal`, `overflowGlobalEvents`, and
          `globalOverflowOwners` ONLY when `!globalOverflowOwnersOverflow &&
          globalOverflowOwners.every(isLocalPidDead)` AND zero `session-*.json`
          files under `sessions/input-guards/` still carry active background/
          targeted guards. While irreducible global overflow remains active,
          `doctor --host claude` surfaces a clear advisory diagnostic so the
          user sees why receipt crediting is guarded.
   - **Mathematically proven `persistedJsonBytes(next) <= LIMITS.record` (4,096
     bytes, including trailing `\n`) with universal post-mutation recompaction
     and fixed-width digested identifiers:**
     Every unbounded external identifier stored inside guard entries (`fp`,
     `tid`, `bg`, `sidDigest`) is stored as a fixed-width 32-hex 128-bit
     `shortDigest(value) = sha256(value).slice(0, 32)` (and `host` / `owner.h`
     as 16-hex `sha256(os.hostname()).slice(0, 16)`), bounding every single
     entry strictly regardless of external `tool_use_id` or `backgroundTaskId`
     string length (`{ fp, tid?, st: 'a' | 'm' | 'b', bg?, ev? }`, initialized
     immediately to `'b'` for `run_in_background: true` and command-backed
     `Monitor`):
     - On `session-<sid>.json` and `pid-<host>-<pid>.json`: worst-case empty-
       entries envelope (with all 9 `overflowPublicHookEvents`, all 9
       `inheritedOverflowEvents`, `inheritedHandoffGuard: true`, 16-hex `host`,
       7-digit `pid`, and 6-digit counts/revision) serializes to **`527`
       persisted bytes**; a single maximum-size entry (32-hex `fp`, 32-hex
       `tid`, `st: 'b'`, 32-hex `bg`, and ALL 9 canonical `ev`) is **`280`
       bytes** (so even 12 simultaneous max-size entries + full worst-case
       envelope = **`3,898` persisted bytes `< 4,096` bytes**!). Still, run a
       mandatory **post-mutation compaction loop on EVERY mutation** (including
       `PreToolUse` admission, `PostToolUse` `bg` insertion, `Stop` transitions,
       and `SessionStart` merges!):
       `while (next.entries.length > 12 || persistedJsonBytes(next) > LIMITS.record)`
       spill the oldest entry from `next.entries` into `overflowForegroundCount`
       (if `st === 'a'`) or `overflowBackgroundCount` (if
       `st !== 'a'`), regardless of targeting, and union any `entry.ev` into
       `overflowPublicHookEvents`! Because the empty-entries base (`527` B) is
       far below `4,096` B, termination with `persistedJsonBytes(next) <= 4,096`
       is mathematically guaranteed on EVERY mutation.
     - On `handoff-bg.json`: worst-case global-only envelope (with
       `overflowGlobal: true`, `overflowEventsGlobal: true`, all 9
       `overflowGlobalEvents`, 16 `{ h, p }` `globalOverflowOwners`,
       `globalOverflowOwnersOverflow: true`, and `revision: 999999`) serializes
       to **`943` persisted bytes**; max single entry = **`372` bytes**, max
       single `overflowSessions` record = **`252` bytes** (even 4 max entries +
       6 max `overflowSessions` + full 16-owner global overflow simultaneously =
       **`3,951` persisted bytes `< 4,096` bytes**!). Run a deterministic
       two-step **post-mutation compaction loop on EVERY mutation**:
       1. While `next.entries.length > 4 || persistedJsonBytes(next) > LIMITS.record`
          (and `next.entries.length > 0`), spill the oldest entry into
          `overflowSessions` (merging by `sidDigest`, setting `bg: true` for
          `'b'`/`'m'` and unioning `ev`). Then replace the updated source's
          summary from its next local state as described above;
       2. While `next.overflowSessions.length > 6 || persistedJsonBytes(next) > LIMITS.record`
          (and `next.overflowSessions.length > 0`), prune any
          `isLocalPidDead(owner)` slots from `globalOverflowOwners`, spill the
          oldest `overflowSessions` record into `overflowGlobal` /
          `overflowEventsGlobal` / `overflowGlobalEvents` /
          `globalOverflowOwners` (setting `globalOverflowOwnersOverflow: true`
          if `> 16` live owners spill).
       Every serialized guard-file write is therefore mathematically guaranteed
       to satisfy **`persistedJsonBytes(next) <= 4,096` bytes (`LIMITS.record`)**
       via `writeJson(..., { limit: LIMITS.record })` under `guards.lock` —
       **NEVER** dropping guard obligations when capacity is reached!
     Define `hasTargetGuard(guardState, eventName)` as true iff
     `(guardState?.entries ?? []).some(e => (e.ev ?? []).includes(eventName)) ||
     (guardState?.overflowPublicHookEvents ?? []).includes(eventName) ||
     (guardState?.liveInheritedEvents ?? []).includes(eventName)`. Both this
     predicate and `hasActiveInputHookGuard` consume the same projection
     computed under `guards.lock`; neither reads the raw inherited mask as
     an active guard. Local PID continuation guards are not discharged by
     another session's handoff retirement.
   - **Strict `toolUseId` matching (`PostToolUse`, `PostToolUseFailure`,
     `PermissionDenied`) and object-shaped `Stop.background_tasks` extraction:**
     - When the incoming hook carries `toolUseId`, match ONLY
       `entry.tid === shortDigest(hook.toolUseId)` (NEVER fall back to `fp`
       when a supplied `toolUseId` fails to match!). Allow `fp` fallback
       (`entry.fp === shortDigest(requestFingerprint)`) **only** when
       `toolUseId` is absent AND exactly **one** candidate entry matches `fp`.
     - **Official Claude `Stop` `background_tasks` normalization
       (`normalizeStopBackgroundTaskIds(raw)`):** Anthropic documents `Stop`'s
       `background_tasks` as an array of task **objects** (e.g.,
       `[{ id: "task-001", ... }]`,
       `https://code.claude.com/docs/en/hooks#stop-input`), NOT bare strings!
       - If `raw === undefined` or `!Array.isArray(raw)` -> return
         `{ authoritative: false, activeDigests: null }` (fail closed
         conservatively: zero `'b'` retirement, promote `'a' -> 'm'` +
         overflow);
       - If `raw.length === 0` -> return
         `{ authoritative: true, activeDigests: new Set() }` (authoritative
         empty inventory);
       - For non-empty arrays, require **EVERY** element strictly to be a
         non-null, non-array plain object
         (`item !== null && typeof item === 'object' && !Array.isArray(item)`)
         carrying a validated non-empty trimmed string **`item.id`**
         (`typeof item.id === 'string' && item.id.trim().length > 0`, matching
         Anthropic's documented `[{ id: "task-001", ... }]` `Stop` contract
         strictly — NO bare strings and NO alternate key fallbacks!). If
         **ANY** element is not a plain object or lacks a valid non-empty
         string `id` (e.g., bare string, `null`, array, `{}`, empty/whitespace
         `id`, non-string `id`, or `{ task_id: "..." }` without `id`), treat
         the **entire** inventory conservatively as incomplete
         (`{ authoritative: false, activeDigests: null }`, retaining ALL `'b'`
         entries with zero retirement and promoting `'a' -> 'm'` + overflow!).
         Otherwise hash each validated `item.id.trim()` via
         `shortDigest(taskId)` into `activeDigests` and match against
         `entry.bg`!
   - **Exact, mutually exclusive guard state-transition table (`src/hooks.mjs`;
     every mutating row runs inside `guards.lock` via `pending-transition.json`
     and runs the universal `persistedJsonBytes <= LIMITS.record` compaction
     loop and source projection before persisting):**

     | Incoming hook event | Mutually exclusive precondition | Effect on detailed entries (`st`, `ev`) | Effect on overflow & `handoff-bg.json` |
     | --- | --- | --- | --- |
     | `PreToolUse` on `Bash`/`PowerShell`/command-backed `Monitor` | Any shell/command tool invocation | Admit entry (`st = 'b'` if `run_in_background: true` or command-backed `Monitor`, else `st = 'a'`, plus digested `fp`, `tid`, and detected `ev`); compact to overflow if `entries.length > 12 \|\| persistedJsonBytes(next) > 4096` | Immediately mirror `'b'` or targeted obligations and any local spill into the handoff index; update the PID mirror |
     | `PostToolUseFailure`, OR confirmed terminal `PostToolUse` (matched entry exists with `st !== 'b'`, payload carries numeric `exit_code`/`exitCode`/`returnCode` or `status` in `['completed','exited','failed']`, and NO background marker) | `matched != null && !hasTargetGuard(guardState, incomingEvent)` | Remove strictly matched entry (`tid`, or unique `fp` when `tid` absent) — even if that entry's `ev` targeted another event | Remove its detailed handoff row if present; reproject that source summary (do not decrement opaque local overflow counters) |
     | `PostToolUse` with background launch marker (`background: true`, `status: 'running'`, `backgroundTaskId`/`task_id`/`shell_id`, documented textual background response) **OR** matched entry already has `st === 'b'` | `matched != null` | Set/retain matched entry `st = 'b'`, store digested `bg` if present, **retain**, and run post-mutation compaction loop | Upsert `'b'` entry (with `ev`) into `handoff-bg.json` via bounded compaction loop; session overflow unchanged |
     | `PostToolUse` on `Bash`/`PowerShell` where matched entry has `st === 'a'` (strictly NOT `'b'`) AND payload lacks both terminal exit status and background marker (e.g. empty `{}` / `""` response in v2.1.349/v2.1.352) | `matched != null && matched.st === 'a'` | Transition matched entry `'a'` -> `'m'`, **retain**, and run post-mutation compaction loop | Upsert `'m'` entry (with `ev`) into `handoff-bg.json` via bounded compaction loop; session overflow unchanged |
     | **Unmatched / spilled `PostToolUse`** on `Bash`/`PowerShell`/command-backed `Monitor` carrying a background launch marker **OR** lacking terminal exit status (ambiguous completion — e.g. foreground shell previously spilled to `overflowForegroundCount`, then user interrupts / API errors so **`Stop` never fires**!) | `matched == null && overflowForegroundCount > 0` | Detailed entries unchanged | **IMMEDIATELY promote `overflowForegroundCount` into durable `overflowBackgroundCount` (`overflowBackgroundCount += overflowForegroundCount; overflowForegroundCount = 0`) in BOTH `session-<sid>.json` AND `pid-<host>-<pid>.json`** AND **IMMEDIATELY mirror `overflowSessions[sidDigest].bg = true` + locally spawned `overflowPublicHookEvents` into `handoff-bg.json`** via bounded compaction loop (NEVER waiting for `Stop`!) |
     | Unmatched `PostToolUse` (with terminal exit status), unmatched `PostToolUseFailure`, or unmatched `PermissionDenied` | `matched == null` (and not matching the background/ambiguous overflow-promotion row above) | No entry removed (conservative: never blindly decrement overflow counters) | Overflow and `handoff-bg.json` unchanged |
     | `PermissionDenied` (auto-mode classifier denial) | `matched != null && !hasTargetGuard(guardState, 'permissionDenied')` | Remove strictly matched entry (`tid`, or unique `fp` when `tid` absent) | Remove its detailed handoff row if present and reproject that source summary |
     | `Stop` with `background_tasks: []` (authoritative empty task inventory) | `!hasTargetGuard(guardState, 'agentStop')` after live reconciliation | Remove non-targeted entries only | Clear the generic inherited guard and foreground count; reset the background count only when local targeted overflow is empty. Remove this source's non-targeted handoff rows and reproject its summary; remaining live targeted sources still guard the fork |
     | `Stop` with non-empty valid `background_tasks` | `!hasTargetGuard(guardState, 'agentStop')` | Remove only non-targeted `'b'` entries with known `bg` absent from `activeDigests`; transition remaining `'a'` -> `'m'` | Promote foreground overflow to background in both session and PID; mirror promotions, retire the exact completed non-targeted rows, and reproject the source summary. Retain inherited state |
     | `Stop` omitting/malformed `background_tasks`, or targeting `'agentStop'` | `!authoritative` or `hasTargetGuard(guardState, 'agentStop')` | Transition `'a'` -> `'m'`; retain all entries | Promote foreground overflow to background in both session and PID; mirror promotions and reproject the source summary without dropping any obligation. Retain inherited state |
     | `PreCompact`, `SessionStart('compact'\|'clear'\|'resume')`, `SessionEnd('clear')` | Any | **Retain** ALL entries (sync from live `pid-<host>-<pid>.json` on same-PID `'clear'`; preserve `session-<id>.json` across supervisor PID restarts on `'resume'`/`'compact'` and refresh live `{ h, p }`); compact | **Retain** all overflow fields (`overflowBackgroundCount`, `overflowPublicHookEvents`, `inheritedOverflowEvents`, `inheritedHandoffGuard`) & `handoff-bg.json` |
     | `SessionStart('fork')` (same-PID `/branch`, dual-key-changing handoff, including after `CwdChanged`) | Any | Inherit the live PID continuation state for same-PID forks. Independently inspect all live handoff entries and overflow (no `cwd` filter); record only their targeted event mask in `inheritedOverflowEvents` and set `inheritedHandoffGuard` if any handoff obligation exists | Retain handoff sources until attributable retirement. The fork rechecks the mask against the live index under the lock; targeted callbacks cannot retire their own live source |
     | `SessionEnd('prompt_input_exit' \| 'logout')` | `!hasTargetGuard(guardState, 'sessionEnd')` | Clear only untargeted foreground entries; retain background, ambiguous and targeted entries | Reset only the foreground count; preserve background count, targeted overflow and inherited state. Reproject the source summary without dropping unresolved obligations; then apply independently justified dead-owner/global cleanup |
     | Brand-new independent `SessionStart('startup')` (new `session_id` + distinct `CLAUDE_PID`) | N/A | Fresh empty `session-<id>.json` (does NOT inherit `handoff-bg.json` or another session's self-targeting lifecycle guards; `isLocalPidDead` only garbage-collects dead-PID `pid-*.json` files and fully retired `overflowSessions` / global-overflow records) | Fresh `0` / `0` / `[]` / `[]` / `false` |
4. **Hook state-write failure vs CLI state-write failure:**
   - When `gate` or `hook` hits a state-write error, `bin/sdlc.mjs` fails open
     (`{}\n` + exit `0`), leaving unpersisted session state unchanged and
     fabricating zero override credit.
   - Deterministic CLI mutations (`decision apply`, `init`, etc.) exit non-zero
     (`exit 4`) with structured JSON error output on write failure.

## 6. Host-local session isolation (`src/store.mjs`, `src/schemas.mjs`, `src/artifacts.mjs`)

### 6.1 Root causes addressed

1. `Store.resolve()` (`src/store.mjs:752-768`) scans shared
   `<repo>/.sdlc/work-items/*.json` and admits manifests when local
   `binding.json` is absent, leaking foreign-host locators across homes.
2. Explicit `--work-item <id>` commands bypass `Store.resolve()`
   (`src/cli.mjs:143-150`), `op show` calls `store.records(workItemId)`
   directly (`src/cli.mjs:177-182`), `Store.bindMember()` reads/writes
   `.sdlc/work-items/<id>.json` directly (`src/store.mjs:705-724`), and
   `Store.metadata()` propagates raw `ENOENT` when local `binding.json` is
   absent (`src/store.mjs:438-442`, which `monitors.mjs:662-665` and
   `test/monitor-lifecycle-boundaries.test.mjs:504-506` `T-126` depend on!).
3. `withLock(path.join(directory, '.lock'), ...)` (`src/files.mjs:306`) creates
   `directory` before calling its callback (so `!(await exists(directory))`
   inside the lock is always false) and removes `.lock` only after the callback
   returns (`src/files.mjs:347-353`); meanwhile opening a final shared locator
   directly with `wx` would publish a 0-byte file before writes complete, and
   `writeJson` overwrites atomically without collision rejection.
4. `synchronizeTestPlan()` (`src/artifacts.mjs:438-485`, invoked automatically
   by `resume` at `src/recovery.mjs:386-388`) rewrites Test Plan status rows
   from the local host's ledger, so two work items concurrently registering the
   same repository Test Plan path would silently clobber each other's statuses.

### 6.2 Isolation design

1. **Backward-compatible persisted schemas (`src/schemas.mjs`, `src/store.mjs`):**
   - `validateManifest()` (`src/schemas.mjs:330-365`) adds optional `host`
     (`'copilot' | 'claude'`; legacy schema-1 manifests without `host` default
     via `manifestHost(manifest) => manifest.host ?? 'copilot'`) and optional
     `workItemInstanceId` (fresh random `newId('inst')` per newly initialized
     work item, differentiating two same-host competing homes — e.g. separate
     `CLAUDE_CONFIG_DIR` profiles — while preserving legacy schema-1 manifests
     without `workItemInstanceId`).
   - Local `<home>/sdlc/runtime/work-items/<id>/binding.json` adds optional
     `host` (`'copilot' | 'claude'`, defaulting legacy bindings to `'copilot'`)
     and optional `workItemInstanceId`.
   - All newly initialized manifests and bindings write explicit
     `host: this.cliHost` and unique `workItemInstanceId: newId('inst')`.
2. **Centralized host & instance enforcement while preserving `Store.metadata()`
   `ENOENT` for `T-126`:**
   - **Preserve `Store.metadata(workItemId)`'s exact internal `ENOENT` contract
     (`src/store.mjs:438-442`):** When `<home>/sdlc/runtime/work-items/<id>/binding.json`
     is absent, `Store.metadata()` continues propagating `ENOENT` directly so
     internal retention inspection (`monitors.mjs:662-665`) and
     `test/monitor-lifecycle-boundaries.test.mjs:504-506` (`T-126`) pass 100%
     unmodified! When `binding.json` IS present and
     `bindingHost(metadata) !== this.cliHost`, `Store.metadata()` throws
     `HOST_MISMATCH`.
   - **Translate absent local `binding.json` strictly at the user-facing
     CLI/discovery boundary (`Store.resolve()` and CLI dispatch in
     `src/cli.mjs:143-150`, including
     explicit-ID commands `status`/`check`/`op show`/`member bind`):**
     - **Explicit `--work-item <id>` reads (`status`, `check`, `op show`,
       `Store.load(id)`, `Store.records(id)`) AND `member bind`
       (`Store.bindMember(id, ...)`):**
       Check local `binding.json` FIRST via `Store.metadata(id)`. If local
       `binding.json` exists with `bindingHost(metadata) === this.cliHost`, use
       it immediately **without requiring `cwd` to match an already-bound
       member** (preserving `status`/`check`/`op show` invoked from outside the
       checkout per `test/summary-bounds.test.mjs:566-635`, and preserving
       `member bind` when adding a brand-new member repo at `cwd`!). Only at
       the user-facing CLI/discovery boundary when local `binding.json` throws
       `ENOENT` and an observed repo checkout exists at `cwd`, inspect
       `<cwd>/.sdlc/work-items/<id>.json`: if a foreign-host locator exists
       there, throw **`HOST_MISMATCH`**; otherwise throw **`BINDING`**
       (`Unknown work item`).
     - **Checkout-bound `Store.resolve(cwd, sessionId, explicitId)` (`resume`,
       hooks, implicit discovery):**
       - When `explicitId` is supplied: check local `binding.json` FIRST
         (winning over any unrelated foreign-host locator in a shared member
         repo when `bindingHost(metadata) === this.cliHost` and a bound member
         matches `cwd`), falling back to `<cwd>/.sdlc/work-items/<id>.json`
         for `HOST_MISMATCH` only when local `binding.json` is absent (`ENOENT`).
       - When `explicitId` is omitted: check local `registry.json` member
         bindings matching `cwd` (filtered by `this.cliHost`) FIRST before
         scanning `<cwd>/.sdlc/work-items/*.json` for same-host manifests with
         committed local provenance.
     - **Strict host AND `workItemInstanceId` enforcement in `Store.manifest()`
       (`src/store.mjs:444-453`) and `Store.bindMember()` (`src/store.mjs:715-724`):**
       Before returning or rewriting `<coordinator>/.sdlc/work-items/<workItemId>.json`,
       verify BOTH `manifestHost(manifest) === this.cliHost` (`HOST_MISMATCH`)
       AND, whenever EITHER `manifest.workItemInstanceId !== undefined` OR
       `metadata.workItemInstanceId !== undefined`, strict equality
       `manifest.workItemInstanceId === metadata.workItemInstanceId` (`BINDING`)
       — blocking same-host competing homes from reading or mutating each
       other's shared manifest while keeping pre-Claude legacy both-undefined
       schema-1 work items 100% compatible without rehashing!
     - In `Store.records(workItemId)` (used directly by `op show`), call
       `await this.metadata(workItemId)` before reading records (preserving
       `ENOENT` internally while CLI `op show` translates `ENOENT` at the CLI
       boundary using `cwd` as above).
3. **Local provenance check using concrete files (never directory existence or
   init-intent):**
   - Define `hasLocalWorkItemState(workItemId)` as true **only** when at least
     one committed state file exists under `this.workPath(workItemId)`
     (`binding.json`, `checkpoint.json`, `recovery-required.json`, or any
     record/evidence JSON file). Neither an empty directory created by
     `withLock` nor a transient `init-intent.json` file counts as committed
     local provenance for normal `Store.resolve()` discovery.
   - In `Store.resolve()`: skip any `.sdlc/work-items/*.json` where
     `manifestHost(manifest) !== this.cliHost` or (when `binding.json` is
     absent locally) `!await this.hasLocalWorkItemState(manifest.workItemId)`.
     If an explicit `explicitId` has no valid local host binding and matches a
     foreign-host manifest, reject with `HOST_MISMATCH`.
4. **Atomic complete-before-publication locator reservation, crash-recoverable
   `init-intent.json` (covering both pre-binding and post-binding crashes across
   same-host competing homes), and post-lock cleanup in `Store.init()`:**
   - Before writing any local `binding.json`, `checkpoint.json`,
     `recovery-required.json`, or `registry.json`, inspect both
     `<repo>/.sdlc/work-items/<workItemId>.json` (`previous`) AND local state
     (`oldBinding = readJson(bindingFile, { optional: true })` and
     `await this.hasLocalWorkItemState(workItemId)`), routing into three
     strictly mutually exclusive cases:
     - **Case 1 — Shared locator already exists (`previous !== null`):**
       Read and validate `previous`; if `manifestHost(previous) !== this.cliHost`
       (remembering legacy hostless manifests are `'copilot'`), reject
       immediately with `HOST_MISMATCH` — leaving zero losing-host bindings or
       recovery markers. Verify `previous.workItemId === workItemId &&
       previous.coordinatorId === member.repositoryId` (`BINDING`). Then:
       - **Case 1a (Committed same-home re-entry, e.g., `init --adopt` in
         `test/public-readiness-adoption.test.mjs:651-665`):** `oldBinding !==
         null` and no unfinished `init-intent.json` overrides it -> locate the
         existing coordinator strictly by **`const existingCoordinator =
         oldBinding.members.find(m => m.repositoryId === oldBinding.coordinatorId)`**
         (matching `bindMember()` at `src/store.mjs:717`, NEVER assuming
         `oldBinding.members[0]`!), assert `existingCoordinator &&
         oldBinding.coordinatorId === member.repositoryId &&
         sameBinding(existingCoordinator, member)` AND
         **`(oldBinding.workItemInstanceId ?? null) === (previous.workItemInstanceId ?? null)`**
         (failing closed with `BINDING` on mismatch!). Preserve
         `previous.workItemInstanceId` (including `undefined` for legacy
         schema-1 Copilot manifests) verbatim — **never minting a fresh
         `workItemInstanceId`** — and preserve the existing missing-`checkpoint.json`
         -> `RECOVERY` check (`src/store.mjs:674-678`);
       - **Case 1b (Interrupted same-home `init` recovery):**
         `<home>/sdlc/runtime/work-items/<workItemId>/init-intent.json` exists
         and matches `(workItemId, workItemInstanceId: previous.workItemInstanceId,
         this.cliHost, coordinatorId, coordinatorRoot, bindingKey(member),
         digest(previous))` AND the retrying caller supplies a matching verified
         `sessionId` + valid user receipt (**whether `binding.json` is still
         absent OR was already written before crashing prior to updating
         `registry.json`, including when replacing a previously completed work
         item in `registry.bindings[key]`!**):
         1. Revalidate that any existing `registry.bindings[key]` differing from
            `workItemId` is strictly a completed work item with zero unresolved
            operations (`src/store.mjs:654-659`);
         2. Finalize any missing `binding.json` (stamping
            `previous.workItemInstanceId`) / `checkpoint.json`, commit the
            updated `registry.json` entry (`registry.bindings[key] = workItemId`)
            and `bindSession`, and unlink `init-intent.json` strictly **AFTER**
            `registry.json` commits!
       - **Case 1c (Pre-Claude Copilot binding repair):** If `binding.json`
         alone is absent and there is no init intent, allow receipt-bound
         `Store.init()` to recover the legacy coordinator binding. Require a
         hostless, instance-less schema-1 locator on the Copilot host, the
         exact local `registry.bindings[bindingKey(member)] === workItemId`,
         a valid saved local checkpoint with this `workItemId` and exact
         coordinator `manifestRef`, and checkout identity validated for
         `member`. Check these under the existing registry and work-item locks.
         Existing records remain untouched; any local event with incompatible
         host or instance metadata rules out legacy repair. Recreate only the
         legacy binding from the verified coordinator, without minting an
         instance ID or reconstructing member paths from the manifest; any
         missing secondary mappings require explicit `member bind`. The
         ordinary resolution path remains read-only and can direct the user
         to the supported repair; it does not synthesize a binding or change
         `Store.metadata()`'s `ENOENT` contract.
       - **Case 1d (Unproven same-host ownership):** With no valid local
         binding, matching init intent, or verified legacy provenance,
         reject with `BINDING`; a shared locator alone (including a matching
         `workItemId` in a second home) never authorizes local reconstruction.
     - **Case 2 — Shared locator absent (`previous === null`) WITH surviving
       local state (`oldBinding !== null || await this.hasLocalWorkItemState(workItemId)`):**
       This home already holds committed local history (`binding.json`,
       `checkpoint.json`, `recovery-required.json`, or `records/`/`evidence/`)
       for `workItemId`, while the shared repository locator
       `.sdlc/work-items/<workItemId>.json` is missing (e.g., deleted or
       switched to a branch without it). **Fail closed immediately with
       `RECOVERY`** (`'Existing local work item is missing its repository
       manifest locator; restore the repository manifest or initialize a new
       work item ID'`) — **NEVER** minting a fresh `workItemInstanceId` and
       **NEVER** publishing a new `.sdlc/work-items/<workItemId>.json` that
       would diverge from `oldBinding` or associate surviving local authority
       with a brand-new instance!
     - **Case 3 — Genuinely new work item (`previous === null`, `oldBinding ===
       null`, and `!await this.hasLocalWorkItemState(workItemId)`):**
       1. **Recorded-root `init-intent.json` guard (never stranding another
          checkout's published locator!):** If `init-intent.json` already exists
          for `workItemId`, inspect its recorded `intent.coordinatorRoot` FIRST:
          - If `!sameNativePath(intent.coordinatorRoot, member.root)`: probe
            `<intent.coordinatorRoot>/.sdlc/work-items/<workItemId>.json` — if
            that locator exists (especially matching `intent.workItemInstanceId`)
            **OR** `<intent.coordinatorRoot>` is inaccessible/unverifiable,
            **FAIL CLOSED with `RECOVERY`** (`'An interrupted init for this work
            item already published or targeted another checkout; recover or
            remove that checkout locator before initializing elsewhere'`). Only
            if `<intent.coordinatorRoot>` is accessible AND positively confirms
            `ENOENT` on `.sdlc/work-items/<workItemId>.json` (crash happened
            before `publishExclusiveJson`) may the abandoned `init-intent.json`
            be removed;
          - If `sameNativePath(intent.coordinatorRoot, member.root)`: since
            `previous === null` and no committed local state exists, crash
            occurred before `publishExclusiveJson`; safely unlink the abandoned
            `init-intent.json`.
          Then generate fresh random `workItemInstanceId = newId('inst')`, embed
          it in `manifest`, and write
          `<home>/sdlc/runtime/work-items/<workItemId>/init-intent.json`
          (`{ schemaVersion: 1, workItemId, workItemInstanceId, host: this.cliHost, coordinatorId, coordinatorRoot, bindingKey: bindingKey(member), manifestDigest, sessionId, receiptId }`)
          atomically **before** publishing the shared locator (so any hard
          crash between `publishExclusiveJson` and `registry.json` commit is
          recoverable via Case 1b, while any foreign home/host rejects the
          locator);
       2. Publish the locator via `publishExclusiveJson(manifestFile, manifest)`
          (`src/files.mjs`, mirroring `src/files.mjs:316-330`): write complete
          canonical JSON to a uniquely named sibling candidate file (`wx`,
          mode `0o600`), `fsync` + `close`, publish atomically without
          replacement via `fs.link(candidate, manifestFile)`, and unlink
          `candidate` in `finally`. Concurrent readers see **either** absent
          **or** complete valid JSON (never a 0-byte or half-written file).
          If `fs.link` fails with `EEXIST`, unlink `init-intent.json`, inspect
          the winning locator, and fail cleanly with `HOST_MISMATCH` (if
          foreign host) or `BINDING` (if same-host race) so **exactly one
          home/host wins**;
       3. Write `binding.json` (carrying `workItemInstanceId`),
          `checkpoint.json`, and `registry.json`; once `registry.json` commits,
          unlink `init-intent.json`.
     - **Ordered local-first rollback on post-publish failure (zero stranded
       bindings):** If a subsequent local write (`binding.json`,
       `checkpoint.json`, `registry.json`) fails during a brand-new `init`
       after `publishExclusiveJson` succeeded:
       1. First remove every brand-new local file (`binding.json`,
          `checkpoint.json`) and revert any newly inserted `registry.json`
          entry created during this failed `init` call;
       2. **Only if every local rollback step succeeded**, best-effort unlink
          the just-published shared `manifestFile` (strictly when its on-disk
          bytes still match the exact digest written by this `init`), and
          unlink `init-intent.json` **strictly ONLY AFTER shared `manifestFile`
          absence is positively confirmed** (`unlink` succeeded or `ENOENT`)!
          If unlinking `manifestFile` fails or is uncertain, **keep
          `init-intent.json` intact** so same-host retry can still recover;
       3. If any local rollback step itself fails (or the process is killed
          mid-sequence), **retain the shared `manifestFile`** AND
          `init-intent.json` so the winning home recovers cleanly via same-host
          `sdlc init --work-item <id>` retry (even if `binding.json` existed
          before `registry.json` updated!) or `sdlc resume` (once `registry.json`
          is committed), while any other home/host still rejects the locator.
     - **Post-lock directory removal:** Never call `fs.rmdir(workDir)` inside
       `withLock(path.join(workDir, '.lock'), ...)` while `.lock` exists
       (`src/files.mjs:347-353`). Track `cleanupEmptyWorkDir` outside `withLock`
       and perform best-effort `fs.rmdir(workDir)` (ignoring `ENOENT`/
       `ENOTEMPTY`) strictly **after** `withLock` releases `.lock`.
5. **Shared repository documents and canonical-destination Test Plan
   single-writer ownership (`src/artifacts.mjs`, `src/recovery.mjs`,
   `src/validation.mjs`, `src/hooks.mjs`, `src/operations.mjs`):**
   - Ordinary repository files (code, `docs/sdlc/<feature>/requirements.md`,
     `test-plan.md`, `technical-design.md`) remain normal Git files readable
     and manually editable from both CLIs.
   - **Shared async `resolveMemberRegisteredDocumentPaths(store, workItemId,
     metadata, manifest)` across ALL candidate calculations
     (`src/artifacts.mjs`, `src/validation.mjs`, `src/claude-review.mjs`):**
     Because `manifest.artifacts` stores only `locatorId` for `external-file`
     artifacts (their physical path lives strictly in home-local `locator`
     records, `src/artifacts.mjs:35-44`), extract a shared **async** helper
     `resolveMemberRegisteredDocumentPaths(store, workItemId, metadata, manifest)`
     returning `Map<repositoryId, Set<repoRelativePosixPath>>`: it collects all
     `kind === 'git'` artifact paths directly AND resolves every
     `kind === 'external-file'` artifact via home-local
     `artifactPath(store, workItemId, artifact, metadata)` (verifying locator
     digest without ever writing absolute external paths into the shared
     manifest!), adding its repo-relative POSIX path whenever
     `within(member.root, resolvedPath)`. Pass this resolved map into **all
     four** candidate calculations (`candidateSnapshot`,
     `committedSourceSnapshot`, `candidateStamp`, and `claude-review.mjs`) so
     rewriting an in-member `external-file` Test Plan NEVER self-invalidates
     candidate digests or stamps!
   - **Canonical physical destination, unified `destinationIdentity()` key, &
     planned-file Git-dir resolution (works even when parent directories of
     `planned: true` docs do not exist yet, and agrees across case variants on
     NTFS/APFS):**
     Resolve every Test Plan target through ONE shared helper
     **`destinationIdentity(target, { platform = process.platform })`** in
     `src/files.mjs`:
     1. Walk up `path.dirname(target)` to the **nearest existing ancestor
        directory `existingDir`**, canonicalize `existingDir` via
        `canonicalPath(existingDir)`, and re-append any uncreated relative
        segments to form `canonicalTarget`;
     2. Compute the unified physical identity key **`destinationKey`** (used
        identically across Git Test Plan claims, `withNonGitExternalLock`,
        `'test-plan-ownership'` `canonicalPathDigest`, and `planned: true` ->
        `planned: false` materialization verification, leaving existing
        `sameNativePath()` callers unchanged):
        - On `win32`: `path.win32.normalize(canonicalTarget).toLowerCase()`;
        - On `darwin`: probe filesystem case-sensitivity strictly **within the
          destination filesystem** (`destStat = await fs.lstat(existingDir)`,
          `targetDev = destStat.dev` — NEVER flipping a mountpoint directory
          name whose parent directory lives on a different parent device
          `parentStat.dev !== targetDev`, which would misclassify a
          case-sensitive APFS volume mounted under case-insensitive `/Volumes`
          between `planned: true` and `planned: false`!):
          1. Walk `existingDir` and its existing ancestors **strictly while
             `parentStat.dev === targetDev`** to find the deepest directory
             `dir` whose parent lives on `targetDev` and whose
             `path.basename(dir)` contains an ASCII letter (`/[A-Za-z]/`); flip
             ASCII casing of that basename inside its same-device parent and
             compare `fs.lstat()` `(dev, ino)` (`dev === targetDev && ino ===
             dirStat.ino` -> case-insensitive `.toLowerCase()`; `ENOENT` or
             different `(dev, ino)` -> case-sensitive exact case);
          2. If no same-device ancestor component contains an ASCII letter
             (e.g., `existingDir` IS the mountpoint root itself), inspect
             `await fs.readdir(existingDir)` for any existing direct child
             entry containing an ASCII letter (`/[A-Za-z]/`, e.g., `.git`,
             `docs`, `README.md`) and flip ASCII casing of that child inside
             `existingDir` (guaranteed inside `targetDev`), comparing
             `fs.lstat()` `(dev, ino)`;
          3. If NO existing alphabetic entry exists anywhere on `targetDev`
             (e.g., a completely empty freshly mounted non-Git volume root with
             zero alphabetic children), **fail closed with `PATH`** rather than
             silently guessing `.toLowerCase()` across an unprovable mountpoint;
        - On `linux`: preserve exact case (`path.posix.normalize(canonicalTarget)`).
     3. Derive `ownerKey = canonicalPathDigest = sha256(destinationKey)`.
     Then invoke `git rev-parse --absolute-git-dir` with `cwd: existingDir` AND
     **`{ stripRepoRedirection: true }`** (stripping inherited `GIT_DIR`,
     `GIT_WORK_TREE`, `GIT_COMMON_DIR`, `GIT_INDEX_FILE`, `GIT_OBJECT_DIRECTORY`,
     `GIT_ALTERNATE_OBJECT_DIRECTORIES`, and `GIT_CEILING_DIRECTORIES` via
     `gitDiscoveryEnvironment()` so inherited repository-redirection variables
     can NEVER misclassify a physical destination's true Git ownership domain!):
     - Preserve numeric exit code
       (`exitCode: Number.isInteger(error.code) ? error.code : null`, noting
       Node's `promisify(execFile)` sets numeric exit codes on `error.code`, not
       `error.status`) in `git()` error `details` (`src/git.mjs:11-21`) AND
       combine `error.details?.exitCode === 128` with `src/store.mjs:291-311`'s
       existing `isNonRepositoryWorkspace(existingDir, error)` (requiring BOTH
       expected exit code `128` + not-a-git-repository diagnostic AND
       `repositoryMetadataAbsent(existingDir)` confirming no `.git` metadata
       exists up the ancestor chain!) so corrupt `.git` metadata, `ENOENT` on
       `git`, `EACCES`, or operational Git failures ALWAYS **fail closed** and
       NEVER silently downgrade a Git target into a non-Git external destination!
     - When `planned: false` later materializes the file, re-resolve
       `destinationIdentity(file)` and verify `keyDigest` matches the registered
       `ownerKey` (catching symlinks created after planning while accepting
       case-variant spellings on case-insensitive volumes).
     - **Any destination inside a Git checkout (covering BOTH `kind: 'git'` AND
       `kind: 'external-file'` aliases pointing into any Git repo, including
       secondary member repos):** Store the owner claim and lock inside Git's
       untracked metadata directory:
       **`<absoluteGitDir>/ai-sdlc/test-plan-owners/<ownerKey>.json` and
       `.lock`**, with a fresh random `claimId` on every write (preventing ABA
       replay) and `workItemInstanceId` (preventing same-host competing-home
       collisions; legacy claims/work items without `workItemInstanceId` match
       on `(workItemId, host)` and backfill `workItemInstanceId` on update),
       with zero Git working-tree or staging-area noise:
       ```json
       {
         "schemaVersion": 1,
         "owner": "ai-sdlc-framework",
         "claimId": "tpclaim-...",
         "canonicalPath": "/abs/canonical/path/to/test-plan.md",
         "workItemId": "wi-...",
         "workItemInstanceId": "inst-...",
         "host": "claude",
         "coordinatorRepositoryId": "primary",
         "artifactId": "default"
       }
       ```
     - **Genuinely non-Git `external-file` destinations (outside ALL Git
       repositories where `error.details?.exitCode === 128 &&
       isNonRepositoryWorkspace(existingDir, error)` is true) & cross-home
       destination-keyed serialization (`withNonGitExternalLock`):**
       Preserve existing single-owner Copilot external Test Plan registration
       and synchronization unchanged without polluting external user
       directories. On **Claude**, refuse automatic `synchronizeTestPlan()`
       overwrite on genuinely non-Git `external-file` destinations **whenever an
       actual file write is needed (`updated !== original`)** (leaving
       `cycle.pendingPlanSync = true` and recording a bounded conflict) unless
       authorized via a prepared single-use `'test-plan-ownership'`
       `sync-non-git-external` decision below.
       To prevent cross-home lost updates when two independently authorized
       cooperating framework homes (two Claude homes, or a Copilot home and a
       Claude home) target the same genuinely non-Git external Test Plan file
       simultaneously — even when those processes have completely different
       `XDG_RUNTIME_DIR`, `TMPDIR`, `TEMP`, `TMP`, `HOME`, `USERPROFILE`,
       `COPILOT_HOME`, or `CLAUDE_CONFIG_DIR` environment variables! — serialize
       all cooperating non-Git external writes (BOTH Claude
       `applyDecision('sync-non-git-external')` AND Copilot
       `synchronizeTestPlan()` writing a non-Git external file) through a
       deterministic co-located leaf lock helper
       **`withNonGitExternalLock(canonicalPath, fn)`**:
       - Lock path: compute `ownerKey = destinationIdentity(canonicalPath).keyDigest`
         (reusing the exact same unified `destinationIdentity()` key as Git
         Test Plan claims and `canonicalPathDigest`!), and invoke
         `withLock(path.join(path.dirname(canonicalPath), '.ai-sdlc-' + ownerKey.slice(0, 16) + '.lock'), fn)`!
       - Because `canonicalPath` is already the physical resolved destination
         and `atomicWrite(canonicalPath, ...)` already creates and removes a
         temporary dotfile inside `path.dirname(canonicalPath)`, co-locating the
         transient `.ai-sdlc-<hash>.lock` in `path.dirname(canonicalPath)` is
         **100% independent of all process environment variables**, introduces
         zero new directory-permission requirements, never touches any live user
         home during tests, inherits `withLock()`'s symlink rejection (`'PATH'`),
         `0o600` hard-link creation, dead-owner recovery, and `finally` unlink
         (leaving zero persistent sidecars in the external directory after
         completion), and is always acquired strictly as a leaf lock AFTER
         `home work-item lock` (matching checkout-local Git owner lock order).
       - Re-verify `stripRepoRedirection: true` non-Git classification,
         canonical path, external locator binding, and live bytes **inside**
         `withNonGitExternalLock` before atomic replacement!
       - *Honest boundary disclosure:* `withNonGitExternalLock` serializes
         cooperating framework writers targeting the same physical destination
         regardless of differing process environments; it cannot OS-lock
         non-cooperating external editors, file-sync daemons, or non-POSIX
         remote SMB/network mounts. Because `atomicWrite()` performs async file
         writes, `handle.sync()`, up to `100 ms` of Windows replacement retries,
         and `syncDirectory()`, non-cooperating external writers remain guarded
         only up to the inside-lock `expectedOriginalDigest` pre-write check.
       *(Fixture isolation requirement for BOTH existing and new tests: because
       `test/helpers.mjs:160-178` creates `.test-data/<uuid>` inside the
       enclosing framework checkout AND `scripts/test-runner.mjs:443-446`
       redirects `TMPDIR`/`TMP`/`TEMP` into `.test-data/.../coverage-work`
       during `npm run test:coverage` while `stripRepoRedirection: true`
       intentionally deletes `GIT_CEILING_DIRECTORIES`, `os.tmpdir()` inside a
       coverage worker does NOT guarantee a genuinely non-Git directory!
       Therefore:
       1. Give `T-45` (`test/multi-repository-artifacts.test.mjs:829-888`) a
          fixture-owned initialized sibling Git repository inside `f.root`
          (e.g. `path.join(f.root, 'external-docs')`, cleaned up in `t.after()`);
       2. Have `scripts/test-runner.mjs` snapshot the pre-override host OS temp
          directory into `SDLC_TEST_OUTSIDE_GIT_TMPDIR` (only when strictly
          outside `repositoryRoot` and outside any Git repo) BEFORE coverage
          mode overrides `TMPDIR`/`TMP`/`TEMP`;
       3. In `T-CCS03`, allocate the genuinely non-Git external Test Plan
          fixture under `process.env.SDLC_TEST_OUTSIDE_GIT_TMPDIR ?? os.tmpdir()`,
          positively assert via `git(..., { stripRepoRedirection: true })` that
          the created directory returns `exitCode === 128` +
          `isNonRepositoryWorkspace() === true`, clean it up unconditionally in
          `t.after()`, verify two cooperating processes with distinct
          `XDG_RUNTIME_DIR`/`TMPDIR`/`TEMP`/`TMP`/`COPILOT_HOME`/`CLAUDE_CONFIG_DIR`
          serialize cleanly via `withNonGitExternalLock`, and verify zero files
          are created under the enclosing framework checkout's `.git/ai-sdlc/`!)*
   - **Prepared single-use `'test-plan-ownership'` decision contract —
     `persistedJsonBytes`-exact transaction preflight, receipt-bound exact
     event-ID write-ahead recovery, bounded transitive supersession, separate
     content-addressed 4 MiB staged-object storage, revalidated
     locator/authority/domain, historical archival, and crash-safe post-commit
     projection (ZERO recursive locking, ZERO pre-event `pendingPlanSync = false`
     writes):**
     Add closed decision kind `'test-plan-ownership'` in `src/authority.mjs` /
     `src/decisions.mjs` (always requiring `decision prepare` -> user receipt ->
     `decision apply`, single-use durable consumption, and validated user
     receipt). **Historical archival & replay isolation (`src/authority.mjs`,
     `src/operations.mjs`, `src/audit.mjs`):** Exclude `'test-plan-ownership'`
     from `activeEvents()` (`src/authority.mjs:164-173`) — completed ownership
     takeovers and non-Git syncs are durable historical audit facts, NOT
     standing future authority grants — so unaudited events remain protected in
     active records until audited, `pruneWork()` (`src/operations.mjs:924-1017`)
     cleanly archives audited dependency-free `'test-plan-ownership'` events to
     `evidence/` (preventing unbounded working-set exhaustion across repeated
     external synchronizations), and `replayAudit()` (`src/audit.mjs:109-115`)
     verifies their sequence/integrity without re-importing completed ownership
     decisions as active grants!
     Because `store.transaction()` (`src/store.mjs:583-631`) prepopulates
     `writes` from `state.recoveredRecordIds`, stages referenced-cycle evidence
     via `stageCycleEvidence()` **after** `action(tx)` returns, writes `cycle`
     records (priority 1) **before** `event` records (priority 2), and
     `writeJson()` appends a trailing `\n` (`+1` byte) that `readJson()` /
     `readBytes()` counts against `LIMITS.checkpoint` / `recordLimit(record)`:
     1. **Separated canonical vs newline-framed JSON budgeting
        (`persistedJsonBytes` / `persistedJsonBudget` in `src/core.mjs`),
        `validateRenderedTestPlanBudget()`, and WeakMap-safe exact
        final-projection preflight (`tx.canCommitWith()` + pure
        `projectCycleEvidence()` in `src/validation-evidence.mjs`):**
        - **Canonical vs newline-framed boundary (`src/core.mjs`,
          `src/files.mjs`, `src/store.mjs`, `src/audit.mjs`, `src/artifacts.mjs`):**
          Keep `byteSize()`, `budget()`, and `safeRecord()` strictly on
          **canonical bytes** so legacy exact-limit schema-1 read/replay
          (`65,536` B historical events) AND raw newline-free
          `validation/objects/*.json` (`src/validation-catalog.mjs:23-34,141`,
          written without trailing `\n`) remain 100% compatible! Enforce
          exported `persistedJsonBytes(value) = Buffer.byteLength(canonical(value), 'utf8') + 1`
          and `persistedJsonBudget(value, limit, label)` strictly at **every
          newly written newline-framed `writeJson()` / `publishExclusiveJson()`
          / `updateJson()` boundary**: `updateJson()`,
          `Store._transactionLocked()` newly written active records and
          `checkpoint.json`, `validateTransactionBudget()` /
          `tx.canCommitWith()`, AND **manifest + binding writers**
          (`Store.init()`, `Store.bindMember()`, `registerArtifact()` enforcing
          `persistedJsonBudget(..., LIMITS.checkpoint)` on
          `.sdlc/work-items/<id>.json` and `binding.json` before write,
          preventing any 1-byte exact-limit write-then-fail-to-load cliff!).
          **Exact-65,536-byte legacy schema-1 persistent audit replay
          preservation (`src/audit.mjs:150-156`, `src/files.mjs:398-403`,
          `src/store.mjs:592-625`):** Add an explicit internal helper
          `tx.restoreLegacyEvent(event)` used **strictly** by
          `replayAudit(store, workItemId, { persist: true, recovery: true })`
          (called from `resume()`, `src/recovery.mjs:336-338`) after
          `verifyEvent(event)` succeeds: if `persistedJsonBytes(event) <=
          recordLimit(event)` (the normal `<= 65,535` canonical-byte case),
          write normally with trailing `\n`; if `event.cliHost === undefined &&
          byteSize(event) === recordLimit(event)` (an exact-`65,536`-canonical-byte
          verified historical schema-1 event from Git audit trailers!), validate
          via canonical `safeRecord(event, recordLimit(event))` (`<= 65,536` B)
          and persist via `immutableJson(file, event, { trailingNewline: false })`
          (extending `immutableJson()` so `{ trailingNewline = true }` defaults
          to `writeJson()` while `trailingNewline: false` writes exact canonical
          UTF-8 `65,536` bytes without trailing `\n`, which `readJson()` /
          `readBytes(..., 65536)` reads and parses cleanly!). In
          `Store._transactionLocked()` and `tx.canCommitWith()`, skip unchanged
          already-persisted immutable records so a restored exact-`65,536`-B
          legacy event in `records/` never blocks unrelated future transactions,
          while ALL newly created events (both Copilot and Claude) strictly
          enforce `persistedJsonBytes(event) <= LIMITS.decision`!
        - **Rendered Test Plan `specification-snapshot` budget preflight
          (`validateRenderedTestPlanBudget(workItemId, locatorKey, rendered)` in
          `src/artifacts.mjs`):** Because `resolveTestSpecification()`
          (`src/artifacts.mjs:414-425`) embeds every Test Plan document inside
          `{ schemaVersion: 1, kind: 'specification-snapshot', workItemId,
          locator, contents }` and calls `objectReference(snapshot)` (`budget <=
          LIMITS.artifact`), a raw file near `4,194,304` B can overflow
          `LIMITS.artifact` once JSON-wrapped and escaped! Therefore,
          `validateRenderedTestPlanBudget()` checks **BOTH**
          `Buffer.byteLength(rendered, 'utf8') <= LIMITS.artifact` **AND**
          `objectReference({ schemaVersion: 1, kind: 'specification-snapshot',
          workItemId, locator: locatorKey, contents: rendered })` strictly
          **BEFORE** staging or applying `sync-non-git-external`, before
          writing ANY Test Plan file in `synchronizeTestPlan()` (inline OR
          `storageVersion === 2` referenced cycles), and before materializing a
          Test Plan in `registerArtifact()` (`planned: false`) — failing closed
          with `CAPACITY` before mutating disk so no Test Plan can ever render
          into an unresolvable snapshot!
        - **WeakMap-safe referenced-cycle dry-run projection (`tx.canCommitWith()`
          + shared pure `projectCycleEvidence(candidateCycle, liveCycle)` in
          `src/validation-evidence.mjs`):** Because `catalogs`
          (`src/validation-catalog.mjs:9`) and `views`
          (`src/validation-evidence.mjs:13,475-483`) are module-private
          `WeakMap`s keyed on the original live `cycle` object identity,
          cloning a `storageVersion === 2` cycle throws `EVIDENCE`, while
          calling `stageCycleEvidence()` directly mutates `view.prefixes`,
          `slot.historyRef`, `view.pageRefs`, `view.root`, `view.dirty`,
          `view.dirtyRoot`, `tx.validationObjects`, and `cycle.testOutcomeRef`!
          Extract one pure, side-effect-free helper
          **`projectCycleEvidence(candidateCycle, liveCycle)`** in
          `src/validation-evidence.mjs` used by **BOTH** dry-run
          `tx.canCommitWith()` AND real `stageCycleEvidence(tx, cycle)`:
          - When `candidateCycle.storageVersion !== 2`, returns
            `{ changed: false, cycle: candidateCycle, objects: new Map() }`;
          - When `candidateCycle.storageVersion === 2`, reads `view =
            viewFor(liveCycle)` from the live `pending.get(candidateCycle.id)`
            object identity WITHOUT mutating `liveCycle`, `view`, `slot`, or
            `tx.validationObjects`; if `!view.dirty.size && !view.dirtyRoot &&
            digest(view.root.selectionSources) === digest(candidateCycle.sources)`,
            returns `{ changed: false, cycle: candidateCycle, objects: new Map() }`;
            otherwise projects every dirty `test-history` / `outcome-page` /
            `outcome-root` object into a local `Map` (validating each via
            `objectReference()`), builds cloned `nextPageRefs` / `nextPrefixes`
            / `nextRoot`, and returns `{ changed: true, cycle: { ...candidateCycle,
            testOutcomeRef: nextRootRef }, objects, nextPageRefs, nextPrefixes,
            nextSlotHistoryRefs, nextRoot }`!
          - Inside `tx.canCommitWith(candidateWrites, candidateRemovals)`: build
            local `projectedPending = new Map(pending)` and `projectedWrites =
            new Map(writes)` (including `state.recoveredRecordIds`), apply
            `candidateWrites`/`candidateRemovals`, run
            `projectCycleEvidence(projectedRecord, pending.get(projectedRecord.id) ?? projectedRecord)`
            for every cycle in `projectedPending.values()` (replacing any
            changed cycle in `projectedPending`/`projectedWrites` with zero
            mutation to live `cycle`, `view`, or `tx.validationObjects`!), and
            verify ALL `Store.transaction` invariants (`persistedJsonBytes` on
            every written record and on `projectedCheckpoint` with
            `revision + 1` if a commit is needed (using the same recovery
            no-op test as the actual commit), active `LIMITS.workingSet`,
            persisted pre-removal
            `peak` `LIMITS.workingSet`, `LIMITS.blockers`, `LIMITS.unresolved`)
            strictly BEFORE marking `mutationState: 'in-progress'` or mutating
            disk!
          - At real commit time, `synchronizeTestPlan()` mutates the **live
            `cycle` object in place** (preserving its `catalogs`/`views` WeakMap
            identity!) ONLY AFTER `tx.canCommitWith([draft])` succeeds, and real
            `stageCycleEvidence(tx, cycle)` applies `projectCycleEvidence(cycle, cycle)`!
     2. `applyDecision` **NEVER clears `cycle.pendingPlanSync` before
        `tx.put(event)` commits**, and **NEVER calls `synchronizeTestPlan()`
        recursively inside its own transaction lock**.
     3. **Path-length-independent `pending-targets/<decisionId>.json` (`<=
        LIMITS.record`, max `2,842` B for `sync-non-git-external` and `2,363` B
        for `reclaim-owner` even with all 100-char IDs, 8x 94-char ancestors,
        and `admittedSequence`!) and serialized post-commit cleanup under
        `workItemLock`:** Never embed arbitrary-length `canonicalPath` strings
        inside `pending-targets/<decisionId>.json` (`sync-non-git-external`
        references its already-persisted `locatorId` + `canonicalPathDigest`;
        `reclaim-owner` stores `{ schemaVersion: 1, canonicalPath }` separately
        in content-addressed
        `pending-ownership-objects/path-<canonicalPathDigest>.json` (`<=
        LIMITS.checkpoint`), verified at `applyDecision` against
        `destinationIdentity(canonicalPath).keyDigest === effect.canonicalPathDigest`)!
        Inside `prepareDecision`, ALSO explicitly preflight the worst-case
        admitted `in-progress` form (populating max-length placeholder
        `admittedReceiptId`, 64-hex `admittedReceiptDigest`,
        `admittedPolicyGeneration`, `admittedSequence`, and ISO `admittedAt`)
        via `persistedJsonBudget(projectedInProgress, LIMITS.record, 'Pending
        ownership target')` so an un-admittable decision is mathematically
        impossible! Immediately before the external write/claim mutation
        (strictly AFTER building `candidateEvent` with its allocated monotonic
        `candidateEvent.sequence = Math.max(tx.checkpoint.policyGeneration ?? 0,
        ...tx.all().filter(r => r.type === 'event').map(r => r.sequence)) + 1`
        (`src/decisions.mjs:268-270`) and AFTER all freshness, live-ancestry,
        authority, locator, and `tx.canCommitWith([candidateEvent], removals)`
        checks pass!), atomically update `pending-targets/<decisionId>.json`
        (`persistedJsonBytes <= LIMITS.record`) with **`mutationState:
        'in-progress'`**, `admittedReceiptId: receipt.id`,
        `admittedReceiptDigest: digest(receipt)`, `admittedPolicyGeneration:
        tx.checkpoint.policyGeneration`, **`admittedSequence:
        candidateEvent.sequence - 1`** (strictly validated as
        `Number.isSafeInteger(target.admittedSequence) && target.admittedSequence
        >= 0` on every `in-progress` marker — never reading a nonexistent
        `tx.checkpoint.lastEventSequence` field!), and `admittedAt:
        now(store.clock)`.
        For both ownership actions, use the existing test fault injector at
        `ownership:after-mutation-before-event` only after the destination
        write is durable and before the event is published. At that boundary
        the `in-progress` marker is unresolved. The existing `record:event`
        fault fires after immutable event publication (`src/store.mjs:619-629`);
        there the event is committed and recovery finishes its projection and
        retirement, without reapplying the effect.
        Separate transactional pending-record retirement from marker/object
        cleanup. The read-only scan produces `staleMarkersToClean` and
        `pendingRecordIdsToRetire`. Include a matching surviving
        `pending-decision` record for every discharged `in-progress` marker
        (committed self or superseding event) as well as stale `prepared`
        markers. Require the record at that ID to match the marker's work
        item, kind and effect digest before retiring it; a mismatched record
        is a recovery conflict, not grounds for deletion.
        - `applyDecision`, `synchronizeTestPlan`, `pruneWork`, and mutating
          `resume` stage the identified `tx.remove` calls in the preflighted
          transaction. `resume` and `pruneWork` sweep all markers, even for
          destinations that are no longer registered. After a successful
          commit, `tx.afterCommit(...)` runs under `workItemLock` and calls
          `applyOwnershipCleanupPlan(store, workItemId, markerIds)` to
          unlink the named markers and remove objects no remaining marker
          references. If the pending record was already removed, the same
          cleanup can run after a verified unchanged recovery transaction.
          If any record retirement fails, do not unlink its marker.
        - Inside non-transactional `registerArtifact()` (which already holds
          `workItemLock` directly around `manifestFile` writes,
          `src/artifacts.mjs:46-53`), invoke `applyOwnershipCleanupPlan(...)`
          strictly after the manifest commit, and only for markers with no
          surviving pending record. Defer the others to transactional
          recovery; do not erase the evidence needed to retire the record.
        - Pure read-only callers (`status`, `check`, read-only `resume`) NEVER
          invoke `applyOwnershipCleanupPlan(...)`.
        Then invoke post-commit `synchronizeTestPlan()` alongside
        `staging-result`, `review-result`, and `revocation` at
        `src/decisions.mjs:302-305`.
     - **Strictly read-only uncommitted-mutation guard
       (`pendingOwnershipMutationState(store, workItemId, manifest, records,
       canonicalPath)`):** Computes `targetKeyDigest =
       destinationIdentity(canonicalPath).keyDigest` and scans
       `<home>/sdlc/runtime/work-items/<id>/pending-targets/*.json` (with
       explicit `{ limit: LIMITS.record }`; zero extra I/O when empty; performs
       **zero disk writes/unlinks**, and fails closed if any file is malformed,
       unreadable, or carries an `in-progress` marker without a nonnegative
       integer `admittedSequence`). For every target with
       `target.canonicalPathDigest === targetKeyDigest && target.mutationState
       === 'in-progress'`, look up **strictly the exact deterministic event ID
       `event-${target.decisionId}`** (first in active `records`, then in
       archived `evidence/event-${target.decisionId}.json` if already pruned)
       and verify **ALL NINE** exact attribution checks:
       1. `event.id === 'event-' + target.decisionId`;
       2. `event.type === 'event' && event.kind === 'test-plan-ownership'`;
       3. `event.workItemId === workItemId`;
       4. `eventHost(event) === store.cliHost`;
       5. `(event.workItemInstanceId ?? null) === (manifest.workItemInstanceId ?? null)`;
       6. `verifyEvent(event)` passes (validating canonical `event.digest` and
          schema/envelope consistency);
       7. `digest(event.effect) === target.effectDigest`;
       8. **`event.sourceReceiptId === target.admittedReceiptId`**; AND
       9. **`event.sourceReceiptDigest === target.admittedReceiptDigest`**.
       (Earlier committed or archived events with a DIFFERENT `decisionId`, or
       any receipt mismatch, can **NEVER** discharge a newer interrupted
       marker!)
       ONLY when all 9 assertions hold on `event-${target.decisionId}` — **OR**
       a strictly newer committed `'test-plan-ownership'` event in
       `records`/`evidence/` (`event.sequence > target.admittedSequence` and
       `event.id !== 'event-' + target.decisionId`) passes checks 2–6 with
       `event.effect?.canonicalPathDigest === target.canonicalPathDigest` AND
       lists `target.decisionId` in
       `[event.effect.supersedesInterruptedDecisionId, ...(event.effect.supersededInterruptedDecisionIds ?? [])]`! —
       does `pendingOwnershipMutationState()` treat the target as discharged
       and include `target.decisionId` in its returned `staleMarkersToClean`
       list with its matching pending-record retirement, if one is still
       needed. Read-only inspection never mutates disk. Otherwise (NO
       committed attribution exists yet!),
       BOTH `synchronizeTestPlan()` AND `registerArtifact()` MUST refuse to
       credit the uncommitted side effect: `synchronizeTestPlan()` skips the
       `updated === original` zero-write fast path and refuses to accept a
       claim with `claimId === target.nextClaimId`, reporting
       `code: 'INTERRUPTED_OWNERSHIP_MUTATION'` (with `interruptedDecisionId:
       target.decisionId`) and keeping `pendingPlanSync = true`;
       `registerArtifact()` rejects any live claim matching
       `target.nextClaimId` with `CONFLICT` directing either exact-receipt retry
       via `decision apply` (supplying `{ decisionId, receiptId, input }` via
       stdin or `--input-file`) or freshly authorized supersession below!
     - **Exact-receipt retry (covering crashes BOTH before AND after physical
       mutation), apply-time live supersession ancestry revalidation, and
       bounded transitive supersession (`<= 8`):**
       - **Same-decision retry (`decision apply` with JSON `{ decisionId,
         receiptId, input }` on stdin or `--input-file`):** Whenever
         `target.mutationState === 'in-progress'`, **MUST enforce exact equality
         of `receipt.id === target.admittedReceiptId`, `digest(receipt) ===
         target.admittedReceiptDigest`, AND `tx.checkpoint.policyGeneration ===
         target.admittedPolicyGeneration`** (in addition to `decisionId`,
         `kind`, `effect`, `workItemId`, `workItemInstanceId`, live ancestry,
         and live destination/locator checks!). If a retry supplies a DIFFERENT
         genuine receipt B for the same `pendingDecisionId` (or
         `policyGeneration` changed), **fail closed with `ID_CONFLICT` /
         `STALE`** — NEVER attributing an already-applied side effect admitted
         under receipt A to receipt B! Inside the destination lock, handle ALL
         THREE crash states for `mutationState === 'in-progress'` (crash before
         physical write -> original still present -> execute physical write now;
         crash after physical write -> intended result already present ->
         idempotent completion; neither -> fail closed `CONFLICT`/`STALE`).
       - **Apply-time live ancestry revalidation, generated-only nonced
         ownership IDs, stale `prepared` retirement, & complete no-reuse guard
         (preventing orphaned concurrent supersessions, post-archive ID reuse,
         and abandoned `prepared` resource accumulation):**
         1. **Generated-only nonced `decisionId` & full post-archive reuse
            forbid:** In `prepareDecision()`, **forbid caller-supplied
            `input.id`** when `input.kind === 'test-plan-ownership'`
            (`requireThat(input.id === undefined, 'INPUT', 'Ownership decisions
            use generated content-bound IDs')`) and embed a fresh unique nonce
            on every prepared ownership `effect` (`nextClaimId = newId('tpclaim')`
            on `reclaim-owner`, `syncNonce = newId('tpsync')` on
            `sync-non-git-external`, both validated via `id(...)` in
            `validateEffect()`). In BOTH `prepareDecision` and `applyDecision`,
            forbid reusing any `decisionId` present in `pending-targets/`,
            active `records`, archived `evidence/event-<id>.json`, **OR any
            active or archived `'test-plan-ownership'` event's
            `[event.effect.supersedesInterruptedDecisionId, ...(event.effect.supersededInterruptedDecisionIds ?? [])]`**
            (`ID_CONFLICT`, except exact idempotent replay/retry of the same
            live `decisionId`) — closing superseded `D0` ID reuse even after
            superseding event `D1` is audited and archived by `pruneWork()`!
         2. **Apply-time live ancestry revalidation:** Inside `applyDecision`
            (strictly under `workItemLock` BEFORE mutating disk), re-scan
            `pending-targets/*.json` for ALL currently unresolved
            `mutationState === 'in-progress'` targets matching `(workItemId,
            canonicalPathDigest)` excluding `decisionId` itself
            (`liveUnresolved`): **require EXACT set equality** between
            `liveUnresolved` and `effect.supersededInterruptedDecisionIds ?? []`
            (and require live head equality with
            `effect.supersedesInterruptedDecisionId ?? null` when non-empty)!
            If a concurrently prepared decision `D1` entered `in-progress`
            (even zero-rewrite reconciliation) and crashed after `D2` was
            prepared against `[D0]`, `D2`'s `applyDecision` sees
            `liveUnresolved = { D0, D1 } !== { D0 }` and **fails closed with
            `STALE`** — NEVER silently expanding a receipt-bound `effect` or
            orphaning `D1`!
         3. **Serialized retirement of provably stale `mutationState ===
            'prepared'` ownership decisions & objects (never touching unresolved
            `'in-progress'` markers!):** Whenever ANY `'test-plan-ownership'`
            decision commits in `applyDecision` (inside the same `tx`, where
            committing advances `policyGeneration` to `candidateEvent.sequence`)
            — AND during `pruneWork()` (`src/operations.mjs`) and `resume()`
            maintenance under `workItemLock` — scan `pending-targets/*.json`
            for any OTHER target strictly with **`mutationState === 'prepared'`**
            (NEVER auto-retiring any unresolved `mutationState === 'in-progress'`
            marker!) whose `pending-decision` record is missing or provably
            stale (`pending.policyGeneration < nextPolicyGeneration` /
            `< tx.checkpoint.policyGeneration`). Remove those stale `prepared`
            `pending-decision` records inside `tx` (reclaiming active
            `LIMITS.workingSet` immediately!) and include their `decisionId`s
            in `applyOwnershipCleanupPlan(...)` scheduled inside
            `tx.afterCommit(...)` under `workItemLock` (unlinking each stale
            `pending-targets/<staleId>.json` and garbage-collecting every
            `pending-ownership-objects/*` file no longer referenced by any
            remaining `pending-targets/*.json`!).
       - **Freshly authorized bounded supersession (`supersedesInterruptedDecisionId`
         + `supersededInterruptedDecisionIds`, handling repeated interrupted
         supersessions `D0 -> D1 -> D2` cleanly with zero orphaned markers!):**
         When an interrupted `in-progress` mutation cannot be retried with its
         original admitted receipt/generation/live state, preparing a **fresh**
         receipt-bound `'test-plan-ownership'` decision `D_k` targeting the same
         `canonicalPathDigest` detects ALL unresolved `in-progress` targets for
         `(workItemId, canonicalPathDigest)` (selecting head `D_{k-1}` by newest
         `admittedAt` / `decisionId` tie-breaker), validates that every ancestor
         matches `workItemId`, `cliHost`, `workItemInstanceId`, and
         `canonicalPathDigest`, computes the complete deduplicated chain
         `supersededChain` (failing closed with `CAPACITY` if
         `supersededChain.length > 8`!), and binds BOTH
         `supersedesInterruptedDecisionId: D_{k-1}` AND
         `supersededInterruptedDecisionIds: supersededChain` on `effect` (and
         `supersededChain` in `pending-targets/<D_k>.json`):
         - For `reclaim-owner`: binds the **current live claim on disk** as
           `expectedClaimId` / `expectedOwnerDigest` — whether `D_{k-1}`
           crashed BEFORE replacing the claim (original claim still present) OR
           AFTER replacing the claim (`claim.claimId === headTarget.nextClaimId`)
           — validates fresh active `artifact-location` authority (when
           external), and mints a brand-new `nextClaimId`;
         - For `sync-non-git-external`: binds the **current live bytes** on disk
           as `expectedOriginalDigest` and freshly rendered bytes against
           current evidence as `intendedContentDigest` (preflighted with
           `validateRenderedTestPlanBudget()`, permitting explicit user
           reconciliation even when live bytes already equal
           `intendedContentDigest`, in which case `applyDecision` writes zero
           extra bytes and commits the reconciling durable `event`!).
         When `applyDecision` commits `event-<D_k>` (removing any obsolete
         `pending-decision` records in `supersededChain` inside the same `tx`),
         post-commit `tx.afterCommit(...)` (under `workItemLock`) unlinks
         `pending-targets/<D_k>.json` **AND EVERY `pending-targets/<ancestorId>.json`
         in `supersededChain`** (plus unreferenced `pending-ownership-objects/*`
         files). If the process stops after writing `event-<D_k>` but before
         the checkpoint or pending-record removals, recovery uses that event
         and its superseded IDs to reproject the checkpoint, retire the
         surviving matching pending records, then remove the markers. No
         ownership effect is applied again.
     - **`action: 'reclaim-owner'`:**
       - At `decision prepare`, accept optional transient top-level
         `ownershipTarget` (`{ kind: 'git', repositoryId, path, artifactId }` OR
         `{ kind: 'external-file', repositoryId, externalPath, authorizationId, artifactId }`
         — enabling reclaim even for an **unregistered** external destination
         whose failed `registerArtifact` never created a committed locator!),
         validate active `artifact-location` authority when `externalPath` is
         used, resolve `dest = destinationIdentity(targetPath)` (`canonicalPath =
         dest.canonicalPath`, `canonicalPathDigest = dest.keyDigest`) +
         `<absoluteGitDir>` (`stripRepoRedirection: true`) + live owner claim,
         generate a fresh deterministic `nextClaimId = newId('tpclaim')`, detect
         all unresolved `in-progress` targets for `canonicalPathDigest` to
         compute bounded `supersededChain` (`<= 8`), bind
         `effect = { action: 'reclaim-owner', canonicalPathDigest, repositoryId, artifactId, expectedClaimId, expectedOwnerDigest, nextClaimId, newOwner: { workItemId, workItemInstanceId, host, artifactId }, ...(supersededChain.length ? { supersedesInterruptedDecisionId: supersededChain[0], supersededInterruptedDecisionIds: supersededChain } : {}) }`,
         write `{ schemaVersion: 1, canonicalPath }` (`persistedJsonBudget <=
         LIMITS.checkpoint`) to home-local
         `<home>/sdlc/runtime/work-items/<id>/pending-ownership-objects/path-<canonicalPathDigest>.json`
         inside `workItemLock`, preflight the worst-case admitted `in-progress`
         form via `persistedJsonBudget(..., LIMITS.record)`, and persist the
         path-length-independent pure-metadata record (`<= LIMITS.record`)
         `{ schemaVersion: 1, decisionId, workItemId, cliHost: store.cliHost, workItemInstanceId: manifest.workItemInstanceId ?? null, action: 'reclaim-owner', mutationState: 'prepared', effectDigest: digest(effect), targetKind, repositoryId, artifactId, canonicalPathDigest, authorizationId, nextClaimId, ...(supersededChain.length ? { supersedesInterruptedDecisionId: supersededChain[0], supersededChain } : {}) }`
         strictly under
         `<home>/sdlc/runtime/work-items/<id>/pending-targets/<decisionId>.json`
         (keeping absolute host paths strictly out of `effect`, shared manifest,
         and `pending-targets/`!).
       - At `decision apply` (inside `store.transaction(workItemId)` under
         `workItemLock`):
         1. Read `pending-targets/<decisionId>.json` (`{ limit: LIMITS.record }`)
            and `pending-ownership-objects/path-<canonicalPathDigest>.json`
            (`{ limit: LIMITS.checkpoint }`), verifying `decisionId`,
            `workItemId`, `cliHost`, `workItemInstanceId`,
            `destinationIdentity(canonicalPath).keyDigest ===
            effect.canonicalPathDigest`, and `effectDigest === digest(effect)`;
            if `target.mutationState === 'in-progress'`, enforce exact
            `receipt.id === target.admittedReceiptId && digest(receipt) ===
            target.admittedReceiptDigest && tx.checkpoint.policyGeneration ===
            target.admittedPolicyGeneration` (failing closed `ID_CONFLICT` /
            `STALE` on mismatch!); revalidate exact live unresolved `in-progress`
            ancestry set equality against `effect.supersededInterruptedDecisionIds`
            (`STALE` on any concurrent supersession change!);
         2. **Revalidate live `artifact-location` authority (preventing
            time-based expiry bypass):** When `targetKind === 'external-file'`,
            re-verify inside the transaction that `authorizationId` is STILL an
            active, unrevoked, unexpired (against `store.clock.now()` via
            `activeEvents(tx.all(), { cycleId, clock: store.clock })`)
            `permission` event with `grant === 'artifact-location'` whose scope
            matches `repositoryId` and `canonicalPath` (failing closed with
            `AUTHORITY` / `STALE` if expired or revoked since `prepareDecision`!);
         3. Build the exact candidate `event` (allocating monotonic
            `event.sequence` via `src/decisions.mjs:268-270`, computing
            `admittedSequence = event.sequence - 1`) and run
            **`tx.canCommitWith([event], removals)`** (including removal of
            `pending-decision`, every superseded `pending-decision` in
            `supersededChain`, and any provably stale `prepared`
            `'test-plan-ownership'` `pending-decision` records, preflighting
            `persistedJsonBytes`, `recoveredRecordIds`, and pure
            `projectCycleEvidence()`) strictly BEFORE mutating `mutationState`
            or the checkout-local claim;
         4. **Freshly re-resolve** `destinationIdentity(canonicalPath)`,
            `<absoluteGitDir>` (`stripRepoRedirection: true`), and the
            checkout-local claim file under the checkout-local owner lock,
            **re-evaluating live unexpired `artifact-location` authority against
            `store.clock.now()` (`activeEvents(tx.all(), { cycleId, clock:
            store.clock })` matching `repositoryId` and `canonicalPath`) when
            `targetKind === 'external-file'` strictly INSIDE the checkout-local
            owner lock immediately before admitting `mutationState:
            'in-progress'` or mutating/completing the claim** (failing closed
            with `AUTHORITY` / `STALE` if the grant expired while waiting on the
            lock!), and handle ALL THREE states cleanly:
            - **Branch 1 (Original claim still present — covers BOTH fresh
              `prepared` AND `in-progress` crash before claim replacement!):**
              `claim.claimId === effect.expectedClaimId && digest(claim) ===
              effect.expectedOwnerDigest` -> if `target.mutationState ===
              'prepared'`, first atomically persist `mutationState:
              'in-progress'` (plus `admittedReceiptId`/`admittedReceiptDigest`/
              `admittedPolicyGeneration`/`admittedSequence: event.sequence - 1`/
              `admittedAt`) to `pending-targets/<decisionId>.json`; THEN
              atomically write the replacement claim carrying deterministic
              `claimId: effect.nextClaimId` and `workItemInstanceId:
              metadata.workItemInstanceId`;
            - **Branch 2 (Intended claim already present — strictly
              receipt-bound `in-progress` crash after claim replacement):**
              `target.mutationState === 'in-progress'` AND `claim.claimId ===
              effect.nextClaimId && claim.workItemInstanceId ===
              metadata.workItemInstanceId` -> treat takeover as already applied
              without failing `CONFLICT` or rewriting;
            - **Branch 3 (Neither expected original nor intended claim):**
              fail closed with `CONFLICT`!
         5. Commit `tx.put(event)` (removing `pending-decision`, every
            superseded `pending-decision` in `supersededChain`, and any
            provably stale `prepared` `'test-plan-ownership'` `pending-decision`
            records), schedule `applyOwnershipCleanupPlan(store, workItemId,
            [decisionId, ...supersededChain, ...stalePreparedIds])` strictly
            inside `tx.afterCommit(...)` (under `workItemLock`), and run
            post-commit `synchronizeTestPlan(store, input.workItemId)` outside
            the transaction lock.
     - **`action: 'sync-non-git-external'` (Claude only):**
       - At `decision prepare`, resolve the registered `external-file` Test Plan
         locator record (`records/<locatorId>.json`) for `(repositoryId,
         artifactId)` (verifying live active `artifact-location` authority for
         `locatorRecord.authorizationId` and capturing `locatorId`,
         `expectedBindingDigest = locatorRecord.bindingDigest`,
         `authorizationId = locatorRecord.authorizationId`, and
         `dest = destinationIdentity(locatorRecord.path)` with
         `canonicalPathDigest = dest.keyDigest`), verify the physical
         destination is genuinely non-Git (`stripRepoRedirection: true` +
         `exitCode === 128` + `isNonRepositoryWorkspace`), read live destination
         bytes `originalBytes` (`<= LIMITS.artifact`), compute exact rendered
         destination bytes `intendedBytes` from the current cycle +
         specification, **preflight `validateRenderedTestPlanBudget(workItemId,
         locatorKey, intendedBytes)`** (confirming BOTH raw UTF-8 `<=
         LIMITS.artifact` AND `specification-snapshot` `objectReference <=
         LIMITS.artifact`!), compute `expectedOriginalDigest =
         sha256(originalBytes)`, `stagedObjectDigest = intendedContentDigest =
         sha256(intendedBytes)`, `stagedByteLength = Buffer.byteLength(intendedBytes)`, mint fresh
         `syncNonce = newId('tpsync')`, detect all unresolved `in-progress`
         targets for `canonicalPathDigest` to compute bounded `supersededChain`
         (`<= 8`), bind
         `effect = { action: 'sync-non-git-external', syncNonce, canonicalPathDigest, repositoryId, artifactId, expectedBindingDigest, authorizationId, cycleId, candidateDigest, testSpecDigest, lastEvidenceSequence, expectedOriginalDigest, intendedContentDigest, ...(supersededChain.length ? { supersedesInterruptedDecisionId: supersededChain[0], supersededInterruptedDecisionIds: supersededChain } : {}) }`,
         write the **raw UTF-8 staged bytes separately** to a home-local
         content-addressed object
         **`<home>/sdlc/runtime/work-items/<id>/pending-ownership-objects/<stagedObjectDigest>.bin`**
         via `atomicWrite()` (strictly `<= LIMITS.artifact` = 4 MiB, read with
         `readBytes(objectFile, LIMITS.artifact)` — NEVER embedded inside JSON,
         so even a `> 1 MiB` rendered Test Plan never overflows the JSON
         metadata envelope or `readJson()`'s default 1 MiB limit!), preflight
         the worst-case admitted `in-progress` form via `persistedJsonBudget(...,
         LIMITS.record)`, and then persist the path-length-independent
         pure-metadata record (`<= LIMITS.record`, referencing `locatorId`
         instead of duplicating raw `canonicalPath`!)
         `{ schemaVersion: 1, decisionId, workItemId, cliHost: store.cliHost, workItemInstanceId: manifest.workItemInstanceId ?? null, action: 'sync-non-git-external', mutationState: 'prepared', effectDigest: digest(effect), repositoryId, artifactId, locatorId, expectedBindingDigest, authorizationId, cycleId, canonicalPathDigest, expectedOriginalDigest, intendedContentDigest, stagedObjectDigest, stagedByteLength, ...(supersededChain.length ? { supersedesInterruptedDecisionId: supersededChain[0], supersededChain } : {}) }`
         strictly in home-local
         `<home>/sdlc/runtime/work-items/<id>/pending-targets/<decisionId>.json`
         (zero host paths or file contents in shared records or
         `pending-targets/`!).
       - At `decision apply` (inside `store.transaction(workItemId)` under
         `workItemLock`):
         1. Validate live cycle matches `effect.cycleId`, `candidateDigest`,
            `testSpecDigest`, `cycle.lastEvidenceSequence ===
            effect.lastEvidenceSequence`, freshly rendered status bytes pass
            `validateRenderedTestPlanBudget(...)` AND still hash to
            `effect.intendedContentDigest` (failing closed with `STALE` /
            `CAPACITY` if new evidence arrived or budget exceeded since
            `prepareDecision`!), plus receipt validation;
         2. Read `pending-targets/<decisionId>.json` with `{ limit: LIMITS.record }`
            (verifying `decisionId`, `workItemId`, `cliHost`, `workItemInstanceId`,
            `effectDigest === digest(effect)`, and `stagedObjectDigest ===
            effect.intendedContentDigest`), if `target.mutationState ===
            'in-progress'` enforce exact `receipt.id ===
            target.admittedReceiptId && digest(receipt) ===
            target.admittedReceiptDigest && tx.checkpoint.policyGeneration ===
            target.admittedPolicyGeneration` (failing closed `ID_CONFLICT` /
            `STALE` on mismatch!), revalidate exact live unresolved `in-progress`
            ancestry set equality against `effect.supersededInterruptedDecisionIds`
            (`STALE` on any concurrent supersession change!), read raw staged
            bytes from `pending-ownership-objects/<stagedObjectDigest>.bin` via
            `readBytes(..., LIMITS.artifact)` and assert
            `bytes.length === target.stagedByteLength && digest(bytes) ===
            target.stagedObjectDigest` (failing closed with `RECOVERY` if
            missing or corrupt!), build the complete candidate `event`
            (allocating monotonic `event.sequence` via `src/decisions.mjs:268-270`,
            computing `admittedSequence = event.sequence - 1`), and **preflight
            `tx.canCommitWith([event], removals)`** (including `pending-decision`,
            every superseded `pending-decision` in `supersededChain`, and any
            provably stale `prepared` `'test-plan-ownership'` `pending-decision`
            records) strictly BEFORE entering the external mutation critical
            section;
         3. **Enter co-located `withNonGitExternalLock(liveCanonicalPath)` and
            revalidate live registered locator binding, live `artifact-location`
            authority, live physical ownership domain, AND live bytes atomically
            inside the critical section immediately BEFORE writing:**
            - Re-resolve the registered `role === 'test-plan'` `external-file`
              artifact matching `(effect.repositoryId, effect.artifactId)` and
              read its home-local `locator` record (`records/<locatorId>.json`,
              verifying `locator.id === target.locatorId`);
            - Assert **`liveLocator.bindingDigest === effect.expectedBindingDigest`**
              AND **`liveLocator.authorizationId === effect.authorizationId`**
              (catching same-path re-registration under another active
              authorization!) AND verify `effect.authorizationId` is STILL an
              active, unrevoked, unexpired `artifact-location` grant matching
              `effect.repositoryId` and `liveCanonicalPath` via `activeEvents()`
              (failing closed with `STALE`/`AUTHORITY` if rebound, revoked, or
              expired!);
            - Assert `destinationIdentity(liveLocator.path).keyDigest ===
              effect.canonicalPathDigest` (failing closed with `STALE` on any
              path/symlink redirection!);
            - Repeat physical Git discovery on the live destination's nearest
              existing ancestor directory with **`stripRepoRedirection: true`** —
              failing closed with `STALE` if the destination has since become
              part of ANY Git repository (requiring normal checkout-local
              ownership / `reclaim-owner`), or failing closed on any operational
              Git error;
            - Read live on-disk destination bytes (`liveDigest =
              sha256(liveBytes)`) and handle ALL THREE states cleanly:
              - **Branch 1 (Original bytes still present — covers BOTH fresh
                `prepared` AND `in-progress` crash before file replacement!):**
                `liveDigest === effect.expectedOriginalDigest`:
                - If `target.mutationState === 'prepared'`, first atomically
                  persist `mutationState: 'in-progress'` (plus
                  `admittedReceiptId`/`admittedReceiptDigest`/
                  `admittedPolicyGeneration`/`admittedSequence: event.sequence - 1`/
                  `admittedAt`) to `pending-targets/<decisionId>.json`;
                - If `liveDigest === effect.intendedContentDigest` (superseding
                  zero-rewrite reconciliation), perform zero redundant file
                  write; otherwise write exact verified staged object bytes
                  atomically via `atomicWrite()`;
              - **Branch 2 (Intended bytes already present — strictly
                receipt-bound `in-progress` crash after file replacement):**
                `target.mutationState === 'in-progress' && liveDigest ===
                effect.intendedContentDigest` -> complete idempotently without
                re-writing;
              - **Branch 3 (Neither expected original nor intended bytes):**
                **fail closed with `ARTIFACT_SYNC` / `STALE`** without
                overwriting!
         4. Commit `tx.put(event)` (removing `pending-decision`, every
            superseded `pending-decision` in `supersededChain`, and any
            provably stale `prepared` `'test-plan-ownership'` `pending-decision`
            records) **without** clearing `cycle.pendingPlanSync` pre-event;
            schedule `applyOwnershipCleanupPlan(store, workItemId, [decisionId,
            ...supersededChain, ...stalePreparedIds])` strictly inside
            `tx.afterCommit(...)` (under `workItemLock`, serialized against any
            concurrent `prepareDecision`!, plus stale-`prepared` retirement &
            orphan object reaping under `workItemLock` in `sdlc prune`/`sdlc
            resume`); then run post-commit
            `synchronizeTestPlan(store, input.workItemId)` outside the
            transaction lock (which immediately sees `updated === original`
            with no uncommitted mutation, performs zero file writes, preflights
            and commits `cycle.pendingPlanSync = false` in-place on the live
            `cycle`, deletes `cycle.planSyncConflicts`, and unlinks any
            `plan-sync-deferred.json` strictly in `tx.afterCommit(...)`!).
   - **Global lock order (deadlock-free):** Acquire request-scoped
     `AsyncLocalStorage` runtime lease FIRST (`store.withRuntimeLease`; with
     brief leaf `bootstrap.lock` released before `fn()` only on unowned first
     use), then EITHER leaf `sessions/input-guards/guards.lock` (strictly never
     nested with `sessions/<sessionId>.json.lock` or `workPath/.lock`), OR
     `registry.json.lock` (when touched) -> home-local work-item lock
     (`store.transaction(workItemId)`) -> the leaf destination Test Plan lock
     (EITHER checkout-local `<absoluteGitDir>/ai-sdlc/test-plan-owners/<ownerKey>.lock`
     OR co-located leaf `withNonGitExternalLock`). No code path ever acquires
     them in reverse order or re-acquires `workPath/.lock`.
   - **Registration (`registerArtifact(store, input)` covering both
     `planned: true` and `planned: false`, `src/artifacts.mjs:46-52,82-98,149-163`):**
     When `role === 'test-plan'` inside any Git checkout:
     - If claim file absent -> publish atomically via `publishExclusiveJson`
       with fresh `claimId` and `workItemInstanceId`. **Manifest-verified
       rollback:** If a subsequent step throws after publishing a new claim,
       re-read persisted `manifestFile` on disk FIRST; unlink the newly
       published claim (strictly by digest match) **only** if re-reading
       positively confirms the Test Plan artifact was NOT committed (retaining
       the claim if committed or uncertain).
     - If claim file exists and matches `(workItemId, this.cliHost, workItemInstanceId)`
       (with legacy omission fallback) **AND** read-only
       `pendingOwnershipMutationState()` confirms no uncommitted
       `mutationState: 'in-progress'` `reclaim-owner` pending target carries
       `nextClaimId === claim.claimId` without a matching committed
       `event-${target.decisionId}` (or superseding event) -> allow idempotent
       update/finalization (and if `staleMarkersToClean` is non-empty, execute
       `applyOwnershipCleanupPlan(...)` strictly **after** `manifestFile`
       durably commits while still holding `workItemLock`!); if an uncommitted
       `in-progress` `reclaim-owner` matches `claim.claimId` -> fail closed
       with `CONFLICT` directing retry of `decision apply` or freshly
       authorized supersession!
     - If claim file exists for a different owner -> fail closed with `CONFLICT`
       directing the user to prepare and apply a `'test-plan-ownership'`
       `reclaim-owner` decision before re-registering.
   - **Schema-validated, capacity-safe `cycle.planSyncConflicts`, zero-write
     already-current no-op detection, centralized deferred ownership handling
     across ALL 8 automatic `synchronizeTestPlan()` callers, and guaranteed-fit
     1,536-byte `resume()` (`src/schemas.mjs:23-27`, `src/artifacts.mjs:438-485`,
     `src/validation.mjs:226-233,577,706`, `src/hooks.mjs:220-229`,
     `src/operations.mjs:498,672,918-921`, `src/decisions.mjs:302-305`,
     `src/github/store-bridge.mjs:350-353`, `src/recovery.mjs:373-388,418-460`):**
     - **Closed `FIELDS.cycle` schema extension (`src/schemas.mjs:23-27,234-257`),
       exact transaction-budget preflight, and zero-byte-growth
       `plan-sync-deferred.json` fallback:**
       Extend `FIELDS.cycle` with TWO optional fields valid on **both** inline
       cycles and `storageVersion === 2` referenced cycles:
       - `planSyncConflicts`: optional non-empty array of `1..16` bounded objects
         sorted deterministically by `(repositoryId, artifactId)`, each strictly
         validated via `object(item, ['repositoryId', 'artifactId', 'code', 'targetKind', 'ownerHost', 'ownerWorkItemId', 'ownerWorkItemInstanceId', 'interruptedDecisionId'], ['repositoryId', 'artifactId', 'code', 'targetKind'])`
         with `id(item.repositoryId)`, `id(item.artifactId)`,
         `choice(item.code, ['TEST_PLAN_OWNERSHIP_CONFLICT', 'NON_GIT_EXTERNAL_SYNC_REQUIRED', 'INTERRUPTED_OWNERSHIP_MUTATION'])`,
         `choice(item.targetKind, ['git', 'external-file'])`, optional
         `choice(item.ownerHost, ['copilot', 'claude'])`, optional `id(...)` on
         `ownerWorkItemId`/`ownerWorkItemInstanceId`/`interruptedDecisionId`,
         and **zero** host paths;
       - `planSyncConflictOverflowCount`: optional positive integer (allowed
         either alongside `planSyncConflicts` OR standalone when working-set
         budgeting trims `planSyncConflicts` to `0` entries).
       **Aggregate working-set & checkpoint protection for BOTH clean sync AND
       deferred conflict projection (preflight before a clean sync writes
       external files; Tier 4 writes no ledger records or checkpoint):**
       Because `pendingPlanSync` is optional in `FIELDS.cycle`, changing
       `pendingPlanSync: true -> false` adds 1 byte (or 24 bytes when previously
       omitted), incrementing `checkpoint.revision` can add 1 byte on digit
       rollover, `state.recoveredRecordIds` pre-populates `writes`, and
       `stageCycleEvidence()` stages referenced-cycle evidence writes AFTER
       `action(tx)` returns (`src/store.mjs:583-605`), EVERY synchronization
       path validates its candidate through **`tx.canCommitWith([candidateCycle])`**
       (preflighting the **actual final transaction projection** including
       `recoveredRecordIds`, pure WeakMap-safe `projectCycleEvidence()`,
       persisted pre-removal `peak`, and `persistedJsonBytes(projected) <=
       LIMITS.checkpoint`) AND validates every modified Test Plan's rendered
       content via **`validateRenderedTestPlanBudget()`** strictly before
       mutating disk:
       - **Clean synchronization (`conflicts.length === 0`):** Construct a
         dry-run `cleanDraft` (`{ ...cycle, pendingPlanSync: false }` with
         `planSyncConflicts` and `planSyncConflictOverflowCount` deleted so
         clean cycles carry zero extra keys and remain byte-identical to legacy
         schema-1 Copilot cycles!) and run **`tx.canCommitWith([cleanDraft])`
         AND `validateRenderedTestPlanBudget(...)` strictly BEFORE writing ANY
         Test Plan file on disk or mutating live `cycle`**. If either preflight
         fails with `CAPACITY`, fail closed with `CAPACITY` without modifying
         any Test Plan file, without mutating live `cycle` or its `WeakMap`
         view, and without removing any existing `plan-sync-deferred.json`
         (allowing the user to run `sdlc prune` before retrying!). Only when
         both preflights pass: write the needed Test Plan files on disk, mutate
         the **live `cycle` object in place** (preserving its `catalogs`/`views`
         `WeakMap` identity!), call `tx.put(cycle)`, and schedule
         `plan-sync-deferred.json` unlink via `tx.afterCommit(...)` strictly
         **AFTER `checkpoint.json` durably commits** (if a crash occurs after
         `checkpoint.json` write and before unlink, `plan-sync-deferred.json`
         stays present fail-closed until the next idempotent `plan-sync` unlinks
         it cleanly!).
       - **Deferred conflict projection (`conflicts.length > 0`):**
         1. Longest deterministic prefix `kept` (`1 <= kept.length <= 16`) with
            `byteSize({ planSyncConflicts: kept, ...(overflow ? { planSyncConflictOverflowCount: overflow } : {}) }) <= 2048`
            that passes `tx.canCommitWith([candidateDraft])` -> mutate live
            `cycle` in place, call `tx.put(cycle)`, and schedule
            `plan-sync-deferred.json` unlink via `tx.afterCommit(...)` strictly
            after `checkpoint.json` commits;
         2. Else if standalone `{ ...cycle, pendingPlanSync: true,
            planSyncConflictOverflowCount: total }` (deleting
            `planSyncConflicts`) passes `tx.canCommitWith([candidateDraft])` ->
            mutate live `cycle` in place, call `tx.put(cycle)`, and unlink stale
            `plan-sync-deferred.json` strictly in `tx.afterCommit(...)`;
         3. Else if pending-only `{ ...cycle, pendingPlanSync: true }` (deleting
            both conflict fields) passes `tx.canCommitWith([candidateDraft])` ->
            mutate live `cycle` in place, call `tx.put(cycle)`, and unlink stale
            `plan-sync-deferred.json` strictly in `tx.afterCommit(...)`;
         4. **Else (even pending-only `{ ...cycle, pendingPlanSync: true }`,
            `recoveredRecordIds`, `projectCycleEvidence()`, or
            `checkpoint.revision + 1` exceeds `LIMITS.workingSet` /
            `LIMITS.checkpoint`):** atomically write a bounded
            (`persistedJsonBytes <= LIMITS.record` = 4 KiB) home-local
            side-file
            **`<home>/sdlc/runtime/work-items/<workItemId>/plan-sync-deferred.json`**
            (`{ schemaVersion: 1, cycleId: cycle.id, pendingPlanSync: true,
            conflicts: boundedKept, overflowCount }`, strictly outside
            `records/` so it consumes **0 bytes** of `LIMITS.workingSet` and
            **0 bytes** of `LIMITS.checkpoint`!) under the work-item `.lock`,
            then invoke **`tx.abortLedgerCommit({ synchronized: false,
            deferred: true, conflicts })`** (`allowNoLedgerCommit: true` on
            `Store._transactionLocked()`), which returns IMMEDIATELY **BEFORE**
            `stageCycleEvidence()`, `flushValidationObjects()`, any record
            write (including `recoveredRecordIds`), `checkpoint.json`, or any
            removal. This avoids ledger capacity errors in that sync
            transaction only; it does not absorb marker I/O errors or
            capacity errors in other transactions. Every reader (`status`, `check`,
            `resume`, `policy`, `stagePassed`) treats
            `cycle.pendingPlanSync === true || (deferredMarker?.cycleId === cycle.id && deferredMarker.pendingPlanSync === true)`
            fail-closed as pending synchronization and surfaces
            `deferredMarker.conflicts`/`overflowCount` identically to
            `cycle.planSyncConflicts`!
     - **Already-current destination zero-write no-op (preventing post-sync
       re-deferral on `PostToolUse` / `resume` / `DEV`, while blocking
       uncommitted write-ahead mutations):**
       In `synchronizeTestPlan()`, for every Test Plan document, check
       read-only `pendingOwnershipMutationState()` FIRST (collecting any
       discharged `staleMarkersToClean` to schedule via
       `applyOwnershipCleanupPlan(...)` strictly inside `tx.afterCommit(...)`
       when the transaction commits, never mutating disk during inspection or
       on Tier 4 `tx.abortLedgerCommit()`) and compute rendered `updated`
       bytes from `original` and current cycle statuses **BEFORE** checking
       checkout-local owner claims or non-Git external write authorization!
       Whenever `updated === original` **AND** no uncommitted
       `mutationState: 'in-progress'` pending ownership mutation exists for that
       canonical destination, treat that destination as synchronized with
       **zero** file write and **zero** conflict — so an explicit committed
       `sync-non-git-external` decision followed by `PostToolUse`
       (`startCycle`), `resume`, and `dev-authorization` keeps
       `cycle.pendingPlanSync = false` and `stagePassed() === true` cleanly,
       while an interrupted pre-event crash stays truthfully unresolved!
     - **Centralized default deferred ownership handling across ALL 8 automatic
       callers:** Make `{ deferOnOwnershipConflict = true }` the **default** of
       `synchronizeTestPlan(store, workItemId, options)` so **every** automatic
       internal caller automatically gets non-throwing deferred conflict
       projection without missing any site:
       1. `startCycle()` (`src/validation.mjs:226-233`, including `PostToolUse`
          at `src/hooks.mjs:220-229`),
       2. `recordTests()` (`src/validation.mjs:577`),
       3. `importNormalizedResults()` (`src/validation.mjs:706`),
       4. `markDispatching()` / `claimOperationDispatch()`
          (`src/operations.mjs:498,672`),
       5. `recordOperation()` (`src/operations.mjs:918-921`),
       6. `applyDecision()` (`src/decisions.mjs:302-305`, covering
          `staging-result`, `review-result`, `revocation`, and
          `'test-plan-ownership'`),
       7. `github/store-bridge.mjs` `dispatch()`
          (`src/github/store-bridge.mjs:350-353`), AND
       8. `resume()` (`src/recovery.mjs:387`, passing
          `{ allowRecoveryRequired: true, deferPlanSync: true }` to
          `startCycle()` so sync executes once).
       Keep `{ deferOnOwnershipConflict: false }` (throwing `CONFLICT`)
       **strictly** for explicit user-requested strict synchronization calls!
     - When `updated !== original`, verify under the leaf destination lock
       (checkout-local claim lock for Git destinations; co-located leaf
       `withNonGitExternalLock(canonicalPath)` for Copilot non-Git external
       writes):
       - Owned by `(workItemId, this.cliHost, workItemInstanceId)` (or Copilot
         writing a non-Git external file inside `withNonGitExternalLock`) ->
         re-read live bytes inside the lock and write atomically;
       - Absent (legacy pre-claim Copilot work item already registered inside a
         Git checkout) -> atomically publish claim via `publishExclusiveJson`
         and write if uncontested;
       - Owned by a different owner (or Claude targeting a non-Git
         `external-file` needing a write outside a `sync-non-git-external`
         decision):
         - When `deferOnOwnershipConflict: false`: refuse overwrite and fail
           closed with `CONFLICT`.
         - When `deferOnOwnershipConflict: true`: synchronize every uncontested
           destination normally, persist deferred conflict state through the
           exact 4-tier `tx.canCommitWith(...)` / `tx.abortLedgerCommit(...)`
           cascade above (bounded `cycle.planSyncConflicts`, standalone
           `planSyncConflictOverflowCount`, pending-only `pendingPlanSync:
           true`, or zero-ledger-write home-local `plan-sync-deferred.json` via
           `tx.abortLedgerCommit(...)`), and return
           `{ synchronized: false, deferred: true, conflicts }`. Expected
           ownership conflicts alone do not invalidate valid evidence or
           force a new cycle. Real I/O, permission, parse, and separate
           transaction failures retain their existing error handling.
     - **Recovery preflight is distinct from Test Plan synchronization:**
       `resume()` installs a barrier before checkpoint repair, persistent
       audit replay and operation recovery (`src/recovery.mjs:335-351`).
       These transactions, the planned-Test-Plan update, and the
       recovery-initiated `startCycle()` and `synchronizeTestPlan()` use
       recovery-specific no-op detection. Construct the final projection without incrementing
       `revision`, including `policyGeneration`, required checkpoint
       repair, and recovered cycle evidence. Compare it to the *saved*
       checkpoint (not `Store.load()`'s already projected checkpoint).
       Skip commit and revision increment only if a valid saved checkpoint
       equals that projection and there are no effective record changes,
       removals or necessary staged validation objects. In persistent
       `replayAudit()` verify matching local event identities as before but
       do not rewrite existing events or identical reservations; a changed
       high-water mark alone still requires a commit. Missing, invalid or
       stale checkpoints always require repair. Ordinary non-recovery
       transaction revision semantics remain unchanged.
       Before each unavoidable recovery commit, preflight its final
       projection, including the revision increment and record/evidence
       staging, against the same bounds as `tx.canCommitWith()`. If that
       projection cannot fit, return `CAPACITY` with the failed recovery step
       and an actionable retention diagnostic. Keep `recovery-required.json`,
       already committed evidence, and all unresolved obligations; do not
       issue an orientation token or clear the barrier. `status`/`check` are
       read-only, and `pruneWork()` remains available under the barrier to
       archive only eligible records, with its resulting projection
       preflighted. Retry after supported retention or repair frees space;
       if no eligible cleanup suffices, recovery remains incomplete rather
       than increasing budgets or discarding authority. A successfully
       reconciled resume can complete with deferred sync (including Tier 4),
       but deferral cannot complete an earlier unfinished recovery step.
     - **Guaranteed-fit `resume()` summary strictly within `LIMITS.context`
       (1,536 bytes) even for long Claude home paths (`src/recovery.mjs:418-460`):**
       Keep normal-length paths unchanged, surface ONLY a compact bounded
       `planSyncConflicts` `{ count, digest }` summary in `resume()` (full
       per-file conflict details live in `status` / `check`), AND append a final
       guaranteed-fit fallback tier to `resume()`'s existing overflow cascade
       whenever `outputBytes() > LIMITS.context` still holds (e.g., a 700+ byte
       `CLAUDE_CONFIG_DIR` causing `detailCommand()` to repeat the path twice):
       replace oversized `detailCommand` with a bounded symbolic pointer
       (`"sdlc status --work-item <id> --host <cliHost> --home <configured-home>"`,
       setting `detailCommandTruncated: true`) and trim `nextAction` to a
       bounded <= 160-byte summary while always preserving `{ workItemId, phase,
       orientationToken, pendingOperations, detailCommand }` strictly under
       `1,536` bytes so the output size alone does not strand an otherwise
       successful recovery. (And because leases bind to immutable
       `this.runtime`, `test/summary-bounds.test.mjs:638-649` `T-112` keeps
       exact 1,536-byte assertions intact!)

## 7. Native Claude `/code-review` (`/review`) review evidence contract

Official Claude Code documentation (`https://code.claude.com/docs/en/code-review-local`)
specifies that local `/code-review` (alias `/review`) outputs conversational
findings classified as **Important**, **Pre-existing**, and **Nit** (hiding
nits and pre-existing bugs below max effort on some models unless
`--include-nits --include-pre-existing` is passed on Claude Code `>=2.1.339`),
can vary its default comparison scope by model/version (for example, comparing
against branch upstream on Opus 5 at medium/high effort and thereby omitting
already-pushed branch commits, using the parent branch on recognized stacked
branches from `v2.1.347`, and omitting untracked files unless explicitly
targeted), and produces **no** independently authenticated reviewed-path
inventory or candidate digest. Rendered Claude guidance (`{{HOST_INPUT_GUIDANCE}}`
and `sdlc-coding`) therefore directs users to explicitly target the framework's
comparison range (`<comparisonBase>..HEAD` plus uncommitted working-tree and
untracked candidate files) whenever default `/code-review` scope may differ,
while matching GitHub Copilot CLI's `/review` under core `FR-041`: the offline
framework records Claude Review as **user-attested, receipt-bound native Review
evidence**, discloses live native command execution as unverified by the
offline ledger, and performs **no** speculative free-text natural-language
parsing.

### 7.1 Host-bound `review-result` contract (`src/authority.mjs`, `src/decisions.mjs`, `src/claude-review.mjs`, `src/audit.mjs`)

1. **Exact transient input vs closed discriminated durable `effect.reviewScope`
   schemas:**
   - **Transient `prepareDecision` input (Claude `review-result` only):**
     `prepareDecision(store, input)` accepts optional top-level `review` field
     strictly when `store.cliHost === 'claude' && input.kind === 'review-result'`
     (rejected with `INPUT` on Copilot or any other kind, and callers are
     forbidden from passing pre-populated `effect.reviewScope` directly on
     `prepareDecision`):
     ```json
     {
       "workItemId": "wi-...",
       "sessionId": "session-...",
       "kind": "review-result",
       "effect": {
         "cycleId": "cycle-...",
         "candidateDigest": "<64-hex>",
         "testSpecDigest": "<64-hex>",
         "configDigest": "<64-hex>",
         "status": "Passed",
         "evidenceRef": "claude-code:/code-review:cycle-1",
         "summary": "Claude /code-review reported no Important or blocking findings across all 3 changed/untracked files.",
         "blockingFindings": [],
         "completedStage": "review"
       },
       "review": {
         "command": "/code-review",
         "attestation": "user-confirmed",
         "comparisonBases": { "primary": "<40-or-64-hex-sha | unborn-head | empty-tree>" },
         "reviewedPaths": { "primary": ["src/app.mjs", "src/deleted.mjs", "src/new-untracked.mjs"] },
         "findings": [
           { "severity": "Nit", "summary": "Rename helper for clarity", "path": "src/app.mjs", "blocking": false }
         ]
       }
     }
     ```
     - For `status: 'Blocked'` when native `/code-review` is unavailable,
       `review` takes `{ command, attestation: 'user-confirmed', unavailableReason }`
       with **no** `comparisonBases` or `reviewedPaths` required.
     - Single-repository shorthand `reviewedPaths: string[]` and optional
       `comparisonBases` (when a single unambiguous target default-branch
       merge-base exists) are normalized cleanly to per-repository maps keyed
       by `repositoryId`.
     - Entire `prepareDecision` JSON payload (via stdin or `--input-file`) is
       bounded by `LIMITS.input` (**1 MiB**); `findings` is bounded to at most
       50 structured entries with bounded text fields.
   - **Durable `effect.reviewScope` — two closed discriminated shapes keyed by
     `provenance`** (validated inside `validateEffect()`'s closed
     `review-result` allowlist; direct measurement required on **both**
     `byteSize(reviewScope) <= 16,384` AND complete durable `event`
     `persistedJsonBytes(event) <= LIMITS.decision` = `65,536` bytes — on the
     real `src/decisions.mjs:268-275` envelope with standard fixture IDs
     (`wi-` 39 chars, `cycle-` 42, `inst-` 41, `receipt-` + 40 hex = 48 chars
     per `src/hooks.mjs:30`, `session-` 44,
     `event-decision-<40-hex>` 55, `sequence: 1`, `repositoryIds: ['primary']`,
     `snapshots: []`, `occurredAt: '2026-04-17T12:00:00.000Z'`, `cliHost:
     'claude'`, and the exact §7.1 example `effect` above),
     `effect.reviewScope` serializes to exactly **`696` bytes** (40-hex SHA-1
     comparison base) / **`720` bytes** (64-hex SHA-256 base), while the
     complete persisted durable `event` record (including trailing `\n`)
     serializes to exactly **`1,986` persisted bytes** (40-hex SHA-1 base) /
     **`2,010` persisted bytes** (64-hex SHA-256 base; **`1,978` / `2,002` B**
     with a 36-char UUID `sessionId`, and **`2,346` B** with 100-char event,
     work-item, cycle, receipt, session and instance IDs, `primary` unchanged
     and `sequence: 999999`), leaving `> 96%`
     headroom inside `LIMITS.decision` = 64 KiB and `LIMITS.workingSet` = 256
     KiB):
     - **Shape A — `provenance: 'user-attested-native-review'`** (required for
       `status: 'Passed' | 'ChangesRequired'`):
       ```json
       "reviewScope": {
         "cliHost": "claude",
         "provenance": "user-attested-native-review",
         "command": "/code-review",
         "comparisonBases": { "primary": "<sha|unborn-head|empty-tree>" },
         "candidateStamp": "<64-hex index-aware stamp from src/validation.mjs:129-166>",
         "memberConfigDigest": "<sha256 of canonical per-member loadConfig() objects across bound members>",
         "specBindingDigest": "<catalogBindingDigest(liveSpec) from src/validation-catalog.mjs:226-228>",
         "requiredPathsDigest": "<sha256 of canonical per-repo requiredPaths (independent of tracked/untracked status)>",
         "reviewedPathsDigest": "<sha256 of canonical per-repo reviewedPaths (referencing retained home-local evidence)>",
         "reviewedPathCount": 3,
         "untrackedPathCount": 1,
         "importantCount": 0,
         "preExistingCount": 0,
         "nitCount": 1
       }
       ```
       Alongside the durable `event` (`1,986` / `2,010` persisted bytes for
       single-repo SHA-1 / SHA-256 base on the §7.1 receipt fixture;
       `effect.reviewScope` `696` / `720` bytes), `prepareDecision` persists the exact sorted per-repo `reviewedPaths` membership map as a bounded
       content-addressed file in a **dedicated subdirectory strictly outside
       flat `evidence/` JSON enumeration** (so `prepareValidationHistory()`'s
       256 KiB flat `evidence/*.json` archive scan at
       `src/validation-evidence.mjs:258-278` NEVER reads or trips over it!):
       **`<home>/sdlc/runtime/work-items/<id>/review-scopes/<reviewedPathsDigest>.json`**
       (bounded to at most 20,000 paths AND serialized JSON `<= LIMITS.artifact`
       = 4 MiB, read exclusively by a dedicated digest-verifying reader that
       catches `ENOENT`/parse/schema/digest failures cleanly and returns
       `{ current: false, reason: 'missing-or-invalid-review-scope-evidence' }`
       without EVER making `Store.load()` fail!).
     - **Shape B — `provenance: 'native-review-unavailable'`** (allowed **only**
       for `status: 'Blocked'`):
       ```json
       "reviewScope": {
         "cliHost": "claude",
         "provenance": "native-review-unavailable",
         "command": "/code-review",
         "reason": "Native /code-review unavailable in current Claude account"
       }
       ```
       Shape B **forbids** `comparisonBases`, `candidateStamp`,
       `memberConfigDigest`, `specBindingDigest`, `requiredPathsDigest`,
       `reviewedPathsDigest`, finding/path counts, and `completedStage` (`blockingFindings` must be
       empty and `reviewPassed()` remains `false`). Preparation and application
       bind live `cycleId`, `candidateDigest`, `testSpecDigest`, `configDigest`,
       and user receipt **without** invoking comparison-base resolution or
       inventing path coverage — so `Blocked` records cleanly even in a local
       repository with no default branch.

2. **Deterministic complete-candidate change-set calculation (Shape A only,
   `src/claude-review.mjs`):**
   Detached `HEAD` is already rejected earlier by `validateBinding()`
   (`src/git.mjs:51-53,110-117`, `BINDING`), so `claude-review.mjs` runs only
   on bound branch worktrees (normal `HEAD` or unborn `HEAD`). Reusing
   `src/artifacts.mjs`'s shared async
   `resolveMemberRegisteredDocumentPaths(store, workItemId, metadata, manifest)`
   candidate-inclusion filter (excluding both `kind: 'git'` AND in-member
   `kind: 'external-file'` registered docs resolved from home-local locators,
   and keeping `.sdlc/config.json` while excluding other `.sdlc/` paths), for
   **every** bound member repository:
   - **Deterministic comparison base `B` (NEVER defaults to `@{upstream}`):**
     Because a pushed feature branch's `@{upstream}` points to
     `origin/<feature-branch>` (which equals `HEAD` and would hide every branch
     commit!), default comparison-base resolution **never** uses `@{upstream}`:
     - Resolve optional target default-branch reference `targetRef`: prefer
       `.sdlc/config.json` `defaultBranch` (e.g. `refs/heads/main`) if
       configured and present, else a single remote's symbolic
       `refs/remotes/<remote>/HEAD` when unambiguously resolvable. Follow
       symbolic refs to their canonical full branch refs. For both automatic
       selection and the explicit `B === HEAD` exception, the target must
       resolve independently of `B` and be distinct from the resolved ref
       of the currently checked-out branch. A configured ref or symbolic
       alias pointing back to that branch does not qualify.
     - **If `comparisonBases[repositoryId]` is omitted:** require `HEAD` not
       unborn, require a resolvable `targetRef` distinct from the current bound
       branch, and run `git merge-base --all <targetRef> HEAD`. Require
       **exactly one** merge-base SHA (length `=== 1`). If `0` merge-bases,
       `>1` criss-cross merge-bases, unborn `HEAD`, no resolvable `targetRef`,
       or current branch equals `targetRef`, **fail closed with `EVIDENCE`**
       requiring an explicit confirmed `comparisonBases[repositoryId]`.
     - **If `comparisonBases[repositoryId]` is explicitly supplied:**
       - Accept `'unborn-head'` **only** when `HEAD` is actually unborn;
       - Accept `'empty-tree'` **only** when `HEAD` is NOT unborn (covering a
         brand-new root-only local repository on an initial branch with commits
         and no target branch yet!), resolving Git's empty tree OID portably via
         `git hash-object -t tree /dev/null` (or `git mktree` with empty stdin,
         supporting both SHA-1 and SHA-256 repositories) so every committed file
         in `HEAD` plus working-tree/untracked changes is covered;
       - Otherwise require a full lowercase hexadecimal commit OID of the
         member repository's storage hash width (`git rev-parse
         --show-object-format=storage`: 40 for `sha1`, 64 for `sha256`). With
         the input width and alphabet checked first, require `git rev-parse
         --verify --end-of-options <oid>^{commit}` to succeed and return that
         identical OID. This rejects abbreviated IDs, ref names, non-commit
         objects and annotated tag object IDs, even when Git can peel the
         tag to a commit. Use the validated full OID as `B` and require
         `git merge-base --is-ancestor <B> <headCommit>` to succeed;
       - **Prevent hiding branch commits with `B === HEAD`:** if `B === HEAD`,
         require the independently resolved distinct target ref above and
         exactly one `git merge-base --all` result `T` with `T === HEAD`.
         With no distinct target, no unique merge-base, or `T !== HEAD`,
         reject with `EVIDENCE`. The current branch cannot prove its own
         committed delta is empty. Explicit stacked-branch bases strictly
         ancestral to `HEAD` (`B !== HEAD`) are accepted and durably audited in
         `effect.reviewScope.comparisonBases`. Compare `B`, `T` and the
         resolved `HEAD` as canonical commit OIDs, not revision expressions.
         Check generated merge-base OIDs against the same representation;
         apply-time and live-currentness checks use the same canonical base
         rule before computing any diffs or granting credit.
   - **Complete effective change set `requiredPaths` (ALWAYS combining all change
     classes — independent of tracked vs untracked status so `git add` never
     invalidates `requiredPathsDigest`):**
     1. Committed changes since base `B`:
        `git diff --name-status -M --no-ext-diff --no-textconv -z <B|emptyTreeOid> HEAD`
        (when `B` is a commit SHA or `'empty-tree'`; includes `A`, `M`, `D`,
        `T`, and both old + new paths on `R` renames; newly copied files appear
        cleanly as `A`);
     2. Staged index changes:
        `git diff --cached --name-status -M --no-ext-diff --no-textconv -z HEAD`
        (or against Git's empty tree OID on unborn `HEAD`);
     3. Unstaged working-tree changes:
        `git diff --name-status -M --no-ext-diff --no-textconv -z`;
     4. Untracked candidate files (`untrackedPaths`):
        `git ls-files --others --exclude-standard -z`.
   - **Deletions, renames, untracked files, and valid-path bounds:**
     - Apply the candidate-inclusion filter across the union of (1)–(4) to form
       sorted `requiredPaths[repositoryId]` (hashed into `requiredPathsDigest`
       independently of whether a path is currently untracked vs staged) and
       record `untrackedPathCount` purely as informational metadata.
     - **Deleted tracked files** in (1)–(3) ARE retained in `requiredPaths` and
       explicitly allowed in `reviewedPaths` even though they no longer exist in
       the working tree!
     - **Renamed files** include both source and destination paths in
       `requiredPaths` (when included by the candidate filter).
     - Every path in `requiredPaths[repositoryId]` (including every untracked
       file, deleted file, renamed path, committed change, staged change, and
       unstaged change) MUST appear in `reviewedPaths[repositoryId]`.
     - Every path in `reviewedPaths[repositoryId]` MUST be a normalized
       repo-relative POSIX path (rejecting `..`, absolute paths, or NUL bytes)
       belonging to `requiredPaths[repositoryId]` OR the current tracked/untracked
       candidate inventory (rejecting fabricated out-of-repo paths with
       `EVIDENCE`).
   - **Claude severity enforcement (`Important`, `Pre-existing`, `Nit`):**
     - Every finding with `severity === 'Important'` is unconditionally
       blocking (even if caller sets `blocking: false`, reject with `EVIDENCE`).
     - Any `Pre-existing` or `Nit` finding with `blocking: true` (e.g., security
       or `REVIEW.md` violation) is also blocking.
     - `status === 'Passed'` requires Shape A (`user-attested-native-review`),
       zero blocking findings (zero `Important`, zero `blocking: true`,
       `effect.blockingFindings.length === 0`), `completedStage === 'review'`,
       and complete `requiredPaths` coverage.
     - `status === 'ChangesRequired'` requires Shape A, at least one blocking
       finding in `effect.blockingFindings`, and `completedStage === undefined`.

3. **Mandatory `prepareDecision` -> `applyDecision` flow and unified async
   post-admission live review validation:**
     - **Preparation (`prepareDecision`):** Validates `review`, writes the
       content-addressed reviewed-path membership file under dedicated
       `<home>/sdlc/runtime/work-items/<id>/review-scopes/<reviewedPathsDigest>.json`
       (outside flat `evidence/` enumeration), projects Shape A (computing live
       `requiredPathsDigest`, `reviewedPathsDigest`, `memberConfigDigest` from
       `loadConfig(metadata, member.repositoryId)` across all bound members
       sorted by `repositoryId`, `specBindingDigest =
       catalogBindingDigest(liveSpec)` from `src/validation-catalog.mjs:226-228`,
       AND the existing index-aware `candidateStamp` from
       `src/validation.mjs:129-166`) or Shape B (`Blocked` /
       `native-review-unavailable` without scope resolution) onto the
       `pending-decision` record, and rejects any direct caller-supplied
       `effect.reviewScope`.
     - **Application (`applyDecision`):**
       - For new Claude `review-result` decisions, `input.decisionId` resolving to
         an existing `pending-decision` is **mandatory** (direct un-prepared
         `decision apply` is rejected with `PROVENANCE`).
       - Caller does **not** re-send `review` at `applyDecision`; `applyDecision`
         uses the prepared `effect` (including `effect.reviewScope`), verifies
         exact match if `input.effect` is supplied, validates the user receipt
         (`source === 'userPromptSubmitted'`,
         `captureProvenance === 'supported-input-hook'`, `sessionId`,
         `pendingDecisionId`, `inputDigest`), validates cycle/candidate/spec/config
         bindings (including `requireCatalogSpecification(cycle, liveSpec)`), and
         **for Shape A (`user-attested-native-review`)** requires exact match on
         live `requiredPathsDigest` (recomputed from
         `effect.reviewScope.comparisonBases`), live `memberConfigDigest`, live
         `specBindingDigest` (`catalogBindingDigest(liveSpec)`), AND live
         `candidateStamp` (`src/validation.mjs:129-166`) — rejecting with `STALE`
         on ANY working-tree drift, path-set drift, Test Plan rebind,
         configuration drift, OR staged-index-only drift between `prepare` and
         `apply`!
       (For Shape B `native-review-unavailable`, live cycle/candidate/spec/config
       + receipt validation runs without requiring `comparisonBases`.)
     - Re-applying the same `decisionId` + `receiptId` + `input` hits the
       existing idempotent replay path cleanly.
   - **Unified async post-admission evaluation
     (`evaluateLiveReviewCurrentness(store, state)` in `src/claude-review.mjs`)
     across ALL policy & evidence boundaries — fail-closed by default:**
     Because synchronous helpers (`reviewPassed`, `currentTestEvidence`,
     `nextAction`, `evaluatePolicy`) cannot run `git` directly:
     - **Every async boundary** MUST compute
       `reviewCurrentness = await evaluateLiveReviewCurrentness(store, state)`
       once and pass it uniformly into `reviewPassed()`, `currentTestEvidence()`,
       `nextAction()`, and `evaluatePolicy()`:
       1. `status` (`src/recovery.mjs`),
       2. `resume` (`src/recovery.mjs`),
       3. `check` (`src/checks.mjs`),
       4. `synchronizeTestPlan` (`src/artifacts.mjs`),
       5. `applyDecision` (`src/decisions.mjs` — `dev-authorization`,
          `stage-completion`, etc.),
       6. `evaluateGate` (`src/gate.mjs`),
       7. **`prepareOperation` (`src/operations.mjs:425-452`)**,
       8. **`dispatchOperationInTransaction` (`src/operations.mjs:491-504`,
          covering BOTH `markDispatching()` AND atomic
          `claimOperationDispatch()` at `src/operations.mjs:590-675`!)**, AND
       9. **`readTestEvidence` (`src/validation-evidence.mjs:1086-1112`)**!
     - **Fail-closed synchronous contract:** Inside `reviewPassed(...)` and
       `currentTestEvidence(...)`, whenever an active `Passed` `review-result`
       carries Claude Shape A (`effect.reviewScope?.cliHost === 'claude' &&
       effect.reviewScope?.provenance === 'user-attested-native-review'`),
       **omitted `reviewCurrentness` MUST fail closed (`false`)** rather than
       defaulting to `true` — guaranteeing no forgotten call site can silently
       grant Claude Review credit! (Copilot cycles and non-Claude events
       continue returning `true` when `reviewCurrentness` is omitted, preserving
       all existing Copilot callers verbatim.)
     - **Mandatory live candidate-content, specification, catalog-binding &
       configuration identity checks BEFORE either currentness success path
       (covering BOTH inline cycles AND `storageVersion === 2` referenced
       cycles):**
       Because a post-review edit to an already-reviewed file followed by `git
       add` keeps `liveRequiredPaths ⊆ retainedReviewedPaths` AND satisfies all
       three index-alignment invariants while mutating the actual reviewed bytes,
       because registered Test Plans are excluded from `candidateStamp`, AND
       because single-plan `resolveTestSpecification().digest` (`src/artifacts.mjs:401-425`)
       excludes locator / external `bindingDigest` identity,
       `evaluateLiveReviewCurrentness()` MUST ALWAYS verify **all four** live
       identities **before** accepting either the fast path (`liveCandidateStamp
       === candidateStamp`) or the staging-only path:
       1. Recompute `liveCandidateDigest = candidateContentDigest(await
          candidateSnapshot(state.metadata, state.manifest))` (using the exact
          same registered-document-excluded candidate snapshot as `startCycle()`
          and `applyDecision()`) and require **`liveCandidateDigest ===
          cycle.candidateDigest && liveCandidateDigest ===
          reviewEvent.effect.candidateDigest`** (if drifted -> return
          `{ current: false, reason: 'candidate-content-drifted' }` — catching
          any edit-and-`git add` or edit-and-`git commit` mutation to an
          already-reviewed file!);
       2. Recompute `liveSpec = await resolveTestSpecification(store, workItemId)`
          and require `liveSpec.digest === cycle.testSpecDigest &&
          liveSpec.digest === reviewEvent.effect.testSpecDigest` (if drifted ->
          return `{ current: false, reason: 'test-specification-drifted' }`);
       3. Call **`requireCatalogSpecification(cycle, liveSpec)`**
          (`src/validation-catalog.mjs:229-234`, translating its `STALE` error
          cleanly into `{ current: false, reason:
          'test-specification-binding-drifted' }`) AND verify
          `catalogBindingDigest(liveSpec) ===
          effect.reviewScope.specBindingDigest` (catching identical-content Test
          Plan locator or external-binding rebinds across **both** referenced
          `storageVersion === 2` cycles and inline cycles). An inline cycle
          with unchanged `testSpecDigest` is not reset solely for that rebind:
          its Review loses credit from the separate `specBindingDigest` check.
          **Clean restart &
          truthful check reporting for referenced-cycle rebinds
          (`src/validation-catalog.mjs`, `src/validation.mjs:184-190`,
          `src/recovery.mjs:372-375`, `src/checks.mjs:163-171`):** Add pure
          `catalogSpecificationMatches(cycle, specification)` (`cycle.storageVersion
          !== 2 ? cycle.testSpecDigest === specification.digest :
          cycle.testSpecDigest === specification.digest &&
          catalogBindingDigest(cycleCatalog(cycle)) ===
          catalogBindingDigest(specification)`), require
          `catalogSpecificationMatches(previous, specification)` inside
          `startCycle()`'s reuse guard (`src/validation.mjs:184-190`) and
          `!catalogSpecificationMatches(cycle, liveSpec)` inside `resume()`
          (`src/recovery.mjs:372-375`) so identical-content single-plan rebinds
          on referenced cycles cleanly reset to a fresh validation cycle instead
          of wedging in a `STALE` throw loop, and use
          `catalogSpecificationMatches(cycle, liveSpec)` inside `evidenceChecks()`
          (`src/checks.mjs:163-171`) so `check` reports
          `test-specification-identity` truthfully as `'unverified'` rather than
          throwing raw `STALE` (keeping `requireCatalogSpecification()` throwing
          `STALE` on `recordTest`/`recordTests`/`decisions`/`operations`
          unchanged);
       4. Recompute `liveMemberConfigDigest` from `loadConfig(state.metadata,
          member.repositoryId)` across all bound member repositories sorted by
          `repositoryId` and require
          `liveMemberConfigDigest === effect.reviewScope.memberConfigDigest &&
          cycle.configDigest === reviewEvent.effect.configDigest` (if drifted ->
          return `{ current: false, reason: 'configuration-drifted' }`).
     - **First-commit `unborn-head` -> `'empty-tree'` transition:** When
       `comparisonBases[repoId] === 'unborn-head'` and the repository now has a
       non-unborn `HEAD` (the user committed their reviewed initial files),
       evaluate live committed changes against Git's empty tree OID
       (`'empty-tree'`) so committing an already-reviewed unborn-HEAD candidate
       retains Review credit cleanly!
     - **Retained set-membership proof (`liveRequiredPaths ⊆ retainedReviewedPaths`):**
       Load and verify schema + canonical digest integrity of
       `<home>/sdlc/runtime/work-items/<id>/review-scopes/<reviewedPathsDigest>.json`
       (catching `ENOENT`/parse/oversize/digest errors cleanly and failing closed
       to `{ current: false, reason: 'missing-or-invalid-review-scope-evidence' }`
       without preventing `Store.load()`) and verify for every bound member
       repository that **every** path in `liveRequiredPaths[repoId]` is present
       in `retainedReviewedPaths[repoId]`.
     - **Complete zero split-index divergence check (including rename-free
       `git rm --cached` surviving working-tree files):**
       - After live specification + configuration identity AND retained
         set-membership pass: if `liveCandidateStamp ===
         effect.reviewScope.candidateStamp`, ZERO change occurred to `HEAD`,
         index, or working tree since review -> pass immediately (even on
         unchanged dirty/untracked worktrees!).
       - If `liveCandidateStamp !== effect.reviewScope.candidateStamp`: the ONLY
         content-equivalent post-review transitions that retain Review credit
         are full staging (`git add`) or commit (`git commit`) where the Git
         index matches the entire effective candidate working tree cleanly.
         Verify ALL THREE candidate-filtered invariants (filtered via
         `resolveMemberRegisteredDocumentPaths` + `.sdlc/` rules):
         1. Zero unstaged modified/deleted candidate differences
            (`git diff --no-ext-diff --no-textconv --name-only -z` empty —
            catching `git add -p` / `git reset` behind dirty files);
         2. Zero untracked candidate files
            (`git ls-files --others --exclude-standard -z` empty); AND
         3. Zero staged-deleted candidate files still surviving on disk:
            enumerate staged deletions strictly with rename detection disabled
            (**`git diff --cached --no-renames --diff-filter=D --name-only
            --no-ext-diff --no-textconv -z HEAD`** when `HEAD` is non-unborn,
            so Git's default rename detection `R100` can NEVER hide a staged
            deletion paired with an addition!) and verify every reported path is
            absent on disk (catching **`git rm --cached`** even when paired with
            a rename or `.gitignore` rule!).
         - **Content-equivalent `git add` / `git commit` RETAINS Review credit**
           (`candidateDigest` unchanged, live specification & config unchanged,
           `liveRequiredPaths ⊆ retainedReviewedPaths`, and all three
           index-alignment invariants satisfied -> `{ current: true }`).
         - **Any candidate-content edit (`v1 -> v2` + `git add`/`git commit`),
           split-index mutation (`git add -p`, `git reset`, `git rm --cached`),
           specification/config drift, scope expansion, or missing/corrupt
           scope evidence INVALIDATES Review credit** (`{ current: false,
           reason }`) uniformly across `status` (annotating
           `cycle.review.current = false` and `invalidationReason` on full
           status AND preserving `...(full.cycle.review?.current === false ?
           { reviewCurrent: false, reviewInvalidationReason:
           full.cycle.review.invalidationReason } : {})` on paginated `status()`
           at `src/recovery.mjs:319-323` so paginated responses never hide an
           invalidated review while leaving current/Copilot paginated payloads
           byte-identical!), `check`, `resume`, `policy`, `prepareOperation`,
           `markDispatching`, `claimOperationDispatch`, `readTestEvidence`,
           `dev-authorization`, AND `synchronizeTestPlan` (reverting the
           projected Review Test Plan row back to `NotRun` until re-reviewed!).

4. **Structural replay, envelope/effect/instance consistency, host- and
   instance-scoped cross-member audit history, parenthetical-alias-aware
   token-scoped checkpoint projection, and exact override semantics:**
   - **Envelope/effect/instance consistency & host+instance-scoped audit
     history (`src/audit.mjs`, `src/decisions.mjs`, `src/authority.mjs`,
     `src/schemas.mjs`):**
     - Preserving the existing `src/audit.mjs:13,24-46` contract that **one
       audited commit carries audit trailers for at most one work item**, stamp
       optional `cliHost: store.cliHost` AND (when present on `tx.metadata`)
       `workItemInstanceId: tx.metadata.workItemInstanceId` onto **every newly
       created durable `event` record** (`src/decisions.mjs:268-281`) BEFORE
       computing `event.digest = digest(event)`. Keep `FIELDS.event` in
       `src/schemas.mjs` (and the required list in `verifyEvent()` at
       `src/decisions.mjs:308-311`) strictly as the required legacy field list
       and accept `OPTIONAL_EVENT_FIELDS = ['cliHost', 'workItemInstanceId']` in
       BOTH `validateRecord()` (`src/schemas.mjs`) AND `verifyEvent()`
       (`src/decisions.mjs`, validating `cliHost` via host enum and
       `workItemInstanceId` via `id(...)` when present) so legacy schema-1
       Copilot event records without those optional fields validate identically
       and their original serialized bytes are NEVER mutated before hashing
       `digest(content)` (defaulting `eventHost(event) => event.cliHost ?? 'copilot'`).
     - In BOTH `validateRecord()` (`src/schemas.mjs:104-124`, for
       `record.type === 'event'`) AND `verifyEvent()` (`src/decisions.mjs:307-317`),
       compute `const recordHost = eventHost(record)` and call
       `validateEffect(record.kind, record.effect, { cliHost: recordHost })`!
       This enforces strict envelope-to-effect consistency on every durable
       event (rejecting any forged `cliHost: 'copilot'` event carrying
       `claude-code:` evidence or `cliHost: 'claude'` event carrying
       `copilot-cli:` evidence) while staying completely host-neutral across
       reading stores so `parseEvents()` validates both valid Copilot and valid
       Claude commits in shared Git history cleanly.
     - In `formatEvents(events)` (`src/audit.mjs:10-21`), when events carry
       `workItemInstanceId`, enforce that every event in the commit block shares
       that exact `workItemInstanceId` and emit
       `SDLC-Work-Item-Instance: <workItemInstanceId>` directly after
       `SDLC-Work-Item: <workItemId>` (and in `parseEvents()`, if
       `SDLC-Work-Item-Instance` is present, verify every parsed event for that
       `workItemId` matches it).
     - Both `recordAudit()` and `replayAudit()` (`src/audit.mjs:24-46,84-100`)
       filter candidate events across **ALL** decision kinds (phase approvals,
       overrides, stage completions, review-results, etc.) by ALL THREE:
       1. `event.workItemId === workItemId`,
       2. `eventHost(event) === store.cliHost`, AND
       3. Strict instance match:
          `manifest.workItemInstanceId !== undefined ?
          event.workItemInstanceId === manifest.workItemInstanceId :
          event.workItemInstanceId === undefined`
       — preventing both cross-host AND same-host competing homes sharing
       repository commits from importing foreign decisions or causing sequence
       collisions during audit replay, while preserving explicit legacy schema-1
       fallback without rehashing historical records!
   - **Token-scoped host qualifiers and parenthetical aliases
     (`src/authority.mjs:343`):**
     Match each command with its immediately preceding display name or
     canonical host prefix, accepting spaces or a colon between the
     qualifier and command, including Markdown-quoted labels. Bind an
     immediately attached bare parenthetical `/review` alias to the primary
     command's host. An explicitly qualified
     parenthetical or a separate neutral token is evaluated independently:
     ```js
     const REVIEW_TOKEN_RE = /(?:^|[\s:,(])(?:[`'"]?(?:(?<copilot>copilot-cli|(?:github[ \t]+)?copilot(?:[ \t]+cli)?)|(?<claude>claude-code|claude(?:[ \t]+code)?(?:[ \t]+cli)?))[`'"]?(?:[ \t]*:[ \t]*|[ \t]+))?[`'"]?(?<cmd>\/(?:code-review|review))(?=$|[\s/:,.()`'"])(?:[`'"]?[ \t]*\([ \t]*(?:(?:alias|or)[ \t]+)?[`'"]?\/review[`'"]?[ \t]*\))?/giu;
     ```
     For each match on a `checkpoint === 'review'` test's `implementation`:
     - Let `isCodeReview = cmd.toLowerCase() === '/code-review'`.
     - A Copilot event satisfies the match iff `!isCodeReview && !claude`.
       A Claude event satisfies it iff `!copilot` and
       `reviewCurrentness?.current === true`. An explicit qualifier takes
       precedence over command inference; `copilot-cli:/code-review` is not
       valid for either host.
     - `GitHub Copilot CLI: /review` and `copilot-cli:/review` are Copilot
       only; `Claude Code: /review` and `claude-code:/review` are Claude
       only. `Claude Code /code-review(/review)` is Claude only, including
       its alias. `GitHub Copilot CLI /review (or Claude Code /code-review)`
       permits either, as does a bare `/review`; bare `/code-review` is
       Claude only. Unrelated host mentions elsewhere in the prose do not
       qualify a token. Valid existing Copilot `/review` labels retain
       their projection.
   - **Exact explicit Review override & revocation semantics (`FR-006`,
     `FR-045`, `FR-046` — matching `src/decisions.mjs:165-178`,
     `src/authority.mjs:543-557`, `src/policy.mjs:252-255`):**
     - **Progressing without a passing Review** (whether Review is missing,
       `Blocked`, or `ChangesRequired`) is governed by **two independently
       evaluated rules**:
       1. **Review-evidence rule:** satisfied by `reviewPassed() === true` OR an
          active scoped **`candidate-review`** override (`reviewPassed()` stays
          `false`; revoking/expiring `candidate-review` withdraws Review-
          evidence override credit immediately via `activeEvents()`).
       2. **Review-stage-completion rule:** satisfied by an active cycle-bound
          Review stage-completion event (including combined
          `effect.completedStage === 'review'` on the authorizing decision such
          as `dev-authorization`, per `src/decisions.mjs:165-169` and
          `src/authority.mjs:549-557`) OR an active scoped
          **`review-completion`** override (revoking/expiring
          `review-completion` withdraws completion-override credit whenever no
          separate active Review completion event satisfies this rule).
       Neither override creates a passing Review event or external authority.
     - **Revoking or expiring an accepted `Passed` `review-result` event**
       immediately makes `reviewPassed() === false` via `activeEvents()`.
     - **Accepting a later `Passed` `review-result` on the same unchanged cycle
       after `ChangesRequired`** uses a scoped **`review-findings`** waiver
       evaluated at admission time (`src/decisions.mjs:172-178`,
       `src/authority.mjs:543-547`, matching core Copilot behavior): revoking
       `review-findings` blocks any new unchanged-cycle `Passed` admission,
       whereas withdrawing an already-admitted `Passed` review requires
       revoking that `review-result` event itself.

## 8. Documentation plan and reader-contract preservation (`FR-225`)

Update user-facing documentation while leaving vendor CLI feature explanations
to official vendor documentation and keeping existing Copilot documentation
regression tests (`scripts/check-docs.mjs` and `test/advisory-gate.test.mjs`
`T-42`) 100% intact:

| Document | Updates | Invariants preserved |
| --- | --- | --- |
| `docs/installation/claude-code.md` (new dedicated guide) | Complete npm-only Claude Code installation, `doctor --host claude`, `update`, `uninstall`, `uninstall --purge`, `install --purge-existing` on POSIX and Windows PowerShell, `$CLAUDE_CONFIG_DIR` / `~/.claude`, `CLAUDE_CODE_SESSION_ID`, Claude Code `>=2.1.295` (`onFailure: "continue"`), trust boundaries (`UserPromptSubmit` host-initiated turns, `AskUserQuestion` exclusion, user-attested `/code-review`), and official Anthropic vendor links. | Automatically copied into `sdlc/docs/` and checked by `checkDocumentation()` / `checkPackagedDocumentation()`; avoids modifying Copilot-specific `T-42` sections in `docs/installation/README.md`. |
| `README.md` | State support for **GitHub Copilot CLI** and **Claude Code CLI**; link `docs/installation/claude-code.md` alongside `docs/installation/README.md` with quick Claude npm install + `doctor --host claude` commands. | Preserves `Node.js **22 or later**`, Releases link, and no pinned release version (`scripts/check-docs.mjs:119-128`). |
| `docs/installation/README.md` | Add a short cross-link section **after** `## What gets installed` pointing Claude Code users to `docs/installation/claude-code.md` (npm-only; standalone, Homebrew, and WinGet remain Copilot-only). | Leaves Copilot `### Clean migration...`, `## Update the framework`, and `## Uninstall the framework` sections and their exact command counts (`1`, `3`, `3`) untouched (`test/advisory-gate.test.mjs:1571-1614` `T-42`) and preserves all 7 `inspectReaderContracts` rows verbatim (`scripts/check-docs.mjs:69-118`). |
| `docs/getting-started/README.md` | Add Claude Code prerequisites (`Claude Code >=2.1.295`), restart-after-install note, first-use activation check, and official Anthropic vendor links alongside Copilot CLI docs. | Keeps live CLI behavior honestly marked unverified until observed. |
| `docs/reference/cli.md` (single canonical CLI source, rebased into `sdlc/cli.md`) | Document `--host copilot\|claude`, `CLAUDE_CONFIG_DIR`, `CLAUDE_CODE_SESSION_ID`, `sdlc/runtime/host.json`, Claude `UserPromptSubmit` / `AskUserQuestion` provenance contract, and Claude `review-result` `review` / `effect.reviewScope` schemas. | Single source of truth (no `assets/cli.md`); preserves all existing heading anchors. |

Official vendor documentation links to include:

- Anthropic Claude Code Hooks: `https://code.claude.com/docs/en/hooks`
- Anthropic Claude Code Code Mode (`onFailure`): `https://code.claude.com/docs/en/code-mode`
- Anthropic Claude Code Settings: `https://code.claude.com/docs/en/settings`
- Anthropic Claude Code Environment Variables (`CLAUDE_CONFIG_DIR`, `CLAUDE_CODE_SESSION_ID`): `https://code.claude.com/docs/en/env-vars`
- Anthropic Claude Code Memory (`CLAUDE.md`): `https://code.claude.com/docs/en/memory`
- Anthropic Claude Code Skills: `https://code.claude.com/docs/en/skills`
- Anthropic Claude Code Local Code Review (`/code-review`): `https://code.claude.com/docs/en/code-review-local`
- Anthropic Claude Code Tools Reference (foreground-to-background shell behavior): `https://code.claude.com/docs/en/tools-reference`
- GitHub Copilot CLI documentation (existing repository links preserved).

## 9. Deterministic test architecture and CI integration

All 5 planned automated tests (`T-CCS01`–`T-CCS05`) will be implemented during
Coding as independent process-isolated Node test files using literal
`validationDeclarations` (no platform skip guards, no external network or live
CLI binary, and prerequisites restricted to standard Node/Git/npm tooling).
Every new executable module (`src/hosts.mjs`, `src/claude-settings.mjs`,
`src/claude-review.mjs`) MUST be declared in literal `surfaces` entries with
`'direct'` / `'process'` coverage so `scripts/validation-inventory.mjs` reports
zero `UNMAPPED_EXECUTABLE_SURFACE` diagnostics, and every test file declares
explicit `plannedCases` selectors matching its literal top-level `test(...)`
names:

| Test ID | Planned test file | Declared `surfaces` coverage | Checkpoint / Owner / Location | Exact local & PR invocation |
| --- | --- | --- | --- | --- |
| `T-CCS01` | `test/claude-host-adapter.unit.test.mjs` | `src/hosts.mjs` (`direct`), `src/claude-review.mjs` (`direct`) | `pre-review` / `agent` / `local` | Local pre-review unit command: `npm run test:targeted -- test/claude-host-adapter.unit.test.mjs` (or `node scripts/test-runner.mjs targeted test/claude-host-adapter.unit.test.mjs` on protected hosts without `npm`). Also routed automatically into PR `native-units` / `required-units` across all 4 native OS lanes. |
| `T-CCS02` | `test/claude-install-lifecycle.test.mjs` | `src/claude-settings.mjs` (`direct`, `process`), `src/hosts.mjs` (`process`) | `post-review` / `provider` / `github-pr-matrix` | Discovered across all 4 native OS lanes (`linux-x64`, `windows-x64`, `macos-arm64`, `macos-x64`); optional local debug via `npm run test:targeted -- test/claude-install-lifecycle.test.mjs`. |
| `T-CCS03` | `test/claude-coexistence.test.mjs` | `src/hosts.mjs` (`process`) | `post-review` / `provider` / `github-pr-matrix` | Discovered across all 4 native OS lanes; runs portable launcher-guard tests on `packaging/standalone/runtime.mjs` (including `install-channel --channel-only`) and verified outside-Git fixtures (`SDLC_TEST_OUTSIDE_GIT_TMPDIR`, coverage-compatible!) on every OS, while Windows native Go launcher (`cmd/sdlc-launcher/main.go`) negative host assertions (`--host claude` and `--host=claude` rejected before Node discovery with empty `PATH`) and native standalone/Homebrew/WinGet packaging regressions run via updated `test/winget-launcher-native.test.mjs` and `test/distribution-channels.test.mjs` on supported platforms. |
| `T-CCS04` | `test/claude-workflow-review.test.mjs` | `src/claude-review.mjs` (`process`), `src/hosts.mjs` (`process`) | `post-review` / `provider` / `github-pr-matrix` | Discovered across all 4 native OS lanes; exercises symmetric 4-case deterministic activation matrix, `CLAUDE_CODE_SESSION_ID` handoff, receipt provenance, stale-guard recovery, bidirectional shared-history audit replay, structured `/code-review` coverage/severities/overrides, and byte-limit boundaries. |
| `T-CCS05` | `test/claude-docs-commands.test.mjs` | `src/hosts.mjs` (`process`) | `post-review` / `provider` / `github-pr-matrix` | Discovered across all 4 native OS lanes; runs `checkDocumentation()`, `checkPackagedDocumentation()` (both hosts), and OS-appropriate documented CLI commands against the local candidate archive/checkout in isolated homes. |

**Repository policy preservation:**

- Default local gate stays `npm run test:critical` (strict 27-root /
  27-assertion `criticalProfileBudget` unchanged) followed by `npm run check`
  (or Node-only equivalents on protected hosts without `npm`), plus the
  separate `T-CCS01` targeted unit run satisfying this work item's `pre-review`
  checkpoint.
- Zero new CI workflows or jobs; zero changes to `validationSchedulingPolicy`
  historical capsules; zero AI agents in CI.
- Existing `test/distribution-channels.test.mjs`, `test/cli-install.test.mjs`,
  `test/advisory-gate.test.mjs`, `test/platform.test.mjs`,
  `test/tool-adapters.test.mjs`, and `test/recovery-gate.test.mjs` remain
  intact Copilot non-regression coverage.

## 10. Traceability matrix

| Requirement | Acceptance condition | Design sections & modules | Planned tests |
| --- | --- | --- | --- |
| `FR-220` | `AC-220.1` | §3, §4.2, §5 (`src/hosts.mjs`, `src/install.mjs`, `src/hooks.mjs`, `assets/`) | `T-CCS04` |
| `FR-220` | `AC-220.2` | §3, §4.2, §5 (`src/hosts.mjs`, `src/install.mjs`, `src/hooks.mjs`, `assets/`) | `T-CCS04` |
| `FR-220` | `AC-220.3` | §4.2, §5.4 (`src/hooks.mjs`, `assets/instructions.md`, `assets/skills/sdlc/SKILL.md`) | `T-CCS04` |
| `FR-221` | `AC-221.1` | §3, §4 (`src/hosts.mjs`, `src/install.mjs`, `src/claude-settings.mjs`) | `T-CCS02` |
| `FR-221` | `AC-221.2` | §3.2, §4.1, §4.3 (`src/hosts.mjs`, `src/install.mjs`, `src/claude-settings.mjs`) | `T-CCS03` |
| `FR-221` | `AC-221.3` | §4.3 (`src/claude-settings.mjs`, `src/install.mjs`) | `T-CCS02`; `T-CCS03` |
| `FR-222` | `AC-222.1` | §2.2, §3.2, §4.2, §4.3, §6.2, §7.1 (`src/install.mjs`, `src/store.mjs`, `src/schemas.mjs`, `src/audit.mjs`, `src/platform.mjs`) | `T-CCS03`; `T-CCS04` |
| `FR-222` | `AC-222.2` | §3.2, §3.3 (`src/cli.mjs`, `src/hosts.mjs`, `packaging/standalone/runtime.mjs`, `cmd/sdlc-launcher/main.go`) | `T-CCS03` |
| `FR-223` | `AC-223.1` | §4.1, §5.1–§5.3, §6 (`src/hosts.mjs`, `src/claude-settings.mjs`, `src/platform.mjs`, `src/operations.mjs`, `src/host-invocations.mjs`, `src/gate.mjs`, `src/store.mjs`, `src/schemas.mjs`, `src/artifacts.mjs`) | `T-CCS01`; `T-CCS02`; `T-CCS03` |
| `FR-223` | `AC-223.2` | §7 (`src/claude-review.mjs`, `src/authority.mjs`, `src/decisions.mjs`, `src/audit.mjs`, `src/recovery.mjs`, `src/checks.mjs`, `src/policy.mjs`, `src/core.mjs`) | `T-CCS01`; `T-CCS04` |
| `FR-224` | `AC-224.1` | §5.1, §5.2, §5.4 (`bin/sdlc.mjs`, `src/hosts.mjs`, `src/claude-settings.mjs`, `src/gate.mjs`, `src/hooks.mjs`) | `T-CCS01`; `T-CCS02`; `T-CCS04` |
| `FR-224` | `AC-224.2` | §5.4, §7.1 (`src/hooks.mjs`, `src/gate.mjs`, `src/decisions.mjs`, `src/claude-review.mjs`) | `T-CCS01`; `T-CCS04` |
| `FR-225` | `AC-225.1` | §4.4, §8 (`README.md`, `docs/installation/claude-code.md`, `docs/installation/README.md`, `docs/getting-started/README.md`, `docs/reference/cli.md`, `src/documentation-links.mjs`) | `T-CCS05` |

## 11. Failure behavior, byte limits, concurrency, security, and operational prerequisites

- **Exact byte limits (`src/core.mjs:3-7`, keeping `byteSize()`/`budget()`/`safeRecord()` strictly canonical for legacy schema-1 replay and newline-free `validation/objects/*.json`, while enforcing `persistedJsonBytes(v) = Buffer.byteLength(canonical(v), 'utf8') + 1` via `persistedJsonBudget()` at every newline-framed `writeJson()`/`publishExclusiveJson()`/`updateJson()` boundary):**
  - `LIMITS.input` = **1 MiB** (`1,048,576` bytes): CLI stdin JSON and
    `--input-file` for `decision prepare` (including structured `review`
    attestation), plus single prompt receipt text.
  - `LIMITS.artifact` = **4 MiB** (`4,194,304` bytes): `settings.json`,
    `CLAUDE.md`, repository artifact reads, `validateRenderedTestPlanBudget()`
    (enforcing BOTH raw UTF-8 `<= 4 MiB` AND wrapped `specification-snapshot`
    `objectReference <= 4 MiB`), and separate content-addressed
    `pending-ownership-objects/<digest>.bin` raw staged artifacts.
  - `LIMITS.decision` = **64 KiB** (`65,536` bytes): single `pending-decision`
    or durable `event` record (exact real `src/decisions.mjs:268-275` envelope
    on the §7.1 receipt fixture with `snapshots: []` measures **`696` B** /
    **`720` B** for `effect.reviewScope` and **`1,986` B** / **`2,010` B**
    complete persisted `event` for 40-hex SHA-1 / 64-hex SHA-256 bases —
    `1,978` / `2,002` B with a 36-char UUID `sessionId`, and **`2,346` B** with
    100-char IDs in the same single-member fixture (`primary` unchanged);
    both `byteSize(reviewScope) <= 16 KiB` and
    `persistedJsonBytes(event) <= LIMITS.decision` are enforced directly, while
    verified exact-`65,536`-B legacy schema-1 events restored by persistent
    `replayAudit()` write canonical newline-free JSON via `tx.restoreLegacyEvent`
    + `immutableJson(..., { trailingNewline: false })`).
  - `LIMITS.record` = **4 KiB** (`4,096` bytes): receipts, ordinary records,
    path-length-independent pure-metadata `pending-targets/<decisionId>.json`
    (worst-case admitted `in-progress` form with all 100-char IDs, 8x 94-char
    ancestors, and `admittedSequence` measures **`2,842` B** for
    `sync-non-git-external` and **`2,363` B** for `reclaim-owner`, both `<=
    4,096` B and explicitly preflighted at `prepareDecision`),
    `plan-sync-deferred.json`, and all three compacted input-guard files
    (`session-*.json`, `pid-*.json`, `handoff-bg.json`).
  - `LIMITS.checkpoint` = **16 KiB** (`16,384` bytes): `checkpoint.json`,
    `binding.json`, `.sdlc/work-items/<id>.json` (all enforced via
    `persistedJsonBudget` before write),
    `pending-ownership-objects/path-<canonicalPathDigest>.json`, and the
    crash-atomic input-guard `pending-transition.json` write-ahead journal
    (`{ schemaVersion: 1, operations }` — worst-case 3-file journal with the
    documented max payloads measures **`12,048` B** with 7-digit `pid` /
    `12,051` B with 10-digit `pid`, and **`12,592` B** at the absolute
    3 × `4,095`-canonical-byte ceiling, all `<= 16,384` B).
  - `LIMITS.workingSet` = **256 KiB** (`262,144` bytes): active work-item
    record set.
- **Exact error and result contracts (distinguishing launcher vs CLI channels):**
  - **Standalone / WinGet launchers (`packaging/standalone/runtime.mjs`,
    `cmd/sdlc-launcher/main.go`):**
    - `cmd/sdlc-launcher/main.go`: rejects explicit non-Copilot `--host` before
      `findNode()` with Copilot-only plain stderr + **exit `1`**; forwards
      omitted/`--host copilot` args unchanged so foreign-home detection runs in
      the launched framework CLI (`HOST_MISMATCH` JSON + **exit `4`** before
      any mutation).
    - `packaging/standalone/runtime.mjs`: rejects explicit non-Copilot `--host`
      and Claude-owned channel homes (resolved via `validateChannelHome` before
      `activateChannel()`) with Copilot-only plain stderr + **exit `1`**;
      forwards exact args unchanged.
  - **Framework CLI (`src/cli.mjs`):** Emits structured JSON `SdlcError` with
    **exit `4`**: `INPUT` (invalid `--host`, invalid flag/JSON shape),
    `HOST_MISMATCH` (cross-host home, runtime owner, or work item),
    `SETTINGS_INVALID` (malformed/non-object `settings.json`),
    `INSTALL_CONFLICT` (preflight modified/narrowed-matcher/ambiguous owned
    file or handler, or corrupt `host.json`), `INSTALL_FAILED` (mid-write
    failure or concurrent edit caught during `installLocked` rollback with
    `preservedConcurrentEdits` and any isolated `rollbackFailures`, or
    post-purge `cleanInstall` failure with `purgedExisting: true`),
    `PURGE_FAILED`, `CONFLICT` (atomic cross-work-item Test Plan ownership
    collision), `BINDING`, `PROVENANCE`, `EVIDENCE`, `STALE`, `SCHEMA`,
    `CAPACITY` (including serialized `settings.json > 4 MiB` or `CLAUDE.md >
    4 MiB` caught in preflight), `PATH`, `LOCK_BUSY`; ordinary `uninstall`
    reports preserved entries in `preserved`.
  - **`check` and `doctor` exit-code contracts (`src/checks.mjs:15-20,199-211`,
    `test/cli-install.test.mjs:1000-1014`):** Preserve existing exit codes
    verbatim: `check` exits **`0`** on pass/ok, **`2`** on conformance
    violation, **`3`** on unverified status, and **`4`** on fatal `SdlcError`;
    `doctor` exits **`0`** with diagnostic `findings` and **`4`** on fatal
    execution errors.
- **Failure behavior:**
  - Hook execution (`gate`, `hook` with command strictly at `process.argv`
    index 2) fails open (`{}` + exit `0`) on malformed stdin JSON, unknown host/event,
    unreadable/unwritable runtime state, or uncaught exceptions, never blocking
    tool execution and never fabricating credit. Fail-open stdout protects tool
    execution from framework errors; it does not unwind earlier already-persisted
    hook transactions.
  - Ordinary `install` / `update` uses `src/install.mjs`'s compare-before-write
    and compare-before-rollback journal (covering `settings.json`,
    `sdlc/runtime/host.json`, the final `sdlc/install-manifest.json` write, AND
    the currently-executing `inFlightChange`, with per-file rollback error
    isolation so one concurrently modified or oversized file never aborts
    restoration of earlier unrelated files), preserving concurrent user edits
    in `preservedConcurrentEdits` (best-effort filesystem recovery, not
    hardware-transactional ACID). `install --purge-existing` (`cleanInstall`)
    irreversibly purges first under the single `.ai-sdlc-framework.install.lock`
    and reports `purgedExisting: true` truthfully if replacement fails.
  - Deterministic CLI commands (`init`, `decision prepare`, `decision apply`)
    fail explicitly (`exit 4`) with structured error JSON; `check` and `doctor`
    preserve their exact multi-status exit-code contracts above.
- **Concurrency & locking:**
  - Each host home retains `<home>/.ai-sdlc-framework.install.lock`
    (`INSTALL_LOCK`, preserving Copilot `T-46` and legacy `sdlc/.install.lock`
    recovery) as the exclusive maintenance lock and places operational leases
    strictly **outside** removable `sdlc/runtime/` at
    `<home>/.ai-sdlc-framework.leases/<token>.lease` (published via
    `publishExclusiveJson` with `confirmedDead()`-compatible `{ schemaVersion,
    token, host, pid, cliHost, acquiredAt }`). Top-level operational commands
    and hooks (explicitly including the outer **`gate()`**, `status`, `check`,
    and all exported `monitors.mjs` operations) acquire ONE **request-scoped
    `AsyncLocalStorage` (`node:async_hooks`) runtime lease**
    (`store.withRuntimeLease({ mutate }, fn)`) keyed by `canonicalRuntimePath` AND enforcing
    `existing.cliHost === this.cliHost` on nested reuse (throwing `HOST_MISMATCH`
    on cross-host nesting; all existing programmatic mock-store test doubles
    across `test/effect-reconciliation.test.mjs`,
    `test/hosted-configuration-proof.test.mjs`, `test/multiline-summary.test.mjs`,
    and `test/summary-bounds.test.mjs` use fixture-only lease adapters /
    `Object.create(f.store)` without any permissive production bypass) before
    their first read and release it after their final mutation (so concurrent
    async requests sharing a `Store` instance always hold independent leases,
    nested calls within one same-host request never reacquire/deadlock, leases
    bind strictly to immutable `this.runtime` storage identity rather than
    display `this.home` preserving `T-112`, fresh unowned homes serialize
    `host.json` bootstrap via brief leaf `bootstrap.lock` and re-verify
    `inspectHostOwnership` post-`fn` on initially-`'unowned'` read-only leases
    closing the fresh-home cross-host read race while `Store.ready()` stays
    read-only against foreign homes), while destructive maintenance acquires
    `.ai-sdlc-framework.install.lock`, drains active leases, and **re-evaluates
    `inspectHostOwnership(home)` AFTER draining leases** immediately before
    touching or removing `sdlc/runtime/` (rejecting newly established
    opposite-host ownership with `HOST_MISMATCH`, and enabling
    `{ allowRedirectedParents: true }` strictly on explicitly authorized
    `--purge` / `--purge-existing` so literal `fs.lstat()` parent checks skip
    symlinked `sdlc` / `sdlc/runtime` redirects without following them,
    preserving `T-46`).
  - Within a shared repository checkout, `Store.init()` strictly separates
    genuinely new work (minting a fresh random `workItemInstanceId`), committed
    same-home re-entry (locating existing coordinator by `repositoryId ===
    oldBinding.coordinatorId`, NEVER `members[0]`, and preserving existing
    `workItemInstanceId` verbatim), verified legacy Copilot binding repair, and
    missing shared locator over surviving
    local state (failing closed with `RECOVERY` without minting a new instance
    or locator); before Case 3 discards any surviving `init-intent.json`, it
    probes its recorded `intent.coordinatorRoot` and fails closed with
    `RECOVERY` if another checkout's locator exists or is unverifiable. New
    `.sdlc/work-items/<workItemId>.json` locators carry `workItemInstanceId`
    (enforced across `Store.manifest()`, `Store.bindMember()`, Test Plan claims,
    and new audit events/replay without rehashing historical schema-1 records)
    and are published via `publishExclusiveJson` (write + `fsync` unique
    candidate file, then atomic non-overwriting `fs.link(candidate, target)`)
    after writing local `init-intent.json` (with `workItemInstanceId`,
    `sessionId`, and `bindingKey`, unlinked strictly only after `registry.json`
    commits — recovering crashes even after `binding.json` when replacing
    completed work — or shared locator absence is positively confirmed), with
    ordered local-first rollback on post-publish failure and post-lock
    `fs.rmdir` cleanup after `.lock` release.
  - Claude input-hook guards under
    `<claude-home>/sdlc/runtime/sessions/input-guards/` serialize EVERY read and
    multi-file transition under one leaf directory lock `guards.lock` (strictly
    never nested with `sessions/<sessionId>.json.lock` or `workPath/.lock`)
    using a 5-step crash-atomic write-ahead journal `pending-transition.json`
    (`{ schemaVersion: 1, operations }`, `<= LIMITS.checkpoint`; documented
    worst-case 3-file journal **`12,048` B** / theoretical 3 × 4,095 B ceiling
    **`12,592` B**, replayed on lock entry and failing closed conservatively on
    read-only/corrupt recovery), conservative inter-file write ordering
    (`handoff -> pid -> session` on admission/promotion; `session -> pid ->
    handoff` on retirement), and strict object-only
    `normalizeStopBackgroundTaskIds(raw)` requiring every element of
    Anthropic's `Stop.background_tasks` to be a plain object with non-empty
    string `id` (`[{ id, ... }]`) while failing closed conservatively on any
    bare string or malformed/ID-less element.
  - Test Plan single-writer ownership resolves every destination through ONE
    shared **`destinationIdentity()`** helper (`src/files.mjs`, case-folding
    `win32` and same-device `targetDev`-probed case-insensitive `darwin`
    volumes — never probing across a parent mountpoint `dev` boundary, and
    failing closed `PATH` on an empty unprovable volume root — while preserving
    case on `linux` and case-sensitive APFS). Every destination inside a Git
    checkout (covering both `git` and `external-file` aliases, including
    `planned: true` files via nearest existing canonical ancestor + `git
    rev-parse --absolute-git-dir` with `stripRepoRedirection: true` +
    `error.details?.exitCode === 128` + `isNonRepositoryWorkspace`) uses
    untracked checkout-local claims at
    `<absoluteGitDir>/ai-sdlc/test-plan-owners/<ownerKey>.json` (with random
    `claimId` and `workItemInstanceId`), while cooperating non-Git external
    writers (both Copilot automatic sync and Claude `sync-non-git-external`)
    serialize via co-located leaf `withNonGitExternalLock(canonicalPath)`
    (`.ai-sdlc-<ownerKey.slice(0,16)>.lock` in `path.dirname(canonicalPath)`,
    100% independent of `XDG_RUNTIME_DIR` / `TMPDIR` / `HOME`, unlinked in
    `finally`, leaving zero persistent sidecars; non-cooperating external
    editors/remote writers remain guarded up to the inside-lock
    `expectedOriginalDigest` pre-write check across `atomicWrite`'s async write,
    `handle.sync()`, up to 100 ms Windows retries, and `syncDirectory()`), under
    strict global lock ordering (`AsyncLocalStorage runtime lease or
    .ai-sdlc-framework.install.lock -> [leaf guards.lock | registry.json.lock ->
    home-work-item lock -> leaf destination Test Plan lock]`).
    `'test-plan-ownership'` decisions forbid caller-supplied `input.id` (always
    generating content-bound IDs with fresh `nextClaimId` / `syncNonce`),
    preflight `validateRenderedTestPlanBudget()` (`specification-snapshot`
    `objectReference <= LIMITS.artifact`), worst-case admitted
    `pending-targets/<decisionId>.json` (`2,842` B / `2,363` B `<=
    LIMITS.record`), and exact `tx.canCommitWith(...)` (using
    `persistedJsonBytes`, `recoveredRecordIds`, and pure WeakMap-safe
    `projectCycleEvidence()`) strictly before mutating disk, store raw staged
    `sync-non-git-external` bytes separately in content-addressed
    `pending-ownership-objects/<stagedObjectDigest>.bin` (`<= LIMITS.artifact`)
    and `reclaim-owner` paths separately in
    `pending-ownership-objects/path-<canonicalPathDigest>.json` (`<=
    LIMITS.checkpoint`), persist a path-length-independent pure-metadata (`<=
    LIMITS.record`) write-ahead `mutationState: 'in-progress'` marker (with
    `admittedReceiptId`, `admittedReceiptDigest`, `admittedPolicyGeneration`,
    and `admittedSequence: event.sequence - 1`) in
    `pending-targets/<decisionId>.json` strictly before external mutation
    (enforcing exact admitted receipt/digest/policyGeneration equality on retry,
    handling BOTH pre-write and post-write `in-progress` crash states cleanly,
    forbidding `decisionId` reuse across `pending-targets/`, active `records`,
    archived `evidence/`, AND active/archived `supersededInterruptedDecisionIds`,
    revalidating exact live unresolved `in-progress` ancestry set equality under
    `workItemLock` in `applyDecision` so concurrent supersessions never orphan
    an ancestor, using strictly read-only `pendingOwnershipMutationState()`
    with 9-check `event-${decisionId}` attribution or a strictly newer
    `event.sequence > target.admittedSequence` superseding event, blocking
    premature `synchronizeTestPlan()` / `registerArtifact()` credit on
    pre-event crash until committed, retiring stale `prepared` and discharged
    `in-progress` pending decisions under `workItemLock` before their markers
    and objects, and never retiring unresolved `in-progress` intents. After
    manifest commit, `registerArtifact()` only cleans up markers whose pending
    records are already absent. Both paths use `applyOwnershipCleanupPlan(...)`),
    revalidate
    live unexpired `artifact-location` authority & fresh claims **strictly
    inside** the checkout-local owner lock (`reclaim-owner`, binding live claim
    on supersession) or live locator `bindingDigest` + `authorizationId` +
    unexpired `artifact-location` authority + `canonicalPathDigest` +
    `stripRepoRedirection: true` non-Git domain + digest-verified staged object
    bytes (`expectedOriginalDigest` / `intendedContentDigest`, inside
    `withNonGitExternalLock`, `sync-non-git-external`), exclude completed
    `'test-plan-ownership'` events from `activeEvents()` so audited events
    archive cleanly without permanent working-set accumulation or active replay
    re-import, commit `event` before clearing `cycle.pendingPlanSync`, and run
    post-commit `synchronizeTestPlan()` outside the transaction lock. `synchronizeTestPlan()`
    recognizes already-current bytes (`updated === original`, when no
    uncommitted in-progress mutation exists) as zero-write no-ops, preflights
    clean sync via `validateRenderedTestPlanBudget()` +
    `tx.canCommitWith([cleanDraft])` before mutating any file on disk or
    mutating live `cycle` in place (removing `plan-sync-deferred.json` strictly
    in `tx.afterCommit(...)`), and defaults to non-throwing,
    `tx.canCommitWith(...)`-preflighted deferred conflict projection
    (schema-validated `cycle.planSyncConflicts` bounded by `<= 16` items,
    `<= 2,048` bytes, and remaining `LIMITS.workingSet`/`LIMITS.checkpoint`
    headroom, with standalone `planSyncConflictOverflowCount`, pending-only, and
    Tier 4 zero-ledger-write home-local `plan-sync-deferred.json` fallback via
    `tx.abortLedgerCommit(...)`) across all 8 automatic callers. This fallback
    does not bypass preflight or a genuine capacity failure in earlier resume
    recovery steps.
- **Information protection:**
  - Transient `review` input is validated once at `prepareDecision` and
    projected into compact digest/count metadata (`effect.reviewScope`); raw
    review output is never stored in durable records.
  - Hook error messages never echo secrets, full prompts, or private file
    contents into stdout or `settings.json`.
  - Literal symlink pre-checks (`purgeOwnedPath` + `fs.lstat`) precede
    canonicalization on `settings.json`, `CLAUDE.md`, skills, and purge targets.
- **Operational prerequisites:**
  - Node.js `>=22`, Git, and npm (for npm installation of Claude Code support).
  - **Claude Code CLI `>=2.1.295`** (required for `"onFailure": "continue"` on
    exec-form command hooks; `>=2.1.329` for Code Mode fail-open timeout
    alignment; `>=2.1.339` for optional `/code-review --include-nits
    --include-pre-existing` flags), restarted after install or update so hooks,
    `CLAUDE.md`, and skills reload. Live vendor CLI behavior remains unverified
    until observed directly.

## 12. Key design alternatives and trade-offs

1. **Exec form (`command` + `args`) WITH `"onFailure": "continue"` vs omitting
   `onFailure`:**
   - *Chosen:* Exec form **with** `"onFailure": "continue"` (supported on Claude
     Code `>=2.1.295`). Eliminates shell quoting across POSIX/PowerShell/cmd,
     handles spaces in `node.exe` and `<claude-home>`, avoids Windows Git Bash
     startup traps, **and** prevents Code Mode (`v2.1.329+`) from refusing tool
     calls when a `PreToolUse` hook times out.
   - *Alternative rejected:* Omitting `onFailure` (can fail closed on Code Mode
     timeouts) or shell-form strings (cross-shell quoting hazards and Windows
     Git Bash failure traps).
2. **Structured user-attested `/code-review` contract vs speculative free-text
   NLP review parser:**
   - *Chosen:* Compact, deterministic structured `review` input on
     `prepareDecision` projected to closed discriminated `effect.reviewScope`
     shapes (`user-attested-native-review` vs `native-review-unavailable`),
     matching Copilot CLI `/review`'s actual trust boundary while
     deterministically verifying complete candidate change-set coverage
     (committed + staged + unstaged + deleted + renamed + untracked) against a
     target-branch merge-base (never `@{upstream}`) and Claude
     `Important`/`Pre-existing`/`Nit` severities.
   - *Alternative rejected:* Regex/heuristic parsing of conversational
     `/code-review` prose, which adds brittle complexity without actually
     proving native execution.
3. **Reuse existing `install.mjs` journal + per-handler `{ event, matcher,
   handlerDigest }` ownership vs matcher-group digests / second rollback
   engine:**
   - *Chosen:* Exact per-handler canonical digests paired with normalized
     effective `matcher` and pre-existing empty-container provenance in
     `install-manifest.json`, plus `settings.json` and `host.json` participation
     in `installLocked`'s existing compare-before-write & compare-before-rollback
     journal. Preserves user handlers added to the same catch-all group,
     pre-existing empty containers, and concurrent edits during rollback while
     detecting narrowed matchers and keeping `settings.json` 100% schema-clean.
   - *Alternative rejected:* Matcher-group digests (false conflicts when users
     add sibling handlers), handler-only digests ignoring `matcher` (missing
     narrowed-matcher regressions), substring ownership matching (hijacking user
     hooks), or unconditional snapshot restore (clobbering concurrent edits).
4. **Excluding `AskUserQuestion` from Claude authority credit + honest
   `UserPromptSubmit` disclosure vs heuristic `AskUserQuestion` acceptance:**
   - *Chosen:* Credit only `UserPromptSubmit` on Claude (unconditionally
     requiring `hook_event_name === 'UserPromptSubmit'`, filtering observable
     automation, enforcing provenance in both `Store.init()` and
     `applyDecision()`), exclude `AskUserQuestion` because Claude permits
     programmatic `PreToolUse.updatedInput` answers without an
     interactive-origin contract, and disclose Claude's host-initiated
     `UserPromptSubmit` turn boundary honestly in `requirements.md`, `doctor`,
     and docs rather than adding bureaucratic per-approval challenge codes or
     claiming unverifiable offline proof.
   - *Alternative rejected:* Crediting `AskUserQuestion.answers` (trivially
     spoofable via `PreToolUse.updatedInput`) or pretending undocumented
     negative fields reliably catch every host-initiated `UserPromptSubmit`.
5. **Thin 3-module single-package adapter + host-local sessions vs separate
   package or cross-CLI session sharing:**
   - *Chosen:* Single `ai-sdlc-framework` npm package (`src/hosts.mjs`,
     `src/claude-settings.mjs`, `src/claude-review.mjs`) with strictly
     host-local sessions, durable `sdlc/runtime/host.json`, complete-before-
     publication exclusive locator creation (`publishExclusiveJson` via
     `fs.link`), single-writer Test Plan projection guard, and bidirectional
     cross-commit shared-history audit replay.
   - *Alternative rejected:* Second npm package, Claude plugin bundle, or
     cross-CLI session sharing (explicitly dropped by the user).
