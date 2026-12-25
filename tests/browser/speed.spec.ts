import { expect, test } from "@playwright/test";
import { prove } from "./prove";
import { html, startSite, type Site } from "./site";

/** Nobody waits for a reader while a proof is recorded: the player gives the time to read. */

let site: Site;
test.beforeAll(async () => {
  site = await startSite((_request, response) => html(response, `<p role="status">0</p><button onclick="const s=document.querySelector('p');s.textContent=+s.textContent+1">More</button>`));
});
test.afterAll(() => site.close());

test("a proof with five steps and five checks takes about a second and a half", async () => {
  test.setTimeout(90_000);
  const took = async (names: string[]): Promise<number> => {
    const started: number = Date.now();
    const proven = await prove("speed", { baseURL: site.origin, env: { SPEED_PROOFS: names.join() } });
    expect(proven.run?.flows.map((flow) => flow.verdict), proven.said).toEqual(names.map(() => "proved"));
    return Date.now() - started;
  };
  // What starting and ending the run takes is in both.
  const [one, five] = [await took(["one"]), await took(["one", "two", "three", "four", "five"])];
  const each: number = (five - one) / 4;
  test.info().annotations.push({ type: "measured", description: `${Math.round(each)} ms a proof` });
  // Twice what it takes here, for a slower machine. With a reader waited for it was over five seconds.
  expect(each).toBeLessThan(3_000);
});
