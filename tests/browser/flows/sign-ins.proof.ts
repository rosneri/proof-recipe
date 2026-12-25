import { expect, test } from "../../../src/proof";

test("opens the account", async ({ actors, proof }) => {
  const page = await actors.open("ada");
  await page.goto(process.env.WHERE ?? "/account");
  await proof.check("The account shows", expect(page.locator("h1")).toHaveText("Account"));
  if (process.env.WHERE?.startsWith("/echo")) await proof.snapshot("What it says");
});
