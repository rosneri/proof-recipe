import { expect, test, variations } from "../../../src/index.js";

/** The same proof on two versions of an app. The version after has a step more, and a check less. */
const isNew: boolean = process.env.APP === "new";

test("a member changes their name", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await ada.goto("/");
  if (isNew) await proof.check("The page is there", expect(ada).toHaveURL(/\/$/));
  await proof.step("Open the profile");
  await proof.check("The profile shows", expect(ada.getByRole("heading")).toHaveText("Profile"));
  await proof.step("Save another name");
  await ada.getByRole("button").click();
  if (!isNew) await proof.check("It says it is saved", expect(ada.locator("#said")).toHaveText("Saved"));
  await proof.check("The header has the new name", expect(ada.locator("#who")).toHaveText("Ada L.", { timeout: 500 }));
  if (isNew) await proof.step("Come back later");
  await proof.check("The name is still there", expect(ada.locator("#who")).toHaveText("Ada L."));
});

variations("a guest is greeted", { morning: { word: "Good morning" }, evening: { word: "Good evening" } }, async ({ page, proof, variant }) => {
  await proof.step("Open the page");
  await page.goto(`/greet?word=${variant.word}`);
  await proof.check("The greeting shows", expect(page.locator("p")).toHaveText(variant.word));
});

if (isNew) {
  test("something that was not there before", async ({ page, proof }) => {
    await page.goto("/");
    await proof.check("It opens", expect(page.getByRole("heading")).toBeVisible());
  });
}
