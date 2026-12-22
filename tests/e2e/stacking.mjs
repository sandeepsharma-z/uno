import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createRound, createGameDeck, playCard, callUno, catchUno, drawCard, acceptWildDrawFour, projectRoundForPlayer } from "@unobash/game-engine";
import { createRoomSchema } from "@unobash/contracts";

const rules = createRoomSchema.parse({ playerName: "Test", roomName: "Room" }).rules;
assert.equal(rules.stacking, true);
const browser = await chromium.launch({ channel: "msedge" });
try {
  await Promise.all([390, 1440].map(async width => {
    const page = await browser.newPage({ viewport: { width, height: 844 } });
    page.setDefaultTimeout(10000);
    const url = (process.env.E2E_BASE_URL ?? "http://127.0.0.1:4186") + "/game/test";
    let round, viewer, events;
    await page.addInitScript(() => {
      window.tones = [];
      const create = AudioContext.prototype.createOscillator;
      const frequencies = new WeakMap();
      AudioContext.prototype.createOscillator = function () {
        const node = create.call(this);
        const set = node.frequency.setValueAtTime.bind(node.frequency);
        node.frequency.setValueAtTime = (value, time) => {
          frequencies.set(node, value);
          return set(value, time);
        };
        return node;
      };
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        if (this.context.state === "running") window.tones.push(frequencies.get(this));
        return start.apply(this, args);
      };
    });
    await page.route("**/api/v1/**", async route => {
      const req = route.request();
      if (req.url().includes("/events?")) { events = route; return; }
      const action = req.url().split("/").pop();
      if (action === "play-card") round = playCard(round, { ...req.postDataJSON().payload, playerId: viewer });
      if (action === "call-uno") round = callUno(round, viewer);
      if (action === "catch-uno") round = catchUno(round, viewer);
      if (action === "draw-card") round = drawCard(round, viewer);
      if (action === "accept-wild-four") round = acceptWildDrawFour(round, viewer);
      const state = projectRoundForPlayer(round, viewer);
      state.players.forEach(p => p.displayName = p.id);
      await route.fulfill({ json: { match: { id: "test", roomId: "r" }, round: { number: 1, state } } });
    });
    for (const amount of [2, 4]) {
      const deck = createGameDeck();
      const kind = amount === 2 ? "DRAW_TWO" : "WILD_DRAW_FOUR";
      const stack = deck.filter(c => c.kind === kind);
      const spare = deck.filter(c => c.kind === "NUMBER" && c.color === "RED");
      round = createRound(["A", "B", "C"], rules);
      Object.assign(round, { phase: "AWAITING_PLAY", activeColor: "RED", currentPlayerIndex: 0, direction: 1,
        discardPile: [spare[0]], drawPile: deck.filter(c => c.color === "GREEN" && c.kind === "NUMBER") });
      round.players[0].hand = [stack[0], spare[1]];
      round.players[1].hand = [stack[1], spare[2]];
      round.players[2].hand = [spare[3], spare[4], spare[5]];
      viewer = "A";
      await page.goto(url);
      const uno = page.locator(".unomgb-x-uno-head-button");
      await uno.click();
      await page.getByText("UNO!", { exact: true }).first().waitFor();
      for (const player of ["A", "B"]) {
        if (player === "B") { viewer = player; await page.goto(url); }
        await page.locator(".hand-card:enabled").filter({ has: page.locator(`img[alt$="+${amount}"]`) }).click();
        if (amount === 4) await page.getByRole("button", { name: player === "A" ? "BLUE" : "YELLOW", exact: true }).click();
        await page.waitForFunction(() => document.querySelectorAll(".hand-card").length === 1);
        assert.ok(await uno.isDisabled());
        assert.equal(round.unoCatchWindow?.targetPlayerId, player === "A" ? undefined : "B");
      }
      viewer = "C";
      events = undefined;
      await page.goto(url);
      await page.getByText("Catch UNO", { exact: true }).click();
      await page.getByText("Catch UNO", { exact: true }).waitFor({ state: "hidden" });
      assert.equal(round.players[1].hand.length, 5);
      for (let i = 0; !events && i < 60; i++) await page.waitForTimeout(25);
      await events.fulfill({ json: { cursor: "1", events: [{type: "CATCH_UNO", payload: {
        playerId: "C", draws: [{playerId: "B", count: 4}],
      }}] } });
      await page.waitForFunction(() => window.tones.includes(247) && window.tones.includes(165));
      assert.equal(await page.locator(".hand-card:enabled").count(), 0);
      await page.getByRole("button", { name: "Draw " + amount * 2, exact: true }).click();
      await page.locator(".wild-choice").waitFor({ state: "detached" });
      assert.equal(round.players[2].hand.length, 3 + amount * 2);
      assert.equal(round.currentPlayerIndex, 0);
      if (amount === 4) assert.equal(round.activeColor, "YELLOW");
      console.log(width, "UNO, catch and stack", amount, "passed");
    }
  }));
} finally { await browser.close(); }
