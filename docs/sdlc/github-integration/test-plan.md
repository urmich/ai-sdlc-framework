# Test Plan: Grounded GitHub SDLC delivery

How FR-140 to FR-151 of the [Requirements](requirements.md) are tested, with their
50 conditions. The [Technical Design](technical-design.md) explains the solution.

There are **133 cases**:

| Cases | Number |
| --- | --- |
| Core claims, each with four variants P, N, G and D | 88 |
| Local boundaries and gates | 36 |
| Review of the candidate | 1 |
| CI | 4 |
| Reading from the real GitHub, only with the user's consent | 4 |

The [table at the end](#canonical-sdlc-tests-definitions) is the only list of cases. The
other tables describe what they assert. [`acceptance-bindings.json`](acceptance-bindings.json)
names the exact test for each case.

`NotRun` in the `Status` column means that this file records no result. The result for
a commit is in its CI run.

A cycle in one state file is limited to 100 definitions. This plan has more, and
therefore uses the validation catalog.

## Fixture and execution contract

The core and B cases are automated local unit/contract/integration assertions,
owned by the coding agent and executed at `pre-review` on the development host.
Use actual public provider, Store/CLI/monitor/operation consumers with injected
authorized-tool/transport doubles. Never mock the consumer being established,
use ambient credentials, contact a real provider or mutate live resources.

Every core claim has four distinct IDs, `T-GHCnn-P`, `T-GHCnn-N`,
`T-GHCnn-G` and `T-GHCnn-D`:

- **P**: admit exactly the stated proven outcome through its real consumer,
  with independently supplied source/context and scoped fixture authority.
- **N**: change the stated identity/contract condition; assert a specific safe
  rejection or refused stronger claim and unchanged prior current evidence.
- **G**: omit the stated necessary proof; retain an explicit gap/limited/
  uncertain outcome, never a successful stronger claim or inferred absence.
- **D**: inject the supported provider/tool/host permission denial or unavailable
  contract for that exact scope. Assert the distinct sanitized diagnostic and
  no completion/absence/permission fallback. Do not invent a denial endpoint.

Pin the actual connection/profile and request/response semantics. Assert target,
method/arguments, request association, result state and exact consumer effect,
not truthiness, wrapper counts or name presence. For writes, match a separate
fixture grant and atomic claim; the expected effect must not manufacture its
own proof. Independently mutate identity and missing-proof axes.

Use immutable fixtures, explicit clocks/IDs, unique isolated repositories/homes
and native process isolation. Await exact owned cleanup on success and failure.
Record only safe source/spec/config/candidate identities, selected case IDs,
actual command/exit/counts and sanitized evidence references. No raw response,
logs, causes, private handle values or user-path copies belong in this plan.

### Classified native read recovery regressions

PR-only `T-PRD037` roots in `test/github-transport.unit.test.mjs` exercise actual
REST GET/HEAD and GraphQL query body recovery with one credential/controller
binding, two-retry exhaustion at API and approved storage origins, private
getters/proxies, unknown errors, all mutating methods, stream failure and
abort/original-deadline backoff. Existing `T-GHB22` in
`test/github-retained-identity-acceptance.test.mjs` additionally rejects a private
code getter without exposing causes or changing durable bytes. The
`T-PRD037 observer failure payload` root in
`test/public-readiness-observer.test.mjs` validates the actual CLI diagnostic
projector through the existing sanitizer, including malformed/signed origins.

Owner is `github-transport`; the new roots are deterministic injected-data,
network/credential-free, process-isolated one-slot groups without prerequisite
roots or external shared resources. The existing retained-identity parent keeps
its four-slot declaration. Native Node >=22 PR lanes provide the capability.
These regressions do not expand critical's 27-root/27-assertion budget or
duplicate its 16 canonical units. Current canonical acceptance statuses remain
unchanged; local regression evidence is not hosted or live acceptance.

## Core assertion selection

The surface column identifies existing consumer ownership and intended test
selection, not a passing implementation claim. The actual facade retains 28
exports from seven nested modules: connection, execution-adapter, host,
repository, schemas, store-bridge and transport. PR/check/result/artifact
acquisition uses the manually supplied six existing verifier callbacks, not
removed native operation factories. Direct test/fixture and isolated package
adaptation remains separate from this plan's unchanged `NotRun` statuses.

| Claim | Exact AC mapping | P: proven outcome | N: rejected boundary | G: missing proof | D: denied/unavailable boundary | Consumer surface |
|---|---|---|---|---|---|---|
| C01 | AC-140.1, AC-140.3 | Stable repository/workflow/run and distinct attempt normalize and admit | Another/latest attempt cannot satisfy selected attempt | Missing attempt/capability prevents exact-attempt proof | Exact run/attempt read denied | Provider adapter / monitor |
| C02 | AC-140.2 | Actual accessible human page identifies exact run/attempt | Login/API/credential URL or changed redirect cannot establish access | Metadata without page-access observation remains unverified | Page-access host permission denied | Adapter / monitor link verification |
| C03 | AC-141.1, AC-141.2, AC-141.4 | Canonical checkout and independently selected fetch/push identities admit | Similar URL or wrong effective push destination rejects | Missing independent destination proof cannot authorize publication | Exact selected repository read denied | Repository observation |
| C04 | AC-141.3 | Authenticated selected/default full ref maps to exact full revision | Prefix-match/unrelated revision/stale default rejects | Branch name without branch-to-commit fact stays unverified | Exact ref read denied | Repository / branch consumer |
| C05 | AC-142.1, AC-149.1 | Exact PR and independent base/head/fork facts admit | Base proof cannot establish another fork/head or unrelated PR | Missing source-repository/ref join prevents readiness | PR or independent source read denied | PR observation / publication context |
| C06 | AC-142.2, AC-142.3, AC-142.4 | Run/attempt/job/check/producer/PR and tested checkout join admits | Same name/SHA, test-merge or wrong App cannot establish selected check | Missing producer/checkout/test selection remains explicit gap | Exact check/job evidence read denied | Check / validation consumer |
| C07 | AC-142.5 | Increasing observation sequence and current source/context admit | Delayed/stale/archived/revoked evidence cannot replace current facts | Missing current producer/context prevents current admission | Current-context verifier denies admission | Current evidence / retention |
| C08 | AC-143.1, AC-143.2, AC-143.3, AC-143.4, AC-143.6 | Exact causal hosted execution terminal result admits under pinned contract | Similar-run search, wrong run or local build relabel rejects | Empty acknowledgement without supported association remains accepted/uncertain, not completed | Execution tool denies exact requested effect | `execution` result |
| C09 | AC-143.1, AC-143.3, AC-150.1 | Exact selected test/candidate/config/job outcome admits | Green aggregate/unselected report cannot satisfy test | Missing producer/selection or required deployment context remains gap | Required test/result source unavailable | `test` result |
| C10 | AC-143.1, AC-144.1, AC-144.2, AC-144.4, AC-144.5 | Exact immutable artifact/producer/attempt/source/config/bytes admits | Wrong producer, mutable retrieval alias or history inferred from empty list rejects | Nullable digest/attempt without independent proof remains unverified | Exact artifact or producer retrieval denied | `artifact` result / verifier |
| C11 | AC-143.1, AC-150.2, AC-150.3, AC-150.4 | Exact selected artifact/environment/target/config/deployment and required target tests admit | Another candidate/target or approval-only status cannot complete deployment | Missing artifact/deployment/test join remains limited | Authorized destination's deployment/result tool denies | `deployment` result |
| C12 | AC-143.1, AC-143.3, AC-149.3 | Exact requested PR destination/head/base/state and causal result admit | Similar discovered PR or wrong destination cannot complete action | Lost request-result association remains uncertain | Exact PR write denied despite valid read | `pull-request` result |
| C13 | AC-143.1, AC-143.3, AC-149.3 | Exact destination/full ref/revision and requested publication/deletion prove result | Local commit/other remote/ref or ordinary grant for deletion rejects | Push acceptance without supported resulting-ref proof remains uncertain | Selected push/ref effect denied | `git-ref` result |
| C14 | AC-143.1, AC-143.3, AC-149.2, AC-149.3 | Exact authorized PR/head/base/method and terminal merged revision admit | Test-merge SHA/auto-merge configuration or wrong method cannot prove merge | Accepted/pending request without terminal causal merge remains pending | Exact merge denied by host/provider policy | `merge` result |
| C15 | AC-143.1, AC-143.5, AC-149.2, AC-149.3 | Exact separately authorized target/version/requested policy effect admits | Ordinary merge grant cannot authorize privileged auto-merge/configuration/bypass | Configuration existence without requested-effect association remains limited | Exact policy change denied | `policy` result, not administration SDK |
| C16 | AC-143.1, AC-143.5, AC-151.1 | Exact causal publication to selected GitHub target admits | Publication/thread facts cannot establish personal delivery/read | Missing target/result association prevents publication credit | Exact notification publication denied | `notification` result |
| C17 | AC-145.1, AC-145.2, AC-145.3, AC-145.4 | Six manually supplied existing verifiers wire real Store/CLI/monitor on selected home with explicit host inputs | Wrong home, self-attested JSON/code loading or disconnected parser rejects | Missing trusted verifier/acquisition cannot admit provider facts | Explicit connection/tool scope denied | Seven-module facade / Store / `runCli` |
| C18 | AC-147.1, AC-147.2, AC-147.3, AC-147.4, AC-147.5, AC-148.1 | Exact sources ground DoD; every Azure obligation and retained core claim maps to real assertion | Catalog count, fixture-only feature or selected subset cannot establish parity | Missing relevant source/proof join stays an explicit implementation/evidence gap | Required source/tool read unavailable | Grounding / baseline mapping |
| C19 | AC-148.2, AC-148.3, AC-146.4 | Current canonical artifacts/source/context transfer without replacing approved history | Labels/source text/review report cannot manufacture consent | Missing captured decision/context prevents managed stage credit, not host execution | Actual host denial stays distinct from advisory stage finding | Core stage handoff / decision consumer |
| C20 | AC-149.1, AC-149.2, AC-149.3, AC-146.2 | Exact current Review/provider review/check/policy facts independently establish stated readiness | Green CI or stale Review cannot authorize push/merge/bypass | Missing required review/check/producer fact stays incomplete | Actual publication/IAM policy denial is explicit | PR readiness / Review boundary |
| C21 | AC-150.1, AC-150.2, AC-150.3, AC-150.4 | Exact release/version/asset bytes and deployment context follow selected candidate without implicit promotion | Mutable tag/release label or unrelated bytes cannot establish delivered candidate | Missing production/destination join prevents completed release/deployment claim | Selected publication/environment tool denied | Artifact / operation / environment handoff |
| C22 | AC-151.2, AC-151.3, AC-151.4, AC-146.3 | One atomic exact claim and read-only reconciliation retain attempt/source; immediate observation and stored-interval polling (new default 300 seconds, retained 60-second compatibility) stay separate from link proof | Duplicate/stale operation or link metadata cannot establish current result/access | Lost response/scheduler/read/causal proof remains uncertainty or monitoring gap | Reconciliation read denied; no automatic denial or mutation retry | Operations / recovery / monitor |

Each C claim expands to its four full P/N/G/D IDs in the canonical table.
Every variant has its own status; no status is inherited from a claim or rollup.

## Local authority, recovery, handoff and validation cases

These 36 distinct cases are additional assertions, not extra native features.
All are local automated `pre-review` cases; use targeted real consumer tests
for B01-B29 and the existing runner/package boundaries for B30-B36.

| Case | AC mapping | Exact required assertion / selection |
|---|---|---|
| B01 | AC-141.4, AC-143.4, AC-151.1 | Exact separate grant permits only the fixture action and selected target; no live network |
| B02 | AC-141.4, AC-151.1 | Missing grant rejects dispatch despite verified facts and provider write capability |
| B03 | AC-142.5, AC-151.1 | Revoked grant cannot dispatch or confer current result credit |
| B04 | AC-151.2 | Consumed one-shot authority cannot dispatch again |
| B05 | AC-141.4, AC-151.1 | Grant for another repository/item/destination cannot authorize selected effect |
| B06 | AC-141.2, AC-149.3 | Wrong full ref/revision grant cannot authorize selected push/delete |
| B07 | AC-149.2, AC-151.1 | Different action grant cannot authorize selected effect |
| B08 | AC-143.5, AC-149.2 | Ordinary publication/merge authority cannot enable auto-merge, force-push, delete or bypass |
| B09 | AC-149.2, AC-150.3 | Provider approval/local success do not complete Review/DEV/STAGING or authorize promotion; PROD stays recommendation-only |
| B10 | AC-143.4, AC-150.3 | Scope/read permission does not authorize live dispatch/push/PR/release/publication/deployment |
| B11 | AC-151.2 | Concurrent exact claims yield one durable dispatch and one causal operation |
| B12 | AC-151.2 | Missing IAM callback/non-true authorization, pre-aborted signal or cancellation during resolving/rejecting awaited IAM rejects before atomic claim; preparation stays unclaimed and no effect occurs |
| B13 | AC-145.4, AC-151.3 | Interruption after persisted claim/restart reconciles exact handle read-only; lost response never triggers blind redispatch |
| B14 | AC-142.5, AC-151.3 | Delayed sequence, changed source/spec/config/candidate/destination cannot replace current evidence; history remains |
| B15 | AC-142.5, AC-144.3 | Archived/unavailable producer cannot establish a current artifact/result |
| B16 | AC-143.6 | Local build/test outcome remains local with correct core handling |
| B17 | AC-144.3 | Changed retrieval bytes/digest contradiction explicitly fail integrity; warning is not pass |
| B18 | AC-144.2 | Missing provider digest/attempt can admit only with supported independent exact producer/byte proof |
| B19 | AC-144.3, AC-144.4 | Expired/deleted/inaccessible artifact stays unavailable, not historical absence or unrelated producer reuse |
| B20 | AC-145.2 | Ordinary CLI rejects unverified facts and executable repository JSON with zero network calls |
| B21 | AC-145.1, AC-145.3 | Import/construction performs no acquisition, registration, credential lookup or effect |
| B22 | AC-145.3, AC-151.1 | Responses, private handles/paths, signed URLs, causes/getters and fake secrets cannot leak via output or durable evidence; safe explicit diagnostic remains |
| B23 | AC-145.4 | Success/failure cleanup awaits exact owned paths/process IDs/registrations and surfaces cleanup failure without broad deletion |
| B24 | AC-146.1, AC-147.2, AC-147.3, AC-147.4 | Every current AC, 24 Azure IDs and nine families maps to executed assertions; duplicate/orphan/unselected/stub/old-pass evidence rejects |
| B25 | AC-148.2 | Canonical maintenance updates current digest without replacing historical approval or gaining consent from labels |
| B26 | AC-148.3 | Explicit user stage override proceeds through host permissions; bad bookkeeping stays truthful/uncredited and hook remains advisory |
| B27 | AC-148.2, AC-151.2 | Current context acknowledgement binds actual source/spec/config/member; another branch cannot inherit Coding authority |
| B28 | AC-148.2, AC-148.3 | Decisions require captured matching user input; replay/foreign receipt, source text and review labels cannot create authority |
| B29 | AC-146.2 | Candidate-changing fix resets current evidence and repeats full unit-first local checkpoint; prior cycles remain historical |
| B30 | AC-145.4, AC-146.1 | `npm run test:unit` preserves exact fast 16-case selection/accounting, not 16 files or full acceptance |
| B31 | AC-146.1, AC-146.2 | `test:targeted` selects every retained provider/consumer variant and boundary ID; missing/skipped cases cannot pass |
| B32 | AC-145.4, AC-146.2, AC-147.2 | `npm test` preserves original Azure/offline/storage/recovery regressions and exact full discovery/pass/fail/skip accounting |
| B33 | AC-145.4, AC-146.2 | `npm run check` validates actual retained source without weakened diagnostics |
| B34 | AC-144.1, AC-145.4, AC-146.2 | `npm run package:artifact` produces reproducible exact package bytes/identity and no private/session content |
| B35 | AC-145.1, AC-145.4, AC-146.2 | `npm run verify:package` proves facade plus exact seven nested modules/28 public exports, selected-home Store and missing-required-module preflight without deleted native backends/source-checkout/default-home fallback |
| B36 | AC-145.4, AC-146.2 | Actual available native Node >=22/platform/path/process contract checks pass dependency-free; simulated or unavailable native platform is not credited |

## Separate Review, CI and read-only acceptance cases

Review is not a prerequisite for its own pre-review checkpoint. CI and live
cases need actual provider access and independently authorized actions/reads.
No execution, live access, publication or environment authority is granted by
this plan or its maintenance. A conditioned case stays `NotRun` until its
prerequisite and actual evidence exist.

| Case | AC mapping | Checkpoint / mode / owner / location | Exact required assertion |
|---|---|---|---|
| R01 | AC-146.2, AC-146.4, AC-149.2 | review / automated built-in review / user / development-machine | Normal `/review` using current GPT-6.1 Sol/max assesses exact locally validated candidate/spec/config; blocking findings return to Coding; no manufactured approval |
| CI01 | AC-145.4, AC-146.2, AC-150.4 | post-review / automated / provider / GitHub-Actions | After authorized publication/trigger, actual exact source/run/attempt unit checks and required matrix pass |
| CI02 | AC-146.1, AC-146.2, AC-150.4 | post-review / automated / provider / GitHub-Actions | Actual targeted retained case IDs/counts/outcomes match selected candidate |
| CI03 | AC-145.4, AC-146.2, AC-147.2 | post-review / automated / provider / GitHub-Actions | Actual full regression discovery/outcomes and required platform/version matrix pass, without hidden skips |
| CI04 | AC-145.4, AC-146.2, AC-150.4 | post-review / automated / provider / GitHub-Actions | Actual static/package/export checks and resulting artifact identity match source/run/attempt |
| L01 | AC-141.1, AC-141.2, AC-141.3, AC-146.3 | pre-review / semi-automated read / agent / development-machine | Exact authenticated repository/selected fetch and push URLs/default and selected full refs/revisions admit through current consumers, without write authority |
| L02 | AC-142.1, AC-142.2, AC-142.3, AC-142.4, AC-146.3 | pre-review / semi-automated read / agent / development-machine | Exact actual PR/base/head and available producer/check associations admit; absent fork/checkout/test-selection facts remain unverified |
| L03 | AC-140.1, AC-140.2, AC-140.3, AC-146.3, AC-151.4 | pre-review / semi-automated read / agent / development-machine | Actual exact run/attempt/jobs and independently accessible human page admit; unsupported rerun/history/polling capability stays explicit gap |
| L04 | AC-144.1, AC-144.2, AC-144.3, AC-144.5, AC-150.2, AC-150.4 | pre-review / semi-automated read / agent / development-machine | Available selected delivery artifact/release/deployment facts bind exact bytes/producer/attempt/source/destination; missing associations stay unverified, never manufactured by writes |

## Azure and result-family traceability

| Retained baseline / family | Required selection |
|---|---|
| ADO-01..03, ADO-14 | C01 |
| ADO-04, ADO-05, ADO-15 | C02, C06 |
| ADO-06, ADO-24 | C17, B35 |
| ADO-07..09 | C03 |
| ADO-10 | C04 |
| ADO-11..13 | C05, C07 |
| ADO-16, ADO-17, ADO-18, ADO-19 | C08, C09, C10, C11 respectively |
| ADO-20, ADO-21, ADO-22 | C12, C13, C14 and C15 |
| ADO-23 | C08..C16, C22 |
| Nine required result families | C08..C16 each owns its P/N/G/D quartet |

## Required validation sequence

After any candidate-changing implementation/test/configuration fix, start fresh
current evidence, run `npm run test:unit` first, then the complete retained
unit/provider/consumer selection with the existing portable `test:targeted`
runner. The retained direct selector surfaces are
`test/github-identity-foundation.unit.test.mjs`,
`test/github-transport.unit.test.mjs`,
`test/github-operation-results.unit.test.mjs`,
`test/github-existing-consumer-boundaries.unit.test.mjs` and
`test/github-packaging.test.mjs`. These are previously identified surfaces,
not a reconciled test-owner selector handoff. The test owner adapts their direct fixtures,
nine-family/bridge assertions and isolated package expectations; the parent
records the actual final selector/evidence mapping. Remove excluded native
administration tests rather than skipping them or restoring deleted code for
green results. These filenames are not a claim that adaptation or execution
has passed, and no removed native surface is a compulsory selector.

Run remaining local boundary/handoff tests, `npm test`, `npm run check`,
`npm run package:artifact` and `npm run verify:package`. Apply existing relevant
platform/distribution checks at their declared checkpoint; never install into
the active user home. Reconcile actual case selection, counts, exits and current
source/spec/configuration evidence. These 124 local cases and the separately
authorized pre-review live claims have distinct results; unavailable live proof
remains a corresponding acceptance gap, not fake local failure or success.

Only after required current pre-review evidence is satisfied does the normal
built-in final `/review` boundary apply. A fix repeats unit-first validation and
Review. Record Review completion only with its actual result and matching user
decision; it grants no push/PR/merge/DEV authority.

The local tests need no credentials and never contact GitHub. A later test in DEV or
STAGING gets its own case with an owner and a location.

## Canonical sdlc-tests definitions

This existing-format table supplies exactly 133 definitions to `parseTestPlan`.
All 124 local fixture/gate cases use `location: local`; the separate Review,
conditional CI and read-only live groups have their own mode/owner/location.
The four live reads remain `pre-review` evidence obligations, not DEV/STAGING
execution. CI is `post-review` and Review is `review`, never a prerequisite
for itself. The assertion descriptions above supply prerequisites, steps,
rejection/no-admission checks, cleanup and safe evidence requirements.

`Implementation` references name actual bound assertions or exact separate
procedures. The supporting binding file is the machine-readable correspondence.
An executable mapping alone does not establish execution. Status and Evidence
are mutable execution metadata; assertions and required outcomes remain the
specification.

| ID | Environment | Level | Checkpoint | Mode | Owner | Location | Requirements | Expected Outcome | Implementation | Status | Evidence |
|---|---|---|---|---|---|---|---|---|---|---|---|
| T-GHC01-P | local | unit | pre-review | automated | agent | local | FR-140; AC-140.1; AC-140.3 | Admit exact stable repository/workflow/run and distinct selected attempt | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC01-P | NotRun |  |
| T-GHC01-N | local | unit | pre-review | automated | agent | local | FR-140; AC-140.1; AC-140.3 | Reject another/latest attempt as proof of the selected attempt | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC01-N | NotRun |  |
| T-GHC01-G | local | unit | pre-review | automated | agent | local | FR-140; AC-140.1; AC-140.3 | Missing attempt/capability cannot establish exact-attempt proof | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC01-G | NotRun |  |
| T-GHC01-D | local | unit | pre-review | automated | agent | local | FR-140; AC-140.1; AC-140.3 | Exact run/attempt read denial remains explicit without successful admission | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC01-D | NotRun |  |
| T-GHC02-P | local | unit | pre-review | automated | agent | local | FR-140; AC-140.2 | Admit actual accessible human page for exact run/attempt | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC02-P | NotRun |  |
| T-GHC02-N | local | unit | pre-review | automated | agent | local | FR-140; AC-140.2 | Login/API/credential URL or identity-changing redirect cannot prove access | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC02-N | NotRun |  |
| T-GHC02-G | local | unit | pre-review | automated | agent | local | FR-140; AC-140.2 | Metadata without page-access observation remains unverified | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC02-G | NotRun |  |
| T-GHC02-D | local | unit | pre-review | automated | agent | local | FR-140; AC-140.2 | Page-access host denial remains explicit without successful access proof | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC02-D | NotRun |  |
| T-GHC03-P | local | unit | pre-review | automated | agent | local | FR-141; AC-141.1; AC-141.2; AC-141.4 | Admit canonical checkout and independently verified fetch/push identities without authority | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC03-P | NotRun |  |
| T-GHC03-N | local | unit | pre-review | automated | agent | local | FR-141; AC-141.1; AC-141.2; AC-141.4 | Reject similar URL or wrong effective push destination | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC03-N | NotRun |  |
| T-GHC03-G | local | unit | pre-review | automated | agent | local | FR-141; AC-141.1; AC-141.2; AC-141.4 | Missing independent destination proof cannot authorize publication | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC03-G | NotRun |  |
| T-GHC03-D | local | unit | pre-review | automated | agent | local | FR-141; AC-141.1; AC-141.2; AC-141.4 | Exact selected repository read denial cannot become verified absence | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC03-D | NotRun |  |
| T-GHC04-P | local | unit | pre-review | automated | agent | local | FR-141; AC-141.3 | Admit authenticated exact selected/default ref-to-full-revision fact | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC04-P | NotRun |  |
| T-GHC04-N | local | unit | pre-review | automated | agent | local | FR-141; AC-141.3 | Reject prefix match, unrelated revision and stale default | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC04-N | NotRun |  |
| T-GHC04-G | local | unit | pre-review | automated | agent | local | FR-141; AC-141.3 | Branch name without branch-to-commit fact remains unverified | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC04-G | NotRun |  |
| T-GHC04-D | local | unit | pre-review | automated | agent | local | FR-141; AC-141.3 | Exact ref read denial remains explicit without branch proof | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC04-D | NotRun |  |
| T-GHC05-P | local | unit | pre-review | automated | agent | local | FR-142; FR-149; AC-142.1; AC-149.1 | Admit exact PR and independently verified base/head/fork facts | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC05-P | NotRun |  |
| T-GHC05-N | local | unit | pre-review | automated | agent | local | FR-142; FR-149; AC-142.1; AC-149.1 | Base proof cannot establish another fork/head or unrelated PR | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC05-N | NotRun |  |
| T-GHC05-G | local | unit | pre-review | automated | agent | local | FR-142; FR-149; AC-142.1; AC-149.1 | Missing independent source-repository/ref join prevents readiness | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC05-G | NotRun |  |
| T-GHC05-D | local | unit | pre-review | automated | agent | local | FR-142; FR-149; AC-142.1; AC-149.1 | PR or independent source read denial cannot borrow another repository's proof | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC05-D | NotRun |  |
| T-GHC06-P | local | unit | pre-review | automated | agent | local | FR-142; AC-142.2; AC-142.3; AC-142.4 | Admit exact run/attempt/job/check/producer/PR and tested-checkout join | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC06-P | NotRun |  |
| T-GHC06-N | local | unit | pre-review | automated | agent | local | FR-142; AC-142.2; AC-142.3; AC-142.4 | Same name/SHA, test-merge or wrong App cannot prove selected check | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC06-N | NotRun |  |
| T-GHC06-G | local | unit | pre-review | automated | agent | local | FR-142; AC-142.2; AC-142.3; AC-142.4 | Missing producer/checkout/test-selection proof remains gap | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC06-G | NotRun |  |
| T-GHC06-D | local | unit | pre-review | automated | agent | local | FR-142; AC-142.2; AC-142.3; AC-142.4 | Exact check/job evidence denial cannot establish passing check | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC06-D | NotRun |  |
| T-GHC07-P | local | unit | pre-review | automated | agent | local | FR-142; AC-142.5 | Admit increasing observation sequence under current source/context | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC07-P | NotRun |  |
| T-GHC07-N | local | unit | pre-review | automated | agent | local | FR-142; AC-142.5 | Delayed/stale/archived/revoked evidence cannot replace current facts | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC07-N | NotRun |  |
| T-GHC07-G | local | unit | pre-review | automated | agent | local | FR-142; AC-142.5 | Missing current producer/context prevents current admission | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC07-G | NotRun |  |
| T-GHC07-D | local | unit | pre-review | automated | agent | local | FR-142; AC-142.5 | Current-context verifier denial leaves prior evidence intact | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC07-D | NotRun |  |
| T-GHC08-P | local | unit | pre-review | automated | agent | local | FR-143; AC-143.1; AC-143.2; AC-143.3; AC-143.4; AC-143.6 | Admit exact causal hosted execution terminal result under pinned contract | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC08-P | NotRun |  |
| T-GHC08-N | local | unit | pre-review | automated | agent | local | FR-143; AC-143.1; AC-143.2; AC-143.3; AC-143.4; AC-143.6 | Similar-run search, wrong run or relabeled local build cannot prove hosted result | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC08-N | NotRun |  |
| T-GHC08-G | local | unit | pre-review | automated | agent | local | FR-143; AC-143.1; AC-143.2; AC-143.3; AC-143.4; AC-143.6 | Empty acknowledgement without association remains accepted/uncertain, not completed | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC08-G | NotRun |  |
| T-GHC08-D | local | unit | pre-review | automated | agent | local | FR-143; AC-143.1; AC-143.2; AC-143.3; AC-143.4; AC-143.6 | Execution tool denial cannot become completed requested effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC08-D | NotRun |  |
| T-GHC09-P | local | unit | pre-review | automated | agent | local | FR-143; FR-150; AC-143.1; AC-143.3; AC-150.1 | Admit exact selected test/candidate/configuration/job outcome | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC09-P | NotRun |  |
| T-GHC09-N | local | unit | pre-review | automated | agent | local | FR-143; FR-150; AC-143.1; AC-143.3; AC-150.1 | Green aggregate or unselected report cannot satisfy selected test | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC09-N | NotRun |  |
| T-GHC09-G | local | unit | pre-review | automated | agent | local | FR-143; FR-150; AC-143.1; AC-143.3; AC-150.1 | Missing producer/selection or required deployment context remains gap | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC09-G | NotRun |  |
| T-GHC09-D | local | unit | pre-review | automated | agent | local | FR-143; FR-150; AC-143.1; AC-143.3; AC-150.1 | Unavailable required result source cannot establish test pass | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC09-D | NotRun |  |
| T-GHC10-P | local | unit | pre-review | automated | agent | local | FR-143; FR-144; AC-143.1; AC-144.1; AC-144.2; AC-144.4; AC-144.5 | Admit exact immutable artifact/producer/attempt/source/configuration/bytes | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC10-P | NotRun |  |
| T-GHC10-N | local | unit | pre-review | automated | agent | local | FR-143; FR-144; AC-143.1; AC-144.1; AC-144.2; AC-144.4; AC-144.5 | Wrong producer, mutable alias or empty inventory cannot establish stronger provenance/history | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC10-N | NotRun |  |
| T-GHC10-G | local | unit | pre-review | automated | agent | local | FR-143; FR-144; AC-143.1; AC-144.1; AC-144.2; AC-144.4; AC-144.5 | Nullable digest/attempt without independent proof remains unverified | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC10-G | NotRun |  |
| T-GHC10-D | local | unit | pre-review | automated | agent | local | FR-143; FR-144; AC-143.1; AC-144.1; AC-144.2; AC-144.4; AC-144.5 | Artifact/producer retrieval denial cannot establish artifact acceptance | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC10-D | NotRun |  |
| T-GHC11-P | local | unit | pre-review | automated | agent | local | FR-143; FR-150; AC-143.1; AC-150.2; AC-150.3; AC-150.4 | Admit exact artifact/environment/target/configuration/deployment and required tests | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC11-P | NotRun |  |
| T-GHC11-N | local | unit | pre-review | automated | agent | local | FR-143; FR-150; AC-143.1; AC-150.2; AC-150.3; AC-150.4 | Another candidate/target or approval-only status cannot complete deployment | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC11-N | NotRun |  |
| T-GHC11-G | local | unit | pre-review | automated | agent | local | FR-143; FR-150; AC-143.1; AC-150.2; AC-150.3; AC-150.4 | Missing artifact/deployment/test join remains limited | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC11-G | NotRun |  |
| T-GHC11-D | local | unit | pre-review | automated | agent | local | FR-143; FR-150; AC-143.1; AC-150.2; AC-150.3; AC-150.4 | Exact destination deployment/result denial cannot establish delivery success | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC11-D | NotRun |  |
| T-GHC12-P | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.3 | Admit exact requested PR destination/head/base/state and causal result | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC12-P | NotRun |  |
| T-GHC12-N | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.3 | Similar discovered PR or wrong destination cannot complete action | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC12-N | NotRun |  |
| T-GHC12-G | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.3 | Lost request-result association remains uncertain | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC12-G | NotRun |  |
| T-GHC12-D | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.3 | Exact PR write denial stays denied despite valid read facts | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC12-D | NotRun |  |
| T-GHC13-P | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.3 | Admit proven exact destination/ref/revision publication or deletion | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC13-P | NotRun |  |
| T-GHC13-N | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.3 | Local commit, wrong remote/ref or ordinary deletion grant cannot establish effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC13-N | NotRun |  |
| T-GHC13-G | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.3 | Push acceptance without resulting-ref proof remains uncertain | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC13-G | NotRun |  |
| T-GHC13-D | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.3 | Exact push/ref denial cannot establish remote publication/deletion | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC13-D | NotRun |  |
| T-GHC14-P | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.2; AC-149.3 | Admit exact authorized PR/head/base/method and terminal merged revision | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC14-P | NotRun |  |
| T-GHC14-N | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.2; AC-149.3 | Test-merge, auto-merge setting or wrong method cannot prove merge | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC14-N | NotRun |  |
| T-GHC14-G | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.2; AC-149.3 | Accepted/pending request without causal terminal merge remains pending | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC14-G | NotRun |  |
| T-GHC14-D | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.3; AC-149.2; AC-149.3 | Exact host/provider merge denial cannot establish completed merge | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC14-D | NotRun |  |
| T-GHC15-P | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.5; AC-149.2; AC-149.3 | Admit exact separately authorized target/version/requested policy effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC15-P | NotRun |  |
| T-GHC15-N | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.5; AC-149.2; AC-149.3 | Ordinary merge grant cannot authorize privileged configuration/bypass | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC15-N | NotRun |  |
| T-GHC15-G | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.5; AC-149.2; AC-149.3 | Configuration existence without requested-effect association remains limited | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC15-G | NotRun |  |
| T-GHC15-D | local | unit | pre-review | automated | agent | local | FR-143; FR-149; AC-143.1; AC-143.5; AC-149.2; AC-149.3 | Exact policy-change denial cannot establish applied effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC15-D | NotRun |  |
| T-GHC16-P | local | unit | pre-review | automated | agent | local | FR-143; FR-151; AC-143.1; AC-143.5; AC-151.1 | Admit exact causal publication to selected GitHub target | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC16-P | NotRun |  |
| T-GHC16-N | local | unit | pre-review | automated | agent | local | FR-143; FR-151; AC-143.1; AC-143.5; AC-151.1 | Publication/thread facts cannot establish personal delivery/read | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC16-N | NotRun |  |
| T-GHC16-G | local | unit | pre-review | automated | agent | local | FR-143; FR-151; AC-143.1; AC-143.5; AC-151.1 | Missing target/result association prevents publication credit | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC16-G | NotRun |  |
| T-GHC16-D | local | unit | pre-review | automated | agent | local | FR-143; FR-151; AC-143.1; AC-143.5; AC-151.1 | Exact publication denial cannot establish notification effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC16-D | NotRun |  |
| T-GHC17-P | local | integration | pre-review | automated | agent | local | FR-145; AC-145.1; AC-145.2; AC-145.3; AC-145.4 | Admit six manual verifier bindings through real selected-home Store/CLI/monitor | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC17-P | NotRun |  |
| T-GHC17-N | local | integration | pre-review | automated | agent | local | FR-145; AC-145.1; AC-145.2; AC-145.3; AC-145.4 | Wrong home, self-attested JSON/code or disconnected parser cannot establish admission | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC17-N | NotRun |  |
| T-GHC17-G | local | integration | pre-review | automated | agent | local | FR-145; AC-145.1; AC-145.2; AC-145.3; AC-145.4 | Missing trusted callback/acquisition rejects provider facts | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC17-G | NotRun |  |
| T-GHC17-D | local | integration | pre-review | automated | agent | local | FR-145; AC-145.1; AC-145.2; AC-145.3; AC-145.4 | Explicit connection/tool scope denial cannot become successful provider admission | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC17-D | NotRun |  |
| T-GHC18-P | local | integration | pre-review | automated | agent | local | FR-147; FR-148; AC-147.1; AC-147.2; AC-147.3; AC-147.4; AC-147.5; AC-148.1 | Exact sources ground DoD and map every Azure/core obligation to real assertion | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC18-P | NotRun |  |
| T-GHC18-N | local | integration | pre-review | automated | agent | local | FR-147; FR-148; AC-147.1; AC-147.2; AC-147.3; AC-147.4; AC-147.5; AC-148.1 | Catalog counts, fixture-only features or selected subset cannot prove full parity | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC18-N | NotRun |  |
| T-GHC18-G | local | integration | pre-review | automated | agent | local | FR-147; FR-148; AC-147.1; AC-147.2; AC-147.3; AC-147.4; AC-147.5; AC-148.1 | Missing necessary source/proof join remains explicit implementation/evidence gap | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC18-G | NotRun |  |
| T-GHC18-D | local | integration | pre-review | automated | agent | local | FR-147; FR-148; AC-147.1; AC-147.2; AC-147.3; AC-147.4; AC-147.5; AC-148.1 | Required source/tool unavailability cannot become grounded completion | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC18-D | NotRun |  |
| T-GHC19-P | local | integration | pre-review | automated | agent | local | FR-146; FR-148; AC-146.4; AC-148.2; AC-148.3 | Transfer current canonical source/context without replacing approved history | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC19-P | NotRun |  |
| T-GHC19-N | local | integration | pre-review | automated | agent | local | FR-146; FR-148; AC-146.4; AC-148.2; AC-148.3 | Labels/source/review report cannot manufacture consent | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC19-N | NotRun |  |
| T-GHC19-G | local | integration | pre-review | automated | agent | local | FR-146; FR-148; AC-146.4; AC-148.2; AC-148.3 | Missing captured decision/context prevents managed credit, not host execution | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC19-G | NotRun |  |
| T-GHC19-D | local | integration | pre-review | automated | agent | local | FR-146; FR-148; AC-146.4; AC-148.2; AC-148.3 | Actual host denial remains distinct from advisory lifecycle finding | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC19-D | NotRun |  |
| T-GHC20-P | local | integration | pre-review | automated | agent | local | FR-146; FR-149; AC-146.2; AC-149.1; AC-149.2; AC-149.3 | Exact current independent Review/check/policy facts establish only stated readiness | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC20-P | NotRun |  |
| T-GHC20-N | local | integration | pre-review | automated | agent | local | FR-146; FR-149; AC-146.2; AC-149.1; AC-149.2; AC-149.3 | Green CI or stale Review cannot authorize publication/merge/bypass | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC20-N | NotRun |  |
| T-GHC20-G | local | integration | pre-review | automated | agent | local | FR-146; FR-149; AC-146.2; AC-149.1; AC-149.2; AC-149.3 | Missing required Review/check/producer fact keeps readiness incomplete | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC20-G | NotRun |  |
| T-GHC20-D | local | integration | pre-review | automated | agent | local | FR-146; FR-149; AC-146.2; AC-149.1; AC-149.2; AC-149.3 | Actual publication/IAM denial remains explicit | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC20-D | NotRun |  |
| T-GHC21-P | local | integration | pre-review | automated | agent | local | FR-150; AC-150.1; AC-150.2; AC-150.3; AC-150.4 | Bind exact release/version/asset bytes/deployment to selected candidate without promotion | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC21-P | NotRun |  |
| T-GHC21-N | local | integration | pre-review | automated | agent | local | FR-150; AC-150.1; AC-150.2; AC-150.3; AC-150.4 | Mutable tag/label or unrelated bytes cannot prove delivered candidate | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC21-N | NotRun |  |
| T-GHC21-G | local | integration | pre-review | automated | agent | local | FR-150; AC-150.1; AC-150.2; AC-150.3; AC-150.4 | Missing production/destination join prevents completed delivery | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC21-G | NotRun |  |
| T-GHC21-D | local | integration | pre-review | automated | agent | local | FR-150; AC-150.1; AC-150.2; AC-150.3; AC-150.4 | Selected publication/environment denial cannot establish delivery success | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC21-D | NotRun |  |
| T-GHC22-P | local | integration | pre-review | automated | agent | local | FR-146; FR-151; AC-146.3; AC-151.2; AC-151.3; AC-151.4 | Exact atomic claim/read-only recovery preserves attempt/source and separate polling/link proof | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC22-P | NotRun |  |
| T-GHC22-N | local | integration | pre-review | automated | agent | local | FR-146; FR-151; AC-146.3; AC-151.2; AC-151.3; AC-151.4 | Duplicate/stale operation or link metadata cannot prove current result/access | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC22-N | NotRun |  |
| T-GHC22-G | local | integration | pre-review | automated | agent | local | FR-146; FR-151; AC-146.3; AC-151.2; AC-151.3; AC-151.4 | Lost response/scheduler/read/causal proof remains uncertainty or monitoring gap | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC22-G | NotRun |  |
| T-GHC22-D | local | integration | pre-review | automated | agent | local | FR-146; FR-151; AC-146.3; AC-151.2; AC-151.3; AC-151.4 | Reconciliation denial cannot trigger automatic mutation retry | docs/sdlc/github-integration/acceptance-bindings.json#T-GHC22-D | NotRun |  |
| T-GHB01 | local | integration | pre-review | automated | agent | local | FR-141; FR-143; FR-151; AC-141.4; AC-143.4; AC-151.1 | Exact separate grant permits only scoped fixture action; no live network | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB01 | NotRun |  |
| T-GHB02 | local | integration | pre-review | automated | agent | local | FR-141; FR-151; AC-141.4; AC-151.1 | Missing grant rejects despite provider facts/write capability | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB02 | NotRun |  |
| T-GHB03 | local | integration | pre-review | automated | agent | local | FR-142; FR-151; AC-142.5; AC-151.1 | Revoked grant cannot dispatch or confer current credit | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB03 | NotRun |  |
| T-GHB04 | local | integration | pre-review | automated | agent | local | FR-151; AC-151.2 | Consumed one-shot authority cannot dispatch again | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB04 | NotRun |  |
| T-GHB05 | local | integration | pre-review | automated | agent | local | FR-141; FR-151; AC-141.4; AC-151.1 | Foreign repository/item/destination grant cannot authorize selected effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB05 | NotRun |  |
| T-GHB06 | local | integration | pre-review | automated | agent | local | FR-141; FR-149; AC-141.2; AC-149.3 | Wrong ref/revision grant cannot authorize selected push/delete | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB06 | NotRun |  |
| T-GHB07 | local | integration | pre-review | automated | agent | local | FR-149; FR-151; AC-149.2; AC-151.1 | Different action grant cannot authorize selected effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB07 | NotRun |  |
| T-GHB08 | local | integration | pre-review | automated | agent | local | FR-143; FR-149; AC-143.5; AC-149.2 | Ordinary authority cannot enable auto-merge/force-push/deletion/bypass | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB08 | NotRun |  |
| T-GHB09 | local | integration | pre-review | automated | agent | local | FR-149; FR-150; AC-149.2; AC-150.3 | Provider/local success cannot complete Review/environments or authorize promotion/PROD | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB09 | NotRun |  |
| T-GHB10 | local | integration | pre-review | automated | agent | local | FR-143; FR-150; AC-143.4; AC-150.3 | Scope/read permission grants no live mutation | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB10 | NotRun |  |
| T-GHB11 | local | integration | pre-review | automated | agent | local | FR-151; AC-151.2 | Concurrent exact claims produce one durable dispatch/causal operation | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB11 | NotRun |  |
| T-GHB12 | local | integration | pre-review | automated | agent | local | FR-151; AC-151.2 | Missing/non-true IAM and cancellation before/after awaited IAM reject before claim/effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB12 | NotRun |  |
| T-GHB13 | local | integration | pre-review | automated | agent | local | FR-145; FR-151; AC-145.4; AC-151.3 | Postclaim interruption/restart reconciles exact handle read-only without redispatch | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB13 | NotRun |  |
| T-GHB14 | local | integration | pre-review | automated | agent | local | FR-142; FR-151; AC-142.5; AC-151.3 | Delayed/changed context cannot replace current evidence; preserve history | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB14 | NotRun |  |
| T-GHB15 | local | integration | pre-review | automated | agent | local | FR-142; FR-144; AC-142.5; AC-144.3 | Archived/unavailable producer cannot prove current result | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB15 | NotRun |  |
| T-GHB16 | local | integration | pre-review | automated | agent | local | FR-143; AC-143.6 | Local build/test remains local under correct core handling | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB16 | NotRun |  |
| T-GHB17 | local | integration | pre-review | automated | agent | local | FR-144; AC-144.3 | Changed bytes/digest contradiction fail integrity, never warning-only pass | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB17 | NotRun |  |
| T-GHB18 | local | integration | pre-review | automated | agent | local | FR-144; AC-144.2 | Null digest/attempt admits only with supported independent exact producer/byte proof | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB18 | NotRun |  |
| T-GHB19 | local | integration | pre-review | automated | agent | local | FR-144; AC-144.3; AC-144.4 | Expired/deleted/inaccessible artifact is unavailable, not historical absence or reuse | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB19 | NotRun |  |
| T-GHB20 | local | integration | pre-review | automated | agent | local | FR-145; AC-145.2 | Offline CLI rejects unverified facts/executable JSON with zero network | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB20 | NotRun |  |
| T-GHB21 | local | integration | pre-review | automated | agent | local | FR-145; AC-145.1; AC-145.3 | Import/construction performs no acquisition/registration/credential lookup/effect | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB21 | NotRun |  |
| T-GHB22 | local | integration | pre-review | automated | agent | local | FR-145; FR-151; AC-145.3; AC-151.1 | Private payloads/causes/handles/paths/secrets cannot leak; safe explicit diagnostics remain | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB22 | NotRun |  |
| T-GHB23 | local | integration | pre-review | automated | agent | local | FR-145; AC-145.4 | Await exact owned cleanup on success/failure; surface cleanup error without broad deletion | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB23 | NotRun |  |
| T-GHB24 | local | contract | pre-review | automated | agent | local | FR-146; FR-147; AC-146.1; AC-147.2; AC-147.3; AC-147.4 | All current AC/Azure/family mappings require actual assertions; reject duplicate/orphan/stub/old-pass credit | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB24 | NotRun |  |
| T-GHB25 | local | integration | pre-review | automated | agent | local | FR-148; AC-148.2 | Maintenance changes current digest without replacing historical approval or creating consent | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB25 | NotRun |  |
| T-GHB26 | local | integration | pre-review | automated | agent | local | FR-148; AC-148.3 | Explicit stage override follows host permissions; invalid bookkeeping stays uncredited/advisory | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB26 | NotRun |  |
| T-GHB27 | local | integration | pre-review | automated | agent | local | FR-148; FR-151; AC-148.2; AC-151.2 | Current context binds actual member/source/spec/config; no cross-branch Coding authority | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB27 | NotRun |  |
| T-GHB28 | local | integration | pre-review | automated | agent | local | FR-148; AC-148.2; AC-148.3 | Require matching captured input; replay/foreign/source/review labels create no authority | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB28 | NotRun |  |
| T-GHB29 | local | integration | pre-review | automated | agent | local | FR-146; AC-146.2 | Fix resets current evidence and repeats full unit-first validation; preserve prior cycles | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB29 | NotRun |  |
| T-GHB30 | local | unit | pre-review | automated | agent | local | FR-145; FR-146; AC-145.4; AC-146.1 | Preserve exact fast 16-case selection/accounting, not full acceptance | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB30 | NotRun |  |
| T-GHB31 | local | contract | pre-review | automated | agent | local | FR-146; AC-146.1; AC-146.2 | Final targeted selection accounts for every retained variant/boundary; no hidden skip credit | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB31 | NotRun |  |
| T-GHB32 | local | regression | pre-review | automated | agent | local | FR-145; FR-146; FR-147; AC-145.4; AC-146.2; AC-147.2 | Preserve Azure/offline/storage/recovery and exact full discovery/pass/fail/skip counts | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB32 | NotRun |  |
| T-GHB33 | local | contract | pre-review | automated | agent | local | FR-145; FR-146; AC-145.4; AC-146.2 | Actual retained source passes unchanged static diagnostics | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB33 | NotRun |  |
| T-GHB34 | local | contract | pre-review | automated | agent | local | FR-144; FR-145; FR-146; AC-144.1; AC-145.4; AC-146.2 | Reproducible package bytes/identity exclude private/session content | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB34 | NotRun |  |
| T-GHB35 | local | contract | pre-review | automated | agent | local | FR-145; FR-146; AC-145.1; AC-145.4; AC-146.2 | Verify exact facade/seven modules/28 exports and selected-home installed preflight without native backends/default fallback | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB35 | NotRun |  |
| T-GHB36 | local | contract | pre-review | automated | agent | local | FR-145; FR-146; AC-145.4; AC-146.2 | Actual supported native Node/platform/path/process checks remain dependency-free; unavailable/simulated platform uncredited | docs/sdlc/github-integration/acceptance-bindings.json#T-GHB36 | NotRun |  |
| T-GHR01 | local | review | review | automated | user | development-machine | FR-146; FR-149; AC-146.2; AC-146.4; AC-149.2 | Built-in Sol/max Review assesses exact validated candidate; findings require Coding; no fabricated approval | docs/sdlc/github-integration/acceptance-bindings.json#T-GHR01 | NotRun |  |
| T-GHCI01 | local | workflow | post-review | automated | provider | GitHub-Actions | FR-145; FR-146; FR-150; AC-145.4; AC-146.2; AC-150.4 | Only after authorized publication/trigger, observe exact source/run/attempt unit matrix results | docs/sdlc/github-integration/acceptance-bindings.json#T-GHCI01 | NotRun |  |
| T-GHCI02 | local | workflow | post-review | automated | provider | GitHub-Actions | FR-146; FR-150; AC-146.1; AC-146.2; AC-150.4 | Observe actual selected targeted IDs/counts/outcomes for exact candidate | docs/sdlc/github-integration/acceptance-bindings.json#T-GHCI02 | NotRun |  |
| T-GHCI03 | local | workflow | post-review | automated | provider | GitHub-Actions | FR-145; FR-146; FR-147; AC-145.4; AC-146.2; AC-147.2 | Observe full actual regression and required platform/version matrix without hidden skips | docs/sdlc/github-integration/acceptance-bindings.json#T-GHCI03 | NotRun |  |
| T-GHCI04 | local | workflow | post-review | automated | provider | GitHub-Actions | FR-145; FR-146; FR-150; AC-145.4; AC-146.2; AC-150.4 | Observe exact static/package/export outcomes and source/run/attempt/artifact identity | docs/sdlc/github-integration/acceptance-bindings.json#T-GHCI04 | NotRun |  |
| T-GHL01 | local | contract | pre-review | semi-automated | agent | development-machine | FR-141; FR-146; AC-141.1; AC-141.2; AC-141.3; AC-146.3 | Authorized reads prove exact repository/fetch/push/default/selected ref facts without write authority | docs/sdlc/github-integration/acceptance-bindings.json#T-GHL01 | NotRun |  |
| T-GHL02 | local | contract | pre-review | semi-automated | agent | development-machine | FR-142; FR-146; AC-142.1; AC-142.2; AC-142.3; AC-142.4; AC-146.3 | Authorized actual PR/base/head/check reads retain missing fork/checkout/test-selection gaps | docs/sdlc/github-integration/acceptance-bindings.json#T-GHL02 | NotRun |  |
| T-GHL03 | local | contract | pre-review | semi-automated | agent | development-machine | FR-140; FR-146; FR-151; AC-140.1; AC-140.2; AC-140.3; AC-146.3; AC-151.4 | Authorized exact run/attempt/jobs/human-page observations retain rerun/history/polling gaps | docs/sdlc/github-integration/acceptance-bindings.json#T-GHL03 | NotRun |  |
| T-GHL04 | local | contract | pre-review | semi-automated | agent | development-machine | FR-144; FR-150; AC-144.1; AC-144.2; AC-144.3; AC-144.5; AC-150.2; AC-150.4 | Available exact bytes/producer/attempt/source/release/deployment reads retain missing joins; no writes manufacture evidence | docs/sdlc/github-integration/acceptance-bindings.json#T-GHL04 | NotRun |  |
