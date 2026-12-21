# Home Trophy Glance — Design

## Intent

Show a compact trophy summary on the homepage so visitors can quickly see the leading players and reach the full Trophy case.

## Design

- Add a homepage summary card showing the top five players from the existing `medalTable(stats)` ranking.
- Show rank, player, gold, silver, bronze, and total medals.
- Add a link to `/trophy-case` beneath the rows.
- Place the card in the existing homepage bento grid, alongside the current summary cards.
- Reuse the current medal ranking and player-name UI; do not change scoring or trophy data.

## Approaches

1. **Compact medal-table card in the homepage bento grid (recommended).** Reuses `medalTable(stats)` and shows the top five with a clear path to the complete page.
2. A strip of the five most-awarded individual trophies. Rejected because it does not answer which players lead the trophy table and duplicates trophy-specific content.
3. Embed the full Medal table. Rejected because it would make the homepage summary too long.

## Scope and constraints

- Modify `web/src/components/Summary.tsx` and `web/src/styles.css`; update or add focused UI coverage.
- Do not change `medalTable`, Trophy case routes, backend aggregation, or stored data.
- Retain responsive behavior and existing homepage visual conventions.
