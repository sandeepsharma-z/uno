import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Exercise the rendered UI with deterministic event batches, without writing a match.
const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
});
try {
  await Promise.all([390, 1280].map(async width => {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    const kinds = ["NUMBER", "SKIP", "REVERSE", "DRAW_TWO", "WILD", "WILD_DRAW_FOUR"];
    const cards = kinds.map((kind, i) => ({
      id: String(i), kind, color: i >= 4 ? null : "RED", value: i === 0 ? 3 : null,
    }));
    const state = {
      version: 1, topCard: cards[0], activeColor: "RED", currentPlayerId: "a",
      phase: "AWAITING_PLAY", rules: {}, direction: 1, drawPileCount: 75,
      players: [
        { id: "a", displayName: "Asha", hand: [...cards, { ...cards[0], id: "bad", color: "BLUE", value: 6 }], cardCount: 7 },
        { id: "b", displayName: "Ravi", cardCount: 7, connected: true },
      ],
    };
    const snapshot = { match: { id: "test", roomId: "r", roomName: "Test" }, round: { number: 1, state }, lastEventId: "1" };
    let pending;
    await page.route("**/api/v1/**", async route => {
      const url = route.request().url();
      if (url.includes("/events?")) { pending = route; return; }
      await route.fulfill({ json: url.endsWith("/state") ? snapshot : {} });
    });
    await page.goto((process.env.E2E_BASE_URL ?? "http://localhost:3000") + "/game/test");
    await page.locator(".hand-card").first().waitFor();
    assert.equal(await page.locator(".hand-card").last().isDisabled(), true);
    await page.locator(".unomgb-x-hand-view-toggle").click();
    for (const card of cards) {
      for (let i = 0; !pending && i < 100; i++) await page.waitForTimeout(25);
      assert.ok(pending);
      const route = pending;
      pending = undefined;
      state.topCard = card;
      state.version++;
      const payload = { playerId: "b", topCard: card, activeColor: "RED", direction: -1 };
      if (card.kind === "DRAW_TWO") payload.draws = [{ playerId: "a", count: 2 }];
      await route.fulfill({ json: { snapshot, events: [{ type: "PLAY_CARD", eventId: String(state.version), payload }] } });
      const impact = page.locator(".game-card-impact--" + card.kind.toLowerCase().replaceAll("_", "-"));
      await impact.waitFor({ state: "attached", timeout: 3000 });
      assert.ok(await page.locator(".unomgb-x-log-panel li").first().textContent().then(s => s.includes("Ravi")));
      if (!card.color) assert.equal(await page.locator(".chosen-color").textContent(), "RED");
      if (card.kind === "DRAW_TWO") await page.locator(".game-flying-card.back").nth(1).waitFor({ timeout: 1500 });
      await impact.waitFor({ state: "detached", timeout: 2000 });
    }
    console.log(width, "all six card effects passed");
    await page.close();
  }));
} finally {
  await browser.close();
}
