import { expect, test } from "../../src/proof";
import { fillSignIn, people, startHarbor } from "./harbor";

/**
 * Two people in turn, each in their own recording: Ada renames herself, then Grace (an admin) finds
 * the new name in the crew list. Covers actors, steps named for who acts, an in-app route change
 * and a server call that fails without failing the proof.
 */
test("grace sees the name ada saved", async ({ actors, proof }) => {
  const harbor = await startHarbor();
  try {
    const ada = await actors.open("ada");
    const grace = await actors.open("grace");

    await proof.step("Ada signs in", { actor: "ada" });
    await ada.goto(`${harbor.origin}/sign-in`);
    await fillSignIn(ada, people.ada);
    await proof.check("Ada's profile shows", expect(ada.getByRole("heading", { name: "Profile" })).toBeVisible(), { severity: "major" });

    await proof.step("Ada renames herself", { actor: "ada" });
    await ada.getByLabel("Display name").fill("Ada Lovelace");
    await ada.getByRole("button", { name: "Save" }).click();
    await proof.check("Harbor says it is saved", expect(ada.getByRole("status")).toHaveText("Saved"));
    proof.note("profile_changed_audit", { member: "ada", field: "name" }, "write");

    await proof.step("Grace signs in as an admin", { actor: "grace" });
    await grace.goto(`${harbor.origin}/sign-in`);
    await fillSignIn(grace, people.grace);
    await proof.check("Grace lands on the crew list", expect(grace.getByRole("heading", { name: "Crew admin" })).toBeVisible());
    await proof.check(
      "The list shows Ada's new name: one row for her, written as Ada Lovelace (member), where it read Ada (member) before the change, and no second row under the old name",
      expect(grace.locator('[data-member="ada"]')).toHaveText("Ada Lovelace (member)"),
      { severity: "critical" },
    );

    await proof.step("Grace opens billing and looks for Ada's invoice", { actor: "grace" });
    await grace.getByRole("button", { name: "Billing" }).click();
    await proof.check("The billing tab shows without a reload", expect(grace.getByRole("heading", { name: "Billing" })).toBeVisible());
    await proof
      .track(
        "look_up_invoice",
        async () => {
          const response = await grace.evaluate(() => fetch("/api/invoices/ada").then((each) => each.json()));
          throw new Error((response as { error: string }).error);
        },
        { effect: "read" },
      )
      .catch(() => undefined);
    await proof.check("Grace is still on the billing tab", expect(grace.getByRole("heading", { name: "Billing" })).toBeVisible());
  } finally {
    await harbor.close();
  }
});
