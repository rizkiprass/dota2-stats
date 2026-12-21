import { expect, test } from "@playwright/test";

for (const [assists, tier] of [[28, ""], [29, "Bronze"], [31, "Bronze"], [32, "Silver"], [39, "Silver"], [40, "Gold"]] as const) {
  test(`assist achievement tier for ${assists}`, async ({ page }) => {
    let id = "";
    await page.route("**/stats.json", async (route) => {
      const response = await route.fetch();
      const stats = await response.json();
      id = Object.keys(stats.players)[0];
      stats.players[id].best_win_assists = assists;
      await route.fulfill({ response, json: stats });
    });
    await page.goto("/");
    await expect.poll(() => id).not.toBe("");
    await page.goto(`/player/${id}`);
    await expect(page.locator(".dp-name")).toBeVisible();
    const badge = page.getByTestId("assist-achievement");
    if (!tier) await expect(badge).toHaveCount(0);
    else {
      await expect(badge).toContainText(`Assist Architect · ${tier}`);
      await expect(badge).toContainText(`Personal best: ${assists} assists in a win`);
    }
  });
}

test("assist holders include only qualified players sorted by record", async ({ page }) => {
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    const players = Object.values(stats.players) as Array<{ best_win_assists?: number }>;
    players.forEach((player) => { player.best_win_assists = 0; });
    [28, 32, 50, 32].forEach((value, i) => { players[i].best_win_assists = value; });
    await route.fulfill({ response, json: stats });
  });
  await page.goto("/trophy-case/assist-architect");
  const rows = page.locator(".trophy-holders tbody tr");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("Gold");
  await expect(rows.nth(0)).toContainText("50");
  await expect(rows.nth(1).locator("td").first()).toHaveText("2");
  await expect(rows.nth(2).locator("td").first()).toHaveText("2");
});
