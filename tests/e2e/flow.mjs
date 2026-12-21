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
  const p = { name, ctx, page };
  players.push(p);
  return p;
}
const shot = async (p, file) => SHOTS && p.page.screenshot({ path: `${SHOTS}/${file}.png`, fullPage: true });
const assert = (c, m) => { if (!c) throw new Error("ASSERT: " + m); };
const players = [];
const getStats = async () => (await fetch(`${BASE}/api/stats`, { cache: "no-store" })).json();
const statsBefore = await getStats();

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
assert((await tiles.count()) === 25, "25 map tiles for host");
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

// Start round: default 4v4, 9 online → one spectator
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
await guests[7].page.waitForSelector(".peek li");
// Every seated player gets a pop-up: "你是卧底" (with the secret task) or "你不是卧底".
let ucNames = [];
for (const p of seaters) {
  const dlg = await p.page.waitForSelector("dialog.idp[open]", { timeout: 8000 });
  const txt = await dlg.textContent();
  if (await dlg.evaluate((d) => d.classList.contains("uc"))) {
    assert(txt.includes("你是卧底") && txt.includes("秘密任务"), "undercover pop-up with secret task");
    ucNames.push(p.name);
    await shot(p, "06-undercover-popup");
  } else {
    assert(txt.includes("你不是卧底"), "clean pop-up");
    if (p === seaters[1]) await shot(p, "06-clean-popup");
  }
  await p.page.click("dialog.idp >> text=知道了");
  await p.page.waitForSelector("dialog.idp", { state: "detached" });
}
console.log("undercover:", ucNames);
assert(ucNames.length === 1, "exactly one undercover");
for (const p of seaters) {
  const ok = ucNames.includes(p.name) ? await p.page.$("section.uc") : await p.page.$(".clean");
  assert(ok, p.name + " keeps a banner after closing the pop-up");
}
// A reload doesn't pop it again.
await seaters[2].page.reload();
await seaters[2].page.waitForSelector(".slot.me");
await seaters[2].page.waitForTimeout(800);
assert(!(await seaters[2].page.$("dialog.idp")), "no pop-up again after reload");
assert(!(await guests[7].page.$("dialog.idp")), "spectator gets no pop-up");
// Spectators see the undercover by default; players don't.
await guests[7].page.waitForSelector(".peek li", { timeout: 8000 });
assert((await guests[7].page.$$(".peek li")).length === 1, "spectator sees one undercover by default");
assert((await guests[7].page.$$(".slot .stamp")).length === 1, "spectator sees the stamp on the slot");
assert(!(await seaters[1].page.$(".peek")), "players don't get the spectator view");
assert((await seaters[1].page.$$(".slot .stamp")).length === 0, "players see no stamp");
await shot(guests[7], "06-spectator-peek");

// Host hides it from spectators: p8 loses the view, the round is not re-rolled.
const weaponsBefore = await host.page.$$eval(".slot .name", (n) => n.map((x) => x.textContent).join("|"));
await host.page.click(".rules");
await host.page.click("label:has-text('观战看不到')");
await host.page.keyboard.press("Escape");
await guests[7].page.waitForSelector(".peek", { state: "detached", timeout: 8000 });
assert((await guests[7].page.$$(".slot .stamp")).length === 0, "spectator can't see the undercover once hidden");
await guests[7].page.waitForSelector("text=本局你在观战");
const weaponsAfter = await host.page.$$eval(".slot .name", (n) => n.map((x) => x.textContent).join("|"));
assert(weaponsAfter === weaponsBefore && (await host.page.$("text=公布卧底")), "spectate toggle doesn't re-roll");
await shot(host, "07-playing");

// Voting before the reveal: tap a card to vote; only "who has voted" is public until the reveal.
const ucPlayer = seaters.find((p) => ucNames.includes(p.name));
const ucNick = (await ucPlayer.page.$eval(".slot.me .who", (n) => n.textContent)).replace("（我）", "");
const cardOf = (p, nick) => p.page.locator(".slot.votable").filter({ has: p.page.locator(".who", { hasText: new RegExp(`^${nick}$`) }) });
let castVotes = 0;
let ucVotes = 0;
for (const p of seaters) {
  if (castVotes >= 6) break;
  if (p === ucPlayer) await p.page.locator(".slot.votable .hit").first().click(); // the undercover plays along
  else {
    await cardOf(p, ucNick).locator(".hit").click();
    ucVotes++;
  }
  await p.page.waitForSelector(".slot.suspect");
  castVotes++;
}
await host.page.waitForSelector(`text=已投 ${castVotes}/8`, { timeout: 8000 });
// Changing your mind: un-vote then vote again.
const changer = seaters.find((p) => p !== ucPlayer);
await changer.page.locator(".slot.suspect .hit").click();
await changer.page.waitForSelector(".slot.suspect", { state: "detached" });
await host.page.waitForSelector(`text=已投 ${castVotes - 1}/8`, { timeout: 8000 });
await cardOf(changer, ucNick).locator(".hit").click();
await host.page.waitForSelector(`text=已投 ${castVotes}/8`, { timeout: 8000 });
assert((await guests[7].page.$$(".slot.votable")).length === 0, "spectators can't vote");
const liveTally = await guests[7].page.locator(".slot", { hasText: ucNick }).locator(".tally").textContent();
assert(liveTally === `${ucVotes} 票`, `live tally before the reveal (${liveTally})`);
await shot(changer, "07-voting");
console.log("votes cast:", castVotes);

// Reveal
await host.page.click("text=公布卧底");
await guests[0].page.waitForSelector("dialog.reveal[open]");
await guests[0].page.waitForTimeout(1600);
const revealTxt = await guests[0].page.$eval("dialog.reveal", (d) => d.textContent);
assert(revealTxt.includes("被揪出来了") && revealTxt.includes(`${ucVotes} 票`), "reveal shows the vote verdict");
assert((await guests[0].page.$$(".slot .tally")).length > 0, "tallies on the board after the reveal");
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

// Changing rules mid-round voids the round: same round number, re-rolled under the new
// rules, and the voided map goes back to the pool (played count unchanged).
const playedBefore = await guests[0].page.$$eval(".pool .tile.played", (n) => n.length);
const mapBefore = await host.page.$eval(".stage .mapname", (n) => n.textContent);
await host.page.click(".rules");
await host.page.click("[aria-label='武器规则'] label:has-text('主武器统一')");
await host.page.keyboard.press("Escape");
await guests[0].page.waitForFunction(() => [...document.querySelectorAll(".toast")].some((t) => t.textContent.includes("本局重新随机")), null, { timeout: 8000 });
await host.page.waitForFunction(() => document.querySelector(".stage .no")?.textContent === "R2");
const famOk = await host.page.$$eval(".team", (teams) => teams.every((t) => t.querySelectorAll(".slot").length > 0));
assert(famOk, "teams present after rule change");
const mapAfter = await host.page.$eval(".stage .mapname", (n) => n.textContent);
assert(mapAfter !== mapBefore, "voided round got a different map");
await guests[0].page.waitForTimeout(500);
const playedAfter = await guests[0].page.$$eval(".pool .tile.played", (n) => n.length);
assert(playedAfter === playedBefore, `voided map not counted (${playedBefore} → ${playedAfter})`);
const bannerSentence = await host.page.$("text=规则改动将在下一局");
assert(!bannerSentence, "old note removed");
console.log("rule change re-rolled round 2:", mapBefore, "→", mapAfter);

// Public tasks: every slot shows a task valid for this round's mode.
await host.page.click(".rules");
await host.page.click("[aria-label='任务规则'] label:has-text('所有人')");
await host.page.keyboard.press("Escape");
await guests[0].page.waitForFunction(() => document.querySelectorAll(".slot .task .tx").length === 8, null, { timeout: 8000 });
const taskTexts = await guests[0].page.$$eval(".slot .task .tx", (n) => n.map((x) => x.textContent));
console.log("public tasks:", taskTexts.join(" / "));
await shot(guests[0], "12-tasks");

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

// Usage counters: one room, every browser counted once, two "next" rounds (rerolls and the
// rule-change re-roll don't count). Recording is fire-and-forget, so allow a moment.
await new Promise((r) => setTimeout(r, 800));
const statsAfter = await getStats();
const delta = { users: statsAfter.users - statsBefore.users, rooms: statsAfter.rooms - statsBefore.rooms, rounds: statsAfter.rounds - statsBefore.rounds };
console.log("stats delta", delta, "players", players.length);
assert(delta.rooms === 1, "one room recorded");
assert(delta.rounds === 2, "two rounds recorded");
assert(delta.users === players.length, "each browser counted once");

// Light theme screenshot of a guest
await shot(guests[2], "10-guest-light");

console.log("errors:", errors.length ? errors : "none");
await browser.close();
if (errors.length) process.exit(1);
