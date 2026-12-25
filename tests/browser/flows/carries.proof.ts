import { expect, test, variations } from "../../../src/proof";
import { carriedSecrets as secret } from "../secrets";

test("signs in with a password", async ({ page, proof }) => {
  await page.goto(`/magic?token=${secret.link}&step=2#access_token=${secret.fragment}`);
  await proof.step("Ada signs in");
  await page.getByLabel("Password").fill(secret.password);
  await page.getByRole("button", { name: "Show" }).click();
  await proof.snapshot("The password is shown");
  await page.getByRole("button", { name: "Sign in" }).click();
  await proof.check("The account shows", expect(page.locator("h1")).toHaveText("Account"));
  await proof.step(`Ada reads ${secret.code} out loud`);
  proof.note("read", { code: secret.code, link: `/reset/${secret.path}?t=${secret.link}` });
  await proof.snapshot("The code is there");
  await proof.check("The code is right", expect(page.locator(".code")).toHaveText(secret.code));
  await proof.check("The key is there", expect(page.locator("#key")).toHaveText(`Key ${secret.key}`));
});

test("fails with a secret in its reason", async ({ page, proof }) => {
  await page.goto("/account");
  await proof.check("The code is another one", expect(page.locator(".code")).toHaveText("0000", { timeout: 300 }));
});

test("fails on an address with a token", async ({ page, proof }) => {
  await page.goto("/account");
  await proof.step("Opens a page that is not there");
  await page.goto(`http://127.0.0.1:1/reset/${secret.path}?token=${secret.link}`);
});

variations("signs in several ways", { ada: { email: "ada@app.test", password: secret.variation, apiKey: secret.key } }, async ({ page, proof, variant }) => {
  await page.goto("/magic?token=x");
  await page.getByLabel("Password").fill(variant.password);
  await proof.check("The form is filled", expect(page.getByLabel("Password")).toHaveValue(secret.variation));
});
