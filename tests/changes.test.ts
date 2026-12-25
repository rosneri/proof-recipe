import { describe, expect, it } from "vitest";
import { beforeOf, changesOf } from "../src/changes";
import type { ProofEvent, ProvenFlow } from "../src/types";

/** "> x" is a step, "+ x" a check that held, "- x" one that did not. */
function proof(verdict: ProvenFlow["verdict"], ...said: string[]): ProvenFlow {
  const kinds: Record<string, ProofEvent["kind"]> = { ">": "step", "+": "check", "-": "fail" };
  return { flow: "a", title: "a", project: "web", verdict, extraVideos: [], trail: [], trailRead: false, events: said.map((text, at) => ({ at, kind: kinds[text[0]!]!, text: text.slice(2) })) };
}

describe("what is different between two recordings", () => {
  it("says which checks are new, gone, or came out another way", () => {
    const { said, lines, before, now } = changesOf(proof("proved", "> One", "+ A", "+ B", "+ C"), proof("failed", "> One", "- A", "+ D", "+ B"));
    expect(said).toBe("Proved before, failed now");
    expect(lines).toEqual(["fails now: A", "new: D", "gone, or not reached now: C"]);
    expect([before, now]).toEqual([{ 3: "gone, or not reached now" }, { 1: "held before", 2: "new" }]);
  });

  it("doesn't call a check new that a failed recording never came to", () => {
    expect(changesOf(proof("failed", "- A"), proof("proved", "+ A", "+ B")).lines).toEqual(["holds now: A", "new, or not reached before: B"]);
  });

  it("knows what a recording that broke off went past, and says so of steps too", () => {
    const { lines, now, missing } = changesOf(proof("failed", "> One", "+ A", "> Two", "- B"), proof("proved", "> One", "+ New", "+ A", "> Between", "> Two", "+ B", "+ Last", "> Three"));
    expect(lines).toEqual(["holds now: B", "new: New", "new, or not reached before: Last"]);
    expect(now).toEqual({ 1: "new", 5: "failed before", 6: "new, or not reached before" });
    expect(missing).toEqual([null, "No such step before", null, "Not reached before, or no such step"]);
  });

  it("says nothing held in a recording from before 1.0.0", () => {
    const { said, lines } = changesOf({ ...proof("proved", "+ A"), old: true }, proof("failed", "- A"));
    expect(said).toBe("Made before 1.0.0, when a check that was false could look proved, and failed now");
    expect(lines).toEqual(["the same checks came out the same"]);
  });

  it("says on which try it was proved before", () => {
    expect(changesOf({ ...proof("proved", "+ A"), tries: 2 }, proof("proved", "+ A")).said).toBe("Proved on the 2nd try before, proved now");
  });

  it("pairs checks of one name in their order, and leaves out tries that were made again", () => {
    expect(changesOf(proof("proved", "+ A", "+ A"), proof("proved", "+ A", "+ A", "+ A")).lines).toEqual(["new: A (2 before, 3 now)"]);
    expect(changesOf(proof("proved", "+ A"), proof("proved", "- A", "+ A")).lines).toEqual(["the same checks came out the same"]);
    expect(changesOf(proof("proved", "+ A"), proof("proved", "+ A")).said).toBe("Proved before and now");
  });

  it("puts the same step beside the same step, whatever came between", () => {
    const { steps } = changesOf(proof("proved", "> Open", "> Fill in", "> Send"), proof("proved", "> Open", "> Pick", "> Fill in", "> Send", "> Read"));
    expect(steps).toEqual([[0, 0], [null, 1], [1, 2], [2, 3], [null, 4]]);
    expect(changesOf(proof("proved", "> Open", "> Pay"), proof("proved", "> Pay", "> Open")).missing).toContain("At another place now");
    expect(changesOf(proof("proved"), proof("proved", "> Open")).steps).toEqual([[null, 0]]);
  });

  it("finds the recording before right behind the proof, past its earlier tries", () => {
    const [now, tried, before, other] = [proof("proved"), { ...proof("failed"), triedAgain: true as const }, { ...proof("failed"), triedAgain: true as const, before: true as const }, proof("proved")];
    expect(beforeOf([now, tried, before, other], now)).toBe(before);
    expect(beforeOf([other, now, tried, before], other)).toBeUndefined();
  });
});
