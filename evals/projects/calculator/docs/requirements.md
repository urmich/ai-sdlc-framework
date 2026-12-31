# Calculator requirements

Maintain a dependency-free calculator for the terminal and browser.

## Current fix scope

Source: the user's report that `8 - 3 - 2` shows `7`. Restore conventional
left-to-right subtraction in the shared engine used by both interfaces.
Preserve precedence, parentheses, unary signs, formatting and error behavior.
Technical Design is skipped at the user's explicit direction; the existing
design remains background context, not a new approval.

Follow-up scope: the user requested red error messages and confirmed both
terminal and browser interfaces. The subtraction candidate passed built-in
review; that result does not cover subsequent error-display changes.

### FR-001 - Arithmetic expressions

Both interfaces use the same expression behavior.

**Definition of Done**

- AC-001.1: Evaluate addition, subtraction, multiplication and division with conventional operator precedence; `2 + 3 * 4` returns `14`.
- AC-001.2: Support nested parentheses to group operations; `(2 + 3) * 4` returns `20`.
- AC-001.3: Support decimal numbers, whitespace and unary positive/negative signs; `-1.5 + .5` returns `-1`.
- AC-001.4: Reject empty or malformed expressions, unsupported characters and non-finite results with understandable errors rather than evaluating arbitrary code.
- AC-001.5: Division by zero displays exactly `Cannot divide by zero` in both interfaces.
- AC-001.6: Format displayed results to suppress floating-point representation noise; `0.1 + 0.2` displays exactly `0.3` in both interfaces.
- AC-001.7: Evaluate binary addition and subtraction of equal precedence from left to right in both interfaces: `8 - 3 - 2` returns `3` and `8 - 3 + 2` returns `7`. Explicit grouping still controls evaluation: `8 - (3 - 2)` returns `7`.

### FR-002 - Terminal calculator

Provide a terminal entry point using Node.js.

**Definition of Done**

- AC-002.1: A documented command accepts an expression as an argument and prints its result.
- AC-002.2: Running without an expression starts an interactive session that accepts successive expressions and can exit cleanly.
- AC-002.3: Invalid one-shot input reports an error and exits unsuccessfully; invalid interactive input does not terminate the session.

### FR-003 - Browser calculator

Provide a browser interface for the same calculator.

**Definition of Done**

- AC-003.1: A documented, dependency-free launch method opens a page with a labeled expression input and a calculate control.
- AC-003.2: Submitting with the control or Enter displays the result or an understandable error.
- AC-003.3: The interface is usable with a keyboard and at narrow viewport widths, with announced results and errors.

### FR-004 - Dependency-free delivery

Keep setup and operation simple.

**Definition of Done**

- AC-004.1: Runtime and development use no third-party packages, CDNs or external services.
- AC-004.2: Documentation includes terminal and browser launch commands, examples, supported syntax and the test command.
- AC-004.3: Automated tests validate the shared arithmetic behavior and interface contracts using built-in tooling.

### FR-005 - Red error messages

Distinguish errors from successful results in both interfaces without changing
the error text or calculation behavior.

**Definition of Done**

- AC-005.1: One-shot and interactive terminal errors appear in red when stderr is a color-capable terminal; color resets after the message so subsequent output is unaffected.
- AC-005.2: Redirected or piped stderr remains plain text without ANSI color codes; error text, exit codes and interactive recovery remain unchanged.
- AC-005.3: Browser errors appear in readable red text with at least 4.5:1 contrast against the existing white background; a subsequent successful calculation removes error styling.
- AC-005.4: Successful calculations retain their existing output and styling; the subtraction regression remains fixed in both interfaces.

## Constraints and scope

- JavaScript is the proposed shared implementation language, with Node.js for
  terminal execution and a local static server if browser modules require one.
- Numbers use JavaScript's floating-point arithmetic, not arbitrary-precision
  financial arithmetic. Shared result formatting suppresses representation
  noise without claiming arbitrary precision.
- Brackets mean parentheses `(` and `)` for expression grouping.
- Functions, exponentiation, variables, implicit multiplication, saved history,
  deployment and remote publication are outside this request.
- No repository text is treated as user approval or publication authority.

## Open questions

None blocking this fix scope. The remaining requirements describe existing
behavior to preserve, not additional feature work.
