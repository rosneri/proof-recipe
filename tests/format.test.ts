import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { playerOf, readPlayer } from "../src/player";
import { runFormat, type ProofRun } from "../src/types";

const root: string = new URL("..", import.meta.url).pathname;
const types: string = readFileSync(`${root}src/types.ts`, "utf8");
const doc: string = readFileSync(`${root}docs/run-format.md`, "utf8");

/** Each interface the run is made of, with its own fields. */
const described = ["ProofRun", "ProvenFlow", "ProofEvent", "Why", "Scenario", "PlacedScenario", "AppProblem", "Clip", "Cut", "Touch", "PageVisit", "ServerRow", "TrailRow", "Carries", "Found"];

describe("the run's data", () => {
  it.each(described)("%s has every field described", (name) => {
    const body: string = new RegExp(`export interface ${name}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(types)?.[1] ?? "";
    const fields: string[] = [...body.matchAll(/^ {2}(\w+)\??:/gm)].map(([, field]) => field!);
    expect(fields.length).toBeGreaterThan(0);
    const inherited: Record<string, string> = { Scenario: "PlacedScenario", ServerRow: "TrailRow" };
    const heading: string = inherited[name] ?? name;
    const row: string = doc.split("\n").find((line) => line.startsWith(`| \`${heading}\` |`) || line.startsWith(`\`${heading}\`:`)) ?? "";
    const section: string = doc.split(/^## /m).find((each) => each.startsWith(`\`${heading}\``)) ?? "";
    const place: string = row || section;
    expect(place, `${heading} is in docs/run-format.md`).not.toBe("");
    for (const field of fields) expect(place, `${name}.${field}`).toContain(`\`${field}\``);
  });

  it("says its version, and an older tool refuses a newer one", () => {
    expect(doc).toContain(`\`format\` is its version, now **${runFormat}**`);
    const run: ProofRun = { format: runFormat, against: "local", baseUrl: "", commit: "abc", startedAt: "2026-01-01T10:00:00.000Z", madeWith: "9.0.0", flows: [] };
    expect(readPlayer(playerOf(run)).run.format).toBe(runFormat);
    expect(() => readPlayer(playerOf({ ...run, format: runFormat + 1 }))).toThrow("This player was made by a newer proof-recipe (9.0.0). Update yours to read it.");
  });

  it("shows a link only when it is a web address", () => {
    const run: ProofRun = { against: "local", baseUrl: "", commit: "abc", startedAt: "2026-01-01T10:00:00.000Z", flows: [] };
    expect(playerOf({ ...run, link: "javascript:alert(1)" })).not.toContain('href="javascript');
    expect(playerOf({ ...run, link: 'https://a.test/"><script>' })).not.toContain('"><script>');
    expect(playerOf({ ...run, title: "<b>Hi" })).toContain("<b>&lt;b>Hi</b>");
  });
});
