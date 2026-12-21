import { expect, test } from "@playwright/test";

const trophies = [
  ["deathless-victory", "best_deathless_victory", 31, "Silver"],
  ["slayer", "best_slayer", 20, "Silver"],
  ["farm-machine", "best_farm_machine", 600, "Silver"],
  ["golden-hoard", "best_golden_hoard", 100000, "Gold"],
  ["healer", "best_healer", 24000, "Silver"],
  ["disabler", "best_disabler", 200, "Silver"],
] as const;

for (const [id, field, value, tier] of trophies) {
  test(`${id} renders the correct tier and holder`, async ({ page }) => {
    await page.route("**/stats.json", async (route) => {
      const response = await route.fetch();
      const stats = await response.json();
      const playerId = Object.keys(stats.players)[0];
      for (const player of Object.values(stats.players) as Array<Record<string, number>>) player[field] = 0;
      stats.players[playerId][field] = value;
      await route.fulfill({ response, json: stats });
    });
    await page.goto(`/trophy-case/${id}`);
    const rows = page.locator(".trophy-holders tbody tr");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(tier);
    await expect(rows.first()).toContainText(value.toLocaleString());
  });
}

test("profile shows the new trophy achievements", async ({ page }) => {
  let playerId = "";
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    playerId = Object.keys(stats.players)[0];
    stats.players[playerId].best_deathless_victory = 32;
    stats.players[playerId].best_slayer = 25;
    stats.players[playerId].best_farm_machine = 720;
    stats.players[playerId].best_golden_hoard = 100000;
    stats.players[playerId].best_ward_master = 50;
    stats.players[playerId].best_healer = 36000;
    stats.players[playerId].best_disabler = 400;
    await route.fulfill({ response, json: stats });
  });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: /Dota/ })).toBeVisible();
  await expect.poll(() => playerId).not.toBe("");
  await page.goto(`/player/${playerId}`);
  await expect(page.getByTestId("deathless-victory-achievement")).toContainText("Deathless Victory");
  await expect(page.getByTestId("slayer-achievement")).toContainText("Slayer");
  await expect(page.getByTestId("farm-machine-achievement")).toContainText("Farm Machine");
  await expect(page.getByTestId("golden-hoard-achievement")).toContainText("Golden Hoard");
  await expect(page.getByTestId("ward-master-achievement")).toHaveCount(0);
  await expect(page.getByTestId("healer-achievement")).toContainText("Healer");
  await expect(page.getByTestId("disabler-achievement")).toContainText("Disabler");
});

const linked = [
  ["assist-architect", "best_win_assists", 45],
  ["deathless-victory", "best_deathless_victory", 33],
  ["slayer", "best_slayer", 22],
  ["farm-machine", "best_farm_machine", 650],
  ["golden-hoard", "best_golden_hoard", 90000],
  ["healer", "best_healer", 20000],
  ["disabler", "best_disabler", 250],
] as const;

for (const [id, field, value] of linked) {
  test(`${id} record links to its match detail`, async ({ page }) => {
    const matchId = "1780000002";
    await page.route("**/stats.json", async (route) => {
      const response = await route.fetch();
      const stats = await response.json();
      const playerId = Object.keys(stats.players)[0];
      for (const player of Object.values(stats.players) as Array<Record<string, number | string | null>>) {
        player[field] = 0;
        player[`${field}_match_id`] = null;
      }
      stats.players[playerId][field] = value;
      stats.players[playerId][`${field}_match_id`] = matchId;
      await route.fulfill({ response, json: stats });
    });
    await page.goto(`/trophy-case/${id}`);
    await expect(page.getByRole("columnheader", { name: "Match" })).toBeVisible();
    const link = page.locator(`.trophy-holders a[href="/matches/${matchId}"]`);
    await expect(link).toHaveCount(1);
    await expect(link).toHaveText("View match →");
  });
}

test("Victory Streak has no match column", async ({ page }) => {
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    const playerId = Object.keys(stats.players)[0];
    stats.players[playerId].best_win_streak = 12;
    await route.fulfill({ response, json: stats });
  });
  await page.goto("/trophy-case/victory-streak");
  await expect(page.locator(".trophy-holders tbody tr").first()).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Match" })).toHaveCount(0);
  await expect(page.locator(".trophy-holders a.trophy-match-link")).toHaveCount(0);
});
