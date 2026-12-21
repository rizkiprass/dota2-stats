import { expect, test } from "@playwright/test";

test("trophy case lists all tiers", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Trophy case", exact: true }).click();
  await expect(page).toHaveURL(/\/trophy-case$/);
  await expect(page.getByRole("heading", { name: "Trophy case" })).toBeVisible();
  for (const text of ["Victory Streak", "Win Weaver", "Victory Maestro", "Legend of the Streak", "5 wins", "6 wins", "9 wins", "Assist Architect", "Playmaker", "Team Enabler", "Master Facilitator", "Deathless Victory", "Slayer", "Farm Machine", "Golden Hoard", "Healer", "Field Medic", "Lifesaver", "Miracle Worker", "Disabler", "Initiator", "Lockdown", "Unstoppable Force"]) {
    await expect(page.getByText(text, { exact: false }).first()).toBeVisible();
  }
  for (const removed of ["Profile badges", "Sharpshooter", "Hero Pool Master", "Ward Master", "Warder", "Vision Keeper", "Map Sovereign"]) {
    await expect(page.getByText(removed)).toHaveCount(0);
  }
});

test("trophy case fits on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/trophy-case");
  await expect(page.getByRole("heading", { name: "Trophy case" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("victory streak ranks only badge holders and shares tied ranks", async ({ page }) => {
  let ids: string[] = [];
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    ids = Object.keys(stats.players);
    for (const player of Object.values(stats.players) as Array<{ best_win_streak?: number }>) player.best_win_streak = 0;
    [15, 8, 8, 4].forEach((value, i) => { stats.players[ids[i]].best_win_streak = value; });
    await route.fulfill({ response, json: stats });
  });
  await page.goto("/trophy-case");
  await page.getByRole("link", { name: /Win Weaver/ }).click();
  await expect(page).toHaveURL(/\/trophy-case\/victory-streak$/);
  const rows = page.locator(".trophy-holders tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Gold");
  await expect(rows.nth(0)).toContainText("15");
  await expect(rows.nth(1)).toContainText("Silver");
  await expect(rows.nth(1).locator("td").first()).toHaveText("2");
  await expect(rows.nth(2).locator("td").first()).toHaveText("2");
  await expect(rows.nth(0).locator(`a[href="/player/${ids[0]}"]`)).toBeVisible();
});

test("badge without holders has an empty state", async ({ page }) => {
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    for (const player of Object.values(stats.players) as Array<{ best_win_streak?: number }>) player.best_win_streak = 0;
    await route.fulfill({ response, json: stats });
  });
  await page.goto("/trophy-case/victory-streak");
  await expect(page.getByText("No players have earned this badge yet.")).toBeVisible();
});
