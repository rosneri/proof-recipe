import { expect, test } from "../../../src/proof";

/** A page without any violet of its own: whatever violet its recording has marks what was clicked. */

test("what is clicked shows", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await ada.goto("/");
  await proof.step("Save it");
  await ada.getByRole("button", { name: "Save" }).click();
  await ada.getByLabel("Name").fill("Ada Lovelace");
  await proof.check("It is saved", expect(ada.getByRole("status")).toHaveText("saved"));
  await ada.getByRole("link").click();
  await proof.check("The next page shows", expect(ada.getByRole("heading")).toHaveText("Next"));
});
