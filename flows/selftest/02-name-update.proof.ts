import { expect, variations } from "../../src/proof";
import { fillSignIn, people, startHarbor } from "./harbor";

/**
 * One claim, three variations: what happens to the name a member types. The variations share their
 * first step and fork where the name is chosen, so the player offers tabs and a side-by-side view.
 */
variations(
  "a member changes their display name",
  {
    short: { description: "A short name is saved as typed", typed: "Ada L.", saved: "Ada L.", accepted: true },
    padded: { description: "Spaces around a name are trimmed", typed: "  Ada Lovelace  ", saved: "Ada Lovelace", accepted: true },
    "too-long": {
      description: "A name over 24 characters is refused",
      typed: "Augusta Ada King, Countess of Lovelace",
      saved: "Ada",
      accepted: false,
    },
  },
  async ({ actors, proof, variant }) => {
    const harbor = await startHarbor();
    try {
      const ada = await actors.open("ada");

      await proof.step("Sign in and open the profile");
      await ada.goto(`${harbor.origin}/sign-in`);
      await fillSignIn(ada, people.ada);
      await proof.check("The profile form shows", expect(ada.getByRole("heading", { name: "Profile" })).toBeVisible(), { severity: "critical" });
      await proof.check("The name starts as Ada", expect(ada.getByLabel("Display name")).toHaveValue("Ada"));

      await proof.step(`Type the name "${variant.typed.trim()}" and save`);
      await ada.getByLabel("Display name").fill(variant.typed);
      await proof.track(
        "save_profile",
        async () => {
          const [response] = await Promise.all([
            ada.waitForResponse((each) => each.url().endsWith("/api/profile")),
            ada.getByRole("button", { name: "Save" }).click(),
          ]);
          return response.status();
        },
        { effect: "write", result: (status) => ({ status: String(status) }) },
      );

      if (variant.accepted) {
        await proof.check("Harbor says it is saved", expect(ada.getByRole("status")).toHaveText("Saved"), { severity: "critical" });
      } else {
        await proof.check("Harbor explains the limit", expect(ada.getByRole("status")).toHaveText("Display names are 1 to 24 characters"), { severity: "critical" });
      }
      await proof.check(
        `The header shows ${variant.saved}`,
        expect(ada.locator("#who")).toHaveText(variant.saved),
        { severity: "minor" },
      );
    } finally {
      await harbor.close();
    }
  },
);
