# Test Plan: Public repository readiness

How the [Requirements](requirements.md) FR-200 to FR-215 are tested. The
[Technical Design](technical-design.md) explains the solution.

The 99 cases in [section 5](#5-canonical-cases) are the plan. The other sections say where they run
and how. A case may need many test functions; the `Implementation` column names them.

`NotRun` in the `Status` column means that this file records no result. The result for a commit is in
its CI run, and the result for a release is in its evidence files.

## 1. Scope and execution status

- A failed, missing, skipped or outdated result never counts as passed. The first failure is kept when a
  test is repeated.
- A test double does not prove how a real system, package manager or provider behaves.
- Tests of the framework's review and approval functions are part of the plan. Reviewing our own code is
  not a test.

## 2. Execution model and ordering

### 2.1 Test execution stages

`local` in the `Environment` column means "not a DEV or STAGING deployment". The `Location` column says
where a case really runs.

| Test stage | Execution contract | Admission and completion rule |
| --- | --- | --- |
| Local critical validation | Agent executes only the finite canonical sanity units first, then the explicit critical integration selection and cheap applicable static/document checks. Targeted/affected runs are optional additional development commands, not automatic gate expansion. | Matching passing evidence completes this sanity profile only. Exhaustive feature, stress, platform, PR and public-consumer results are not local prerequisites. |
| PR validation | Provider executes the full applicable Linux, Windows x64, macOS arm64 and macOS Intel matrix, then an always-evaluated stable completeness gate. | All required case/platform variants must be present and Passed for the current PR candidate. Contributors need no local evidence to open a PR. |
| Release prepublication validation | Provider performs authorized release preflight, packaging, native validation and evidence admission. | Publication requires current passing evidence for every required prepublication case and the exact frozen artifact identities. |
| Postpublication validation | Provider verifies actual publication, anonymous downloads and clean native consumers. | Overall release completion requires all required publication and consumer evidence. A partial publication is not rolled back or called complete. |
| DEV / STAGING | Not applicable to the current repository-readiness increment. | This plan authorizes no application deployment or live DEV/STAGING tests. Add an explicit environment contract and separately approved cases if that scope changes. |

#### 2.1.1 Explicit gate membership

| Gate/profile | Required canonical cases | Evaluated outcome |
| --- | --- | --- |
| L - local critical validation | Exactly the three canonical unit files and eleven exact critical root selectors in section 3.1, with their declared descendants, plus cheap applicable static/document checks. | Required finite sanity evidence only. Optional affected tests are reported separately. |
| PR - ordinary contribution validation | T-PRD014-LX, T-PRD014-WX, T-PRD014-MA, T-PRD014-MI, T-PRD060-MA, T-PRD060-MI and T-PRD087; T-PRD019 evaluates complete underlying framework and independently namespaced project results. All applicable executable section 5 regression assertions, including structural T-PRD088 and L's sanity assertions, execute here. | Required current PR validation independently of local results. This repository also requires its independent coverage-metadata check. No gate requires its own output, provider-administration probe or later release acceptance. |
| R-PRE - authorized release prepublication | Fresh T-PRD079-LX, T-PRD079-WX, T-PRD079-MA and T-PRD079-MI for this release attempt, plus exact release preflight. | Ready to publish the frozen artifacts only when the complete underlying prepublication inventory passes. |
| R-POST - actual release completion | T-PRD038-WX, T-PRD038-MA, T-PRD038-MI, T-PRD039-WX, T-PRD039-MA, T-PRD039-MI and T-PRD042, plus confirmed exact npm/GitHub publication effects. | Release complete after R-PRE and publication. Missing or failed public consumers/provenance leave completion non-passing and preserve partial publication state. |
| A - acceptance of this readiness implementation | T-PRD012, T-PRD025, T-PRD026, T-PRD050, T-PRD053, T-PRD055, T-PRD056, T-PRD074, T-PRD081, T-PRD086 and T-PRD089. | Required evidence for accepting the readiness implementation and reporting public readiness. These observe actual public routes, controlled policy probes, benchmarks and completed flows, not inputs requiring a production gate's own future output. |

- The local gate is a separate, finite selection. It never grows because a case is a unit test, runs
  before the review, or belongs to a changed file.
- A passed local gate completes L only. It says nothing about the other gates.
- No gate needs its own result, or the result of a later gate, as an input.

### 2.2 Hosts and prerequisites

| Location used in cases | Actual prerequisites and required proof |
| --- | --- |
| development-machine | Native host Node >=22, Git, owned scratch outside any Git ancestor for non-Git fixtures, isolated HOME/COPILOT_HOME/cache/config. Do not touch the real installed framework or its live runtime. |
| github-linux-x64 | `ubuntu-24.04`, Ubuntu 24.04 x86_64, Node 24.20.0 x64; the selected Go/Python/schema versions below. Git and shell image identities are captured before admission. A separate mandatory Node 22.23.3 sanity/static job preserves minimum-runtime compatibility coverage. |
| github-windows-x64 | `windows-2022`, Windows Server 2022 AMD64, Node 24.20.0 x64, Windows PowerShell 5.1 and native cmd; Go/Python below, independently verified real PE launcher and required launcher environment inputs. |
| github-macos-arm64 | `macos-15`, macOS 15 arm64, Node 24.20.0 arm64, native machine/translation probes, system Bash and zsh, the exact Homebrew/Ruby/core snapshot below. Only its new, verified job-owned short prefix may be mutated; no existing global prefix is adopted or cleaned. |
| github-macos-x64 | `macos-15-intel`, macOS 15 x86_64, Node 24.20.0 x64, native machine probes, system Bash and zsh, the same pinned Homebrew/Ruby/core snapshot. No Rosetta substitution. |
| github-pr-matrix | All four native validation hosts above; each expected job/shard has independently verified source, workflow, run and attempt identity. |
| github-release | Exact approved source/version/destination, retained frozen artifacts, authorized release start, required provider permissions/trusted publisher configuration, and all three native consumer hosts. |
| provider-policy | Read-only access to effective GitHub rules/checks/reviews. Any write, disposable PR/ref or enforcement probe requires separate scope and consent before dispatch. |
| clean-consumer | An independently provisioned temporary consumer workspace/home with no origin session or cache; only declared artifact references, public interfaces and trusted evidence retrieval are available. |

The versions are fixed. A job that finds another version fails.

| Tool/input | Required selected version/identity | Case assignment |
| --- | --- | --- |
| Test/consumer Node | 24.20.0, native x64 or arm64. Homebrew cases use the Node from the pinned Homebrew snapshot. It is the newest supported LTS release for which that snapshot has bottles for both Mac processors. | T-PRD014 variants, T-PRD038/039 variants, T-PRD060 variants and T-PRD079 variants; all underlying Node assertions. |
| Minimum supported Node | 22.23.3 on the separate mandatory Linux compatibility job, executing the unchanged 27-assertion sanity selection and static checks. | Product support remains Node >=22. This compatibility result does not substitute for any full native lane or expand the local critical profile. |
| Go | 1.27.1 with `GOTOOLCHAIN=local`, `CGO_ENABLED=0`, repository build flags and controlled caches; Windows target `windows/amd64`, `GOAMD64=v1`. | T-PRD015, T-PRD014/079-WX and applicable shared Go assertions on other lanes; `cmd/sdlc-launcher/go.mod` and `packaging/winget/toolchain.json` must agree. |
| Schema Python | CPython 3.12.10, with native x64/arm64 distributions as applicable. This is the cross-platform validation baseline, not a shipped framework runtime. | T-PRD015 and the applicable schema/manifest assertions within T-PRD014/079 variants. |
| Schema packages | attrs 25.4.0; jsonschema 4.26.0; jsonschema-specifications 2025.9.1; PyYAML 6.0.3; referencing 0.37.0; rpds-py 0.30.0; typing_extensions 4.15.0. | Actual Python schema validator; match `.github/release-requirements.txt`, not floating package resolution. |
| WinGet schema | Manifest 1.10.0 at upstream commit `5b62860167520b1503b3880d5a026809eb07c6f4`, with all three SHA-256 pins in `packaging/winget/schema-lock.json`. | T-PRD015, native/cross manifest assertions and Windows consumers; local schema validity is not community acceptance. |
| Homebrew/Ruby/core | Homebrew commit `99fd9a8eed4ff942c448da0c1f11156302441e4a` with its native portable Ruby 4.0.7, and core commit `0bae42d6d1e59c2c400da252bd64e585e3fe7d58`. Automatic updates and API installation are off, so that all dependencies come from this snapshot. | T-PRD060 variants, T-PRD079-MA/MI and T-PRD039-MA/MI, and the framework jobs on both Macs that need it. |
| Publishing runtime/tooling | Node 24.22.0 x64 and npm CLI 11.16.0, using the existing integrity-pinned CLI-tooling identity, token-free configuration and exact-caller checks. | T-PRD028/031/033 and the actual authorized publisher operation; test consumers remain on their separate Node baseline. No runtime or token fallback is admitted. |

- Each job installs only the tools that its tests need. The assignment comes from the source, so that a
  tool cannot be left out silently.
- Each Mac job that uses Homebrew creates a prefix of its own and must prove that it removed it.
- An emulated Mac does not replace a real one.

### 2.3 Test modes and shared procedure contracts

All cases that run code are automated. For T-PRD050 and T-PRD089 an agent also follows the public pages
and compares them with a checklist. No case needs a person. Publishing, changing provider settings and
destructive steps need the owner's consent first; the consent is not a result.

The letters in the `Observe or assert` column mean:

| Letter | Procedure |
| --- | --- |
| **F** isolated fixture | Create a unique repository, home and temporary folder with some files that must survive. Call the public command or function. Check state, output and exit code. Wait for all processes, and remove only this folder. Use controlled clocks and barriers, not sleeps. |
| **N** native lifecycle | Compare the package with independent digests before it runs. Then install, `doctor`, update twice, upgrade from an earlier public version, run the hooks, uninstall and purge. Check the version and the other files after each step. |
| **P** provider observation | If the step writes something, record the intention, call once, and keep the returned identifier. If the answer is unclear, look before you repeat. Read the result from the provider. |
| **E** evidence | Create a real execution report through the public interface. Establish the commit, documents, configuration, system and package independently. Check what counts now, and that the history stays. |
| **D** documents | Check files, links, commands or schemas, and show with a broken copy that the check can fail. |

## 3. Local critical selection and complete hosted regression

### 3.1 Closed local sanity membership

The three unit files run first, with 16 checks:

```text
test/provider-observations.unit.test.mjs
test/execution-artifact-identity.test.mjs
test/tool-adapters.test.mjs
```

Then these 11 tests run:

| File | Exact critical case name |
| --- | --- |
| test/storage.test.mjs | T-16 canonical data, atomic replacement, and deterministic write-boundary failures preserve old/new state |
| test/storage.test.mjs | T-16 old live locks are never stolen; concurrent revision updates serialize |
| test/storage.test.mjs | T-19 bindings resolve linked worktrees and refuse stale branch authority |
| test/storage.test.mjs | T-23 symlink escapes and unsafe identifiers are rejected |
| test/advisory-gate.test.mjs | T-41 command-hook launcher fails open for malformed input and import failure |
| test/advisory-gate.test.mjs | T-41 unmanaged tool execution invalidates stale candidate evidence when files changed |
| test/cli-install.test.mjs | T-23 install/update/uninstall preserve user files, paths with spaces, modified assets and runtime |
| test/cli-install.test.mjs | T-23 partial installation rolls back only its own unchanged writes |
| test/current-evidence.test.mjs | publication consent for hosted URL A cannot authorize URL B from the same checkout |
| test/test-runner.test.mjs | T-130 public runner preserves a real failing child and still executes the passing sibling |
| test/test-runner.test.mjs | T-GHB24 native execution evidence distinguishes passing, failing and skipped assertions without overwriting reports |

The budget is **27 root checks and at most 27 total assertions**. `scripts/test-profiles.mjs` contains the
same list, and both must agree. A change needs a reviewed reason.

Everything else runs on the pull request. Extra local runs (`--affected`) are reported as
`T-LOCAL-AFFECTED` and do not change the gate, which is reported as `T-LOCAL-REGRESSIONS`.

#### 3.1.1 Explicit original T-PRD013 preservation bindings

T-PRD013 shows that dividing the tests lost none. These tests must therefore still exist with exactly
this name:

| File | Exact original selector |
| --- | --- |
| test/storage.test.mjs | T-16 canonical data, atomic replacement, and deterministic write-boundary failures preserve old/new state |
| test/storage.test.mjs | T-16 old live locks are never stolen; concurrent revision updates serialize |
| test/observation-retention-regression.test.mjs | FR-063/064 pruneWork alone archives released historical observations and facts without another refresh |
| test/observation-retention-regression.test.mjs | FR-063 deterministic prune/refresh race rechecks dependencies under the work-item lock |
| test/observation-retention-regression.test.mjs | FR-063/064 a replacement-write interruption at 262044 bytes remains loadable and prunable |

### 3.2 Existing full selection

Every test file under `test/` runs on the pull request. The inventory lists them from the source, not
from this page. Tests in other languages and the executable files are assigned here:

| Surface | Required selected validation, with no native claim from simulation |
| --- | --- |
| bin/ and src/ shipped framework | Existing full Node assertions, critical local selection, installed-package public-interface and hook tests; identify unmapped behavior rather than infer coverage from imports. |
| scripts/test-runner.mjs, test-worker.mjs | Actual child failure/exit, discovery, selection, scheduling, cancellation, reporting and cleanup probes on all four hosts. |
| scripts/check.mjs | Syntax/instruction/package-contract checks plus negative fixtures proving missing/invalid inputs fail. |
| scripts/package.mjs, verify-package.mjs | Repeated deterministic payload and isolated install/update/doctor/uninstall, modification and interrupted-copy negatives. |
| scripts/package-platforms.mjs, verify-platform-package.mjs | Deterministic shared Mac/Windows inventories, hostile archive inputs, external pins before execution and wrong-platform rejection. |
| packaging/standalone/install.sh and sdlc | Native shell lifecycle on both Mac architectures; applicable POSIX library behavior on Linux without publishing a Linux installer. |
| packaging/standalone/install.ps1, runtime.mjs and protocol.mjs | Native Windows PowerShell/cmd invocation, actual PE launcher, channel/home safety, Node selection, activation, rollback/concurrency and preservation. |
| packaging/standalone/archive.mjs | ZIP/tar canonical metadata, traversal/duplicates/links/truncation/corruption, deterministic byte comparison and shared payload identity. |
| cmd/sdlc-launcher/main_test.go and integrity_test.go | All applicable Go assertions on native Windows, shared contracts on other supported build hosts, reproducible Windows build and Go static analysis. |
| packaging/winget/build-launcher.mjs, generate.mjs, validate.mjs, smoke.mjs | Build/PE/inventory integrity, manifest/schema/runtime requirements and controlled native-client procedures; community submission is separate. |
| scripts/validate-winget-schema.py and pinned schemas | Actual Python schema validator with valid/invalid/swapped manifests and the declared schema versions. |
| packaging/homebrew and scripts/homebrew-quality.mjs, homebrew-lifecycle.mjs, homebrew-switch.mjs | Real audit/style and native install/upgrade/test/uninstall/switch/retained-Node behavior in owned prefixes on both Macs. |
| scripts/release-bundle.mjs, release-gate.mjs | Complete exact candidate evidence, missing/stale/failed/extra gate rejection, deterministic sealing and shared-Mac native variants. |
| scripts/npm-handoff.mjs, publish-release.mjs and npm-publish.yml | Exact immutable handoff, approved repository/caller/environment, token-free trust, no untrusted code execution, idempotent/partial/propagation outcomes. |
| scripts/accept-release.mjs | Anonymous exact published bytes, native consumers, all required per-case outcomes and failure evidence on each supported native target. |
| scripts/verify-github-acceptance.mjs | Complete expected selectors/requirements, mixed/missing/stale/foreign execution evidence and truthful aggregate outcomes. |
| packaging/windows-tester/generate.mjs and templates | Exact source/archive/checksum binding, completed prompt content and honest native/community capability dispositions. |
| Documentation, registered artifact locators and all workflow files | Topic migration, executable examples, link/anchor checks, fork trust, matrix completeness, permissions and actual provider policy probes. |
| test/calculator/package.json and its two real test files | Required independent PR command using the project's own `node --test` script; execute all eleven assertions, retain separate namespace/results and reject missing/partial output. Deliberately failing framework fixtures are not extra standalone projects. |

A test may be skipped on one system only if it is assigned to another job where it runs. A job cannot
skip its own test because a tool is missing.

The upgrade tests start from the real public version 0.3.1, which is stored in
`test/fixtures/upgrade-v0.3.1-source.tar.gz` with its origin.

### 3.3 Required execution groups and placement

| Group | Default execution location | Required ordering and isolation |
| --- | --- | --- |
| Canonical sanity units and explicit critical roots | L and every applicable native PR lane | Canonical units first, then explicit integration roots; fixed membership/count budget. Separate fixture processes and exact root descendants. |
| Remaining unit roots and feature regression roots | Required applicable native PR lanes; optional targeted local debugging | Unit stage precedes integration. Independent roots, including roots from one source file, can overlap in owned processes; file membership alone is not a dependency. |
| Durability, locking, retention, recovery and exhaustion scenarios | Required applicable native PR groups | Preserve each causal scenario, exact bytes, real I/O, cleanup and 550-step boundaries. Independent fixture Stores may overlap; steps sharing one Store/lock remain ordered. |
| Native launcher, hooks, schema and package-manager lifecycles | Required matching Windows/Mac/shared-toolchain PR groups | Provision exact native/tool versions and pinned inputs before execution; owned homes/prefixes. Mac ARM and Intel consume the same frozen archive. Process-global setup is isolated, not made concurrently mutable. |
| Authentic signature/certificate/transparency verification | Required capable PR verification group; library negatives on applicable native lanes | Provision independently pinned authentic fixture bytes, identity and offline trust/tool inputs. Missing or invalid inputs fail the required group; semantic metadata or a generated fake signature is not a cryptographic pass. |
| Independent calculator project | Required PR project group, T-PRD087 | Run its own command without folding its eleven assertions into the framework denominator; retain command, source, exit and individual outcomes. |
| Documentation, repository classification and professional structure | Required PR checks including docs-only changes; cheap applicable static checks also accompany L | Public checker and mutation regressions verify links/layout/distribution navigation and policy isolation. No subjective quality certification or provider-setting write is inferred. |
| Actual public routes, effective provider policy and published consumers | Declared A / R-POST procedure and authorized host | These are not fork PR publication/admin actions or default local prerequisites. Require actual accessible destinations/effects; fixture success is separate. |

- An unknown new test runs in the pull request. A test without a place, with two places or with circular
  dependencies stops the run.
- A group gets its workers and exclusive resources before its time starts. Free capacity goes to the next
  group that fits.
- T-PRD010, T-PRD011 and T-PRD017 prove this with barriers and recorded times, not with sleeps.
- Required tests use small examples, a couple for each behavior. A large amount of data is used only to
  cross a real limit, such as a page or file size.

## 4. Evidence and test-location conventions

Every result names the case, the test function, the commit, the digests of the documents and the
configuration, the system, the tool versions, the job and attempt, the time and the exit code. Reports are
cleaned of secrets and kept as CI artifacts, also after a failure.

To run the test of one case:

```text
npm run test:targeted -- --name "^T-PRD001 " test/public-readiness-inventory.test.mjs
```

A `#T-PRD…` reference can also point to a test with another name. The test file then declares this in
`plannedCases`.

If a test moves, change the `Implementation` cell and keep the ID. A test that only checks that a constant
or file exists does not satisfy a case about behavior.

## 5. Canonical cases

### 5.1 Inventory, local feedback and concurrency

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD001 | local | integration | post-review | automated | provider | github-pr-matrix | FR-200; AC-200.1 | F/D: enumerate every current Node case/file and shipped executable surface; reconcile direct, process, fixture-only and untested mappings; an unmapped added utility prevents completeness. | test/public-readiness-inventory.test.mjs#T-PRD001 | NotRun | |
| T-PRD002 | local | unit | post-review | automated | provider | github-pr-matrix | FR-200; AC-200.2 | F: resolve each selector, platform, checkpoint and prerequisite; reject missing selector, unowned skip or absent required platform assignment without executing a large suite. | test/public-readiness-inventory.test.mjs#T-PRD002 | NotRun | |
| T-PRD003 | local | unit | post-review | automated | provider | github-pr-matrix | FR-200; AC-200.3 | F: add, delete, rename and duplicate required fixture cases/utilities; reject stale or reduced denominator until the corresponding scope/inventory is legitimately updated. | test/public-readiness-inventory.test.mjs#T-PRD003 | NotRun | |
| T-PRD004 | local | unit | post-review | automated | provider | github-pr-matrix | FR-200; AC-200.4 | E: submit mock, cross-build and metadata-only results for a native/client requirement; refuse credit; matching actual native evidence is admitted. | test/public-readiness-native.test.mjs#T-PRD004 | NotRun | |
| T-PRD005 | local | integration | post-review | automated | provider | github-pr-matrix | FR-201; AC-201.1 | F: invoke documented critical, optional targeted/affected and opt-in full command paths; default membership is only the canonical sanity units and exact critical roots. Adding unrelated pre-review, unit or regression bindings does not expand L; passing L claims neither exhaustive logical cases nor PR completion. | test/public-readiness-runner.test.mjs#T-PRD005; finite profile and optional affected outputs have distinct selection/evidence identity | NotRun | |
| T-PRD006 | local | integration | post-review | automated | provider | github-pr-matrix | FR-201; AC-201.2 | F: inject safe corruption, stale authority and installer-preservation regressions into disposable fixtures; the explicit sanity selection catches essential failures. Reject missing risks or unexplained membership/count growth; feature/stress/failure matrices remain PR-required rather than becoming critical. | test/public-readiness-runner.test.mjs#T-PRD006 | NotRun | |
| T-PRD007 | local | integration | post-review | automated | provider | github-pr-matrix | FR-201; AC-201.3 | F: run failing child plus passing sibling, cancel active workers and interrupt reporting; preserve nonzero/incomplete outcomes, partial diagnostics and absence of surviving fixture processes. | test/test-runner.test.mjs#T-PRD007 via validationDeclarations.plannedCases; all three original failure/SIGINT/SIGTERM selectors required | NotRun | |
| T-PRD008 | local | unit | post-review | automated | provider | github-pr-matrix | FR-201; AC-201.4 | F: capture actual default-command elapsed time, exact root/assertion inventory, toolchain and worker/resources. Slow passing sanity remains selected, fast failed work cannot pass, and growth/placement changes are explicit; selected callback durations alone cannot establish command timing or a same-inventory speedup. | test/public-readiness-runner.test.mjs#T-PRD008; source-bound profile timing and membership diagnostics | NotRun | |
| T-PRD009 | local | integration | post-review | automated | provider | github-pr-matrix | FR-201; AC-201.5 | D/F: repository-only guidance explains new-test risk/category, PR-only default, critical budget/rationale, selector, capability, logical group, dependency/resource and owner checks. Independent installed consumers retain their own policy; source AGENTS/.github instructions neither ship nor leak repository defaults through generic assets. | test/instructions.test.mjs#T-PRD009; test/public-readiness-adoption.test.mjs#T-PRD009; T-PRD088 policy-boundary negatives | NotRun | |
| T-PRD010 | local | integration | post-review | automated | provider | github-pr-matrix | FR-202; AC-202.1; AC-202.5; AC-202.6; AC-202.7 | F: original process/barrier events prove independent roots from one or multiple files overlap, released sibling capacity is reused, dependencies wait for success, minimum/exclusive and nested/controller budgets hold, and failed prerequisites/cancellation cannot start dependents or leave child processes. Reject duplicate/missing/cyclic assignments before dispatch. | test/public-readiness-runner.test.mjs#T-PRD010; source-bound group/pool and process-timeline regressions | NotRun | |
| T-PRD011 | local | integration | post-review | automated | provider | github-pr-matrix | FR-202; AC-202.2; AC-202.5 | F: independent owned roots overlap while module-global environment/setup and patches stay process-isolated; shared Store/lock/prefix and causal steps remain ordered. Assert no cross-case reads, state leaks or cleanup of another group. | test/public-readiness-runner.test.mjs#T-PRD011 via declared independent-worker isolation and group/resource selectors | NotRun | |
| T-PRD012 | local | integration | post-review | automated | provider | github-pr-matrix | FR-202; AC-202.3; AC-202.7 | P: perform section 6's comparable benchmark on matched inventories/toolchains/resources; retain actual local and hosted group timelines, utilization, critical path, serial tail and repeated elapsed outcomes. Different selections/environments or configured concurrency cannot yield a speedup/full-optimization claim. | procedure: section-6-benchmark | NotRun | |
| T-PRD013 | local | integration | post-review | automated | provider | github-pr-matrix | FR-202; AC-202.4; AC-202.8 | F: compare functional assertion inventories; actual lock/durability/retention/cleanup behavior remains real. Small catalog and refresh fixtures retain ordering, authentic evidence, completeness, archival and stale-input checks without redundant stress execution; necessary production exhaustion boundaries remain covered. | test/public-readiness-inventory.test.mjs#T-PRD013 fingerprint assertions; test/validation-catalog.test.mjs; test/observation-retention-refresh.test.mjs; cross-file storage selectors in section 3.1.1 | NotRun | |

### 5.2 Complete PR coverage, trust and provider enforcement

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD014-LX | local | integration | post-review | automated | provider | github-linux-x64 | FR-203; AC-203.1; AC-203.2 | P: open/update the approved fixture PR with no local-result artifact; full current applicable cases execute on Ubuntu, including shared filesystem/Git/tooling; retain exact candidate and case inventory. | procedure: section-7-pr-matrix | NotRun | |
| T-PRD014-WX | local | integration | post-review | automated | provider | github-windows-x64 | FR-203; AC-203.1; AC-203.2; AC-203.3 | P/N: same PR candidate runs complete applicable Windows assertions, actual hooks, PowerShell/cmd and provisioned native PE launcher; missing launcher is a non-passing prerequisite, not a skip. | procedure: section-7-pr-matrix | NotRun | |
| T-PRD014-MA | local | integration | post-review | automated | provider | github-macos-arm64 | FR-203; AC-203.1; AC-203.2; AC-203.3 | P/N: same PR candidate runs complete applicable Apple Silicon framework, tooling, runtime and shell assertions; verify native Node and reject translated evidence. This framework result alone is not whole-platform proof: independently require T-PRD060-MA for the same frozen artifact before platform completeness. | procedure: section-7-pr-matrix | NotRun | |
| T-PRD014-MI | local | integration | post-review | automated | provider | github-macos-x64 | FR-203; AC-203.1; AC-203.2; AC-203.3 | P/N: same PR candidate runs complete applicable framework, tooling, runtime and shell assertions on actual x86_64; ARM metadata simulation cannot satisfy this case. This framework result alone is not whole-platform proof: independently require T-PRD060-MI for the same frozen artifact before platform completeness. | procedure: section-7-pr-matrix | NotRun | |
| T-PRD015 | local | integration | post-review | automated | provider | github-pr-matrix | FR-203; AC-203.3; AC-203.7 | F/P: required capable PR groups provision and execute actual pinned Go/Python/schema/launcher and specialized verification inputs against positive/negative fixtures. Missing required capability fails with its actionable setup diagnostic, never an optional skip or an added local sanity prerequisite. | test/public-readiness-ci.test.mjs#T-PRD015; actual tool execution in section-7-pr-matrix | NotRun | |
| T-PRD016 | local | unit | post-review | automated | provider | github-pr-matrix | FR-203; AC-203.4 | E: aggregate the exact declared profile's complete matching jobs to Passed; missing, failed, cancelled, skipped, duplicate, cross-profile, foreign-attempt or stale-source results cannot pass; the stable check cannot require its own output or later release consumers. | test/public-readiness-inventory.test.mjs#T-PRD016; test/public-readiness-native.test.mjs#T-PRD016; test/public-readiness-observer.test.mjs#T-PRD016 API-only four-lane positive and missing/swapped-original negatives | NotRun | |
| T-PRD017 | local | unit | post-review | automated | provider | github-pr-matrix | FR-202; FR-203; AC-202.5; AC-203.5 | F: partition complete root/descendant inventory over uneven groups and deletion/rename/addition changes; union equals all applicable assertions exactly once, including stress/install and unknown-duration roots. Reject missing/duplicate/unknown/cyclic declarations; stale timing hints never alter coverage and path filters cannot remove a required gate. | test/public-readiness-inventory.test.mjs#T-PRD017; group-partition admission regressions | NotRun | |
| T-PRD018 | local | integration | post-review | automated | provider | github-pr-matrix | FR-203; AC-203.6 | F/E: pass, fail and terminate real fixture producers; retain source/commands/runtime/case/skip identities and sanitized partial output; absence of final summary remains incomplete, not Passed. Persist and replay large paged native failure bundles under the existing per-object and aggregate budgets without treating their container as one retained object or losing original bytes/outcomes. Recover classified transient Windows checkpoint replacement conflicts within the existing atomic-write retry budget; permanent or unclassified write failures remain non-passing and preserve the last durable original. Native Homebrew entry failures retain bounded structured diagnostics and original message identities without unsafe inspection stacks or spurious cleanup requests. Inline command programs execute unchanged but retain only source identities in command evidence. Unsafe or over-budget rich Homebrew reports retain a bounded non-passing record with the primary diagnostic, procedure stage, original report identity and separate retention error; unretainable successful evidence fails explicitly and cannot overwrite an original. Render success/failure/NotRun counts and per-case outcomes from those same records; assert failure diagnostics, safe annotation escaping and explicit overflow links to complete reports before exceeding the GitHub summary bound. Presentation must not alter actual outcomes or rely on a summary-upload error to fail the job automatically. | test/test-runner.test.mjs#T-PRD018 with original-report/cancellation aliases; test/public-readiness-native.test.mjs#T-PRD018 Go reconciliation, partial/missing-stage originals, paged bundle persistence/replay, Homebrew entry/inline-source/primary-error retention and annotation escaping; test/public-readiness-ci.test.mjs#T-PRD018 cleanup and checkpoint replacement conflicts | NotRun | |
| T-PRD019 | local | integration | post-review | automated | provider | github-pr-matrix | FR-203; AC-203.4; AC-203.6 | P: actual required validation status consumes all four current native reports and exposes failed/missing results; verify expected provider/source association, adopted workflow/runner/reporter definition, current head/test-merge identity, uploaded reports and actual required step exits. From PR check details, inspect native Actions job summaries/logs for successes, failures, NotRun/skip diagnostics and working complete-report links, including a failing run. The observer's workflow_run job conclusion alone cannot satisfy PR protection. | procedure: section-7-pr-matrix | NotRun | |
| T-PRD020 | local | integration | post-review | automated | provider | github-pr-matrix | FR-204; AC-204.1 | F/D: fork-event fixtures cannot obtain write/OIDC/publishing secrets or target a real installation; safe complete job selection remains reachable without secrets. | test/public-readiness-ci.test.mjs#T-PRD020 | NotRun | |
| T-PRD021 | local | integration | post-review | automated | provider | github-pr-matrix | FR-204; AC-204.2 | F/D: trace privileged workflow/callee inputs; untrusted PR checkout, executable artifact handoff or poisoned cache is refused before execution; approved immutable data handoff remains usable. A matching-run fixture with an unadopted replacement workflow/reporter cannot self-authorize passing evidence; an adopted matching producer still needs complete actual outcomes and required step results. Do not claim protection against arbitrary malicious code already trusted to execute. | test/public-readiness-ci.test.mjs#T-PRD021; test/public-readiness-observer.test.mjs#T-PRD021 exact original commands/toolchains, adopted definitions and acquired artifact identity | NotRun | |
| T-PRD022 | local | unit | post-review | automated | provider | github-pr-matrix | FR-204; AC-204.3 | D: valid immutable action/callee pins and least permissions satisfy the declared policy; mutable/unapproved nested actions, excess grants and drift fail with exact diagnostic. | test/public-readiness-ci.test.mjs#T-PRD022 | NotRun | |
| T-PRD023 | local | integration | post-review | automated | provider | github-pr-matrix | FR-204; AC-204.4 | F: place unowned sentinels outside/inside fixture roots, inject interrupted cleanup, and run competing fixtures; only owned resources change, all processes finish, policy/runtime/home settings remain untouched. | test/cli-install.test.mjs#T-PRD023 competing installs and interrupted rollback preserve unowned content, runtime and the other fixture | NotRun | |
| T-PRD024 | local | unit | post-review | automated | provider | github-pr-matrix | FR-205; AC-205.1 | F: evaluate owner-authored and external PR review facts separately with the same required CI and zero-unresolved-conversation policy; external missing/stale approval or any unresolved thread blocks, owner self-approval is not required, and unverified enforcement is not called active. | test/public-readiness-ci.test.mjs#T-PRD024 | NotRun | |
| T-PRD025 | local | integration | post-review | automated | agent | provider-policy | FR-205; AC-205.2 | P: read actual effective rules; authorized disposable-ref probe verifies direct push/force/delete/admin behavior against approved policy; never infer owner exemptions or use force/admin to perform the probe. | procedure: section-8-policy | NotRun | |
| T-PRD026 | local | integration | post-review | automated | agent | provider-policy | FR-205; AC-205.3 | P: safe approved PRs with failing, absent, stale or skipped required results cannot merge; current complete checks, applicable review and resolved conversations permit normal merge eligibility without executing a merge unless specifically authorized. | procedure: section-8-policy | NotRun | |
| T-PRD027 | local | unit | post-review | automated | provider | github-pr-matrix | FR-205; AC-205.1; AC-205.4 | F: classic denied/unavailable reads use complete validated effective native rules under existing Metadata-read access; only genuine true conversation enforcement can qualify. False/absent rules, effective denial/unavailability, malformed/duplicate/incomplete data or absent scoped setting authority retain precise blockers and dispatch no mutation; source config or owner-read access alone cannot satisfy workflow enforcement. | test/public-readiness-ci.test.mjs#T-PRD027; test/public-readiness-observer.test.mjs#T-PRD027 three declared effective-rule roots and original denied/unavailable regression | NotRun | |

### 5.3 Release orchestration and published consumers

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD028 | local | unit | post-review | automated | provider | github-pr-matrix | FR-206; AC-206.1 | F: wrong destination/version/source/ref/caller/trust fails before publication. A normal read-only fake API forbids collaborator, classic-protection and ruleset audit endpoints; successful preflight fabricates no actor-permission fact. Complete artifact history beyond five thousand records must remain readable; a saved candidate beyond that boundary and unavailable or incomplete history must still reject without publication. Missing/denied/malformed/private/drifted source or protected-main facts reject. Native alone cannot replace three successful framework source statuses or one exact accepted merged-PR head; missing/failing/ambiguous/foreign merge proof rejects and fresh R-PRE remains required. GitHub owns permissions/approvals/branch enforcement. Three additional shared-parser/public-CLI roots admit actual SHA256 option names for root trust retention and historical completion while rejecting malformed names, incomplete pairs, duplicates and invalid independent digest pins before verifier access. All seven independent complete roots remain PR-only, one slot each with no shared resources or prerequisite roots, Node >=22 on all four native platforms; critical27 unchanged. | test/release-ci.test.mjs#T-PRD028 | NotRun | |
| T-PRD029 | local | integration | post-review | automated | provider | github-pr-matrix | FR-206; AC-206.2 | F: build independent comparison artifacts, seal only after all exact native gates, and pass the same digest-bound bytes to both publisher fixtures; changed/repacked/swapped data is rejected. Sealed replay accepts the legitimately generated handoff through nested native verification; initial candidate/native validation still rejects premature handoffs, and incomplete evidence or invalid generated prompts remain non-passing. | test/release-ci.test.mjs#T-PRD029; four-native-profile, original NDJSON data-only transport and acyclic sealed-handoff assertions all required | NotRun | |
| T-PRD030 | local | integration | post-review | automated | provider | github-pr-matrix | FR-206; AC-206.3 | F: drive orchestration with fixture provider outcomes; successful publication schedules exact saved-ID acceptance automatically; missing public assets/acceptance handle yields incomplete release, not success or a manual-only hidden step. | test/release-ci.test.mjs#T-PRD030 | NotRun | |
| T-PRD031 | local | unit | post-review | automated | provider | github-pr-matrix | FR-206; AC-206.4 | F: reject PR events, wrong caller/environment/source, missing OIDC and token fallback; approved token-free exact caller gets only its declared publishing permissions. Execute the actual inline npm environment declaration and verify the actual fixture publishing child receives both OIDC request fields but no unrelated inherited credentials. One additional independent, one-slot, PR-only Node root uses controlled in-memory inputs on all four native platforms, has no shared resources or prerequisite roots, and leaves critical27 unchanged. The existing npm-dependent child regression remains on capable PR runners when local npm is unavailable; fixture results are not actual OIDC publication proof. | test/npm-oidc-environment.unit.test.mjs#T-PRD031; test/npm-oidc.test.mjs#T-PRD031; test/npm-oidc.test.mjs#inline OIDC transport is idempotent, rejects conflicting versions, and never repacks or runs scripts | NotRun | |
| T-PRD032 | local | integration | post-review | automated | provider | github-pr-matrix | FR-206; AC-206.5 | F: one captured maintainer start enables only the identified release sequence; no automatic publication from arbitrary push/merge or permission reuse for another source/version/environment. | test/release-ci.test.mjs#T-PRD032 | NotRun | |
| T-PRD033 | local | unit | post-review | automated | provider | github-pr-matrix | FR-207; AC-207.1 | F: controlled clock simulates npm success followed by metadata/tarball/provenance propagation; bounded backoff distinguishes confirmed pass, publish failure and uncertain readback without blind republish. | test/npm-oidc.test.mjs#T-PRD033 | NotRun | |
| T-PRD034 | local | integration | post-review | automated | provider | github-pr-matrix | FR-207; AC-207.2 | F: resume identical package/tag/assets after lost response in the same logical release intent; reconcile handles/digests and unchanged R-PRE inputs/freshness before consuming original evidence without relabeling its physical attempt. Other intents, proof older than 24 hours, changed inputs or conflicting bytes/tag/source cannot reuse credit, overwrite assets or move tags. | test/release-ci.test.mjs#T-PRD034; test/public-readiness-release-history.test.mjs#T-PRD034 independent run chronology, physical reruns, original preflight/source/artifact identity and bounded data reader assertions | NotRun | |
| T-PRD035 | local | unit | post-review | automated | provider | github-pr-matrix | FR-207; AC-207.3 | F: exercise npm-only success, GitHub-only success, failed acceptance and absent handle; retain each channel state and recovery action, never synthesize rollback or overall success. The isolated completion CLI must load its default native verifier and reject a controlled provider read normally, never exit 13 from an import cycle before channel reporting. | test/release-ci.test.mjs#T-PRD035; test/release-completion-loading.unit.test.mjs#T-PRD035 | NotRun | |
| T-PRD036 | local | unit | post-review | automated | provider | github-pr-matrix | FR-207; AC-207.4 | E: ready-before-publish is distinct from completed-after-publish; missing/failed/skipped/stale required evidence blocks the appropriate verdict and the configured publisher fixture. | test/public-readiness-evidence.test.mjs#T-PRD036 a configured publisher dispatches only complete current prepublication evidence and retains separate consumer completion | NotRun | |
| T-PRD037 | local | integration | post-review | automated | provider | github-pr-matrix | FR-207; AC-207.5 | F/E: later successful recovery preserves initial failure/attempt and sanitized links; planted credentials/JWT/query secrets are removed/rejected without changing asserted case results. Classified native read acquisition recovers actual bodies within one deadline/binding; exhausted failures retain fixed safe context without causes/getters/proxies. Writes, unknown errors, HTTP failures, streams and abort never replay. | test/public-readiness-evidence.test.mjs#T-PRD037; test/release-ci.test.mjs#T-PRD037; test/public-readiness-release-history.test.mjs#T-PRD037; test/public-readiness-release-report.test.mjs#T-PRD037; test/public-readiness-release-consumer.test.mjs#T-PRD037 declared same-integration T-PRD054 retention alias; test/github-transport.unit.test.mjs#T-PRD037; test/public-readiness-observer.test.mjs#T-PRD037 observer failure payload | NotRun | |
| T-PRD038-WX | local | acceptance | post-review | automated | provider | github-windows-x64 | FR-208; AC-208.1; AC-208.2 | P/N: anonymous public Windows archive/descriptor/checksums match the frozen source before execution; full PowerShell and cmd lifecycle preserves user content/runtime, including prior-version upgrade and installed hooks. | procedure: section-9-consumers | NotRun | |
| T-PRD038-MA | local | acceptance | post-review | automated | provider | github-macos-arm64 | FR-208; AC-208.1; AC-208.2 | P/N: anonymous shared Mac archive matches frozen pins; native Apple Silicon standalone lifecycle, prior-version upgrade, hooks and preservation succeed without translation or origin cache. | procedure: section-9-consumers | NotRun | |
| T-PRD038-MI | local | acceptance | post-review | automated | provider | github-macos-x64 | FR-208; AC-208.1; AC-208.2 | P/N: anonymously fetch the identical shared Mac digest; native Intel standalone lifecycle, upgrade, hooks and preservation succeed independently of Apple Silicon results. | procedure: section-9-consumers | NotRun | |
| T-PRD039-WX | local | acceptance | post-review | automated | provider | github-windows-x64 | FR-208; AC-208.3 | P/N: exact published npm bytes pass integrity checks then isolated Windows npm lifecycle; local-manifest WinGet smoke is separately identified from community discovery and cannot substitute for unavailable client proof. | procedure: section-9-consumers | NotRun | |
| T-PRD039-MA | local | acceptance | post-review | automated | provider | github-macos-arm64 | FR-208; AC-208.3 | P/N: actual npm and Homebrew install/upgrade/test/uninstall/switch execute on Apple Silicon; capture old keg and independently retained Node before removal; post-removal hooks/doctor prove surviving runtime. | procedure: section-9-consumers | NotRun | |
| T-PRD039-MI | local | acceptance | post-review | automated | provider | github-macos-x64 | FR-208; AC-208.3 | P/N: same public formula/archive supports real Intel npm and Homebrew lifecycle including upgrade and post-removal runtime checks; install/test/uninstall alone does not pass upgrade. | procedure: section-9-consumers | NotRun | |
| T-PRD040 | local | unit | post-review | automated | provider | github-pr-matrix | FR-208; AC-208.4 | E: absent Intel native evidence, unavailable required client/runtime and corporate denial retain actual NotRun/Blocked dispositions; cross-build or community-ready metadata never changes them to Passed. | test/public-readiness-native.test.mjs#T-PRD040 | NotRun | |
| T-PRD041 | local | integration | post-review | automated | provider | github-pr-matrix | FR-203; FR-208; AC-203.7; AC-208.5 | F/P: the required capable PR verifier provisions independently pinned authentic bundle/trust/tool inputs and verifies the real signature, certificate and transparency positive. Wrong source/workflow/digest, absent attestation, bad signature and unverified transparency fail separately on those bytes. One additional independent, one-slot, PR-only Node root checks that the actual consumer requests the exact reusable npm-publish.yml signer while independently retaining release.yml caller binding; it owns its filesystem fixtures, shares no resources and leaves critical27 unchanged. Missing PR inputs fail setup; metadata/unit doubles are not cryptographic proof. No local registry or privilege workaround is used. | test/npm-provenance.unit.test.mjs#T-PRD041; test/npm-oidc.test.mjs#T-PRD041; test/public-readiness-release-consumer.test.mjs#T-PRD041 authentic actual-verifier assertion and required PR fixture setup | NotRun | |
| T-PRD042 | local | acceptance | post-review | automated | provider | github-release | FR-208; AC-208.5 | P/E: independently verify actual published provenance for the exact package/source/caller/digest, retaining signature/certificate/transparency outcomes individually; unsupported required mechanisms block instead of inheriting fixture success. | procedure: section-9-consumers | NotRun | |

### 5.4 Documentation, readiness proof and shared Mac artifact

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD043 | local | integration | post-review | automated | provider | github-pr-matrix | FR-209; AC-209.1 | D: follow reader entry/navigation paths from README/docs landing page to installation, usage, architecture, integrations, contribution/testing and releases; missing topic or dead edge fails. | test/public-readiness-docs.test.mjs#T-PRD043 | NotRun | |
| T-PRD044 | local | unit | post-review | automated | provider | github-pr-matrix | FR-209; AC-209.2 | D: canonical per-feature Requirements/Test Plan/Design paths use docs/sdlc/feature and exact role filenames; coverage generation adds no extra repository specification/index. Malformed slugs, duplicate canonical roles or internal SDLC records mixed into reader topics fail. | test/public-readiness-docs.test.mjs#T-PRD044 | NotRun | |
| T-PRD045 | local | integration | post-review | automated | provider | github-pr-matrix | FR-209; AC-209.3 | F/D: migrate fixture core/feature records and compare IDs/content/history references; preserve approval snapshots and historical evidence while core locators resolve to docs/sdlc/core-framework. | test/multi-repository-artifacts.test.mjs#T-PRD045 | NotRun | |
| T-PRD046 | local | integration | post-review | automated | provider | github-pr-matrix | FR-209; AC-209.4 | F/D: move mapped fixture docs, update links/anchors/package copies/generators/checks/artifact locators; old stale path cannot remain authoritative; approved historical snapshots are not rewritten to new evidence. | test/public-readiness-docs.test.mjs#T-PRD046; test/package.test.mjs#T-PRD046 explicit declaration aliases the original T-36 actual archive/install verification | NotRun | |
| T-PRD047 | local | unit | post-review | automated | provider | github-pr-matrix | FR-209; AC-209.5 | D: reader topics contain no generated raw logs/session-local authority or stale current-pass claims; linked historical records are clearly classified and immutable evidence stays in its declared retention location. | test/public-readiness-docs.test.mjs#T-PRD047 | NotRun | |
| T-PRD048 | local | integration | post-review | automated | provider | github-pr-matrix | FR-209; AC-209.6 | F/D: valid links/anchors/layout pass; broken relative links/fragments, stale migration targets and a documentation-only PR that omits required docs checks fail their gate. | test/public-readiness-docs.test.mjs#T-PRD048 | NotRun | |
| T-PRD049 | local | integration | post-review | automated | provider | github-pr-matrix | FR-210; AC-210.1; AC-210.5 | D: check current release/source/version/platform/lifecycle examples against actual metadata; stale pins, unsupported promises, transient WIP/counter clutter and false readiness claims are diagnosed. Verify source, package and installed navigation separately, including intentionally missing downstream targets. | test/public-readiness-docs.test.mjs#T-PRD049; T-PRD088 structure and distribution-navigation regressions | NotRun | |
| T-PRD050 | local | contract | post-review | semi-automated | agent | provider-policy | FR-210; AC-210.2; AC-210.6 | D/P: follow actual published contribution/support/private-security/ownership/release routes as a newcomer; verify each destination and personal third-party policy. Confirm enabled private reporting and usable GitHub reporting navigation without submitting a report; distinguish authorized setting readback from completion of the whole walkthrough. | procedure: section-10-documents | NotRun | |
| T-PRD051 | local | integration | post-review | automated | provider | github-pr-matrix | FR-210; AC-210.3 | F/D: execute safe documented reproduction commands on matching fixtures/hosts, including installed-entry doctor and a disposable local first-use path. Missing hooks/compatibility or host monitoring capabilities are explicitly unverified, not inferred from integrity checks; no registry/OS-policy bypass or real-home mutation occurs. | test/public-readiness-docs.test.mjs#T-PRD051; actual live Copilot compatibility is observed separately in section-10-documents | NotRun | |
| T-PRD052 | local | contract | post-review | automated | provider | github-pr-matrix | FR-210; AC-210.4 | D: explicit mapping classifies adopted contribution/security guidance versus deferred FR-054 work; missing classification, duplicate contradictory specification or unapproved security-control scope prevents completion. | test/public-readiness-docs.test.mjs#T-PRD052 | NotRun | |
| T-PRD053 | local | acceptance | post-review | automated | agent | provider-policy | FR-211; AC-211.1 | P: approved controlled PR/probe demonstrates actual runner failure, missing required job, required skip/prerequisite and denied normal merge; no failing production change is merged and all disposable resources are reconciled. | procedure: section-8-policy | NotRun | |
| T-PRD054 | local | integration | post-review | automated | provider | github-pr-matrix | FR-201; FR-211; FR-213; AC-201.1; AC-201.3; AC-211.2; AC-213.3; AC-213.11; AC-213.13 | F/E: release fixtures prove preflight no-side-effect failure, uncertain partial-publication recovery and acceptance failure without false success. Joined readiness preserves all canonical PR/acceptance obligations while L uses the independently derived finite sanity catalog; legacy broad L, missing/foreign assertions, stale/corrupt/unverified inputs cannot pass. Optional affected outcomes cannot enlarge L or hide a verified failure. | test/release-ci.test.mjs#T-PRD054 incl same-level Failed-then-Passed completion alias; test/public-readiness-release-consumer.test.mjs#T-PRD054; test/public-readiness-release-report.test.mjs#T-PRD054 complete/partial/currentness and finite-profile regressions | NotRun | |
| T-PRD055 | local | acceptance | post-review | automated | provider | github-release | FR-211; AC-211.3 | P: actual approved candidate PR matrix passes; one separately authorized unique release/rehearsal completes preflight, frozen packaging, publication and all native consumers without manual glue; never replace 0.4.0. | procedure: section-11-release | NotRun | |
| T-PRD056 | local | integration | post-review | automated | provider | clean-consumer | FR-211; AC-211.4 | E: regenerate readable readiness from retained current evidence on a clean host; counts/timings/protections/channel/native limitations match machine records and failed historical attempts remain visible. | procedure: section-12-evidence | NotRun | |
| T-PRD057 | local | integration | post-review | automated | provider | github-pr-matrix | FR-212; AC-212.1 | F: build a new-version release; exactly one Mac archive is published in the inventory, its name contains macos not one CPU, and both native consumers resolve the same asset. | test/distribution-channels.test.mjs#T-PRD057 | NotRun | |
| T-PRD058 | local | unit | post-review | automated | provider | github-pr-matrix | FR-212; AC-212.2 | F: inspect verified archive entries; exactly one shared JS/shell payload, no nested prior archives, no bundled Node and no claim of a Universal 2 executable; extra executable/runtime entries fail. | test/distribution-channels.test.mjs#T-PRD058 | NotRun | |
| T-PRD059 | local | integration | post-review | automated | provider | github-pr-matrix | FR-212; AC-212.3 | F: wrong/missing/non-native/shadowed Node and unsupported host fixtures fail before channel/home writes; compatible host/runtime passes the public preflight without weakening archive checks. | test/distribution-channels.test.mjs#T-PRD059 | NotRun | |
| T-PRD060-MA | local | integration | post-review | automated | provider | github-macos-arm64 | FR-203; AC-203.3; FR-212; AC-212.4 | P/N: verify the frozen shared archive digest and execute its candidate lifecycle through real Homebrew natively on arm64; compare sibling Intel report identity; swapped/rebuilt/different bytes cannot be admitted as the same tested artifact. Restore captured opt and linked-keg references before promotion; the injected failure must reach linking, restore the exact prior owned state and permit a genuine newer-version retry without forced overwrite. Reuse only the exact captured pending candidate with receipt/tap/payload verification; the real initial upgrade executes once, not again over its retained keg on retry. | procedure: section-7-pr-matrix | NotRun | |
| T-PRD060-MI | local | integration | post-review | automated | provider | github-macos-x64 | FR-203; AC-203.3; FR-212; AC-212.4 | P/N: independently verify the same frozen digest and execute its native x86_64 lifecycle through real Homebrew; ARM-only/Rosetta evidence or a missing sibling result fails shared-artifact eligibility. Restore captured opt and linked-keg references before promotion; the injected failure must reach linking, restore the exact prior owned state and permit a genuine newer-version retry without forced overwrite. Reuse only the exact captured pending candidate with receipt/tap/payload verification; the real initial upgrade executes once, not again over its retained keg on retry. | procedure: section-7-pr-matrix | NotRun | |
| T-PRD061 | local | integration | post-review | automated | provider | github-pr-matrix | FR-212; AC-212.5 | F/D: generated Homebrew metadata has one verified Mac URL/hash, declared native Node dependency selection and no obsolete architecture-specific URL; assert these local metadata contracts only. Actual native lifecycle proof is assigned to T-PRD079-MA/MI before publication and T-PRD039-MA/MI afterwards, never as prerequisites for this local case. | test/homebrew.test.mjs#T-PRD061 | NotRun | |
| T-PRD062 | local | integration | post-review | automated | provider | github-pr-matrix | FR-212; AC-212.6 | F: repeat builds and traverse verifier/gate/descriptor/checksum/docs consumers with one shared Mac asset; stale requests for old CPU filenames, changed manifests or mismatched hashes fail. | test/distribution-channels.test.mjs#T-PRD062; test/release-ci.test.mjs#T-PRD062; test/public-readiness-docs.test.mjs#T-PRD062 packaging readers reject obsolete future Mac assets and nonblocking native gates | NotRun | |
| T-PRD063 | local | integration | post-review | automated | provider | github-pr-matrix | FR-212; AC-212.7 | F: new-version fixture keeps separate real Windows PE and npm payload; installed0.4 and original release metadata/assets/tag are not mutation targets; attempted existing-version replacement is rejected. | test/release-ci.test.mjs#T-PRD063 actual pinned-Go PE preservation and original immutable version/tag/asset replacement rejection; local binary preservation is not native Windows execution proof | NotRun | |

### 5.5 General framework evidence and adoption

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD064 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.1 | F/E: public framework interfaces admit actual automated producer results and declared manual/semi-automated observations with owner/procedure; reuse existing records, reject invented automated execution and competing unbound ledgers. | test/public-readiness-evidence.test.mjs#T-PRD064; test/public-readiness-adoption.test.mjs#T-PRD064 canonical external-system ownership survives plan, report and managed admission, including declared reverse-member/environment bindings | NotRun | |
| T-PRD065 | local | unit | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.2 | E: round-trip all required fields/outcomes; absent case/AC/selector/expected-result/exit/time/host/provenance data is diagnosed; skip, running, cancelled and blocked never normalize to Passed. | test/public-readiness-evidence.test.mjs#T-PRD065 | NotRun | |
| T-PRD066 | local | unit | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.3 | E: reconcile exact expected profile denominator and platform variants; all valid Passed admits that profile only. Empty/missing/extra-conflicting/duplicate/failed/skipped evidence, substituting PR passes for R-PRE, or requiring R-POST/A output before publication fails admission despite suite exit0. | test/public-readiness-evidence.test.mjs#T-PRD066 | NotRun | |
| T-PRD067 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.4 | F/E: independently change source, spec, config, host/toolchain, artifact and required freshness; preserve old bytes/results but reset affected current credit to NotRun; latest failure cannot be hidden by older pass or completion order. | test/public-readiness-evidence.test.mjs#T-PRD067; test/public-readiness-adoption.test.mjs#T-PRD067 reverse members, DEV/STAGING artifact/deployment/native bindings, operation/STAGING companion original clocks/expiry/later failure and declared legacy adoption alias | NotRun | |
| T-PRD068 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.5 | F/E: publisher fixture consumes actual trusted readiness output for exact candidate/artifact; contributor-edited Passed JSON, wrong origin, stale report or missing case dispatches no publish and records precise blocker. | test/public-readiness-evidence.test.mjs#T-PRD068; test/public-readiness-adoption.test.mjs#T-PRD068 explicit declaration binds the combined T-PRD073 publisher/override fixture, not a renamed unit publisher test | NotRun | |
| T-PRD069 | local | unit | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.6 | E: complete prepublication inventory permits only publication readiness; missing/failing later consumers leaves completion non-passing and retains real channel writes; no circular requirement to download unpublished bytes. | test/public-readiness-evidence.test.mjs#T-PRD069 | NotRun | |
| T-PRD070 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.7 | F/E: persist sanitized digested raw/normalized result references and readable report; reconstruct from declared retained artifacts in a fresh home; tamper, expiry/unavailable reference and secret contamination cannot silently pass. | test/public-readiness-evidence.test.mjs#T-PRD070; test/release-ci.test.mjs#T-PRD070 declared same-integration alias to the T-PRD037 complete release-lifetime/as-of reconstruction assertion | NotRun | |
| T-PRD071 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.8 | F/E: execute each missing/skip/stale/wrong-artifact/wrong-platform/interrupted/later-failure variant independently; each blocks current credit, original records remain immutable, and a complete replacement succeeds under its actual identity. | test/public-readiness-evidence.test.mjs#T-PRD071 | NotRun | |
| T-PRD072 | local | unit | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.9 | F/E: use different test IDs and a non-Node/non-GitHub producer shape through trusted adapters with networking denied; same generic schema/currentness rules hold without account/workflow hardcoding or core network client. | test/public-readiness-evidence.test.mjs#T-PRD072; test/public-readiness-consumer.test.mjs#T-PRD072 installed offline core decodes real Python output while host network and process APIs are denied; controlled in-process boundary, not OS isolation | NotRun | |
| T-PRD073 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.10 | F/E: absent/failed evidence blocks managed readiness; explicit user stage override still lets hooks fall through without Passed credit or publication authority; separate configured publisher/provider gate continues to enforce actual controls. | test/public-readiness-evidence.test.mjs#T-PRD073; test/public-readiness-adoption.test.mjs#T-PRD073 explicit captured stage overrides fall through without readiness or publisher credit, including declared installed-independent-consumer alias | NotRun | |
| T-PRD074 | local | integration | post-review | automated | provider | github-release | FR-213; AC-213.11 | P/E: this repository's real critical/PR/release/consumer outputs flow through standard framework interfaces; generated readiness comes from approved inventory and trusted records, not this session's handcrafted aggregate. | procedure: section-12-evidence | NotRun | |
| T-PRD075 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.12 | F/E: independent consumer project with different IDs/selectors/config/non-GitHub producer exercises success, failure, missing/stale evidence and invalidation without framework source edits; distinguish fixture proof from live provider acceptance. | test/public-readiness-consumer.test.mjs#T-PRD075 | NotRun | |
| T-PRD076 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.13 | F/E: adopt supported older records/workflow/spec references and retain exact history/recovery; explicit migration handles schema change; unsupported evidence is unverified, never deleted or silently passed. | test/public-readiness-evidence.test.mjs#T-PRD076 referenced catalog/complete graph reload; test/public-readiness-adoption.test.mjs#T-PRD076 supported legacy adoption preserves original records and grants only new current normalized credit | NotRun | |
| T-PRD077 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.14 | F/D: follow consumer guide in an independent fixture to configure plan, producer, retention and readiness using public interfaces; expose provider enforcement and separate approvals accurately, with invalid configuration failing explicitly. | test/public-readiness-consumer.test.mjs#T-PRD077 installed consumer guidance runs its public coverage, producer, retention and replay examples with real inputs | NotRun | |

### 5.6 Native release prepublication and conversation enforcement

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD079-LX | local | integration | post-review | automated | provider | github-linux-x64 | FR-203; FR-206; FR-213; AC-203.2; AC-206.2; AC-213.3; AC-213.5 | P/E: on the exact authorized release source and pinned baseline, execute unit-first complete applicable Linux regression/static/schema/shared Go checks and deterministic candidate construction; retain case inventory and freeze artifact/metadata identities before native gates. A failed/missing case prevents publication readiness. | procedure: section-11-release-prepublication | NotRun | |
| T-PRD079-WX | local | integration | post-review | automated | provider | github-windows-x64 | FR-203; FR-206; FR-208; FR-213; AC-203.3; AC-206.2; AC-208.2; AC-213.5 | P/N/E: execute complete applicable Windows regression and native PE/PowerShell/cmd/installed-hook lifecycle assertions against the frozen unpublished release bytes; verify runtime/preservation and exact source/artifact reports. No cross-build, public consumer or earlier PR result substitutes for this fresh native prepublication case. | procedure: section-11-release-prepublication | NotRun | |
| T-PRD079-MA | local | integration | post-review | automated | provider | github-macos-arm64 | FR-206; FR-208; FR-212; FR-213; AC-206.2; AC-208.3; AC-212.4; AC-212.5; AC-213.5 | P/N/E: on native arm64 run complete applicable Mac regression, standalone/hook and real isolated Homebrew audit/style/install/upgrade/test/uninstall assertions using the frozen unpublished shared archive; match its digest with Intel, record all case results and reject translation or changed bytes. | procedure: section-11-release-prepublication | NotRun | |
| T-PRD079-MI | local | integration | post-review | automated | provider | github-macos-x64 | FR-206; FR-208; FR-212; FR-213; AC-206.2; AC-208.3; AC-212.4; AC-212.5; AC-213.5 | P/N/E: independently run the corresponding complete native x86_64 regression, standalone/hook and isolated Homebrew lifecycle on the identical frozen shared archive; verify actual Intel runtime and same digest, not ARM metadata simulation or later publication acceptance. | procedure: section-11-release-prepublication | NotRun | |
| T-PRD080 | local | unit | post-review | automated | provider | github-pr-matrix | FR-205; AC-205.1; AC-205.3 | F/E: for owner and external fixture PRs, unresolved conversation count above zero prevents merge readiness despite otherwise passing checks/review; resolved fresh facts remove only that blocker, reopening restores it, and missing/stale conversation facts never imply resolved. | test/public-readiness-ci.test.mjs#T-PRD080; test/public-readiness-observer.test.mjs#T-PRD080 existing same-head resolve/reopen regression | NotRun | |
| T-PRD081 | local | integration | post-review | automated | agent | provider-policy | FR-205; AC-205.1; AC-205.3 | P: after exact disposable-PR/thread authority, verify effective require-all-conversations-resolved policy and actual unresolved/resolved/reopened thread behavior for owner and external PRs. Both keep mandatory CI; owner exception affects only second-human approval. Missing capability/facts is NotRun/Blocked, not a resolved conversation. | procedure: section-8-policy | NotRun | |
| T-PRD082 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; AC-213.1; AC-213.9; AC-213.10; AC-213.11 | F/E: a headless consumer normalizes verified real producer observations and evaluates its declared profile without interactive Copilot receipts or fabricated phase approvals. The verdict grants no external action authority; importing the unchanged origin into a managed workflow still requires its legitimate current cycle/admission. Unverified JSON flags cannot manufacture passing readiness or managed credit. | test/public-readiness-consumer.test.mjs#T-PRD082 | NotRun | |

### 5.7 Machine-readable coverage and framework authoring

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD083 | local | unit | post-review | automated | provider | github-pr-matrix | FR-200; FR-213; AC-200.2; AC-200.3; AC-213.15 | F/D: prepare and parse the versioned PR-description coverage section from supported canonical definitions and existing test declarations, entirely in memory. Diagnose malformed structure, duplicate sections/IDs, unknown versions, orphan references, stale inputs and uncovered ACs. Preserve many-to-many links and profile applicability; references in prose do not create links. Assert no coverage/index/binding/policy files are created and no semantic adequacy, execution credit or consumer CI policy is inferred. | test/public-readiness-inventory.test.mjs#T-PRD083 | NotRun | |
| T-PRD084 | local | integration | post-review | automated | provider | github-pr-matrix | FR-213; FR-214; AC-213.12; AC-213.13; AC-213.14; AC-213.16; AC-214.4 | F/D/E: install into an isolated home and follow shipped skills/templates/helpers for an independent consumer's different IDs/non-Node tests. Prepare coverage/gap feedback in memory; authorized provider fixtures create/update only the owned PR-description section and preserve unrelated text, while absent authority dispatches no write. Refresh after definition edits, retain legacy snapshots/records, and assert no extra coverage files or changes to the consumer's existing CI/branch policy. Actual runner evidence remains separate. | test/public-readiness-consumer.test.mjs#T-PRD084; test/public-readiness-pr-description.test.mjs#T-PRD084 actual authorized create/update, atomic version/body conditions, no-authority/no-write and uncertain-result reconciliation fixtures | NotRun | |

### 5.8 This repository's coverage-metadata guardrail

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD085 | local | integration | post-review | automated | provider | github-pr-matrix | FR-205; FR-214; AC-205.3; AC-214.1; AC-214.2; AC-214.3 | F/D/E: repository-checker fixtures reject missing/empty/malformed/duplicate coverage, missing required AC mappings, wrong source/spec and stale description versions despite otherwise passing tests. Delete/edit at the same head and deliver stale/coalesced events; refresh all current shared keys. Two PRs sharing the actual SHA/context with valid versus missing/deleted coverage cannot overwrite one another; all matching members must pass, while verified distinct keys stay separate. Exercise membership closure/head changes and incomplete pagination. Across all three fixed contexts, simulate counts 997/998/999/1000, prior success, quota rejection and lost POST replies; reserve non-passing capacity, never publish success at/above cutoff or blindly retry, freeze a confirmed capacity error and require fresh-source recovery. An exhausted pre-existing green is reported unenforceable, never claimed blocked. Preserve per-member evidence/author policy, diagnostics, no candidate execution and no sidecar writes. | test/public-readiness-ci.test.mjs#T-PRD085 | NotRun | |
| T-PRD086 | local | integration | post-review | automated | agent | provider-policy | FR-205; FR-214; AC-205.1; AC-205.3; AC-214.1; AC-214.2; AC-214.3 | P: after exact disposable-PR/status/rule authority, observe this repository's required coverage context. Missing metadata prevents normal merge eligibility despite passing tests; valid current metadata permits an otherwise eligible key; same-head deletion restores non-passing state. Observe two approved PRs sharing source SHA and the actual provider-evaluated head/merge association: a genuinely shared key cannot accept one PR's success over another's failure; distinct enforced keys remain independent. Exercise closure/source refresh and an explicitly approved low-budget disposable-context probe of terminal non-passing behavior rather than exhausting 1,000 production slots. Verify diagnostics and owner/external policy without merging a probe or changing consumer CI. | procedure: section-8-policy | NotRun | |

### 5.9 Independent projects and sustained professional structure

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Observe or assert | Implementation | Status | Evidence |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-PRD087 | local | integration | post-review | automated | provider | github-linux-x64 | FR-203; AC-203.8 | F/P: run every declared calculator-project file/assertion through its actual Node command in required PR validation; the initial baseline is eight calculator and three static-contract assertions. A declared added file or assertion executes as well; stale selection, mismatched file/name, missing, failed, skipped or partial project results cannot pass independently of framework success. Keep source/command/exit and namespaced outcomes separate; deliberately failing framework fixtures are not standalone projects. | procedure: section-7-pr-matrix; test/calculator/package.json test command; source-derived scripts/pr-calculator.mjs adapter | NotRun | |
| T-PRD088 | local | integration | post-review | automated | provider | github-pr-matrix | FR-201; FR-209; FR-210; FR-215; AC-201.5; AC-209.1; AC-209.2; AC-209.4; AC-209.5; AC-209.6; AC-210.1; AC-210.3; AC-210.5; AC-215.2; AC-215.3 | F/D: an actual public checker accepts the coherent repository/layout, then owned mutations remove contribution/security navigation, break paths/fragments, mix internal records into reader topics, introduce version drift, omit packaged/installed targets and leak source-only testing policy into shipped generic instructions. Each relevant mutation fails with a specific diagnostic; valid restoration passes. Required docs-only PR coverage runs these assertions. Structure checks do not certify subjective writing or actual live provider enforcement. | test/public-readiness-docs.test.mjs#T-PRD088; existing documentation/static checker public entry points | NotRun | |
| T-PRD089 | local | acceptance | post-review | semi-automated | agent | provider-policy | FR-210; FR-215; AC-210.5; AC-210.6; AC-215.1; AC-215.2; AC-215.3; AC-215.4 | D/P: validate the five-reference primary-source/adoption procedure in section 10 against immutable inspected revisions, original project-specific choices and actual implementation/evidence. Walk the exact published colleague-facing revision and current CI/protection/security/channel routes; report incomplete controls or unexecuted checks without endorsing unpublished changes. No new publication or setting authority is inferred. | procedure: section-10-documents and primary-source comparison in requirements.md | NotRun | |

## 6. Comparable benchmark procedure

The targets are at most 15 minutes for Linux, Windows and Apple silicon, and under 25 minutes for Intel
Mac, measured from the start of the first job of a system to the end of its last one. They are guidance. A
correct result does not fail because it was slow.

```sh
node scripts/validation-benchmark.mjs --baseline "$OWNED_BASELINE_ROOT" --candidate "$OWNED_CANDIDATE_ROOT" --output .test-data/benchmark-evidence --workers 4 --focused "$FOCUSED_ASSERTION_IDS_JSON"
```

It runs both versions with the same tests, tools and number of workers, with cold and warm caches, and
writes `benchmark-comparison.json`. A speedup is reported only for identical tests that all passed. Time
that a job waited for a runner is reported separately.

## 7. PR matrix procedure

1. Open or update a pull request. It needs no local result.
2. Check that one job built the package and that every other job used exactly this package.
3. Check that each system ran its unit tests first, and then every assigned test exactly once. Compare the
   real results with the inventory.
4. Check that the Mac jobs that used Homebrew removed their prefix.
5. On a controlled copy, let a test fail, remove a job, cancel one, skip a required test and take away a
   tool. `Native producer completeness` must fail each time.
6. Edit only the description after the run passed. `CI` must not start again, and the pull request must
   stay ready to merge.
7. Check that the summary names the failed tests and links to the log and the complete report.

A pull request from a fork gets no secrets and no write permission.

## 8. Effective policy and controlled failure procedure

This needs the owner's consent for each write. Never merge a broken change, and never touch `main`.

1. Read the rules that GitHub really applies. A field that you may not read is unknown, not empty.
2. On a pull request made for the test, observe a failing, a missing, a cancelled and an outdated check.
   Merging must be blocked each time.
3. Observe an unresolved, a resolved and a reopened conversation, for a pull request of the owner and one of
   somebody else.
4. For T-PRD086, remove the coverage section without a new commit. The check must fail, and pass again after
   the section is back.

### 8.1 Exact disposable automated procedure

The owner creates a pull request with the branches `readiness-probe/<id>/head` and
`readiness-probe/<id>/base` and a rule that requires `framework/disposable/<id>/coverage` and
`framework/disposable/<id>/validation`. Then the owner starts the workflow *PR policy refresh* with a JSON
request. It must contain exactly `schemaVersion`, `kind`, `id`, `repository`, `repositoryId`, `prNumber`,
`headRef`, `baseRef`, `headSha`, `baseSha`, `mergeSha`, `sourceCommit`, `statusWriterId`, `statusAppId` and
`protectionDigest`. The workflow runs:

```sh
node scripts/pr-readiness.mjs probe --evidence-dir ".test-data/disposable-probe-$GITHUB_RUN_ID-$GITHUB_RUN_ATTEMPT"
```

| Ordered stage | Actual action / expected observation |
| --- | --- |
| Admission | Reacquire all exact provider/request/protection/writer identities; reject mismatches and prior scope history before any POST. |
| Real controlled child baseline/failure | Run actual owned Node TAP fixtures: two passing assertions, then required failure plus passing sibling. Retain exact source/digest, command, times, exit/stdout/stderr; wait for child closure and clean only owned local inputs. Generic kind=fixture is not native acceptance. |
| Normal provider baseline | Write success to both derived disposable contexts on approved head; bounded fresh PR reads must observe normal clean eligibility. Never call merge. |
| Coverage negative | Actual coverage API accepts valid same-head fixture mapping and rejects empty body. Write scoped coverage failure and require fresh blocked eligibility; restore success and clean before validation negatives. |
| Validation negatives | Independently evaluate actual generic failed-required-with-passing-sibling => Failed, missing job => NotRun, required skip => NotRun, missing prerequisite assertion => NotRun. Write failure/pending accordingly and require real blocked observations. Restore clean between variants except the final prerequisite, intentionally non-passing. |
| Disposable capacity boundary | Fixed normal 8/hard 10 budgets, never production slots. At cutoff force terminal error; requesting success reuses confirmed capacity error without a new POST. Require final actual blocked eligibility. |
| Immutable retention | Before each possible effect fsync exact dispatching source/head/request/protection/writer/App/run/attempt. Retain actual response or uncertainty, all clean/blocked observations, generic bundles, original failure and final JSON/NDJSON. Timeout/unknown effects remain NotRun, not safe retry. Leave remote PR/refs/rules/error statuses intact. |

The program can write only these two statuses. It cannot create, change, merge or delete anything else.
The evidence is kept for 90 days.

## 9. Clean native consumer procedure

On Windows and both Macs, after publication:

1. Start with empty folders and no login. Download the public files.
2. Compare them with the digests from the sealed evidence before you unpack or run them.
3. Run procedure **N**, with a real upgrade from the previous public version. Windows uses PowerShell and
   Command Prompt. The Macs also use Homebrew.
4. Verify the npm signature and provenance with the official tool. A matching name alone is no proof.
5. Remove the old package, and check that the hooks still work.

Finding the package in the WinGet community or on a company computer is not part of this.

## 10. Professional documentation procedure

### 10.1 Automated structural regression gate

T-PRD088 runs on every pull request. Each check has a broken copy that must fail for the right reason.

| Contract | Positive and regression proof |
| --- | --- |
| Reader entry points and required guidance | README/docs navigation reaches contribution, support, private security reporting, ownership and releases; remove a destination or navigation edge and require a precise failure. Mere empty files or unrelated links cannot satisfy the route. |
| Canonical topic/specification structure | Reader topics remain separate from `docs/sdlc/<feature>/requirements.md`, `test-plan.md` and `technical-design.md`; invalid role/slug/layout and misplaced internal runtime material are rejected without rewriting historical evidence. |
| Links, heading fragments and distribution navigation | Check source, packaged and installed target graphs; broken deep fragments, missing downstream docs/images and reference-link targets fail. An online-only reference is explicitly identified rather than masquerading as an absent local file. |
| Release/source/platform truth | Current examples match the declared supported release and Node/platform contract; stale version pins, obsolete Mac artifact selection and unsupported claims fail. Unreleased candidate work is labelled, not made public by editing documentation. |
| Repository-only contributor/agent testing policy | Source AGENTS/.github guidance describes finite local sanity, full capable PR coverage and classification/dependency/resource rules. Package/installer output excludes source-only instructions; injecting those defaults into shipped generic assets fails. Other consumers retain their own validation policy. |
| Honest operational and readiness language | Installation integrity is not live Copilot/hook compatibility; monitoring requires actual scheduler/provider-read/running-host capability; source files/CODEOWNERS are not proof of enabled merge controls. Targeted negative fixtures check these adopted claims, not arbitrary prose style. |

### 10.2 Primary-reference and published-experience assessment

For T-PRD089, an agent uses the published `main`, not a local copy:

1. Follow every route of the README: install, first task, help, contribute, report a vulnerability.
2. Compare what the pages say with the current release, checks and settings.
3. Compare the practices in the [reference table](requirements.md#reference-projects) with this repository.
   Name the place where each one is implemented.

Record what you saw, including gaps. A file that describes a rule does not prove that the rule is active.

### 10.3 Existing migration and reproduction procedures

T-PRD045 to T-PRD052 test the documents themselves: moving a specification keeps its approvals and history,
installed links work, the documented commands run, and wrong versions, platforms or file names are found. No
fixture result registers the new paths of older
work items. See [moved documents](../../contributing/documentation.md#moved-documents).

## 11. Authorized end-to-end release procedure

### 11.1 Release-prepublication procedure

1. Start the release for one commit, version and destination, with the owner's consent. Preflight must stop
   before anything is built if an input is wrong.
2. T-PRD079-LX/WX/MA/MI test the files that were built once, in parallel, each with all tests of its system.
3. The upgrade starts from the verified previous public version. Installing the same version again does not
   count as an upgrade.
4. All four reports are verified again, sealed and evaluated. Anything missing, failed or older than 24 hours
   stops the release.

T-PRD034 to T-PRD037 test the unhappy paths with simulated providers: an unclear answer, a partial
publication, a repeated start, different files under the same name, and evidence that expired.

### 11.2 End-to-end completion observation

T-PRD055 observes one real release from its start to the completion evidence. Use a new version. Never
replace a published one. No manual step, repair or token is allowed in between. If a step fails, the failure
stays in the evidence.

## 12. General evidence and self-use procedure

- Use the public functions of a packed framework, not internal files.
- Rebuild the evaluation from the stored evidence in an empty folder, without the original session. Then
  remove or change one input at a time. Each time the verification must fail.
- Repeat it for a project with other IDs, another test tool and no GitHub.
- Prepare the coverage section with the shipped templates, and check that no file was created and that the
  project's CI did not change.

To verify a release after its CI artifacts expired:

```sh
node scripts/release-retention.mjs --archive "$RETAINED_ARCHIVE" --attestation-bundle "$SIGNED_ATTESTATION" --expected-archive-sha256 "$ARCHIVE_SHA256" --expected-bundle-sha256 "$BUNDLE_SHA256" --expected-source-commit "$SOURCE_COMMIT" --expected-release-intent-id "$RELEASE_INTENT_ID" --as-of "$ORIGINAL_AS_OF" --assets-directory "$VERIFIED_ASSETS" --materialize-directory "$NEW_OWNED_RECEIVER"
```

To verify the tests of the public files as well:

```sh
node scripts/release-retention.mjs completion --archive "$COMPLETION_ARCHIVE" --attestation-bundle "$COMPLETION_ATTESTATION" --expected-archive-sha256 "$COMPLETION_SHA256" --prepublication-archive "$PREPUBLICATION_ARCHIVE" --prepublication-attestation-bundle "$PREPUBLICATION_ATTESTATION" --expected-prepublication-archive-sha256 "$PREPUBLICATION_SHA256" --expected-bundle-sha256 "$BUNDLE_SHA256" --expected-source-commit "$SOURCE_COMMIT" --expected-release-intent-id "$RELEASE_INTENT_ID" --as-of "$ORIGINAL_AS_OF" --assets-directory "$VERIFIED_ASSETS" --materialize-directory "$NEW_OWNED_RECEIVER"
```

The expected values must come from somewhere else than the archive. The answer describes the past. It never
permits a new publication.

### 12.1 Joined readiness report procedure

```sh
node scripts/release-report.mjs --manifest-file "$RETAINED_REPORT_INPUTS" --plan-file docs/sdlc/public-readiness/test-plan.md --output-dir "$NEW_OWNED_REPORT_DIRECTORY"
```

| Input field | Required meaning |
| --- | --- |
| `schemaVersion`, `kind` | `1`, `repository-readiness-inputs` |
| `candidate` | Independently selected `sourceCommit`, `testSpecDigest`, and optional common `sourceDigest` / `configurationDigest`; an optional common digest must match every referenced execution |
| `checkpoints` | L/PR/R-PRE/R-POST/A/OBSERVERS maps to `{ id, filename, sha256, size }` references |
| `benchmark`, `protections` | Optional references of the same bounded shape; missing proof is an explicit limitation |
| `releaseHistory` | References retaining each original physical channel/attempt outcome |
| `limitations` | Explicit unavailable/blocked capabilities, not exemptions relabelled Passed |

It writes `readiness.json` and `readiness.md`. Offline it cannot ask a provider, and therefore reports the
results as not verified.

## 13. Test completion criteria

A gate is complete when every case in [its row](#211-explicit-gate-membership) has a current, verified,
passing result for each system, and every test has cleaned up. Report the gates separately. Report what did
not run and why.
