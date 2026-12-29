import { expect, test } from "../../../src/proof";

test("a check is of something on screen", async ({ page, proof }) => {
  await page.goto("/");
  await proof.check("The total is under the fold", expect(page.locator("#total")).toHaveText("Total"));
  await proof.check("The page was brought to it", expect(page.locator("#total")).toBeInViewport());
});

test("a check waits for what it looks at to come to rest", async ({ page, proof }) => {
  await page.goto("/");
  await page.getByRole("button").click();
  await proof.check("The panel is open", expect(page.locator("#panel p")).toBeVisible());
  const box = (await page.locator("#panel p").boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
});
