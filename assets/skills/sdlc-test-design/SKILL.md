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
it never makes. Name each condition with the ID that the Requirements give it, for
example `FR-001; AC-001.1`; the framework refuses a shortened one such as `AC-1`.

Specify prerequisites, steps, expected outcomes, cleanup and evidence. Distinguish
automated runner tests, agent-driven semi-automated flows and user-executed manual
procedures. Manual mode requires explaining why neither automation route works.
Keep execution owner and authorized host separate from mode. STAGING owner and
location come from the environment contract; automated tests remain automated
regardless of whether the owner is the user, agent, provider, or external system.

Give every test an explicit checkpoint: `pre-review`, `review`, `post-review`,
`DEV`, or `STAGING`. Identify the full pre-Review local unit-first sequence after
every fix, other required local/integration/emulator checks, and separately
authorized DEV and STAGING checkpoints. Review and later workflow observations do
not become prerequisites for invoking `{{REVIEW_COMMAND}}`.
Every test visibly has exactly NotRun, Passed or Failed. Keep implementation
references, activity, blockers, result provenance and readiness separate.
Give every automated local test that you own a `Command`: the exact shell command
that runs it from the repository root and exits with 0 only if it passes. Tests
may share a command. `sdlc test run` uses it during Coding, and a test without
one cannot be recorded.
In unattended mode, name every `Implementation` and `Command` now, before the
code exists, because changing them during Coding requires new document reviews.
Plan at least one case at Level `runtime` against the actual runnable candidate,
with its target, prerequisites, expected behavior and cleanup. In unattended mode the
guide says how to find the target, and that a project where nothing can run needs no such case.
Add necessary new scenarios whenever discovered, without writing their code yet.

Read `sdlc/templates/pr-coverage.md`. Once the canonical Requirements and Test
Plan exist, invoke the installed CLI's `coverage prepare` using the selected
work item/member, or explicit canonical references on stdin. Inspect uncovered
ACs and planned bindings; metadata is declared traceability, never test success.
Keep it in memory for an authorized PR description, not a new repository file.
Consumer CI adoption is optional; this framework never installs a required gate
into unrelated projects.

Plan/register each exact Test Plan locator before creating a new file, finalize
registration after content exists, check the aggregate plan, review coverage and request completion/advancement
approval naturally: explain once that Technical Design will agree on the
solution architecture against this quality gate before coding. Managed lifecycle state
does not enter Technical Design before that authorization. In unattended mode,
the Test Plan review in `{{UNATTENDED_INSTRUCTIONS}}` replaces it. Apply the shared
lifecycle-intent guide to any request for later-phase work. Continue refining
this same document in later phases.
