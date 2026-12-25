import assert from "node:assert";
import { expect as playwrights } from "@playwright/test";
import { expect, test } from "../../../src/proof";
import { pollsForever, refundIsOffered } from "./page-object";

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

test("proved: a wait or an assertion that was over before the check", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const moved = ada.waitForURL("**/saved");
  const word = expect(ada.locator("body")).toContainText("Saved");
  const both = Promise.all([ada.waitForURL("**/saved"), expect(ada.locator("h1")).toBeVisible()]);
  await ada.locator("#go").click();
  await ada.waitForTimeout(400);
  await proof.check("She lands on the saved page", moved);
  await proof.check("The word is there", word);
  await proof.check("Both, in a function", async () => {
    await moved;
    await word;
  });
  await both;
});

test("proved: a check inside a retried function", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await expect(async () => {
    await proof.check("The heading greets her", expect(ada.locator("h1")).toHaveText("Hello Ada"));
  }).toPass();
});

test("proved: a check tried again by hand until it held", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await ada.locator("#go").click();
  for (let tries = 0; tries < 20; tries += 1) {
    try {
      await proof.check("The word is there", expect(ada.locator("body")).toContainText("Saved", { timeout: 30 }));
      break;
    } catch {}
  }
});

test("failed: a click, while a wait begun before it ends", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const answer = ada.waitForURL("**/saved");
  await proof.check("It is saved", ada.locator("#go").click());
  await answer;
});

test("failed: a click begun before the check, while a wait is running", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const answer = ada.waitForURL("**/saved");
  const press = ada.locator("#go").click({ delay: 150 });
  await proof.check("It is saved", press);
  await answer;
});

test("failed: an element compared itself", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The refund button shows", () => expect(ada.getByRole("button", { name: "Refund" })).toBeTruthy());
});

test("failed: a promise compared itself", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The refund button shows", expect(ada.getByRole("button", { name: "Refund" }).isVisible()).toBeTruthy());
});

test("failed: a value that is wrong", async ({ proof }) => {
  await proof.check("The total is 42", expect(41).toBe(42));
});

test("failed: a value that is wrong, caught", async ({ proof }) => {
  await proof.check("One is one", expect(1).toBe(1));
  try {
    await proof.check("The total is 42", expect(41).toBe(42));
  } catch {}
});

test("failed: a value that is wrong in Playwright's own expect, caught", async ({ proof }) => {
  await proof.check("One is one", expect(1).toBe(1));
  try {
    await proof.check("The total is 42", playwrights(41).toBe(42));
  } catch {}
});

test("failed: the same words about another person's page", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const grace = await actors.open("grace");
  await grace.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: "<h1>Hello Grace</h1>" }));
  await grace.goto("http://ada.test/");
  await proof.check("The heading greets her", expect(ada.locator("h1")).toHaveText("Hello Grace", { timeout: 100 })).catch(() => undefined);
  await proof.check("The heading greets her", expect(grace.locator("h1")).toHaveText("Hello Grace"));
});

test("known: a value that is wrong", async ({ proof }) => {
  test.fail(true, "Totals are not added up yet");
  await proof.check("The total is 42", expect(41).toBe(42));
});

test("proved: a page the flow opened by itself", async ({ actors, browser, proof }) => {
  await actors.open("ada");
  const other = await (await browser.newContext()).newPage();
  await other.setContent("<h1>Help</h1>");
  await proof.check("Help is there", expect(other.locator("h1")).toHaveText("Help"));
  await other.context().close();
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

test("failed: a caught check, and later another one with the same words", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  for (const id of ["#wish", "#plan"]) await proof.check("It says something", expect(ada.locator(id)).toHaveText(/\w/, { timeout: 100 })).catch(() => undefined);
});

test("proved: a check that is tried again, with its step", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await expect(async () => {
    await proof.step("Reload until it is there");
    await ada.evaluate(() => document.getElementById("plan")!.append("!"));
    await proof.check("The plan is marked twice", expect(ada.locator("#plan")).toHaveText("Free!!", { timeout: 50 }));
  }).toPass();
});

test("failed: a page object that compares a promise with Playwright's own expect", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("A refund is offered", () => refundIsOffered(ada));
});

test("failed: nobody waits for a helper with a check", async ({ proof }) => {
  await proof.check("Two is two", expect(2).toBe(2));
  void pollsForever(proof);
});

test("proved: the one after it", async ({ proof }) => {
  await proof.check("Three is three", expect(3).toBe(3));
});

test("failed: things in another order", async ({ proof }) => {
  await proof.check("They are sorted", expect([8, 12, 9]).toEqual([8, 9, 12]));
});

test("failed: a property that is another one", async ({ proof }) => {
  await proof.check("It is paid", expect({ status: "open" }).toHaveProperty("status", "paid"));
});

test("failed: something that never goes away", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.check("The plan is gone", ada.locator("#plan").waitFor({ state: "hidden", timeout: 100 }));
});
