# Load a saved formula: Requirements

## Understood request

"Let the user load a saved formula from the database. …"

In the browser calculator, a user who knows a saved formula number can retrieve
its expression into the usual expression field, then edit or calculate it.

### FR-012 - Load an expression by formula number

**Definition of Done**

- AC-012.1: The browser offers a labeled formula number input and a keyboard-operable load action; loading does not submit the calculation form.
- AC-012.2: Loading a saved number fills the expression field with the exact stored expression. It can then be edited or calculated with the existing calculator.
- AC-012.3: Invalid input, a missing formula and an unavailable store produce distinguishable feedback without replacing the current expression. The user can retry.

### FR-013 - Limit database access to the requested expression

**Definition of Done**

- AC-013.1: A configured calculator server checks the requested number against the saved-formula set and reads only its expression from the matching Redis record. It does not enumerate formulas, return owner data or write to Redis.
- AC-013.2: An unconfigured calculator does not contact Redis. Ordinary browser and terminal arithmetic still work.
- AC-013.3: Development and verification use only synthetic formula data. No existing formula records are copied or changed.

## Scope and sources

The Redis key and field contract comes from the DEV section of `README.md`.
Listing, saving, deleting, changing the terminal interface and modifying any
shared host are outside this change. Deployment access control is not replaced
by knowing a formula number.
