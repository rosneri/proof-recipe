import { expect, test } from "../../../src/proof";
import { carriedSecrets as secret } from "../secrets";

/** Playwright takes a list whose second entry is an object for a value and its options. */

test.describe("in a group", () => {
  test.use({ mask: [{ selector: ".code", name: "code" }, { value: secret.key, name: "key" }] });
  test("first in the list", async ({ page, proof }) => {
    await page.goto("/account");
    await proof.check("The account shows", expect(page.locator("h1")).toHaveText("Account"));
  });
});

const signedOut = test.extend({ mask: [{ selector: ".code", name: "code" }, { value: secret.key, name: "key" }] });
signedOut("one of a file", async ({ page, proof }) => {
  await page.goto("/account");
  await proof.check("The account shows", expect(page.locator("h1")).toHaveText("Account"));
});

test("one of the config", async ({ page, proof }) => {
  await page.goto("/account");
  await proof.check("The account shows", expect(page.locator("h1")).toHaveText("Account"));
});
