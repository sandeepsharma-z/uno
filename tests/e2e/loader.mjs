import { chromium } from "playwright-core";
import assert from "node:assert/strict";

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
});
try {
  await Promise.all([390, 1280].map(async width => {
    const page = await browser.newPage({ viewport: {width, height: 844} });
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    await page.route("**/assets/*.js", async route => {
      await delay(850);
      await route.continue();
    });
    await page.route("**/api/v1/session", async route => {
      await delay(650);
      await route.fulfill({json:{}});
    });
    await page.route("**/api/v1/rooms/ABC234", async route => {
      await delay(700);
      await route.fulfill({json:{room:{id:"test",code:"ABC234",viewerPlayerId:"a",maxPlayers:4,
        startingHandSize:7,players:[{id:"a",displayName:"Test",isHost:true}]}}});
    });
    await page.route("**/events?*", () => {});
    await page.addInitScript(() => {
      window.starts = 0;
      document.addEventListener("animationstart", e => {
        if (e.animationName === "fan-deal") window.starts++;
      });
    });
    await page.goto((process.env.E2E_BASE_URL ?? "http://localhost:4186") + "/lobby/ABC234");
    await page.locator(".lobby-nxt2-page").waitFor({timeout:10000});
    await page.locator(".table-loader").waitFor({state:"hidden",timeout:2000});
    const starts = await page.evaluate(() => window.starts);
    console.log(width, "card animation starts:", starts);
    assert.equal(starts, 3);
  }));
} finally { await browser.close(); }
