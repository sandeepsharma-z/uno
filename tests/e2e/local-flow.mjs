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
  await host.screenshot({ path: "test-output/e2e-home-desktop.png", fullPage: true });
  await host.getByLabel("PLAYER NAME").fill("E2E Host");
  await host.getByLabel("ROOM NAME").fill("Browser Test Room");
  await host.locator("form .submit-btn").click();
  await host.waitForURL(/\/lobby\/[A-Z2-9]{6}$/);
  const roomCode = host.url().split("/").at(-1);
  if (!roomCode) throw new Error("Room code was not present in the lobby URL.");

  await guest.goto(`${baseUrl}/`, { waitUntil: "networkidle" });
  await guest.locator(".mode-switch .mode").nth(1).click();
  await guest.getByLabel("PLAYER NAME").fill("E2E Guest");
  await guest.getByLabel("ROOM CODE").fill(roomCode);
  const joinStartedAt = Date.now();
  await guest.locator("form .submit-btn").click();
  await guest.waitForURL(new RegExp(`/lobby/${roomCode}$`));
  await host.getByText("E2E Guest").waitFor({ state: "visible" });
  const joinLatencyMs = Date.now() - joinStartedAt;
  const readyStartedAt = Date.now();
  await guest.getByRole("button", { name: "I'm ready" }).click();
  const startButton = host.locator(".lobby-nxt2-start-btn");
  await startButton.waitFor({ state: "visible" });
  await host.getByRole("button", { name: "Start Game" }).waitFor({ state: "visible" });
  const readyLatencyMs = Date.now() - readyStartedAt;

  await host.screenshot({ path: "test-output/e2e-lobby-desktop.png", fullPage: true });
  await guest.screenshot({ path: "test-output/e2e-lobby-mobile.png", fullPage: true });
  await startButton.click();
  await host.waitForURL(/\/game\/[0-9a-f-]{36}$/);
  await guest.waitForURL(/\/game\/[0-9a-f-]{36}$/, { timeout: 10_000 });

  await host.locator(".unomgb-x-hand-zone").waitFor();
  await guest.locator(".unomgb-x-hand-zone").waitFor();
  const hostCards = await host.locator(".hand .hand-card").count();
  const guestCards = await guest.locator(".hand .hand-card").count();
  const totalCards = hostCards + guestCards;
  if (hostCards < 7 || guestCards < 7 || ![14, 16].includes(totalCards)) {
    throw new Error(`Expected valid opening hands; host=${hostCards}, guest=${guestCards}.`);
  }

  const hostDraw = host.locator(".unomgb-x-draw-pile:not([disabled])");
  const guestDraw = guest.locator(".unomgb-x-draw-pile:not([disabled])");
  let observer;
  let previousObserverLog = "";
  let actionStartedAt = 0;
  if (await hostDraw.count()) {
    observer = guest;
    previousObserverLog = await guest.locator(".unomgb-x-log-panel li").first().textContent() ?? "";
    actionStartedAt = Date.now();
    await hostDraw.click();
  } else if (await guestDraw.count()) {
    observer = host;
    previousObserverLog = await host.locator(".unomgb-x-log-panel li").first().textContent() ?? "";
    actionStartedAt = Date.now();
    await guestDraw.click();
  } else {
    const openingColor = host.locator(".unomgb-x-modal-backdrop .color-choice").first();
    const guestOpeningColor = guest.locator(".unomgb-x-modal-backdrop .color-choice").first();
    if (await openingColor.count()) {
      observer = guest;
      previousObserverLog = await guest.locator(".unomgb-x-log-panel li").first().textContent() ?? "";
      actionStartedAt = Date.now();
      await openingColor.click();
    }
    else if (await guestOpeningColor.count()) {
      observer = host;
      previousObserverLog = await host.locator(".unomgb-x-log-panel li").first().textContent() ?? "";
      actionStartedAt = Date.now();
      await guestOpeningColor.click();
    }
    else throw new Error("No player could perform the opening action.");
  }

  await observer.waitForFunction((previous) => {
    const current = document.querySelector(".unomgb-x-log-panel li")?.textContent ?? "";
    return current.length > 0 && current !== previous;
  }, previousObserverLog, { timeout: 4_000 });
  const syncLatencyMs = Date.now() - actionStartedAt;

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const animationTotal = await host.evaluate(() => window.__unoAnimationCount ?? 0) + await guest.evaluate(() => window.__unoAnimationCount ?? 0);
    if (animationTotal > 0) break;
    await host.waitForTimeout(750);
  }
  const hostEffects = await host.evaluate(() => ({ sounds: window.__unoSoundCount ?? 0, animations: window.__unoAnimationCount ?? 0 }));
  const guestEffects = await guest.evaluate(() => ({ sounds: window.__unoSoundCount ?? 0, animations: window.__unoAnimationCount ?? 0 }));
  if (hostEffects.sounds + guestEffects.sounds === 0 || hostEffects.animations + guestEffects.animations === 0) {
    throw new Error(`Expected game audio and motion effects; host=${JSON.stringify(hostEffects)}, guest=${JSON.stringify(guestEffects)}.`);
  }

  await host.screenshot({ path: "test-output/e2e-game-desktop.png", fullPage: true });
  await guest.screenshot({ path: "test-output/e2e-game-mobile.png", fullPage: true });
  console.log(JSON.stringify({ roomCode, joinLatencyMs, readyLatencyMs, hostCards, guestCards, syncLatencyMs, hostEffects, guestEffects, result: "passed" }));
} finally {
  await hostContext.close();
  await guestContext.close();
  await browser.close();
}
