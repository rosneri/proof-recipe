import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "../../../src/proof";

/** What must survive when something goes wrong around a proof. Each kind of trouble is one group, chosen with --grep. */

const page = "data:text/html,<h1>Hello</h1>";

test.describe("worker", () => {
  test("holds, and is told", async ({ actors, proof }) => {
    const ada = await actors.open("ada");
    await ada.goto(page);
    await proof.check("The heading shows", expect(ada.locator("h1")).toBeVisible());
  });

  test("its worker dies", async ({ actors, proof }) => {
    const ada = await actors.open("ada");
    await ada.goto(page);
    await proof.step("Look at it");
    await proof.check("The heading shows", expect(ada.locator("h1")).toBeVisible());
    process.kill(process.pid, "SIGKILL");
    await new Promise(() => undefined);
  });
});

test.describe("kill", () => {
  test("first", async ({ actors, proof }) => {
    const ada = await actors.open("ada");
    await ada.goto(page);
    await proof.check("The heading shows", expect(ada.locator("h1")).toBeVisible());
  });

  test("second", async () => {
    process.stdout.write("KILL ME NOW\n");
    await new Promise(() => undefined);
  });
});

test.describe("names", () => {
  test("an actor with a name no file can have", async ({ actors, proof }) => {
    const ada = await actors.open("../Ada: the/first?");
    await ada.goto(page);
    await proof.check("The heading shows", expect(ada.locator("h1")).toBeVisible());
  });

  test("a check without its text", async ({ actors, proof }) => {
    const ada = await actors.open("ada");
    await ada.goto(page);
    await proof.check(expect(ada.locator("h1")).toBeVisible() as never, undefined as never);
  });

  test.describe("nobody", () => {
    test.use({ shown: "grace" });
    test("shown names someone who is never opened", async ({ actors, proof }) => {
      const ada = await actors.open("ada");
      await ada.goto(page);
      await proof.check("The heading shows", expect(ada.locator("h1")).toBeVisible());
    });
  });
});

test.describe("broken", () => {
  test.describe.configure({ mode: "default" });
  test("holds", async ({ actors, proof }) => {
    const ada = await actors.open("ada");
    await ada.goto(page);
    await proof.check("The heading shows", expect(ada.locator("h1")).toBeVisible());
  });
  test.describe("record", () => {
    let mine = "";
    test("its record is damaged", async ({ actors, proof }, testInfo) => {
      mine = join(process.env.PROOF_PARTS!, `${testInfo.testId}-0`, "proof.json");
      const ada = await actors.open("ada");
      await ada.goto(page);
      await proof.check("The heading shows", expect(ada.locator("h1")).toBeVisible());
    });
    test.afterAll(() => writeFileSync(mine, "{ not json"));
  });
});
