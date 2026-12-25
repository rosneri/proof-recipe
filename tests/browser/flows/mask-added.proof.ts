import { expect, test } from "../../../src/index.js";

/** Recorded once without a mask, and then with one, because of what the first recording showed. */
const isMasked: boolean = process.env.MASKED === "1";
test.use({ mask: isMasked ? [{ selector: "#code", name: "recovery code" }] : [] });

test("a member sees their codes", async ({ page, proof }) => {
  await page.goto("/codes");
  await proof.check("The page opens", expect(page.getByRole("heading")).toBeVisible());
  if (!isMasked) await proof.check(`The code ${await page.locator("#code").textContent()} shows`, expect(page.locator("#code")).toBeVisible());
});
