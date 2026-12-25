import { test } from "../../../src/proof";

test("a tour", async ({ actors, proof }) => {
  const ada = await actors.open("ada");
  await proof.step("Look around");
  await ada.goto("data:text/html,<h1>Hello</h1>");
});
