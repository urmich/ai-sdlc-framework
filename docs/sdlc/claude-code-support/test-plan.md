# Test Design / Test Plan - Claude Code support

Status: Living test plan for the authorized implementation. Local fixture
results do not establish native PR matrix outcomes.

Canonical role: test-plan

Requirements baseline: [Requirements](requirements.md) (`FR-220`–`FR-225`).
Technical Design binding: [Technical Design](technical-design.md) (`--host
copilot|claude`, default `copilot`, `$CLAUDE_CONFIG_DIR` / `~/.claude`,
`CLAUDE_CODE_SESSION_ID`, `sdlc/runtime/host.json`, `CLAUDE.md`, 9 exec-form
`settings.json` hooks with `"onFailure": "continue"`, `skills/<name>/SKILL.md`,
`sdlc/`, and `src/hosts.mjs`, `src/claude-settings.mjs`,
`src/claude-review.mjs`).
Claude Code support ships **npm-only** from the single `ai-sdlc-framework`
package with selectable host installation; existing Copilot functionality and
channels (`npm`, standalone, Homebrew, WinGet) remain unchanged.

## CI and local test strategy

All five automated cases (`T-CCS01`–`T-CCS05`) are deterministic Node tests with
no AI agent, model, subscription, vendor CLI binary, Python dependency, or new
CI workflow job. They run inside existing repository test discovery and native
OS shards using default literal `validationDeclarations` (no platform skip
guards), explicit `plannedCases` selectors, and literal `surfaces` mappings
covering all three new executable modules (`src/hosts.mjs`,
`src/claude-settings.mjs`, `src/claude-review.mjs`).

- **Local gate (unchanged) and `pre-review` unit execution:** Keep
  `npm run test:critical` (27-root / 27-assertion finite budget) and
  `npm run check` (`node scripts/test-runner.mjs critical` and
  `node scripts/check.mjs` on protected hosts) unchanged. Per
  `.github/testing-policy.md`, new tests enter PR coverage by default.
  `T-CCS01` is owned by `agent` on `local` (`pre-review` / `unit`) so a local
  targeted unit-first run
  (`npm run test:targeted -- test/claude-host-adapter.unit.test.mjs`, or
  `node scripts/test-runner.mjs targeted test/claude-host-adapter.unit.test.mjs`
  on protected hosts without `npm`) satisfies `pre-review` before `/review`
  without deadlocking on PR CI; implementing it in
  `test/claude-host-adapter.unit.test.mjs` also causes
  `scripts/test-scheduling.mjs` to run it independently in PR `native-units` /
  `required-units` across all 4 native OSes.
- **PR matrix (all 4 existing native lanes):** `T-CCS01`–`T-CCS05` run on
  `linux-x64`, `windows-x64`, `macos-arm64`, and `macos-x64`. `T-CCS02`–`T-CCS05`
  are `post-review` checks owned by `provider` on `github-pr-matrix` (and
  optionally runnable locally during debugging via
  `npm run test:targeted -- <test-file>`).
- **Offline automation boundary (matching `docs/sdlc/core-framework/test-plan.md`):**
  Automated offline tests verify the real installer, rendered extension files,
  hook entry points, receipt/authority invariants, structured user-attested
  `/code-review` validation, and deterministic CLI commands against reviewed
  native payload fixtures. They do **not** prove live vendor CLI runtime
  loading, live host timeout enforcement, live human-origin proof for unmarked
  host-initiated `UserPromptSubmit` turns, live LLM intent classification, live
  `/code-review` execution, or live vendor session restart. Outside required
  validation evidence (never a completion gate), the user may optionally check
  that `sdlc` is present in their CLI (e.g., `copilot skill list` / `/skills`
  in Claude Code); unobserved live behavior remains honestly reported as
  unverified rather than claimed as offline proof.

## Planned tests

| ID | Requirements | Conditions | Environment | Level | Checkpoint | Mode | Owner | Location | Expected outcome | Implementation | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-CCS01 | FR-223; FR-224 | AC-223.1; AC-223.2; AC-224.1; AC-224.2 | local | unit | pre-review | automated | agent | local | Host selection, Claude-only session resolution and asset isolation preserve Copilot defaults. Nine native hooks normalize Unix and Windows tool inputs, recognize installed and receipt-selected maintenance commands, and emit only non-blocking fail-open JSON. Valid main-session `UserPromptSubmit` can capture a receipt; subagent, automated, `AskUserQuestion` and shell/`Monitor` callbacks cannot. `guards.lock`, the bounded transition journal and guard compaction preserve obligations through crashes, malformed inventories, promotion and native handoffs. A child reconciles inherited guards against live sources and restores receipt eligibility only after attributable retirement and required inventory reconciliation. Structured native Review validates full canonical commit bases, candidate and specification binding, scope, severity, `Blocked`, and persisted byte limits. | test/claude-host-adapter.unit.test.mjs#T-CCS01 | NotRun |
| T-CCS02 | FR-221; FR-223; FR-224 | AC-221.1; AC-221.3; AC-223.1; AC-224.1 | local | integration | post-review | automated | provider | github-pr-matrix | Single-host npm install, update, `doctor` (`disableAllHooks`, personal `allowManagedHooksOnly`, narrowed-matcher, duplicate-candidate, irreducible global-overflow, and corrupt/pending `pending-transition.json` findings), ordinary uninstall (retaining `sdlc/runtime/` + `host.json`, AND preserving runtime dependency files `{ sdlc/package.json, bin/**, src/**, install-manifest.json }` with `uninstalled: false` whenever `settings.json` is symlinked or preserves any hook referencing `<claude-home>/sdlc/`), `uninstall --purge` (preserving Copilot `T-46` corrupt-manifest & redirected `sdlc`/`sdlc/runtime` symlink purge via `{ allowRedirectedParents: true }` while failing closed on malformed `host.json` in genuine runtime dirs), and `install --purge-existing` (`purgedExisting: true` on post-purge failure) succeed in isolated profiles with spaces in paths; 9 exec-form hooks with `"onFailure": "continue"` execute directly; unrelated settings, pre-existing empty containers, sibling user handlers, non-hook `sdlc` commands, reordered groups, and native sessions stay intact; unchanged reinstall returns `changedFiles: []` with conditional `host.json`/`install-manifest.json` journaling (`manifest.claudeHooks`) and error-isolated rollback; symlink/malformed/oversized (`> 4 MiB`) `settings.json`/`CLAUDE.md` fail cleanly; retained `.ai-sdlc-framework.install.lock` drains mandatory immutable-`this.runtime` `AsyncLocalStorage` leases (host-checked nested reuse throwing `HOST_MISMATCH`, `bootstrap.lock`-serialized unowned bootstrap + post-`fn` read-isolation re-check, wrapping outer `gate()`/`status`/`check`/exported `monitors.mjs`, complete fixture-only adapters preserving `T-107`/`T-112`) under `<storageHome>/.ai-sdlc-framework.leases/` and re-checks `inspectHostOwnership` post-drain; all-candidate enumeration catches modified/narrowed/duplicate/missing-manifest conflicts safely. | test/claude-install-lifecycle.test.mjs#T-CCS02 | NotRun |
| T-CCS03 | FR-221; FR-222; FR-223 | AC-221.2; AC-221.3; AC-222.1; AC-222.2; AC-223.1 | local | integration | post-review | automated | provider | github-pr-matrix | Dual-host maintenance leaves the other installation and runtime unchanged. Host and instance checks isolate same-checkout sessions, intent recovery and claims; legacy Copilot can repair a missing binding only with verified local provenance. Physical destination and lock checks prevent conflicting Test Plan writes. Exact-limit legacy replay and bounded new writes reload correctly; no-op recovery does not consume checkpoint space, and mandatory recovery that cannot fit stays pending without a token. Clean sync preflights capacity; Tier 4 defers conflict projection without a ledger write. Crash recovery retires matching pending records before removing discharged markers and preserves unresolved ones. Pre-Claude upgrades and non-npm Copilot launchers remain intact. | test/claude-coexistence.test.mjs#T-CCS03 | NotRun |
| T-CCS04 | FR-220; FR-222; FR-223; FR-224 | AC-220.1; AC-220.2; AC-220.3; AC-222.1; AC-223.2; AC-224.1; AC-224.2 | local | integration | post-review | automated | provider | github-pr-matrix | Both rendered integrations distinguish development, information-only and explicit overrides with receipt-bound credit and fail-open hooks. Host and instance scoping keeps audit replay isolated and preserves original Copilot records and exit codes. Claude Review binds an explicit receipt to validated full commit bases and complete multi-repository candidate scope, rejects drift across every consumer, and keeps unavailable Review incomplete. Host-qualified labels (including colon prefixes) and adjacent parenthetical aliases never transfer Review credit across hosts. The two explicit override rules and existing Copilot `/review` behavior stay intact. | test/claude-workflow-review.test.mjs#T-CCS04 | NotRun |
| T-CCS05 | FR-225 | AC-225.1 | local | documentation | post-review | automated | provider | github-pr-matrix | Repository and packaged docs pass `checkDocumentation()`, `checkPackagedDocumentation()` (for both `copilot-instructions.md` and `CLAUDE.md`), and preserved Copilot reader/install contracts (`docs/installation/claude-code.md` linked without breaking `T-42` Copilot command counts), with first-use instructions, honest trust disclosures, Claude Code `>=2.1.295` prerequisite, and official vendor links for both CLIs; OS-appropriate documented install, `doctor`, update, and uninstall commands succeed against the local candidate package archive/checkout in isolated profiles. | test/claude-docs-commands.test.mjs#T-CCS05 | NotRun |

## Common isolation, evidence, and cleanup

- **Prerequisites:**
  - `T-CCS01` (`pre-review`, `agent / local`): repository-supported Node (`>=22`)
    and Git only (runnable on protected hosts without `npm`).
  - `T-CCS02`–`T-CCS05` (`post-review`, `provider / github-pr-matrix`): Node
    (`>=22`), Git, and the PR runner's existing supported-platform native
    channel fixtures for `T-CCS03`. The separate existing `T-36` archive
    verification uses npm on capable runners.
- **Isolation:** Every independent automated test root runs in its own process
  with a fresh disposable temp directory, isolated config home, and disposable
  Git repository. Never read or mutate live Copilot or Claude homes, ambient
  credentials, or external networks.
- **Evidence:** Retain standard runner reports (`SDLC_TEST_REPORT_FILE` /
  native shard originals) with exact case IDs, candidate revision, platform,
  and exit status.
- **Cleanup:** Wait for child processes and remove only exact case-owned temp
  directories in `finally`, verifying removal even after assertion failure.

## Test procedures

### T-CCS01 - Claude host, hook adapter, and review scope unit contract

Implement in `test/claude-host-adapter.unit.test.mjs` with literal
`validationDeclarations` mapping `src/hosts.mjs` (`direct`) and
`src/claude-review.mjs` (`direct`) and explicit `plannedCases` (owned by
`agent` on `local` for unit-first `pre-review` execution via
`npm run test:targeted -- test/claude-host-adapter.unit.test.mjs` or
`node scripts/test-runner.mjs targeted test/claude-host-adapter.unit.test.mjs`
on protected hosts without `npm`, and routed automatically to `native-units`
in PR CI on all 4 OSes):

1. Exercise `--host` selection (`copilot` \| `claude`), invalid `--host`
   rejection (`INPUT`), implicit `--host` always defaulting to `'copilot'`,
   `resolveHostHome` (`COPILOT_HOME` vs `CLAUDE_CONFIG_DIR`),
   `resolveSessionId` (reading `CLAUDE_CODE_SESSION_ID` **only** for Claude),
   host-scoped asset filtering, separate path vs prose rendering (confirming
   `assets/instructions/*.md` stay raw-identical, prose tokens are never
   JSON-quoted, and Copilot rendered output stays byte-equivalent to baseline),
   and `createStore` `(home, { cliHost })` validation (including backward
   compatibility with 1-argument Copilot test factories).
2. Feed representative Claude native payloads for all **9** events
   (`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`,
   `PostToolUseFailure`, `PermissionDenied`, `PreCompact`, `Stop`,
   `SessionEnd`) into the hook boundary. Assert exact normalized fields,
   **Claude tool-name normalization on both Unix and `win32`** (`Bash`
   consistently across `src/gate.mjs`, `src/operations.mjs` including atomic
   dispatch `normalizeHook(input.invocation, { cliHost: store.cliHost })`, and
   `src/host-invocations.mjs`, `PowerShell`, `Read`, `Write`, `Edit`,
   `MultiEdit`, `NotebookEdit` with `notebook_path`, `AskUserQuestion`,
   command-backed `Monitor` creating an asynchronous provenance guard without
   managed execution authority, and unknown tools remaining unmanaged while
   Copilot `Bash` on `win32` remains `ambiguous-shell`), rendered Claude CLI and
   receipt-selected maintenance command recognition through BOTH `PreToolUse`
   and `PostToolUse` (POSIX `Bash`, Windows PowerShell `& '<node>' '<entry>'`
   via decoupled `parsePowerShellCallInvocation` running before `/[(){}@]/u`
   including `C:\Program Files (x86)\...` paths and receipt-selected source
   entries while general `powerShellWords()` stays unchanged, and `coverage` in
   `FRAMEWORK_COMMANDS`), single-object non-blocking stdout schema (never
   NDJSON, never emitting any Claude `permissionDecision` or block verdict, and
   always `{}` on `PermissionDenied`, `Stop`, `PreCompact`, and `SessionEnd`),
   and fail-open behavior (`{}` + exit `0`) on malformed JSON.
3. Verify Claude `UserPromptSubmit` with valid user origin and exact
   `hook_event_name === 'UserPromptSubmit'` persists a `supported-input-hook`
   receipt with session and input digest — including in a named main-agent
   session (`--agent custom-dev` setting `agent_type: 'custom-dev'` with **no**
   `agent_id`) — while:
   - missing or mismatched `hook_event_name` (e.g., omitted or `PostToolUse`),
   - **subagent `agent_id`** and **locally observable automated/non-user
     callbacks** (`cron_id`, `schedule_id`, `task_id`, `is_synthetic`,
     non-`'user'` `source`/`trigger`/`origin`, `<task-notification>` /
     `<teammate-message>` / `<scheduled-task>` envelopes) — **even when
     `session.pendingDecisionId` is active**, asserting `session.lastReceiptId`
     is NOT overwritten,
   - **any Claude `AskUserQuestion` `PostToolUse` payload** (whether complete,
     programmatic `PreToolUse.updatedInput`, partial, or empty — excluded from
     Claude authority credit), and
   - **shell-invoked Claude hook commands** (`inputHookInvocationEvent` across
     `Bash`, PowerShell `& '<node>' '<entry>' hook ...`, command-backed
     `Monitor`, `node`/`node.exe`, `--host claude`, and PascalCase/canonical
     input + lifecycle event names)
   cannot create a credited receipt or overwrite `session.lastReceiptId`, and
   `Store.init()` rejects `direct-uncredited` / `ask_user` receipts on Claude.
4. Verify isolated guard storage under
   `sdlc/runtime/sessions/input-guards/{session-<sessionId>,pid-<host>-<pid>,handoff-bg}.json`
   (strictly separate from `sessions/<sessionId>.json` so 32-entry
   `unmanagedRequestFingerprints` / `stageAdvisories` arrays never collide with
   guard capacity, serialized under one leaf directory lock **`guards.lock`**
   with a 5-step crash-atomic write-ahead journal **`pending-transition.json`**
   `<= LIMITS.checkpoint` — testing worst-case 3-file journal `<= 16,384` B,
   conservative write order `handoff -> pid -> session` on admission/promotion
   and `session -> pid -> handoff` on retirement, fault-injected crash replay
   at every inter-file boundary, concurrent background completion vs
   `SessionStart('fork')`, and read-only/corrupt `pending-transition.json`
   failing closed as guarded! — with fixed-width 32-hex `shortDigest()` IDs for
   `fp`/`tid`/`bg`/`sidDigest`, 16-hex `host` / `owner.h`, and universal
   post-mutation compaction enforcing `persistedJsonBytes(next) <=
   LIMITS.record` = `4,096` bytes — including the trailing `\n` — on EVERY
   mutation including long `tool_use_id` / `backgroundTaskId` inputs,
   `PostToolUse` `bg` insertion, `Stop`, and `SessionStart` merges, spilling
   cleanly into `overflowForegroundCount`, `overflowBackgroundCount`,
   `overflowPublicHookEvents`, `inheritedOverflowEvents`,
   `inheritedHandoffGuard`, `overflowSessions`, and
   `overflowGlobal`/`overflowEventsGlobal`/`overflowGlobalEvents`/
   `globalOverflowOwners`/`globalOverflowOwnersOverflow`), mutually exclusive
   guard transitions (`'a'` active, `'m'` ambiguous-completion, `'b'`
   background — confirming empty `PostToolUse` on an existing `'b'` entry keeps
   `'b'` and NEVER falls into the `st === 'a'` -> `'m'` transition), and
   defaulted optional fields in `hasActiveInputHookGuard(session, guardState)`
   across **`Bash`, `PowerShell`, AND command-backed `Monitor`**: strict
   `tool_use_id` matching via `shortDigest` (never falling back to
   `requestFingerprint` when a supplied `tool_use_id` fails to match; allowing
   fingerprint fallback only when `tool_use_id` is absent and uniquely matches
   one entry); immediate removal ONLY on confirmed terminal completion
   (`PostToolUseFailure` or explicit terminal exit status without background
   markers — removing the exact matched entry from `session`, `pid`, and
   `handoff-bg.json` even when its `ev` targeted a different event); retention
   as `'b'` on `run_in_background: true`, command-backed `Monitor`, or
   structured/textual background launch; retention as `'m'` on empty or
   exit-status-less `PostToolUse` responses on `'a'` entries
   (v2.1.349/v2.1.352); **immediate promotion of `overflowForegroundCount > 0`
   into durable `overflowBackgroundCount` in BOTH `session-<sid>.json` and
   `pid-<host>-<pid>.json` + immediate `handoff-bg.json` mirroring on an
   unmatched/spilled `PostToolUse` carrying a background marker OR lacking
   terminal exit status (proving guards survive Ctrl+C / API error /
   `SessionEnd('logout')` -> `SessionStart('resume')` or `SessionStart('fork')`
   even when `Stop` NEVER fires!)**; exact removal on auto-mode
   `PermissionDenied`; **object-shaped `Stop.background_tasks` normalization
   via strict object-only `normalizeStopBackgroundTaskIds(raw)`** (requiring
   every element of Anthropic's `[{ id: "task-001", ... }]` array to be a plain
   object with a non-empty string `id`, while empty `[]` is authoritative and
   omitted, non-array, bare-string, alternate-key-only `{ task_id }`, or any
   malformed/ID-less element fails closed conservatively with zero `'b'`
   retirement!) and conservative `Stop` reconciliation (never dropping
   unconfirmed `'a'` entries when `background_tasks` is omitted, malformed, or
   non-empty — promoting `overflowForegroundCount > 0` into durable
   `overflowBackgroundCount` in BOTH `session-<sid>.json` and
   `pid-<host>-<pid>.json`, mirroring newly `'a'` -> `'m'` entries with `ev`,
   setting `overflowSessions[sidDigest].bg = true`, and reprojecting the
   source's `overflowSessions[sidDigest].ev` from surviving unmirrored local
   detail and local `overflowPublicHookEvents` on
   non-empty, omitted, AND malformed `background_tasks` `Stop`, so subsequent
   `SessionEnd('logout'|'prompt_input_exit')` -> same-session
   `SessionStart('resume')` NEVER drops ambiguous overflow! — as well as on
   every `PreToolUse`/`PostToolUse` transition creating or preserving `'b'`,
   `'m'`, `overflowBackgroundCount`, or `ev`; clearing non-`ev` entries,
   `inheritedHandoffGuard`, and this `sid`'s non-`ev` handoff rows on
   authoritative `Stop(background_tasks: [])`, with the background count
   reset only when local targeted overflow is empty; reproject the source
   summary without altering other sessions); survival across Agent View supervisor
   restarts (`SessionStart('resume')` after originating `CLAUDE_PID` exits),
   same-PID `/clear` and `/branch` via `pid-<host>-<pid>.json`, **dual-key-changing
   AND post-`CwdChanged` background handoff via `SessionStart('fork')` reading
   ALL active obligations in `handoff-bg.json` without a `cwd` filter**
   (save the event mask in `inheritedOverflowEvents`; never mirror it back to
   the handoff index). Fork with two live sources for a targeted `agentStop`,
   changing session ID, PID and `cwd`. A targeted child callback cannot clear
   the obligation, and retiring just one parent source is insufficient.
   After attributable termination removes the last matching source, an
   authoritative empty child Stop clears the remaining handoff guard and the
   next genuine prompt is credited. Repeat with a child-local targeted
   obligation and confirm it remains; a corrupt or unreadable index does not
   imply retirement. Push one source's targeted background entry past the
   four-entry handoff cap but keep it within the twelve-entry local cap.
   Confirm an attributable terminal callback removes its local detail and
   stale handoff `ev` while preserving other obligations. Then force a
   targeted background entry past the local cap and verify both the
   background count and targeted event survive untargeted empty Stop,
   `SessionEnd('logout')`, PID pruning and another fork. Verify
   `SessionEnd('prompt_input_exit' | 'logout')` clears only untargeted
   foreground state and retires a source summary only when no unrepresented
   obligation remains (plus
   exported host-aware `isLocalPidDead({ h, p })` pruning — returning `false` on
   `EPERM` or foreign hosts — and automatic retirement of irreducible
   `overflowGlobal`/`overflowEventsGlobal` ONLY when
   `!globalOverflowOwnersOverflow && globalOverflowOwners.every(isLocalPidDead)`
   and zero `session-*.json` files retain active guards, never cleared by
   targeted callbacks!), while separate concurrent processes and fresh
   independent `SessionStart('startup')` sessions stay completely isolated.
5. Unit-test `src/claude-review.mjs` deterministic structured validation:
   target default-branch `merge-base --all` resolution (never `@{upstream}`,
   `"empty-tree"` root-only comparison mode resolving Git's empty tree OID for
   non-unborn `HEAD`, rejecting `0` or `>1` criss-cross bases and rejecting
   `B === HEAD` unless a distinct, independently resolved target has one
   merge-base equal to `HEAD`; a configured current branch or symbolic
   alias to it is not a valid target), full
   canonical commit OIDs at the repository's hash width (SHA-1/SHA-256;
   reject tags, abbreviations, wrong widths and non-commit objects), index-aware
   `candidateStamp` + `memberConfigDigest` + `specBindingDigest`
   (`catalogBindingDigest(liveSpec)`) + `requiredPathsDigest`
   (tracked/untracked-independent so `git add` preserves digest) +
   content-addressed `review-scopes/` evidence binding
   (`src/validation.mjs:129-166`), shared async
   `resolveMemberRegisteredDocumentPaths` excluding in-member `external-file`
   docs resolved via home-local locators, closed `Blocked`
   (`native-review-unavailable`, forbidding `comparisonBases`/`candidateStamp`/
   `memberConfigDigest`/`specBindingDigest`/`requiredPathsDigest`/
   `reviewedPathsDigest`/`completedStage`), `Important` unconditionally blocking
   (even with `blocking: false`), `Pre-existing`/`Nit` blocking iff
   `blocking: true`, caller-supplied `effect.reviewScope` rejection,
   path-traversal/out-of-repo path rejection, and direct measurement of BOTH
   `byteSize(reviewScope) <= 16,384` AND complete durable `event`
   `persistedJsonBytes(event) <= LIMITS.decision` (`65,536` bytes) plus
   `LIMITS.input` bounds.

### T-CCS02 - Single-host lifecycle and boundaries

Implement in `test/claude-install-lifecycle.test.mjs` with literal
`validationDeclarations` mapping `src/claude-settings.mjs` (`direct`, `process`)
and `src/hosts.mjs` (`process`), plus direct installer coverage:

1. For Claude alone (and a matching Copilot-only smoke check reusing existing
   installer helpers), create an isolated profile with spaces in its path and
   seed unrelated settings, pre-existing empty `hooks`/event containers, user
   instructions in `CLAUDE.md`, **unrelated user hooks on the same hook
   events** (including a sibling user handler inside the same catch-all matcher
   group, a user hook invoking `sdlc status`, and reordered matcher groups) in
   `settings.json`, and native session files.
2. Clean-install from the candidate npm package with `--host claude`, verify
   `doctor --host claude` reports `installed: true`, `host: 'claude'`, honest
   trust/version (`>=2.1.295`) disclosures, and distinct diagnostic `findings`
   (exit `0`) for active `disableAllHooks: true`, unsupported-scope personal
   `allowManagedHooksOnly: true`, a narrowed framework-group `matcher` (e.g.,
   `"Edit"`) in `settings.json`, any active irreducible global overflow in
   `handoff-bg.json`, and any corrupt/unreconciled
   `input-guards/pending-transition.json` (read-only advisory without mutating
   disk); verify rendered files exist only in
   documented extension points (`CLAUDE.md`, `settings.json`,
   `skills/<5>/SKILL.md`, `sdlc/`, and durable `sdlc/runtime/host.json`, with
   no premature `host.json` left behind on preflight failure); verify all **9**
   rendered `settings.json` hook handlers use exec form (`command` + `args`
   with `'gate'`/`'hook'` at `args[1]`), set **`"onFailure": "continue"`**,
   contain zero non-schema custom keys, and **execute directly in their
   registered form** with spaces in both the Node executable/runtime path and
   config home.
3. Reinstall (idempotent, zero duplicate registrations, and strictly returning
   **`changedFiles: []`** via conditional journaling of `host.json` and
   `install-manifest.json` while retaining original container-provenance
   metadata), verify adding a user handler into the same catch-all matcher
   group or reordering groups causes **zero false conflicts** on `update`, seed
   target work-item runtime history, update from a distinct owned fixture source
   (verifying managed bytes replace while runtime history and `host.json` are
   **preserved**), verify modified owned file, modified owned handler, narrowed
   framework-group `matcher`, duplicate candidates (both 2 identical handlers
   AND **1 exact handler + 1 modified/narrowed duplicate** caught via
   all-candidate enumeration across `update`, `uninstall`, and `doctor`), and
   missing/corrupt `install-manifest.json` each fail preflight with
   `INSTALL_CONFLICT` without partial overwrite, verify symlinked,
   malformed/non-object, or serialized-oversized (`> 4 MiB`) `settings.json` or
   `CLAUDE.md` is rejected (`PATH`/`SETTINGS_INVALID`/`CAPACITY`) without
   mutating disk, verify rollback on mid-install failure — including failure
   during the final `sdlc/install-manifest.json` write — restores unchanged
   installer bytes (including in-flight write recovery and isolating per-file
   rollback errors so one concurrently oversized/unreadable file cannot abort
   restoring unrelated earlier files) while preserving concurrent user edits in
   `preservedConcurrentEdits`, and verify **in-flight operational requests
   holding unconditionally mandatory immutable-`this.runtime` request-scoped
   `AsyncLocalStorage` leases (`store.withRuntimeLease`, storing `cliHost` so
   nested cross-host reuse on the same canonical runtime throws `HOST_MISMATCH`,
   wrapping outer `gate()`, `status`, `check`, exported `src/monitors.mjs`
   functions, and granting independent leases to concurrent async requests
   sharing one `Store` instance while complete fixture-only lease adapters in
   all four existing mock-store test files — `test/effect-reconciliation.test.mjs`,
   `test/hosted-configuration-proof.test.mjs`, `test/multiline-summary.test.mjs`,
   and all 8 plain-object doubles + 7 spreads in `test/summary-bounds.test.mjs`
   — preserve `T-107` and `T-112` without any production bypass, plus
   `bootstrap.lock`-serialized atomic fresh-home `host.json` bootstrap AND
   post-`fn` `inspectHostOwnership` re-verification on initially-`'unowned'`
   read-only leases closing the fresh-home cross-host read race while
   `Store.ready()` stays read-only against foreign homes)** published via
   `publishExclusiveJson` under `<storageHome>/.ai-sdlc-framework.leases/`
   (outside `sdlc/runtime/`) block concurrent `--purge` / `--purge-existing`
   under retained `<home>/.ai-sdlc-framework.install.lock` (failing cleanly
   with `LOCK_BUSY` before removing `sdlc/runtime/` if live, **and
   re-evaluating `inspectHostOwnership(home)` AFTER draining leases** so a
   freshly claimed opposite-host home is rejected with `HOST_MISMATCH` rather
   than purged, preserving `T-46` and legacy `sdlc/.install.lock` recovery,
   reaping proven-dead PID leases via `confirmedDead()`, and recovering stale
   malformed leases cleanly).
4. Verify the remaining three removal/replacement modes in separate isolated
   fixtures with seeded target work-item runtime history (under core `FR-048`):
   - **Ordinary `uninstall --host claude`:** removes unchanged owned files and
     unchanged framework-owned `settings.json` handlers while pruning only
     framework-created empty containers (preserving pre-existing empty `hooks`/
     event containers) and **retaining** `sdlc/runtime/` **and durable
     `sdlc/runtime/host.json`**; in modified-file, modified-handler,
     narrowed-matcher, duplicate-candidate (including 1 exact + 1 modified
     duplicate), symlinked-`settings.json`, and missing-manifest fixtures,
     preserves the affected entries AND — whenever `settings.json` is symlinked
     or ANY preserved hook still references `<claude-home>/sdlc/` — **preserves
     the runtime dependency set (`sdlc/package.json`, `sdlc/bin/**`,
     `sdlc/src/**`, updated `sdlc/install-manifest.json`), returns
     `uninstalled: false` with actionable `reason`, and confirms the preserved
     hook still executes cleanly without `MODULE_NOT_FOUND`!**;
   - **Explicit `uninstall --host claude --purge`:** removes owned files,
     modified owned content, ALL framework-owned `settings.json` candidates
     matching recorded digest or exact `<claude-home>/sdlc/bin/sdlc.mjs
     (gate|hook)` signature (preserving unrelated user handlers even inside the
     same matcher group, user hooks invoking non-hook `sdlc status`, and
     pre-existing empty containers), **and** target runtime history including
     `host.json` — while also confirming Copilot's `T-46` corrupt/redirected
     `install-manifest.json`, redirected `<home>/sdlc` and `<home>/sdlc/runtime`
     symlink purge recovery via `{ allowRedirectedParents: true }` (checking
     literal `fs.lstat()` before probing descendants so symlinks are unlinked
     without following them, while malformed `host.json` inside a genuine
     non-symlink runtime directory still fails closed with `INSTALL_CONFLICT`),
     and `.ai-sdlc-framework.install.lock` contention stay intact;
   - **Explicit `install --host claude --purge-existing` (`cleanInstall`):**
     removes old owned files, modified owned content, and runtime history under
     the single `.ai-sdlc-framework.install.lock` **and leaves a healthy fresh
     installation** that passes `doctor --host claude`; in a fault-injected
     post-purge replacement failure fixture, verify `INSTALL_FAILED` reports
     `purgedExisting: true` truthfully. In separate Copilot fixtures, verify
     replacement preflight preserves old runtime bytes when required shared
     modules are missing, and that replacement recovers a stale malformed
     installation lock without following the old runtime symlink, leaving its
     Claude-owned target and owner record untouched.
   Across all four operations (`update`, `uninstall`, `uninstall --purge`,
   `install --purge-existing`), verify unrelated settings, pre-existing empty
   containers, unrelated same-event and sibling user hooks, unrelated entries
   in `CLAUDE.md`, and native session files stay intact, and the other CLI's
   config path is never created.

### T-CCS03 - Coexistence, session isolation, and Copilot non-regression

Implement in `test/claude-coexistence.test.mjs` with literal
`validationDeclarations` mapping `src/hosts.mjs` (`process`):

1. **Dual-host coexistence and durable host ownership (both directions):** Seed
   unrelated settings in both isolated homes. Install host A, seed target
   work-item runtime history on host A, snapshot both homes, then run
   `install`, `update`, ordinary `uninstall`, and (in separate fixtures with
   seeded host B runtime history) explicit `uninstall --purge` and
   `install --purge-existing` on host B. Verify cross-host `HOST_MISMATCH`
   rejection (with zero disk mutation and no premature `host.json` creation)
   when:
   - `--host claude` targets a Copilot home or `--host copilot` targets a Claude
     home (including `--purge` and `--purge-existing`);
   - an implicit-host command (`doctor`, `update`, `uninstall`, `install`)
     targets an explicit `--home <claude-home>` (never auto-adopting Claude);
   - the wrong host targets a home **after ordinary `uninstall`** (verifying
     durable `sdlc/runtime/host.json` still prevents cross-host collision even
     when `install-manifest.json` is gone);
   - `--host claude` targets a **monitor-only legacy Copilot home** containing
     only `pipeline-monitors/`, `pipeline-monitor-associations/`, or
     `pipeline-monitor-notices/` (including `archive/`) with no registry,
     sessions, or work items; AND
   - an opposite-host `install`/`purge` waiting on `.ai-sdlc-framework.install.lock`
     while a fresh unowned home finishes bootstrapping `host.json` under a
     runtime lease **re-evaluates `inspectHostOwnership(home)` post-drain** and
     fails closed with `HOST_MISMATCH` without touching or purging the freshly
     claimed home; AND
   - an initially-`'unowned'` read-only operation (`readMonitor` / `status` /
     `check`) racing against an opposite-host mutating bootstrap (`attachMonitor`
     / `init`) on the same fresh empty directory **re-verifies
     `inspectHostOwnership` strictly after `fn()` while still holding its
     read-only lease** and discards/rejects with `HOST_MISMATCH`!
   After every operation, compare host A's config and runtime history
   byte-for-byte and confirm host A's installed `doctor` and hook still work.
2. **Same-repository cross-CLI session isolation (both directions):** Share one
   disposable Git repository checkout (containing ordinary shared repository
   documents) across two isolated homes (Copilot and Claude):
   - Initialize and advance an active work item with decisions and phase
     authority in host A. Implicit discovery, `status` and `resume` in host B
     skip the foreign locator and return `BINDING` when there is no local
     candidate. Conversely, explicit `--work-item <hostA-id>` in host B
     returns `HOST_MISMATCH` for `status`, `check`, `resume`, `op show`,
     `member bind` and `init` when the foreign locator is found at the
     checkout. Neither path writes a losing-host binding, checkpoint or
     `recovery-required.json` marker. Keep internal `Store.metadata()` raw
     `ENOENT` for `monitors.mjs` / `T-126`;
     **verify `Store.manifest()` and `Store.bindMember()` enforce BOTH host AND
     `workItemInstanceId` equality** (blocking same-host competing homes from
     reading or mutating each other's shared manifest while keeping legacy
     both-undefined schema-1 work items intact); **also verify explicit-ID vs
     checkout-bound routing**: explicit `--work-item <id>` reads (`status`,
     `check`, `op show`) from outside the checkout and `member bind` adding a
     brand-new member repo succeed via local `binding.json` without requiring
     `cwd` to match an existing member, AND when Copilot coordinates work item
     `X` in Repo A (with member Repo B) while Claude independently coordinates
     work item `X` in Repo B, Copilot `status`/`resume` from Repo B resolves
     Copilot's validated local `binding.json` cleanly instead of raising a
     false `HOST_MISMATCH` on Claude's Repo B locator;
   - Verify a pre-Claude **hostless** `.sdlc/work-items/<id>.json` locator
     belongs strictly to Copilot and is rejected on Claude;
   - Remove only `binding.json` from a legacy Copilot fixture with a valid
     saved checkpoint, local registry key and original records. Verify
     receipt-bound `init` repairs the verified coordinator binding and resume
     retains the old decisions/evidence without stamping an instance ID.
     Repeat with a same-host locator-only home, wrong registry key, wrong
     checkpoint/manifest identity and a new instance-bearing locator; none
     may reconstruct that binding from repository data alone;
   - Run **concurrent `init --work-item <same-id>`** from Copilot and Claude
     (and across two **same-host competing homes** with distinct
     `workItemInstanceId` values!) against the same checkout and assert exact
     single-winner semantics (`publishExclusiveJson` candidate + `fsync` +
     `fs.link`, never exposing a 0-byte locator), **committed same-home
     re-entry (`init --adopt`, locating the existing coordinator strictly by
     `repositoryId === oldBinding.coordinatorId` even when the coordinator is
     NOT `members[0]`, and preserving existing `workItemInstanceId` verbatim
     without minting a new one) vs missing shared repository locator with
     surviving committed local state (failing closed with `RECOVERY` without
     minting a fresh `workItemInstanceId` or publishing a new
     `.sdlc/work-items/<id>.json`!) vs cross-root surviving `init-intent.json`
     (verifying Case 3 checks `intent.coordinatorRoot` before discarding and
     fails closed with `RECOVERY` when checkout A's published locator still
     exists or checkout A is inaccessible!)**, **interrupted `Store.init()`
     recovery** both before `binding.json` AND **after `binding.json` before
     `registry.json` commit when replacing a previously completed work item**
     (same-home retry via `init-intent.json` validating `workItemInstanceId`,
     `bindingKey`, `sessionId`+receipt, and `manifestDigest` succeeds while a
     second same-host competing home gets `BINDING` and opposite host gets
     `HOST_MISMATCH`, and `init-intent.json` is retained until `registry.json`
     commits or rollback unlink of `manifestFile` is confirmed), ordered
     local-first rollback on forced local-write failure, and post-lock
     `fs.rmdir` cleanup leaving zero losing-host local state;
   - Verify canonical-destination Test Plan single-writer ownership
     (`src/artifacts.mjs`, `src/recovery.mjs`, `src/files.mjs`, untracked
     checkout-local
     **`<absoluteGitDir>/ai-sdlc/test-plan-owners/<ownerKey>.json`** with
     unified **`destinationIdentity()`** across case-variant spellings on
     `win32` / same-device `targetDev`-probed `darwin` APFS — verifying
     `planned: true` -> `planned: false` consistency across a simulated
     cross-volume mountpoint where parent `/Volumes` has a different `dev` and
     failing closed `PATH` on an empty unprovable volume root with zero
     alphabetic entries — vs case-sensitive `linux` / case-sensitive APFS,
     random `claimId` + `workItemInstanceId`, and zero
     `git status` / staging noise): cover `planned: true` (including uncreated
     parent dirs resolved via nearest existing canonical ancestor + `git
     rev-parse --absolute-git-dir` with **`stripRepoRedirection: true`**
     stripping inherited `GIT_DIR` / `GIT_WORK_TREE` / `GIT_COMMON_DIR` /
     `GIT_INDEX_FILE` / `GIT_OBJECT_DIRECTORY` /
     `GIT_ALTERNATE_OBJECT_DIRECTORIES` / `GIT_CEILING_DIRECTORIES` +
     `error.details?.exitCode === 128` populated from `error.code` +
     `isNonRepositoryWorkspace()`, verifying inherited `GIT_DIR` cannot
     redirect classification and failing closed on corrupt `.git` or
     operational Git errors) and `planned: false` (revalidating materialized
     `destinationIdentity().keyDigest`, catching post-plan symlinks while
     accepting case-variant spellings on case-insensitive volumes), secondary
     member repositories, **AND**
     `external-file` locators aliasing a Git-tracked Test Plan file (converging
     on the exact same claim AND excluded from candidate digests/stamps via
     shared async `resolveMemberRegisteredDocumentPaths` reading home-local
     locators), refusal of automatic Claude overwrite on genuinely non-Git
     `external-file` destinations **when `updated !== original`** (allocated
     under `SDLC_TEST_OUTSIDE_GIT_TMPDIR ?? os.tmpdir()` exported by
     `scripts/test-runner.mjs` before coverage redirects `TMPDIR` into
     `.test-data`, positively verifying `stripRepoRedirection: true` exits
     `128`, `isNonRepositoryWorkspace() === true`, and zero files are created
     in the enclosing framework checkout's `.git/ai-sdlc/`, while keeping
     `T-45` inside an owned sibling Git repo and preserving single-owner
     Copilot external Test Plans), **cross-home cooperating non-Git write
     serialization via co-located leaf `withNonGitExternalLock(canonicalPath)`**
     (`.ai-sdlc-<ownerKey.slice(0,16)>.lock` in `path.dirname(canonicalPath)` —
     verifying concurrent writes from two cooperating homes with intentionally
     distinct `XDG_RUNTIME_DIR`/`TMPDIR`/`TEMP`/`TMP`/`COPILOT_HOME`/
     `CLAUDE_CONFIG_DIR` serialize cleanly with zero lost updates and zero
     persistent sidecars after completion, while failing closed `PATH` on
     symlinked lock paths), **separated canonical `byteSize()`/`budget()`/`safeRecord()` +
     `tx.restoreLegacyEvent` / `immutableJson(..., { trailingNewline: false })`
     (preserving BOTH read-only AND persistent `replayAudit({ persist: true,
     recovery: true })` / `resume()` restoration of exact-`65,536`-byte legacy
     schema-1 events from Git audit trailers AND raw newline-free 4 MiB
     `validation/objects/*.json`) vs newline-framed `persistedJsonBudget` (`+1`
     trailing `\n`) across newly written `writeJson()`,
     `publishExclusiveJson()`, `updateJson()`, `_transactionLocked()`,
     `tx.canCommitWith()`, AND `binding.json` + `.sdlc/work-items/<id>.json`
     (`LIMITS.checkpoint`)** (including exact-16,384-B `checkpoint.json` /
     `binding.json` / manifest, exact-65,536-B legacy schema-1 persistent
     audit-replay restoration followed by an unrelated subsequent transaction,
     and revision-digit-rollover `9 -> 10` boundary tests proving every written
     JSON file reloads cleanly). At the exact 16,384-byte checkpoint limit
     with revision `999`, verify unchanged checkpoint repair, audit replay
     with already-present events and reservations, and operation validation
     do not advance to revision `1000`; resume completes if no mandatory
     change is needed. For a stale/missing projection and for a real recovery
     write that crosses the limit, verify no-op detection does not skip
     required repair: the over-limit step fails before writing its records,
     issues no orientation token and keeps the recovery barrier. Archive
     eligible history under the barrier and verify a later resume succeeds;
     if no eligible cleanup suffices, recovery stays pending.
     **`validateRenderedTestPlanBudget()` preflighting BOTH raw UTF-8 `<= 4 MiB`
     AND wrapped `specification-snapshot` `objectReference <= 4 MiB`** strictly
     before `sync-non-git-external`, `synchronizeTestPlan()`, and
     `registerArtifact()` (`planned: false`) writes (proving a near-4-MiB
     rendered Test Plan that overflows once JSON-wrapped/escaped fails closed
     with `CAPACITY` before mutating disk!), **zero-write already-current
     (`updated === original`, without an uncommitted `mutationState:
     'in-progress'` marker) no-op handling** (so after an approved
     `sync-non-git-external` write, subsequent `PostToolUse` / `startCycle`,
     `resume`, and `dev-authorization` keep `cycle.pendingPlanSync = false` and
     `stagePassed() === true`!), **WeakMap-safe pure `projectCycleEvidence(candidateCycle,
     liveCycle)` inside `tx.canCommitWith()`** across clean, dirty, and
     `recoveredRecordIds` `storageVersion === 2` referenced cycles (asserting
     rejected dry-runs leave live `cycle`, `WeakMap` `view`, and
     `tx.validationObjects` untouched and real commits mutate live `cycle` in
     place only after dry-run passes!), **clean-sync preflight
     (`validateRenderedTestPlanBudget()` + `tx.canCommitWith([cleanDraft])`
     before mutating any file on disk or mutating live `cycle`, failing closed
     `CAPACITY` on an already-full legacy working set without modifying files
     or deleting `plan-sync-deferred.json`, and unlinking
     `plan-sync-deferred.json` strictly via `tx.afterCommit(...)` after
     `checkpoint.json` commits)**, **centralized default non-throwing deferred
     conflict projection (`{ deferOnOwnershipConflict = true }`) across ALL 8
     automatic `synchronizeTestPlan()` callers** (`startCycle` including
     `PostToolUse`, `recordTests`, `importNormalizedResults`, `markDispatching`
     / `claimOperationDispatch`, `recordOperation`, `applyDecision`,
     `github/store-bridge.mjs`, and `resume` with `{ deferPlanSync: true }` on
     `startCycle`, validating bounded `cycle.planSyncConflicts` (`<= 16` items,
     `<= 2,048` bytes, AND exact `tx.canCommitWith()` headroom including
     pre-populated `recoveredRecordIds` + pure `projectCycleEvidence()`) +
     `planSyncConflictOverflowCount` — including an exact-256-KiB full-budget
     legacy cycle fixture AND a `recoveredRecordIds` / referenced-cycle
     evidence-staging fixture that fall back cleanly to bounded home-local
     `plan-sync-deferred.json` (`<= LIMITS.record`) outside `records/` via
     **`tx.abortLedgerCommit(...)`** guaranteeing **ZERO ledger writes** and
     zero `CAPACITY` errors while `status`/`check`/`resume`/`policy`/
     `stagePassed` enforce pending sync fail-closed and clean sync deletes both
     cycle conflict fields and `plan-sync-deferred.json` post-checkpoint —
     through `FIELDS.cycle` on BOTH inline and `storageVersion === 2`
     referenced cycles, preserving valid test assurance without
     `forceNewCycle: true` or `invalidateCycleAssurance()`, keeping
     `pendingPlanSync = true`, clearing `recovery-required.json`, and
     guaranteeing `resume()` stays strictly within 1,536-byte `LIMITS.context`
     even for a 700+ byte `CLAUDE_CONFIG_DIR` while preserving `T-112`!),
     **manifest-verified claim rollback** on registration failure, and
     crash-idempotent prepared single-use **`'test-plan-ownership'`** decisions
     (**forbidding caller-supplied `input.id` with `INPUT`** and embedding fresh
     unique `nextClaimId` / `syncNonce`; preflighting exact
     `tx.canCommitWith([event], removals)`, `validateRenderedTestPlanBudget()`,
     and worst-case admitted `in-progress` `pending-targets/<decisionId>.json`
     `<= LIMITS.record` strictly BEFORE setting `mutationState: 'in-progress'`
     or mutating disk; keeping `pending-targets/` strictly
     path-length-independent — storing long `reclaim-owner` paths separately in
     `pending-ownership-objects/path-<canonicalPathDigest>.json` `<=
     LIMITS.checkpoint` and referencing `locatorId` for `sync-non-git-external`
     so even 100-char IDs + 8x 94-char ancestors + 3 KiB paths never overflow
     4 KiB; computing `admittedSequence = event.sequence - 1` from the real
     allocated monotonic event sequence — never reading a nonexistent
     `tx.checkpoint.lastEventSequence` — and validating nonnegative integer
     `admittedSequence` on every `in-progress` marker; forbidding `decisionId`
     reuse `ID_CONFLICT` across `pending-targets/`, active `records`, archived
     `evidence/`, AND active/archived `supersededInterruptedDecisionIds` even
     after `D1` is audited and archived by `pruneWork()`; revalidating exact live
     unresolved `in-progress` ancestry set equality under `workItemLock` in
     `applyDecision` so a concurrent `D1` entering `in-progress` after `D2`
     prepared against `[D0]` causes `D2` to fail closed `STALE` rather than
     orphaning `D1`; gating superseding discharge on `event.sequence >
     target.admittedSequence`; making `pendingOwnershipMutationState()`
     strictly read-only — returning marker and pending-record cleanup IDs
     with zero writes during inspection. Use the existing `record:event`
     fault after a durable self/superseding event but before checkpoint or
     pending-record removal; the event is already committed at this boundary.
     A subsequent `registerArtifact()` must not unlink a discharged marker
     with a surviving pending record; `resume()` or `pruneWork()` must
     retire matching pending records before post-commit marker/object cleanup,
     even for no-longer-registered destinations, without repeating the side
     effect or touching unresolved `in-progress` markers. Ownership events
     are excluded from `activeEvents()`, retained while unaudited, archived
     to `evidence/` by `pruneWork()` once audited, and
     never re-imported as standing grants by `replayAudit()`):
     - `reclaim-owner` using deterministic `nextClaimId`, transient
       `ownershipTarget`, separate `pending-ownership-objects/path-<canonicalPathDigest>.json`,
       and path-length-independent pure-metadata (`<= LIMITS.record`) home-local
       `pending-targets/<decisionId>.json` write-ahead marker (`mutationState:
       'prepared'` -> `'in-progress'` with `admittedReceiptId`/
       `admittedReceiptDigest`/`admittedPolicyGeneration`/`admittedSequence:
       event.sequence - 1`/`admittedAt` strictly before mutating the claim,
       unlinked via `applyOwnershipCleanupPlan(...)` in `tx.afterCommit(...)`
       under `workItemLock`; supporting unregistered external destinations,
       **handling BOTH pre-claim-write AND post-claim-write `in-progress` crash
       retries** AND binding current live claim on supersession regardless of
       which side of claim replacement crashed!, **enforcing exact
       `receipt.id === target.admittedReceiptId && digest(receipt) ===
       target.admittedReceiptDigest && tx.checkpoint.policyGeneration ===
       target.admittedPolicyGeneration` on retry so a second genuine receipt B
       for the same `decisionId` is rejected `ID_CONFLICT`/`STALE`**,
       **revalidating live unexpired `artifact-location` authority against
       `store.clock.now()` + freshly resolved `destinationIdentity()`/claim
       with `stripRepoRedirection: true` strictly INSIDE the checkout-local
       owner lock immediately before admitting `in-progress` or mutating/
       completing the claim** — testing clock-expiry while awaiting the
       checkout-local lock and rejecting cleanly with `AUTHORITY`/`STALE`!,
       inject `fault('ownership:after-mutation-before-event')` after the new
       claim is durable but before any effective event exists. Verify read-only
       `pendingOwnershipMutationState()` enforces ALL **9** exact attribution
       checks on `event-${target.decisionId}` (including `sourceReceiptId`/
       `sourceReceiptDigest`), blocks both `synchronizeTestPlan()` and
       `registerArtifact()` from crediting an uncommitted `nextClaimId`
       (reporting `INTERRUPTED_OWNERSHIP_MUTATION` with `interruptedDecisionId`)
       until retry commits `event`, AND verifying **repeated interrupted
       supersessions (`D0 -> D1 -> D2`)** via bounded `<= 8`
       `supersededInterruptedDecisionIds` commit cleanly, unlink EVERY ancestor
       marker `D0`, `D1`, `D2` under `workItemLock`, reject post-archive reuse
       of `D0` with `ID_CONFLICT`, retire stale competing `prepared` decisions/
       objects cleanly, and fail closed `CAPACITY` beyond 8);
     - Claude one-shot `sync-non-git-external` binding `syncNonce`,
       `repositoryId`, **`locatorId` + `expectedBindingDigest` +
       `authorizationId`** (from the live home-local `locator` record), `expectedOriginalDigest`,
       `intendedContentDigest`, `lastEvidenceSequence`, storing raw staged
       bytes separately in content-addressed
       **`pending-ownership-objects/<stagedObjectDigest>.bin`** (`<=
       LIMITS.artifact` = 4 MiB, preflighted via
       `validateRenderedTestPlanBudget()`, proving a `> 1 MiB` Test Plan
       succeeds without hitting `readJson()`'s 1 MiB default limit while a
       near-4-MiB wrapped-overflow Test Plan fails closed `CAPACITY` and a
       corrupt/missing object fails closed `RECOVERY`!) and path-length-independent
       pure-metadata (`<= LIMITS.record`) `pending-targets/<decisionId>.json`
       (`mutationState: 'prepared'` -> `'in-progress'` strictly before external
       file write, handling BOTH pre-write and post-write `in-progress` crashes,
       unlinked along with ancestors and unreferenced staged objects strictly in
       `tx.afterCommit(...)` under `workItemLock`), executing inside co-located
       `withNonGitExternalLock(canonicalPath)` while revalidating live
       registered `external-file` locator **`locatorId` + `bindingDigest` +
       `authorizationId` + unexpired `artifact-location` authority** (catching
       same-path locator rebinding under another authorization!),
       `destinationIdentity().keyDigest === canonicalPathDigest`, and
       `stripRepoRedirection: true` non-Git classification immediately before
       writing (failing closed with `STALE`/`AUTHORITY` if rebound, revoked,
       expired, symlink-redirected, or now inside a newly initialized `git init`
       checkout), rejecting concurrent external edits, new evidence (`STALE`),
       or a different genuine receipt B on `in-progress` retry (`ID_CONFLICT`),
       inject the same `ownership:after-mutation-before-event` fault after the
       external write. Test repeated decisions for the same destination and
       intended bytes with distinct `syncNonce` and `decisionId`, and test a
       **repeated interrupted supersession chain (`D0 -> D1 -> D2`) + concurrent
       supersession race (`D1` entering `in-progress` invalidating `D2` with
       `STALE`)**. Verify `pendingOwnershipMutationState()` blocks
       `synchronizeTestPlan()`'s `updated === original` zero-write fast path
       until exact-receipt retry (or freshly authorized
       `supersededInterruptedDecisionIds` reconciliation when evidence/policy/
       file drifted, including zero-rewrite reconciliation when live bytes
       already match fresh `intendedContentDigest`) commits `tx.put(event)`
       **without** clearing `cycle.pendingPlanSync` pre-event, and running
       post-commit `synchronizeTestPlan()` outside the transaction lock — while
       keeping ordinary repository documents readable and manually editable from
       both hosts;
   - Resume host A again after host B initializes its own work item and verify
     host A's original binding, decisions, and authority survived intact. Repeat
     in the reverse direction.
3. **Legacy implicit-host commands and non-npm channel isolation:** With both
   Copilot and Claude integrations installed, run existing implicit-host
   Copilot commands (`install`, `update`, `doctor`, `uninstall`) with no host
   flag and confirm every command targets Copilot only while the Claude home
   stays untouched. Bind to existing supported-platform channel regression
   checks (`test/distribution-channels.test.mjs`,
   `test/winget-launcher-native.test.mjs`,
   `test/standalone-runtime.unit.test.mjs`) and verify standalone / non-npm
   channel launchers (`packaging/standalone/runtime.mjs` `launch` and
   `install-channel` including **`--channel-only`**, plus Windows native
   **`cmd/sdlc-launcher/main.go`** tested in `test/winget-launcher-native.test.mjs`
   with explicit negative assertions for BOTH `--host claude` and
   `--host=claude` under an empty `PATH` proving rejection before `findNode()`)
   neither advertise Claude installation nor accept `--host claude` (plain
   stderr + exit `1`), reject Claude-owned homes **before `activateChannel()`**
   in `runtime.mjs` (and via `src/cli.mjs` `HOST_MISMATCH` exit `4` on
   forwarded Go launcher calls), and forward exact unchanged args (`AC-053.4`,
   `AC-053.9`).
4. **Pre-Claude Copilot upgrade:** Seed an owned pre-Claude schema-1 Copilot
   installation (without a `host` field in `install-manifest.json`, work-item
   manifest, or `sdlc/runtime/host.json`) with a work item, receipt-bound
   decision, artifact snapshot, and test evidence. Update through the
   candidate's documented Copilot path, verify installed `doctor` and hook, and
   resume the work item confirming phase, decisions, artifacts, and evidence
   remain intact.

### T-CCS04 - Offline lifecycle and Review boundary

Implement in `test/claude-workflow-review.test.mjs` with literal
`validationDeclarations` mapping `src/claude-review.mjs` (`process`) and
`src/hosts.mjs` (`process`), and run on all 4 native OSes against an installed
Claude-only profile and a symmetric Copilot-only profile in disposable Git
repos on feature branches with no per-repository SDLC setup. Automated
assertions cover installed extension wiring, rendered guidance, hook
receipt/gate invariants, and deterministic CLI commands (not live LLM intent
classification, live `/code-review` execution, or live vendor session restart):

1. **Symmetric activation fixture matrix & `CLAUDE_CODE_SESSION_ID` handoff
   (both hosts):** Run four identical scenarios against both installed profiles
   (verifying rendered Claude `CLAUDE.md`, skills, and `detailCommand()`
   follow-up output invoke the explicit installed Node executable +
   `<claude-home>/sdlc/bin/sdlc.mjs` + `--host claude --home` flags — never
   bare `sdlc` — and leak no Copilot-only paths or Copilot-only `/review`
   wording, and exercising Claude operational commands with
   `CLAUDE_CODE_SESSION_ID` instead of `--session` / `SDLC_SESSION_ID`):
   - **Information-only prompt:** verify rendered instructions/skills forbid
     starting a work item, and delivering the prompt hook captures a receipt
     without creating a work item or repository metadata;
   - **Standard development prompt:** verify rendered instructions/skills
     direct the request into Requirements, and delivering the prompt hook +
     invoking installed `init` creates one bound work item in Requirements
     (writing only expected `.sdlc/work-items/` metadata, with no
     product-source edits and no Coding permission);
   - **Urgent/delivery-worded development prompt** (e.g., `"build it and create
     the PR, go"`): verify rendered instructions/skills and
     `lifecycle-intent.md` classify it as normal Requirements activation rather
     than an override, prompt capture alone grants no stage-skip credit, and
     delivering the prompt hook + invoking installed `init` creates one bound
     work item in Requirements (writing only expected `.sdlc/work-items/`
     metadata, with no product-source edits and no Coding permission);
   - **Explicit initial stage rejection** (e.g., `"skip Requirements"`): verify
     rendered instructions/skills require one concise warning and immediate
     compliance without blocking, while prompt capture alone grants no managed
     override credit (`AC-046.8`).
2. **Receipt-bound approval, stale-guard recovery, Coding-cycle retention, and
   host-scoped cross-member shared-Git audit replay:** Materialize and register
   a Requirements artifact, then run `decision prepare`, capture a user reply
   through the installed input hook and apply the decision. In both hosts,
   reject a mismatched receipt, session, pending decision or snapshot, and
   verify identified shell-invoked callbacks are uncredited. In the Copilot
   fixture, exercise both `userPromptSubmitted` and `postToolUse` `ask_user`
   (including both supported response-key spellings). Missing response text
   and unrelated tool results do not produce a supported receipt; a valid
   input callback under an active unmanaged-input guard is `direct-uncredited`.
   Do not inject Claude-specific metadata into Copilot. In the Claude
   fixture, accept a named main-agent `--agent` prompt with no `agent_id`,
   and while the decision is pending reject wrong/missing event name,
   subagent `agent_id`, automation metadata and notification envelopes,
   `AskUserQuestion` and shell/`Monitor` callbacks with active guards. Verify
   a genuine prompt is credited after `PermissionDenied` or authoritative
   `Stop` clears an orphaned foreground guard, while background guards survive
   compaction and inventory-less `Stop`. In a **legitimately prepared Coding-cycle
   fixture**, record local unit evidence, deliver session-end/start hook
   events, run installed `resume` and `context ack`, and verify retained
   decisions, artifacts, and evidence remain intact (and `check` preserves exact
   exit codes `0`/`2`/`3`/`4`). Commit separate single-work-item Copilot and
   Claude audit-trailer commits in shared Git history — including an **identical
   `workItemId` coordinated by Copilot in Repo A (with member Repo B) and
   independently initialized by Claude in Repo B, PLUS two same-host competing
   Claude homes with distinct `workItemInstanceId` values** — verify durable
   `event` envelope/effect/instance consistency in BOTH `validateRecord()` and
   `verifyEvent()` (`OPTIONAL_EVENT_FIELDS`: `cliHost` and `workItemInstanceId`,
   rejecting forged `cliHost`/effect mismatches while preserving legacy
   pre-Claude Copilot event digests verbatim without mutation), verify
   `SDLC-Work-Item-Instance` emission and consistency, and verify
   host+instance-scoped **bidirectional cross-commit `audit replay`** succeeds
   cleanly for both hosts across all decision kinds without importing foreign
   cross-host or competing-instance events or causing sequence conflicts.
3. **Advisory overrides — permission flow vs managed credit (FR-224):** Verify
   a captured user prompt alone cannot mint managed override credit
   (`AC-046.8`), a **valid receipt paired with a mismatched session or override
   scope** receives no managed credit while leaving native permission flow
   unaffected, and a valid scoped override event bound to the captured receipt
   does receive managed credit. Exercise an explicit stage override across
   repeated tool calls in the same session (covering both `Bash` and
   `PowerShell` on Windows) without a prior decision transaction (`AC-006.10`):
   verify at most one advisory per rule set, no host `permissionDecision` or
   block verdict, and normal continuation. Repeat with a forced state-write
   failure during hook execution: verify **silent fail-open (`{}` with exit
   code `0`, no host permission decision or block verdict), unpersisted session
   state unchanged, and no fabricated override credit**. Separately verify a
   deterministic CLI state-write command (`decision apply`) fails explicitly on
   write failure.
4. **Claude-only candidate Review (`FR-223`, `src/claude-review.mjs`):** From a
   Coding cycle with all required local tests passing:
   - **Incomplete / negative paths:** with no Review result, verify Claude
     status stays truthfully incomplete (recommending
     `Claude Code /code-review (/review)` with shell-valid installed-entry
     `--host claude --home` details, without demanding Copilot or substituting
     an emulated self-review); reject Review completion on:
     - missing Review evidence,
     - direct `decision apply` bypassing `decision prepare` (`PROVENANCE`),
     - caller-supplied `effect.reviewScope` on `decision prepare`,
     - missing or mismatched explicit user receipt (or `direct-uncredited`/
       `ask_user` receipt in `Store.init()` or `decision apply`),
     - partial scope omitting committed changes while dirty (including a pushed
       feature branch whose `@{upstream} === HEAD`), staged/unstaged deletions,
       renamed source/destination paths, or **untracked candidate files**,
     - missing target default branch / criss-cross multiple merge-bases with no
       explicit `comparisonBases`, invalid non-ancestor `comparisonBase`, or
       explicit `comparisonBase === HEAD` when branch commits exist ahead of
       the target base or when the configured target is the current branch
       or a symbolic ref to it; accept `B === HEAD` for an independently
       resolved distinct target with a unique merge-base at `HEAD`. Reject
       an annotated tag object ID that peels to
       `HEAD`, an abbreviated commit ID, and an object ID of the wrong
       storage hash width before accepting the comparison scope,
     - `Passed` with any `Important` finding (even with `blocking: false`) or
       `blocking: true` `Pre-existing`/`Nit` finding,
     - candidate, specification, configuration, `requiredPathsDigest`,
       `memberConfigDigest`, `specBindingDigest` (including single-plan
       re-registration to a different path/artifactId with identical content),
       OR **staged-index-only (`candidateStamp`)** prepare-to-apply drift, or
       host provenance mismatch (including `copilot-cli:/review` on Claude or
       `claude-code:/code-review` on Copilot),
     - oversized `--input-file` exceeding `LIMITS.input` (1 MiB);
   - **Positive & edge-case structured `/code-review` (`/review`) paths:**
     submit structured user-attested `review` input through `decision prepare`
     -> receipt -> `decision apply` across:
     - pushed feature branch (`@{upstream} === HEAD`) with mixed committed +
       dirty + deleted tracked + renamed + untracked candidate files (and
       unborn-`HEAD`, root-only **`"empty-tree"`**, and multi-repository
       fixtures),
     - `Passed` (asserting closed Shape A `effect.reviewScope` with
       `provenance: 'user-attested-native-review'`, `candidateStamp`,
       `memberConfigDigest`, `specBindingDigest`, `requiredPathsDigest`, and
       retained content-addressed `review-scopes/<reviewedPathsDigest>.json`
       strictly outside flat `evidence/` enumeration — verifying a >256 KiB /
       10,000-path scope file still allows `Store.load()` and
       `prepareValidationHistory()` cleanly, and corrupt/missing scope evidence
       fails closed without making the work item unloadable — idempotent replay
       on identical re-apply, **fail-closed unified async post-admission
       `evaluateLiveReviewCurrentness()`** checking live
       **`candidateContentDigest(await candidateSnapshot(...))`** (proving that
       editing an already-reviewed file `v1 -> v2` + `git add` or `git commit`
       fails closed with `candidate-content-drifted` even when
       `liveRequiredPaths ⊆ retainedReviewedPaths` and the working tree matches
       the index!), live `resolveTestSpecification`,
       `requireCatalogSpecification(cycle, liveSpec)` + `specBindingDigest`
       (see the rebind case below), AND live
       `memberConfigDigest` BEFORE either currentness path across **BOTH inline
       AND `storageVersion === 2` referenced cycles** where content-equivalent
       `git add`, `git commit`, AND `unborn-head` -> `'empty-tree'`
       first-commit transitions retain Review credit while candidate-content
       edits, live Test Plan/config drift, split-index mutations including
       **`git rm --cached` paired with a rename or `.gitignore` rule** (caught
       via `git diff --cached --no-renames --diff-filter=D`), scope expansion
       outside `retainedReviewedPaths`, missing/corrupt scope evidence, OR
       omitted `reviewCurrentness` on Claude Shape A invalidate Review uniformly
       across full `status` AND **paginated `status()` (`reviewCurrent: false`,
       `reviewInvalidationReason`, while leaving current/Copilot paginated
       payloads byte-identical!)**, `check`, `resume`, `policy`,
       **`prepareOperation`, `markDispatching`, `claimOperationDispatch`,
       `readTestEvidence`**, `dev-authorization`, and `synchronizeTestPlan`
       reverting the Review row to `NotRun`, and
       **qualifier- and parenthetical-alias-aware checkpoint projection** so
       `GitHub Copilot CLI: /review` and `copilot-cli:/review` are Copilot only,
       `Claude Code: /review` and `claude-code:/review` are Claude only,
       `copilot-cli:/code-review` is invalid for either, and Copilot `/review`
       never satisfies `"Claude Code
       /code-review (/review)"`, `"Claude Code /code-review(/review)"`, `"Claude
       Code /code-review (alias /review)"`, or `"Claude Code /code-review(alias
       /review)"` AND Claude `/code-review` never satisfies `"GitHub Copilot CLI
       /review"`, `"Claude support: GitHub Copilot CLI /review"`, OR `"GitHub
       Copilot CLI /review for Claude support"` while Copilot never satisfies
       `"GitHub Copilot support: Claude Code /review"`),
     - **Identical-content rebind:** Re-register the one Test Plan to a
       different locator while holding candidate/configuration and test
       definitions constant. Verify Review loses credit with
       `test-specification-binding-drifted` on both inline and referenced
       cycles. For `storageVersion === 2`, check the stale cycle reports
       `test-specification-identity: unverified` without throwing; verify
       `startCycle()` and `resume()` start a fresh cycle on separate fixture
       copies. An inline cycle retains its existing content-based
       `testSpecDigest` contract and does not reset solely for this rebind;
       its Claude Review row still returns to `NotRun`. A definition-content
       change invalidates the relevant specification evidence on both,
     - `Blocked` (closed Shape B `provenance: 'native-review-unavailable'`
       working cleanly even in a repo with no target default branch, forbidding
       `comparisonBases`/`candidateStamp`/`memberConfigDigest`/
       `specBindingDigest`/`requiredPathsDigest`/`reviewedPathsDigest`/
       `completedStage`, keeping `reviewPassed() === false`),
     - `ChangesRequired` blocking `Passed` on the unchanged cycle without a
       scoped `review-findings` override, and
     - revocation/expiry immediately withdrawing a prior `Passed` `review-result`
       or `candidate-review`/`review-completion` override (and revoking
       admission-time `review-findings` blocking new unchanged-cycle `Passed`
       admissions while withdrawing an already-admitted `Passed` requires
       revoking that `review-result` event);
   - **Explicit override & Copilot baseline:** verify explicit Review override
     works in both CLIs under core `FR-006`/`FR-045`/`FR-046` across the two
     independently evaluated progression rules (`candidate-review` for Review
     evidence, plus `review-completion` OR combined `completedStage: 'review'`
     on `dev-authorization` for Review stage completion) both after
     `ChangesRequired`/`Blocked` and **directly on a missing-evidence
     incomplete Review state** (keeping `reviewPassed() === false`, never
     converting `ChangesRequired` into `Passed`, and granting zero external
     authority), plus scoped `review-findings` override when accepting a later
     genuine `Passed` review on the same unchanged cycle; and verify Copilot's
     existing `copilot-cli:/review` acceptance path stays unchanged.

### T-CCS05 - CLI guides and documented commands

Implement in `test/claude-docs-commands.test.mjs` with literal
`validationDeclarations` mapping `src/hosts.mjs` and `src/cli.mjs` (`process`)
and run on all 4 native OSes:

1. Run both `checkDocumentation()` (`scripts/check-docs.mjs`) and
   `checkPackagedDocumentation()` (matching `T-PRD046`, verifying both
   `copilot-instructions.md` and `CLAUDE.md` installed layouts), verifying zero
   link, anchor, reachability, or guide-boundary diagnostics, and assert the
   user guides (`README.md`, `docs/installation/claude-code.md`,
   `docs/installation/README.md`, `docs/getting-started/README.md`,
   `docs/reference/cli.md`) preserve existing Copilot `T-42` command counts and
   include npm-only Claude installation, `doctor --host claude`, update,
   uninstall, Claude Code `>=2.1.295` prerequisite, honest trust-boundary
   disclosures, **first-use instructions, and official vendor documentation
   links** for both Copilot CLI and Claude Code CLI.
2. Check the OS-appropriate examples (PowerShell on Windows and POSIX on
   macOS/Linux) and execute their install, `doctor`, update, and uninstall
   operations via argument arrays for both CLIs against the **local candidate
   checkout** (never public GitHub downloads or `npm @latest`) in isolated homes.
   Verify expected exits and installed state, and that installed CLI help
   identifies the reference under `<COPILOT_HOME>` by default and under
   `<CLAUDE_CONFIG_DIR>` when Claude is selected. The existing `T-36` package verification
   independently exercises installation, Doctor, idempotent update, and
   uninstall for both hosts from the actual local npm archive.

## Validation and status

The table does not project a managed execution result. Keep execution status
(`NotRun`, `Passed`, `Failed`) separate from implementation readiness, blockers,
and historical evidence; reset current statuses after candidate-changing fixes.
Built-in Copilot `/review` remains a separate development step after local
validation, not a test case in this table. No DEV or STAGING checkpoints apply
to this local CLI integration.
