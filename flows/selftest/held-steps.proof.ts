import type { Page } from "@playwright/test";
import { expect, test } from "../../src/proof";

/** Pages of its own, served by the browser itself, so the selftest needs no app. */
const site = "https://selftest.invalid";
const pages: Record<string, string> = {
  "/steps": `<h1>Steps</h1><p id="count">0</p>
<button onclick="count.textContent = Number(count.textContent) + 1">Add one</button>
<canvas id="drawn" width="120" height="40"></canvas>
<iframe srcdoc="<p style='font:16px system-ui'>Inside a frame</p>" width="240" height="60"></iframe>
<script>const c = drawn.getContext("webgl"); c.clearColor(0.2, 0.6, 0.3, 1); c.clear(c.COLOR_BUFFER_BIT);</script>
<a href="/go-to-done">Finish</a>`,
  "/done": "<h1>Done</h1>",
  "/watch": "<h1>Watching</h1>",
};

function redirect(to: string) {
  return { status: 302, headers: { location: to }, contentType: "text/html", body: "" };
}

async function serve(page: Page): Promise<void> {
  await page.route(`${site}/**`, async (route) => {
    const path: string = new URL(route.request().url()).pathname;
    // Two hops, so the page map shows a redirect chain. The addresses are absolute: a relative
    // Location in a fulfilled redirect was not followed by newer Chromium builds (Playwright
    // 1.66.0), so the "Done" heading never appeared.
    if (path === "/go-to-done") return route.fulfill(redirect(`${site}/almost`));
    if (path === "/almost") return route.fulfill(redirect(`${site}/done`));
    const body: string | undefined = pages[path];
    if (body === undefined) return route.fulfill({ status: 404, body: "Not found" });
    return route.fulfill({
      contentType: "text/html",
      body: `<!DOCTYPE html><html lang="en"><body style="font:24px system-ui;padding:40px">${body}</body></html>`,
    });
  });
}

test("the recorder holds each step and the player can seek to it", async ({ actors, proof }) => {
  const visitor = await actors.open("visitor");
  await serve(visitor);

  await proof.step("Show a page of its own");
  await visitor.goto(`${site}/steps`);
  await proof.check("The heading shows", expect(visitor.getByRole("heading", { name: "Steps" })).toBeVisible(), { severity: "critical" });

  await proof.hint("Each change stays on screen at least half a second");
  await proof.step("Press the button");
  await visitor.getByRole("button", { name: "Add one" }).click();
  await proof.check("The count is one", expect(visitor.locator("#count")).toHaveText("1"), { severity: "minor" });
  await proof.track("read_count", () => visitor.locator("#count").textContent(), {
    effect: "read",
    result: (count) => ({ count: count ?? "" }),
  });

  await proof.snapshot("The page with one, as HTML (the WebGL canvas comes back as a photo)");

  await proof.step("Press it again");
  await visitor.getByRole("button", { name: "Add one" }).click();
  await proof.check("The count is two", expect(visitor.locator("#count")).toHaveText("2"));
  proof.note("count_reported", { to: "a system the lane can't read", count: "2" }, "write");

  await proof.step("Finish, through a redirect");
  await visitor.getByRole("link", { name: "Finish" }).click();
  await proof.check("The done page shows", expect(visitor.getByRole("heading", { name: "Done" })).toBeVisible());

  const watcher = await actors.open("watcher");
  await serve(watcher);
  await proof.step("A second person looks on");
  await watcher.goto(`${site}/watch`);
  await proof.check("They see the page", expect(watcher.getByRole("heading", { name: "Watching" })).toBeVisible());
});
