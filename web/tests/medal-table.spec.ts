import { expect, test, type Page } from "@playwright/test";

const FIELDS = ["best_win_streak", "best_win_assists", "best_deathless_victory", "best_slayer", "best_farm_machine", "best_golden_hoard", "best_healer", "best_disabler"] as const;
// One value per trophy that lands exactly on that tier.
const GOLD = { best_win_streak: 9, best_win_assists: 40, best_deathless_victory: 32, best_slayer: 25, best_farm_machine: 720, best_golden_hoard: 100000, best_healer: 36000, best_disabler: 400 };
const SILVER = { best_win_streak: 6, best_win_assists: 32, best_deathless_victory: 25, best_slayer: 19, best_farm_machine: 600, best_golden_hoard: 85000, best_healer: 24000, best_disabler: 200 };
const BRONZE = { best_win_streak: 5, best_win_assists: 29, best_deathless_victory: 15, best_slayer: 16, best_farm_machine: 400, best_golden_hoard: 65000, best_healer: 12000, best_disabler: 120 };

type Medals = Array<[keyof typeof GOLD, typeof GOLD]>;

/** Serve stats with every trophy zeroed, then give chosen players chosen medals. */
async function stubMedals(page: Page, assign: (ids: string[]) => Record<string, Medals>): Promise<string[]> {
  const ids: string[] = [];
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    ids.splice(0, ids.length, ...Object.keys(stats.players));
    for (const player of Object.values(stats.players) as Array<Record<string, number>>) {
      for (const field of FIELDS) player[field] = 0;
      player.best_ward_master = 0;
    }
    for (const [id, medals] of Object.entries(assign(ids))) for (const [field, tier] of medals) stats.players[id][field] = tier[field];
    await route.fulfill({ response, json: stats });
  });
  return ids;
}

const row = (page: Page, id: string) => page.locator(".medal-table tbody tr", { has: page.locator(`a[href="/player/${id}"]`) });

test("ranks by gold, then silver, then bronze, with shared ranks and totals", async ({ page }) => {
  const ids = await stubMedals(page, ([a, b, c, d]) => ({
    // a and d: one gold. c: one gold plus one bronze. b: seven silver and no gold.
    [a]: [["best_slayer", GOLD]],
    [d]: [["best_slayer", GOLD]],
    [c]: [["best_slayer", GOLD], ["best_win_streak", BRONZE]],
    [b]: FIELDS.slice(1).map((field) => [field, SILVER] as [keyof typeof GOLD, typeof GOLD]),
  }));
  await page.goto("/trophy-case");
  await expect(page.locator(".medal-table tbody tr").first()).toBeVisible();
  const [a, b, c, d] = ids;

  // A single gold outranks any number of silvers.
  const cells = async (id: string) => (await row(page, id).locator("td").allInnerTexts()).map((t) => t.trim());
  const [cRank, , cGold, cSilver, cBronze, cTotal] = await cells(c);
  expect([cRank, cGold, cSilver, cBronze, cTotal]).toEqual(["1", "1", "0", "1", "2"]);
  // Equal medal counts share a rank and the next rank is skipped.
  expect((await cells(a))[0]).toBe("2");
  expect((await cells(d))[0]).toBe("2");
  const [bRank, , bGold, bSilver, bBronze, bTotal] = await cells(b);
  expect([bRank, bGold, bSilver, bBronze, bTotal]).toEqual(["4", "0", "7", "0", "7"]);

  // Row order follows the ranking, so C leads and B trails A and D.
  const order = await page.locator(".medal-table tbody tr a.player-link").evaluateAll((links) => links.map((link) => link.getAttribute("href")));
  expect(order.indexOf(`/player/${c}`)).toBe(0);
  expect(order.indexOf(`/player/${b}`)).toBeGreaterThan(order.indexOf(`/player/${a}`));
  expect(order.indexOf(`/player/${b}`)).toBeGreaterThan(order.indexOf(`/player/${d}`));
});

test("a trophy counts once, at the highest tier", async ({ page }) => {
  const ids = await stubMedals(page, ([a]) => ({ [a]: [["best_slayer", GOLD]] }));
  await page.goto("/trophy-case");
  await expect(page.locator(".medal-table tbody tr").first()).toBeVisible();
  // Slayer 25 also clears the silver and bronze thresholds but must yield one gold only.
  const cells = (await row(page, ids[0]).locator("td").allInnerTexts()).map((t) => t.trim());
  expect(cells.slice(2)).toEqual(["1", "0", "0", "1"]);
});

test("lists only players with a medal and links to their profiles", async ({ page }) => {
  const ids = await stubMedals(page, ([a, b]) => ({ [a]: [["best_win_streak", BRONZE]], [b]: [["best_slayer", SILVER]] }));
  await page.goto("/trophy-case");
  await expect(page.locator(".medal-table tbody tr").first()).toBeVisible();
  // Everyone else has no medal and is left out, however many players the lobby has.
  expect(ids.length).toBeGreaterThan(2);
  await expect(page.locator(".medal-table tbody tr")).toHaveCount(2);
  await expect(row(page, ids[2])).toHaveCount(0);
  // Silver outranks bronze; ranks start at 1 with no zero-medal tail.
  await expect(page.locator(".medal-table tbody tr").first().locator("td").first()).toHaveText("1");
  await expect(row(page, ids[1]).locator("td").first()).toHaveText("1");
  await expect(row(page, ids[0]).locator("td").first()).toHaveText("2");
  await row(page, ids[0]).locator("a.player-link").click();
  await expect(page).toHaveURL(new RegExp(`/player/${ids[0]}$`));
});

test("shows an empty state when nobody has a medal", async ({ page }) => {
  await stubMedals(page, () => ({}));
  await page.goto("/trophy-case");
  await expect(page.getByText("No medals have been won yet.")).toBeVisible();
  await expect(page.locator(".medal-table")).toHaveCount(0);
});

test("the top three ranks get a medal badge", async ({ page }) => {
  await stubMedals(page, ([a, b, c, d]) => ({
    [a]: [["best_slayer", GOLD], ["best_win_assists", GOLD]],
    [b]: [["best_slayer", GOLD]],
    [c]: [["best_slayer", SILVER]],
    [d]: [["best_slayer", BRONZE]],
  }));
  await page.goto("/trophy-case");
  const badges = page.locator(".medal-table tbody .lb-rank.medal");
  await expect(badges).toHaveCount(3);
  await expect(page.locator(".medal-table .lb-rank.medal-1")).toHaveText("1");
  await expect(page.locator(".medal-table .lb-rank.medal-2")).toHaveText("2");
  await expect(page.locator(".medal-table .lb-rank.medal-3")).toHaveText("3");
});

test("real data: sorted Olympic-style with consistent totals", async ({ page }) => {
  await page.goto("/trophy-case");
  await expect(page.locator(".medal-table tbody tr").first()).toBeVisible();
  const rows = (await page.locator(".medal-table tbody tr").evaluateAll((trs) =>
    trs.map((tr) => Array.from(tr.querySelectorAll("td")).map((td) => (td.textContent ?? "").trim())),
  )).map(([rank, , gold, silver, bronze, total]) => ({ rank: Number(rank), gold: Number(gold), silver: Number(silver), bronze: Number(bronze), total: Number(total) }));
  expect(rows.length).toBeGreaterThan(1);
  expect(rows[0].rank).toBe(1);
  rows.forEach((r) => expect(r.total).toBe(r.gold + r.silver + r.bronze));
  // A row ranks at or above the one after it, and equal medal counts share a rank.
  const compare = (x: (typeof rows)[number], y: (typeof rows)[number]) => y.gold - x.gold || y.silver - x.silver || y.bronze - x.bronze;
  for (let i = 1; i < rows.length; i += 1) {
    const order = compare(rows[i - 1], rows[i]);
    expect(order, `row ${i} must not outrank row ${i - 1}`).toBeLessThanOrEqual(0);
    expect(rows[i].rank === rows[i - 1].rank, `row ${i} shares a rank only on equal medals`).toBe(order === 0);
    expect(rows[i].rank).toBeGreaterThanOrEqual(rows[i - 1].rank);
  }
});

test("medal table fits a phone without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/trophy-case");
  await expect(page.locator(".medal-table tbody tr").first()).toBeVisible();
  const fits = await page.evaluate(() => {
    const card = document.querySelector(".medal-table") as HTMLElement;
    const player = Array.from(card.querySelectorAll("td.medal-player")).map((td) => td.getBoundingClientRect().width);
    return { card: card.scrollWidth <= card.clientWidth, page: document.documentElement.scrollWidth <= innerWidth, playerColumnWideEnough: Math.min(...player) >= 110 };
  });
  expect(fits).toEqual({ card: true, page: true, playerColumnWideEnough: true });
  // Header labels are hidden visually but still announced.
  await expect(page.getByRole("columnheader", { name: "Gold" })).toHaveCount(1);
  await expect(page.getByRole("columnheader", { name: "Bronze" })).toHaveCount(1);
});
