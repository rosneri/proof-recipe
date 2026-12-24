import { expect, test } from "../../../src/proof";

/** Ada stays signed in, and the app behaves as it does without the tool, whatever a proof saves. */
test("a failing check does not sign her out", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.step("Open her page");
  await ada.goto("/");
  await expect(proof.check("The plan is Pro", expect(ada.locator("#plan")).toHaveText("Pro", { timeout: 200 }))).rejects.toThrow();
  await proof.snapshot("Her page");
  await proof.step("Load it again");
  await ada.reload();
  await proof.check("She is still signed in", expect(ada.locator("h1")).toHaveText("Hello Ada"));
});
