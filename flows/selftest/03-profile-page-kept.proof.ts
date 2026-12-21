import { expect, test } from "../../src/proof";
import { fillSignIn, people, startHarbor } from "./harbor";

/**
 * Evidence: the profile page is kept as HTML at every check, with its typed values, open details,
 * frame, shadow root and WebGL avatar. The recovery code and the password are never stored.
 */
test.use({ htmlMoments: "checks", htmlMask: ["[data-secret]"] });

test("the profile page is kept as HTML, fields and all, without its secrets", async ({ actors, proof }) => {
  const harbor = await startHarbor();
  try {
    const ada = await actors.open("ada");

    await proof.step("Sign in and open the profile");
    await ada.goto(`${harbor.origin}/sign-in`);
    await fillSignIn(ada, people.ada);
    await proof.check("The profile form shows", expect(ada.getByRole("heading", { name: "Profile" })).toBeVisible());

    await proof.step("Fill in the form");
    await ada.getByLabel("Display name").fill("Ada Lovelace");
    await ada.getByLabel("Confirm password").fill(people.ada.password);
    await ada.getByLabel("Email me about new crew").check();
    await ada.locator("#advanced summary").click();
    await proof.check("The name is typed", expect(ada.getByLabel("Display name")).toHaveValue("Ada Lovelace"));
    await proof.check("The advanced details are open", expect(ada.locator("#advanced")).toHaveJSProperty("open", true));

    await proof.hint("The recovery code and the password are blanked in the capture, not stored");
    await proof.snapshot("The filled profile, as HTML");
  } finally {
    await harbor.close();
  }
});
