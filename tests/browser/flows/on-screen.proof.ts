import { expect, test } from "../../../src/proof";

test("a check is of something on screen", async ({ page, proof }) => {
  await page.goto("/");
  await proof.check("The total is under the fold", expect(page.locator("#total")).toHaveText("Total"));
  await proof.check("The page was brought to it", expect(page.locator("#total")).toBeInViewport());
});
