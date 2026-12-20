import { expect, test } from "../../src/proof";

const site = "https://selftest.invalid";

function shop(who: string): string {
  return `<!DOCTYPE html><html lang="en"><body style="font:24px system-ui;padding:40px">
<h1>${who}</h1><div id="out"></div>
<button onclick="history.pushState({}, '', '/orders/' + (++n)); out.textContent = 'Order ' + n">Place order</button>
<script>let n = 40;</script></body></html>`;
}

/** Two actors, steps named for the one who acts, an in-app route change and a failed track. */
test("two people act in turn, each in their own recording", async ({ actors, proof }) => {
  const buyer = await actors.open("buyer");
  const staff = await actors.open("staff");
  for (const each of [buyer, staff]) {
    await each.route(`${site}/**`, (route) => {
      const path: string = new URL(route.request().url()).pathname;
      return route.fulfill({ contentType: "text/html", body: shop(path === "/staff" ? "Staff" : "Shop") });
    });
  }

  await proof.step("The buyer opens the shop", { actor: "buyer" });
  await buyer.goto(`${site}/shop`);
  await proof.check("The shop shows", expect(buyer.getByRole("heading", { name: "Shop" })).toBeVisible(), { severity: "major" });

  await proof.step("The buyer places an order", { actor: "buyer" });
  await buyer.getByRole("button", { name: "Place order" }).click();
  await proof.check("The order shows", expect(buyer.locator("#out")).toHaveText("Order 41"));
  proof.note("order_saved", { order: "41" }, "write");

  await proof.step("Staff open their page", { actor: "staff" });
  await staff.goto(`${site}/staff`);
  await proof.check("Staff see their page", expect(staff.getByRole("heading", { name: "Staff" })).toBeVisible());
  await staff.getByRole("button", { name: "Place order" }).click();
  await staff.getByRole("button", { name: "Place order" }).click();

  await proof.step("Staff look something up that is not there", { actor: "staff" });
  await proof
    .track(
      "look_up_invoice",
      async () => {
        throw new Error("No invoice for order 41");
      },
      { effect: "read" },
    )
    .catch(() => undefined);
  await proof.check("Staff are still on their page", expect(staff.getByRole("heading", { name: "Staff" })).toBeVisible());
});
