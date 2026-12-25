import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { bitsOf, clockPage, readClock } from "./clock";
import { prove } from "./prove";
import { html, startSite } from "./site";

/** The promise: picture and mark are both within a tenth of a second of the moment the check held. */
for (const trace of ["off", "on"]) test(`every check's picture and mark show its own page at its own moment, with Playwright's trace ${trace}`, async ({ page }) => {
  test.setTimeout(120_000);
  const site = await startSite((_request, response, path) => html(response, clockPage(Number(path.split("/").at(-1)) || 0)));
  const proven = await prove("moments", { baseURL: site.origin, env: { PROOF_MIN_HOLD: "700", PROOF_TAIL_HOLD: "300" }, use: `trace: "${trace}"` });
  await site.close();
  const flow = proven.run!.flows[0]!;
  expect(flow.verdict, proven.said).toBe("proved");
  const checks = flow.events.filter((event) => event.kind === "check");
  expect(checks.map((check) => flow.clips?.[check.page!]?.label)).toEqual(["ada", "grace", "ada", "ada, window 2"]);

  await page.goto(pathToFileURL(join(proven.folder!, "index.html")).href);
  const measured: Record<string, number> = {};
  for (const [index, check] of checks.entries()) {
    const id: number = [1, 2, 1, 3][index]!;
    // The last one is checked while its window is still opening. The film then starts with its first frame,
    // which comes up to half a second later when Playwright's trace is on as well.
    // The film stands up to a tenth of a second after the check, so that what it saw has been drawn.
    const onFilm: number = index === 3 ? 500 : 120;
    const moment: number = Date.parse(check.takenAt!);
    await page.evaluate((data) => {
      const image = Object.assign(document.createElement("img"), { id: "shot", src: data });
      document.getElementById("shot")?.remove();
      document.body.append(image);
      return image.decode();
    }, `data:image/png;base64,${readFileSync(join(proven.folder!, check.shot!)).toString("base64")}`);
    const picture = readClock(await bitsOf(page, "#shot"), moment);
    expect.soft(picture.id, `${check.text}: whose picture`).toBe(id);
    expect.soft(Math.abs(picture.off), `${check.text}: the picture is ${picture.off} ms from its moment`).toBeLessThanOrEqual(index === 3 ? 250 : 100);

    await page.locator(".mk.check").nth(index).click();
    await page.evaluate(() => (document.querySelector(".reel") as unknown as { settled: Promise<void> }).settled);
    await page.waitForTimeout(100);
    const film = readClock(await bitsOf(page, ".reel > video"), moment);
    expect.soft(film.id, `${check.text}: whose recording`).toBe(id);
    expect.soft(Math.abs(film.off), `${check.text}: the mark is ${film.off} ms from its moment`).toBeLessThanOrEqual(onFilm);
    measured[check.text] = picture.off;
    measured[`${check.text}, on film`] = film.off;
  }
  test.info().annotations.push({ type: "measured", description: JSON.stringify(measured) });
});
