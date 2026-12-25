import { expect, test } from "../../../src/proof";

test("everything that is done by hand", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await ada.goto("/");
  await proof.step("Fill it in");
  await ada.getByRole("button", { name: "Save" }).click();
  await ada.getByLabel("Name").pressSequentially("Ada Lovelace");
  await ada.getByLabel("Plan").selectOption("Pro");
  await ada.getByRole("button", { name: "Save" }).dblclick();
  // The app's own clicks and changes are not a person's.
  await ada.evaluate(() => (document.querySelector("button")!.click(), document.querySelector("select")!.dispatchEvent(new Event("change", { bubbles: true }))));
  const frame = ada.frameLocator("iframe");
  await frame.getByLabel("Card").fill("4242");
  await frame.getByRole("button", { name: "Pay" }).click();
  await proof.check("It is paid", expect(frame.getByRole("status")).toHaveText("paid"));
  const opening = ada.waitForEvent("popup");
  await ada.getByRole("link").click();
  const receipt = await opening;
  await receipt.getByRole("button", { name: "Print" }).click();
  await proof.check("It is printed", expect(receipt.getByRole("status")).toHaveText("printed"));
  await receipt.close();
});

test("a window opened after a password was typed", async ({ page, proof }) => {
  await page.goto("/");
  await proof.step("Open it");
  await page.getByLabel("PIN").fill("hunter2pin");
  const [receipt] = await Promise.all([page.waitForEvent("popup"), page.getByRole("button", { name: "Print one" }).click()]);
  await proof.check("It opened", expect(receipt.getByRole("status")).toHaveText("new"));
  await receipt.waitForTimeout(500);
  await proof.check("It saw no error", expect(receipt.getByTestId("errors")).toHaveText("none"));
});

test("each check is seen on what it checked", async ({ page, proof }) => {
  await page.goto("/count");
  await proof.step("Count");
  for (let n = 1; n <= 15; n += 1) {
    await page.getByRole("button").click();
    await proof.check(`It is ${n}`, expect(page.getByRole("status")).toHaveText(String(n)));
  }
});
