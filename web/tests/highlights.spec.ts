import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const id = "0123456789abcdef0123456789abcdef";
test.skip(process.env.VITE_UPLOAD_API_URL !== "http://localhost:4173/mock", "Requires the mock highlight API build.");
test("upload publishes a video that can be played", async ({ page }) => {
  const path = join(tmpdir(), `highlight-${process.pid}.mp4`);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "color=size=64x64:rate=5", "-t", "1", "-c:v", "libx264", "-pix_fmt", "yuv420p", path]);
  const video = readFileSync(path);
  unlinkSync(path);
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
  await page.getByLabel("Title").fill("Epic moment");
  await page.getByLabel("Video", { exact: true }).setInputFiles({ name: "clip.mp4", mimeType: "video/mp4", buffer: video });
  await page.getByLabel("Replay upload password").fill("shared password");
  await page.getByRole("button", { name: "Upload highlight" }).click();
  await expect(page.getByText("Highlight published.")).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: "/tmp/highlights-review.png", fullPage: true });
  await page.getByRole("button", { name: "Play Epic moment" }).click();
  await expect.poll(() => page.locator("video").evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThan(1);
});
