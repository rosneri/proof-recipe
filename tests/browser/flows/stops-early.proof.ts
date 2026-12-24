import { expect, test } from "../../../src/proof";

test("the first fails", async ({ proof }) => {
  await proof.check("One is two", () => expect(1).toBe(2));
});

test("the second never starts", async ({ proof }) => {
  await proof.check("Two is two", () => expect(2).toBe(2));
});

test("the third never starts", async ({ proof }) => {
  await proof.check("Three is three", () => expect(3).toBe(3));
});
