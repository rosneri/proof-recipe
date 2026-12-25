import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { capturePage } from "../../src/capture";
import { rememberLoaded, type Loaded } from "../../src/loaded";
import { html, pixel, send, startSite, type Site } from "./site";

/** Saving a page takes what the page shows, from what the browser already has, and leaves the app alone. */

let site: Site;
let other: Site;
let body = "";
let frameBody = "";
let styles = "";

test.beforeEach(async () => {
  other = await startSite((_request, response, path) => {
    if (path === "/theme.css") return send(response, "text/css", `@import "deep.css"; .theme{background:url(img/bg.png)}`, { "cache-control": "no-store" });
    if (path === "/deep.css") return send(response, "text/css", ".deep{color:rgb(1, 2, 3)}");
    if (path.split("?")[0]!.endsWith(".png")) return send(response, "image/png", pixel, { "cache-control": "no-store" });
    html(response, frameBody);
  });
  site = await startSite((_request, response, path) => {
    if (path === "/app.css") return send(response, "text/css", styles);
    if (path.startsWith("/icons.svg")) return send(response, "image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg"><symbol id="a" viewBox="0 0 9 9"><rect width="9" height="9" fill="red"/></symbol></svg>`);
    if (path.split("?")[0]!.endsWith(".png")) return send(response, "image/png", pixel, { "cache-control": "no-store" });
    if (path === "/invoice.pdf") return send(response, "application/pdf", "PDF-NOT-ON-SCREEN");
    if (path === "/me.json") return send(response, "application/json", `{"ssn":"SSN-NOT-ON-SCREEN"}`);
    if (path !== "/") return html(response, "bye");
    html(response, body);
  });
  body = frameBody = styles = "";
});

test.afterEach(async () => {
  await site.close();
  await other.close();
});

interface Kept {
  html: string;
  missing: string[];
  /** What both servers were asked while the page was being saved. */
  asked: string[];
}

async function save(context: BrowserContext, mask: string[] = []): Promise<Kept & { page: Page }> {
  const loaded: Loaded = rememberLoaded(context);
  const page: Page = await context.newPage();
  await page.goto(site.origin, { waitUntil: "networkidle" });
  const before = [site.asked.length, other.asked.length] as const;
  const looks: string = await page.content();
  const missing: string[] = [];
  const saved: string = await capturePage(page, { loaded, missing, mask });
  await page.waitForTimeout(200);
  expect(await page.content(), "the page itself is unchanged").toBe(looks);
  const asked: string[] = [...site.asked.slice(before[0]), ...other.asked.slice(before[1])].map((each) => each.path);
  return { html: saved, missing, asked, page };
}

/** Opens a saved page the way "Open" does, on a site that notices anything it asks for. */
async function opened(context: BrowserContext, saved: string): Promise<{ page: Page; asked: string[] }> {
  const asked: string[] = [];
  const page: Page = await context.newPage();
  page.on("request", (request) => {
    if (/^https?:/.test(request.url()) && request.url() !== "http://saved.test/") asked.push(request.url());
  });
  await page.route("http://saved.test/", (route) => route.fulfill({ contentType: "text/html", body: saved }));
  await page.goto("http://saved.test/");
  return { page, asked };
}

test("saving opens no link, packs no file behind one, and sends no request at all", async ({ context }) => {
  body = `<link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="${other.origin}/theme.css"><link rel="manifest" href="/m.json">
    <a href="/logout">Sign out</a> <a href="/unsubscribe?u=1">Stop</a> <a href="/invoice.pdf">Invoice</a> <a href="/me.json">My data</a>
    <img src="/face.png?size=2" width="20" height="20"><p class="theme deep">Hello</p>`;
  styles = `a{color:green} p{background:url(/bg.png)} .nobody{background:url(/never.png)}`;
  const kept = await save(context);
  expect(kept.asked).toEqual([]);
  expect(kept.missing).toEqual([]);
  expect(kept.html).not.toContain("NOT-ON-SCREEN");
  for (const address of ["logout", "unsubscribe", "invoice", "never.png", site.origin, other.origin]) expect(kept.html).not.toContain(address);
  const { page, asked } = await opened(context, kept.html);
  expect(await page.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
  expect(await page.locator("p").evaluate((p) => getComputedStyle(p).color)).toBe("rgb(1, 2, 3)");
  expect(await page.locator("p").evaluate((p) => getComputedStyle(p).backgroundImage)).toContain("data:image/png");
  expect(asked).toEqual([]);
});

test("a saved page is a still: links and forms do nothing, no script runs", async ({ context }) => {
  body = `<a href="/logout" target="_blank" ping="/ping">Sign out</a><form action="/delete" method="post"><input id="why"><button formaction="/drop">Delete</button></form>
    <style>p{color:red}</style><p onclick="document.title+='CLICK'">x</p>
    <script>document.styleSheets[0].insertRule('p::after{content:"<' + '/style><' + 'script>document.title+=\\"RUN\\"<' + '/script>"}')</script>
    <img src="/none" onerror="document.title+='ERR'">`;
  const kept = await save(context);
  const { page, asked } = await opened(context, kept.html);
  await page.locator("a").click();
  await page.locator("button").click();
  await page.locator("#why").press("Enter");
  await page.locator("p").click({ timeout: 3_000 });
  await page.waitForTimeout(200);
  expect(asked).toEqual([]);
  expect(await page.title(), "nothing added to the title it was saved with").toBe(await kept.page.title());
  expect(await page.locator("a").evaluate((a) => getComputedStyle(a).textDecorationLine)).toBe("underline");
});

test("what is not on screen is left out", async ({ context }) => {
  body = `<meta name="csrf-token" content="SECRET-meta"><!-- SECRET-comment --><input type="hidden" value="SECRET-hidden">
    <div style="display:none">SECRET-none</div><div style="visibility:hidden">SECRET-invisible</div><div style="opacity:0">SECRET-clear</div>
    <span style="position:absolute;width:1px;height:1px;overflow:hidden">SECRET-clipped</span>
    <p data-user="SECRET-data" title="SECRET-title" aria-label="SECRET-aria">Shown</p><template>SECRET-template</template>
    <select><option value="SECRET-value">Ada</option><option>SECRET-option</option></select>
    <details><summary>More</summary>SECRET-closed</details><input type="password" value="SECRET-password">
    <form action="/x?token=SECRET-action"></form><script>window.x = "SECRET-script"</script>
    <button data-state="on">Go</button><div style="height:3000px"></div><p>Below the fold</p>
    <style>[data-state=on]{color:rgb(9, 9, 9)}</style>`;
  const kept = await save(context);
  expect(kept.html.match(/SECRET-\w+/g)).toBeNull();
  for (const text of ["Shown", "Ada", "More", "Below the fold"]) expect(kept.html).toContain(text);
  const { page } = await opened(context, kept.html);
  expect(await page.locator("button").evaluate((b) => getComputedStyle(b).color)).toBe("rgb(9, 9, 9)");
});

test("text is kept exactly, also in a frame from another site", async ({ context }) => {
  frameBody = `<p>US$'s $& $$10 $\`</p><input pattern="^[0-9]{16}$" value="4242"><img src="/seal.png" width="9">`;
  body = `<p>Before $& $$5</p><iframe src="${other.origin}/pay"></iframe><p>After</p>`;
  const kept = await save(context);
  expect(kept.asked).toEqual([]);
  const { page } = await opened(context, kept.html);
  expect(await page.locator("body").innerText()).toContain("Before $& $$5");
  const frame = page.frameLocator("iframe");
  await expect(frame.locator("p")).toHaveText("US$'s $& $$10 $`");
  await expect(frame.locator("input")).toHaveValue("4242");
  expect(await frame.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
});

test("what the browser cannot give back is named, not asked for again", async ({ context }) => {
  body = `<img src="/face.png?token=abc" width="20" height="20"><div style="height:3000px"></div><canvas id="far" width="40" height="40"></canvas>
    <script>const gl = far.getContext("webgl"); gl.clearColor(1,0,0,1); gl.clear(gl.COLOR_BUFFER_BIT);</script>`;
  const page = await context.newPage();
  await page.goto(site.origin, { waitUntil: "networkidle" });
  const before: number = site.asked.length;
  const missing: string[] = [];
  const saved: string = await capturePage(page, { missing });
  expect(site.asked.length).toBe(before);
  expect(missing).toEqual(["a picture of the canvas, which was not in the window", "a picture or font (face.png)"]);
  expect(saved).not.toContain("token=abc");
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("a canvas, a blob picture and an icon from another file are kept as pictures", async ({ context }) => {
  body = `<canvas id="gl" width="40" height="40"></canvas><canvas id="flat" width="40" height="40"></canvas><img id="made">
    <svg width="18" height="18"><use href="/icons.svg#a"></use></svg>
    <script>
      const c = gl.getContext("webgl"); c.clearColor(1,0,0,1); c.clear(c.COLOR_BUFFER_BIT);
      const f = flat.getContext("2d"); f.fillRect(0,0,20,20);
      flat.toBlob((blob) => { made.src = URL.createObjectURL(blob); });
    </script>`;
  const kept = await save(context);
  expect(kept.missing).toEqual([]);
  const { page } = await opened(context, kept.html);
  const sizes = await page.locator("img").evaluateAll((all) => all.map((img) => (img as HTMLImageElement).naturalWidth > 1));
  expect(sizes).toEqual([true, true, true, true]);
});
