import { expect, test } from "../../../src/proof";

test("a page that prints the session", async ({ page, proof }) => {
  await page.goto("/leak");
  await proof.check("It says hello", expect(page.locator("h1")).toHaveText("Hello"));
  await proof.snapshot("The page");
});
