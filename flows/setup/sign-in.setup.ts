import { test as setup } from "@playwright/test";
import { existsSync, mkdirSync, statSync } from "node:fs";

/**
 * Signs each actor in once and saves the browser state the proofs reuse.
 * Adapt the selectors to your sign-in page. Credentials come from the environment, never the repo.
 */
const people = [
  { name: "member", email: process.env.PROOF_MEMBER_EMAIL, password: process.env.PROOF_MEMBER_PASSWORD },
  { name: "admin", email: process.env.PROOF_ADMIN_EMAIL, password: process.env.PROOF_ADMIN_PASSWORD },
];

const freshFor = 60 * 60 * 1000;

for (const person of people) {
  setup(`${person.name} signs in`, async ({ page }) => {
    const state = `.auth/${person.name}.json`;
    setup.skip(!person.email || !person.password, `No credentials for ${person.name}`);
    setup.skip(existsSync(state) && Date.now() - statSync(state).mtimeMs < freshFor, "Signed in recently");

    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(person.email ?? "");
    await page.getByLabel("Password").fill(person.password ?? "");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));

    mkdirSync(".auth", { recursive: true });
    await page.context().storageState({ path: state });
  });
}
