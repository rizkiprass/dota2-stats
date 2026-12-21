# Remove Ward Master Trophy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Remove Ward Master from all user-facing trophy views while retaining its aggregated data.

**Architecture:** Remove Ward Master from the frontend's shared `trophySpecs` source and remove its frontend-only tier/name constants. Keep aggregator computation and `PlayerRecord` fields intact. Update UI tests so they assert removal while other trophy behavior remains covered.

**Tech Stack:** TypeScript, React, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-remove-ward-master-trophy-design.md`

## Global Constraints

- Preserve `best_ward_master` and `best_ward_master_match_id` aggregation and published fields.
- Remove Ward Master consistently from trophy cards, detail, player achievements, and medal-table scoring.
- Make no parser, aggregator, or schema changes.

## Review Focus

- Ward data remains available in the stats type and producer even though it is not a visible trophy.
- Removing the spec does not disturb remaining trophies' rendering or medal counts.
- Trophy overview no longer contains Ward Master or its tier titles.

---

### Task 1: Remove Ward Master from frontend trophy views

**Files:**
- Modify: `web/src/lib/derived.ts`
- Test: `web/tests/trophy-case.spec.ts`
- Test: `web/tests/new-trophies.spec.ts`
- Test: `web/tests/medal-table.spec.ts`
- Test: `web/tests/achievements.spec.ts`
- Keep unchanged: `aggregator/aggregator.py`, `aggregator/test_aggregator.py`, `web/src/types/stats.ts`

**Interfaces:**
- Consumes: existing Ward Master data fields in stats payload.
- Produces: `trophySpecs` excludes the `ward-master` entry; other trophy consumers continue to derive from `trophySpecs`.

- [ ] **Step 1: Update UI tests first**
  - In `trophy-case.spec.ts`, assert Ward Master and its three tier titles/threshold labels are absent.
  - In `new-trophies.spec.ts`, remove Ward Master from holder, profile-achievement, and match-link cases.
  - In `medal-table.spec.ts`, keep zeroing `best_ward_master` in fixtures but remove it from `FIELDS`, `GOLD`, `SILVER`, and `BRONZE` scoring fixtures.
  - In `achievements.spec.ts`, continue zeroing `best_ward_master` so live stats cannot create unrelated achievements.

- [ ] **Step 2: Run focused tests and confirm expected failures**

  Run: `npx playwright test tests/trophy-case.spec.ts tests/new-trophies.spec.ts tests/medal-table.spec.ts tests/achievements.spec.ts --reporter=line`

  Expected: failures specifically because Ward Master is still rendered/scored.

- [ ] **Step 3: Remove Ward Master UI configuration**

  In `web/src/lib/derived.ts`, remove `wardMasterName`, `wardMasterTiers`, and the `ward-master` `trophySpecs` entry. Retain `best_ward_master` in `TrophyMetric` and `TrophyMatchField`, since those payload fields remain valid and stored.

- [ ] **Step 4: Rebuild and run focused tests**

  Run: `npm run build`

  Expected: build succeeds.

  Run: `npx playwright test tests/trophy-case.spec.ts tests/new-trophies.spec.ts tests/medal-table.spec.ts tests/achievements.spec.ts --reporter=line`

  Expected: all focused tests pass; Ward Master has no user-facing trophy representation.

- [ ] **Step 5: Verify retained data contract**

  Run: `python3 -m unittest aggregator.test_aggregator`

  Expected: existing Ward Master aggregation tests pass and retain values/match IDs.
