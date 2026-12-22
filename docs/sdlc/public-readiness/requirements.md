# Requirements: Public repository readiness

What this repository must do so that people can trust it, contribute to it and use its releases:
fast local feedback, complete validation of every pull request, a dependable release, and clear
documentation.

- [Test Plan](test-plan.md): T-PRD001 to T-PRD089
- [Technical Design](technical-design.md)

These are the current requirements. Results are not recorded here: look at the CI run of a commit or
the evidence files of a release.

## Outcome

- A contributor gets a useful answer on their own computer in a short time, without special tools.
- Every pull request is tested completely on Linux, Windows, Apple silicon and Intel Mac.
- One deliberate start by the maintainer builds, tests, publishes and verifies a release.
- A reader finds the page for their task.
- Execution evidence and readiness are functions of the framework that any project can use. This
  repository is one user of them, not a special case.

No test, supported behavior, security control or release check is removed to improve a time or to
get a green result.

## Observed starting point

Observed on 2026-10-15, before this work. It explains why the requirements exist. It is not the
current state.

| Area | Observation |
| --- | --- |
| Pull requests | Complete tests ran only on Linux. Windows and macOS ran a short profile. |
| Skipped tests | Conditions for system and tools skipped Homebrew, Windows hooks, the launcher and others, and nothing reported it. |
| Merging | `main` had no protection. A failed job did not prevent a merge. |
| Speed | A complete local run took 44 minutes on Linux and 114 on Windows. One test file caused most of it. |
| Release | Checks, publishing and acceptance were separate manual steps. |
| Evidence | A release did not need a complete list of test results from every system. |
| Documentation | Development records were mixed with guides for readers. There were no pages for contributors, support and security. |

## Requirements and requirement-specific definitions of done

### FR-200: Define complete, executable validation coverage

Maintain one authoritative inventory connecting shipped behavior and existing
automated assertions to their actual execution locations.

**Definition of Done**

- AC-200.1: Account for every existing Node test and every shipped CLI,
  installer, launcher, hook, packaging/release utility and supporting
  Go/Python/Ruby/shell validation surface. Identify direct tests, actual process
  tests, fixture-only tests and untested behavior separately.
- AC-200.2: Each required case has an executable selector or exact automated
  procedure, platform/architecture, prerequisites and checkpoint. Every current
  skip condition has an owner and an explicit coverage disposition.
- AC-200.3: Newly added tests/utilities cannot silently disappear from the
  required inventory. Missing, duplicate, stale or unmapped required coverage
  fails validation.
- AC-200.4: An assertion passing through a mock, cross-build or metadata check
  cannot satisfy a requirement for native execution or public-client acceptance.

### FR-201: Make the local development loop fast and useful

Use local execution for early defect detection without requiring every
contributor to reproduce all hosted environments before opening a PR.

**Definition of Done**

- AC-201.1: Document fast, impacted/targeted and full commands, including when
  each is appropriate. The default local gate runs only the explicit critical
  sanity selection, unit tests first, with relevant cheap static checks.
  Targeted/affected checks are an explicit development/debugging choice, not a
  way to add every feature regression to the default local gate. Full local
  execution remains opt-in; complete applicable PR validation remains mandatory.
- AC-201.2: The critical set is limited to representative checks that the system
  starts and its essential CLI, persistence, installation, authority and evidence
  contracts work. Its finite membership, count budget and addition rationale are
  explicit and reviewable. A test does not become critical merely because it is
  automated, local, pre-review, in a unit file or associated with this increment.
  Required feature, platform, packaging and distinct failure-path coverage
  stays required in PR rather than being relabeled critical. A narrow sanity
  result never claims complete feature or release acceptance.
- AC-201.3: Failure, cancellation and partial completion produce explicit
  non-success outcomes and retained diagnostics.
- AC-201.4: Measure timing against advisory goals on a recorded reference
  environment with case inventory, toolchain, resources and worker limits.
  Measure the actual default command, not only selected callback durations.
  Criticality and correctness take priority over speed; use representative
  sanity checks rather than silently deleting important assertions to meet a
  target. Moving exhaustive coverage to PR is a declared placement change,
  not a same-inventory speedup. Unexpected local-suite growth must be detected.
- AC-201.5: Provide repository-local contributor and agent instructions defining
  exactly how new and changed tests are classified: criteria for critical
  membership, PR-only default, explicit targeted use, required capabilities,
  independent logical group, dependency/shared-resource declarations, owner,
  and the checks used to validate that classification. Adding a test must not
  silently expand the critical gate or disappear from complete PR coverage.
  These policy choices and instructions belong only to this repository; they
  are not installed, exported or imposed as framework defaults on other projects.

### FR-202: Remove avoidable serial test execution

Exploit safe case, file and job independence instead of only increasing worker
counts.

**Definition of Done**

- AC-202.1: Measure the actual critical path before selecting optimizations.
  Partition independent work with bounded, resource-aware concurrency while
  retaining every required assertion and test identity.
- AC-202.2: Shared environment variables, module patches, registries, filesystem
  fixtures and package-manager prefixes cannot race between concurrent cases.
  Stateful scenarios preserve their necessary internal ordering.
  Windows body owners request literal capacities 15/15/15/7. Assign a complete
  dependency/exclusive-resource-connected component only where every root's
  minimum slots fit that destination; reject with BUDGET if none can admit it.
  Affinity coassignment must also fit the actual destination capacity.
- AC-202.3: Compare baseline and candidate under the same selected assertions,
  runtime, platform, resources and concurrency conditions. Report elapsed time
  and pass/fail/skip counts; do not infer speedup from unlike environments.
- AC-202.4: Preserve real storage, durability, retention-limit, concurrency,
  recovery and cleanup tests. Do not replace necessary integration behavior with
  cheaper mocks, reduce exhaustion boundaries, or hide flaky failures.
- AC-202.5: Partition tests into explicit logical execution groups with declared
  independence, dependencies and shared-resource constraints. Independent groups
  can execute in isolated processes even when their tests originate in the same
  file. Genuine dependent scenarios and their necessary ordered steps remain
  sequential. Every required assertion belongs to the complete execution plan
  exactly once; missing, overlapping or cyclic assignments are diagnosed.
- AC-202.6: Local and PR execution use a bounded, resource-aware ready-work pool.
  Capacity released by a completed independent group is available to remaining
  runnable groups; a fixed split must not leave workers idle while independent
  work is queued. Nested producers share the same aggregate resource budget,
  and declared minimum/exclusive resources are acquired before timed work starts.
- AC-202.7: Demonstrate actual overlap of independent groups and correct ordering
  of dependent groups through original process/timing evidence, locally and in
  the applicable PR environment. Report worker utilization, critical-path and
  remaining serial-tail measurements. Configured concurrency or valid YAML is
  not execution proof and is not advertised as full optimization. Retain the
  performance targets for each complete logical native PR lane: Linux, Windows
  and Apple Silicon each at most 15 minutes (900 seconds), and Intel macOS
  strictly under 25 minutes (1,500 seconds). By owner decision these targets are
  not gates: elapsed time alone cannot block complete passing correctness
  evidence, in native admission and in the trusted PR validation status. Report
  actual spans and unmet targets as diagnostics. This does not change command
  watchdogs, resource allowances or required assertions.
  Include toolchain setup, required tests/procedures, evidence retention and
  owned-resource cleanup.
  If a lane has parallel required parts, measure from the earliest part's worker
  start to the latest part's completion; timing one part alone does not satisfy
  this target. Report provider queueing separately without hiding a queued part
  inside an otherwise running lane.
  Windows runtime-observer preparation may use a longer finite allowance for
  cold shell startup; five seconds is not a product requirement. Keep
  compilation/readiness separately bounded, retain the actual target
  observation/capture/termination deadlines and affirmative compiler cleanup,
  and include all preparation in the complete lane measurement. A longer setup
  allowance does not authorize retries, unknown-cleanup success or omitted
  assertions.
- AC-202.8: Required tests use small deterministic functional fixtures, with a
  couple of representative examples per behavior instead of hundreds or
  thousands of equivalent dummy executions or refreshes. Replace the former
  2,265-definition catalog and 550-refresh stress workloads without removing
  checks for unit ordering, invalid evidence, incomplete results, checkpoint
  isolation, retention, archival integrity or stale-observation rejection.
  Other synthetic volume is justified only by a real protocol, pagination or
  storage boundary and uses the smallest data needed to cross that boundary;
  it does not justify repeatedly executing equivalent test cases. This changes
  test workload, not production limits, durability, native-platform coverage,
  immutable historical evidence or release acceptance. Report actual new lane
  times rather than assuming a speedup.

### FR-203: Require complete PR validation without trusting local claims

Every contribution must receive the required evidence from GitHub runners before
merge, even when its author ran nothing locally.

**Definition of Done**

- AC-203.1: Pushes to a branch with an open PR, new PRs and relevant updates
  automatically run the complete required PR validation for the current
  candidate. A first PR cannot depend on a contributor's local result.
  A completely acquired empty in-scope PR membership is a successful idle
  reconciliation operation, not passing validation. Retain `NotRun` and explicit
  no-work evidence without publishing statuses. Incomplete acquisition, errors
  and blocked required PRs must not receive that idle-operation success.
- AC-203.2: Linux, native Windows and native macOS jobs execute their applicable
  substantive tests and utilities, not just command-smoke tests. Windows x64,
  Apple Silicon macOS and Intel macOS native coverage is required. The Test Plan
  defines exact supported runner/toolchain versions and case assignments.
  Linux validation covers shared framework/CLI, filesystem, Git, tooling and
  applicable shell behavior on the hosted development environment; it does not
  add a supported Linux standalone distribution.
- AC-203.3: Required native Windows jobs provision the real launcher and required
  toolchains; required macOS jobs exercise actual Homebrew and shell behavior in
  isolated owned prefixes. The applicable Go tests and schema tooling execute.
- AC-203.4: One stable required result aggregates the complete expected job/case
  inventory for the exact PR candidate. Failure, cancellation, missing jobs,
  unexpected skips and unavailable required capabilities cannot produce success.
  Parallel producer parts are independently required, source/artifact-bound
  executions; a passing framework part cannot substitute for a missing native
  package-manager procedure or its cleanup evidence.
- AC-203.5: Sharding and change-aware selection never omit required functional
  coverage. Required security/install cases are assigned explicit required jobs
  rather than silently moved to non-blocking schedules. Unnecessary stress
  repetition is replaced under AC-202.8, not hidden in another required lane.
- AC-203.6: Uploaded sanitized reports expose exact commands/selectors, toolchains,
  case results, skips and source identities, including partial/failing runs.
  PR authors and approvers can inspect test successes, failures and unexecuted
  required cases through the normal pipeline UI, with per-platform totals,
  failure diagnostics and links to complete per-test reports/logs. Do not
  require a custom dashboard or silently hide outcomes because a summary is
  size-limited.
  Status-publication uncertainty retains a small sanitized predicate, actual
  safe provider IDs/counts and acquisition classification, not raw errors,
  credentials, signed URLs or headers.
- AC-203.7: Every automatable code test that requires capabilities unavailable on
  the normal contributor machine has an explicit required PR runner/group and
  reproducible pinned setup. This includes authentic signature-verification
  fixtures, native platforms and specialized tools. CI provisions the approved
  inputs or fails that required gate with an actionable diagnostic; missing
  local inputs do not block the small local sanity gate and missing PR inputs
  cannot silently pass through a skip. PR validation includes the critical tests
  as well as the rest of the applicable suite. Tests of publishing and provider
  administration use safe isolated fixtures or separately authorized trusted
  probes; ordinary untrusted PR code never publishes a release, changes live
  repository policy or receives those privileges. Actual public-release
  acceptance remains after an authorized publication, not fabricated from
  unpublished candidate bytes.
- AC-203.8: Independently packaged test/example projects in this repository have
  explicit required PR commands and actual reported outcomes when they contain
  real project tests. Keep their assertion namespaces and totals distinct from
  framework tests. Merely inventorying an independent fixture project is not
  execution or a pass; intentionally failing inputs remain exercised by their
  owning regression scenarios rather than being mistaken for standalone suites.

### FR-204: Keep untrusted PR execution unprivileged

Strong validation must not expose publication or repository-administration
authority to contributor code.

**Definition of Done**

- AC-204.1: Fork PRs run the safe required test matrix without publishing
  credentials, OIDC publication permissions, production deployments or access to
  a maintainer's installation.
- AC-204.2: No privileged workflow checks out or executes untrusted PR code.
  Artifacts, caches and workflow handoffs cannot transfer unverified executable
  data from a PR into a privileged publishing job.
- AC-204.3: External-action dependencies and workflow permissions have an explicit
  trust policy. Static checks enforce the adopted policy, not merely the
  presence of workflow files.
- AC-204.4: Fixtures install/uninstall only in owned isolated homes/prefixes and
  clean their exact resources. No test modifies OS, corporate IT, account or
  shared package-manager policy to obtain a pass.

### FR-205: Enforce merge guardrails in GitHub

Required tests must be real merge prerequisites, not advisory green decorations.

**Definition of Done**

- AC-205.1: Define and verify the effective `main` branch rules: PR requirement,
  current required checks, required review policy, stale-approval handling and
  conversation resolution. The confirmed solo-maintainer policy requires
  maintainer review of external contributions; an owner's own PR does not require
  impossible self-approval or an additional human approver. All mandatory CI
  checks still apply to owner PRs. Specify how provider controls and documented
  maintainer responsibility implement that distinction without claiming that a
  global review toggle enforces an author-specific rule it cannot express.
  Include this repository's required coverage-metadata check from FR-214;
  installing the framework elsewhere must not impose that repository policy.
  For the release candidate, retain the owner-selected strict `Native producer
  completeness` branch check from GitHub Actions App `15368`. Restore the three
  framework branch-protection guards after RC; deferring those settings does not
  waive independent successful release-source validation/approval/coverage proof.
- AC-205.2: Direct pushes, force pushes, deletion and administrative bypasses
  follow the explicitly approved policy. Do not silently exempt maintainers.
  The current owner policy permits zero bypass actors, including no PR-only
  administrator exception. GitHub enforces permissions, approvals and branch
  protections; the release helper does not independently audit that policy or
  hidden actor lists. Normal required validations apply equally to owner and
  contributor PRs. Provider enforcement does not turn missing or failing checks
  into passing release evidence.
- AC-205.3: Verify that a failing, missing, stale or skipped required result
  prevents merge. Source configuration alone does not prove provider enforcement.
- AC-205.4: Document unavailable account-tier controls and owner actions
  truthfully. Repository settings, trust relationships and access changes require
  explicit scoped approval before applying them.
  Distinguish inaccessible classic protection from effective native branch rules
  available through existing Metadata-read access. A complete validated rule read
  can establish conversation enforcement only from a genuine native
  `pull_request.required_review_thread_resolution: true`; false, absent,
  malformed, duplicated or incomplete rules cannot supply passing enforcement.
  Complete provider pagination may follow the selected repository's canonical
  name/ID route aliases only; preserve the exact resource, filters, proof scope,
  trusted origin/API prefix, cycle rejection and acquisition limits.

The observer adopts changed test machinery per pull request, not through a repository-wide setting:

- Unchanged definitions are taken from the protected `main`. Changed ones count only after the
  maintainer approved the current commit on GitHub. The owner's own proposal needs no
  self-approval.
- The observer runs only code from `main`. It reads the definitions of the candidate as data.
- An authenticated GitHub download may redirect to its own storage address for this one download. No
  credentials are forwarded, and the digest is still verified.

### FR-206: Provide one automated, authorized release flow

After the chosen maintainer release trigger, the pipeline owns the complete
approved release sequence without manual glue or repeated per-job intervention.

**Definition of Done**

- AC-206.1: Validate the source/version/tag, destination, toolchains, required
  settings, authority and channel prerequisites before irreversible publication.
  Missing `RELEASE_REPOSITORY` or equivalent configuration fails early and clearly.
  GitHub workflow/environment permissions authorize entry; release does not
  duplicate collaborator-permission, classic-protection or ruleset-schema audits.
  It still binds the exact dispatch/ref/workflow SHA to current protected `main`
  and requires successful `framework/validation`, `framework/approval` and
  `framework/coverage` statuses on that source or its one accepted merged-PR head.
  A Native check alone is not source-validation credit. No inferred empty bypass
  list, policy snapshot, extra privileged credential or independent policy-pass
  claim is permitted. Actual hosted release acceptance remains NotRun.
- AC-206.2: Complete required candidate checks, deterministic packaging and native
  gates before publication. Publish one immutable, source-bound package/bundle
  to the approved npm and GitHub destinations without rebuilding between channels.
  The macOS distribution uses the single shared artifact required by FR-212.
  Generate the Windows tester handoff only after mandatory native validation;
  sealed-bundle replay must accept that bound handoff without relaxing native
  evidence, immutable-byte or generated-prompt validation.
  Retained replay inputs store identical source snapshots once and reconstruct
  each complete native definition for verification. Preserve the archive size
  limits and every original native result.
  Signed-material retention and historical verification must open the selected
  archive, bundle and independently pinned optional trust root using the caller's
  path context, even when the verifier subprocess uses another working directory.
- AC-206.3: Automatically invoke required postpublication acceptance with the
  exact saved artifact IDs/digests and source. No separate manual workflow
  dispatch or unpublished-GitHub-assets surprise remains.
- AC-206.4: A PR never publishes. Preserve token-free npm trusted publishing and
  exact caller/environment checks; missing permissions/trust are explicit
  preflight findings, not token fallback or policy-bypass instructions.
  Both GitHub OIDC request fields reach the actual npm subprocess; unrelated
  inherited credentials remain excluded.
- AC-206.5: The trigger/approval policy is confirmed before implementation.
  One explicit maintainer release start is the confirmed entry point; the
  remaining approved sequence is automated without separate manual acceptance
  dispatches. Automation does not imply automatic merge, automatic version
  selection, unrestricted future publication authority or automatic PROD
  deployment.

### FR-207: Make release retries and outcomes reliable

Handle eventual consistency and partial cross-channel publication without
misreporting success or duplicating irreversible effects.

**Definition of Done**

- AC-207.1: Publication/readback retries are bounded, observable and appropriate
  to registry propagation. A failed verification window distinguishes an actual
  failed publish from a publish whose outcome needs reconciliation.
- AC-207.2: Reconcile existing version/tag/release/assets/run attempts before
  retrying. Identical immutable content can resume safely; conflicts fail without
  overwriting assets, moving tags or changing an existing version.
- AC-207.3: Retain exact per-channel and per-job results when npm and GitHub do
  not complete together. Recovery never claims transactional rollback.
- AC-207.4: Overall release success requires all required publication and
  acceptance results, including exact byte identity and required provenance.
  Failed, missing, skipped, unavailable or unverified required checks block it.
  Apply the execution-evidence and readiness contract in FR-213 rather than
  treating a green workflow summary as proof of complete coverage.
- AC-207.5: Preserve and explain historical failures. Provide actionable final
  diagnostics and execution links without credentials, raw tokens or signed URLs.
  Native read-transport diagnosis retains only fixed known codes and safe actual
  origin/protocol/method context. Classified transient request acquisition may
  retry twice within its original deadline and binding, never a mutation,
  unknown error, denied/limited HTTP response, cancellation or proof gap.

### FR-208: Verify published installation on supported platforms

Detect installation and upgrade failures automatically on clean native consumers
instead of relying on the developer's Windows machine.

**Definition of Done**

- AC-208.1: Required native consumers anonymously fetch the exact release with
  empty caches, verify external descriptor/checksums and package inventory before
  execution, and retain candidate-bound results.
- AC-208.2: Cover the applicable install, doctor, idempotent update, upgrade from
  compatible earlier installations, hooks, ordinary uninstall and explicit clean
  migration/purge scenarios while preserving unrelated content. Ordinary update
  recognizes supported ownership data, not a previous-version whitelist or
  semver-order gate; unknown owner/schema or malformed/unprovable ownership
  fails without destructive fallback. Use an authentic prior public CLI to
  establish representative old-install proof, then the verified new package's
  updater and updated installed CLI/doctor. Controlled ownership-format fixtures
  with representative version labels are not historical binaries; old updaters
  need not understand future package layouts. Explicit purge is a separate destructive
  reinstall, never an automatic upgrade remedy. This clarifies preserved core
  AC-045.8/10 and T-42; it adds no new readiness case or historical-binary
  acquisition requirement.
- AC-208.3: Exercise real supported standalone shells, npm lifecycle and native
  Homebrew install/upgrade/test/uninstall. Do not call an install/test/uninstall
  sequence evidence of upgrade if upgrade was not executed.
- AC-208.4: Assign unavailable native architectures, WinGet community/client
  acceptance and corporate-managed-device checks explicit dispositions. A
  platform skip is not silently accepted as complete support. Native Intel
  lifecycle is now a required PR/release result, not the previous metadata-only
  non-blocking limitation.
- AC-208.5: Verify required provenance against the exact source, workflow and
  artifact digest. Distinguish semantic metadata checks from cryptographic
  signature/certificate/transparency verification.

### FR-209: Organize documentation by audience and topic

Separate product documentation from internal development records.

**Definition of Done**

- AC-209.1: Provide a concise documentation landing page and navigable topics for
  getting started, installation/update/troubleshooting, usage, architecture,
  integrations, contributing/testing, and release/maintenance.
- AC-209.2: Canonical internal development artifacts follow exactly
  `docs/sdlc/<feature-name>/requirements.md`, `test-plan.md` and
  `technical-design.md`, using stable, descriptive feature slugs.
- AC-209.3: Migrate the root framework documents and existing feature documents
  without losing their IDs, content, approval history or evidence. Define the
  existing core framework location as `docs/sdlc/core-framework/`; retain the
  existing descriptive feature names under `docs/sdlc/`.
- AC-209.4: Update all inbound/outbound links, anchors, packaged documentation,
  generator references, checks and registered artifact locators. No stale path
  becomes silently authoritative or forces a historical evidence rewrite.
- AC-209.5: Keep generated evidence and large operational logs out of reader-facing
  documentation. Explain historical implementation records as such.
- AC-209.6: Automated checks reject broken local links/anchors and invalid
  canonical layout. Documentation-only PRs still execute relevant checks.

### FR-210: Present a professional contributor and maintainer experience

The public entry points must accurately explain how to use, contribute to and
maintain the project.

**Definition of Done**

- AC-210.1: README, documentation navigation and metadata agree on current
  supported versions, platforms, commands and release status; remove stale
  examples and unqualified readiness claims. Verify navigation separately in
  source, packaged and installed layouts; essential offline guidance must have
  a shipped target or an explicitly identified online reference.
  README and ordinary reader guides link to the repository's Releases instead
  of hardcoding a framework release version. Installation uses `@latest` or an
  explicitly reader-selected version. Required runtime constraints, schema/API
  versions, reproducible release inputs and immutable release history remain
  accurate in the documentation that needs them.
- AC-210.2: Provide discoverable contribution, support, security-reporting,
  ownership/review and change/release guidance appropriate to this personal
  third-party OSS project.
- AC-210.3: Explain local/PR/release gates, expected failure diagnostics,
  supported environment requirements and how contributors reproduce CI.
  Provide a safe installation, installed-entry doctor, restart and disposable
  repository first-use journey. Distinguish installation integrity from actually
  observed Copilot/hook compatibility; identify tested versions and unverified
  combinations. Monitoring claims state the real scheduler, provider-read and
  running-host prerequisites rather than imply the offline CLI starts a timer.
- AC-210.4: Classify any security/governance work already covered by proposed
  FR-054 requirements before implementation; adopt the relevant work explicitly
  rather than duplicate specifications or silently expand this increment.
- AC-210.5: Public reader entry points distinguish published supported behavior
  from unreleased source and provide clear installation, usage and contribution
  paths. Keep transient test counters, internal work-item bookkeeping and
  implementation-recovery problems out of the public landing-page experience;
  retain their truthful evidence in the internal readiness records instead.
  README presents four compelling, truthful value bullets followed immediately
  by its explanatory image. Its capability table includes only implemented
  framework features, supported by source/documentation; host-agent chat/session
  restoration, review execution and external control infrastructure are not
  presented as framework-provided capabilities.
- AC-210.6: A professional/share-ready assessment identifies the exact published
  branch/revision and verifies its documentation links, current required CI,
  effective merge controls, usable private security route and released-channel
  claims. Unpublished source improvements or local tests alone are not an
  endorsement of what colleagues will see at the public repository URL. State
  missing evidence and deferred controls rather than promise universal or
  "strictest practices" certification.

### FR-211: Prove readiness through actual failure and success paths

Do not equate a prettier repository or valid YAML with working guardrails.

**Definition of Done**

- AC-211.1: Demonstrate failure propagation through the public runner, a missing
  required matrix/shard result, an unexpected skip, a platform prerequisite gap
  and a blocked merge using safe controlled tests or an authorized provider test.
- AC-211.2: Demonstrate release preflight failure before publication, recovery
  after an uncertain/partial publish and acceptance failure without false overall
  success. Controlled fixtures do not impersonate a live publication.
- AC-211.3: Obtain an actual successful candidate-bound PR matrix and an expressly
  authorized end-to-end release rehearsal before declaring the new flow ready.
  Do not republish or replace immutable 0.4.0 content for this purpose.
- AC-211.4: Produce a concise readiness report with timing measurements,
  coverage reconciliation, effective protection evidence, release outcomes and
  explicit remaining limitations. No claim of bug-free software or impossible
  guarantee against future third-party outages is made.

### FR-212: Ship one macOS artifact for Apple Silicon and Intel

Replace the two architecture-specific macOS archives in a future release with
one architecture-neutral archive containing the shared JavaScript payload and
shell launcher.

**Definition of Done**

- AC-212.1: Each future release publishes exactly one macOS standalone archive,
  clearly named for macOS rather than a single processor architecture, for
  example `ai-sdlc-framework-<version>-macos.tar.gz`. Users and automation do not
  need to choose between separate arm64 and x86_64 downloads.
- AC-212.2: The archive contains one copy of the shared payload and launcher,
  not nested copies of the old archives. It is not described as a Universal 2
  Mach-O binary. Node.js is not bundled; native Node.js 22+ remains required.
- AC-212.3: The shared installer/launcher supports native Apple Silicon and
  Intel Macs, validates the actual host and selected Node runtime, and rejects
  unsupported or incompatible execution before installation changes. Combining
  the download does not relax native-runtime or integrity checks.
- AC-212.4: Mandatory PR and release validation exercises the same exact macOS
  artifact bytes and digest natively on both arm64 and x86_64. Passing one
  architecture, cross-validation or Rosetta execution cannot substitute for
  required native coverage on the other.
- AC-212.5: Homebrew uses the same verified macOS archive URL and checksum on
  both architectures while selecting the appropriate native Node dependency.
  Both native consumer paths retain the lifecycle checks required by FR-208.
- AC-212.6: Deterministic packaging, manifests, checksum verification, release
  gates, consumer checks and documentation consistently represent the shared
  artifact and both supported architectures. No component still requires a
  missing architecture-specific archive.
- AC-212.7: Windows retains its separate distribution and native `.exe` launcher;
  the cross-platform npm package remains available. This change applies only to
  a future release: existing published 0.4.0 assets, checksums and tags remain
  immutable.

### FR-213: Provide framework-native execution evidence and readiness

Any SDLC using the framework must be able to produce durable, independently
checkable evidence of what actually ran and use it as an input to configured
validation checkpoints, PR readiness and release decisions. Requirements, Test
Plans and Technical Designs describe the agreed work; their existence, approval
or manually edited status is not evidence of successful test execution.

**Definition of Done**

- AC-213.1: Reuse and integrate the existing test-result, evidence and release
  bundle mechanisms rather than introducing a second competing ledger.
  Expose the capability through the supported framework interfaces for consumer
  projects. Automated execution adapters retain individual case outcomes from
  local checks, CI, release gates and postpublication consumers. Declared
  manual/semi-automated cases retain their actual procedure, owner, observed
  outcomes and evidence without pretending an automated runner executed them.
- AC-213.2: Each case result identifies its test/acceptance criteria, executable
  selector or procedure, actual outcome, expected-result evaluation, command
  exit, execution time, native platform/architecture/toolchain, checkpoint and
  source run/job/attempt where applicable. Record `Passed`, `Failed` or `NotRun`;
  retain skip, pending, running, cancelled and blocked diagnostics separately
  without treating them as passes.
- AC-213.3: Reconcile results against the complete expected inventory from the
  current Test Plan, including required platform/architecture variants. Every
  required case must have matching valid `Passed` evidence. Missing cases,
  missing shards/jobs, an empty denominator, conflicting results, unexpected
  skips and unavailable required capabilities prevent a passing readiness
  verdict. Zero reported failures or a successful job exit alone is insufficient.
- AC-213.4: Bind evidence to independently established tested source/content,
  test specification, configuration, execution environment and artifact digests,
  including required freshness. Preserve original outcomes and attempts
  immutably. Changed inputs invalidate affected current credit to `NotRun`;
  historical passes cannot hide a current failure or substitute for unexecuted
  tests. Missing evidence is unverified, not an invented failed execution.
- AC-213.5: Before irreversible publication, automatically verify and retain a
  prepublication readiness report proving that all required checks for the
  exact candidate/artifact have valid passing evidence. A consumer can wire
  the framework's readiness verdict into its publisher entrypoint to reject
  incomplete, stale, mismatched or failed required evidence. Do not trust
  contributor-authored status JSON as independent execution proof.
- AC-213.6: Keep prepublication readiness separate from release completion.
  Public-download, published-package integrity/provenance and clean-consumer
  checks can run only after the relevant publication and must all pass before
  declaring the release complete. A failed postpublication check records the
  actual partial publication state; it does not fabricate a rollback or erase
  the failure.
- AC-213.7: Retain sanitized machine-readable results and a generated readable
  summary in the consumer's declared evidence location, with explicit retention,
  digest bindings and references to the actual executions and artifacts.
  A maintainer on a clean machine must be able to retrieve and verify readiness
  from the retained evidence and authoritative project specifications, without
  the originating Copilot session, ephemeral test folders or remembered claims.
  Show required/passed/failed/not-run totals, capability/applicability dispositions
  and blockers separately for each checkpoint. Never label an exemption as a pass.
- AC-213.8: Prove that a missing case, required skip, stale source/specification,
  wrong artifact/platform, incomplete run and later failure cannot obtain a
  passing gate. Also prove that a complete matching passing inventory permits
  the authorized next step. Failure evidence and interrupted output remain
  available; resuming/retrying never rewrites the original record.
- AC-213.9: The framework contract is independent of this repository's test
  names, language, workflow layout and GitHub account. Use the consumer's Test
  Plan, requiredness, applicability and environment configuration; support
  normalized results from its selected runners/providers through trusted
  adapters. Preserve the offline, dependency-free core and existing provider
  boundaries rather than adding an implicit network client.
- AC-213.10: Keep evidence, readiness and action authority distinct. Framework
  findings remain advisory/uncredited under explicit lifecycle overrides and
  never become a tool veto. An override cannot manufacture `Passed` evidence or
  release authority. Real CI/repository/publisher controls may enforce a
  consumer's configured gate, and their actual enforcement is reported
  separately from the framework's readiness assessment.

- AC-213.11: As acceptance of this general capability, wire this repository's
  local critical checks, full native PR matrix,
  release gates and postpublication acceptance to the supported framework
  evidence interfaces and readiness rules. Retain provider execution evidence
  as required by AC-213.7; a session-local handcrafted aggregate is insufficient.
  Exact-source retention permits only maintainer-controlled, explicitly listed
  dummy credential values, never a fixture/file/URL/host-wide exemption.
  Evaluate every credential-bearing field independently; changing a dummy value
  or mixing it with an unapproved value must fail source safety. Preserve
  unconditional real token/private-key checks and run source safety in required
  PR CI before native execution.
  Produce its generated readiness report from its actual Test Plan
  and retained execution records. Its PR and publisher controls enforce the
  configured required results without repository-specific shortcuts that other
  consumers cannot use.
- AC-213.12: Demonstrate the same public contract in an independent consumer
  project fixture with different test IDs, selectors, configuration and
  execution/result inputs. Show success, failure, missing/stale evidence and
  invalidation without changing framework code for that project's identity.
  Provider-neutral behavior must be exercised beyond this repository's Node/
  GitHub-specific report shape; fixtures do not claim live provider acceptance.
- AC-213.13: Preserve existing consumer records, workflow recovery, specification
  references and historical outcomes during adoption. Any evidence/schema
  transition has explicit compatibility and migration behavior; old unsupported
  evidence remains unverified rather than being silently credited or deleted.
- AC-213.14: Document how another project configures its Test Plan, integrates a
  test producer, retains evidence and consumes readiness in CI/release.
  Clearly distinguish reusable framework behavior, this repository's own
  policy, provider-enforced controls and separately authorized external actions.
- AC-213.15: Define a small, versioned, machine-readable coverage section in
  the PR description, connecting requirement/AC IDs, planned tests and their
  canonical specification/source identities. Generate and inspect it from the
  user-authored Requirements/Test Plan and existing test declarations without
  creating additional coverage, index, binding or policy files in the consuming
  repository. Identify uncovered ACs explicitly. Report declared traceability
  separately from semantic test adequacy and actual execution; neither a mapping
  nor an author's status field proves tests passed. This reusable format/helper
  does not impose CI/CD enforcement on consumer repositories.
- AC-213.16: Deliver the format's schema/example, authoring templates,
  native phase-skill/focused instructions and supported creation/inspection
  helpers as framework functionality. Help users find coverage gaps and prepare
  the PR-description section in memory; include or refresh it during separately
  authorized PR creation/update while preserving unrelated description text.
  A clean independent consumer must use the shipped guidance/interfaces without
  inventing a format, hand-copying a matrix or adding coverage files. Consumers
  choose their own CI/CD adoption; no helper or installation silently installs
  a required check, changes branch rules or grants PR publication authority.

### FR-214: Require PR coverage metadata in this repository's CI

Make declared requirements-to-tests coverage a mandatory PR guardrail for
`urmich/ai-sdlc-framework`. This is this repository's CI/CD policy, not a rule
the installed framework imposes on all consumer repositories.

**Definition of Done**

- AC-214.1: Implement a repository CI tool/check that reads the coverage
  section from the actual PR description and validates it against the current
  canonical Requirements/Test Plan. Missing, empty, malformed, inconsistent
  or stale metadata and missing required AC mappings cannot produce a passing
  check even if all executed tests pass. No generated coverage file is required
  or accepted as a substitute for the PR metadata.
- AC-214.2: Re-evaluate on PR creation/reopening, source updates and description
  edits, including deleting coverage without changing the commit. Bind the
  result to the actual PR source/specification and description version; an old
  event or earlier passing result cannot silently validate changed metadata.
  Where GitHub shares a repository/SHA/context status across PRs, reconcile all
  affected PRs rather than let one overwrite another's verdict. Preserve a
  non-passing outcome before status-write capacity is exhausted; capacity
  recovery requires a separately authorized fresh source identity, not leaving
  old success in place or bypassing the guardrail.
  Required-check behavior and current merge eligibility are verified in GitHub
  after separately authorized configuration, not inferred from workflow YAML.
- AC-214.3: Show the coverage verdict and actionable missing/invalid/uncovered
  requirement, AC and test identities in the native PR/Actions UI. Demonstrate
  missing-coverage failure and complete-matching-coverage success, separately
  from actual test outcomes. Checks are deterministic, require no pipeline LLM,
  and do not execute PR description text or untrusted candidate code with write
  privileges.
  Explain shared-key blocking PRs and capacity blockers separately from the
  current PR's test failures.
  Each status transition dispatches once. Recover temporarily absent readback
  through deadline-bound read-only acquisition, never blind write retries or
  an AI agent rerunning CI. Preserve current source/member, latest-row, writer,
  context/state/marker/target and known positive POST-ID checks; ambiguous,
  denied, cancelled or unresolved effects remain non-passing. Honor provider
  rate timing and real execution deadlines without an aggregate API-call quota.
- AC-214.4: Scope automatic enforcement to this repository. Deliver the reusable
  authoring/inspection capability under FR-213, but leave other projects' CI/CD
  policies unchanged unless their owners explicitly adopt an integration.
  Installation or ordinary use creates no coverage sidecar files and performs
  no automatic provider-setting or access changes.

### FR-215: Benchmark and implement a professional public repository experience

Use established public projects as primary-source precedents, select their
strongest relevant practices, and implement a coherent experience suitable for
this project's actual size and purpose rather than copying a generic facade.

**Definition of Done**

- AC-215.1: Examine at least five well-established professional GitHub projects.
  Record each actual default branch, inspected commit, primary source URLs and
  evidence for relevant onboarding, contribution, testing/CI, security,
  ownership/review, issue intake and release/maintenance practices. Trace claimed
  execution behavior to scripts/configuration; stars, badges and reputation alone
  are not proof that a practice is implemented or effective.
- AC-215.2: Maintain an evidence-based adoption matrix: reference practice,
  applicability here, chosen adaptation, implementation location, verification
  criterion and actual outcome. Select the strongest applicable practices from
  the references, resolve conflicts into one usable contributor experience, and
  explain any deferral or non-applicability. A researched recommendation is not
  counted as an implemented improvement.
- AC-215.3: Preserve this project's user-governed lifecycle, explicit delivery
  authority, offline/dependency-free runtime, reusable evidence capability,
  consumer choice of CI policy and personal third-party MIT identity. Write
  original project-specific guidance; do not transplant other projects'
  copyrighted templates, branding, committees, CLA/license changes, support SLAs
  or automatic merge/deployment authority. Repository test policy stays out of
  installed framework defaults.
- AC-215.4: Assess the implemented selected criteria against the actual
  colleague-facing published revision, not only a polished working tree. Provide
  source-linked evidence and honest remaining limitations before claiming
  professional/share readiness. Matching or improving selected relevant
  practices does not imply universal certification, flawless software or
  equivalence to every process of a much larger organization.

## Reference projects

Five established projects were compared in October 2026 as required by FR-215. The links show the
inspected versions.

| Project | Practice adopted here | Adaptation |
| --- | --- | --- |
| [Kubernetes](https://github.com/kubernetes/kubernetes/blob/c3b1e97124b974a50411c6527d1c03199287b511/hack/make-rules/verify.sh#L79-L103) | A named list of quick checks | The critical profile with its fixed budget. Pull requests still run everything. |
| [Rust](https://github.com/rust-lang/rust/blob/8144389c895da997dbdecaa635e41d6a50be6ffd/src/ci/citool/src/jobs.rs#L98-L164) | Checked assignment of tests to jobs | The inventory finds missing, duplicate and unknown tests. |
| [Visual Studio Code](https://github.com/microsoft/vscode/blob/dd545faabb05739fd2f331619f467a1fbb81f727/test/smoke/src/shard.ts#L38-L92) | Native runners per capability, tests divided among jobs | A test of unknown duration affects the balance, never whether it runs. |
| [Node.js](https://github.com/nodejs/node/blob/531d28fc360bd40b427561b1f85fd18743138626/test/README.md#L14-L47) | Separate parallel and sequential tests, short public navigation, a private way to report vulnerabilities | Groups declare dependencies and resources. |
| [GitHub CLI](https://github.com/cli/cli/blob/ed40e856ffecd31286733876c613a2d3745e12bd/docs/testing.md#L60-L94) | Isolated ordinary tests, live acceptance only with separate permission | Own homes and folders per test. Public files are tested only after a release. |

**Not adopted:** fewer tests depending on the change, privileged containers, committees, contributor
license agreements and additional signing services. They conflict with complete validation or do not
fit the size of this project.

## Constraints

- A published version never changes.
- The shipped framework has no runtime dependencies. Tools for build and test need a reason and a
  pinned version.
- Tests never weaken or work around a control of the operating system, a company or a package
  registry.
- The rules for tests, coverage and merging are for this repository. They are not installed for users
  of the framework, who decide for themselves.
- Coverage is part of the pull request description. No additional file is created in a project.
- A Linux archive and publication through WinGet are not part of this work.
- Changes of repository settings, npm trust or a release need the owner's explicit decision.

## Decisions

| Topic | Decision |
| --- | --- |
| Local and hosted tests | Locally a small fixed gate. Everything runs on the pull request. A complete local run is optional. |
| Priority | Correctness before speed. Time targets are guidance and are measured. |
| Release | One explicit start by the maintainer, then automatic |
| Review | The maintainer reviews contributions of others. The owner's pull requests need no second person. The same tests apply to both. |
| Intel Mac | Supported and tested on real hardware |
| macOS package | One archive for both processors, without Node |
| Evidence | A green job is not enough. Each required test needs a current result, before and after publishing. |
| Coverage | Declared in the pull request description. No model in CI judges tests. |
| Contribution of this repository | Its own identity: a personal MIT project, offline, with decisions left to the user |
