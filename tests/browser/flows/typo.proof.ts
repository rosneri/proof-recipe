import { expect, test } from "../../../src/proof";

test.use({ maks: ["h1"] } as never);

test("is not covered", async ({ page, proof }) => {
  await page.goto("/key");
  await proof.check("It shows", expect(page.locator("h1")).toHaveText("Settings"));
});
