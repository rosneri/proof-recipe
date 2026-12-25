import { expect, test } from "../../src/proof";
import { fillSignIn, people, startHarbor } from "./harbor";

/**
 * What Harbor can't do yet, said honestly: a known failure and a skipped proof stand in the player
 * with their reasons, count as neither proved nor failed, and don't fail the command. Also covers a
 * step with its work inside, a check made of several assertions, and the "not covered" list.
 */
test("a half-typed name survives a reload", async ({ actors, proof }) => {
  test.fail(true, "Harbor keeps no drafts yet");
  const harbor = await startHarbor();
  try {
    const ada = await actors.open("ada");
    proof.notCovered("Drafts kept between two devices");

    await proof.step("Sign in and type half a name", async () => {
      await ada.goto(`${harbor.origin}/sign-in`);
      await fillSignIn(ada, people.ada);
      await ada.getByLabel("Display name").fill("Ada Lov");
    });
    await proof.check("The form is ready, with the name typed", async () => {
      await expect(ada.getByRole("heading", { name: "Profile" })).toBeVisible();
      expect(await ada.getByLabel("Display name").inputValue()).toBe("Ada Lov");
    }, { severity: "major" });

    await proof.step("Reload the page", () => ada.reload());
    await proof.check("The half-typed name is still there", expect(ada.getByLabel("Display name")).toHaveValue("Ada Lov", { timeout: 1_000 }), { severity: "minor" });
  } finally {
    await harbor.close();
  }
});

test("a member pays the yearly dues", async ({ proof }) => {
  test.skip(true, "Harbor has no payments yet");
  await proof.step("Never reached");
});
