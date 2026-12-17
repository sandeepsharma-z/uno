import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createRound, createClassicDeck, playCard, acceptWildDrawFour, challengeWildDrawFour, projectRoundForPlayer } from "@unobash/game-engine";

const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
});
try {
  await Promise.all([390, 1528].map(async width => {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 748 } });
    page.setDefaultTimeout(5000);
    const deck = createClassicDeck();
    const wild = deck.find(c => c.kind === "WILD_DRAW_FOUR");
    const start = createRound(["a", "b"]);
    Object.assign(start, { phase: "AWAITING_PLAY", currentPlayerIndex: 0, activeColor: "RED",
      discardPile: [deck.find(c => c.color === "RED" && c.kind === "NUMBER")] });
    start.players[0].hand = [wild, ...deck.filter(c => c.color === "BLUE").slice(0, 6)];
    let round;
    await page.route("**/api/v1/**", async route => {
      const url = route.request().url();
      if (url.includes("/events?")) return;
      if (url.endsWith("/accept-wild-four")) round = acceptWildDrawFour(round, "b");
      if (url.endsWith("/challenge-wild-four")) round = challengeWildDrawFour(round, "b");
      const state = projectRoundForPlayer(round, "b");
      state.players.forEach(p => p.displayName = p.id === "a" ? "Vishal" : "Ayush Mehta");
      await route.fulfill({ json: { match: { id: "test", roomId: "r", roomName: "Friday Night Game" }, round: { number: 1, state } } });
    });
    for (const [label, count] of [["Draw 4", 4], ["Challenge", 6]]) {
      round = playCard(start, { playerId: "a", cardId: wild.id, chosenColor: "GREEN" });
      const initial = round.players[1].hand.length;
      await page.goto((process.env.E2E_BASE_URL ?? "http://localhost:4186") + "/game/test");
      const panel = page.getByRole("group", { name: "Wild Draw Four" });
      await panel.waitFor();
      assert.equal(await page.locator(".unomgb-x-hand-status").count(), 0);
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth));
      if (count === 4) await page.screenshot({ path: `test-output/wild-${width}.png`, fullPage: true });
      await panel.getByRole("button", { name: label }).click();
      await panel.waitFor({ state: "detached" });
      assert.equal(await page.locator(".hand-card").count(), initial + count);
    }
    console.log(width, "Draw 4 and Challenge passed");
  }));
} finally {
  await browser.close();
}
