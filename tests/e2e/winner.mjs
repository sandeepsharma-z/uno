import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createRound, createClassicDeck, playCard, projectRoundForPlayer } from "@unobash/game-engine";

// Deterministic hands, real move validation, no production match writes.
const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
});
try {
  await Promise.all([390, 1440].map(async width => {
    const page = await browser.newPage({ viewport: { width, height: 760 } });
    let round = createRound(["a", "b"]);
    const deck = createClassicDeck();
    const pick = (kind, color = null) => deck.find(c => c.kind === kind && c.color === color);
    Object.assign(round, { phase: "AWAITING_PLAY", currentPlayerIndex: 0, direction: 1,
      activeColor: "RED", discardPile: [pick("NUMBER", "RED")] });
    round.players[0].hand = [pick("REVERSE", "RED"), pick("WILD")];
    round.players[1].hand = [pick("NUMBER", "BLUE")];
    await page.route("**/api/v1/**", async route => {
      const req = route.request();
      if (req.url().includes("/events?")) return;
      if (req.url().endsWith("/play-card")) {
        round = playCard(round, { ...req.postDataJSON().payload, playerId: "a" });
      }
      const state = projectRoundForPlayer(round, "a");
      state.players.forEach(p => p.displayName = ({a:"Test", b:"Ayush Mehta", c:"Ravi", d:"Asha"})[p.id]);
      await route.fulfill({ json: { match: { id: "test", roomId: "r", hostPlayerId: "a" }, round: { number: 1, state } } });
    });
    await page.goto((process.env.E2E_BASE_URL ?? "http://localhost:4186") + "/game/test");
    await page.getByRole("button", { name: /Reverse/ }).click();
    await page.locator(".direction-counter").waitFor({timeout: 4000});
    assert.equal(await page.locator(".unomgb-x-turn-direction-orbit").evaluate(el => getComputedStyle(el).animationDirection), "reverse");
    await page.getByRole("button", { name: /Wild/ }).click();
    await page.locator(".game-flying-card").first().waitFor({ state: "hidden" });
    const picker = page.locator("#colorModal .modal");
    await picker.screenshot({ path: "test-output/colors-" + width + ".png" });
    const tiles = await picker.locator(".color-choice").evaluateAll(buttons => buttons.map(button => ({
      ...button.getBoundingClientRect().toJSON(), radius: getComputedStyle(button).borderRadius,
    })));
    assert.equal(tiles.length, 4);
    assert.ok(tiles.every(t => t.width > t.height && t.height >= 54));
    assert.deepEqual(await picker.locator(".color-choice").allTextContents(), ["Red", "Yellow", "Green", "Blue"]);
    const [red, yellow, green, blue] = tiles;
    assert.ok(red.y === yellow.y && green.y === blue.y && red.bottom < green.y);
    assert.ok(red.x === green.x && yellow.x === blue.x && red.right < yellow.x);
    await page.getByRole("button", {name:"GREEN"}).click();
    const modal = page.locator("#winnerModal .modal");
    await modal.waitFor({timeout: 4000});
    assert.equal(round.activeColor, "GREEN");
    assert.equal(round.winnerId, "a");
    assert.equal(await modal.locator(".rank-cards").last().innerText(), "1 card left");
    await modal.screenshot({ path: "test-output/winner-" + width + ".png" });
    const box = await modal.boundingBox();
    assert.ok(box.width <= 441 && box.width < width && Math.abs(box.x + box.width / 2 - width / 2) < 3);
    assert.ok(await page.locator("#restartButton").isVisible());
    round = createRound(["a", "b", "c", "d"]);
    Object.assign(round, { phase: "AWAITING_PLAY", currentPlayerIndex: 3, direction: 1,
      activeColor: "RED", discardPile: [pick("NUMBER", "RED")] });
    const reds = deck.filter(c => c.kind === "NUMBER" && c.color === "RED");
    round.players.forEach((p, i) => p.hand = [reds[i + 1]]);
    round = playCard(round, {playerId:"d", cardId:reds[4].id});
    await page.reload();
    await page.locator(".hand-card:enabled").click();
    await page.getByText(/You finished #2/).waitFor({timeout:4000});
    assert.equal(await modal.count(), 0);
    round = playCard(round, {playerId:"b", cardId:reds[2].id});
    await page.reload();
    await modal.waitFor({timeout:4000});
    assert.deepEqual(round.finishOrder, ["d","a","b"]);
    assert.deepEqual(await modal.locator(".rank-player").allTextContents(), ["Asha","Test","Ayush Mehta"]);
    console.log(width, "Reverse, Wild color selection, spectating and podium passed");
  }));
} finally { await browser.close(); }
