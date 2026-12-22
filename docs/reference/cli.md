# Installation and CLI reference

## Install once for Copilot CLI

Requirements: Node.js 22 or later, Git, and a Copilot CLI supporting the documented
command hook `exec`/`args` format. The framework has no third-party runtime
dependencies.

Install from the public npm registry without a global package installation:

```sh
npx --yes --registry=https://registry.npmjs.org --package=ai-sdlc-framework@latest sdlc install
```

The same command syntax works in macOS/Linux shells, Windows PowerShell, and
Windows Command Prompt. A versioned GitHub Release `.tgz` remains available as
an offline fallback.

From a source checkout:

```sh
node bin/sdlc.mjs doctor
node bin/sdlc.mjs install --home "/path/to/isolated copilot home"
```

Omit `--home` to use `COPILOT_HOME`, or `~/.copilot` if that variable is unset.
For a real installation, choose the home used by your Copilot process. Restart
Copilot after install/update so its instructions, skills and hooks are reloaded.
The active process does not hot-reload replaced hook code. Current gates are
advisory and recognize direct literal maintenance commands outside Git.
The older private 1.2.x build labels are historical, not the public npm version.
If an already-running legacy v1.2.0/v1.2.1 hook blocks its upgrade, run the same
maintenance command in a normal host terminal outside that Copilot session,
then restart Copilot.
Use `node "<copilot-home>/sdlc/bin/sdlc.mjs" doctor` to inspect the installation.
You may put its `bin` directory on PATH and invoke `sdlc.mjs` on POSIX systems;
`node` plus the quoted absolute entry path works across platforms. The npm
package bin name is `sdlc`; no global package installation is needed.

Focused engineering guidance is installed under
`<COPILOT_HOME>/sdlc/instructions/` as separate
`knowledge-retrieval.md`, `coding.md`, `testing.md`, `building.md`, and
`reviewing.md` files. Global instructions and phase skills load the guides
relevant to the active task; compatible repository-specific instructions take
precedence.

`update` is an alias for `install`, run from the new source checkout. The installed
CLI can also update with `--source-root /path/to/new/checkout`.
To let a different source/package entry invoke maintenance from inside Copilot,
first bind that exact root to the current captured user request:

`repository observe` takes `{workItemId,repositoryId?,selectedRemoteName?,
localRepositoryPath,remoteRepositoryURL,provider,connection,repositoryRef,
revision,defaultBranchRef?,verifiedBranch?,observedAt,evidenceRef,adapterObservation?,
pushURL?}`. It checks the selected Git remote's fetch URL by default. With
`pushURL:true`, it instead checks Git's actual push URL and requires the
trusted host to verify that exact destination. This is still a read-only
observation, not authority to push or create a PR. If fetch and push URLs
differ, each needs its own verified observation and destination-specific
publication consent; one URL never implicitly authorizes the other.
`verifiedBranch:{branchRef,revision}` is optional and must be verified as
one branch-to-commit fact by the hosting-service adapter; an unrelated
default-branch name and observed commit do not prove that relationship.

GitHub integration uses a thin public trusted-host boundary for existing core
consumers, not compulsory native-capability/control-plane commands. Authorized
provider tools may own actual operations; the CLI retains exact context/results,
authority accounting and recovery. See
[GitHub trusted-host integration](../integrations/github-adapters.md) for retained delivery
outcomes and removed default features. Repository JSON cannot load executable
adapters or self-attest provider evidence. The actual facade retains 28 exports
from seven nested modules: connection, execution-adapter, host, repository,
schemas, store-bridge and transport. Manual six-verifier callbacks and existing
legacy operations supply core admission; no native domain registry/evaluator
or deleted control-plane command is required. Integrated package/test adaptation
is separate and current validation remains `NotRun` until matching execution.

```json
{
  "sessionId": "current-session",
  "receiptId": "receipt-from-the-user-request",
  "input": "The complete matching user request",
  "sourceRoot": "/literal/path/to/ai-sdlc-framework"
}
```

Pass this object to
`node "<installed-entry>" maintenance select`. The selection validates package
identity, supported capture provenance and exact receipt content, and records
only the canonical root. Existing selected roots remain readable; an old
receipt without capture provenance cannot select a new root. An
unrelated receipt or self-declared package is not trusted maintenance.
`uninstall` removes unchanged owned files and the exact instructions block only.
Modified/unowned files are preserved and reported. Runtime state is **always
retained** during uninstall; back it up if recovery-critical work is active.
Install/update preflight every destination, use hashes and an ownership manifest,
and roll back exact unchanged writes on failure. They never delete a directory.
Paths with spaces are passed through argument arrays, not shell interpolation.

`install --purge-existing` is the user-facing irreversible clean-migration
mode. Invoke it from the new npm or extracted package while Copilot is closed.
It verifies that the package source is outside `COPILOT_HOME`, removes modified
framework-owned content and all runtime state through the explicit purge
primitive, then installs the new distribution in one operation. Unrelated
Copilot files are preserved. `uninstall --purge` remains available as the
lower-level explicit purge operation, and repeated purge is safe.

## Build and verify the installable package

The repository CI/CD process is separate from the package name. From the source
checkout, build and verify the standard project/version distribution with:

```sh
npm run package:artifact
npm run verify:package
```

The build creates only `dist/ai-sdlc-framework-<version>.tgz`. Packaging is
repeated and must produce the same SHA-256 digest. A version tag alone grants no
publication authority. The current candidate design uses one explicit maintainer
release start followed by complete R-PRE validation, frozen identical-byte
publication and required R-POST consumers. npm publication uses the protected,
data-only reusable workflow with exact integrity-pinned tooling and token-free
OIDC. Configure the actual caller `release.yml`, selected repository and
environment `npm`, not merely the reusable `npm-publish.yml` filename.
Effective trust/provider settings, native proof and public provenance remain
separately verified prerequisites; no token fallback is implied.
See the [current release guide](../releases/README.md) and its pinned Test Plan
toolchain. Verification rebuilds the expected package from the same source, compares
digest, identity, sizes, and complete file inventory, then installs the
local archive into an isolated npm prefix, then
exercises install, doctor, idempotent update, and uninstall against an isolated
Copilot home whose path contains spaces. It preserves pre-existing instructions
and seeded runtime state. A custom `--output-dir` must be empty or contain only
the exact owned archive; packaging never recursively clears
an arbitrary directory. It never targets the user's real Copilot home.

`doctor` is read-only and reports platform/architecture, detected shell
availability, path/filesystem contracts, adapter contracts, installation hashes,
and capability gaps. It does not claim to have verified the running Copilot
version, native Windows behavior from a macOS or simulated test, MCP access, or
a host scheduler.

## Generic coverage and readiness

The CLI exposes `coverage prepare|inspect` and
`readiness evaluate|report`, plus `ai-sdlc-framework/evidence`.
These are offline data operations: PR-description coverage is generated in
memory from existing canonical definitions, not an extra coverage/index/policy
file. Execution readiness requires independently verified producer facts;
serialized `Passed`/`verified` fields and these commands alone cannot establish
trusted origin. For planned local tests, [`test run`](#run-planned-local-tests)
runs the test itself and records what it observed. Detached CI does not fabricate phase receipts or managed credit.
See the [consumer integration guide](../usage/evidence.md) for exact inputs,
retention/replay and the separate provider/lifecycle authority boundaries.

Check [Releases](https://github.com/urmich/ai-sdlc-framework/releases) for
availability in your selected package. Source documentation may include changes
beyond a published release; publication alone does not establish native or
public-consumer acceptance.

Offline `pr description-prepare` additionally prepares the in-memory
description/coverage handoff from registered committed canonical definitions.
It cannot call a provider or create publication consent. The optional
create/update description bindings, exact operation/permission scope and
atomic conditional-update/reconciliation host contract are described in
[authorized PR description handoff](../usage/evidence.md#6-authorized-pr-description-handoff).
Body data stays transient; old field-absent PR APIs remain supported.

## Hook capability boundary

Hook fields follow the [GitHub hooks reference](https://docs.github.com/en/copilot/reference/hooks-reference).
Copilot command `preToolUse` hooks normally fail closed on crashes or nonzero
exits, so the framework launcher dynamically loads its runtime inside a
fail-open boundary. Gate/bootstrap/input/state errors return an empty final
decision and exit zero without repeated user-facing warnings. Timeouts also
fall through to normal permissions.
Hooks and writable local files are not a security boundary.

## Command conventions

The package bin is `sdlc`; examples may use `node /absolute/path/bin/sdlc.mjs`.
Output is JSON by default. `--human` emits a concise readable view; `--json`
explicitly requests JSON. Mutations of framework state take one JSON object on stdin or through
`--input-file FILE`; use the latter when a shell pipe would be an unsupported
managed form. Invalid state input can be rejected to preserve ledger truth, but
that does not authorize the pre-tool hook to block an underlying user-requested
external action. Inputs are bounded at 1 MiB, and records reject obvious
credential patterns. Never submit raw provider logs or secrets as evidence.

Common options:

| Option | Meaning |
| --- | --- |
| `--home PATH` | Override `COPILOT_HOME` for this command |
| `--cwd PATH` | Repository/worktree context, default current directory |
| `--work-item ID` | Explicit logical work item |
| `--session ID` | Runtime session ID, or `SDLC_SESSION_ID` |
| `--repository ID` | Logical member repository |
| `--input-file PATH` | Structured input instead of stdin |
| `--token TOKEN` | Current token for `context ack` |
| `--operation ID` | Prepared operation for `op mark-dispatching` |
| `--commit FULL_SHA` | Reachable commit for `audit record` |
| `--offset N`, `--limit N` | Read-only `status`/`check` inventory pages; offset is 0–1,000,000, limit is 1–1000 (default 100). With `check --finding N`, offset counts Unicode characters in the serialized sanitized finding (up to its length), and limit is 1–65,536 (default 65,536). |
| `--finding N` | Read-only `check KIND` detail for zero-based finding index N; invalid or out-of-range indices fail explicitly |
| `--delegated` | Explicit delegated document-phase approval mode for `decision prepare` / `decision apply` (requires `SDLC_AUTO_DOC_REVIEW` active at `sessionStart` and passing `doc-review` records) |
| `--scope SCOPE` | Document review scope for `doc-review prepare` (`per-doc` or `final-3doc`) |
| `--role ROLE` | Document role for `doc-review prepare --scope per-doc` (`requirements`, `test-plan`, `technical-design`) |
| `--test ID` | Planned test for `test run`. Repeat it to select several |
| `--artifact PATH` | File under test for a post-review `runtime` test, for `test run` |
| `--timeout-minutes N` | Time limit for each command of `test run`, 1–1440 (default 30) |

In JSON commands, the equivalent context fields are `workItemId`, `sessionId`,
`repositoryId` and (where relevant) `cwd`. Do not reuse a session identifier
between independent sessions.

### Identity, artifacts and recovery

Create/select the Git repository and a feature branch/worktree using authorized
Git tools **before** `init`. The CLI uses read-only Git queries and will not
create a repository, commit, publish, reset, or overwrite existing work.

Provider verification runs in a **trusted host process**, not from JSON or
repository configuration. A host can import `runCli` from
`ai-sdlc-framework/cli` and `Store` from `ai-sdlc-framework/store`, then call
`runCli(argv, io, { createStore: home => new Store(home, verifierFunctions) })`.
The factory must use the selected Copilot home. Its trusted verifier functions
can establish repository, PR, check, execution-result, and artifact facts before
the same offline dispatcher records them. The ordinary `bin/sdlc.mjs` has no
provider verifiers and rejects such facts rather than trusting unverified
input. See [Provider adapters](../integrations/provider-adapters.md) for the in-process
boundary; the framework dispatcher does not contact a provider.

Preserve the existing six callbacks: `verifyRepository`, `verifyPullRequest`,
`verifyCheckResults`, `verifyOperationResult`, `verifyArtifact` and
`verifyProviderVersion`. The nine existing result families remain required:
`execution`, `test`, `artifact`, `deployment`, `pull-request`, `git-ref`,
`merge`, `policy` and `notification`. Exact repository/source/candidate/PR/check/
run/attempt/artifact/release/deployment context is not an API-count claim.
Local builds stay local; policy results need exact authority, and publication
does not prove personal notification delivery. Reads and provider permissions
grant no writes. Protect raw provider responses/logs/causes, private handles/
user paths and signed URLs; retain safe identities and sanitized references.

The actual GitHub host exposes `storeOptions`, `legacyOperations`,
`adapterContract` and `missingVerifiers`. Its legacy `prepare`, `claimDispatch`,
`recordResult` and read-only `reconcile` use the same selected-home Store.
`claimDispatch` requires independent IAM returning exact `true`, checks
cancellation before and after awaited authorization, then uses the existing
atomic claim. The caller owns the separately authorized physical provider
effect; no CLI command or host method implicitly dispatches or retries it.

```json
{"workItemId":"wi-example","repositoryId":"primary","sessionId":"session-1","cwd":"/project"}
```

- `init` / `create`: write the portable coordinator manifest and runtime binding.
  Always starts at Requirements.
- `adopt` / `init --adopt`: register known work and the current commit as
  `historyStartsAt` (or supply a full commit ID). This does **not** import approval
  from document labels or authorize Coding. Supply original captured evidence
  or obtain explicit current confirmation.
- `member bind`: same identity fields. Adds a secondary member or a new session.
  `replace:true` explicitly relocates a logical member only when the branch is
  unchanged and outstanding operations are settled. Different branches require
  distinct work items; multiple plausible bindings block rather than select one.

  A Copilot session may start in a non-Git parent workspace. Safe shell and
  PowerShell and Command Prompt reads/navigation remain available, and after the
  development request receipt is captured the gate permits supported
  `git clone`, `git init`,
  `git switch`, and `git worktree` bootstrap commands. Run `sdlc init --cwd` with
  the actual repository path. Later commands may resolve that explicit
  session-bound child repository even if the outer session root remains non-Git;
  another Git repository never inherits the binding.
  Fallback occurs only for Git's confirmed `not a git repository` result.
  Ownership, corruption, bare-repository, and metadata-directory failures remain
  errors, including a present but invalid `.git` file/directory in the cwd or an
  ancestor. Internal Git diagnostics use the stable `C` locale. PowerShell `--%`
  stop-parsing, `%NAME%` expansion, and typographic quotes/Unicode whitespace
  require an explicit adapter and are not treated as literal read-only commands.
  Embedded double quotes remaining in parsed arguments are also rejected because
  Legacy native argument passing can remove them. Post-quote argument adjacency
  and parsed/assembled `--%` or `%...%` tokens are ambiguous and rejected. No configured shell action, including read or
  bookkeeping, can use child-repository configuration while still executing in
  the outer workspace; use the bound repository as the per-command cwd or an
  explicit validated Git `-C` path.
  Before binding, clone/init deliberately reject `git -C`, unsupported options,
  option-looking destinations, tilde/glob expansion anywhere in Bash input, and
  any canonical destination outside the non-Git workspace. Use a simple HTTPS
  clone with an explicit child folder, or init the current/one child folder, then
  bind it.
  Before binding, switch permits only a literal branch or `-c`/`--create`;
  worktree permits only non-destructive `worktree add` forms. Force/discard,
  remove/move/repair/prune and other destructive operations require normal bound
  classification. Branch operands cannot look like options. The `-C` repository
  must be inside the outer workspace, and relative worktree targets resolve from
  that repository before containment checks. Verified framework commands such as
  `artifact`, `op`, `cycle`,
  `evidence`, and `handoff` remain callable from the outer workspace because they
  validate their explicit work-item and `--cwd` inputs internally.
  Raw `git -C` path validation also applies after binding. Managed Git commands
  reject inherited `GIT_DIR`/`GIT_WORK_TREE` redirection, and bootstrap checks the
  effective worktree reported by Git before branch/worktree setup.
  Command Prompt uses a separate literal tokenizer. `%...%`, delayed `!...!`,
  caret escaping, chaining, redirection, grouping, embedded quote forms, and
  nested `cmd /c` are untrusted for managed classification unless the exact
  form is owned by a compatible adapter. cmd-on-UNC is currently unavailable
  because a safe mapping/cleanup
  contract has not been verified; use PowerShell or a direct argument-array
  tool instead. The hook falls through without managed credit rather than
  claiming cmd retained the requested cwd.
- `artifact register`: `{workItemId,role,repositoryId,artifactId?,path}`. Roles:
  `requirements`, `test-plan`, `technical-design`. Register exact files, not
  directories. `artifactId` is a stable logical document ID; omitting it targets
  the backward-compatible `default` document. Each repository may register
  multiple named documents of every role. Re-registering the same
  role/repository/artifact ID replaces only that document.
  For a new repository document, first call with `planned:true`;
  this records only that exact phase-appropriate path with digest `pending`.
  Create the file, then call again without `planned` to finalize its digest.
  Protected `.git`/`.sdlc` paths are rejected, duplicate paths across artifact
  IDs/roles in one repository are rejected, and a pending Test Plan remains
  orientable without reading missing content. Approval snapshots reject pending
  locators. For an authorized external file, use `externalPath` and
  `authorizationId` referencing a captured `permission` event with grant
  `artifact-location` and the exact target path. Absolute local paths remain in
  runtime records, not the portable manifest. External artifacts also use
  `repositoryId` plus optional `artifactId`.
- `resume`: reconstruct local effective events and reachable Git audits, detect
  changed candidate content/specification, expose uncertain operations, and
  return artifact locators and an orientation token.
- `context ack`: `{token}` plus session/work-item context. Accepted only after
  `resume` in this session and only while all relevant generations still match.
- `status`: current phase/cycle/tests, current candidate Review, grants,
  conflicts, PRs, operations and the exact next decision/action. This is not a
  completion approval.
- `status --offset 0 --limit 100`: read the identity inventory in pages. Small
  status responses without page flags retain their usual shape. When the usual
  response would exceed 256 KiB, status instead returns a bounded page with
  work-item/cycle identity, per-category counts and SHA-256 digests, `total`,
  `count`, `offset`, `nextOffset`, `omittedDigest`, and a `detailCommand` for
  the next page. `--human` uses compact JSON for bounded pages so it keeps the
  same byte ceiling. Read all pages for repositories, artifacts, operations, tests,
  conflicts (including safe reason, scope, and references), decisions, overrides,
  and PR identities. `op show --operation ID`
  provides recorded operation detail with credential-bearing URLs and
  sensitive fields projected. An absent identity on a page is not
  evidence that it does not exist. Pages contain identity and evidence-gap
  metadata, not raw decisions or provider responses. Unsafe legacy fields
  also force bounded summaries even when the ordinary response would fit.
  Generated status, operation and check commands include the selected
  `--home` when one is available; quoted commands use POSIX/PowerShell
  single-quote syntax for paths containing spaces.
- `check KIND --finding N --offset 0 --limit 65536`: retrieve the complete
  sanitized finding at zero-based index N in bounded, read-only pages. The
  `detail` field is a consecutive fragment of serialized JSON; concatenate
  fragments in offset order to reconstruct the sanitized finding. Follow
  each `detailCommand` until `nextOffset` is null. Every detail page retains
  the aggregate verdict and exit code, while the digest identifies the
  original finding. Unsafe strings/credential-bearing URL query values are
  redacted; safe oversized reasons, missing acceptance conditions, and rules
  remain retrievable. Neither digests nor these projections establish a
  security boundary against malicious local files.
- `resume` retains its stricter 1,536-byte orientation summary limit including
  its output newline, work item, token and counts. Its `detailCommand` points to `status`;
  follow status's page commands if the inventory does not fit. Resume does not
  prove missing operations were never dispatched.
- `prune`: archive supported terminal operation evidence, superseded
  current-cycle evidence, audited inactive authority and resolved blockers;
  retain uncertain/in-progress operations and active dependencies.

### Unattended mode (`SDLC_AUTO_DOC_REVIEW`)

This section is the command reference. To launch, watch or recover a run,
follow [Run unattended](../usage/unattended.md).

Opt-in startup environment variables captured exclusively by the `sessionStart`
hook into immutable per-session `startupGenerations[]` (manual/agent-invoked
`hook sessionStart` is marked `direct-uncredited` and cannot enable autonomous
mode):

- `SDLC_AUTO_DOC_REVIEW`: `1`, `true`, `yes`, or `on` (case-insensitive) enables
  automatic specification and candidate review for that startup generation; unset, empty, `0`,
  `false`, `no`, `off`, or any unrecognized value fails closed to disabled.
- `SDLC_DOC_REVIEW_MODEL`: optional reviewer subagent model ID.
- `SDLC_DOC_REVIEW_REASONING_EFFORT`: optional reasoning effort level (`none`,
  `minimal`, `low`, `medium`, `high`, `xhigh`, `max`, case-insensitive).

Omitting one value uses the session default for that value only. If either
value is invalid, or the host rejects it when the review starts, the review uses
the session default for **both** model and effort, with a warning. For example,
a valid model with the effort `extreme` runs on the session model, not on the
requested one. A rejected review is retried this way once. Any other reviewer
failure records `Blocked`.

Automatic writers must initialize or resume in a dedicated linked worktree on
a uniquely checked-out feature branch. The framework rejects a primary
checkout, a detached or shared branch, a known default branch, or a checkout
reserved by other active work even if its branch was switched.
Each mapped repository must meet the same rule. Ordinary interactive bindings
and read-only reviews remain available. The reservation in Git common metadata
applies across local Copilot homes; it is not a cross-host lock or remote
publication permission.

Before it reserves a checkout, the framework also checks that:

- Git is 2.31 or later. Paths that contain line breaks need 2.36 or later.
- Every bound repository has its complete history. A shallow clone is refused
  with the command that repairs it (`git fetch --unshallow`), because candidate
  Review needs the merge base.
- The worktree does not enclose another linked checkout. The search covers every
  directory that Git does not ignore, whatever the size of the repository.
  Inside ignored directories such as `node_modules` it covers only the first two
  levels.

Commands:

- `doc-review prepare`: `{workItemId,sessionId,scope:'per-doc'|'final-3doc',role?,parentSessionModel?,reviewer?}`
  (or `--scope`/`--role`). Captures a content-addressed snapshot set of all
  registered materialized artifacts in scope (including `manifest.revision` and
  bound `memberRepositoryIds`), persists a `prepared` `doc-review` record with
  an immutable `attemptId`, and returns `dispatchPlan` (`dispatchModel`,
  `dispatchReasoningEffort`, `effectiveModel`, `effectiveReasoningEffort`,
  `modelConfirmed`, `fallbackUsed`, `fallbackReason`, `reviewerObjective`) plus
  `artifactLocators` with the verified input references (`snapshot.path`,
  `snapshot.sha256`, and `snapshot.format`).
  Select an enabled, independent capability that fits the current review
  objective and has unattended invocation, read access and observable results.
  Supply `reviewer: {agentType,rationale}` for a selected subagent on the
  supported host dispatch adapter. An unsupported adapter cannot receive credit.
  Supply `parentSessionModel` when known so a fallback can select it. If that
  same model was rejected as unavailable for this reviewer, the fallback
  omits the model override instead of repeating it. Dispatch
  with only the non-null `dispatchModel` and `dispatchReasoningEffort` as
  `model` and `reasoning_effort`. Omit an override when its value is null.
  In `technical-design`, first entry to `final-3doc` requires a
  current observed full `per-doc` pass. After holistic findings, follow the
  focused loop while that entry pass remains unsuperseded.
  In `coding`, both scopes accept only a specification that changed since it was
  last reviewed: `per-doc` for each changed role, then `final-3doc`. Any other
  request returns `PHASE`. The Test Plan snapshot then omits recorded results, so
  running tests does not invalidate its review. `status` names the next review.
- `doc-review finalize`: `{workItemId,sessionId,attemptId,status:'Passed'|'ChangesRequired'|'Blocked',findingsCount,summary,effectiveModel,effectiveReasoningEffort,modelConfirmed,fallbackUsed,fallbackCategory?,fallbackReason?}`.
  Dispatch the prepare result's `dispatchPlan.prompt` exactly as returned.
  It already requests `verdict`, `findingsCount`, and actionable findings.
  Non-blocked finalization must match the verdict, count, and effective
  model/effort recorded by the host completion hook. When the model override
  is omitted, use the model confirmed by the completion hook from a matching
  terminal host response with `modelConfirmed: true`. Without that confirmation,
  use `session-default` with `modelConfirmed: false`. An acknowledgment,
  supplemental metadata, or reviewer-authored claim cannot confirm a model.
  If recording `Blocked`
  without a correlated verdict, use `session-default` for both effective fields
  and `modelConfirmed: false`; preparation alone does not prove execution.
  For review inputs and `decision prepare|apply --delegated`, pass
  `--input-json` with one literal JSON argument to avoid writing a scratch
  input file. It cannot be combined with `--input-file`. In Bash and
  PowerShell 7.3+ with native argument preservation, put the single-quoted
  JSON object last. To represent an ASCII apostrophe, use `'\''` in Bash or
  `''` in PowerShell. In PowerShell, ordinary Unicode is allowed within JSON
  strings, but command syntax outside the payload must be ASCII. Use JSON
  escapes such as `\u2019` and `\u2028` for smart quotes and line separators.
  The hook checks command text, not the running shell's argument-passing
  mode. Use a preserving launcher such as direct Node in Standard mode (or
  Windows mode for `node.exe`). ASCII JSON escapes do not fix native
  argument quoting: in Windows PowerShell 5.1, Legacy mode, or through a
  `.cmd` shim, use `--input-file` or supported stdin.
  With no fallback, omit `fallbackReason` and `fallbackCategory`. When
  `fallbackUsed` is true, supply a nonempty, safe `fallbackReason`.
  If the attempt recorded a runtime rejection, `fallbackCategory` is
  required and must exactly match its recorded `model-unavailable` or
  `effort-unavailable` value, including after recovery. Use the hook's retry
  instruction or the `sdlc resume` next action for the same attempt; do not
  substitute `runtime-fallback`. Other supported categories are
  `invalid-config` and `runtime-fallback`.
  Finalization verifies the current artifact snapshot set still matches the
  prepared attempt and records the structured verdict (clearing pending
  delegated decisions on `ChangesRequired` or `Blocked`).
- `doc-review status`: `{workItemId,sessionId?}`. Reports active session
  startup configuration, latest authoritative `doc-review` records per role and
  `final-3doc`, and any open `prepared` attempts.
- `decision prepare --delegated` / `decision apply --delegated`: prepares and
  applies delegated `approval` transitions strictly for `requirements -> test-design`,
  `test-design -> technical-design`, and `technical-design -> coding`, binding
  `delegatedDocReview` provenance to observed full passes (including both
  `per-doc` and `final-3doc` for `technical-design -> coding`). An unobserved
  historical pass can support compatible audit replay, not a new transition.
  This never credits
  candidate Review or grants push, PR, deployment, or merge permission.
- `worktree list`: shows every unattended reservation in the current repository
  clone with its branch, worktree path, work item, Copilot home, `state`,
  `releasable` and `nextStep`. For work in this home, `sessionId` names the
  latest unattended session; pass it to `status --session` to get the next action
  for that mode. States are `active`, `completed`,
  `worktree-removed`, `worktree-recreated`, `owner-missing` (its Copilot home or
  work item no longer exists) and `reservation-missing` (this home expects a
  reservation that the repository no longer has).
- `worktree release`: `{branch,abandon?}` frees the branch and worktree of any
  reservation that is not `active`. The same work item can then resume and
  reserve them again. `abandon: true` also unbinds the unfinished work item from
  that branch in this Copilot home, so a different task can use it. It is
  refused in unattended mode. Neither form deletes a branch, commit, file or
  work-item record.
- `candidate-review prepare`: `{workItemId,sessionId,reviewer:{agentType,rationale},parentSessionModel?}`.
  After the automatic cycle's full local checkpoint passes, returns the
  frozen candidate identity, source revisions, comparison bases,
  specification snapshots, and a dispatch plan for an independent code
  reviewer. Review changed code and tests across each pinned member comparison,
  including earlier commits and effective working changes, plus the unchanged
  behavior in their blast radius. Do not review unrelated code. If the
  intended/default target or its unique local merge-base is unavailable, report the blocker;
  do not substitute the previous commit. For a local-only repository,
  configure the known `defaultBranch` as a full ref. Do not dispatch the
  specification reviewer merely because it is available.
- Both review prepare commands distinguish the artifact scope from the breadth
  of the next review (`passKind: "full" | "focused"`). For candidate code, the
  compatible `"full"` value means impacted-scope review, not repository-wide
  review. Use the complete emitted
  `dispatchPlan.prompt`, which binds the attempt ID, pass kind, exact scope
  and structured data references. The header alone or a prompt with added
  instructions does not match. Review the content-addressed specification
  snapshots in the request, not mutable source paths. The candidate Test Plan
  snapshot contains the Markdown or JSON definition checked against the
  cycle. After findings, the prompt limits review to the
  latest actionable findings, their fixes, applicable regressions and directly
  affected behavior, with the specifications as context.
  A clean focused pass permits a fresh independent review on the same frozen
  inputs: complete document scope for specification review, impacted scope for
  candidate code. Focus does not qualify for phase advancement or candidate
  Review. Changed inputs invalidate that confirmation. If confirmation finds
  new issues, repeat the focused loop.
- The candidate request also lists `specificationChanges`: every Requirements,
  Test Plan or Technical Design document whose content differs from the version
  approved for Coding, with both snapshots. The reviewer must report removed or
  weakened requirements, unexplained changes and new contradictions. Recorded
  test results do not count as a change. Until each changed document and then all
  three together have an observed full `doc-review` pass on their current
  content, `candidate-review prepare` returns `EVIDENCE` and names the missing
  review.
- Correcting a specification is a valid way to resolve a candidate finding. It
  needs those document reviews and a new validation cycle afterwards. Registering unchanged documents again does
  not resolve anything.
- Reviewers return at most 64 findings and 16 KiB in total. The framework removes
  credential-like text from retained findings (`[redacted]`), shortens entries
  over 4 KiB (`[truncated]`) and records how many it had to omit. When any detail
  is missing, the next focused review covers the complete original scope, so a
  shortened list cannot hide a finding.
- `candidate-review finalize` uses the same fields and exact-prompt contract
  as document review. The independent reviewer returns `findings` as an array
  of actionable strings, one per counted blocking finding (empty on `Passed`).
  `candidate-review status` shows the current attempt and observed verdict.
  `ChangesRequired` requires a new validated candidate before another pass.
  An exact observed impacted-scope pass completes automatic candidate Review
  without a user receipt and grants no external authority. Interactive Review uses the
  existing user-confirmed `review-result` instead.

The comparison base comes from the repository policy `defaultBranch` or from a
default branch that a trusted hosting-service adapter has verified; the framework
does not guess `main` or rely on the cached remote HEAD.
A local-only repository remains usable with an explicit base-branch policy
or scoped user workflow override.

### Decisions and receipts

The installed `userPromptSubmitted` and supported `ask_user` post-tool adapter
capture metadata and hashes of actual input. They do not store the conversation.
Use `receipt latest` to retrieve this session's latest captured receipt ID.
`receipt capture` retains direct, uncredited capture metadata:
`{sessionId,source,input,timestamp?}` with source `userPromptSubmitted` or
`ask_user`. It is **not** permission for an agent to manufacture a user message.
The managed evaluator denies credit to agent-authored receipt-capture shell
commands, while the public advisory hook falls through without vetoing the
tool. Only supported input hooks persist managed capture provenance; a caller's
source label or timestamp cannot supply it. Input captured during a known
uncredited shell invocation remains uncredited until its matching supported host
completion. A known public callback dispatch cannot retire capture guards by
supplying matching request fields. Missing or ambiguous callbacks retain that
provenance gap. Receipts without provenance remain
usable for exact replay of existing decisions, not new authority. Initialization requires a captured
request in the current session (latest by default, or explicit `receiptId`).
Free-form `evidence:"approved"`, document approval labels, arbitrary transcript
imports and mismatched input are rejected.

`decision prepare` takes `{workItemId,sessionId,kind,effect,id?}` and returns a
stable ID. Approvals retain immutable snapshots of all artifacts due at the
transition. Prepare before asking the user. `decision apply` takes:

```json
{
  "workItemId":"wi-example",
  "sessionId":"session-1",
  "decisionId":"decision-ID-returned-by-prepare",
  "receiptId":"receipt-ID-captured-by-hook",
  "input":"The complete actual user response, matching its captured hash"
}
```

An unsolicited explicit non-phase decision may instead supply `kind` and
`effect`; its ID is deterministically derived from the receipt/work/scope.
Reapplying an identical event is a no-op; conflicting ID reuse is rejected.
An event is durable **before** its checkpoint projection permits dependent work.
One reply can combine stage completion and next environment authority.

| Kind | Required effect |
| --- | --- |
| `approval` | `transition:{from,to}` for the next adjacent phase |
| `override` | `rules:[rule-ID]`, `reason`; optional explicit `transition` |
| `stage-completion` | Cycle binding below and `completedStage`: `local`, `review`, `DEV`, or `STAGING`; environment completion also identifies the current deploymentId |
| `out-of-scope-execution` | `itemId` |
| `out-of-scope-documentation` | `itemId` independently of execution |
| `scope-inclusion` | `itemId`; only this changes the scope classification |
| `permission` | `grant`: push, merge, auto-merge, policy-bypass, prod-execution, artifact-location; push additionally binds target, remoteUrlDigest, sourceRef, targetRef, optional sourceRevision, and explicit force/delete booleans |
| `pr-publication` | repositoryId, sourceRef, targetRef, draft boolean |
| `review-result` | Cycle binding, status (`Passed`, `ChangesRequired`, or `Blocked`), `/review` evidence reference, summary, blocking findings; `Passed` also records `completedStage:review` |
| `dev-authorization` | Cycle binding, target; Review must be current and completed; the same captured response may apply both `review-result` and DEV authorization |
| `staging-promotion` | Cycle binding, target; optional completedStage `DEV` with the current DEV deploymentId |
| `staging-result` | Cycle binding, target, deploymentId, artifactId, `testIds`, outcome (NotRun/Passed/Failed), actual owner, host/location, and evidenceRef; this records test evidence, not STAGING completion |
| `revocation` | `revokes:[event-ID]` |
| `work-completion` | lifecycleStatus: active, paused or completed |

Cycle binding means `cycleId`, `candidateDigest`, `testSpecDigest`, `configDigest`.
Use the values in the current cycle; source/config/spec changes invalidate old
candidate-specific consent. In unattended mode, the same launch prompt can grant a
push or `dev-authorization` again for a fixed and reviewed candidate, if nothing
else in the effect changes. Every effect may include `scope` with repositoryIds,
paths, actions, itemId, operationId, environment, target, owner, or host. Scope values must
match exactly. Default lifetime is the identified work item; explicit
`lifetime:{kind:"cycle",cycleId}`, `{kind:"until",expiresAt}` or `{kind:"once"}`
narrows it. Once-only grants reserve a single operation ID under the work lock.
Revocation stops new grants, not an already dispatched remote effect.
Legacy schema-version-1 push permissions remain readable during load and audit
replay, but are insufficient for new publication until a destination-bound
permission is captured.

### Local validation and environment records

`cycle start` takes `{workItemId,cause,configDigest?,sessionId?}` and derives every in-scope
test from the canonical Test Plan. `configDigest` identifies the configuration
under test. Without it, the framework uses the digest of its own effective
configuration for each member repository. `test run` needs a SHA-256 digest or the
default. An optional `tests` array is accepted only
when it exactly matches the complete canonical definitions; callers cannot omit
or redefine required tests. Each required test has this execution shape:

```json
{"id":"T-01","environment":"local","level":"unit","checkpoint":"pre-review","mode":"automated",
 "owner":"agent","location":"local","implementation":"test/unit.mjs",
 "expected":"All required assertions pass"}
```

Use environment `local`, `DEV` or `STAGING`; mode `automated`, `semi-automated` or
`manual`; checkpoint is `pre-review`, `review`, `post-review`, `DEV`, or `STAGING`.
Only the complete `pre-review` set gates `/review`. STAGING owner/location must
match the configured execution contract or an exact current-cycle
`staging-execution-contract` fallback. Test IDs must
exist in the canonical Test Plan. The candidate uses actual member revisions and effective Git file identities:
index blob IDs overlaid by dirty/untracked blob IDs and modes, excluding
registered documents and workflow metadata. Staging unchanged content does not
change the candidate. The test-spec digest preserves canonical definitions and specification-bearing
Markdown procedures/assertions while excluding only named mutable
status/activity/evidence metadata. The same candidate/spec/config does not reset a cycle.
Changed source/test/config creates a new unit-first cycle; no network work occurs.
It also invalidates prior candidate Review.

Larger complete plans use a referenced cycle rather than embedding every
definition/result in active records. Immutable catalogs, copy-on-write outcome
pages and retained evidence are stored below the selected work item's
`validation/objects` directory. The 100-case inline, 256-KiB active-record,
16-KiB checkpoint and 4-MiB object limits are unchanged. Missing, corrupt,
misbound or incomplete referenced content is an evidence gap, never an empty
test list or a passing aggregate. Historical execution source identity remains
distinct from the cycle's current source selection.

#### Run planned local tests

```sh
sdlc test run --work-item wi-example
```

`test run` runs planned local tests in the current validation cycle and records
what happened. It takes no result from its caller. The commands come from the
`Command` column of the registered Test Plan:

| ID | Level | Checkpoint | Mode | Owner | Location | Implementation | Command |
| --- | --- | --- | --- | --- | --- | --- | --- |
| T-01 | unit | pre-review | automated | agent | local | test/csv.test.mjs | `node --test test/csv.test.mjs` |

- **Selection.** By default it runs the `pre-review` tests that have not passed
  in this cycle. `--test ID` selects exact tests, including `post-review` tests,
  and runs them again if needed. It runs only automated tests at Location `local`
  that the agent owns.
- **Order.** Unit tests come first. Other `pre-review` tests wait until all unit
  tests have passed. Tests with the same command share one run.
- **Execution.** The command runs in `/bin/sh`, or in `cmd.exe` on Windows, from
  the root of the repository that holds the Test Plan. Exit code 0 is `Passed`.
  Any other exit code is `Failed`, and so is a test stopped by the time limit.
  Write `|` as `\|` in the table.
- **Frozen candidate.** The run is refused with `STALE` if the candidate or the
  Test Plan changed since `cycle start`. If a test changes files of the
  candidate, its result is not recorded. Let tests write to paths that Git
  ignores.
- **Runtime tests.** A `post-review` test at Level `runtime` needs
  `--test ID --artifact PATH` in unattended mode. PATH is the file under test,
  relative to the repository root. Its SHA-256 is recorded and must be the same
  after the run.

It returns `runs` with the exit code, the duration and the end of the output, with
values that look like secrets removed, and `remaining` with the reason for each test that
did not run. The CLI exits with 0 if every selected test passed, 1 if one failed,
2 if some did not run, and 4 if the run was refused or interrupted. An
interrupted run records nothing for the test that was running.

A pass proves that the command exited with 0 on this candidate, not that the test
is a good one. Reviewers check that.

#### Record other test evidence

`evidence test` takes `{workItemId,cycleId,testId,status}` plus conclusive-result
fields `evidenceRef,expectedMet,owner,host`; optional
`artifactId,deploymentId,runId,activity`. DEV evidence requires the current
successful deployment ID/artifact and DEV authority.
STAGING evidence from an agent/provider/external prepared operation supplies
its terminal `operationId`. Receipt-reported evidence supplies `eventId` of the
matching `staging-result`; both paths require exact deployment, artifact,
owner, and host identity.
Evidence persists first, then visible plan statuses synchronize. A synchronization
failure keeps pending state for recovery instead of erasing the result.
A latest deployment-bound STAGING failure is displayed as `Failed` immediately and
supersedes an earlier pass; evidence for a superseded deployment is not current.

`evidence tests` takes `{workItemId,cycleId,results:[...]}`; each row has the
same individual fields and admission checks as `evidence test`. Duplicate IDs,
incomplete outcomes and changed source/specification reject the transaction.
Batching does not waive unit-first, owner/location, causal or deployment checks.
Every unexecuted required row remains `NotRun`.

`evidence retain` takes `{workItemId,evidenceRef}` with a local `file:` reference
and returns a checked `validation-evidence:<sha256>:<bytes>` reference. Retained
content is bounded and sanitized. Retention proves availability/integrity, not
that a test ran or passed; sanitization that removes required proof cannot
satisfy admission. The ordinary CLI does not fetch remote evidence.

`evidence show` takes `{workItemId,cycleId,testId}` and returns the exact test's
current reduced status and retained observation history. Archived cycles are
explicitly historical and their results do not grant current readiness or
authority. Resets remain durable barriers; a late pre-reset result cannot
restore an earlier passing selection.

For trusted in-process external execution, `claimOperationDispatch` is exported
by `ai-sdlc-framework/operations`. It atomically validates and claims the exact
prepared invocation, unique host-call binding and current authority before the
host performs the effect. This is not an online CLI subcommand or permission
grant. An already claimed or uncertain operation must be reconciled rather than
redispatched.

### Candidate Review through Copilot CLI `/review`

Candidate Review execution is not an `sdlc` subcommand or an installed framework
review skill. After required local tests pass, the framework presents GitHub
Copilot CLI's built-in interactive `/review` command as the next action. The user
invokes `/review`; the framework consumes the built-in code review agent's result.
Deterministic `sdlc check` findings remain complementary structural evidence.

The normalized result is applied as a receipt-bound `review-result` decision:

```json
{
  "workItemId":"wi-example",
  "sessionId":"session-1",
  "receiptId":"receipt-user-confirmation",
  "input":"The complete captured user confirmation of the review result",
  "kind":"review-result",
  "effect":{
    "cycleId":"cycle-current",
    "candidateDigest":"candidate-sha256",
    "testSpecDigest":"test-spec-sha256",
    "configDigest":"configuration-revision",
    "status":"Passed",
    "evidenceRef":"copilot-cli:/review/session-reference",
    "summary":"No blocking findings",
    "blockingFindings":[],
    "completedStage":"review"
  }
}
```

The effect is submitted through `decision apply` with the captured complete user
input and receipt. Status is `Passed`, `ChangesRequired`, or `Blocked`. Evidence
is accepted only for the current candidate, test specification, and
configuration after local tests pass. A blocking result returns work to Coding
and cannot become `Passed` on the unchanged cycle without an explicit scoped
override. Any subsequent
implementation/test/configuration change starts a new cycle and invalidates the
Review. An unchanged candidate reuses its current Review.

The passing receipt-bound result is the explicit Review-completion confirmation.
The same user response may authorize the implementation push, PR
publication/update, or DEV action. An explicitly authorized `earlyDraft` action
can precede candidate Review only when its actual source-vs-target Git diff
contains registered documents/framework manifest files and no implementation
content.
The Review event projects the canonical built-in `/review` checkpoint; other
Review/post-Review tests keep independent evidence and block completion when
pending or failed.

`evidence artifact` takes `{workItemId,cycleId,artifactId,environment,sourceDigest,
configDigest,buildRunId,name,artifactType,evidenceRef,status:"succeeded"}` plus
the verified repository, producer, and content identities. Content requires
either `artifactSha256` or a provider-proven `artifactImmutableVersion` with
`artifactRetrievalContext`; a mutable locator alone is insufficient.
Provider metadata must establish that the artifact is actually available and
matches the selected candidate, checkout, hosted repository, full commit,
configuration, and the complete producing execution (including connection,
scope, run, and attempt) in its proven result.
Historical producer records without that attempt proof remain readable but
cannot make an artifact current. Artifact discovery is observation, not consent.
`handoff staging` returns actual deployment/candidate/test details plus the
effective STAGING owner/location and owner-specific execution guidance.

### Exact external operations

The agent, not the local CLI, invokes authorized providers:

Hosted configuration changes are external actions even though local framework
configuration edits remain local. Hosted changes need a prepared intended
target/version and verified causal result; a status label and evidence string
alone cannot complete them. New hosted execution and environment-test results
also require complete verified execution identity.

1. `op prepare`: `{workItemId,sessionId,operationId?,action,request,
   correlationKey,intent}`. Request is exact `{toolName,toolArgs,cwd}`.
2. `op mark-dispatching --operation ID` **before** the provider call.
3. The evaluator binds one matching managed call. A second call cannot consume
   it. A user-directed call can still execute without this binding, but remains
   unmanaged and cannot reuse the prepared operation as evidence.
4. `op record`: `{workItemId,operationId,status,handle?,evidenceRef?,target?,
   requestFingerprint?,expectedMet?,providerStatus?}`.
5. `op reconcile` uses the same result shape after a **read-only** provider query.

Operation IDs share the work-item record namespace. Preparation rejects
`ID_CONFLICT` when an explicit ID belongs to another active or archived record,
including a conflict, cycle or approval event; no ledger evidence is replaced.
An existing operation ID is reusable only for the same exact request and action.

A trusted host that propagates a unique call ID imports `prepareOperation`
from `ai-sdlc-framework/operations` and passes its documented adapter
contract and call ID as the third, in-process argument. The prepared record
keeps a binding digest; the verified result must prove the same call ID.
Neither `op prepare` JSON nor a hook payload can supply trusted host-call
proof. Without it, a provider-proven request link is needed for a conclusive
external result; a matching status or transcript remains uncertain.

`op show --operation ID` retrieves the exact recovery metadata without dispatch.
An `uncertain-retry` override may authorize a distinct replacement operation ID
while the earlier operation remains visibly uncertain. It never erases that risk.
The unresolved-operation check compares normalized outcomes, including omitted
and explicit defaults. Older records use only their stored identity facts;
abbreviated or ambiguous revision identities cannot prove a different effect.
An explicitly local configuration edit remains distinct from a hosted change.

States: prepared → dispatching → submitted/running → succeeded/failed/cancelled.
Missing handles, post-dispatch failures and lost responses are uncertain, never
safe automatic retries. `not-started` needs a prepared operation, evidence and
`dispatchAttempted:false`; a provider-backed non-dispatch result also needs
the exact supported host call ID from preparation, not merely the framework
operation ID. Terminal outcomes need exact target/fingerprint and
supporting evidence. Provider failure needs `providerStatus`; a failed tool call
alone does not prove failure of the remote effect.

Copilot hook payloads currently lack an attempt identifier for distinguishing
delayed callbacks from identical retries. The post-tool hook therefore does not
auto-attach returned run IDs to managed operations; it marks the dispatch
uncertain and requires explicit provider-read reconciliation through
`op reconcile`/`op record`.

Action fields include class, repositoryId, environment, target, configDigest,
stages, monitorCapability, artifactId, testId, owner/host, sourceRef/targetRef/draft,
PR source/target revisions, policyVersion, prRecordId, outOfScope/itemId,
implicitEnvironments, externalPermission, preservesChanges, remoteUrlDigest,
force and delete. Supported classes
are listed in `src/policy.mjs`. The strict evaluator marks unknown executable
forms as unsupported.
The public hook marks them unmanaged internally and leaves execution to normal
Copilot and host permissions without a framework veto.
Normal implementation publication and remote environment operations in any
phase additionally require current passing pre-Review evidence and an active,
unrevoked/unexpired Review result. The narrow early-draft exception is explicit.
For `git push`, action identity includes the actual remote, push-URL digest,
bound source branch/revision, destination branch, and force/delete flags.
Force/delete require separate scoped overrides.
The supported managed push has exactly one configured remote, one resolved push
URL and one explicit full branch refspec
`refs/heads/source:refs/heads/destination`; implicit Git destination mapping,
multiple destinations or tag/other namespaces are unsupported for managed use.
Those forms are unsupported for managed publication credit; explicit user
execution still falls through and must be reported as unmanaged.
An `earlyDraft:true` push/PR action also requires `draft:true`, full immutable
source/target commit IDs, and the exact document-only paths; preparation and the
gate re-derive the Git diff from those commits rather than substituting a
same-named local branch.
For an early-draft push, the local tracking branch never proves the target
revision on its own. A current trusted observation of the **push URL** must
verify the intended `{branchRef,revision}` pair within 60 seconds; otherwise
use the normal reviewed-candidate path. A cached branch from fetch URL A
cannot justify a document-only shortcut to URL B even if both remotes now
appear to have the same URL.
For an early-draft PR, that proof instead belongs to the exact approved
repository hosting the PR. A source fork's push URL cannot prove the hosted
target branch's commit.

### PR records

Trusted integrations can import `readArchivedPrFacts` from
`ai-sdlc-framework/pr` with `{workItemId,factsId,sha256?}`. Supplying the
SHA-256 of the original serialized bytes reads that exact immutable fact
version. Omitting it reads the first archived compatibility snapshot, never
the active facts. The result includes exact bytes, parsed facts and
`historicalOnly:true`; retrieving history grants no current readiness.

The installed CLI has no provider verifiers, so `pr prepare`, `pr adopt`,
`pr create-result` and `pr update` need a [trusted host](#identity-artifacts-and-recovery).
Without one, use `pr runtime-report` and `pr description-prepare`, which work
offline. The agent then pushes and opens the PR with its own authorized Git and
provider tools, and the framework does not track that PR.

- `pr prepare`: provider, connection, repositoryId, sourceRef, targetRef,
  sourceRevision, targetRevision, remoteSourceRevision, draft, and `matches`
  containing actual provider search facts (empty if no appropriate PR exists).
  The hosted destination can be the selected fetch URL or its independently
  verified push URL; consent and the prepared action must name that same
  URL. For a first PR from a fork, both hosted target and source URLs need
  independent trusted observations, not an already existing PR.
  Reuses one appropriate match, blocks ambiguity, and returns publication intent.
  Publication decisions retain their normal scope/lifetime semantics; once-only
  authority cannot be reused by a second PR operation.
  For an early document-only draft, pass `earlyDraft: true` and its exact
  `paths` to both PR and operation preparation.
- `pr description-prepare`: `{workItemId,repositoryId,sourceRevision,class,body,
  descriptionVersion?,runtimeReportId?,draft?,removeRuntimeSection?}` renders
  a transient description and its exact publication binding. For a normal automatic draft, pass
  `runtimeReportId: runtimeReport.id` from `pr runtime-report`. Pass the same
  original `body`, `descriptionVersion` (updates only), and `runtimeReportId`
  as the `description` object to `pr prepare`. The runtime report is rendered
  first; an update replaces only the owned runtime and Requirements Coverage
  sections and binds the provider's original body digest and version.
  The report must bind the current qualifying candidate Review.
  If the report or that Review is superseded before dispatch, regenerate the report and description
  from the current report and obtain authority for the new exact body.
  For a draft that does not require a new runtime report, pass `draft: true`
  and omit `runtimeReportId`. Outstanding cleanup is disclosed even after
  opt-out, with a digest of all current obligations. This grants no
  runtime or Review credit. If cleanup changes, regenerate the description
  and obtain authority for its new body. A draft update replaces the old
  disclosure or removes it once no cleanup remains.
  After separate provider-side promotion, a description update with
  `draft: false` preserves the existing runtime section byte-for-byte, or
  removes it when `removeRuntimeSection: true` is passed to both description
  preparation and `pr prepare`'s `description`. Supply the original provider
  body and version either way. Neither option credits a runtime report, and
  these description updates cannot promote a draft.
- `pr create-result`: `{workItemId,pr,intentId,operationId}` after a recorded
  create. Equal branch names in a fork require the exact prepared intent,
  causally proven operation, and separately verified current source/hosted
  repositories; an unverified legacy PR record cannot supply that proof.
- `pr adopt`: `{workItemId,pr}` observes an existing PR without fabricating authority.
- PR object: provider, connection, repositoryId, sourceRef, targetRef,
  sourceRevision, targetRevision, draft, prId, url, state, evidenceRef; optional
  autoMerge, scope, mergeRevision. State is active/merged/closed.
- `pr update`: `{workItemId,prRecordId,policyVersion,sourceRevision,targetRevision,
  requiredChecks,checks,providerEvidenceRef,reviewsSatisfied?,merged?,
  mergeContext?,runMonitorRefs?}`. Each pipeline-backed check identifies id, status
  (succeeded/failed/pending/cancelled/missing), sourceRevision/targetRevision or
  mergeRevision, evidenceRef, the complete normalized execution `identity`, and
  its derived runKey. Supplied monitor references are accepted only when they
  resolve to that exact verified monitor; stored references are derived from the
  exact immutable association for that check, not merely another check sharing
  the same run. A mergeContext
  supplies sourceRevision, targetRevision, mergeRevision and provider evidenceRef.
- `pr runtime-report`: supply `{repositoryId,attempt:{status,reason?},cleanup:{status,reason?,settles?,resolves?}}`
  on stdin for the bound work item. After current qualifying candidate Review and
  **before** setup can create resources, use `attempt.status: "Preparing"` and
  `cleanup.status: "Unverified"` with safe reasons identifying the scenario
  and teardown plan. This durably opens a new cleanup obligation, not a
  publishable outcome. To recover after interruption, supply `{repositoryId}`
  only to read the stored `runtimeReport` and any `unresolvedCleanupReportId`.
  After the attempt and teardown, record `Completed`, `Failed` or `Blocked`;
  cleanup status is `Passed`, `Failed`, `NotNeeded` or `Unverified`.
  Set `cleanup.settles` to the latest `Preparing` report ID when reporting
  that attempt's outcome. This settles only that preparation: a successful
  retry still discloses earlier failed or unverified cleanup. Do not supply
  `settles` and `resolves` together. A pending preparation cannot be replaced
  by another preparation or by a report that omits its settlement. The owner
  may instead verify all cleanup through the cleanup-only recovery below.
  If the preparation's source, validation cycle or qualifying Review is no
  longer current, linked settlement records cleanup for the original source
  and cycle only. It cannot qualify the draft for the new candidate.
  A linked pass requires independently observed execution beginning after that
  preparation. Report refreshes and cleanup-only recovery retain the applicable
  boundary; they cannot reuse an earlier pass to settle a retry.
  `Failed` or `Blocked` attempts and `Failed` or `Unverified` cleanup require a
  concrete, safe, single-line reason (at most 300 UTF-8 bytes). Caller
  observations describe missing or failed testing; only admitted evidence
  for the committed candidate, from after its current independent Review,
  establishes a test pass. Returns `section`, `sourceRevision`, `testingStatus`,
  `cleanupStatus`, `runtimeReady` (runtime and cleanup criteria only), and
  `runtimeReport` for subsequent sign-off. A report without a qualifying
  candidate Review is diagnostic only and cannot be used for draft publication.
  Include the section prominently in the authorized draft description for the
  matching source revision even if runtime evidence or cleanup is incomplete.
  `cleanupStatus` describes the publishing member. The section discloses
  unresolved cleanup in other members separately; that also makes
  `runtimeReady` false. If outstanding cleanup changes before publication,
  refresh the report and obtain authorization for the updated description.
  The offline helper replaces the repository's current local report and
  retains superseded reports as history. When it returns an
  `unresolvedCleanupReportId`, a later `NotNeeded` or unrelated `Passed` does
  not clear it, even for a new candidate. Only after verifying removal of
  **all** outstanding test-owned resources, report `cleanup.status: "Passed"`
  in the originating member with `cleanup.resolves` set to the returned
  `unresolvedCleanupReportId`. For cleanup-only recovery, omit `attempt`.
  This records the originating member's attestation even after a candidate
  change or opt-out, but grants no runtime or Review credit and is not a
  publishable outcome. A stale ID is rejected. An outcome retry on
  unchanged inputs returns the same report ID; refreshing only the disclosure of
  other members does not replace a local unresolved cleanup reference.
  Cleanup is a test-owner attestation, not independent verification by the
  CLI. The helper does not run teardown, write remotely, or grant publication,
  push, update, promotion, merge or deployment authority.
- `pr evaluate`: `{workItemId,environment?,purpose?,repositoryId?,
  localRepositoryPath?,remoteRepositoryURL?,prRecordId?,prId?,sourceRevision?,
  targetRevision?,policyVersion?,policy?,requireArtifact?,artifactId?,
  runtimeReport?}`. For deployment readiness, supply `environment`.
  When `requireArtifact` is true, the actual local checkout path and hosted URL
  must match the artifact currently selected for that environment; leaving
  either out, using a superseded selection, or using an invalidated cycle
  cannot grant readiness. PROD checks the current STAGING-selected artifact;
  it does not create a separate PROD selection or grant deployment authority.
  The CLI rechecks the checkout revision and selected Git fetch URL, reporting
  stale evidence rather than accepting an artifact from an earlier HEAD or URL.
  Policy contains required/validation/reviews/merge booleans. PROD always requires
  current successful PR validation; DEV/STAGING apply configured prerequisites.
  Provider `reviews` are separate from framework candidate Review via `/review`.
  Facts older than one minute require a fresh provider read before dependent work.
- For ready-to-merge sign-off, use `pr evaluate` with `purpose: "sign-off"` and
  omit `environment` and `requireArtifact`. Supply `prRecordId` (the local
  observation record ID) and `prId` (the observation's hosted `pullRequestRef`).
  Pass the matching `repositoryId`, `localRepositoryPath` and
  `remoteRepositoryURL`, plus the observed `sourceRevision`, `targetRevision`
  and `policyVersion`. This checks provider validation without requiring a
  merge or deployable artifact. Automatic sign-off also requires
  the exact current locally validated and independently reviewed candidate,
  plus passing actual runtime cases and the current `runtimeReport` from
  `pr runtime-report`. This binds the attempt and the test owner's observed
  cleanup status to the PR source, validation cycle, qualifying candidate Review,
  and passing runtime evidence. Outstanding cleanup in any member blocks
  sign-off. A current post-Review failed or blocked attempt does not prevent
  authorized draft publication. Set Test Plan Level to `runtime`; an
  authorized local runtime uses `post-review`, while DEV/STAGING retains
  deployment-bound evidence and environment authorization. For local runtime
  evidence use [`test run`](#run-planned-local-tests) with `--artifact`, or a
  trusted execution import that binds the verified artifact SHA-256, runtime
  instance and target. Missing or failed
  evidence gives an explicit gap, not permission to merge.

Readiness is not authority to publish, merge or deploy, and CI success is not an
artifact. PR validation itself has no circular prior-validation prerequisite.

### Pipeline monitoring (offline scheduler ledger)

`monitor attach` takes the normalized execution `identity`, origin
(`framework`/`user-reported`), schedulerAvailable/readAvailable booleans, optional
workItemId/cycleId/candidateDigest/environment, and reportingReceiptId for reports.
Identity contains provider, connection, scopeRef, optional definitionRef,
executionRef, and optional attemptRef.
For a PR check, also provide prRecordId, checkId, sourceRevision, and targetRevision;
these bind readiness to the actual PR/candidate rather than an unrelated run.
`associationEvidenceRef` identifies the provider evidence for that relationship.
No queue operation is performed.
Capability values must be literal JSON booleans; truthy strings are rejected.

- `associate`: `{runKey,workItemId,prRecordId,checkId,sourceRevision,
  targetRevision,evidenceRef}`. Creates an immutable, conflict-checked PR/check
  association for a run that was attached earlier without that context. It never
  rewrites the monitor's original trigger origin.
- `refresh-capabilities`: `{runKey,schedulerAvailable,readAvailable,evidenceRef}`.
  Explicitly refreshes verified scheduler/read availability, invalidates stale
  worker ownership, and returns a nonterminal run to pending or blocked state.
  Reattaching a run does not silently upgrade capabilities.
- `claim`: `{runKey,workerId,replaceInterrupted?}` → claimGeneration.
- `begin-poll`: `{runKey,workerId,claimGeneration}`. Immediate first poll, at most
  one in flight. A real non-null claimed worker and available scheduler/read
  capabilities are required. Subsequent due times are anchored to the record's
  `pollIntervalSeconds`: 300 seconds for new monitors, unchanged for existing
  records. Slow reads advance to the first future slot without catch-up bursts.
- `observe`: claim fields plus the complete execution identity and
  status/evidenceRef or error.
  Status: queued/running/waiting-approval/succeeded/failed/cancelled.
- `link`: `{runKey,adapterId,observation,evidenceRef}`. The registered provider
  adapter derives identity and the canonical URL from provider-native
  observation data. Every normalized identity field must match the monitor.
  Accessibility alone never verifies a link.
- `notice`: `{runKey,deliveredRef?,noticeGeneration?}`. Render the
  origin-aware notice. Delivery acknowledgement must include the generation
  that was actually shown, so an older running notice cannot acknowledge an
  unseen terminal notice.
  If inline acknowledgment would exceed the 4096-byte monitor-record limit,
  delivery is stored in an immutable receipt bound to that exact run identity
  and notice generation. Public monitor reads include the verified receipt;
  raw monitor JSON alone is not the complete delivery view in this case.
- `interrupt`: `{runKey,reason}`. Disclose stopped host/access; replace claims
  explicitly rather than letting old callbacks mutate the new worker's state.
- `due`: read-only due-run list, with detectable gaps.
- `prune`: `{runKey}` archives a terminal monitor only after its completion notice
  was delivered; active or uncertain monitoring is retained.
  Archival checks durable consumers without requiring unrelated retired
  worktrees to remain on disk or on their former branches. Relevant unresolved
  dependencies, missing records and recovery gaps still prevent archival.

See [Provider adapter extension guide](../integrations/provider-adapters.md) for the normalized
identity contract, the built-in Azure DevOps observation shape, and requirements
for adding another provider.

Use a recurring task in the actual agent host and its configured authorized
provider tools. This CLI neither starts a timer nor inherits MCP access. A
missing scheduler/read capability is blocked, never labeled active. Link errors
do not stop available API status polling. Terminal notification remains durable.

### Configuration and conflicts

Optional `.sdlc/config.json`:

```json
{
  "schemaVersion":1,
  "defaultBranch":"refs/heads/resolved-default",
  "commands":[
    {"command":"npm test","action":{"class":"test","environment":"local",
      "testId":"T-01","owner":"agent","host":"local"}}
  ],
  "environments":{
    "DEV":{"target":"resolved-dev-target","configDigest":"resolved-config-revision",
      "allowedStages":["pre-production"],"pr":{"required":false,"validation":false}},
    "STAGING":{"target":"resolved-staging-target",
      "configDigest":"resolved-config-revision",
      "allowedStages":["staging-deploy"],
      "execution":{"owner":"user","locations":["secured-runner"]}}
  },
  "environmentMappings":[
    {"provider":"ci-provider","pipeline":"application-delivery",
      "label":"pre-production","environment":"DEV",
      "target":"resolved-dev-target",
      "configDigest":"resolved-config-revision"}
  ],
  "toolAdapters":[
    {"toolName":"provider_exact_read_tool","match":{"action":"get"},
      "action":{"class":"read"}}
  ]
}
```

Commands match the **entire** command string, not a prefix. Tool adapters match
the exact tool and declared selector fields. Configure them from verified provider
schemas, not guessed tool names. Never label a DEV contact as local/read or omit
implicit deployment stages. Deployment-capable actions must identify exactly one
canonical DEV/STAGING/PROD environment. Provider-specific labels require an
exact repository/provider/pipeline/target/configuration mapping; unresolved or
conflicting labels remain unmanaged. Pipeline stages are separately checked
against the resolved environment's `allowedStages`. Compatible local
instructions take precedence; the agent surfaces semantic conflicts.
STAGING execution owner is `user`, `agent`, `provider`, or `external-system`;
locations are nonempty provider-defined identifiers. Missing policy is
unresolved. A different owner/location requires an updated contract or an exact
cycle-scoped `staging-execution-contract` override.

`conflict add`: `{workItemId,id?,reason,scope?,references}` referencing both
opposing rules. `conflict resolve`: `{workItemId,conflictId,eventId}` for the exact
scoped override, or `correctionRef` for a verifiable actual configuration correction.
Correction references use `repository:path@sha256:<current-content-digest>`.
Unrelated operations may proceed; an override of one rule does not waive others.

### Audit and conformance

`audit format` with optional eventIds emits complete SDLC-Work-Item, SDLC-Event
(base64url canonical sanitized event) and SDLC-Applied trailers. Commit through
the agent's authorized Git tool with a meaningful subject/body.
`audit record` verifies a full reachable commit ID and exact trailers.
`audit replay` deduplicates member copies, detects digest/sequence conflicts and
restores only recorded authority. Same-commit events are valid. Git cannot prove
when code was written or recover unaudited local records that were lost.

`check artifacts|state|history|evidence|all` emits all findings:
Ordinary responses retain the complete existing JSON shape and exit code. An
oversized response, or an explicit `--offset N --limit N` request, emits a page
with the original aggregate `verdict`, `exitCode`, and `summary`, plus
`findingsDigest`, `total`, `count`, `offset`, `nextOffset`, `omittedDigest`, and
`findings`. Follow `detailCommand` until `nextOffset` is null. The page size
shrinks automatically when necessary to stay within 256 KiB including the
output newline. An individual finding larger than half that budget carries
its rule, verdict, byte count, and digest instead of unsafe/unbounded text;
the notice explicitly identifies this substitution. Digest and page counts
describe the full finding set, never just the displayed page. A page with no
visible violation does not change the full aggregate verdict or exit code.
Credential-like or raw-payload fields in otherwise small legacy findings
also use the digest-only representation.

| Verdict | Exit contribution |
| --- | --- |
| satisfied / not-applicable / authorized-deviation | 0 |
| violation | 2 |
| unverified | 3 |
| error | 4 |

Aggregate precedence: error, violation, unverified, authorized-deviation,
satisfied/not-applicable. Unknown required evidence never returns success.
Plain external references remain declarations until actual provider evidence is
supplied/rechecked; fixture tests do not certify live access. Markdown artifact
checks use stable FR/AC headings and the documented test table (JSON test
documents are also accepted). Semantic DoD quality and completeness of broad
coverage claims require human/agent review.

## Storage, limits and recovery boundaries

Portable manifest: coordinator `.sdlc/work-items/<id>.json`.
Machine-local data: `<COPILOT_HOME>/sdlc/runtime/{registry.json,sessions,
work-items,pipeline-monitors}`. Per-work-item records are separate from the
16-KiB checkpoint; snapshot-bearing decisions/events have 64-KiB limits while
operations and ordinary records have 4-KiB
limits. Validation-cycle records use the 256-KiB active-record budget rather
than the 16-KiB checkpoint limit.
There are at most 20 unresolved operations and 20 open blockers. Orientation
summary is limited to 1.5 KiB. Immutable document snapshots and archived execution
evidence are outside active context. Limits fail explicitly, never truncate.

Locks use exclusive creation, host/PID/token ownership and bounded waits. Age
alone never makes a lock reclaimable. Unverifiable ownership requires explicit
recovery. Lock order is registry → work item → session. Writes use unique
same-directory temporary files, file flush, atomic replacement and directory
flush where supported. Unusual/network filesystem and power-loss guarantees
are not inferred from ordinary process-crash tests.

The supported managed path is deterministic, not tamper-proof. Unregistered tool
forms, real provider policies, host scheduling, external artifact retrieval and
cross-platform integration must be verified where used. The framework will not
invent that evidence or silently change targets to obtain a pass.
