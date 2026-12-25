import { expect, variations } from "../../src/proof";
import { fillSignIn, people, startHarbor } from "./harbor";

/**
 * One claim, four variations: what happens to the name a member types, and the same on a phone. They
 * share their first step and fork where the name is chosen, so the player offers tabs and a
 * side-by-side view.
 */
variations(
  "a member changes their display name",
  {
    short: {
      description: "Ada is signed in and changes her display name to the short name Ada L. Harbor saves it exactly as typed, and the header shows Ada L.",
      typed: "Ada L.",
      saved: "Ada L.",
      accepted: true,
    },
    padded: {
      description: "Ada types her full name with extra spaces before and after it. Harbor trims the spaces, saves Ada Lovelace, and the header shows the trimmed name.",
      typed: "  Ada Lovelace  ",
      saved: "Ada Lovelace",
      accepted: true,
    },
    "too-long": {
      title: "Names Over 24 Characters Are Refused",
      description: "Ada types a name longer than 24 characters. Harbor refuses it with a message about the limit, and her name stays Ada in the header.",
      typed: "Augusta Ada King, Countess of Lovelace",
      saved: "Ada",
      accepted: false,
    },
    "on-a-phone": {
      title: "On A Phone",
      description: "Ada does the same on a phone. The short name is saved, and the header shows it.",
      typed: "Ada on a phone",
      saved: "Ada on a phone",
      accepted: true,
      use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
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
  { description: "A crew member renames themselves on the profile page. Harbor accepts names of 1 to 24 characters, trims stray spaces, and refuses anything longer." },
);
