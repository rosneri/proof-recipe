import { expect, test } from "../../../src/proof";

/** Pages that show the time in every frame, so a test can read when a picture was really taken. */

test("the evidence is of its moment", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  const grace = await actors.open("grace");
  await ada.goto("/clock/1");
  await grace.goto("/clock/2");
  await proof.step("Wait for the change");
  for (const [name, page] of [["ada", ada], ["grace", grace], ["ada again", ada]] as const) {
    await page.getByRole("button").click();
    // The state holds for a moment, then it is gone.
    await proof.check(`It is ready for ${name}`, expect(page.locator("#state")).toHaveText("ready"));
  }
  const opening = ada.waitForEvent("popup");
  await ada.getByRole("link").click();
  const popup = await opening;
  await proof.check("The popup is up", expect(popup.locator("#state")).toBeVisible());
});
