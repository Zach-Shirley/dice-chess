// README screenshots and a quick UI check: pass-and-play rolls and moves on desktop and phone.
//   node scripts/readme-shots.mjs http://127.0.0.1:4173/
import { chromium } from "playwright";
const url = process.argv[2];
const browser = await chromium.launch();
const out = {};
for (const [name, viewport] of [["desktop", { width: 1280, height: 860 }], ["phone", { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport, hasTouch: name === "phone", isMobile: name === "phone" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  if (name === "desktop") await page.screenshot({ path: "docs/screenshots/home.jpg", quality: 80 });
  await page.getByRole("button", { name: /Pass & Play/ }).click();
  const log = [];
  for (let turn = 0; turn < 40; turn++) {
    const roll = page.locator("[data-testid=roll]");
    if (await roll.count()) {
      await (name === "phone" ? roll.tap() : roll.click());
      await page.waitForTimeout(950);
      log.push(await page.locator("[data-testid=dice-message]").innerText());
      const msg = log.at(-1);
      if (name === "desktop" && !out.shot && turn >= 4 && /move a (Knight|Bishop|Queen)/.test(msg)) {
        out.shot = msg;
        await page.screenshot({ path: "docs/screenshots/roll.jpg", quality: 82 });
      }
      continue;
    }
    const movable = page.locator(".movable-square");
    const n = await movable.count();
    if (!n) { await page.waitForTimeout(200); continue; }
    const lit = await page.locator(".dice-match").count();
    log.push(`movable ${n} lit ${lit}`);
    await movable.nth(0).click();
    await page.locator(".legal-square").nth(0).click();
    const promo = page.locator("[data-promotion=queen]");
    if (await promo.count()) await promo.click();
    await page.waitForTimeout(400);
  }
  const trayBox = await page.locator("[data-testid=dice-tray]").boundingBox();
  if (name === "phone") await page.screenshot({ path: "docs/screenshots/phone.jpg", quality: 80 });
  out[name] = { log: log.slice(-6), moves: await page.locator(".move-part").allInnerTexts(), trayBox, errors, overflowX: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth) };
  await page.close();
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
