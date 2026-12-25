import type { TestResult } from "@playwright/test/reporter";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gathered, safeName } from "../src/gather";
import { partsOf } from "../src/parts";
import { htmlName, shotName } from "../src/shots";
import { describe, expect, it } from "vitest";
import { aboutRun, flowName, provenFlow, runFolderName } from "../src/folder";
import { waitBeforeNext } from "../src/hold";
import { placed, traceMark } from "../src/place";
import { descriptionOf, forkOf, paramsOf, shownOf, titleFieldOf, titleOf, withForks } from "../src/scenarios";
import { playerOf, readPlayer } from "../src/player";
import { summaryOf } from "../src/summary";
import type { ProofRecord, ProofRun, ProvenFlow } from "../src/types";

const proved: ProvenFlow = provenFlow({
  flow: "open-the-home-page",
  title: "a visitor opens the home page",
  project: "web",
  status: "passed",
  expected: "passed",
  record: {
    shown: "visitor",
    actors: ["visitor"],
    traces: [],
    events: [
      { at: 0.4, kind: "step", text: "Open the home page" },
      { at: 1.1, kind: "check", text: "The heading shows" },
    ],
  },
  video: "open-the-home-page-web-1-visitor.webm",
  extraVideos: [],
});

const failed: ProvenFlow = provenFlow({
  flow: "held-steps",
  title: "a step breaks",
  project: "selftest",
  status: "failed",
  expected: "passed",
  error: "expected 2, got 1",
  record: {
    shown: "visitor",
    actors: ["visitor"],
    traces: [],
    events: [
      { at: 0.5, kind: "step", text: "Press it again" },
      { at: 1.2, kind: "fail", text: "The count is two: expected 2" },
    ],
  },
  extraVideos: [],
});

const run: ProofRun = {
  against: "local",
  baseUrl: "http://localhost:3000",
  commit: "abc1234",
  startedAt: "2026-01-01T10:00:00.000Z",
  flows: [proved, failed],
};

describe("the hold", () => {
  it("waits out the rest of the half second", () => expect(waitBeforeNext(120, 500)).toBe(380));
  it("does not wait when the last change showed long enough", () => expect(waitBeforeNext(900, 500)).toBe(0));
});

describe("a flow's ending", () => {
  it("fails at the moment of the failed check", () => {
    expect(failed.verdict).toBe("failed");
    expect(failed.failedAt).toBe(1.2);
  });
  it("is named after its spec file", () => {
    expect(flowName("/repo/flows/web/open-the-home-page.proof.ts")).toBe("open-the-home-page");
  });
  it("lives in a folder named for the minute, the deployment and what it is of", () => {
    expect(runFolderName(new Date(2026, 11, 3, 9, 5), "staging", aboutRun(undefined, ["checkout", "checkout"]))).toBe("2026-12-03-0905-staging-checkout");
    expect(aboutRun(undefined, ["checkout", "refund"])).toBe("2-flows");
    expect(aboutRun("Checkout with PayPal", ["checkout", "refund"])).toBe("checkout with paypal");
  });
});

describe("the player and summary", () => {
  it("carries the run inline without closing its script early", () => {
    const html = playerOf({ ...run, commit: "</script><b>" });
    expect(html).not.toContain("</script><b>");
  });
  it("carries its videos inside, so the file alone plays them", () => {
    const html = playerOf(run, { media: [{ file: "a.webm", base64: "GkXfow==" }] });
    expect(html).toContain("GkXfow==");
    expect(readPlayer(html).media).toEqual([{ file: "a.webm", base64: "GkXfow==" }]);
  });
  it("leads with how many flows were proved", () => {
    expect(playerOf(run)).toContain("<h1>1 proved, 1 failed</h1>");
    expect(playerOf(run)).toContain("<title>✕ 1 of 2 failed · local</title>");
    expect(summaryOf(run)).toContain("✕ **a step breaks** (selftest): failed at 0:02. The count is two: expected 2");
  });
  it("carries its HTML captures inside, without closing its script early", () => {
    const html = playerOf(run, { pages: [{ file: "snaps/a-001.html", html: "<p>x</p></script><b>" }] });
    expect(html).not.toContain("</script><b>");
    expect(readPlayer(html).pages).toEqual([{ file: "snaps/a-001.html", html: "<p>x</p></script><b>" }]);
  });
  it("is read without scripts: the result, the steps, the checks, a picture, and what to do", () => {
    const pictured: ProvenFlow = { ...failed, events: failed.events.map((event) => ({ ...event, shot: "shots/a.png" })) };
    const html = playerOf({ ...run, flows: [proved, pictured] }, { pictures: [{ file: "shots/a.png", data: "data:image/png;base64,AAAA" }] });
    const plain = html.slice(html.indexOf("<body"), html.indexOf("<script"));
    for (const said of ["1 proved, 1 failed", "a visitor opens the home page", "Open the home page", "The heading shows", "expected 2", "ownload"]) expect(plain).toContain(said);
    expect(plain).toContain('src="data:image/png;base64,AAAA"');
  });
});

describe("rows the test adds", () => {
  it("start the flow's trail and are counted apart in the summary", () => {
    const noted: ProvenFlow = provenFlow({
      flow: "pay",
      title: "a member pays",
      project: "web",
      status: "passed",
      expected: "passed",
      record: {
        shown: "member",
        actors: ["member"],
        traces: [],
        events: [{ at: 0.2, kind: "step", text: "Pay" }],
        lane: [{ at: "2026-01-01T10:00:01.000Z", step: 0, name: "payment_settled", source: "test" }],
      },
      extraVideos: [],
    });
    expect(noted.trail.map((row) => row.name)).toEqual(["payment_settled"]);
    expect(summaryOf({ ...run, flows: [noted] })).toContain("server not read, 1 noted by the test");
  });
});

describe("placing server rows", () => {
  const events = [
    { at: 0.2, kind: "step" as const, text: "Open" },
    { at: 1.5, kind: "step" as const, text: "Save" },
  ];
  const zeroAt = Date.parse("2026-01-01T10:00:00.000Z");

  it("uses the step's trace id first, and a sibling row's request", () => {
    const rows = placed(
      [
        { at: "2026-01-01T10:00:09.000Z", name: "save", traceId: "b", requestId: "r1" },
        { at: "2026-01-01T10:00:09.500Z", name: "notify", requestId: "r1" },
      ],
      events,
      zeroAt,
      0,
      [{ step: 0, traceId: "a" }, { step: 1, traceId: "b" }],
    );
    expect(rows.map((row) => row.step)).toEqual([1, 1]);
  });

  it("falls back to time, after the server clock's offset", () => {
    const rows = placed([{ at: "2026-01-01T10:00:02.000Z", name: "open" }], events, zeroAt, 1_000);
    expect(rows[0]).toMatchObject({ step: 0, matched: "time", at: "2026-01-01T10:00:01.000Z" });
  });

  it("keeps a traced row inside its step when the server's clock is only known to about half a second", () => {
    const at = (time: string, step: number, offset: number): string =>
      placed([{ at: time, name: "save", traceId: "a" }], events, zeroAt, offset, [{ step, traceId: "a" }])[0]!.at.slice(17, 23);
    expect(at("2026-01-01T10:01:01.900Z", 0, 60_000)).toBe("01.499");
    expect(at("2026-01-01T10:01:01.200Z", 1, 60_000)).toBe("01.500");
    expect(at("2026-01-01T10:01:05.000Z", 0, 60_000)).toBe("05.000");
    expect(at("2026-01-01T10:00:01.900Z", 0, 0)).toBe("01.900");
  });

  it("keeps what came before the first step out of the first step", () => {
    expect(placed([{ at: "2026-01-01T10:00:00.100Z", name: "sign in" }], events, zeroAt, 0)[0]?.step).toBe(-1);
  });

  it("leaves out rows that carry another proof's trace, and their siblings", () => {
    const rows = placed(
      [
        { at: "2026-01-01T10:00:02.000Z", name: "theirs", traceId: `${traceMark}ffff`, requestId: "r1" },
        { at: "2026-01-01T10:00:02.000Z", name: "theirs too", requestId: "r1" },
        { at: "2026-01-01T10:00:02.000Z", name: "a trace of the server's own", traceId: "abcd" },
      ],
      events,
      zeroAt,
      0,
      [{ step: 0, traceId: `${traceMark}aaaa` }],
    );
    expect(rows.map((row) => [row.name, row.matched])).toEqual([["a trace of the server's own", "time"]]);
  });
});

describe("the files of a proof", () => {
  /** A run folder in which a test left these files and this record. */
  function left(files: Record<string, string>, record: Partial<ProofRecord>): { run: string; parts: string } {
    const run: string = mkdtempSync(join(tmpdir(), "proof-run-"));
    const parts: string = join(run, "parts");
    const mine: string = partsOf(parts, "t1", 0);
    mkdirSync(mine, { recursive: true });
    for (const [name, content] of Object.entries(files)) writeFileSync(join(mine, name), content);
    writeFileSync(join(mine, "proof.json"), JSON.stringify({ shown: "ada", events: [], actors: ["ada"], traces: [], ...record }));
    return { run, parts };
  }
  const result = { retry: 0, attachments: [] } as unknown as TestResult;

  it("move into the run folder under the flow's name, beside the moment they show", () => {
    const { run, parts } = left(
      { [shotName(0)]: "one", [shotName(2)]: "three", [htmlName(2)]: "<p>", "proof-film-01.webm": "film" },
      {
        events: [
          { at: 0.4, kind: "step", text: "Open the page", shot: shotName(0) },
          { at: 1.1, kind: "check", text: "The heading shows", shot: shotName(1) },
          { at: 2.4, kind: "snapshot", text: "Card typed in", shot: shotName(2), html: htmlName(2), also: [{ page: 1, shot: shotName(0) }] },
        ],
        clips: [
          { file: "proof-film-01.webm", actor: "ada", label: "ada", from: 0 },
          { file: "proof-film-02.webm", actor: "../eve", label: "../eve", from: 1 },
        ],
      },
    );
    const found = gathered(run, parts, "t1", result, "home-web-1");

    expect(found?.record.events).toEqual([
      { at: 0.4, kind: "step", text: "Open the page", shot: "shots/home-web-1-001.png" },
      { at: 1.1, kind: "check", text: "The heading shows" },
      { at: 2.4, kind: "snapshot", text: "Card typed in", shot: "shots/home-web-1-003.png", html: "snaps/home-web-1-003.html", also: [{ page: 1, shot: "shots/home-web-1-001.png" }] },
    ]);
    expect(readFileSync(join(run, "shots/home-web-1-003.png"), "utf8")).toBe("three");
    expect(found?.video).toBe("home-web-1-1-ada.webm");
    expect(readFileSync(join(run, "home-web-1-1-ada.webm"), "utf8")).toBe("film");
    expect(found?.record.clips?.[1]).toEqual({ actor: "../eve", label: "../eve", from: 1, missing: "The recording was cut off with the test." });
    expect(existsSync(partsOf(parts, "t1", 0))).toBe(false);
  });

  it("are read from the attachments when there is no folder, and not moved", () => {
    const run: string = mkdtempSync(join(tmpdir(), "proof-run-"));
    const from: string = join(mkdtempSync(join(tmpdir(), "proof-results-")), "ada.webm");
    writeFileSync(from, "film");
    const body: Buffer = Buffer.from(JSON.stringify({ shown: "ada", events: [], actors: ["ada"], traces: [] }));
    const attached = { retry: 0, attachments: [{ name: "proof.json", contentType: "application/json", body }, { name: "ada.webm", contentType: "video/webm", path: from }] } as TestResult;

    expect(gathered(run, join(run, "parts"), "t1", attached, "home-web-1")?.video).toBe("home-web-1-ada.webm");
    expect(existsSync(from)).toBe(true);
  });

  it("have names that are safe on any system", () => {
    expect(safeName("../Ada Löve/lace: <3>")).toBe("Ada-Löve-lace-3");
    expect(safeName("///")).toBe("proof");
  });
});

describe("variations of one claim", () => {
  function variation(name: string, steps: string[], passed = true): ProvenFlow {
    return provenFlow({
      flow: "member-pays",
      title: `a member pays › ${name}`,
      project: "web",
      status: passed ? "passed" : "failed",
      expected: "passed",
      ...(!passed && { error: "declined" }),
      record: {
        shown: "member",
        actors: ["member"],
        traces: [],
        scenario: {
          group: "a member pays",
          name,
          title: name === "paypal" ? "Pay With PayPal" : "Pay With a Visa Test Card",
          description: name === "paypal" ? "The member pays with PayPal." : "The member pays with a card.",
          params: { method: name },
        },
        events: [...steps.map((text, at) => ({ at, kind: "step" as const, text })), ...(passed ? [{ at: steps.length, kind: "check" as const, text: "It is paid" }] : [])],
      },
      extraVideos: [],
    });
  }
  const card = variation("card", ["Open plans", "Choose Pro", "Pay by card"]);
  const paypal = variation("paypal", ["Open plans", "Choose Pro", "Pay with PayPal"], false);

  it("turn a table entry into text to show", () => {
    expect(paramsOf({ method: "card", tries: 2, nested: { a: 1 }, none: null })).toEqual({
      method: "card",
      tries: "2",
    });
    expect(paramsOf("paypal")).toBeUndefined();
    expect(paramsOf({})).toBeUndefined();
  });
  it("keep a description apart from the other fields", () => {
    expect(descriptionOf({ description: "  Pay with PayPal  ", method: "paypal" })).toBe("Pay with PayPal");
    expect(descriptionOf({ method: "paypal" })).toBeUndefined();
    expect(paramsOf({ description: "Pay with PayPal", method: "paypal" })).toEqual({ method: "paypal" });
  });

  it("turn a key into a readable title, and read an explicit one", () => {
    expect(titleOf("caller-is-not-allowed")).toBe("Caller Is Not Allowed");
    expect(titleOf("too_long")).toBe("Too Long");
    expect(titleOf("payWithPaypal")).toBe("Pay With Paypal");
    expect(titleFieldOf({ title: "  Pay With PayPal ", method: "paypal" })).toBe("Pay With PayPal");
    expect(paramsOf({ title: "Pay With PayPal", method: "paypal" })).toEqual({ method: "paypal" });
  });

  it("fork at the first step they don't share", () => {
    expect(forkOf([card, paypal])).toBe(2);
    expect(forkOf([card, variation("again", ["Open plans", "Choose Pro", "Pay by card"])])).toBeUndefined();
    expect(forkOf([card, variation("short", ["Open plans"])])).toBe(1);
    expect(forkOf([card])).toBeUndefined();
  });

  it("are shown together where the first ran, and marked with the fork", () => {
    const flows = withForks([card, proved, paypal]);
    expect(flows.map((flow) => flow.scenario?.forksAt)).toEqual([2, undefined, 2]);
    const shown = shownOf(flows);
    expect(shown.map((each) => ("group" in each ? each.flows.length : each.flow.title))).toEqual([
      2,
      "a visitor opens the home page",
    ]);
  });

  it("are summarised under their claim", () => {
    const text = summaryOf({ ...run, flows: withForks([card, paypal]) });
    expect(text).toContain("- **a member pays** (web): 1 of 2 variations proved, forking at step 3.");
    expect(text).toContain("  - ✓ **Pay With a Visa Test Card: The member pays with a card.** (web): proved.");
    expect(text).toContain("    - Held: It is paid");
    expect(text).toContain("  - ✕ **Pay With PayPal: The member pays with PayPal.** (web): failed");
  });

  it("are kept apart when they come from different files", () => {
    const other: ProvenFlow = { ...card, flow: "other-file" };
    expect(shownOf([card, other])).toHaveLength(2);
  });
});

describe("the opening card's data", () => {
  it("keeps the description and the load time left out of the video", () => {
    const flow = provenFlow({
      flow: "f",
      title: "t",
      description: "What it shows.",
      project: "web",
      status: "passed",
      expected: "passed",
      record: { shown: "a", actors: ["a"], traces: [], events: [], loadSeconds: 6.4 },
      extraVideos: [],
    });
    expect(flow).toMatchObject({ description: "What it shows.", loadSeconds: 6.4 });
  });
});
