import { expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { tagRequests, type Tagging } from "../../src/tag";
import { html, send, startSite, type Site } from "./site";

/** Tagging adds one header to the app's own requests. Everything else happens as in a browser without it. */

let app: Site;
let api: Site;
let openApi = false;

test.beforeEach(async () => {
  openApi = false;
  api = await startSite((request, response, path) => {
    const allow = { "access-control-allow-origin": "*" };
    if (request.method === "OPTIONS") {
      if (!openApi) return void response.writeHead(404).end();
      return void response.writeHead(204, { ...allow, "access-control-allow-headers": "x-app, traceparent", "access-control-allow-methods": "PUT, GET" }).end();
    }
    if (path === "/embeds") return html(response, `<script>fetch("${app.origin}/from-another-site").catch(() => {})</script>`);
    send(response, "application/json", "{}", allow);
  });
  app = await startSite((_request, response, path) => {
    if (path === "/download") return void response.writeHead(302, { location: `${api.origin}/stored` }).end();
    if (path === "/lib.js") return send(response, "text/javascript", "1", { "cache-control": "max-age=600" });
    html(response, `<script src="/lib.js"></script><iframe src="${api.origin}/embeds"></iframe><button onclick="window.open('/popup')">Open</button>`);
  });
});

test.afterEach(async () => {
  await app.close();
  await api.close();
});

async function tagging(browser: Browser, also: string[] = []): Promise<Tagging> {
  return tagRequests(browser, { origin: app.origin, also, traceparent: () => "00-1-2-01" });
}

async function save(context: BrowserContext): Promise<string> {
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(app.origin, { waitUntil: "networkidle" });
  return page.evaluate(
    (url) => fetch(`${url}/save`, { method: "PUT", headers: { "x-app": "1" } }).then(() => "saved", () => "could not save"),
    api.origin,
  );
}

const tagged = (site: Site): string[] => site.asked.filter((each) => each.headers.traceparent).map((each) => each.path);

test("the app's own requests are tagged, a popup's first one too, and nobody else's", async ({ browser }) => {
  const on = await tagging(browser);
  const context = await browser.newContext();
  await save(context);
  const page = context.pages()[0]!;
  const [popup] = await Promise.all([context.waitForEvent("page"), page.click("button")]);
  await popup.waitForLoadState("networkidle");
  await on.stop();
  expect(tagged(app)).toContain("/");
  expect(tagged(app)).toContain("/popup");
  expect(tagged(app)).not.toContain("/from-another-site");
  expect(tagged(api)).toEqual([]);
  await context.close();
});

test("a save the browser blocks stays blocked", async ({ browser }) => {
  const on = await tagging(browser);
  const context = await browser.newContext();
  expect(await save(context)).toBe("could not save");
  await on.stop();
  await context.close();
});

test("a redirect to another site carries neither the tag nor the sign-in token", async ({ browser }) => {
  const on = await tagging(browser);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(app.origin);
  await page.evaluate(() => fetch("/download", { headers: { authorization: "Bearer secret" } }).then((r) => r.text()));
  await on.stop();
  const stored = api.asked.find((each) => each.path === "/stored");
  expect(stored).toBeDefined();
  expect(stored?.headers.authorization).toBeUndefined();
  expect(stored?.headers.traceparent).toBeUndefined();
  expect(app.asked.find((each) => each.path === "/download")?.headers).toMatchObject({ authorization: "Bearer secret", traceparent: "00-1-2-01" });
  await context.close();
});

test("the browser's cache works as usual", async ({ browser }) => {
  const on = await tagging(browser);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${app.origin}/?1`, { waitUntil: "networkidle" });
  await page.goto(`${app.origin}/?2`, { waitUntil: "networkidle" });
  await on.stop();
  expect(app.asked.filter((each) => each.path === "/lib.js")).toHaveLength(1);
  await context.close();
});

test("another listed address is tagged when it accepts the header", async ({ browser }) => {
  openApi = true;
  const on = await tagging(browser, [api.origin]);
  const context = await browser.newContext();
  expect(await save(context)).toBe("saved");
  await on.stop();
  expect(tagged(api)).toContain("/save");
  expect([...on.refused]).toEqual([]);
  await context.close();
});

test("another listed address that does not is left alone, and named", async ({ browser }) => {
  const on = await tagging(browser, [api.origin]);
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(app.origin);
  expect(await page.evaluate((url) => fetch(`${url}/read`).then(() => "read", () => "blocked"), api.origin)).toBe("read");
  await on.stop();
  expect(tagged(api)).not.toContain("/read");
  expect([...on.refused.keys()]).toEqual([api.origin]);
  await context.close();
});

test("nothing is tagged after it stops", async ({ browser }) => {
  const on = await tagging(browser);
  await on.stop();
  const context = await browser.newContext();
  await (await context.newPage()).goto(app.origin);
  expect(tagged(app)).toEqual([]);
  await context.close();
});
