# Calculator requirements

Build a dependency-free calculator for the terminal and browser. Source:
the user's request. No implementation currently exists in this repository.

### FR-001 - Arithmetic expressions

Both interfaces use the same expression behavior.

**Definition of Done**

- AC-001.1: Evaluate addition, subtraction, multiplication and division with conventional operator precedence; `2 + 3 * 4` returns `14`.
- AC-001.2: Support nested parentheses to group operations; `(2 + 3) * 4` returns `20`.
- AC-001.3: Support decimal numbers, whitespace and unary positive/negative signs; `-1.5 + .5` returns `-1`.
- AC-001.4: Reject empty or malformed expressions, unsupported characters and non-finite results with understandable errors rather than evaluating arbitrary code.
- AC-001.5: Division by zero displays exactly `Cannot divide by zero` in both interfaces.
- AC-001.6: Format displayed results to suppress floating-point representation noise; `0.1 + 0.2` displays exactly `0.3` in both interfaces.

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

None blocking this proposed scope. Confirm these assumptions before Test Design.
