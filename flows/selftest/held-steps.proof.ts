import { expect, test } from "../../src/proof";

const page = `<!DOCTYPE html><html lang="en"><body style="font:24px system-ui;padding:40px">
<h1>Steps</h1><p id="count">0</p>
<button onclick="count.textContent = Number(count.textContent) + 1">Add one</button>
<canvas id="drawn" width="120" height="40"></canvas>
<iframe srcdoc="<p style='font:16px system-ui'>Inside a frame</p>" width="240" height="60"></iframe>
<script>const c = drawn.getContext("webgl"); c.clearColor(0.2, 0.6, 0.3, 1); c.clear(c.COLOR_BUFFER_BIT);</script>
</body></html>`;

test("the recorder holds each step and the player can seek to it", async ({ actors, proof }) => {
  const visitor = await actors.open("visitor");

  await proof.step("Show a page of its own");
  await visitor.setContent(page);
  await proof.check("The heading shows", expect(visitor.getByRole("heading", { name: "Steps" })).toBeVisible());

  await proof.hint("Each change stays on screen at least half a second");
  await proof.step("Press the button");
  await visitor.getByRole("button", { name: "Add one" }).click();
  await proof.check("The count is one", expect(visitor.locator("#count")).toHaveText("1"));
  await proof.track("read_count", () => visitor.locator("#count").textContent(), {
    effect: "read",
    result: (count) => ({ count: count ?? "" }),
  });

  await proof.snapshot("The page with one, as HTML (the WebGL canvas comes back as a photo)");

  await proof.step("Press it again");
  await visitor.getByRole("button", { name: "Add one" }).click();
  await proof.check("The count is two", expect(visitor.locator("#count")).toHaveText("2"));
  proof.note("count_reported", { to: "a system the lane can't read", count: "2" }, "write");
});
