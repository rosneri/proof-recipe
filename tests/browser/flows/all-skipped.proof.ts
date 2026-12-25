import { expect, test } from "../../../src/proof";

test("a refund", async ({ proof }) => {
  test.skip(true, "Refunds are switched off here.");
  await proof.check("Never said", () => expect(1).toBe(1));
});
