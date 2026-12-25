import { expect as playwrights, type Page } from "@playwright/test";
import { expect, type Actors, type Proof } from "../../../src/proof";

/** What a repo of its own keeps beside its flows. */

/** Never waits for the answer, so it compares a promise. With Playwright's own `expect`. */
export function refundIsOffered(page: Page): void {
  playwrights(page.getByRole("button", { name: "Refund" }).isVisible()).toBeTruthy();
}

/** Checks something that has nothing to do with a page, and takes its time. */
export async function pollsForever(proof: Proof): Promise<void> {
  await proof.check("The order is shipped", expect.poll(() => "packed", { timeout: 12_000 }).toBe("shipped"));
}

/** The whole body of a test, shared by several. */
export async function greets({ actors, proof }: { actors: Actors; proof: Proof }): Promise<void> {
  await actors.open("ada");
  await proof.check("Two is two", expect(2).toBe(2));
}
