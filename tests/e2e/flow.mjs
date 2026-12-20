// End-to-end smoke test against a running `wrangler dev` (default http://127.0.0.1:8787).
// node tests/e2e/flow.mjs [baseUrl] [shotDir]
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = process.argv[2] ?? "http://127.0.0.1:8787";
const SHOTS = process.argv[3] ?? null;
const errors = [];
const browser = await chromium.launch();

async function player(name, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: opts.dark ? "dark" : "light" });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
  page.on("console", (m) => {
    // p2 is deliberately taken offline mid-test; its failed requests are expected.
    if (m.type() !== "error" || (name === "p2" && m.text().includes("Failed to load resource"))) return;
    errors.push(`${name} console: ${m.text()}`);
  });
  if (opts.savedName) await ctx.addInitScript((n) => localStorage.setItem("sr.name", n), opts.savedName);
  return { name, ctx, page };
}
const shot = async (p, file) => SHOTS && p.page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); };

// Host creates a room
const host = await player("host", { dark: true });
await host.page.goto(BASE);
await shot(host, "01-home");
await host.page.fill("#nick", "房主鱿");
await host.page.click("text=创建房间");
await host.page.waitForURL(/\/r\/[A-Z0-9]{4}/);
const url = host.page.url();
const code = url.split("/r/")[1];
console.log("room", code);
await host.page.waitForSelector("text=人齐了就开始吧");

// One first-time visitor (must type a name), the rest have a saved name → auto join
const guests = [];
const first = await player("p1");
await first.page.goto(url);
await first.page.waitForSelector("#jn");
await shot(first, "02-join-gate");
await first.page.fill("#jn", "小章");
await first.page.click("button:has-text('加入')");
guests.push(first);
for (let i = 2; i <= 8; i++) {
  const g = await player(`p${i}`, { savedName: `玩家${i}` });
  await g.page.goto(url);
  guests.push(g);
}
await host.page.waitForFunction(() => document.querySelector(".members")?.textContent?.includes("9"), null, { timeout: 15000 });
for (const g of guests.slice(1)) assert(!(await g.page.$("#jn")), `${g.name} should auto-join`);
await shot(host, "03-lobby");

// Map pool (default rule: no-repeat). Host strikes 3 maps; guests see them greyed.
const tiles = host.page.locator(".pool .tile button");
assert((await tiles.count()) === 26, "26 map tiles for host");
assert((await guests[0].page.locator(".pool .tile button").count()) === 0, "guests can't toggle");
for (const i of [0, 1, 2]) await tiles.nth(i).click();
await guests[0].page.waitForFunction(() => document.querySelectorAll(".pool .tile.banned").length === 3, null, { timeout: 8000 });
const struck = await host.page.$$eval(".pool .tile.banned .nm", (n) => n.map((x) => x.textContent));
console.log("struck", struck);

// Host turns on undercover (one) + tasks for undercover
await host.page.click(".rules");
await host.page.click("label:has-text('仅卧底')");
await host.page.waitForTimeout(400);
const ucChecked = await host.page.isChecked("[aria-label='卧底规则'] label:has-text('全场一个') input");
assert(ucChecked, "undercover auto-set to one when task=undercover");
await shot(host, "04-settings");
await host.page.keyboard.press("Escape");
await host.page.waitForTimeout(400);

// Start round: 9 online → auto 4v4
await host.page.click(".go");
await host.page.waitForSelector(".slot");
await guests[0].page.waitForSelector(".slot");
const roundMap = await host.page.$eval(".stage .mapname", (n) => n.textContent);
assert(!struck.includes(roundMap), "struck map never drawn");
await guests[0].page.waitForSelector(".pool .tile.now");
assert((await guests[0].page.$eval(".pool .tile.now .nm", (n) => n.textContent)) === roundMap, "current map marked in pool");
const slotCount = await host.page.$$eval(".slot", (n) => n.length);
assert(slotCount === 8, "8 slots, got " + slotCount);
await shot(host, "05-round-seating");

// Everyone but p8 claims a seat (p8 spectates). Two players race for the same seat.
const seaters = [host, ...guests.slice(0, 7)];
const race = await Promise.all([
  // The loser's button may already be disabled by the winner's seat: don't wait for it.
  seaters[0].page.locator(".slot .hit").nth(0).click({ force: true, timeout: 3000 }).catch(() => {}),
  seaters[1].page.locator(".slot .hit").nth(0).click({ force: true, timeout: 3000 }).catch(() => {}),
]);
await host.page.waitForTimeout(800);
const seat0 = await host.page.locator(".slot").nth(0).locator(".who").textContent();
console.log("seat 0 won by", seat0);
// Fill the rest deterministically: each player takes the first free seat on their screen.
for (const p of seaters) {
  const mine = await p.page.$(".slot.me");
  if (mine) continue;
  for (let tries = 0; tries < 10 && !(await p.page.$(".slot.me")); tries++) {
    const free = p.page.locator(".slot:not(.taken):not(.me) .hit:not([disabled])").first();
    await free.click().catch(() => {});
    await p.page.waitForTimeout(400);
  }
  assert(await p.page.$(".slot.me"), p.name + " got a seat");
}
// All 8 seated → undercover auto-drawn
await host.page.waitForSelector("text=公布卧底", { timeout: 10000 });
await guests[7].page.waitForSelector("text=本局你在观战");
let ucNames = [];
for (const p of seaters) {
  const card = p.page.locator("button.id");
  await card.waitFor();
  const box = await card.boundingBox();
  await p.page.mouse.move(box.x + 20, box.y + 20);
  await p.page.mouse.down();
  await p.page.waitForTimeout(150);
  const txt = await card.textContent();
  if (txt.includes("你是卧底")) {
    ucNames.push(p.name);
    assert(txt.includes("秘密任务"), "undercover has a secret task");
    await shot(p, "06-undercover-peek");
  }
  await p.page.mouse.up();
}
console.log("undercover:", ucNames);
assert(ucNames.length === 1, "exactly one undercover");
await shot(host, "07-playing");

// Reveal
await host.page.click("text=公布卧底");
await guests[0].page.waitForSelector("dialog.reveal[open]");
await guests[0].page.waitForTimeout(1600);
await shot(guests[0], "08-reveal");
await guests[0].page.click("text=知道了");
await host.page.waitForSelector("text=下一局");
await guests[0].page.waitForSelector(".stamp");

// Next round, switch to "each" + special unified
await host.page.click("dialog.reveal >> text=知道了").catch(() => {});
await host.page.click(".rules");
await host.page.click("label:has-text('两边各一')");
await host.page.click("label:has-text('大招统一')");
await host.page.keyboard.press("Escape");
await host.page.waitForTimeout(400);
await host.page.click(".go");
await host.page.waitForFunction(() => document.querySelector(".stage .no")?.textContent === "R2");
const themes = await host.page.$$eval(".theme span", (n) => n.map((x) => x.textContent));
assert(themes.length === 2, "two team themes");
console.log("themes", themes);

// Network drop for one guest: go offline, host rerolls, come back → state catches up
const g = guests[1];
await g.ctx.setOffline(true);
await host.page.click("[aria-label='重随本局']");
await host.page.waitForTimeout(600);
await g.ctx.setOffline(false);
await g.page.evaluate(() => dispatchEvent(new Event("online")));
const hostWeapons = await host.page.$$eval(".slot .name", (n) => n.map((x) => x.textContent).join("|"));
await g.page.waitForFunction((w) => [...document.querySelectorAll(".slot .name")].map((x) => x.textContent).join("|") === w, hostWeapons, { timeout: 15000 });
console.log("offline guest caught up");
await shot(host, "09-round2");

// Two rounds played + 3 struck → 5 greyed; reset brings all back.
await guests[0].page.waitForFunction(() => document.querySelectorAll(".pool .tile.played, .pool .tile.banned").length === 5, null, { timeout: 8000 });
await shot(guests[0], "11-pool");
await host.page.click(".pool button:has-text('重置')");
await guests[0].page.waitForFunction(() => document.querySelectorAll(".pool .tile.played, .pool .tile.banned").length === 0, null, { timeout: 8000 });
console.log("map pool reset ok");

// Light theme screenshot of a guest
await shot(guests[2], "10-guest-light");

console.log("errors:", errors.length ? errors : "none");
await browser.close();
if (errors.length) process.exit(1);
