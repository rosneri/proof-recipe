import { devices, expect, test, type Page } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { pageOf, readPlayer, type PlayerData } from "../../src/player";
import type { ProofEvent, ProvenFlow } from "../../src/types";

/** A player with much in it: many proofs, checks that were tried again, earlier tries, and kept failures. */

const example: PlayerData = readPlayer(readFileSync(fileURLToPath(new URL("../../examples/selftest/index.html", import.meta.url)), "utf8"));
const signIn: ProvenFlow = example.run.flows.find((flow) => flow.title.startsWith("ada signs in"))!;
const copy = (flow: ProvenFlow, change: Partial<ProvenFlow> = {}): ProvenFlow => ({ ...structuredClone(flow), ...change });

/** The sign-in proof, whose last check held on its third try. */
function triedAgain(): ProvenFlow {
  const events: ProofEvent[] = structuredClone(signIn.events);
  const at: number = events.map((event) => event.kind).lastIndexOf("check");
  const held: ProofEvent = events[at]!;
  events.splice(at, 0, ...[0.4, 0.2].map((earlier) => ({ ...structuredClone(held), kind: "fail" as const, at: held.at - earlier, why: { sentence: "It was not there yet.", full: "It was not there yet." } })));
  return copy(signIn, { title: "a check that needed time", events });
}

const flows: ProvenFlow[] = [
  triedAgain(),
  copy(signIn, { title: "proved on its second try", tries: 2 }),
  copy(signIn, { title: "proved on its second try", tries: 1, triedAgain: true, verdict: "failed", error: "The server was not up yet" }),
  copy(signIn, { title: "kept from before", verdict: "failed", error: "It broke then", recorded: { against: "local", baseUrl: "http://localhost:3000", commit: "abc1234", startedAt: "2026-01-02T03:04:05.000Z" } }),
  ...example.run.flows.filter((flow) => flow.scenario),
  ...Array.from({ length: 14 }, (_, index) => copy(signIn, { title: `one more proof, ${index + 1}` })),
];

let site: Server;
let address: string;
test.beforeAll(async () => {
  const html: string = pageOf({ ...example, run: { ...example.run, flows } });
  site = createServer((_request, response) => response.setHeader("content-type", "text/html").end(html));
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise((resolve) => site.close(resolve)));

const current = (page: Page) => page.locator(".shell.current");
const playing = (page: Page, within = ".shell.current") => page.locator(`${within} .player`).first().evaluate((node) => !(node as unknown as { deck: { paused: boolean } }).deck.paused);

test("a check that was tried again is one check that held, and a link to it finds it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(address).origin });
  await page.goto(`${address}#a-check-that-needed-time`);
  const checks: number = signIn.events.filter((event) => event.kind === "check").length;
  await expect(current(page).locator(".mk.check")).toHaveCount(checks);
  await expect(current(page).locator(".mk.fail, .step.fail, .ev.fail")).toHaveCount(0);
  await expect(current(page).getByText("2 earlier tries of a check that then held")).toBeVisible();
  await current(page).locator(".mk.check").last().click();
  const said: string = await current(page).locator(".said-now").innerText();
  await page.keyboard.press("c");
  const link: string = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(new RegExp(`@check-${checks}$`));
  await page.goto("about:blank");
  await page.goto(link);
  await expect(current(page).locator(".said-now")).toHaveText(said);
});

test("an earlier try has its own controls, keys, full screen and link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(address).origin });
  await page.goto(`${address}#proved-on-its-second-try`);
  await current(page).getByRole("button", { name: /^Try 1/ }).click();
  const earlier = current(page).locator(".earlier");
  await earlier.getByRole("button", { name: "Next check" }).click();
  await earlier.getByRole("button", { name: "Next check" }).click();
  expect(await current(page).locator(".time").first().innerText()).toMatch(/^0:00/);
  await page.keyboard.press("c");
  const link: string = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#proved-on-its-second-try\/try-1@check-/);
  await page.keyboard.press("p");
  const box = (await earlier.locator(".player").boundingBox())!;
  expect([box.width, box.height]).toEqual([page.viewportSize()!.width, page.viewportSize()!.height]);
  await page.keyboard.press("Space");
  expect(await playing(page, ".earlier")).toBe(true);
  await page.keyboard.press("Escape");
  await page.goto("about:blank");
  await page.goto(link);
  await expect(page.locator(".earlier .said-now")).not.toBeEmpty();
});

test("on one page, the place someone reads keeps still and Next goes on from there", async ({ page }) => {
  await page.goto(address);
  await page.keyboard.press("f");
  const count: number = await page.locator(".shell").count();
  // Straight down into proofs that are not built yet.
  await page.evaluate(() => { const shell = document.querySelectorAll(".shell")[9]!; scrollTo(0, shell.getBoundingClientRect().top + scrollY - 80); });
  await expect(page.locator(".place")).toHaveText("13 of 21");
  const top = () => page.evaluate(() => document.querySelectorAll(".shell")[9]!.getBoundingClientRect().top);
  await page.waitForFunction(() => [...document.querySelectorAll(".shell")].every((shell) => shell.querySelector(".player")));
  await page.waitForTimeout(500);
  expect(Math.abs((await top()) - 80)).toBeLessThan(3);
  // With the mouse itself: before a click Playwright scrolls to what it takes for hidden, which a bar at the top is to it.
  const button = (await page.getByRole("button", { name: "Next proof" }).boundingBox())!;
  const next = (): Promise<void> => page.mouse.click(button.x + button.width / 2, button.y + button.height / 2);
  await next();
  await expect(page.locator(".place")).toHaveText("14 of 21");
  await expect(page.locator(".shell").nth(10).locator("h2").first()).toBeInViewport();
  // The last ones can't come to the top, and are gone through all the same.
  for (let at = 12; at <= count; at += 1) await next();
  await expect(page.locator(".place")).toHaveText("21 of 21");
});

test("the keys work after the mouse did something", async ({ page }) => {
  await page.goto(`${address}#one-more-proof-1`);
  const now = () => playing(page);
  await current(page).getByRole("button", { name: "Next check" }).click();
  await page.keyboard.press("Space");
  expect(await now()).toBe(true);
  await page.keyboard.press("Space");
  expect(await now()).toBe(false);
  await current(page).getByLabel("Speed").click();
  await page.keyboard.press("Escape");
  await current(page).getByLabel("Speed").selectOption("2");
  await page.keyboard.press("ArrowDown");
  await expect(page.locator(".place")).toHaveText(/^\d+ of/);
  await expect(current(page).getByLabel("Speed")).toHaveValue("2");
  // With the keyboard, Space presses the button it is on.
  await current(page).getByRole("button", { name: "Settings" }).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Space");
  await expect(current(page).locator(".settings")).toBeVisible();
});

test("a failure kept from an earlier run is not hidden behind a good one", async ({ page }) => {
  await page.goto(address);
  expect(await page.title()).toMatch(/^✕/);
  await expect(page.locator("#topbar .all")).toContainText("from earlier runs: 1 failed");
  await expect(current(page).locator(".where")).toContainText("Kept from an earlier run");
  await page.keyboard.press("l");
  await expect(page.locator("dialog").getByRole("button", { name: /kept from before/ })).toContainText("earlier run");
});

test("dragging goes on playing, and paper holds every variation", async ({ page }) => {
  await page.goto(`${address}#one-more-proof-2`);
  await page.keyboard.press("Space");
  const track = (await current(page).locator(".scrub").boundingBox())!;
  await page.mouse.move(track.x + 40, track.y + track.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => playing(page)).toBe(true);

  const variations = flows.filter((flow) => flow.scenario);
  await page.keyboard.press("f");
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  for (const { scenario } of variations) await expect(page.getByRole("heading", { name: scenario!.title ?? new RegExp(scenario!.name, "i") }).first()).toBeVisible();
});

test("on a phone, a tap on a check brings its recording back into view", async ({ browser }) => {
  const context = await browser.newContext({ ...devices["iPhone 13"], defaultBrowserType: undefined } as object);
  const page: Page = await context.newPage();
  await page.goto(`${address}#one-more-proof-3`);
  const last = current(page).locator(".ev .go").last();
  await last.scrollIntoViewIfNeeded();
  await last.tap();
  await expect(current(page).locator(".screen")).toBeInViewport({ ratio: 0.9 });
  await context.close();
});

test("after a mouse click on a variation or in a diagram, the keys go on as everywhere", async ({ page }) => {
  await page.goto(address);
  const claim = page.locator(".claim").first();
  const name: string = example.run.flows.find((flow) => flow.scenario)!.scenario!.group;
  await page.locator("#topbar button").first().click();
  await page.locator("dialog").getByRole("button", { name }).first().click();
  const tab = claim.getByRole("tab").nth(1);
  await tab.click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(claim.locator(".proof:not([hidden]) .mk.picked")).toHaveCount(1);
  // With the keyboard the tabs are gone through with the arrows.
  await page.keyboard.press("Shift+Tab");
  await tab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(tab).toHaveAttribute("aria-selected", "false");

  await page.goto(`${address}#one-more-proof-1`);
  await current(page).locator(".diagrams .seek").last().click();
  await page.keyboard.press("Space");
  expect(await playing(page)).toBe(true);
});

test("a link to an earlier try gives it the keys, with its name in view", async ({ page }) => {
  await page.goto(`${address}#proved-on-its-second-try/try-1@check-2`);
  const earlier = page.locator(".earlier");
  await expect(earlier.getByRole("heading", { name: "Try 1" })).toBeInViewport();
  await page.keyboard.press("Space");
  expect(await playing(page, ".earlier")).toBe(true);
  expect(await page.locator(".shell.current .player").first().evaluate((node) => (node as unknown as { deck: { paused: boolean } }).deck.paused)).toBe(true);
});

test("on one page the last proof stays the one being read: back and forth, from a link, after a reload and a turn", async ({ page }) => {
  await page.goto(`${address}#one-more-proof-14`);
  await page.keyboard.press("f");
  const settled = async (): Promise<void> => {
    await page.waitForFunction(() => [...document.querySelectorAll(".shell")].every((shell) => shell.querySelector(".player")));
    await page.waitForTimeout(700);
  };
  await settled();
  await expect(page.locator(".place")).toHaveText("21 of 21");
  await page.keyboard.press("f");
  await expect(page.locator(".place")).toHaveText("21 of 21");
  await page.keyboard.press("f");
  await page.reload();
  await settled();
  await expect(page.locator(".place")).toHaveText("21 of 21");

  await page.goto("about:blank");
  await page.goto(`${address}#one-more-proof-7`);
  await settled();
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(200);
  await expect(page.locator(".place")).toHaveText("14 of 21");
  for (const [width, height] of [[390, 844], [844, 390], [1280, 720]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(900);
    await expect(page.locator(".place"), `${width}`).toHaveText("14 of 21");
  }
  // The address and the tab name what is being read.
  expect(page.url()).toMatch(/#one-more-proof-7$/);
  await expect(page).toHaveTitle(/one more proof, 7/);
});

test("a filter never hides a check without a word, and only where checks say how much they matter", async ({ page }) => {
  await page.addInitScript(() => ["critical", "major", "minor"].forEach((level) => localStorage.setItem(`proof-player.sev-${level}`, "0")));
  await page.goto(`${address}#one-more-proof-1`);
  const all: number = signIn.events.filter((event) => event.kind === "check").length;
  if (signIn.events.some((event) => event.severity)) {
    await expect(current(page).locator(".unseen")).toContainText(`${all} checks hidden`);
    await current(page).locator(".unseen button").click();
  }
  await expect(current(page).locator(".mk.check")).toHaveCount(all);
  await expect(current(page).locator(".unseen")).toBeHidden();
});

test("which marks are on the timeline is remembered, and what is said is seen in full screen", async ({ page }) => {
  await page.goto(`${address}#one-more-proof-1`);
  await current(page).getByRole("button", { name: "Settings" }).click();
  await current(page).getByRole("switch", { name: "Steps" }).click();
  await page.reload();
  await expect(current(page).locator(".mk.step").first()).toBeAttached();
  await page.keyboard.press("p");
  await page.keyboard.press("c");
  const toast = page.locator("#toast");
  await expect(toast).toBeVisible();
  expect(await toast.evaluate((node) => { const box = node.getBoundingClientRect(); (node as HTMLElement).style.pointerEvents = "auto"; return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === node; })).toBe(true);
});
