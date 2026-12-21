# Home Trophy Glance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a homepage card showing the top five medal-table players and a link to the full Trophy case.

**Architecture:** Reuse `medalTable(stats)` and the existing player-name/link UI in a small summary component rendered from `Summary`. Keep the complete Trophy case page and all trophy scoring unchanged; use local component styling consistent with existing summary cards.

**Tech Stack:** React, TypeScript, TanStack Router, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-21-home-trophy-glance-design.md`

## Global Constraints

- Reuse existing `medalTable(stats)` ranking; do not change scoring or trophy data.
- Show at most five players with rank, player, gold, silver, bronze, and total.
- Provide a link to `/trophy-case`.
- Preserve responsive behavior and existing homepage visual conventions.

## Review Focus

- More than five eligible players: only the first five in `medalTable` order are shown.
- Fewer than five or zero medal winners: show available rows or a concise empty-state message, and keep the full Trophy case link available.
- On narrow viewports, the card does not introduce horizontal page overflow.
- Player rows use the existing player-link behavior and remain navigable.

---

### Task 1: Add the homepage trophy summary

**Files:**
- Modify: `web/src/components/Summary.tsx`
- Modify: `web/src/styles.css`
- Test: `web/tests/dashboard.spec.ts`

**Interfaces:**
- Consumes: `medalTable(stats: Stats): MedalRow[]` from `web/src/lib/derived.ts` and existing `PlayerName` from `web/src/components/ui`.
- Produces: a summary card in the homepage bento grid with at most five medal rows and a TanStack Router link to `/trophy-case`.

- [x] **Step 1: Add a focused dashboard test first**
  - Navigate to `/` and wait for dashboard stats.
  - Assert the card heading `Trophy leaders` is visible.
  - Assert it contains at most five ranked player rows and a link named `View full trophy case` targeting `/trophy-case`.
  - Use a deterministic stats response with at least six medal winners so the test can verify that rank six is not included and the visible rows preserve medal-table order.
  - Verify that the no-medal empty state still includes the full-case link and that player rows link to their profiles.

- [x] **Step 2: Run the focused test and confirm it fails**

  Run: `npx playwright test tests/dashboard.spec.ts --grep "homepage trophy leaders" --reporter=line`

  Expected: failure because the homepage does not yet render the trophy leaders card.

- [x] **Step 3: Implement the compact medal glance**

  In `Summary.tsx`, add a component that accepts `stats`, calls `medalTable(stats)`, renders `rows.slice(0, 5)`, and is placed in the existing `.bento` grid. Render rank, `PlayerName`, medal counts, and total. If no players qualify, show a short empty-state message while retaining the full Trophy case link.

  In `styles.css`, add compact table/card styling that fits the existing bento layout and remains readable on mobile.

- [x] **Step 4: Run the focused dashboard test**

  Run: `npx playwright test tests/dashboard.spec.ts --grep "homepage trophy leaders" --reporter=line`

  Expected: PASS; exactly the top five are rendered in expected order and the link opens `/trophy-case`.

- [x] **Step 5: Verify build and UI suite**

  Run: `npm run build`

  Expected: TypeScript check and production build succeed.

  Run: `npm run test:ui`

  Expected: all enabled Playwright tests pass; existing environment-dependent skips remain skipped.
