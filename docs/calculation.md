# How a plan is calculated

- **Rows.** Every value carries the original rows that made it. A margin carries those of the top and those of the bottom.
- **Left out.** A row without date in a question about time, or without amount in a sum, does not count, and the result says which ones they are. An empty name is a group of its own, so the groups always add up to the total.
- **Months without sales** are zero, not a gap. Weeks that have not come yet are not shown. A period that is not over, or that the range cuts, is marked.
- **Comparing.** If the month is at day 13, it is compared with the first 13 days of the one before. 31 March goes with 28 February. A week is compared with the one 52 weeks before, so that a Monday meets a Monday.
- **Currencies.** One answer per currency. A sum in dollars is never divided by the count of all the rows.
- **A percentage of the total.** The whole is everything in the same time, without the filters that say the part. The rows it shows are the ones of the part. Asked for each part at once, every group is divided by the sum of all of them. When some group takes away from the total, there is no percentage and the amounts are shown.
- **Profit in a month.** When what came in and what went out are in two sheets, each one counts on its own date, and the answer says so.
- **A file that starts later** than the time it is compared with has nothing to compare: the answer says from when it has data, and gives no percentage.
- **Sheets.** Rows only travel from the many to the one: from a payment to its invoice, never back, so nothing is counted twice.
- **Two groups with a limit.** "The top 5 products by month" are the same 5 products in every month.

## The referee
Every plan can also be written in SQL. The tests do it, run it in a real Postgres (PGlite, only in the tests) and compare total, groups and row numbers one by one: 900 random plans over the three businesses and 1,600 over random tables full of holes, negatives, strange names and mixed currencies. The SQL works out joins and dates by itself and shares no code with the engine. There must be no difference.

## Speed
100,000 rows, in the container where it was developed: between 40 and 110 ms the first time. The test fails at 300. Each different value of a column is numbered once and filters are tested once per value: without it, the filtered question takes about 50 % more on the following times.
