import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
});
try {
  await Promise.all([390, 1440].map(async width => {
    const page = await browser.newPage({ baseURL, viewport: { width, height: 844 } });
    page.setDefaultTimeout(14000);
    const issues = [];
    page.on("pageerror", error => issues.push(error.message));
    page.on("response", res => {
      if (res.status() >= 400 && !res.url().includes("/api/")) issues.push(res.url());
    });
    for (const path of ["/", "/privacy.html", "/terms.html", "/support.html"]) {
      await page.goto(path);
      await page.locator(".decuno-home-header").waitFor();
      assert.ok(await page.locator('a[href="/play"]').count() >= 2);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
      if (path === "/") {
        await page.screenshot({ path: `test-output/landing-${width}.png` });
        const faq = page.locator(".decuno-home-faq__question").last();
        await faq.click();
        assert.equal(await faq.getAttribute("aria-expanded"), "true");
        for (const file of ["privacy.html", "terms.html", "support.html"]) {
          assert.equal(await page.locator(`footer a[href="${file}"]`).count(), 1);
        }
      }
    }
    await page.goto("/");
    if (width === 390) {
      await page.locator(".decuno-home-menu-toggle").click();
      await page.locator(".decuno-home-sidebar-play").click();
    } else {
      // The hero floats continuously, so click its current center.
      const button = page.locator(".decuno-home-hero-btn");
      await button.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      const rect = await button.boundingBox();
      await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    }
    await page.locator("#roomName").waitFor();
    await page.goto("/?join=ABC234");
    assert.equal(await page.locator("#roomCode").inputValue(), "ABC234");
    assert.deepEqual(issues, []);
    console.log(width, "home, FAQ, policies, support, play and legacy invite passed");
  }));
} finally {
  await browser.close();
}
