import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { contentsOf, isUnsafe } from "../src/contents";
import { findKnown, findShaped, searched } from "../src/search";
import { newKey, seal, unseal } from "../src/sealed";
import type { ProofRun } from "../src/types";

const place = (text: string) => [{ text, where: "here" }];

describe("the search for secrets", () => {
  const value = 'a"b&c/9xK2mP4qR7';
  const known = [{ value, name: "cookie", kind: "session" as const }];
  it.each([
    ["as it is", value],
    ["in HTML", value.replace("&", "&amp;").replace('"', "&quot;")],
    ["in JSON", JSON.stringify(value)],
    ["in an address", encodeURIComponent(value)],
    ["in base64", Buffer.from(`xy${value} and more`).toString("base64")],
    ["in base64, starting elsewhere", Buffer.from(`xyz${value}`).toString("base64")],
  ])("finds one %s", (_, text) => expect(findKnown(place(`before ${text} after`), known)).toEqual([{ name: "cookie", where: ["here"] }]));

  it("does not look for a masked value too short to tell apart", () => {
    expect(findKnown(place("Ada"), [{ value: "Ada", name: "name", kind: "hidden" }])).toEqual([]);
  });

  it.each([
    ["eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.dozjgNryP4J3jVmN", "a JSON web token"],
    [`ghp_${"a1B2".repeat(9)}`, "a GitHub token"],
    [`sk_${"live"}_${"a1B2".repeat(5)}`, "a Stripe key"],
    ["AKIAIOSFODNN7EXAMPLE", "an AWS key"],
    ["Authorization: Bearer abc.def-ghi_jkl.mno123", "a bearer token"],
    ["value kR8tY2mQ9wXz4LpN7vB3cD5f", "a long random value"],
  ])("knows the shape of %s", (text, name) => expect(findShaped(place(text)).map((each) => each.name)).toEqual([name]));

  it.each(["3f2a9c1e-1111-4222-8333-444455556666", "4bf92f3577b34da6a3ce929d0e0e4736", "getByRole('heading', { name: 'Profile' })", "a-very-long-but-ordinary-name-of-a-thing-2024", "01HQ3K5Z7M9N2P4R6S8T0V1W3X"])("leaves %s", (text) =>
    expect(findShaped(place(text))).toEqual([]),
  );

  it("passes secrets on so that only its own run can read them", () => {
    const key = newKey();
    const sealed = seal(known, key);
    expect(sealed.toString("latin1")).not.toContain(value);
    expect(unseal(sealed, key)).toEqual(known);
    expect(() => unseal(sealed, newKey())).toThrow();
  });
});

describe("what a file carries", () => {
  const run = (more: Partial<ProofRun> = {}, carries = { signedIn: ["ada"], masks: [] as string[], matched: [] as string[] }): ProofRun => ({
    against: "local", baseUrl: "", commit: "x", startedAt: "", bytes: 12_400_000, ...more,
    flows: [{ flow: "a", title: "buys", project: "web", verdict: "proved", extraVideos: [], events: [{ at: 1, kind: "check", text: "ok", shot: "shots/a.png" }], trail: [], trailRead: false, carries, searched: "known", found: [{ name: 'cookie "sid"', where: ["the page saved at 1.0 s"] }] }],
  });

  it("says what is found, and warns of a signed-in proof without masks", () => {
    const contents = contentsOf(run());
    expect(contents.size).toBe("12 MB, 1 proof, 0 recordings, 0 saved pages, 1 picture");
    expect(contents.bad).toEqual(['cookie "sid" is in “buys”: the page saved at 1.0 s.']);
    expect(contents.warnings).toEqual(["Signed in, and no masks set. Look at what the pages show before you send it."]);
    expect(isUnsafe(run())).toBe(true);
  });

  it("takes the word of whoever ran it, and says so", () => {
    const calm = run();
    calm.flows[0]!.found![0]!.harmless = true;
    expect(isUnsafe(calm)).toBe(false);
    expect(contentsOf(calm).facts).toContain('Called harmless by whoever ran it: cookie "sid".');
    // The word is about one proof. Another that carries the same is still not safe.
    const both: ProofRun = { ...calm, flows: [...calm.flows, ...run().flows] };
    expect(isUnsafe(both)).toBe(true);
  });

  it("says that a run which was cut off has not been searched", () => {
    const draft = run({ unfinished: { done: 1, of: 3 } });
    delete draft.flows[0]!.searched;
    delete draft.flows[0]!.found;
    const { facts, warnings, bad } = contentsOf(draft);
    expect([...facts, ...warnings, ...bad]).toContain("Not searched for secrets, because the run had not finished.");
  });

  it("does not say that nobody was signed in to a player that never told", () => {
    const older = run();
    delete older.flows[0]!.carries;
    expect(contentsOf(older).facts).toContain("Who was signed in is not known.");
  });

  it("says whose password could not be searched for", () => {
    const kept = run();
    kept.flows[0]!.carries!.keptSignIns = ["ada"];
    const { facts, warnings } = contentsOf(kept);
    expect([...facts, ...warnings].join(" ")).toContain("this password was not known, and not searched for: ada.");
  });

  it("finds a value that a page splits over elements", () => {
    const folder = mkdtempSync(join(tmpdir(), "proof-"));
    writeFileSync(join(folder, "a.html"), "<p>Your code: <b>K9x2</b><b>mP4q</b><i title='>'>R7tZ</i></p>");
    const one = run();
    one.flows[0]!.events = [{ at: 1, kind: "check", text: "ok", html: "a.html" }];
    const after = searched(folder, one, [{ value: "K9x2mP4qR7tZ", name: "recovery code", kind: "session" }]);
    expect(after.flows[0]!.found?.map((each) => each.name)).toEqual(["recovery code"]);
  });
});
