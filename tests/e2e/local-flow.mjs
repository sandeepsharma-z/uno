import { chromium } from "playwright-core";

const baseUrl = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

const browser = await chromium.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: true,
});

const hostContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
for (const context of [hostContext, guestContext]) {
  await context.addInitScript(() => {
    window.__unoSoundCount = 0;
    window.__unoAnimationCount = 0;
    const createOscillator = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (...args) {
      window.__unoSoundCount += 1;
      return createOscillator.apply(this, args);
    };
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      window.__unoAnimationCount += 1;
      return animate.apply(this, args);
    };
  });
}
const host = await hostContext.newPage();
const guest = await guestContext.newPage();

try {
  await host.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
  await host.locator("header .decuno-home-play-btn").first().click({ force: true });
  await host.waitForURL("**/play");
  await host.screenshot({ path: "test-output/e2e-home-desktop.png", fullPage: true });
  await host.getByLabel("PLAYER NAME").fill("E2E Host");
  await host.getByLabel("ROOM NAME").fill("Browser Test Room");
  await host.locator("form .submit-btn").click();
  await host.waitForURL(/\/lobby\/[A-Z2-9]{6}$/);
  const roomCode = host.url().split("/").at(-1);
  if (!roomCode) throw new Error("Room code was not present in the lobby URL.");

  await host.evaluate(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: async data => { window.sharedURL = data.url; } });
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async value => { window.copied = value; } } });
  });
  const share = host.getByRole("button", { name: "Share link" });
  await share.click();
  const link = await host.evaluate(() => window.sharedURL);
  if (link !== baseUrl + "/play?join=" + roomCode) throw new Error("Incorrect room invite");
  await host.evaluate(() => Object.defineProperty(navigator, "share", { value: undefined }));
  await share.click();
  if (await host.evaluate(() => window.copied) !== link) throw new Error("Link fallback failed");
  await host.locator(".lobby-nxt2-copy-btn").click();
  if (await host.evaluate(() => window.copied) !== roomCode) throw new Error("Copy Code failed");
  await guest.route("**/api/v1/session", async route => {
    await guest.locator(".deal-fan").waitFor();
    await guest.screenshot({ path: "test-output/invite-loader.png" });
    await route.continue();
  }, { times: 1 });
  await guest.goto(link, { waitUntil: "networkidle" });
  await guest.getByLabel("PLAYER NAME").fill("E2E Guest");
  if (await guest.getByLabel("ROOM CODE").inputValue() !== roomCode) throw new Error("Invite did not prefill the code");
  const joinStartedAt = Date.now();
  await guest.locator("form .submit-btn").click();
  await guest.waitForURL(new RegExp(`/lobby/${roomCode}$`));
  await host.getByText("E2E Guest", { exact: true }).waitFor({ state: "visible" });
  const joinLatencyMs = Date.now() - joinStartedAt;
  const readyStartedAt = Date.now();
  await guest.getByRole("button", { name: "I'm ready" }).click();
  const startButton = host.locator(".lobby-nxt2-start-btn");
  await startButton.waitFor({ state: "visible" });
  await host.getByRole("button", { name: "Start Game" }).waitFor({ state: "visible" });
  const readyLatencyMs = Date.now() - readyStartedAt;

  await host.screenshot({ path: "test-output/e2e-lobby-desktop.png", fullPage: true });
  await guest.screenshot({ path: "test-output/e2e-lobby-mobile.png", fullPage: true });
  const roomId = await host.evaluate(async code => (await (await fetch("/api/v1/rooms/" + code)).json()).room.id, roomCode);
  const startPath = "/api/v1/rooms/" + roomId + "/start";
  const readyPath = "/api/v1/rooms/" + roomId + "/ready";
  if (process.env.E2E_LOBBY_RACE === "1") {
    const ready = async value => {
      const response = await guest.request.post(baseUrl + readyPath, { data: { ready: value } });
      if (!response.ok() || (await response.json()).player.status !== (value ? "READY" : "JOINED")) {
        throw new Error("Ready status did not match intent");
      }
    };
    await ready(true);
    await host.route("**" + startPath, async route => {
      await ready(false);
      await route.continue();
    }, { times: 1 });
    const conflict = host.waitForResponse(response => response.url().endsWith(startPath));
    await startButton.click();
    if ((await conflict).status() !== 409) throw new Error("Expected a stale Start conflict");
    await host.getByText("Waiting for E2E Guest to tap I’m Ready.").waitFor();
    await host.waitForFunction(() => !document.querySelector(".api-error") && document.querySelector(".lobby-nxt2-start-btn")?.textContent.includes("Waiting"));
    await guest.getByRole("button", { name: "I'm ready" }).click();
    await host.getByRole("button", { name: "Start Game" }).waitFor();
  }
  await startButton.click();
  await host.waitForURL(/\/game\/[0-9a-f-]{36}$/);
  await guest.waitForURL(/\/game\/[0-9a-f-]{36}$/, { timeout: 10_000 });

  if (process.env.E2E_LOBBY_RACE === "1") {
    const replay = await host.request.post(baseUrl + startPath, { data: {} });
    if (!replay.ok() || !host.url().endsWith((await replay.json()).matchId) || guest.url() !== host.url()) {
      throw new Error("Repeated Start did not resolve to the same match");
    }
    console.log("Ready retry, cancellation during Start, recovery and repeated Start passed");
  }
  await host.locator(".unomgb-x-hand-zone").waitFor();
  await guest.locator(".unomgb-x-hand-zone").waitFor();
  const hostCards = await host.locator(".hand .hand-card").count();
  const guestCards = await guest.locator(".hand .hand-card").count();
  const totalCards = hostCards + guestCards;
  for (const page of [host, guest]) {
    const names = await page.locator(".opponent-meta strong").allTextContents();
    if (names.length !== 2 || names[0] !== (page === host ? "E2E Host" : "E2E Guest") || new Set(names).size !== 2) {
      throw new Error("Player list should include both players, with viewer first.");
    }
    const label = await page.locator(".unomgb-x-pile-label").innerText();
    const remaining = Number(label.match(/\d+$/)?.[0]);
    if (remaining + totalCards + 1 !== 112) throw new Error("Opening deck count mismatch: " + label);
  }
  if (hostCards < 7 || guestCards < 7 || ![14, 16].includes(totalCards)) {
    throw new Error(`Expected valid opening hands; host=${hostCards}, guest=${guestCards}.`);
  }

  const hostDraw = host.locator(".unomgb-x-draw-pile:not([disabled])");
  const guestDraw = guest.locator(".unomgb-x-draw-pile:not([disabled])");
  for (const page of [host, guest]) {
    const choice = page.locator(".color-choice").first();
    if (await choice.count()) await choice.click();
  }
  await Promise.race([hostDraw.waitFor(), guestDraw.waitFor()]);
  const [draw, observer] = await hostDraw.count() ? [hostDraw, guest] : [guestDraw, host];
  const previous = await observer.locator("[data-self=false] .opponent-count span").textContent();
  const actionStartedAt = Date.now();
  await draw.click();
  await observer.waitForFunction(count =>
    Number(document.querySelector("[data-self=false] .opponent-count span")?.textContent) > Number(count),
    previous, { timeout: 12000 });
  const syncLatencyMs = Date.now() - actionStartedAt;
  await Promise.all([host, guest].map(page =>
    page.waitForFunction(() => window.__unoAnimationCount > 0, undefined, { timeout: 12000 })));
  const hostEffects = await host.evaluate(() => ({ sounds: window.__unoSoundCount ?? 0, animations: window.__unoAnimationCount ?? 0 }));
  const guestEffects = await guest.evaluate(() => ({ sounds: window.__unoSoundCount ?? 0, animations: window.__unoAnimationCount ?? 0 }));
  if (!hostEffects.sounds || !guestEffects.sounds || !hostEffects.animations || !guestEffects.animations) {
    throw new Error(`Expected game audio and motion effects; host=${JSON.stringify(hostEffects)}, guest=${JSON.stringify(guestEffects)}.`);
  }

  if (process.env.E2E_TURNS === "1") {
    for (let index = 0; index < 5; index++) {
      await Promise.race([host, guest].map(page => page.locator(".unomgb-x-pass-button, .unomgb-x-draw-pile:enabled, .unomgb-x-hand-status button").first().waitFor()));
      const actor = await host.locator(".unomgb-x-hand-zone.active-turn").count() ? host : guest;
      const peer = actor === host ? guest : host;
      const pass = actor.locator(".unomgb-x-pass-button");
      const playable = actor.locator(".hand-card:enabled").first();
      const accept = actor.getByRole("button", { name: "Draw 4", exact: true });
      const accepting = await accept.count();
      const playing = !accepting && await playable.count();
      const passing = !playing && await pass.count();
      const before = await peer.locator("[data-self=false] .opponent-count span").textContent();
      const button = accepting ? accept : playing ? playable : passing ? pass : actor.locator(".unomgb-x-draw-pile");
      const wild = playing && await playable.evaluate(el => el.classList.contains("wild"));
      console.log("turn", index, actor === host ? "host" : "guest", await button.textContent({timeout:3000}));
      const start = Date.now();
      const response = actor.waitForResponse(r => r.url().includes("/actions/")).then(r => {
        if (!r.ok()) throw new Error("Rejected turn: " + r.status());
        return { ms: Date.now() - start, timing: r.headers()["server-timing"] };
      });
      await button.click({ timeout: 5000 });
      const choice = actor.locator(".color-choice").first();
      if (wild) await choice.click();
      if (passing) await peer.locator(".unomgb-x-hand-zone.active-turn").waitFor();
      else await peer.waitForFunction(n => document.querySelector("[data-self=false] .opponent-count span")?.textContent !== n, before);
      const peerMs = Date.now() - start;
      console.log({ action: accepting ? "accept" : playing ? "play" : passing ? "pass" : "draw", peerMs, actorMs: await response });
    }
  }
  await host.screenshot({ path: "test-output/e2e-game-desktop.png", fullPage: true });
  await guest.screenshot({ path: "test-output/e2e-game-mobile.png", fullPage: true });
  console.log(JSON.stringify({ roomCode, joinLatencyMs, readyLatencyMs, hostCards, guestCards, syncLatencyMs, hostEffects, guestEffects, result: "passed" }));
} finally {
  await hostContext.close();
  await guestContext.close();
  await browser.close();
}
