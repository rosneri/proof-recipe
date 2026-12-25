import { expect, test, variations } from "../../../src/proof";

test("a change that comes from elsewhere", async ({ actors, proof, request }) => {
  const page = await actors.open("ada");
  await page.goto("/invoice");
  await page.waitForTimeout(400);
  await proof.step("Pay behind the page's back");
  await proof.check("Not paid yet", expect(page.locator("h1")).toHaveText("open"));
  await request.post("/pay");
  await proof.check("Paid", expect(page.locator("h1")).toHaveText("paid"));
});

test("a key on screen", async ({ actors, proof }) => {
  const page = await actors.open("ada");
  await page.goto("/key");
  await proof.check("The settings show", expect(page.locator("h1")).toHaveText("Settings"));
});

test("a kept token", async ({ page, proof }) => {
  await page.goto("/token");
  await proof.check("The token shows", expect(page.locator("h1")).toHaveText("Token"));
});

test("a token used later", async ({ page, proof }) => {
  await page.goto("/later");
  await proof.step("Look");
  await page.getByRole("button").click();
  await proof.check("It was sent", expect(page.getByRole("button")).toHaveText("Sent"));
});

test.describe("with its own address", () => {
  test.use({ baseURL: process.env.OTHER_ADDRESS });
  test("another app", async ({ page, proof }) => {
    await page.goto("/key");
    await proof.check("It is there", expect(page.locator("h1")).toHaveText("Settings"));
  });
});

test("a page for everyone", async ({ actors, proof }) => {
  const member = await actors.open("member");
  await member.goto("/public");
  await proof.check("The member is greeted", expect(member.locator("h1")).toHaveText("Hello", { timeout: 300 }));
});

test("says a key", async ({ page, proof }) => {
  await page.goto("/key");
  await proof.hint(`It is ${process.env.SETTINGS_API_KEY}`);
  await proof.check("It shows", expect(page.locator("h1")).toHaveText("Settings"));
});

test.describe("with a masked value", () => {
  test.use({ mask: [{ value: "4929 1180 2234", name: "card" }] });
  test("a value typed", async ({ page, proof }) => {
    await page.goto("/public");
    await page.getByLabel("Card").fill("4929 1180 2234");
    await proof.check("It is typed", expect(page.getByLabel("Card")).toHaveValue("4929 1180 2234"));
  });
});

test("two people", async ({ actors, proof }) => {
  const guest = await actors.open("guest");
  await proof.step("A guest looks around");
  await guest.goto("/key");
  await proof.check("The guest sees it", expect(guest.locator("h1")).toHaveText("Settings"));
  await proof.step("The member opens the account");
  const member = await actors.open("member");
  await member.goto("/account");
  await proof.check("The member is in", expect(member.locator("h1")).toHaveText("Account"));
});

test("the app goes away", async ({ actors, proof, request }) => {
  const page = await actors.open("ada");
  await page.goto("/key");
  await proof.step("It stops");
  await request.post("/stop").catch(() => undefined);
  await page.evaluate(() => fetch("/save").catch(() => undefined));
  await proof.check("It is saved", expect(page.locator("h1")).toHaveText("Saved", { timeout: 300 }));
});

variations(
  "the plan is shown",
  {
    tablet: { title: "Tablet Mode", description: "The same on a tablet.", skip: "Not designed yet" },
    broken: { fail: "Known bug 12" },
  },
  async ({ actors, proof }) => {
    const page = await actors.open("ada");
    await page.goto("/key");
    await proof.check("The plan shows", expect(page.locator("h1")).toHaveText("Plan", { timeout: 300 }));
  },
);
