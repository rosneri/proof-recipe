import { describe, expect, it } from "vitest";
import { clockOf, clockText, failedAt, seenAt } from "../src/clock";
import type { ProofEvent, Touch } from "../src/types";

const slow: ProofEvent[] = [
  { at: 0, kind: "step", text: "Open it" },
  { at: 3, kind: "check", text: "It shows" },
  { at: 3, kind: "check", text: "x".repeat(400) },
  { at: 5, kind: "step", text: "Save it" },
  { at: 7, kind: "fail", text: "It is saved" },
];

describe("the clock a proof is watched by", () => {
  it("stands still at each check long enough to read it, and counts that", () => {
    const { holds, moments } = clockOf({ events: slow });
    expect(holds).toEqual([
      { at: 3.1, seen: 3.1, for: 0.8, event: 1 },
      { at: 3.1, seen: expect.closeTo(3.9), for: 3.5, event: 2 },
      { at: 7.1, seen: expect.closeTo(11.4), for: 0.8, event: 4 },
    ]);
    // Two checks at one moment of the recording are read one after the other.
    expect(moments.map((each) => Math.round(each * 10) / 10)).toEqual([0, 3.1, 3.9, 9.3, 11.4]);
  });

  it("gives a step or a hint the time it lacks to be read, with the clicks in it", () => {
    const click = (at: number): Touch => ({ at, page: 0, kind: "click", x: at / 10, y: 0.5 });
    const said: ProofEvent[] = [{ at: 0, kind: "step", text: "Open it" }, { at: 0.1, kind: "hint", text: "A wrong password must not sign her in" }, { at: 0.2, kind: "step", text: "Save it" }, { at: 0.4, kind: "check", text: "It is saved" }, { at: 0.5, kind: "step", text: "The last one" }];
    const holds = clockOf({ events: said, touches: [click(0.25), click(0.3)] }).holds.map((each) => [each.event, each.touch, each.for]);
    expect(holds).toEqual([[0, undefined, 0.7], [1, undefined, 1.2], [undefined, 0, 0.5], [undefined, 1, 0.5], [3, undefined, 0.8]]);
  });

  it("gives a moment of the recording the same time wherever it is written", () => {
    const clock = clockOf({ events: slow });
    expect(seenAt(clock, 0.5)).toBe(0.5);
    expect(seenAt(clock, 5)).toBeCloseTo(clock.moments[3]!);
    expect(failedAt({ events: slow, failedAt: 7 })).toBe("0:11");
    expect(failedAt({ events: slow })).toBeUndefined();
  });

  it("stands on a check once it is on film, but never past a click or another page", () => {
    const next = (at: number): number => clockOf({ events: [{ at: 1, kind: "check", text: "It shows" }], cuts: [{ at, page: 1 }] }).holds[0]!.at;
    expect(next(3)).toBeCloseTo(1.1);
    expect(next(1.09)).toBeCloseTo(1.05);
    expect(next(1.01)).toBe(1);
  });

  it("stands still at each click, before what it led to", () => {
    const click = (at: number, x: number, more: Partial<Touch> = {}): Touch => ({ at, page: 0, kind: "click", x, y: 0.5, ...more });
    const { holds, moments } = clockOf({ events: [{ at: 0, kind: "step", text: "Save it" }, { at: 1, kind: "check", text: "Saved" }], touches: [click(0.5, 0.2), click(0.7, 0.4)] });
    expect(holds.map(({ touch, event, seen }) => [touch, event, Math.round(seen * 10) / 10])).toEqual([[0, undefined, 0.5], [1, undefined, 1.2], [undefined, 1, 2.1]]);
    expect(moments[1]).toBeCloseTo(2.1);
  });

  it("does not stand still at a try that failed before its check held", () => {
    const tried: ProofEvent[] = [{ at: 1, kind: "fail", text: "It is saved" }, { at: 2, kind: "check", text: "It is saved" }];
    expect(clockOf({ events: tried }).holds.map((hold) => hold.event)).toEqual([1]);
  });

  it("is written in minutes and seconds", () => {
    expect([0, 9.99, 42, 727].map(clockText)).toEqual(["0:00", "0:09", "0:42", "12:07"]);
  });
});

describe("the clock of an exported video", () => {
  it("stands only briefly on a check that held, and long enough on a failure", () => {
    expect(clockOf({ events: slow }, 0.8).holds.map((hold) => hold.for)).toEqual([0.8, 0.8, 0.8]);
    const clicked: Touch = { at: 0.5, page: 0, kind: "click", x: 0.5, y: 0.5 };
    expect(clockOf({ events: [{ at: 0, kind: "step", text: "Save it" }, { at: 1, kind: "step", text: "Again" }], touches: [clicked] }, 0.8).holds).toEqual([]);
    expect(clockOf({ events: [{ at: 1, kind: "fail", text: "x".repeat(400) }] }, 0.8).holds[0]!.for).toBe(3.5);
    expect(clockOf({ events: [{ at: 1, kind: "fail", text: "No" }] }, 5).holds[0]!.for).toBe(5);
    const own = { events: [{ at: 1, kind: "check" as const, text: "Yes", pause: 4 }] };
    expect([clockOf(own, 1.5).holds[0]!.for, clockOf(own).holds[0]!.for]).toEqual([4, 4]);
  });
});
