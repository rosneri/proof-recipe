import type { Page } from "@playwright/test";
import type { SignIn } from "../src/proof";

/**
 * Who your flows can start signed in as. Adapt the steps to your sign-in page. Credentials come
 * from the environment, never the repo.
 */
function person(email: string | undefined, password: string | undefined): SignIn {
  return {
    account: email,
    async signIn(page: Page) {
      await page.goto("/sign-in");
      await page.getByLabel("Email").fill(email ?? "");
      await page.getByLabel("Password").fill(password ?? "");
      await page.getByRole("button", { name: "Sign in" }).click();
      await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"));
    },
  };
}

export const people: Record<string, SignIn> = {
  member: person(process.env.PROOF_MEMBER_EMAIL, process.env.PROOF_MEMBER_PASSWORD),
  admin: person(process.env.PROOF_ADMIN_EMAIL, process.env.PROOF_ADMIN_PASSWORD),
};
