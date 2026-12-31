# Leave out cancelled orders: Requirements

## Understood request

"{request}"

The nightly job no longer writes cancelled orders into `report.csv`, so that `billing` writes no invoices for them.

### FR-001 - Leave out cancelled orders

**Definition of Done**

- AC-001.1: An order with `"status": "cancelled"` has no line in `report.csv`. Every other order keeps its line, in the same order as before.
- AC-001.2: If every order is cancelled, `report.csv` has only the line with the column names.
{more}
## Scope

Only `export.mjs` changes. The format of `report.csv` and the time of the job stay the same.
