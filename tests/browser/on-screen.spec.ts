import { expect, test } from "@playwright/test";
import { prove } from "./prove";
import { html, startSite } from "./site";

test("a check brings what it looked at into view", async () => {
  const site = await startSite((_request, response) => html(response, `<div style="height:3000px"></div><p id="total">Total</p>`));
  const proven = await prove("on-screen", { baseURL: site.origin });
  await site.close();
  expect(proven.run!.flows[0]!.verdict, proven.said).toBe("proved");
});
