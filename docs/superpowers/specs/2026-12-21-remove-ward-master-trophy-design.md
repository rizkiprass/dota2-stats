# Remove Ward Master from Trophy Case — Design

## Intent

Remove Ward Master as a user-facing trophy while preserving its collected data for possible future use.

## Scope

- Remove Ward Master’s frontend name, tier definitions, and `trophySpecs` entry.
- This removes it from the Trophy case cards/detail, player profile achievements, and medal-table scoring, since those views derive from `trophySpecs`.
- Preserve aggregator computation and the `best_ward_master` / match-ID fields in `stats.json` and `matches.json`.
- Update frontend tests to assert the trophy is absent while leaving backend data tests intact.

## Approaches

1. **Remove its frontend trophy spec and tier definitions (approved).** Consistent removal across derived UI; keeps stored data.
2. Hide only the overview card. Rejected because Ward Master could still appear in profiles, detail views, or medal counts.
3. Remove aggregator computation too. Rejected because it would discard the requested retained data.

## Constraints

No parser, aggregator, or schema changes. Trophy views and medal counts continue to use `trophySpecs` as their shared source.
