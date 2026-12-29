import { expect, test } from "@playwright/test";
import { prove } from "./prove";
import { html, startSite } from "./site";

test("a check brings what it looked at into view, and waits for it to come to rest", async () => {
  const site = await startSite((_request, response) => html(response, `<style>#panel{position:fixed;top:0;right:0;width:300px;transform:translateX(100%);transition:transform 1s .2s}#panel.open{transform:none}</style>
  <button onclick="panel.classList.add('open')">Open</button><div id="panel"><p>In the panel</p></div><div style="height:3000px"></div><p id="total">Total</p>`));
  const proven = await prove("on-screen", { baseURL: site.origin });
  await site.close();
  expect(proven.run!.flows.map((flow) => flow.verdict), proven.said).toEqual(["proved", "proved"]);
});
