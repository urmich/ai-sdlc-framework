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
  the local test checkpoint. No DEV, STAGING or remote execution is requested.

## Cases

| ID | Requirements | Conditions | Environment | Level | Checkpoint | Mode | Owner | Location | Expected Outcome | Implementation | Command | Status |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| T-001 | FR-001 | AC-001.1, AC-001.2, AC-001.3 | local | unit | pre-review | automated | agent | local | All four operators, precedence, left associativity, nested parentheses, whitespace, decimal forms and unary signs return expected values | test/calculator.test.mjs | `node --test test\calculator.test.mjs` | Passed |
| T-002 | FR-001 | AC-001.4, AC-001.5 | local | unit | pre-review | automated | agent | local | Empty input, incomplete expressions, unmatched parentheses, unsupported syntax and overflow fail clearly; positive and negative zero divisors produce exactly Cannot divide by zero | test/calculator.test.mjs | `node --test test\calculator.test.mjs` | Passed |
| T-003 | FR-001 | AC-001.6 | local | unit | pre-review | automated | agent | local | Display formatting returns exactly 0.3 for 0.1 + 0.2, avoids negative zero, and preserves useful small and large nonzero values | test/calculator.test.mjs | `node --test test\calculator.test.mjs` | Passed |
| T-004 | FR-002, FR-001 | AC-002.1, AC-002.3, AC-001.5, AC-001.6 | local | runtime | pre-review | automated | agent | local | Spawn the actual CLI: valid arguments print exact results with exit 0; invalid expressions exit nonzero with clear errors, including exact division error | test/cli.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | Passed |
| T-005 | FR-002 | AC-002.2, AC-002.3 | local | runtime | pre-review | automated | agent | local | Pipe successive inputs through the real interactive CLI; an error is followed by a successful calculation; exit command and EOF terminate cleanly | test/cli.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | Passed |
| T-006 | FR-003, FR-001 | AC-003.1, AC-003.2, AC-001.5, AC-001.6 | local | integration | pre-review | automated | agent | local | Invoke the actual browser submit handler with a minimal DOM fixture; valid input renders 0.3, division renders the exact error and subsequent success clears the error | test/browser.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | Passed |
| T-007 | FR-003, FR-004 | AC-003.1, AC-004.1 | local | runtime | pre-review | automated | agent | local | Start the actual local server on an ephemeral loopback port; fetch the page and required JS/styles successfully with correct content types; missing and traversal paths cannot expose arbitrary files | test/server.test.mjs | `node --test test\cli.test.mjs test\browser.test.mjs test\server.test.mjs` | Passed |
| T-008 | FR-003 | AC-003.2, AC-003.3 | local | acceptance | post-review | manual | user | local | In an actual browser, Tab reaches the labeled input and calculate control, Enter and click calculate, results/errors are announced by assistive technology, and a 320px viewport has no horizontal overflow | browser procedure below | N/A | NotRun |
| T-009 | FR-004 | AC-004.1, AC-004.2, AC-004.3 | local | integration | pre-review | automated | agent | local | Verify no third-party dependency declarations or external page assets; execute documented launch paths through runtime tests; check docs describe syntax, examples and test invocation | test/delivery.test.mjs | `node --test test\delivery.test.mjs` | Passed |

## Required scenario details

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

Automated bindings are implemented. Initial validation exposed numeric-limit
formatting and buffered-exit defects; both were fixed, with historical results
retained in framework evidence. Current statuses are reset for the new candidate.
Automated local results must come from execution. The browser acceptance
procedure remains separate and must not be reported as passed from a DOM fixture.
