import { expect, test } from "../../src/proof";

/** An example flow. Replace the routes, labels and texts with your app's. */
test.use({ shown: "member" });

test("a member changes their display name and sees it in the header", async ({ actors, proof }) => {
  const member = await actors.open("member");
  const name = `Dana ${Date.now() % 1000}`;

  await proof.step("Open account settings");
  await member.goto("/settings/profile");
  await proof.check("The profile form shows", expect(member.getByRole("heading", { name: "Profile" })).toBeVisible());

  await proof.step("Change the display name");
  await member.getByLabel("Display name").fill(name);
  await member.getByRole("button", { name: "Save" }).click();
  await proof.check("It is saved", expect(member.getByText("Saved")).toBeVisible());

  await proof.step("Go back home");
  await member.goto("/");
  await proof.check("The header greets the new name", expect(member.getByRole("banner")).toContainText(name));
});
