import { test, expect, type ConsoleMessage, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

// Screenshots land here by default so `visual-reviewer` can pick them up by path.
const OUT_DIR = process.env.UI_SHOT_DIR ?? "/tmp/opencode/shots";
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 360, height: 800 };

// Remote fonts and hero art can fail without meaning the app is broken.
function isResourceError(message: ConsoleMessage): boolean {
  const text = message.text();
  return text.includes("Failed to load resource") || text.includes("net::");
}

function watchPage(page: Page): { consoleErrors: string[]; pageErrors: string[] } {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !isResourceError(message)) consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => pageErrors.push(error.message));
  return { consoleErrors, pageErrors };
}

async function gotoDashboard(page: Page): Promise<void> {
  // Set the waiter up before navigation so a fast fetch cannot be missed.
  const statsLoaded = page.waitForResponse((r) => r.url().endsWith("/stats.json") && r.status() === 200);
  const response = await page.goto("/", { waitUntil: "domcontentloaded" });
  expect(response?.status(), "index.html should load").toBe(200);
  await statsLoaded;
  await expect(page.getByRole("heading", { level: 1, name: /Dota/ })).toBeVisible();
  await expect(page.getByRole("alert"), "no connection-error card").toHaveCount(0);
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/**
 * Responsive charts re-measure after a viewport change, so poll instead of
 * sampling once: a late resize must not read as a permanent layout bug.
 */
async function expectNoOverflow(page: Page, message: string): Promise<void> {
  await expect
    .poll(() => horizontalOverflow(page), { timeout: 5_000, message })
    .toBe(0);
}

test.beforeAll(() => {
  mkdirSync(OUT_DIR, { recursive: true });
});

test("desktop dashboard renders and captures", async ({ page }) => {
  const errors = watchPage(page);
  await page.setViewportSize(DESKTOP);
  await gotoDashboard(page);

  expect(await horizontalOverflow(page), "desktop should not scroll horizontally").toBe(0);
  await expect(page.getByRole("heading", { name: "Most toxic player" })).toBeVisible();
  await expect(page.getByText("Overall toxicity index")).toBeVisible();
  await expect(page.getByText("Not an official Dota Behavior Score.")).toBeVisible();
  const toxicBox = await page.locator(".toxic-feature").boundingBox();
  const winrateBox = await page.locator(".winrate-feature").boundingBox();
  expect(toxicBox).not.toBeNull();
  expect(winrateBox).not.toBeNull();
  expect(Math.abs(toxicBox!.width - winrateBox!.width)).toBeLessThan(1);
  expect(Math.abs(toxicBox!.y - winrateBox!.y)).toBeLessThan(1);
  expect(winrateBox!.x).toBeGreaterThan(toxicBox!.x + toxicBox!.width);
  expect(await horizontalOverflow(page)).toBe(0);
  await expect(page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Records" })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Lobby leaders" })).toBeVisible();
  await page.getByRole("button", { name: "Collapse navigation" }).click();
  await expect(page.getByRole("button", { name: "Expand navigation" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "History" })).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/dashboard-desktop-collapsed.png`, fullPage: true });
  await page.getByRole("button", { name: "Expand navigation" }).click();
  await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
  await page.screenshot({ path: `${OUT_DIR}/dashboard-desktop.png`, fullPage: true });

  expect(errors.pageErrors, "no uncaught page errors").toEqual([]);
  expect(errors.consoleErrors, "no console errors").toEqual([]);
});

test("mobile dashboard renders and captures", async ({ page }) => {
  const errors = watchPage(page);
  await page.setViewportSize(MOBILE);
  await gotoDashboard(page);

  expect(await horizontalOverflow(page), "mobile should not scroll horizontally").toBe(0);
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "History" })).toBeVisible();
  // Capture the settled drawer rather than an intermediate transition frame.
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT_DIR}/dashboard-mobile-nav.png` });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeVisible();
  await page.screenshot({ path: `${OUT_DIR}/dashboard-mobile.png`, fullPage: true });

  expect(errors.pageErrors, "no uncaught page errors").toEqual([]);
  expect(errors.consoleErrors, "no console errors").toEqual([]);
});

test("homepage trophy leaders shows the top five and links to the full case", async ({ page }) => {
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    const template = Object.values(stats.players)[0] as Record<string, unknown>;
    const fields = ["best_win_streak", "best_win_assists", "best_deathless_victory", "best_slayer", "best_farm_machine", "best_golden_hoard", "best_healer", "best_disabler"];
    const medals = [
      { best_win_streak: 9, best_win_assists: 40, best_slayer: 25 },
      { best_win_streak: 9, best_win_assists: 40, best_slayer: 19 },
      { best_win_streak: 9 },
      { best_win_streak: 6, best_win_assists: 32 },
      { best_win_streak: 6 },
      { best_win_streak: 5 },
    ];
    stats.players = Object.fromEntries(medals.map((record, index) => [String(index + 1), {
      ...template,
      player_name: `Medal leader ${index + 1}`,
      ...Object.fromEntries(fields.map((field) => [field, 0])),
      ...record,
    }]));
    await route.fulfill({ response, json: stats });
  });

  await gotoDashboard(page);
  const card = page.getByRole("article", { name: "Trophy leaders" });
  await expect(card).toBeVisible();
  const rows = card.locator("tbody tr");
  await expect(rows).toHaveCount(5);
  await expect(rows.locator(".player-link")).toHaveText([
    "Medal leader 1",
    "Medal leader 2",
    "Medal leader 3",
    "Medal leader 4",
    "Medal leader 5",
  ]);
  await expect(rows.first().locator(".player-link")).toHaveAttribute("href", "/player/1");
  await expect(card.getByRole("link", { name: "View full trophy case" })).toHaveAttribute("href", "/trophy-case");
  await card.getByRole("link", { name: "View full trophy case" }).click();
  await expect(page).toHaveURL(/\/trophy-case$/);
  await expect(page.getByRole("heading", { name: "Trophy case" })).toBeVisible();
});

test("homepage trophy leaders keeps its full-case link when there are no medals", async ({ page }) => {
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    const fields = ["best_win_streak", "best_win_assists", "best_deathless_victory", "best_slayer", "best_farm_machine", "best_golden_hoard", "best_healer", "best_disabler"];
    for (const player of Object.values(stats.players) as Array<Record<string, number>>) {
      for (const field of fields) player[field] = 0;
    }
    await route.fulfill({ response, json: stats });
  });

  await gotoDashboard(page);
  const card = page.getByRole("article", { name: "Trophy leaders" });
  await expect(card.getByText("No medals have been won yet.")).toBeVisible();
  await expect(card.locator("tbody tr")).toHaveCount(1);
  await expect(card.getByRole("link", { name: "View full trophy case" })).toHaveAttribute("href", "/trophy-case");
});

test("mobile trophy leaders keeps long player names readable", async ({ page }) => {
  const playerName = "A Very Long Player Name That Should Remain Readable";
  let playerId = "";
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    const ids = Object.keys(stats.players);
    playerId = ids[0];
    const fields = ["best_win_streak", "best_win_assists", "best_deathless_victory", "best_slayer", "best_farm_machine", "best_golden_hoard", "best_healer", "best_disabler"];
    for (const player of Object.values(stats.players) as Array<Record<string, number>>) {
      for (const field of fields) player[field] = 0;
    }
    stats.players[playerId].player_name = playerName;
    stats.players[playerId].best_win_streak = 9;
    await route.fulfill({ response, json: stats });
  });

  await page.setViewportSize(MOBILE);
  await gotoDashboard(page);
  await expect.poll(() => playerId).not.toBe("");
  const playerCell = page.locator(`.trophy-glance-player a[href="/player/${playerId}"]`).locator("..");
  await expect(playerCell).toContainText(playerName);
  for (const [label, colorClass] of [["Gold", "medal-dot--gold"], ["Silver", "medal-dot--silver"], ["Bronze", "medal-dot--bronze"]]) {
    await expect(page.getByRole("columnheader", { name: label }).locator(`.${colorClass}`)).toBeVisible();
  }
  const dimensions = await playerCell.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }));
  expect(dimensions.clientWidth, "medal columns should leave room for the player name").toBeGreaterThan(80);
  expect(dimensions.scrollWidth, "the name should wrap rather than be clipped").toBeLessThanOrEqual(dimensions.clientWidth);
});

test("combined win rate card ranks eligible players and sorts without changing the leader", async ({ page }) => {
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    const template = Object.values(stats.players)[0] as Record<string, unknown>;
    stats.players = Object.fromEntries(Array.from({ length: 7 }, (_, index) => [String(index + 1), {
      ...template,
      player_name: `Ranked player ${index + 1}`,
      matches: index === 6 ? 1 : 4,
      wins: index === 6 ? 1 : Math.max(0, 4 - index),
      losses: index === 6 ? 0 : Math.min(4, index),
      win_rate: index === 6 ? 100 : Math.max(0, 100 - index * 25),
      win_rate_confidence: index === 6 ? 100 : Math.max(0, 100 - index * 25),
    }]));
    stats.player_recent_results = { "1": ["W", "W", "W", "W"] };
    await route.fulfill({ response, json: stats });
  });
  await page.setViewportSize(DESKTOP);
  await gotoDashboard(page);
  const card = page.getByRole("article", { name: "Best proven win rate" });
  await expect(card).toHaveCount(1);
  await expect(card.getByRole("region", { name: "Qualifying Players" }).locator("strong")).toHaveText("6");
  await expect(card.getByText("Lobby avg 41.67%")).toBeVisible();
  await expect(card.locator(".winrate-ranking-row")).toHaveCount(5);
  await expect(card.locator(".winrate-ranking-row").first().locator(".winrate-rank")).toHaveText("#1");
  await expect(card.locator(".winrate-leader .winrate-player-name")).toHaveAttribute("href", "/player/1");
  await expect(card.locator(".winrate-leader .avatar")).toHaveCSS("width", "68px");
  await card.getByRole("combobox").selectOption("asc");
  await expect(card.locator(".winrate-ranking-row").first().locator(".winrate-row-value")).toHaveText("0%");
  await expect(card.locator(".winrate-leader .winrate-player-name")).toHaveAttribute("href", "/player/1");
  await expect(card.locator(".winrate-ranking-row").first().locator(".winrate-gauge i")).toHaveCSS("width", "0px");
  await page.setViewportSize(MOBILE);
  await expectNoOverflow(page, "combined win rate card should fit mobile");
  await expect(card.locator(".winrate-leader .avatar")).toHaveCSS("width", "68px");
  await card.screenshot({ path: `${OUT_DIR}/winrate-mobile.png`, style: ".mobile-nav-toggle, .mobile-nav-title, .app-shell::before { visibility: hidden !important; }" });
  await page.setViewportSize(DESKTOP);
  await card.getByRole("combobox").selectOption("desc");
  await card.screenshot({ path: `${OUT_DIR}/winrate-desktop.png` });
  await card.getByRole("link", { name: "Best proven win rate", exact: true }).click();
  await expect(page).toHaveURL(/\/leaderboard\/highest_win_rate$/);
  await expect(page.locator(".board-title")).toHaveText("Best proven win rate");
});

test("win rate spotlight is omitted when no players qualify", async ({ page }) => {
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    for (const player of Object.values(stats.players) as Array<{ matches: number }>) player.matches = 1;
    await route.fulfill({ response, json: stats });
  });
  await gotoDashboard(page);
  await expect(page.getByRole("article", { name: "Best proven win rate" })).toHaveCount(0);
});

test("activity stats live on the records page", async ({ page }) => {
  // Heavy: mocks the payload and captures four full-page screenshots; under load
  // the 30s default is not enough. test.slow() triples the timeout.
  test.slow();
  let playerId = "";
  await page.route("**/stats.json", async (route) => {
    const response = await route.fetch();
    const stats = (await response.json()) as { players: Record<string, unknown>; behavior?: unknown };
    const ids = Object.keys(stats.players).slice(0, 4);
    playerId = ids[0] ?? "";
    stats.behavior = {
      players: Object.fromEntries(ids.map((id, index) => [id, {
        matches: index === 0 ? 1 : 5,
        pings: 15 + index,
        pings_per_match: 3 + index,
        ping_bursts: 1,
        chat_messages: 2,
        chat_messages_per_match: 0.4,
        chatwheel: { "71": 2 },
        orders: 7200 + index * 100,
        orders_per_minute: 120 + index,
        wards_obs: 5,
        wards_sen: 10,
        wards_per_match: 3,
        runes: 4,
        runes_per_match: 0.8,
        pauses_initiated: 1,
        pause_seconds: 45,
      }])),
    };
    await route.fulfill({ response, json: stats });
  });

  const errors = watchPage(page);
  await page.setViewportSize(DESKTOP);
  const statsLoaded = page.waitForResponse((r) => r.url().endsWith("/stats.json") && r.status() === 200);
  await page.goto("/records", { waitUntil: "domcontentloaded" });
  await statsLoaded;
  await expect(page.getByRole("heading", { name: "Lobby activity" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Highest order rate" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Records" })).toHaveClass(/active/);
  await expect(page.getByText("Orders per minute are replay unit orders, not official APM.")).toBeVisible();
  await page.screenshot({ path: `${OUT_DIR}/activity-records-desktop.png`, fullPage: true });

  expect(playerId, "mocked behavior data should include a player").toBeTruthy();
  await page.setViewportSize(MOBILE);
  await expectNoOverflow(page, "activity records should not overflow on mobile");
  await page.screenshot({ path: `${OUT_DIR}/activity-records-mobile.png`, fullPage: true });
  await page.setViewportSize(DESKTOP);
  await page.goto(`/player/${playerId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByText("Orders / min", { exact: true })).toBeVisible();
  await expect(page.getByText("Averages use 1 recorded match.")).toBeVisible();
  await expect(page.getByText("Chat text is not displayed; only replay activity counts are included.")).toBeVisible();
  await page.screenshot({ path: `${OUT_DIR}/activity-player-desktop.png`, fullPage: true });
  await page.setViewportSize(MOBILE);
  await expectNoOverflow(page, "activity player profile should not overflow on mobile");
  await page.screenshot({ path: `${OUT_DIR}/activity-player-mobile.png`, fullPage: true });
  expect(errors.pageErrors, "no uncaught page errors").toEqual([]);
  expect(errors.consoleErrors, "no console errors").toEqual([]);
});

test("player profile renders and captures", async ({ page, request }) => {
  const statsResponse = await request.get("/stats.json");
  expect(statsResponse.ok(), "stats.json should be reachable").toBeTruthy();
  const stats = (await statsResponse.json()) as { players: Record<string, unknown> };
  const playerId = Object.keys(stats.players ?? {})[0];
  expect(playerId, "stats.json should contain at least one player").toBeTruthy();

  const errors = watchPage(page);
  await page.setViewportSize(DESKTOP);
  await page.goto(`/player/${playerId}`, { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("link", { name: /Back to dashboard/i })).toBeVisible();
  await expect(page.getByRole("alert"), "no connection-error card").toHaveCount(0);

  await page.screenshot({ path: `${OUT_DIR}/player-desktop.png`, fullPage: true });

  expect(errors.pageErrors, "no uncaught page errors").toEqual([]);
  expect(errors.consoleErrors, "no console errors").toEqual([]);
});
