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

test.describe("small films", () => {
  test.use({ recordingSize: { width: 800, height: 450 } });

  test("what was pressed is on screen", async ({ page, proof }) => {
    await page.goto("/rows");
    await proof.step("Press them all");
    for (const row of [0, 3, 12, 1, 14, 7]) await page.getByRole("button", { name: `Row ${row}`, exact: true }).click();
    await page.getByRole("button", { name: "Agree" }).click();
    await page.frameLocator("iframe").getByRole("button", { name: "Row 9" }).click();
    const opening = page.waitForEvent("popup");
    await page.getByRole("button", { name: "Window" }).click();
    const receipt = await opening;
    await receipt.getByRole("button", { name: "Row 2" }).click();
    await proof.check("All were pressed", expect(page.getByRole("status")).toHaveText("8"));
  });
});

test("a page that took long is seen once it is there", async ({ page, proof }) => {
  await page.goto("/busy");
  await proof.step("Go on");
  await page.getByRole("link").click();
  await proof.check("It came", expect(page.getByRole("heading")).toHaveText("Slow page"));
});

test("each check is seen on what it checked", async ({ page, proof }) => {
  await page.goto("/count");
  await proof.step("Count");
  for (let n = 1; n <= 15; n += 1) {
    await page.getByRole("button").click();
    await proof.check(`It is ${n}`, expect(page.getByRole("status")).toHaveText(String(n)));
  }
});
