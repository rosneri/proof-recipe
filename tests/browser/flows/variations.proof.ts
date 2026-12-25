import { devices } from "@playwright/test";
import { expect, variations } from "../../../src/proof";

variations(
  "the menu opens",
  {
    desktop: {},
    phone: { method: "tap", use: { ...devices["iPhone 13"], viewport: { width: 390, height: 844 } }, tag: "@phone" },
    later: { skip: "not built yet" },
  },
  async ({ actors, proof }) => {
    const page = await actors.open("visitor");
    await proof.step("Open the shop");
    await page.goto("/");
    await proof.check("The menu shows", expect(page.locator("nav")).toBeVisible());
  },
);

const wrong: Record<string, Record<string, Record<string, unknown>>> = { twins: { card: {}, Card: {} }, field: { card: { descripton: "With a card" } } };
if (process.env.WRONG) variations("the shop", wrong[process.env.WRONG]!, async ({ proof }) => proof.step("Never runs"));
