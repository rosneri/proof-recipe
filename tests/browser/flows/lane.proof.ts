import { expect, test } from "../../../src/proof";

/** Requests before the first step, one the flow answers itself, and a page whose clock stands still. */

test.describe.configure({ mode: "parallel" });

for (const name of ["ada", "grace"]) {
  test(`${name} saves`, async ({ actors, proof }) => {
    const page = await actors.open(name);
    await page.route("**/api/weather", (route) => route.fulfill({ json: { sky: "clear" } }));
    await page.goto(`/?who=${name}`);
    await proof.hint("The page is open");
    await proof.step("Save");
    await page.getByRole("button", { name: "Save" }).click();
    await proof.check("It is saved", expect(page.locator("#state")).toHaveText("saved"));
    await proof.step("Look at the weather");
    await page.getByRole("button", { name: "Weather" }).click();
    await proof.check("The sky is clear", expect(page.locator("#state")).toHaveText("clear"));
  });
}

test("a stopped clock", async ({ actors, proof }) => {
  const page = await actors.open("ada");
  await page.clock.install({ time: new Date("2020-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2020-01-01T10:00:00Z"));
  const before = Date.now();
  await page.goto("/?who=ada");
  expect(Date.now() - before).toBeLessThan(3_000);
  await proof.check("The page is there", expect(page.locator("#state")).toHaveText("new"));
});
