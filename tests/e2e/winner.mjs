import { observeSounds } from "./observe-sounds.mjs";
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
    await page.addInitScript(observeSounds);
    let departed = false;
    let stream;
    let exits = 0;
    let round = createRound(["a", "b"]);
    const deck = createClassicDeck();
    const pick = (kind, color = null) => deck.find(c => c.kind === kind && c.color === color);
    Object.assign(round, { phase: "AWAITING_PLAY", currentPlayerIndex: 0, direction: 1,
      activeColor: "RED", discardPile: [pick("NUMBER", "RED")] });
    round.players[0].hand = [pick("REVERSE", "RED"), pick("WILD")];
    round.players[1].hand = [pick("NUMBER", "BLUE")];
    await page.route("**/api/v1/**", async route => {
      const req = route.request();
      if (req.url().endsWith("/rooms/r/leave")) {
        assert.equal(req.method(), "POST");
        exits++;
        return route.fulfill({ json: { left: true } });
      }
      if (req.url().includes("/events?")) { stream = route; return; }
      if (req.url().endsWith("/rooms/ABC123")) return route.fulfill({json: {room: {
        id:"r", code:"ABC123", players:[{id:"a",displayName:"Test",isHost:true},{id:"b",displayName:"Ayush Mehta",isHost:false}], viewerPlayerId:"a", maxPlayers:4, startingHandSize:7
      }}});
      if (req.url().endsWith("/play-card")) {
        round = playCard(round, { ...req.postDataJSON().payload, playerId: "a" });
      }
      const state = projectRoundForPlayer(round, "a");
      if (departed) state.players.find(p => p.id === "d").left = true;
      state.players.forEach(p => p.displayName = ({a:"Test", b:"Ayush Mehta", c:"Ravi", d:"Asha"})[p.id] ?? p.id);
      await route.fulfill({ json: { match: { id: "test", roomId: "r", hostPlayerId: "a" }, round: { number: 1, state } } });
    });
    await page.goto((process.env.E2E_BASE_URL ?? "http://localhost:4186") + "/game/test");
    await page.getByRole("button", { name: "Leave" }).click();
    await page.getByRole("dialog").waitFor();
    await page.getByRole("button", { name: "No, stay" }).click();
    assert.equal(await page.getByRole("dialog").count(), 0);
    assert.equal(exits, 0);
    const ready = await page.evaluate(() => {
      const button = document.createElement("button");
      button.className = "lobby-nxt2-start-btn";
      document.body.append(button);
      const animation = () => getComputedStyle(button).animationName;
      const results = [animation()];
      button.disabled = true;
      results.push(animation());
      button.disabled = false;
      button.classList.add("is-ready");
      results.push(animation());
      button.remove();
      return results;
    });
    assert.deepEqual(ready, ["ready-beacon", "none", "none"]);
    const gameUrl = page.url();
    await page.route(new URL("/", gameUrl).href, route => route.fulfill({contentType:"text/html",body:"Home"}));
    await page.getByRole("button", { name: "Leave" }).click();
    await page.getByRole("button", { name: "Yes, exit" }).click();
    await page.waitForURL(new URL("/", gameUrl).href);
    assert.equal(exits, 1);
    await page.goto(gameUrl);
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
    const modal = page.locator(".results-table");
    await modal.waitFor({timeout: 4000});
    await page.locator('.place-toast[data-place="1"]').waitFor({ timeout: 1500 });
    await page.locator(".place-toast").waitFor({state: "hidden"});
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
    stream = undefined;
    await page.reload();
    await page.locator(".opponent.active").waitFor();
    await page.locator(".unomgb-x-hand-view-toggle").click();
    for (let i = 0; !stream && i < 100; i++) await page.waitForTimeout(25);
    const heardWins = count => page.waitForFunction(n =>
      window.played.filter(file => file === "gameover.mp3").length === n, count, {timeout:6000});
    round = playCard(round, {playerId:"d", cardId:reds[4].id});
    await stream.fulfill({json:{events:[{type:"PLAY_CARD",payload:{playerId:"d",topCard:reds[4]}}],cursor:"1"}});
    await heardWins(1);
    await page.locator('.opponent[data-place="1"]').waitFor();
    assert.equal(await page.locator(".place-toast, .game-confetti").count(), 0);
    const seats = page.locator(".unomgb-x-opponents");
    assert.deepEqual(await seats.locator(":scope > .opponent").evaluateAll(nodes => nodes.map(n => n.dataset.playerId)), ["a","b","c","d"]);
    if (width < 768) {
      await seats.evaluate(el => el.scrollLeft = el.scrollWidth);
      await page.waitForFunction(() => document.querySelector(".unomgb-x-opponents").scrollLeft > 0);
      assert.ok((await seats.locator("[data-self=true]").boundingBox()).x < 0);
    }
    await page.screenshot({path: "test-output/seats-" + width + ".png"});
    departed = true;
    await stream.fulfill({json:{events:[{type:"PLAYER_LEFT",payload:{playerId:"d"}}],cursor:"leave"}});
    await seats.locator('[data-player-id="d"]').waitFor({state:"detached",timeout:3000});
    assert.equal(await seats.locator(".opponent").count(), 3);
    await page.locator(".hand-card:enabled").click();
    await page.locator('.place-toast[data-place="2"]').waitFor({timeout: 1500});
    await heardWins(2);
    await page.waitForTimeout(600);
    await page.screenshot({path: "test-output/second-" + width + ".png"});
    await page.getByText(/You finished #2/).waitFor({timeout:4000});
    assert.equal(await modal.count(), 0);
    round = playCard(round, {playerId:"b", cardId:reds[2].id});
    await page.locator(".place-toast").waitFor({state:"hidden"});
    await stream.fulfill({json: {events:[{type:"ROUND_FINISHED",payload:{playerId:"b"}}],cursor:"2"}});
    await modal.waitFor({timeout:4000});
    await heardWins(3);
    assert.equal(await page.locator(".place-toast, .game-confetti, [role=dialog]").count(), 0);
    assert.deepEqual(round.finishOrder, ["d","a","b"]);
    assert.deepEqual(await modal.locator(".rank-player").allTextContents(), ["Asha","Test","Ayush Mehta","Ravi"]);
    assert.equal(await modal.locator(".rank-number").count(), 3);
    await page.screenshot({path:"test-output/results-"+width+".png"});
    for (let i = 4; i < 10; i++) {
      round.players.push({ ...round.players[2], id: "guest" + i,
        hand: deck.slice(0, [7, 6, 3, 6, 8, 2][i - 4]) });
    }
    await page.reload();
    await modal.waitFor({timeout: 4000});
    assert.equal(await modal.locator(".rank-player").count(), 10);
    assert.equal(await modal.locator(".rank-number").count(), 3);
    assert.deepEqual(await modal.locator(".rank-player").allTextContents(),
      ["Asha", "Test", "Ayush Mehta", "Ravi", "guest9", "guest6", "guest5", "guest7", "guest4", "guest8"]);
    await modal.locator(".rank-player").last().scrollIntoViewIfNeeded();
    await page.goto(new URL("/lobby/ABC123", page.url()).href);
    const invite = page.locator(".lobby-nxt2-invite-row");
    await invite.screenshot({path: "test-output/invite-" + width + ".png",timeout:8000});
    assert.ok(await invite.getByText("Share link").isVisible());
    assert.ok(await page.locator(".lobby-nxt2-player-online").first().isVisible());
    await page.locator(".lobby-nxt2-players-card").screenshot({path: "test-output/status-"+width+".png"});
    await page.goto(new URL("/play", page.url()).href);
    const field = page.getByPlaceholder("Friday Night Game");
    const opacity = () => field.evaluate(el => getComputedStyle(el,"::placeholder").opacity);
    await field.waitFor();
    assert.ok(Number(await opacity()) < 1);
    await field.click();
    assert.equal(await opacity(), "0");
    await field.blur();
    assert.ok(Number(await opacity()) > 0);
    console.log(width, "Reverse, Wild color selection, spectating and podium passed");
  }));
} finally { await browser.close(); }
