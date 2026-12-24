import { describe, expect, it } from "vitest";
import { headlineOf, nothingChecked, runFails, saidOf, verdictOf } from "../src/result";
import type { ProofEvent, ProvenFlow, Verdict } from "../src/types";

const check: ProofEvent = { at: 1, kind: "check", text: "It is saved" };
const fail: ProofEvent = { at: 2, kind: "fail", text: "It is saved" };
const broke: ProofEvent = { at: 2, kind: "fail", text: "The page crashed.", outside: true };
const step: ProofEvent = { at: 0, kind: "step", text: "Save" };

function flow(verdict: Verdict, more: Partial<ProvenFlow> = {}): ProvenFlow {
  return { flow: "f", title: "t", project: "web", verdict, extraVideos: [], events: [], trail: [], trailRead: false, ...more };
}

describe("what a proof comes to", () => {
  const of = (status: Parameters<typeof verdictOf>[0]["status"], events: ProofEvent[], expected: "passed" | "failed" | "skipped" = "passed", error?: string): Verdict =>
    verdictOf({ status, events, expected, ...(error && { error }) });

  it("is proved only when a check held and nothing broke", () => {
    expect(of("passed", [step, check])).toBe("proved");
    expect(of("passed", [step])).toBe("unchecked");
    expect(of("failed", [step], "passed", `Error: ${nothingChecked} Say what`)).toBe("unchecked");
    expect(of("passed", [step, fail, { ...check, text: "Another" }])).toBe("failed");
    expect(of("failed", [step, check])).toBe("failed");
    expect(of("timedOut", [step, check])).toBe("failed");
  });
  it("tells a known failure from one that broke on the way or held after all", () => {
    expect(of("failed", [fail], "failed")).toBe("known");
    expect(of("failed", [broke], "failed")).toBe("failed");
    expect(of("passed", [check], "failed")).toBe("failed");
  });
  it("tells skipped, never started and cut off apart", () => {
    expect(of("skipped", [], "skipped")).toBe("skipped");
    expect(of("skipped", [])).toBe("unrun");
    expect(of("unrun", [])).toBe("unrun");
    expect(of("interrupted", [step, check])).toBe("stopped");
  });
});

describe("a run's headline", () => {
  it("counts each proof once, by its last try", () => {
    const flows = [flow("proved", { tries: 2 }), flow("failed", { tries: 1, triedAgain: true }), flow("unrun")];
    expect(headlineOf(flows)).toBe("1 proved, 1 did not run");
    expect(saidOf(flows[0]!).label).toBe("Proved on the 2nd try");
    expect(runFails(flows)).toBe(true);
    expect(runFails(flows.slice(0, 2))).toBe(false);
  });
  it("says so when nothing was proved", () => expect(headlineOf([flow("skipped"), flow("skipped")])).toBe("Nothing was proved, 2 skipped"));
});
