import { describe, expect, it } from "vitest";
import { clockOf, clockText, failedAt, seenAt } from "../src/clock";
import type { ProofEvent } from "../src/types";

const events: ProofEvent[] = [
  { at: 0, kind: "step", text: "Open it" },
  { at: 1, kind: "check", text: "It shows" },
  { at: 1, kind: "check", text: "x".repeat(400) },
  { at: 2, kind: "step", text: "Save it" },
  { at: 3, kind: "fail", text: "It is saved" },
];

describe("the clock a proof is watched by", () => {
  it("stands still at each check long enough to read it, and counts that", () => {
    const { holds, moments } = clockOf({ events });
    expect(holds).toEqual([
      { at: 1, for: 1.4, event: 1 },
      { at: 1, for: 7, event: 2 },
      { at: 3, for: 1.4, event: 4 },
    ]);
    // Two checks at one moment of the recording are read one after the other.
    expect(moments.map((each) => Math.round(each * 10) / 10)).toEqual([0, 1, 2.4, 10.4, 11.4]);
  });

  it("gives a moment of the recording the same time wherever it is written", () => {
    const clock = clockOf({ events });
    expect(seenAt(clock, 0.5)).toBe(0.5);
    expect(seenAt(clock, 2)).toBeCloseTo(clock.moments[3]!);
    expect(failedAt({ events, failedAt: 3 })).toBe("0:11");
    expect(failedAt({ events })).toBeUndefined();
  });

  it("does not stand still at a try that failed before its check held", () => {
    const tried: ProofEvent[] = [{ at: 1, kind: "fail", text: "It is saved" }, { at: 2, kind: "check", text: "It is saved" }];
    expect(clockOf({ events: tried }).holds.map((hold) => hold.event)).toEqual([1]);
  });

  it("is written in minutes and seconds", () => {
    expect([0, 9.99, 42, 727].map(clockText)).toEqual(["0:00", "0:09", "0:42", "12:07"]);
  });
});
