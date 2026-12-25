import type { Page } from "@playwright/test";
import { expect, test } from "../../../src/proof";

/** Two people and a popup: every check must show the page it looked at. */

test("each check shows its own page", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const grace = await actors.open("grace");
  await ada.goto("/ada");
  await grace.goto("/grace");
  await proof.hint("Both are signed in");
  await proof.step("Ada saves", { actor: "ada" });
  await ada.getByRole("button", { name: "Save" }).click();
  await proof.check("Ada sees it saved", expect(ada.locator("#state")).toHaveText("saved"));
  await proof.check("Grace sees it too", expect(grace.locator("h1")).toHaveText("Grace"));
  await proof.check("Both have a title", async () => {
    await expect(ada.locator("h1")).toBeVisible();
    await expect(grace.locator("h1")).toBeVisible();
  });
  await proof.step("Ada opens the receipt");
  const opening = ada.waitForEvent("popup");
  await ada.getByRole("link", { name: "Receipt" }).click();
  const receipt = await opening;
  await proof.check("The receipt has the total", expect(receipt.locator("#total")).toHaveText("12"));
  await receipt.close();
  await proof.check("Three is three", expect(3).toBe(3));
});

test("a page of its own, through Playwright's own fixture", async ({ page, proof }) => {
  await proof.step("Open it");
  await page.goto("/ada");
  await proof.check("Her name is there", expect(page.locator("h1")).toHaveText("Ada"));
});

test("only the server is asked, so there is no page", async ({ request, proof }) => {
  await proof.step("Ask for the total");
  const answer = await request.get("/total");
  await proof.check("It is twelve", expect(await answer.text()).toBe("12"));
});

test("a closed context keeps its film", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await ada.goto("/ada");
  await proof.check("Her name is there", expect(ada.locator("h1")).toHaveText("Ada"));
  await ada.context().close();
  await proof.check("Two is two", expect(2).toBe(2));
});

test("nobody touches a page that moves by itself", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const grace = await actors.open("grace");
  await grace.goto("/clock");
  await ada.goto("/ada");
  await proof.step("Ada looks around");
  await ada.waitForTimeout(300);
  await proof.hint("She takes her time");
  await ada.waitForTimeout(300);
  await proof.snapshot("Her page");
  await proof.check("Two is two", expect(2).toBe(2));
});

test.describe.serial("a page the group shares", () => {
  let shared: Page;
  test.beforeAll(async ({ browser, baseURL }) => {
    shared = await browser.newPage();
    await shared.goto(`${baseURL}/ada`);
  });
  test.afterAll(() => shared.close());
  test("its page is not filmed", async ({ proof }) => {
    await proof.check("Her name is there", expect(shared.locator("h1")).toHaveText("Ada"));
  });
});
