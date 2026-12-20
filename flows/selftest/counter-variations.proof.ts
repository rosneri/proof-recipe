import { expect, variations } from "../../src/proof";

const page = `<!DOCTYPE html><html lang="en"><body style="font:24px system-ui;padding:40px">
<h1>Counter</h1><p id="count">0</p>
<button onclick="count.textContent = Number(count.textContent) + 1">Add one</button>
</body></html>`;

variations(
  "a visitor counts up",
  {
    once: { description: "Press Add one once", presses: 1 },
    twice: { description: "Press Add one twice", presses: 2 },
    thrice: { description: "Press Add one three times", presses: 3 },
  },
  async ({ actors, proof, variant }) => {
    const visitor = await actors.open("visitor");

    await proof.step("Show a page of its own");
    await visitor.setContent(page);
    await proof.check("The count starts at zero", expect(visitor.locator("#count")).toHaveText("0"));

    await proof.step(`Press the button ${variant.presses === 1 ? "once" : `${variant.presses} times`}`);
    for (let press = 0; press < variant.presses; press += 1) {
      await visitor.getByRole("button", { name: "Add one" }).click();
    }
    await proof.check(
      `The count is ${variant.presses}`,
      expect(visitor.locator("#count")).toHaveText(String(variant.presses)),
    );
  },
);
