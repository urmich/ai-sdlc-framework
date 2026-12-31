---
name: sdlc-test-design
description: Design traceable tests before solution design and maintain one living Test Design/Test Plan with truthful execution status.
---

Unless unattended mode is on, read `{{LIFECYCLE_INTENT_INSTRUCTIONS}}` before interpreting
a request for design or implementation. Follow its normal-activation and unmistakable-override
rules without manufacturing Test Design completion.

Resume and acknowledge orientation. Read the agreed requirements and their DoDs.
Read `{{KNOWLEDGE_INSTRUCTIONS}}` and sections 1 and 2 of `{{TESTING_INSTRUCTIONS}}` before
designing the test strategy. The other sections are for implementing and running the tests.
Use one logical Test Plan, which may span multiple registered member documents
with stable `artifactId` values. Honor the user's authorized locations rather
than creating accidental duplicates. Map globally unique T IDs to FR IDs and
independently testable AC outcomes; a broad scenario does not cover assertions
it never makes. Name each condition with the ID that the Requirements give it, for
example `FR-001; AC-001.1`; the framework refuses a shortened one such as `AC-1`.

Write down only what is tested: the behavior, its edge cases and boundaries, and the
expected outcome of each. Do not write how a test is run: no command, tool, file,
level, environment or owner. The agent that implements a test decides that later
and can change it without a new review of this document. A Test Plan of an older version
has columns for these values: keep that form until its work item is finished.

The form of a test is free. Two good examples:

> **T-01, for FR-001 and AC-001.1:** the history keeps only the last 20 calculations.
>
> - **Given** the history holds 20 calculations, and the oldest is `1+1 = 2`
> - **When** the user calculates `5*5`
> - **Then** `5*5 = 25` is the newest entry, `1+1 = 2` is gone, and the history holds 20 entries
> - **Boundaries:** 0, 1, 19, 20 and 21 calculations
> - **Edge cases:** a calculation with an error adds no entry; the same calculation twice adds two entries

> **T-02, for FR-002 and AC-002.1:** division.
>
> | Input | Why | Expected result |
> | --- | --- | --- |
> | `6/3` | Normal case | `2` |
> | `0/5` | Boundary: zero is divided | `0` |
> | `5/0` | Edge case: division by zero | A clear error message, no result |
> | `5/` | Edge case: the second number is missing | A clear error message, no result |

Not like this: "T-01: `node --test test/history.test.mjs` exits with 0." That says how the
test is run, and not which behavior is correct.

Include at least one test of the main flow in the application that a user really runs, if
this project has something that can run. Every test has a row in the table with its
`Status`: exactly NotRun, Passed or Failed.
Add necessary new scenarios whenever discovered, without writing their code yet.

Read `sdlc/templates/pr-coverage.md`. Once the canonical Requirements and Test
Plan exist, invoke the installed CLI's `coverage prepare` using the selected
work item/member, or explicit canonical references on stdin. Inspect uncovered
ACs and planned bindings; metadata is declared traceability, never test success.
Keep it in memory for an authorized PR description, not a new repository file.
Consumer CI adoption is optional; this framework never installs a required gate
into unrelated projects.

Plan/register each exact Test Plan locator before creating a new file, finalize
registration after content exists, check the aggregate plan and review coverage. Continue
refining this same document in later phases.

**Finish the stage** as your mode says:

- If the user approves each step, request completion/advancement approval naturally: explain
  once that Technical Design will agree on the solution architecture against this quality gate
  before coding. Managed lifecycle state does not enter Technical Design before that
  authorization. Apply the shared lifecycle-intent guide to any request for later-phase work.
- In unattended mode, a review of the Test Plan replaces that approval.
