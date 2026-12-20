import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const browser = await chromium.launch({
  executablePath: process.env.EDGE_PATH ?? "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
});
try {
  const page = await browser.newPage({ baseURL });
  let submissions = 0;
  page.on("request", req => {
    if (req.method() === "POST" && req.url().includes("/api/v1/rooms")) submissions++;
  });
  const submit = page.locator("form .submit-btn");
  const alert = page.getByRole("alert");
  async function invalid(field, value, message) {
    await page.locator("#" + field).fill(value);
    await submit.click();
    await alert.waitFor();
    assert.match(await alert.innerText(), message);
    assert.equal(await page.evaluate(() => document.activeElement.id), field);
  }
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/play");
    const roomName = page.locator("#roomName");
    assert.equal(await roomName.inputValue(), "");
    assert.equal(await roomName.getAttribute("placeholder"), "Friday Night Game");
    assert.equal(await roomName.getAttribute("maxlength"), "32");
    assert.deepEqual(await page.locator("#players option").evaluateAll(options => options.map(o => Number(o.value))),
      [2, 3, 4, 5, 6, 7, 8, 9, 10]);
    await page.selectOption("#players", "9");
    await invalid("name", "", /Enter your name/);
    await invalid("name", "   ", /Enter your name/);
    await invalid("name", "A", /at least 2/);
    await invalid("name", "A@", /Use letters/);
    await page.locator("#name").fill("Sandeep");
    await invalid("roomName", "", /Enter a room name/);
    await invalid("roomName", " ", /Enter a room name/);
    await invalid("roomName", " A ", /at least 2/);
    await page.locator(".mode").nth(1).click();
    assert.equal(await alert.count(), 0);
    assert.equal(await page.locator("#name").inputValue(), "Sandeep");
    await invalid("roomCode", "123", /6-character/);
    await invalid("name", "", /Enter your name/);
  }
  assert.equal(submissions, 0);
  for (const path of ["/api/v1/rooms", "/api/v1/rooms/join"]) {
    const response = await page.request.post(path, { data: { playerName: "", roomName: "Test", roomCode: "ABC234" } });
    assert.equal(response.status(), 400);
    const body = await response.json();
    assert.equal(body.error.message, "Enter your name.");
    assert.equal(body.issues, undefined);
  }
  console.log("Desktop, mobile and API validation passed");
} finally {
  await browser.close();
}
