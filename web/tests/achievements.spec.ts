import { test, expect } from "@playwright/test";

for (const [streak, title, tier] of [
  [4, "", ""],
  [5, "Win Weaver", "Bronze"],
  [6, "Victory Maestro", "Silver"],
  [8, "Victory Maestro", "Silver"],
  [9, "Legend of the Streak", "Gold"],
  [12, "Legend of the Streak", "Gold"],
] as const) {
  test(`profile achievement for best streak ${streak}`, async ({ page }) => {
    let playerId = "";
    await page.route("**/stats.json", async (route) => {
      const response = await route.fetch();
      const stats = await response.json();
      playerId = Object.keys(stats.players)[0];
      stats.players[playerId].best_win_streak = streak;
      // The other trophies must not give this player a Trophy case section.
      for (const field of ["best_win_assists", "best_deathless_victory", "best_slayer", "best_farm_machine", "best_golden_hoard", "best_ward_master", "best_healer", "best_disabler"]) stats.players[playerId][field] = 0;
      await route.fulfill({ response, json: stats });
    });
    await page.goto("/");
    await expect.poll(() => playerId).not.toBe("");
    await page.goto(`/player/${playerId}`);
    await expect(page.locator(".dp-name")).toBeVisible();
    if (streak < 5) {
      await expect(page.getByTestId("win-streak-achievement")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: "Trophy case" })).toHaveCount(0);
    } else {
      const badge = page.getByTestId("win-streak-achievement");
      await expect(page.getByRole("heading", { name: "Trophy case" })).toBeVisible();
      await expect(badge).toContainText("Victory Streak");
      await expect(badge).toContainText(title);
      await expect(badge).toContainText(tier);
      await expect(badge).toContainText(`Personal best: ${streak} straight wins`);
    }
  });
}
