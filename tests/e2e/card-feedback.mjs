import { observeSounds } from "./observe-sounds.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Exercise the rendered UI with deterministic event batches, without writing a match.
const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
});
try {
  await Promise.all([390, 1280].map(async width => {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    await page.addInitScript(observeSounds);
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
    const faces = ["red-3", "red-skip", "red-reverse", "red-draw-2", "black-wild-card", "black-wild-draw-4", "blue-6"];
    const handImages = await page.locator(".hand-card img").evaluateAll(images =>
      Promise.all(images.map(async image => {
        await image.decode();
        return image.getAttribute("src");
      })));
    assert.deepEqual(handImages.sort(), faces.map(face => `/game-cards/${face}.svg`).sort());
    assert.equal(await page.locator(".hand-card").last().isDisabled(), true);
    await page.locator(".unomgb-x-hand-view-toggle").click();
    const turn = page.locator(".unomgb-x-turn-summary");
    assert.equal(await turn.getAttribute("data-turn"), "mine");
    assert.equal(await turn.locator("strong").textContent(), "Asha");
    assert.equal(await turn.evaluate(el => getComputedStyle(el, "::before").animationName), "turn-orbit");
    for (const card of cards) {
      for (let i = 0; !pending && i < 100; i++) await page.waitForTimeout(25);
      assert.ok(pending);
      const route = pending;
      pending = undefined;
      state.activeColor = ["RED", "YELLOW", "GREEN", "BLUE", "GREEN", "YELLOW"][Number(card.id)];
      state.topCard = card.color ? { ...card, color: state.activeColor } : card;
      state.version++;
      state.currentPlayerId = state.version % 2 ? "a" : "b";
      const payload = { playerId: "b", topCard: state.topCard, activeColor: state.activeColor, direction: -1 };
      if (card.kind === "DRAW_TWO") payload.draws = [{ playerId: "a", count: 2 }];
      await route.fulfill({ json: { snapshot, events: [{ type: "PLAY_CARD", eventId: String(state.version), payload }] } });
      const flight = page.locator(".game-flying-card:not(.back)").first();
      assert.equal(await flight.evaluate(el => el.getAnimations()[0].effect.getTiming().duration), 480);
      if (card.kind === "DRAW_TWO") await page.locator(".game-flying-card.back").nth(1).waitFor({ timeout: 1500 });
      const impact = page.locator(".game-card-impact--" + card.kind.toLowerCase().replaceAll("_", "-"));
      await impact.waitFor({ state: "attached", timeout: 3000 });
      const face = faces[Number(card.id)].replace(/^(black|red)/, state.activeColor.toLowerCase());
      const ring = page.locator(".unomgb-x-turn-direction-orbit");
      const tint = { RED: "rgb(255, 64, 88)", GREEN: "rgb(53, 213, 150)", BLUE: "rgb(61, 145, 255)", YELLOW: "rgb(255, 212, 59)" }[state.activeColor];
      assert.ok(await ring.evaluate((el, color) => getComputedStyle(el, "::before").backgroundImage.includes(color), tint));
      assert.equal(await ring.locator("span").first().evaluate(el => getComputedStyle(el).borderLeftColor), tint);
      assert.equal(await page.locator(".display-card img").getAttribute("src"), `/game-cards/${face}.svg`);
      const mine = state.currentPlayerId === "a";
      assert.equal(await turn.getAttribute("data-turn"), mine ? "mine" : "other");
      assert.equal(await turn.locator("strong").textContent(), mine ? "Asha" : "Ravi");
      assert.deepEqual(await page.locator(".opponent-meta strong").allTextContents(), ["Asha", "Ravi"]);
      assert.equal(await page.locator(".opponent.active").getAttribute("data-player-id"), state.currentPlayerId);
      assert.equal(await page.locator("[data-self=true] .opponent-meta small").innerText(), mine ? "Your turn" : "You");
      if (state.version === 2 || state.version === 3) {
        await page.screenshot({ path: `test-output/turn-${width}-${state.version}.png`, clip: { x: 0, y: 0, width, height: 220 } });
      }
      assert.ok(await page.locator(".unomgb-x-log-panel li").first().textContent().then(s => s.includes("Ravi")));
      if (!card.color) assert.equal(await page.locator(".chosen-color").textContent(), state.activeColor);
      await impact.waitFor({ state: "detached", timeout: 2000 });
    }
    await page.screenshot({path: "test-output/sound-" + width + ".png"});
    await page.waitForTimeout(10500);
    assert.equal(await page.evaluate(() => window.played.includes("2-3secwait.mp3")), false);
    const heard = file => page.waitForFunction(name => window.played.includes(name), file, { timeout: 6500 });
    for (const file of ["swadikha.mp3", "block-card.mp3", "reverse-fart-2.mp3", "wild-yeah-boy.mp3", "plus-four.mp3", "2-3secwait.mp3"]) await heard(file);
    assert.equal(await page.evaluate(() => window.played.filter(f => f === "turnother-card1.mp3").length), 6);
    async function send(type, draws = []) {
      for (let i = 0; !pending && i < 100; i++) await page.waitForTimeout(25);
      const route = pending;
      pending = undefined;
      state.version++;
      await route.fulfill({ json: { snapshot, events: [{ type, payload: { playerId: "b", draws } }] } });
    }
    await send("CALL_UNO");
    await heard("unohit-maleuno.mp3");
    await page.waitForFunction(() => window.played.includes("wait-alt.mp3"), null, {timeout: 19000});
    state.players[1].cardCount = 8;
    await send("DRAW_CARD", [{playerId:"b", count:1}]);
    state.players[1].cardCount = 10;
    await send("DRAW_CARD", [{playerId:"b", count:2}]);
    await page.waitForTimeout(450);
    assert.equal(await page.evaluate(() => window.played.includes("10+cards.mp3")), false);
    state.players[1].cardCount = 20;
    await send("ACCEPT_WILD_FOUR", [{playerId:"b", count:10}]);
    await heard("10+cards.mp3");
    const toggle = page.locator(".unomgb-x-sound-enable-button");
    assert.equal(await toggle.innerText(), "");
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    await send("CALL_UNO");
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.played.filter(f => f === "unohit-maleuno.mp3").length), 1);
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-pressed"), "true");
    await send("CALL_UNO");
    await page.waitForFunction(() => window.played.filter(f => f === "unohit-maleuno.mp3").length === 2);
    state.winnerId = "a";
    state.players[0].cardCount = 0;
    state.players[0].hand = [];
    state.finishOrder = ["a", "b"];
    await send("ROUND_FINISHED");
    await heard("gameover.mp3");
    console.log(width, "six card effects, MP3 playback, idle, penalty, mute and unmute and game over passed");
    await page.close();
  }));
} finally {
  await browser.close();
}
