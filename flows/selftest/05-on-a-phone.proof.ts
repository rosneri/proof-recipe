import { expect, test } from "../../src/proof";
import { fillSignIn, people, startHarbor } from "./harbor";

const phone = { width: 390, height: 844 };

// A phone-sized recording and viewport, as the web-phone project makes them.
test.use({ viewport: phone, recordingSize: phone, isMobile: true, hasTouch: true });

// This one is about what loads first, so its video keeps the start.
test.use({ videoFrom: "opened" });

test("ada renames herself on her phone", async ({ actors, proof }) => {
  const harbor = await startHarbor();
  try {
    const ada = await actors.open("ada");

    await proof.step("Sign in on the phone");
    await ada.goto(`${harbor.origin}/sign-in`);
    await fillSignIn(ada, people.ada);
    await proof.check("The profile shows", expect(ada.getByRole("heading", { name: "Profile" })).toBeVisible());

    await proof.step("Change the name and tap Save");
    await ada.getByLabel("Display name").fill("Ada on mobile");
    await ada.getByRole("button", { name: "Save" }).tap();
    await proof.check("It was saved", expect(ada.getByRole("status")).toHaveText("Saved"), { severity: "critical" });
  } finally {
    await harbor.close();
  }
});
