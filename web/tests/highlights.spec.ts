import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

const id = "0123456789abcdef0123456789abcdef";
test.skip(process.env.VITE_UPLOAD_API_URL !== "http://localhost:4173/mock", "Requires the mock highlight API build.");
test("home shows recent videos before role spotlight", async ({ page }) => {
  const clips = Array.from({ length: 4 }, (_, index) => ({ id: `${index}`.repeat(32), title: `Highlight ${index + 1}`, duration: 10, created_at: 1700000000 - index }));
  await page.route("**/mock/highlights", (route) => route.fulfill({ json: { highlights: clips } }));
  await page.goto("/");
  const section = page.getByRole("region", { name: "Video highlights" });
  await expect(section.getByRole("button", { name: "Play Highlight 1" })).toBeVisible();
  await expect(section.getByRole("button")).toHaveCount(3);
  await expect(section.getByText("Highlight 4")).toHaveCount(0);
  expect(await section.evaluate((element) => !!(element.compareDocumentPosition(document.querySelector(".role-highlights")!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
  await section.getByRole("button", { name: "Play Highlight 1" }).click();
  await expect(section.locator("video")).toHaveAttribute("src", `/videos/${clips[0].id}.mp4`);
  await page.setViewportSize({ width: 360, height: 800 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  await section.getByRole("link", { name: "All highlights" }).click();
  await expect(page).toHaveURL(/\/highlights$/);
});

test("upload publishes a video that can be played", async ({ page }) => {
  const video = readFileSync(new URL("./fixtures/highlight.mp4", import.meta.url));
  let uploaded = false;
  await page.route("**/mock/highlights**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "POST") {
      expect(request.headers()["x-upload-token"]).toBe("shared password");
      await route.fulfill({ json: { id, url: "/mock-upload", headers: { "Content-Type": "video/mp4" } } });
    } else if (url.pathname.endsWith(id)) {
      await route.fulfill({ json: { status: "published" } });
    } else {
      await route.fulfill({ json: { highlights: uploaded ? [{ id, title: "Epic moment", duration: 1, created_at: 1700000000 }] : [] } });
    }
  });
  await page.route("**/mock-upload", async (route) => {
    expect(route.request().method()).toBe("PUT");
    uploaded = true;
    await route.fulfill({ status: 200 });
  });
  await page.route(`**/videos/${id}.mp4`, async (route) => {
    await route.fulfill({ status: 200, contentType: "video/mp4", body: video });
  });
  await page.goto("/highlights");
  await page.getByText("Share a highlight", { exact: true }).click();
  await page.getByLabel("Title").fill("Epic moment");
  await page.getByLabel("Video", { exact: true }).setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: video });
  await expect(page.getByLabel("Video preview")).toBeVisible();
  await page.getByLabel("Replay upload password").fill("shared password");
  await page.getByRole("button", { name: "Upload highlight" }).click();
  await expect(page.getByText("Highlight published.")).toBeVisible({ timeout: 15000 });
  await page.getByText("Share a highlight", { exact: true }).click();
  await page.screenshot({ path: "/tmp/highlights-review.png", fullPage: true });
  await page.getByRole("button", { name: "Play Epic moment" }).click();
  await expect.poll(() => page.locator("video").evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThan(1);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByText("Share a highlight", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
