import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { playerOf, readPlayer } from "../src/player";
import { mergeProofs, updateProofs } from "../src/update";
import type { ProofRun, ProvenFlow } from "../src/types";

function flow(name: string, variation: string | undefined, file: string, text = "it works"): ProvenFlow {
  return {
    flow: name,
    title: variation ? `${name} claim › ${variation}` : `${name} claim`,
    project: "web",
    verdict: "proved",
    video: `${file}.webm`,
    extraVideos: [],
    events: [{ at: 1, kind: "check", text, shot: `shots/${file}-001.png` }],
    trail: [],
    trailRead: false,
    ...(variation && { scenario: { group: `${name} claim`, name: variation } }),
  };
}

/** Runs named later in the alphabet ran later. */
function run(flows: ProvenFlow[], commit: string): ProofRun {
  return { against: "local", baseUrl: "http://localhost:3000", commit, startedAt: `2026-01-0${commit.charCodeAt(0) - 96}T09:05:00.000Z`, madeWith: "1.0.0", flows };
}

/** A run folder as the reporter leaves it: videos inside index.html, screenshots beside it. */
function folder(proven: ProofRun, content: string, summaryNote = ""): string {
  const path: string = mkdtempSync(join(tmpdir(), "proof-"));
  mkdirSync(join(path, "shots"));
  for (const each of proven.flows) writeFileSync(join(path, each.events[0]?.shot ?? ""), content);
  const media = proven.flows.map((each) => ({ file: each.video ?? "", base64: Buffer.from(content).toString("base64") }));
  writeFileSync(join(path, "index.html"), playerOf(proven, { media }));
  writeFileSync(join(path, "summary.md"), `# Proof run\n\nProved 1 of 1 flows.\n\n${summaryNote}\n\n- **x**: proved.\n`);
  writeFileSync(join(path, "run.json"), JSON.stringify(proven));
  return path;
}

const old = () =>
  run([flow("pay", "card", "pay-web-1"), flow("pay", "paypal", "pay-web-2"), flow("refund", undefined, "refund-web-3")], "aaa");

function shot(path: string, proven: ProofRun, at: number): string {
  return readFileSync(join(path, proven.flows[at]?.events[0]?.shot ?? ""), "utf8");
}

describe("updating chosen proofs of a player", () => {
  it("replaces a re-recorded variation where it stands and leaves the others", () => {
    const target = folder(old(), "old", "Stripe is stubbed.");
    // A one-proof run numbers from 1, so its files are named like another variation's.
    const source = folder(run([flow("pay", "paypal", "pay-web-1", "new check")], "bbb"), "new");

    const update = updateProofs(target, { from: source });
    const after = readPlayer(readFileSync(update.index, "utf8"));

    expect(update.replaced).toEqual(["pay claim › paypal"]);
    // The player speaks for the newest run, and what it kept says which run that was from.
    expect(after.run.commit).toBe("bbb");
    expect(after.run.flows.map((each) => each.events[0]?.text)).toEqual(["it works", "new check", "it works"]);
    expect(after.run.flows.map((each) => each.recorded?.commit)).toEqual(["aaa", undefined, "aaa"]);
    expect(update.headline).toBe("1 proved (kept from earlier runs: 2 proved)");
    expect([0, 1, 2].map((at) => shot(target, after.run, at))).toEqual(["old", "new", "old"]);
    expect(after.run.flows[1]?.video).not.toBe("pay-web-1.webm");
    for (const each of after.run.flows) expect(after.media.map((media) => media.file)).toContain(each.video);
    expect(after.media).toHaveLength(3);
    expect(readFileSync(join(target, "summary.md"), "utf8")).toContain("Stripe is stubbed.");
    expect(existsSync(join(update.backup, "index.html"))).toBe(true);
    expect(readFileSync(join(update.backup, "shots/pay-web-2-001.png"), "utf8")).toBe("old");
    expect(existsSync(join(update.backup, "shots/pay-web-1-001.png"))).toBe(false);
  });

  it("keeps notes from any editor, also ones that begin like the tool's own lines", () => {
    const target: string = folder(old(), "old");
    const fresh: string = folder(run([flow("pay", "card", "pay-web-1")], "bbb"), "new");
    updateProofs(target, { from: fresh });
    const path: string = join(target, "summary.md");
    const notes: string[] = ["# 3 failed tries before this one", "Against the old build, commit abc, it did not hold."];
    writeFileSync(path, readFileSync(path, "utf8").replace("<!-- Notes", `${notes.join("\n\n")}\n\n<!-- Notes`).replaceAll("\n", "\r\n"));
    updateProofs(target, { from: fresh });
    const kept: string = readFileSync(path, "utf8");
    for (const note of notes) expect(kept.split(note).length).toBe(2);
    expect(kept.match(/^Against local/gm)).toHaveLength(1);
    expect(kept.match(/^# /gm)).toHaveLength(2);
  });

  it("is of the run its proofs are of, when none is left of its own", () => {
    const target: string = folder(old(), "old");
    updateProofs(target, { from: folder(run([flow("stock", undefined, "stock-web-1")], "bbb"), "new") });
    updateProofs(target, { remove: ["stock"] });
    expect(readPlayer(readFileSync(join(target, "index.html"), "utf8")).run.commit).toBe("aaa");
    expect(readFileSync(join(target, "summary.md"), "utf8")).toMatch(/^Against local .*aaa/m);
  });

  it("adds a new proof and removes a named one", () => {
    const target = folder(old(), "old");
    const source = folder(run([flow("menu", "menu", "menu-web-1")], "bbb"), "new");

    const update = updateProofs(target, { from: source, remove: ["refund"] });
    const after = readPlayer(readFileSync(update.index, "utf8"));

    expect(update.added).toEqual(["menu claim › menu"]);
    expect(update.removed).toEqual(["refund claim"]);
    expect(after.run.flows.map((each) => each.flow)).toEqual(["pay", "pay", "menu"]);
    expect(shot(target, after.run, 2)).toBe("new");
    expect(existsSync(join(target, "shots/refund-web-3-001.png"))).toBe(false);
    expect(after.media.map((media) => media.file)).not.toContain("refund-web-3.webm");
  });

  it("names the proofs it has when asked to remove one it lacks", () => {
    expect(() => updateProofs(folder(old(), "old"), { remove: ["nothing"] })).toThrow(/refund claim/);
  });

  it("shows a proof as failed when it broke before anything was recorded", () => {
    const broken: ProvenFlow = { ...flow("refund", undefined, "x"), verdict: "failed", events: [], error: "beforeAll threw" };
    delete broken.video;
    const merge = mergeProofs(readPlayer(playerOf(old())), readPlayer(playerOf(run([broken], "bbb"))));
    expect(merge.player.run.flows.map((each) => each.verdict)).toEqual(["proved", "proved", "failed"]);
  });

  it("does not replace a proof with one that was skipped, even when that opened a page", () => {
    const skipped: ProvenFlow = { ...flow("refund", undefined, "refund-web-1"), verdict: "skipped", events: [] };
    const base = readPlayer(playerOf(old()));
    const merge = mergeProofs(base, readPlayer(playerOf(run([skipped], "bbb"))));

    expect(merge.ignored).toEqual(["refund claim"]);
    expect(merge.player.run.flows.map((each) => each.verdict)).toEqual(["proved", "proved", "proved"]);
  });

  it("says that a kept proof did not run this time", () => {
    const skipped: ProvenFlow = { ...flow("refund", undefined, "x"), verdict: "skipped", events: [] };
    delete skipped.video;
    const merge = mergeProofs(readPlayer(playerOf(old())), readPlayer(playerOf(run([skipped], "bbb"))));
    expect(merge.player.run.flows[2]).toMatchObject({ verdict: "proved", note: "From an earlier run. It did not run this time." });
  });

  it("keeps both when a proof may have been renamed, and says so on both", () => {
    const changed: ProvenFlow = { ...flow("refund", undefined, "refund-web-1"), title: "money comes back" };
    const merge = mergeProofs(readPlayer(playerOf(old())), readPlayer(playerOf(run([changed], "bbb"))));

    expect(merge.added).toEqual(["money comes back"]);
    expect(merge.player.run.flows.map((each) => each.note)).toEqual([
      undefined,
      undefined,
      "“money comes back” may be the new name of this proof. Both are here.",
      "This may be “refund claim” under a new name. Both are here.",
    ]);
  });

  it("tells two tests of one name apart by what they stand in", () => {
    const one = (id: string, commit: string): ProvenFlow => ({ ...flow("cart", undefined, `cart-${commit}`, commit), id });
    const base = run([one("web › cart.proof.ts › guest › pays", "a1"), one("web › cart.proof.ts › member › pays", "a2")], "aaa");
    const merge = mergeProofs(readPlayer(playerOf(base)), readPlayer(playerOf(run([one("web › cart.proof.ts › member › pays", "b")], "bbb"))));
    expect(merge.player.run.flows.map((each) => each.events[0]?.text)).toEqual(["a1", "b"]);
  });

  it("does not put an older recording in the place of a newer one", () => {
    const merge = mergeProofs(readPlayer(playerOf(run([flow("pay", undefined, "x", "new")], "bbb"))), readPlayer(playerOf(run([flow("pay", undefined, "y", "old")], "aaa"))));
    expect(merge.older).toEqual(["pay claim"]);
    expect(merge.player.run.flows.map((each) => each.events[0]?.text)).toEqual(["new"]);
  });

  it("brings the earlier tries of a proof with it, and takes the old ones out", () => {
    const tried = (commit: string): ProvenFlow[] => [
      { ...flow("pay", undefined, `${commit}-2`, commit), tries: 2 },
      { ...flow("pay", undefined, `${commit}-1`, `${commit} first`), tries: 1, triedAgain: true, verdict: "failed" },
    ];
    const merge = mergeProofs(readPlayer(playerOf(run([...tried("aaa"), flow("refund", undefined, "r")], "aaa"))), readPlayer(playerOf(run(tried("bbb"), "bbb"))));
    expect(merge.player.run.flows.map((each) => each.events[0]?.text)).toEqual(["bbb", "bbb first", "it works"]);
  });

  it("puts the recordings of the version before beside its own, which don't count", () => {
    const before = folder(run([flow("pay", "card", "pay-web-1", "it worked")], "aaa"), "old");
    const now = run([flow("pay", "card", "pay-web-1"), flow("refund", undefined, "refund-web-2")], "bbb");
    const target = folder(now, "new");
    const update = updateProofs(target, { before, fresh: true });
    const { run: after, media } = readPlayer(readFileSync(update.index, "utf8"));
    expect([update.compared, update.alone, update.headline]).toEqual([["pay claim › card"], ["refund claim"], "2 proved"]);
    expect(update.changes.get("pay claim › card")).toEqual(["Proved before and now", "new: it works", "gone: it worked"]);
    expect(after.commit).toBe("bbb");
    expect(after.flows.map((each) => [each.events[0]?.text, each.before ?? false, each.recorded?.commit])).toEqual([["it works", false, undefined], ["it worked", true, "aaa"], ["it works", false, undefined]]);
    // Both runs call their files the same.
    expect([shot(target, after, 0), shot(target, after, 1)]).toEqual(["new", "old"]);
    expect(media.map((each) => Buffer.from(each.base64, "base64").toString()).sort()).toEqual(["new", "new", "old"]);
    expect(existsSync(`${target}.replaced`)).toBe(false);
    expect(readFileSync(join(target, "summary.md"), "utf8")).toContain("Proved before and now (before: commit aaa, local): new: it works. gone: it worked");
    expect(() => updateProofs(target, { before: folder(now, "new") })).toThrow(/same recordings/);
  });

  it("keeps what it replaces to compare with when asked, and goes on comparing with that", () => {
    const pay = (commit: string, text: string): string => folder(run([flow("pay", undefined, "pay-web-1", text)], commit), text);
    const target = pay("aaa", "first");
    const texts = (): string[] => readPlayer(readFileSync(join(target, "index.html"), "utf8")).run.flows.map((each) => each.events[0]!.text);
    expect(updateProofs(target, { from: pay("bbb", "second"), keepBefore: true }).compared).toEqual(["pay claim"]);
    expect(texts()).toEqual(["second", "first"]);
    updateProofs(target, { from: pay("ccc", "third") });
    expect(texts()).toEqual(["third", "first"]);
    updateProofs(target, { from: pay("ddd", "fourth"), keepBefore: true });
    expect(texts()).toEqual(["fourth", "third"]);
    const { run: after } = readPlayer(readFileSync(join(target, "index.html"), "utf8"));
    expect([shot(target, after, 0), shot(target, after, 1)]).toEqual(["fourth", "third"]);
    expect(after.flows[1]!.recorded?.commit).toBe("ccc");
  });

  it("keeps the one from before when the same run is given twice, or brings one of its own", () => {
    const pay = (commit: string, text: string, startedAt: string): string => folder({ ...run([flow("pay", undefined, "pay-web-1", text)], commit), startedAt }, text);
    const target = pay("aaa", "first", "2026-01-01T10:00:00.000Z");
    const next = pay("bbb", "second", "2026-01-02T10:00:00.000Z");
    const texts = (): string[] => readPlayer(readFileSync(join(target, "index.html"), "utf8")).run.flows.map((each) => each.events[0]!.text);
    updateProofs(target, { from: next, keepBefore: true });
    const again = updateProofs(target, { from: next, keepBefore: true });
    expect(texts()).toEqual(["second", "first"]);
    expect(again.changes.get("pay claim")).toEqual(["Proved before and now", "new: second", "gone: first"]);

    const third = pay("ccc", "third", "2026-01-03T10:00:00.000Z");
    updateProofs(third, { before: pay("zzz", "other", "2025-12-01T10:00:00.000Z"), fresh: true });
    updateProofs(target, { from: third });
    expect(texts()).toEqual(["third", "first"]);
    updateProofs(target, { from: next, keepBefore: true });
    expect(texts()).toEqual(["third", "first"]);
    const fourth = pay("ddd", "fourth", "2026-01-04T10:00:00.000Z");
    updateProofs(fourth, { before: pay("zzz", "other", "2025-12-01T10:00:00.000Z"), fresh: true });
    updateProofs(target, { from: fourth, keepBefore: true });
    expect(texts()).toEqual(["fourth", "third"]);
  });

  it("refuses a player that names a file outside its folder", () => {
    const evil = run([{ ...flow("pay", undefined, "x"), video: "../../.ssh/id.webm" }], "bbb");
    const from: string = mkdtempSync(join(tmpdir(), "proof-evil-"));
    writeFileSync(join(from, "index.html"), playerOf(evil));
    expect(() => updateProofs(folder(old(), "old"), { from })).toThrow(/outside its folder/);
  });

  it("lets one update of a player run at a time, and clears up after a killed one", () => {
    const target = folder(old(), "old");
    const source = folder(run([flow("pay", "card", "pay-web-1", "new")], "bbb"), "new");
    writeFileSync(join(target, ".updating"), String(process.pid));
    expect(() => updateProofs(target, { from: source })).toThrow(/Another update/);
    writeFileSync(join(target, ".updating"), "999999999");
    expect(updateProofs(target, { from: source }).replaced).toHaveLength(1);
    expect(existsSync(join(target, ".updating"))).toBe(false);
  });
});

describe("a player made before 1.0.0", () => {
  const before = (): ProofRun => {
    const { madeWith: _, ...rest } = old();
    const [first, ...others] = rest.flows;
    return {
      ...rest,
      baseUrl: "https://staging:pw@app.test",
      flows: [
        {
          ...first!,
          visits: [{ at: 0, takenAt: "2026-01-01T00:00:00.000Z", actor: "user", url: "https://app.test/cb?code=OAUTHCODE", step: 0 }],
          events: [{ ...first!.events[0]!, html: "snaps/a.html" }],
        },
        ...others,
      ],
    };
  };
  const page = `<html><head><title>x</title></head><body><!-- note --><script>steal()</script><a href="data:application/pdf;base64,AAAA" onclick="x()">Invoice</a><input type="hidden" value="CSRF"><form action="/pay"></form><iframe srcdoc="&lt;script>y()&lt;/script>&lt;a href=&quot;/logout&quot;>Out&lt;/a>"></iframe><p>eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.abcDEF123456</p></body></html>`;

  it("is marked, counted apart and cleaned as far as it can be when it is updated", () => {
    const target = folder(before(), "old");
    writeFileSync(join(target, "index.html"), playerOf(before(), { pages: [{ file: "snaps/a.html", html: page }] }));
    const update = updateProofs(target, { from: folder(run([flow("pay", "paypal", "x")], "bbb"), "new") });
    const after = readPlayer(readFileSync(update.index, "utf8"));
    expect(update.headline).toBe("1 proved (kept from earlier runs: 2 made before honest results)");
    expect(after.run.flows.map((each) => each.old ?? false)).toEqual([true, false, true]);
    expect(after.run.flows[0]!.note).toMatch(/^Made before honest results: run it again to know/);
    expect(after.run.flows[0]!.visits![0]!.url).toBe("https://app.test/cb?code=…");
    expect(after.run.flows[0]!.recorded!.baseUrl).toBe("https://app.test");
    const kept = after.pages[0]!.html;
    for (const gone of ["steal", "note", "pdf", "onclick", "CSRF", "/pay", "logout", "y()"]) expect(kept, gone).not.toContain(gone);
    expect(kept).toContain("Content-Security-Policy");
    expect(kept).toContain("Invoice");
    expect(update.contents).toContain("Something shaped like a token: a JSON web token is in “pay claim › card”: the page saved at 1.0 s.");
    // Once it is updated it stays marked.
    expect(updateProofs(target, { remove: ["refund"] }).headline).toBe("1 proved (kept from earlier runs: 1 made before honest results)");
  });
});
