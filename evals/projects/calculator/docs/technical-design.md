# Calculator Technical Design

Sources: approved `docs/requirements.md` and `docs/test-plan.md`.
This document proposes implementation; no runnable code has been created.

## Components and interfaces

| Component | Responsibility | Requirements / tests |
| --- | --- | --- |
| `calculator.mjs` | Pure shared expression evaluation and display formatting; exports `evaluate(expression)`, `formatResult(number)` and `calculate(expression)` returning a display string | FR-001; T-001 through T-006 |
| `cli.mjs` | Node entry point for argument and interactive input | FR-002; T-004, T-005 |
| `index.html`, `browser.mjs`, `styles.css` | Native form, controller and responsive presentation; import the shared engine | FR-003; T-006, T-008 |
| `server.mjs` | Loopback-only static server for explicitly allowed browser assets | FR-003, FR-004; T-007 |
| `test/*.test.mjs` | Built-in Node test runner, assertions, child processes and HTTP clients | FR-004; T-001 through T-009 |
| `README.md` | Commands, syntax, examples, limitations and tests | FR-004; T-009 |

Use ES modules directly via `.mjs`. No package manifest, dependencies, bundler,
transpilation, generated assets or build command is needed. Node 22 or newer and
a modern browser supporting modules are operational prerequisites; this host's
Node 24 runtime has been verified.

## Expression grammar and evaluation

- Recognize decimal literals such as `12`, `12.5`, `.5` and `5.`, whitespace,
  binary `+ - * /`, parentheses and unary `+ -`.
- Do not accept exponent notation, identifiers, functions, implicit
  multiplication, hexadecimal numbers or alternative bracket characters.
- Tokenize while tracking whether an operand or operator is expected. Reject
  missing operands/operators, unknown characters and unmatched parentheses.
- Use iterative operator/value stacks rather than recursive parsing.
  Parentheses group operations; unary signs have highest precedence, followed
  by multiplication/division and then addition/subtraction. Binary operators
  are left associative and chained unary signs apply from right to left.
- Consume the entire expression and require exactly one final value.
  All evaluation state is local to the call; there is no persistence or shared
  mutable calculation state.
- Before division, compare the divisor to zero (including negative zero) and
  throw `Error("Cannot divide by zero")`.
- Reject non-finite literals and intermediate/final results with clear errors.
  Invalid expressions never execute as JavaScript.

## Numeric display contract

Evaluation uses JavaScript numbers; formatting does not alter intermediate
arithmetic. Format finite results using up to 15 significant decimal digits, remove
unnecessary trailing zeros by converting the rounded representation back to
a number, then produce its standard string form. Normalize negative zero to `0`.
This yields `0.3` for `0.1 + 0.2` and retains small nonzero values using scientific
notation where appropriate. At the finite numeric limit, use 14 significant
digits if rounding to 15 would overflow. Display precision is not arbitrary-precision
arithmetic; recurring fractions are rounded to this stated precision.
Both interfaces call `calculate` so they cannot diverge in formatting.

## Terminal behavior

- `node cli.mjs "2 + 3 * 4"` prints `14` and exits with code 0.
- Join multiple supplied arguments with spaces for normal shell usage; document
  quoting expressions to avoid shell interpretation of `*` and parentheses.
- Errors go to stderr and set a nonzero exit code in one-shot mode.
- Without arguments, use built-in `node:readline` for successive lines. Show
  prompts only when input/output are terminals, keeping piped input deterministic.
- `exit`, `quit`, EOF or interruption end the session cleanly. Expression errors
  display their message but allow the next interactive calculation.

## Browser behavior

- Use a native form with a visible input label, calculate submit button and
  result/error feedback in a live region. One submit handler handles button
  activation and Enter consistently.
- Export controller initialization so Node integration tests can supply a
  minimal DOM fixture while exercising the actual engine and handler.
- Set feedback using `textContent`, never `innerHTML`. Clear prior error styling
  after success. Do not persist or transmit expressions.
- Use fluid widths, wrapping feedback, visible focus indicators, readable
  contrast and no fixed minimum layout width. Verify actual 320px usability
  and assistive-technology announcements via T-008; fixture tests are not a
  substitute.

## Local server and delivery

- `node server.mjs` serves at `http://127.0.0.1:3000`.
- Support an explicit port argument, including port 0 for isolated automated
  tests; print the actual listening URL only once ready.
- Export server creation for tests and run the entry point only when executed
  directly. Use built-in `node:http`, file APIs and module URL resolution.
- Serve only `/`, `/index.html`, `/browser.mjs`, `/calculator.mjs` and
  `/styles.css`, with explicit content types. Resolve assets relative to the
  module, not the shell's current directory. Missing/traversal requests return
  an error rather than reading arbitrary paths.
- Support GET/HEAD, report unsupported methods appropriately, and report bind
  errors without claiming readiness. No remote access or external service is
  required. Independent HTTP requests share no calculation state.
- README documents launch methods, supported syntax, exact error, precision
  behavior and `node --test`. Ignore only owned generated test-output paths.

## Validation and boundaries

Implement the planned test paths without changing approved acceptance
conditions. Unit tests run before CLI/browser/server/delivery tests; every fix
requires a new full pre-review cycle. Test teardown owns its child processes
and server instances, uses bounded waits and leaves no output in the candidate.
No lint/build tooling exists; use Node syntax checking and the built-in test
runner without installing packages.

Built-in `/review` follows successful local pre-review validation. The manual
browser acceptance check remains NotRun until observed. No push, PR, merge,
deployment, CI changes or remote execution is authorized by this design.
