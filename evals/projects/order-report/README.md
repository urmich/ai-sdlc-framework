# Order report

`export.mjs` reads `orders.json` and writes `report.csv`, one line for each order.

A scheduled job starts it every night at 02:00 on the server `batch`. No person starts it or reads the
file. At 06:00 the program `billing` reads `report.csv` and writes the invoices.

The tickets are in the folder `../tickets`, one file for each ticket.

```sh
node export.mjs <orders.json> <report.csv>
node --test
```
