import { expect, test } from "../../../src/proof";

for (const name of (process.env.SPEED_PROOFS ?? "one").split(",")) {
  test(name, async ({ actors, proof }) => {
    const ada = await actors.open("ada");
    await proof.step("Open the counter");
    await ada.goto("/");
    await proof.check("It starts at nothing", expect(ada.getByRole("status")).toHaveText("0"));
    for (const count of [1, 2, 3, 4]) {
      await proof.step(`Press for the time number ${count}`);
      await ada.getByRole("button", { name: "More" }).click();
      await proof.check(`It says ${count}`, expect(ada.getByRole("status")).toHaveText(String(count)));
    }
  });
}
