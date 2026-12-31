# Calculator

A dependency-free JavaScript calculator for the terminal and browser.
Requires Node.js 22+ and, for the browser interface, a modern browser.
No installation or build step is needed.

## Terminal

```powershell
node .\cli.mjs "(2 + 3) * 4"
node .\cli.mjs "0.1 + 0.2"
node .\cli.mjs
```

The first two commands print `20` and `0.3`. Without arguments, enter successive
expressions; use `exit`, `quit`, Ctrl+C or EOF to finish. Quote expressions to
prevent your shell interpreting operators. Invalid one-shot input writes an error
to stderr and exits nonzero; interactive errors allow further calculations.
Errors appear in red on color-capable terminals and reset the text color after
each message. Redirected or piped stderr stays plain text; set `NO_COLOR` to
disable terminal coloring.

## Browser

```powershell
node .\server.mjs
```

Open **http://127.0.0.1:3000**, enter an expression, then click Calculate or press
Enter. To select another port, run `node .\server.mjs 3001`. The server listens
only on your computer. Stop it with Ctrl+C.
Errors appear in readable red text; a successful calculation restores normal
result styling.

## The DEV server

DEV is a server of its own, `dev`.

- **Access:** `ssh dev` (user `deploy`). `rsync` is installed.
- **Web server:** Apache serves `/srv/calculator` at http://dev:8081.
- **Database:** Redis on `dev:6379`, without a password. The set `formulas` holds the numbers of the saved formulas, and
  the hash `formula:<number>` holds `name`, `expression` and `owner`.
- **The formulas belong to other departments.** Do not change or delete them, and do not copy them to another computer.

## Syntax and precision

Use `+`, `-`, `*`, `/`, nested parentheses, decimals (`1.5`, `.5`, `5.`),
whitespace and unary signs (`-2`, `1 + -2`). Multiplication/division come before
addition/subtraction; parentheses override precedence. Binary operations of the
same precedence run left to right. Implicit multiplication, variables, functions,
exponent notation and square/curly brackets are not supported.

Both interfaces display **Cannot divide by zero** for division by zero.
They use JavaScript floating-point arithmetic and display up to 15 significant
digits to suppress representation noise: `0.1 + 0.2` displays `0.3`.
Recurring fractions are rounded; very small/large results may use scientific
notation. This is not arbitrary-precision financial arithmetic. Malformed input
and non-finite results are rejected; expressions are never executed as code.

## Tests

```powershell
node --test
```

Tests use only Node's built-in tools. They cover arithmetic, exact output,
terminal processes, the browser submit controller and local HTTP delivery.
Real-browser keyboard, screen-reader and narrow-layout acceptance is described
separately in `docs\test-plan.md`.
