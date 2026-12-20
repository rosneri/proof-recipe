import { expect, test } from "../../src/proof";

const phone = { width: 390, height: 844 };

// A phone-sized recording and viewport, as the web-phone project makes them.
test.use({ viewport: phone, recordingSize: phone, isMobile: true, hasTouch: true });

test("a visitor taps through on a phone", async ({ actors, proof }) => {
  const visitor = await actors.open("visitor");
  await visitor.route("https://selftest.invalid/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<!DOCTYPE html><html lang="en"><head><meta name="viewport" content="width=device-width"></head>
<body style="font:24px system-ui;padding:20px"><h1>Phone</h1><p id="out">Not tapped</p>
<button onclick="out.textContent = 'Tapped'">Tap me</button></body></html>`,
    }),
  );

  await proof.step("Open the page on a phone");
  await visitor.goto("https://selftest.invalid/phone");
  await proof.check("The heading shows", expect(visitor.getByRole("heading", { name: "Phone" })).toBeVisible());

  await proof.step("Tap the button");
  await visitor.getByRole("button", { name: "Tap me" }).tap();
  await proof.check("It was tapped", expect(visitor.locator("#out")).toHaveText("Tapped"), { severity: "critical" });
});
