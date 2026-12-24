import { expect, test } from "../../src/proof";
import { fillSignIn, people, startHarbor } from "./harbor";

/**
 * Sign-in as a crew member sees it: a wrong password first, then the right one, through two
 * redirects to the account page. Covers held steps, hints, check severities, a server call read
 * with `track`, one noted for a system the lane can't read, a snapshot and the page map's redirects.
 */
const description = "Ada gets a password wrong once, then signs in and reads her profile.";

test("ada signs in and lands on her account", { annotation: { type: "description", description } }, async ({ actors, proof }) => {
  const harbor = await startHarbor();
  try {
    const ada = await actors.open("ada");

    await proof.step("Open her account while signed out");
    await ada.goto(`${harbor.origin}/account`);
    await proof.check("She is sent to the sign-in page", expect(ada.getByRole("heading", { name: "Sign in to Harbor" })).toBeVisible(), { severity: "critical" });

    await proof.hint("A wrong password must not sign her in, and must say so");
    await proof.step("Try a wrong password");
    await fillSignIn(ada, { email: people.ada.email, password: "not-her-password" });
    await proof.check("Harbor says the details do not match", expect(ada.getByRole("alert")).toHaveText("That email and password do not match"), { severity: "major" });

    await proof.step("Sign in with the right password");
    await proof.track("sign_in", () => fillSignIn(ada, people.ada), { effect: "write", detail: { email: people.ada.email } });
    await proof.check("She lands on her profile", expect(ada.getByRole("heading", { name: "Profile" })).toBeVisible(), { severity: "critical" });
    await proof.check("The header greets her by name", expect(ada.locator("#who")).toHaveText("Ada"), { severity: "minor" });
    proof.note("new_sign_in_email_sent", { to: "ada@harbor.test", template: "new-device" }, "write");

    await proof.step("Read her profile back");
    await proof.track("read_profile", () => ada.getByLabel("Display name").inputValue(), {
      effect: "read",
      result: (name) => ({ name }),
    });
    await proof.snapshot("The account page after signing in, as HTML (the avatar canvas comes back as a photo)");
    await ada.reload();
    await proof.check("Saving the page did not open its Sign out link", expect(ada.locator("#who")).toHaveText("Ada"));
  } finally {
    await harbor.close();
  }
});
