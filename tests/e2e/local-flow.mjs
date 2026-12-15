import { chromium } from "playwright-core";

const baseUrl = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

const browser = await chromium.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: true,
});

const hostContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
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
  await guest.locator("form .submit-btn").click();
  await guest.waitForURL(new RegExp(`/lobby/${roomCode}$`));
  await guest.getByRole("button", { name: "I'm ready" }).click();

  await host.getByText("E2E Guest").waitFor({ state: "visible" });
  await host.screenshot({ path: "test-output/e2e-lobby-desktop.png", fullPage: true });
  await guest.screenshot({ path: "test-output/e2e-lobby-mobile.png", fullPage: true });
  const startButton = host.locator(".lobby-nxt2-start-btn");
  await startButton.waitFor({ state: "visible" });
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
  if (await hostDraw.count()) {
    await hostDraw.click();
  } else if (await guestDraw.count()) {
    await guestDraw.click();
  } else {
    const openingColor = host.locator(".unomgb-x-modal-backdrop .color-choice").first();
    const guestOpeningColor = guest.locator(".unomgb-x-modal-backdrop .color-choice").first();
    if (await openingColor.count()) await openingColor.click();
    else if (await guestOpeningColor.count()) await guestOpeningColor.click();
    else throw new Error("No player could perform the opening action.");
  }

  await host.screenshot({ path: "test-output/e2e-game-desktop.png", fullPage: true });
  await guest.screenshot({ path: "test-output/e2e-game-mobile.png", fullPage: true });
  console.log(JSON.stringify({ roomCode, hostCards, guestCards, result: "passed" }));
} finally {
  await hostContext.close();
  await guestContext.close();
  await browser.close();
}
