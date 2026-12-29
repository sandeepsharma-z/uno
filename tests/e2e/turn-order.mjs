import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createRound, createClassicDeck, playCard, drawCard, projectRoundForPlayer } from "@unobash/game-engine";

// The recording shows the local player going last, then wrapping to seat one.
const ids = ["one", "two", "three", "four", "five", "six"];
const deck = createClassicDeck();
const cards = ["YELLOW", "RED", null, "BLUE", "RED", null].map((color, i) =>
  i === 2 ? null : deck.splice(deck.findIndex(c => c.kind === (i === 5 ? "WILD" : "DRAW_TWO") && c.color === color), 1)[0]);
const initial = createRound(ids);
initial.players.forEach((p,i) => {
  p.hand = deck.splice(0, 2);
  if (i !== 2) p.hand.push(cards[i]);
});
Object.assign(initial, {phase:"AWAITING_PLAY", direction:1, currentPlayerIndex:5,
  activeColor:"RED", discardPile:[deck.pop()], drawPile:deck});
const browser = await chromium.launch({channel:"msedge"});
try {
  await Promise.all([390, 1440].map(async width => {
    const page = await browser.newPage({viewport:{width,height:844}});
    page.setDefaultTimeout(9000);
    let round = initial, pending;
    function snapshot() {
      const state = projectRoundForPlayer(round, "six");
      state.players.forEach(p => p.displayName = p.id);
      return {match:{id:"test",roomId:"r"},round:{number:1,state}};
    }
    await page.route("**/api/v1/**", route => {
      if (route.request().url().includes("/events?")) { pending = route; return; }
      return route.fulfill({json:snapshot()});
    });
    await page.goto(process.env.E2E_BASE_URL + "/game/test");
    for (const i of [5,0,1,2,3,4,5,0]) {
      await page.locator('.opponent.active[data-player-id="' + ids[i] + '"]').waitFor();
      assert.deepEqual(await page.locator(".opponent-meta strong").allTextContents(), ids);
      if (i === 0 && round.players[5].hand.length === 6) break;
      const take = i === 2 || (i === 5 && round.pendingDrawAmount > 0);
      if (take) assert.equal(round.pendingDrawAmount, 4);
      round = take ? drawCard(round, ids[i]) : playCard(round, {
        playerId:ids[i], cardId:cards[i].id, ...(i === 5 ? {chosenColor:"YELLOW"} : {})
      });
      for (let j=0; !pending && j<150; j++) await page.waitForTimeout(20);
      const route = pending;
      pending = undefined;
      await route.fulfill({json:{snapshot:snapshot(),events:[{type:take?"DRAW_CARD":"PLAY_CARD",
        eventId:String(round.version),payload:{playerId:ids[i],topCard:round.discardPile.at(-1)}}]}});
    }
    assert.equal(round.players[2].hand.length, 6);
    assert.equal(round.players[5].hand.length, 6);
    console.log(width, "6 -> 1 -> 2 -> 3 (draw 4) -> 4 -> 5 -> 6 (draw 4) -> 1 passed");
  }));
} finally { await browser.close(); }
