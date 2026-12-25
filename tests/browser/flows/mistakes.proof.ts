import { expect, test } from "../../../src/proof";

test("a fine one", async ({ actors, proof }) => {
  const page = await actors.open("visitor");
  await proof.step("Open the shop");
  await page.goto("/");
  await proof.snapshot("The shop");
  await proof.check("It opens", expect(page.locator("h1")).toHaveText("Shop"));
});

if (process.env.MISSPELL) {
  test("a severity", async ({ actors, proof }) => {
    const page = await actors.open("visitor");
    await page.goto("/");
    await proof.check("It opens", expect(page.locator("h1")).toHaveText("Shop"), { severity: "high" as "major" });
  });

  test("a person", async ({ actors, proof }) => {
    await proof.step("Open the shop");
    await actors.open("memebr");
  });

  test("an actor", async ({ actors, proof }) => {
    const page = await actors.open("visitor");
    await page.goto("/");
    await proof.step("Look around", { actor: "visiotr" });
  });
}
