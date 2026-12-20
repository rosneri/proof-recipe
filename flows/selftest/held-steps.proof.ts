import { createServer, type Server } from "node:http";
import { expect, test } from "../../src/proof";

/** Pages of its own. A real local server, so a redirect is followed: a fulfilled 302 is not, on this Chromium. */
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

async function listen(): Promise<{ origin: string; close: () => Promise<void> }> {
  const server: Server = createServer((request, response) => {
    const path: string = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    // Two hops, so the page map shows a redirect chain.
    if (path === "/go-to-done") {
      response.writeHead(302, { location: "/almost" });
      response.end();
      return;
    }
    if (path === "/almost") {
      response.writeHead(302, { location: "/done" });
      response.end();
      return;
    }
    const body: string | undefined = pages[path];
    if (body === undefined) {
      response.writeHead(404, { "content-type": "text/plain" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!DOCTYPE html><html lang="en"><body style="font:24px system-ui;padding:40px">${body}</body></html>`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The selftest server did not bind a port.");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

test("the recorder holds each step and the player can seek to it", async ({ actors, proof }) => {
  const site = await listen();
  try {
    const visitor = await actors.open("visitor");

    await proof.step("Show a page of its own");
    await visitor.goto(`${site.origin}/steps`);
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
    await proof.step("A second person looks on");
    await watcher.goto(`${site.origin}/watch`);
    await proof.check("They see the page", expect(watcher.getByRole("heading", { name: "Watching" })).toBeVisible());
  } finally {
    await site.close();
  }
});
