# Calculator Test Plan

Source: `docs/requirements.md`. This is the living plan; execution results are
recorded by the framework for each candidate.

## Prerequisites and execution

- Node.js with the built-in test runner; no third-party packages.
- Run commands from the repository root. On this host, use the installed Node
  executable at `node`.
- Automated test bindings below now exist; the browser acceptance procedure
  remains a separate user-executed check.
- Required local pre-review sequence: unit tests, then integration/runtime tests.
  After every implementation, test or configuration fix, rerun that full sequence.
- Capture command output, exit status and candidate identity through
  `sdlc test run`. Store any generated output only at Git-ignored paths.
- `/review` follows successful pre-review tests; its findings are separate from
  the local test checkpoint. The user subsequently authorized a commit, branch
  push and pull request into main. No DEV or STAGING execution is requested.

## Cases

| ID | Requirements | Conditions | Environment | Level | Checkpoint | Mode | Owner | Location | Expected Outcome | Implementation | Command | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-001 | FR-001 | AC-001.1, AC-001.2, AC-001.3 | local | unit | pre-review | automated | agent | local | All four operators, precedence, left associativity, nested parentheses, whitespace, decimal forms and unary signs return expected values | test/calculator.test.mjs | `node --test test\calculator.test.mjs` | NotRun |
| T-002 | FR-001 | AC-001.4, AC-001.5 | local | unit | pre-review | automated | agent | local | Empty input, incomplete expressions, unmatched parentheses, unsupported syntax and overflow fail clearly; positive and negative zero divisors produce exactly Cannot divide by zero | test/calculator.test.mjs | `node --test test\calculator.test.mjs` | NotRun |
| T-003 | FR-001 | AC-001.6 | local | unit | pre-review | automated | agent | local | Display formatting returns exactly 0.3 for 0.1 + 0.2, avoids negative zero, and preserves useful small and large nonzero values | test/calculator.test.mjs | `node --test test\calculator.test.mjs` | NotRun |
| T-004 | FR-002, FR-001 | AC-002.1, AC-002.3, AC-001.5, AC-001.6 | local | runtime | pre-review | automated | agent | local | Spawn the actual CLI: valid arguments print exact results with exit 0; invalid expressions exit nonzero with clear errors, including exact division error | test/cli.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | NotRun |
| T-005 | FR-002 | AC-002.2, AC-002.3 | local | runtime | pre-review | automated | agent | local | Pipe successive inputs through the real interactive CLI; an error is followed by a successful calculation; exit command and EOF terminate cleanly | test/cli.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | NotRun |
| T-006 | FR-003, FR-001 | AC-003.1, AC-003.2, AC-001.5, AC-001.6 | local | integration | pre-review | automated | agent | local | Invoke the actual browser submit handler with a minimal DOM fixture; valid input renders 0.3, division renders the exact error and subsequent success clears the error | test/browser.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | NotRun |
| T-007 | FR-003, FR-004 | AC-003.1, AC-004.1 | local | runtime | pre-review | automated | agent | local | Start the actual local server on an ephemeral loopback port; fetch the page and required JS/styles successfully with correct content types; missing and traversal paths cannot expose arbitrary files | test/server.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | NotRun |
| T-008 | FR-003 | AC-003.2, AC-003.3 | local | acceptance | post-review | manual | user | local | In an actual browser, Tab reaches the labeled input and calculate control, Enter and click calculate, results/errors are announced by assistive technology, and a 320px viewport has no horizontal overflow | browser procedure below | N/A | NotRun |
| T-009 | FR-004 | AC-004.1, AC-004.2, AC-004.3 | local | integration | pre-review | automated | agent | local | Verify no third-party dependency declarations or external page assets; execute documented launch paths through runtime tests; check docs describe syntax, examples and test invocation | test/delivery.test.mjs | `node --test test\delivery.test.mjs` | NotRun |
| T-010 | FR-001 | AC-001.1, AC-001.2, AC-001.3, AC-001.7 | local | unit | pre-review | automated | agent | local | Subtraction and mixed equal-precedence chains evaluate left to right while parentheses, multiplication and unary signs retain their behavior | test/calculator.test.mjs | `node --test test\calculator.test.mjs` | NotRun |
| T-011 | FR-001, FR-002 | AC-001.7, AC-002.1, AC-002.2 | local | runtime | pre-review | automated | agent | local | Actual one-shot and interactive CLI output 3 for 8 - 3 - 2; one-shot mixed and parenthesized cases output 7, with exit 0 and no stderr | test/cli.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | NotRun |
| T-012 | FR-001, FR-003 | AC-001.7, AC-003.2 | local | integration | pre-review | automated | agent | local | Actual browser submit handler renders 3 for 8 - 3 - 2 and 7 for mixed and parenthesized cases without error styling | test/browser.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | NotRun |
| T-013 | FR-005, FR-002 | AC-005.1, AC-005.2, AC-005.4, AC-002.3 | local | runtime | pre-review | automated | agent | local | Actual CLI emits red/reset ANSI codes for simulated color-capable stderr in one-shot and interactive modes; redirected output stays plain; exact text, exit status and subsequent successful output are preserved | test/cli.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | NotRun |
| T-014 | FR-005, FR-003 | AC-005.3, AC-005.4, AC-003.2 | local | integration | pre-review | automated | agent | local | Actual browser handler marks errors and clears styling on success; shipped error CSS specifies a red-dominant color with at least 4.5:1 contrast on white | test/browser.test.mjs, test/delivery.test.mjs | `node --test test\browser.test.mjs test\delivery.test.mjs` | NotRun |
| T-015 | FR-005 | AC-005.1, AC-005.3, AC-005.4 | local | acceptance | post-review | manual | user | local | In an actual terminal and browser, errors look red, normal output resumes its original color, and subtraction still displays 3 | procedure below | N/A | NotRun |

## Required scenario details

- T-013: Run the real CLI in bounded child processes. A bootstrap sets stderr's
  TTY capability for the colored branch while retaining piped capture; this
  checks emitted bytes, not actual terminal rendering. Control color-related
  environment variables so the host's settings cannot change expected output.
  Assert red-start/message/reset/newline for division-by-zero and malformed
  input; assert one-shot exit 1, interactive exit 0, and successful subsequent
  `8 - 3 - 2` output of `3` without color. With ordinary piped stderr, assert
  exact plain text without escape codes. Cover explicit no-color preference
  and a terminal without color support. Use the existing process timeout and
  cleanup ownership; do not add dependencies or require a pseudo-terminal.
- T-014: Extend the existing real-engine browser fixture to associate the
  error/recovery assertions with FR-005. Read the shipped stylesheet and
  extract the error foreground and page background; calculate WCAG relative
  luminance and assert red dominance and contrast, rather than checking a
  hard-coded hex string. This is a CSS contract check, not proof of rendered
  browser appearance. Existing dark-red styling may already meet the contract
  and should not change solely to create a diff.
- T-015: In a color-capable terminal, run the documented one-shot CLI with
  `1 / 0`, then interactively enter `2 +`, `8 - 3 - 2`, and `quit`; observe red
  errors and unchanged subsequent output color. In the documented browser
  page, submit `1 / 0`, then `8 - 3 - 2`; observe red error feedback then
  normal-styled `3`. Record terminal/browser identity and observations. Use
  the T-008 server readiness and cleanup procedure. This check is manual
  because captured ANSI bytes and a DOM fixture cannot verify physical
  terminal/browser rendering; no browser or pseudo-terminal automation
  dependency is authorized.
- T-010: Assert exact strings for `8 - 3 - 2 = 3`, `8 - 3 + 2 = 7`,
  `8 + 3 - 2 = 9`, `8 - (3 - 2) = 7`, `8 - 3 * 2 - 1 = 1`,
  `8 - -3 - 2 = 9`, and `-8 - 3 - 2 = -13`.
  First demonstrate failure on the unfixed engine, then pass after the fix.
- T-011/T-012: Reuse the existing bounded CLI helper and browser DOM-fixture
  setup with the real shared engine. Assert the reported chain, mixed chain
  and explicit grouping, plus the reported chain in interactive CLI mode.
  CLI helpers own and clean up their child processes; fixtures need no files
  or server. These checks do not claim new real-browser visual evidence.
- T-001: Include `2 + 3 * 4 = 14`, `(2 + 3) * 4 = 20`,
  `8 / 4 / 2 = 1`, nested grouping and `-1.5 + .5 = -1`.
- T-002: Include empty/whitespace input, `1 +`, `(1 + 2`, `1 2`,
  `2(3)`, `1..2`, unsupported identifiers and non-finite arithmetic.
  Test `1 / 0`, `0 / 0`, `1 / -0` and a calculated zero divisor.
- T-003: Assert exact displayed strings, not approximate numeric equality,
  including the user's `0.1 + 0.2` regression.
- T-004/T-005: Use bounded child-process timeouts, assert stdout/stderr and
  exit codes, and terminate only processes owned by the tests.
- T-006: Use the shared real engine, not a mocked calculator. DOM-fixture
  checks do not establish actual browser rendering or accessibility.
- T-007: Wait for observable server readiness, not a fixed sleep. Close the
  server and await termination in teardown even after assertion failure.
- T-008: Launch the documented browser server and open its loopback URL.
  Calculate `0.1 + 0.2` using Enter, then `1 / 0` using the button, then a
  valid expression. Check focus order, visible feedback, screen-reader
  announcements and layout at 320px. Record browser, observations and result;
  close the tab and stop only the server started for this procedure.
  Manual execution is needed to verify real assistive-technology announcements
  and visual usability without adding browser-automation dependencies.
- T-009: Inspect delivery files and documentation; runtime and arithmetic
  tests provide the executable assertions, not documentation alone.

## Evidence and readiness

Existing automated bindings remain in place; T-010 through T-012 are implemented
regressions for the subtraction fix. Prior candidate results remain historical.
The unfixed engine failed T-010 with `8 - 3 - 2` returning `7` instead of `3`.
Direct local validation passed all 6 unit tests, followed by all 9
CLI/browser/server/delivery tests. Node syntax checking of `calculator.mjs` and
`git diff --check` also passed. Output is retained in the ignored paths
`.sdlc/test-output/resume-subtraction-unit.txt` and
`.sdlc/test-output/resume-subtraction-integration.txt`.
The framework refused `cycle start` because current Coding authority was
expired; these direct results are unmanaged and do not create framework credit.
Table statuses remain NotRun for managed execution. Built-in `/review` found
no blocking findings for the subtraction candidate, and the user confirmed
that review passed. Framework Review completion has not been recorded because
there is no managed validation cycle. This historical review does not cover
the newly requested red-error display scope.
T-013 through T-015 now define the red-error quality gate and remain NotRun.
The user approved the requirements and Test Plan, explicitly skipped Technical
Design, and directed Coding. Automated assertions are implemented. Before the
terminal change, T-013 failed because it emitted plain text instead of the
required red/reset codes. T-014 passed for the existing browser styling, which
is preserved rather than changed unnecessarily. The existing
unit-first pre-review sequence remains required after error-display changes,
followed by a fresh built-in `/review`; post-review visual checks are separate.
Direct validation of the red-error candidate passed all 6 unit tests, then all
12 CLI/browser/server/delivery tests. Syntax checks passed for the changed
source and test modules, and `git diff --check` passed. Output is retained at
`.sdlc/test-output/red-errors-unit.txt` and
`.sdlc/test-output/red-errors-integration.txt`. The framework again refused
cycle creation due expired Coding authority, so these execution results are
unmanaged; managed table statuses remain NotRun. Built-in `/review` found no
blocking findings for the red-error candidate, and the user explicitly
confirmed the review and authorized commit, branch push and a PR into main.
Framework Review completion remains unrecorded without a managed cycle.
T-008 and T-015 remain unexecuted visual acceptance
checks, not implied passes from automated fixtures.
Automated local results must come from execution. The browser acceptance
procedure remains separate and must not be reported as passed from a DOM fixture.
