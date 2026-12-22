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

function run(flows: ProvenFlow[], commit: string): ProofRun {
  return { against: "local", baseUrl: "http://localhost:3000", commit, startedAt: "2026-01-03T09:05:00.000Z", flows };
}

/** A run folder as the reporter leaves it: videos inside index.html, screenshots beside it. */
function folder(proven: ProofRun, content: string, summaryNote = ""): string {
  const path: string = mkdtempSync(join(tmpdir(), "proof-"));
  mkdirSync(join(path, "shots"));
  for (const each of proven.flows) writeFileSync(join(path, each.events[0]?.shot ?? ""), content);
  const media = proven.flows.map((each) => ({ file: each.video ?? "", base64: Buffer.from(content).toString("base64") }));
  writeFileSync(join(path, "index.html"), playerOf(proven, media));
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

    expect(update.replaced).toEqual(["pay claim › paypal (paypal)"]);
    expect(after.run.commit).toBe("aaa");
    expect(after.run.flows.map((each) => each.events[0]?.text)).toEqual(["it works", "new check", "it works"]);
    expect(after.run.flows.map((each) => each.recorded?.commit)).toEqual([undefined, "bbb", undefined]);
    expect([0, 1, 2].map((at) => shot(target, after.run, at))).toEqual(["old", "new", "old"]);
    expect(after.run.flows[1]?.video).not.toBe("pay-web-1.webm");
    for (const each of after.run.flows) expect(after.media.map((media) => media.file)).toContain(each.video);
    expect(after.media).toHaveLength(3);
    expect(after.diagrams).toHaveLength(3);
    expect(readFileSync(join(target, "summary.md"), "utf8")).toContain("Stripe is stubbed.");
    expect(existsSync(join(update.backup, "index.html"))).toBe(true);
    expect(readFileSync(join(update.backup, "shots/pay-web-2-001.png"), "utf8")).toBe("old");
    expect(existsSync(join(update.backup, "shots/pay-web-1-001.png"))).toBe(false);
  });

  it("adds a new proof and removes a named one", () => {
    const target = folder(old(), "old");
    const source = folder(run([flow("menu", "menu", "menu-web-1")], "bbb"), "new");

    const update = updateProofs(target, { from: source, remove: ["refund"] });
    const after = readPlayer(readFileSync(update.index, "utf8"));

    expect(update.added).toEqual(["menu claim › menu (menu)"]);
    expect(update.removed).toEqual(["refund claim"]);
    expect(after.run.flows.map((each) => each.flow)).toEqual(["pay", "pay", "menu"]);
    expect(shot(target, after.run, 2)).toBe("new");
    expect(existsSync(join(target, "shots/refund-web-3-001.png"))).toBe(false);
    expect(after.media.map((media) => media.file)).not.toContain("refund-web-3.webm");
  });

  it("names the proofs it has when asked to remove one it lacks", () => {
    expect(() => updateProofs(folder(old(), "old"), { remove: ["nothing"] })).toThrow(/refund claim/);
  });

  it("does not replace a proof with a run that recorded nothing", () => {
    const skipped: ProvenFlow = { ...flow("refund", undefined, "refund-web-1"), verdict: "failed", events: [] };
    delete skipped.video;
    const base = readPlayer(playerOf(old()));
    const merge = mergeProofs(base, readPlayer(playerOf(run([skipped], "bbb"))));

    expect(merge.ignored).toEqual(["refund claim"]);
    expect(merge.player.run.flows.map((each) => each.verdict)).toEqual(["proved", "proved", "proved"]);
  });

  it("keeps the other variations with a claim that was reworded", () => {
    const changed: ProvenFlow = { ...flow("pay", "card", "pay-web-1"), scenario: { group: "a member pays", name: "card" } };
    const merge = mergeProofs(readPlayer(playerOf(old())), readPlayer(playerOf(run([changed], "bbb"))));

    expect(merge.player.run.flows.slice(0, 2).map((each) => each.scenario?.group)).toEqual(["a member pays", "a member pays"]);
  });
});
