import { expect, test } from "../../../src/proof";
import { test as plain } from "@playwright/test";
import { greets } from "./page-object";

/** Every way a proof can end. Each test's name says how. */

test("proved", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.step("Open her page");
  await ada.goto("/");
  proof.notCovered("Paying by card", "The email she gets");
  await proof.check("The heading greets her", expect(ada.locator("h1")).toHaveText("Hello Ada"));
});

test("proved on the 2nd try", async ({ actors, proof }, testInfo) => {
  const ada = await actors.open("ada");
  await proof.step("Open her page");
  await ada.goto("/");
  await proof.check("It is ready", () => expect(testInfo.retry).toBe(1));
});

test("skipped with a reason", async ({ proof }) => {
  test.skip(true, "Refunds are switched off here");
  await proof.step("Never said");
});

test.fixme("skipped as not working yet", async ({ proof }) => {
  await proof.step("Never said");
});

test("known", async ({ actors, proof }) => {
  test.fail();
  const ada = await actors.open("ada");
  await ada.goto("/");
  await proof.check("The plan is Pro", expect(ada.locator("#plan")).toHaveText("Pro", { timeout: 100 }));
});

test("failed: known, but it broke outside a check", async ({ actors, proof }) => {
  test.fail();
  const ada = await actors.open("ada");
  await ada.goto("/");
  await proof.step("Press what isn't there");
  await ada.getByRole("button", { name: "Refund" }).click({ timeout: 200 });
});

test("failed: known, but it held", async ({ actors, proof }) => {
  test.fail();
  const ada = await actors.open("ada");
  await ada.goto("/");
  await proof.check("The heading greets her", expect(ada.locator("h1")).toBeVisible());
});

test("failed: a button that never comes", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.step("Open her page");
  await ada.goto("/broken");
  await proof.check("The heading greets her", expect(ada.locator("h1")).toBeVisible());
  await proof.step("Ask for a refund");
  await ada.getByRole("button", { name: "Refund" }).click();
});

test("failed: something thrown", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.step("Open her page");
  await ada.goto("/");
  throw new Error("the order has no lines");
});

test("failed: the page crashes", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.step("Open her page");
  await ada.goto("/");
  await proof.check("The heading greets her", expect(ada.locator("h1")).toBeVisible());
  await proof.step("Crash");
  await ada.goto("chrome://crash").catch(() => undefined);
  await ada.locator("h1").click();
});

test("failed: out of time", async ({ actors, proof }) => {
  test.setTimeout(1500);
  const ada = await actors.open("ada");
  await proof.step("Open her page");
  await ada.goto("/");
  await ada.getByRole("button", { name: "Refund" }).click();
});

test("failed: the worker dies", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await ada.goto("/");
  await proof.step("Die");
  process.exit(3);
});

test.describe.serial("in order", () => {
  test("failed: the first", async ({ proof }) => {
    await proof.check("One is two", () => expect(1).toBe(2));
  });
  test("unrun: the second", async ({ proof }) => {
    await proof.check("Two is two", () => expect(2).toBe(2));
  });
});

test.describe("whose hook breaks", () => {
  test.beforeAll(() => {
    throw new Error("the shop could not be filled");
  });
  test("failed: its body is written elsewhere", greets);
  test("unrun: and so is this one's", greets);
});

test("only a page, so this is no proof", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toBeVisible();
});

plain("a test without the tool that fails", () => {
  expect(1).toBe(2);
});
