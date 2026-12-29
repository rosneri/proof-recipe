import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pageOf, readPlayer, type PlayerData } from "../../src/player";

/** The page someone receives, made now from the proofs of the committed example. */

const data: PlayerData = readPlayer(readFileSync(fileURLToPath(new URL("../../examples/selftest/index.html", import.meta.url)), "utf8"));
const claim = "a member changes their display name";
let file: string;
let site: Server;
let address: string;

test.beforeAll(async () => {
  const html: string = pageOf(data);
  file = join(mkdtempSync(join(tmpdir(), "proof-page-")), "index.html");
  writeFileSync(file, html);
  site = createServer((_request, response) => response.setHeader("content-type", "text/html").end(html));
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  address = `http://127.0.0.1:${(site.address() as AddressInfo).port}/`;
});
test.afterAll(() => new Promise((resolve) => site.close(resolve)));

/** What the script itself gets wrong, and what it asks of the network. */
function watched(page: Page): string[] {
  const wrong: string[] = [];
  page.on("pageerror", (error) => wrong.push(error.message));
  page.on("request", (request) => {
    if (!/^(file|data|blob|about):/.test(request.url()) && request.url().split("#")[0] !== address && !request.url().endsWith("/favicon.ico")) wrong.push(request.url());
  });
  return wrong;
}

const current = (page: Page) => page.locator(".shell.current");
const time = (page: Page) => current(page).locator(".time:visible");
const caption = (page: Page) => current(page).locator(".caption:visible");

test("a link opens the proof at its check, and a file says where it is in words", async ({ page, context }) => {
  const wrong = watched(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(address).origin });
  await page.goto(address);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  const said: string = await caption(page).innerText();
  await page.keyboard.press("c");
  await expect(page.locator("#toast")).toHaveText("Link copied");
  const link: string = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(/#.+@check-2$/);

  const other: Page = await context.newPage();
  await other.goto(link);
  await expect(caption(other)).toContainText(said.split("\n").at(0)!);
  expect(await time(other).innerText()).toBe(await time(page).innerText());
  // A link in a page that is already open.
  await other.evaluate(() => (location.hash = "#nothing-like-this"));
  await expect(other.locator("#toast")).toHaveText("This file has no proof called nothing like this");
  await other.close();

  await page.goto(pathToFileURL(file).href);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("c");
  await expect(page.locator("#toast")).toHaveText(/ada signs in and lands on her account, check 1, at \d:\d\d$/);
  expect(wrong).toEqual([]);
});

test("one proof is on the page at a time, and going back keeps the moment", async ({ page }) => {
  await page.goto(pathToFileURL(file).href);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowRight");
  const title: string = await current(page).locator("h2").first().innerText();
  const at: string = await time(page).innerText();
  // F once put them all on one page. There is no such view, by key or button.
  await page.keyboard.press("f");
  await expect(page.locator("#spread")).toHaveCount(0);
  await expect(page.locator(".shell:visible")).toHaveCount(1);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await expect(current(page).locator("h2").first()).toHaveText(title);
  expect(await time(page).innerText()).toBe(at);
});

test("a hold that is turned off is skipped, and every moment keeps its time", async ({ page }) => {
  await page.goto(pathToFileURL(file).href);
  await page.keyboard.press("ArrowRight");
  const before: string = await time(page).innerText();
  await current(page).getByRole("button", { name: "Settings" }).click();
  await page.getByRole("switch", { name: "Hold on each check to read it" }).click();
  await page.keyboard.press("Escape");
  expect(await time(page).innerText()).toBe(before);
  // Stopped on the check. Playing on, the time jumps over its hold at once.
  const passed: number = await current(page).locator(".player").evaluate(async (node) => {
    const { deck } = node as unknown as { deck: { time: number; play(): void; pause(): void } };
    const from: number = deck.time;
    deck.play();
    await new Promise((done) => setTimeout(done, 300));
    deck.pause();
    return deck.time - from;
  });
  expect(passed).toBeGreaterThan(1.3);
});

test("without scripts it shows the result, the steps, the checks and a picture, and says what to do", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page: Page = await context.newPage();
  await page.goto(address);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("8 proved, 1 skipped, 1 failed as expected");
  await expect(page.getByText(/download/i)).toBeVisible({ timeout: 5_000 });
  await expect(page.getByRole("article")).toHaveCount(10);
  await expect(page.getByRole("article").first()).toContainText("✓ Harbor says the details do not match");
  await expect(page.getByRole("article").first().getByRole("img")).toBeVisible();
  await context.close();
});

test("it fits a phone, and everything to press has room for a finger and a name", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, colorScheme: "dark" });
  const page: Page = await context.newPage();
  const wrong = watched(page);
  await page.goto(address);
  await expect(current(page).getByRole("button", { name: /Play/ }).first()).toBeInViewport();
  for (const name of [undefined, claim]) {
    if (name) {
      await page.locator("#topbar .all").tap();
      await page.locator("dialog").getByRole("button", { name }).first().tap();
    }
    const found = await page.evaluate(() => {
      const pressed = [...document.querySelectorAll<HTMLElement>("#topbar button, .shell.current button, .shell.current select, .shell.current summary")].filter((each) => each.checkVisibility({ visibilityProperty: true }));
      const small = pressed.filter((each) => !each.matches(".mk") && (each.getBoundingClientRect().height < 24 || each.getBoundingClientRect().width < 20));
      return { wide: document.documentElement.scrollWidth, small: small.map((each) => each.outerHTML.slice(0, 100)) };
    });
    expect(found.wide).toBe(390);
    expect(found.small).toEqual([]);
  }
  await context.close();
  expect(wrong).toEqual([]);
});

test("by keyboard alone: everything can be reached, seen and named", async ({ page }) => {
  await page.goto(pathToFileURL(file).href);
  const names: string[] = [];
  for (let n = 0; n < 60; n += 1) {
    await page.keyboard.press("Tab");
    const at = await page.evaluate(() => {
      const focused = document.activeElement as HTMLElement;
      const look: CSSStyleDeclaration = getComputedStyle(focused);
      return { end: focused === document.body, name: focused.getAttribute("aria-label") ?? focused.textContent?.trim() ?? "", ringed: look.outlineStyle !== "none" || look.boxShadow !== "none", tag: focused.outerHTML.slice(0, 120) };
    });
    if (at.end) break;
    expect(at.name, at.tag).not.toBe("");
    expect(at.ringed, `${at.tag} shows that it has the focus`).toBe(true);
    names.push(at.name);
  }
  for (const wanted of [/All proofs/, /Play/, /Next check/, /Position in the recording/, /Speed/, /Full screen/, /Settings/]) expect(names.join("\n")).toMatch(wanted);
  // A recording whose length arrives late lays the marks again, and the focus stays on its mark.
  const mark = page.locator(".shell.current .mk").nth(2);
  await mark.focus();
  const label: string = (await mark.getAttribute("aria-label"))!;
  await page.locator(".shell.current .reel").dispatchEvent("durationchange");
  await expect(page.locator(".shell.current .mk").nth(2)).toBeFocused();
  expect(await mark.getAttribute("aria-label")).toBe(label);
  // A button keeps its own Space: it does not play the recording as well.
  await page.locator("#topbar .all").focus();
  await page.keyboard.press("Space");
  await expect(page.locator("dialog")).toBeVisible();
});

test("what a screen reader is told: the result, one name for each thing, and the check as it comes", async ({ page }) => {
  await page.goto(pathToFileURL(file).href);
  await expect(current(page).getByRole("group", { name: /^Recording of ada signs in/ })).toBeVisible();
  await expect(current(page).getByRole("heading", { level: 2 }).first()).toHaveText("ada signs in and lands on her account");
  await page.keyboard.press("ArrowRight");
  await expect(current(page).locator("[aria-live=polite]").first()).toContainText("She is sent to the sign-in page");
  await expect(current(page).locator("[aria-current=step]")).toHaveCount(1);
  expect(await page.locator("img:not([alt])").count()).toBe(0);
  const unnamed = await page.evaluate(() => [...document.querySelectorAll("[id]")].map((each) => each.id).filter((id, index, all) => all.indexOf(id) !== index));
  expect(unnamed, "ids used twice").toEqual([]);
});

test("light or dark follows the system, and both can be read", async ({ page }) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(pathToFileURL(file).href);
    await page.keyboard.press("ArrowRight");
    const poor = await page.evaluate(() => {
      const channel = (value: number): number => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
      const drawing = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
      const rgba = (color: string): number[] => { drawing.clearRect(0, 0, 1, 1); drawing.fillStyle = color; drawing.fillRect(0, 0, 1, 1); return [...drawing.getImageData(0, 0, 1, 1).data]; };
      const light = (color: number[]): number => 0.2126 * channel(color[0]! / 255) + 0.7152 * channel(color[1]! / 255) + 0.0722 * channel(color[2]! / 255);
      const found: string[] = [];
      for (const each of document.querySelectorAll<HTMLElement>("body *")) {
        const words = [...each.childNodes].some((node) => node.nodeType === 3 && node.textContent!.trim() !== "");
        if (!words || !each.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || each.closest(".screen, svg, :disabled, option")) continue;
        let behind: HTMLElement | null = each;
        while (behind && rgba(getComputedStyle(behind).backgroundColor)[3]! < 255) behind = behind.parentElement;
        const [a, b] = [light(rgba(getComputedStyle(each).color)), light(behind ? rgba(getComputedStyle(behind).backgroundColor) : [255, 255, 255])].sort((x, y) => y - x) as [number, number];
        if ((a + 0.05) / (b + 0.05) < 4.5) found.push(`${((a + 0.05) / (b + 0.05)).toFixed(1)} ${each.className} “${each.textContent!.trim().slice(0, 30)}”`);
      }
      return { found, page: getComputedStyle(document.body).backgroundColor };
    });
    expect(poor.found, scheme).toEqual([]);
    const [red] = /\d+/.exec(poor.page)!;
    expect(Number(red) > 128).toBe(scheme === "light");
  }
});

test("62 MB opens in under a second, and Play answers at once", async ({ page }) => {
  const big: PlayerData = structuredClone(data);
  // Each recording gets room at its end that a browser passes over, as a longer one would fill.
  const share: number = Math.floor(((62_000_000 - pageOf(data).length) / data.media.length) * 0.75);
  big.media = data.media.map((each) => {
    const room = Buffer.alloc(share);
    room[0] = 0xec;
    room[1] = 0x01;
    room.writeUIntBE(share - 8, 2, 6);
    return { ...each, base64: Buffer.concat([Buffer.from(each.base64, "base64"), room]).toString("base64") };
  });
  const large = join(mkdtempSync(join(tmpdir(), "proof-page-")), "index.html");
  writeFileSync(large, pageOf(big));
  await page.addInitScript(() => {
    const seen = new MutationObserver(() => {
      if (document.body?.classList.contains("ready")) requestAnimationFrame(() => requestAnimationFrame(() => ((window as unknown as { opened?: number }).opened ??= performance.now())));
    });
    seen.observe(document, { subtree: true, childList: true, attributes: true });
  });
  const took: number[] = [];
  for (let n = 0; n < 3; n += 1) {
    await page.goto(pathToFileURL(large).href);
    took.push(await page.waitForFunction(() => (window as unknown as { opened?: number }).opened).then((each) => each.jsonValue() as Promise<number>));
  }
  test.info().annotations.push({ type: "measured", description: took.map(Math.round).join(", ") });
  expect(Math.min(...took)).toBeLessThan(1000);
  const moving: number = await page.evaluate(async () => {
    const from: number = performance.now();
    document.querySelector<HTMLElement>(".shell.current .start")!.click();
    while (![...document.querySelectorAll<HTMLVideoElement>(".shell.current video")].some((video) => !video.hidden && video.currentTime > 0)) await new Promise((next) => setTimeout(next, 10));
    return performance.now() - from;
  });
  expect(moving).toBeLessThan(1000);
});
