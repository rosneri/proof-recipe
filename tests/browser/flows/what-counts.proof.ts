import assert from "node:assert";
import { expect, test } from "../../../src/proof";

/** Every way a check can be written. Each test's name says how it must end. */

const page = `<h1>Hello Ada</h1><p id="plan">Free</p><button id="go" onclick="setTimeout(()=>{history.pushState({},'','/saved');document.body.append('Saved')},80)">Save</button>`;

test.beforeEach(async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.step("Open her page");
  await ada.route("**/*", (route) => (route.request().url().endsWith("/data") ? route.fulfill({ json: { ok: true } }) : route.fulfill({ contentType: "text/html", body: page })));
  await ada.goto("http://ada.test/");
});

test("proved: an assertion", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The heading greets her", expect(ada.locator("h1")).toHaveText("Hello Ada"));
});

test("proved: a function with several assertions", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("Her page is whole", async () => {
    await expect(ada.locator("h1")).toBeVisible();
    expect(await ada.locator("#plan").textContent()).toBe("Free");
  });
});

test("proved: an assertion on a value, two at once, and a helper", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const isFree = async (): Promise<void> => {
    await ada.waitForTimeout(20);
    await expect(ada.locator("#plan")).toHaveText("Free");
  };
  await proof.check("Three is three", expect(3).toBe(3));
  await proof.check("Both show", Promise.all([expect(ada.locator("h1")).toBeVisible(), expect(ada.locator("#plan")).toBeVisible()]));
  await proof.check("The plan is free", isFree());
  await proof.check("It is ready in the end", expect.poll(() => ada.locator("h1").count()).toBe(1));
  let tries = 0;
  await proof.check("It holds after a few tries", expect(() => expect((tries += 1)).toBeGreaterThan(2)).toPass());
});

test("proved: waits for something named, begun before or inside", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const answer = ada.waitForResponse("**/data");
  await ada.evaluate(() => fetch("/data"));
  await ada.waitForTimeout(100);
  await proof.check("The data came back", answer);
  await ada.locator("#go").click();
  await proof.check("The address says saved", ada.waitForURL("**/saved"));
  await proof.check("The word is there", ada.getByText("Saved").waitFor());
});

test("proved: true from a helper or another library", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The heading is there", ada.locator("h1").isVisible());
  await proof.check("Another library agrees", () => {
    assert.equal(1, 1);
    return true;
  });
});

test("proved: a step with its work inside", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const plan = await proof.step("Read the plan", async () => {
    await proof.check("The plan shows", expect(ada.locator("#plan")).toBeVisible());
    return ada.locator("#plan").textContent();
  });
  await proof.check("The step gave it back", () => expect(plan).toBe("Free"));
});

test("failed: only a click", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("It is saved", ada.locator("#go").click());
});

test("failed: a pause, right after an assertion that held", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await expect(ada.locator("h1")).toBeVisible();
  await proof.check("It is saved", ada.waitForTimeout(5));
});

test("failed: a page load", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The page opens", ada.goto("http://ada.test/other"));
});

test("failed: a bare element", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("It is saved", ada.locator("#go") as never);
});

test("failed: nothing at all", async ({ proof }) => {
  await proof.check("It is saved", undefined);
});

test("failed: false", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The plan is Pro", ada.getByText("Pro").isVisible());
});

test("failed: a value nobody compares", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The plan is Pro", ada.locator("#plan").textContent());
});

test("failed: a function that forgets an await", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The plan is Pro", () => {
    void expect(ada.locator("#plan")).toHaveText("Pro", { timeout: 300 }).catch(() => undefined);
  });
});

test("failed: a function that swallows its failure", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The plan is Pro", async () => {
    await expect(ada.locator("#plan")).toHaveText("Pro", { timeout: 100 }).catch(() => undefined);
  });
});

test("failed: a soft assertion, and the flow goes on", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The plan is Pro", expect.soft(ada.locator("#plan")).toHaveText("Pro", { timeout: 100 }));
  await proof.check("The heading still greets her", expect(ada.locator("h1")).toHaveText("Hello Ada"));
});

test("failed: a check without an await", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The heading greets her", expect(ada.locator("h1")).toBeVisible());
  proof.check("The plan is free", expect(ada.locator("#plan")).toHaveText("Free"));
});

test("failed: a step without an await", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  proof.step("Look again");
  await proof.check("The heading greets her", expect(ada.locator("h1")).toBeVisible());
});

test("failed: a caught check", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The plan is Pro", expect(ada.locator("#plan")).toHaveText("Pro", { timeout: 100 })).catch(() => undefined);
  await proof.check("The heading greets her", expect(ada.locator("h1")).toBeVisible());
});

test("unchecked: no checks", async ({ actors }) => {
  await (await actors.open("ada")).locator("#go").click();
});
