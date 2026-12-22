---
name: sdlc-test-design
description: Design traceable tests before solution design and maintain one living Test Design/Test Plan with truthful execution status.
---

Read `{{LIFECYCLE_INTENT_INSTRUCTIONS}}` before interpreting a request for
design or implementation. Follow its normal-activation and unmistakable-override
rules without manufacturing Test Design completion.

Resume and acknowledge orientation. Read the agreed requirements and their DoDs.
Read `{{KNOWLEDGE_INSTRUCTIONS}}` and `{{TESTING_INSTRUCTIONS}}` before
designing the test strategy.
Use one logical Test Plan, which may span multiple registered member documents
with stable `artifactId` values. Honor the user's authorized locations rather
than creating accidental duplicates. Map globally unique T IDs to FR IDs and
independently testable AC outcomes; a broad scenario does not cover assertions
it never makes.

Specify prerequisites, steps, expected outcomes, cleanup and evidence. Distinguish
automated runner tests, agent-driven semi-automated flows and user-executed manual
procedures. Manual mode requires explaining why neither automation route works.
Keep execution owner and authorized host separate from mode. STAGING owner and
location come from the environment contract; automated tests remain automated
regardless of whether the owner is the user, agent, provider, or external system.

Give every test an explicit checkpoint: `pre-review`, `review`, `post-review`,
`DEV`, or `STAGING`. Identify the full pre-Review local unit-first sequence after
every fix, other required local/integration/emulator checks, and separately
authorized DEV and STAGING checkpoints. Review and later workflow observations
do not become prerequisites for invoking candidate Review.
Every test visibly has exactly NotRun, Passed or Failed. Keep implementation
references, activity, blockers, result provenance and readiness separate.
Give every automated local test that you own a `Command`: the exact shell command
that runs it from the repository root and exits with 0 only if it passes. Tests
may share a command. `sdlc test run` uses it during Coding, and a test without
one cannot be recorded. In automatic mode, name the `Implementation` and
`Command` now, before the code exists, because changing them during Coding
requires new document reviews.
Add necessary new scenarios whenever discovered, without writing their code yet.

In automatic mode, include representative tests against the actual runnable
candidate at Level `runtime`. Use local `post-review`, or `DEV`/`STAGING`
for a separately authorized live target; do not invent a checkpoint. Select a
relevant runtime and scenario from repository instructions, work-item or agent
context, or another authoritative work source. Define access and authorization
prerequisites, actual candidate artifact and instance identification, scenario
and expected behavior, run evidence and exact test-owned artifacts, resources
and content. Plan `finally`/teardown and verification for success, failure and
blocked or partial setup. An applicable local service,
installed candidate CLI or isolated runtime may qualify; mocks, unit tests and
CI status alone cannot. Report the runtime attempt and cleanup in the authorized
draft; unresolved context or access is a sign-off gap, not a passing test or
a reason to withhold the otherwise authorized draft.

Read `sdlc/templates/pr-coverage.md`. Once the canonical Requirements and Test
Plan exist, invoke the installed CLI's `coverage prepare` using the selected
work item/member, or explicit canonical references on stdin. Inspect uncovered
ACs and planned bindings; metadata is declared traceability, never test success.
Keep it in memory for an authorized PR description, not a new repository file.
Consumer CI adoption is optional; this framework never installs a required gate
into unrelated projects.

Plan/register each exact Test Plan locator before creating a new file, finalize
registration after content exists, check the aggregate plan and review coverage.
In interactive mode, request completion/advancement approval naturally:
explain once that Technical Design will agree on the solution architecture
against this quality gate before coding. When
`SDLC_AUTO_DOC_REVIEW` is active for the current session startup generation,
read `{{REVIEWING_INSTRUCTIONS}}`. Select an eligible independent read-only
specification reviewer that can critique coverage, risk and evidence design
across all registered Test Plan artifacts in scope. Verify unattended invocation,
correlation and exact artifact access. Run
`sdlc doc-review prepare --scope per-doc --role test-plan`, invoke the fresh
reviewer, and finalize its matching verdict with `sdlc doc-review finalize`.
After findings, use focused retries on current problems and fixes until clean,
then a full review of the same inputs. Advance only after a full pass via
`sdlc decision prepare --delegated` and `sdlc decision apply --delegated`.
Managed lifecycle state does not enter Technical Design before that
authorization. Apply the shared lifecycle-intent guide to any request for
later-phase work. Continue refining this same document in later phases.
