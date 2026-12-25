import { describe, expect, it } from "vitest";
import {
  mermaidOf,
  pagesMermaid,
  pagesOf,
  pagesSvg,
  routeOf,
  sequenceMermaid,
  sequenceOf,
  sequenceSvg,
} from "../src/diagram";
import { provenFlow } from "../src/folder";
import { playerOf } from "../src/player";
import { summaryOf } from "../src/summary";
import type { ProvenFlow } from "../src/types";

const at = (second: number): string => new Date(Date.parse("2026-01-01T10:00:00.000Z") + second * 1000).toISOString();
const app = "https://shop.test";

/** A member buys a plan, then an admin sees the order: two actors, a redirect, server and test rows. */
const bought: ProvenFlow = {
  ...provenFlow({
    flow: "member-buys-a-plan",
    title: "a member buys a plan and the admin sees the order",
    project: "web",
    status: "passed",
    expected: "passed",
    record: {
      shown: "member",
      actors: ["member", "admin"],
      traces: [],
      events: [
        { at: 0.5, kind: "step", text: "Pick the Pro plan", takenAt: at(0.5), actor: "member", shot: "shots/a-001.png" },
        { at: 3, kind: "step", text: "Pay with the test card", takenAt: at(3), actor: "member", shot: "shots/a-002.png" },
        { at: 5, kind: "check", text: "The receipt shows", takenAt: at(5), shot: "shots/a-003.png" },
        { at: 7, kind: "step", text: "Admin opens Orders", takenAt: at(7), actor: "admin", shot: "shots/a-004.png" },
        { at: 9, kind: "check", text: "The new order is listed", takenAt: at(9) },
      ],
      lane: [{ at: at(4.2), step: 1, name: "stripe_charge", effect: "write", source: "test", outcome: "done" }],
      visits: [
        { at: 0.6, takenAt: at(0.6), actor: "member", url: `${app}/plans`, step: 0 },
        { at: 1.5, takenAt: at(1.5), actor: "member", url: `${app}/checkout`, step: 0 },
        {
          at: 4.5,
          takenAt: at(4.5),
          actor: "member",
          url: `${app}/receipt/1042`,
          step: 1,
          redirects: [`${app}/checkout/confirm`],
        },
        { at: 7.2, takenAt: at(7.2), actor: "admin", url: `${app}/admin/orders`, step: 2 },
      ],
    },
    extraVideos: [],
  }),
  trail: [
    { at: at(0.7), step: 0, name: "plans.list", effect: "read" },
    { at: at(3.5), step: 1, name: "checkout.create", effect: "write", outcome: "ok" },
    { at: at(4.2), step: 1, name: "stripe_charge", effect: "write", source: "test", outcome: "done" },
    { at: at(4.4), step: 1, name: "order_created", effect: "write" },
    { at: at(7.3), step: 2, name: "orders.list", effect: "read" },
    { at: at(7.4), step: 2, name: "users.get", effect: "read" },
  ],
  trailRead: true,
};

describe("routes", () => {
  it("fold ids, so pages of the same kind share a node", () => {
    expect(routeOf("https://shop.test/orders/1042?tab=items")).toBe("/orders/:id");
    expect(routeOf("https://shop.test/u/3f2a9c1e-1111-4222-8333-444455556666")).toBe("/u/:id");
    expect(routeOf("https://pay.test/3ds", "https://shop.test")).toBe("pay.test/3ds");
  });
});

describe("the sequence diagram", () => {
  const seq = sequenceOf(bought);

  it("has a lifeline per actor that took part, then the app and the test", () => {
    expect(seq.lifelines).toEqual(["member", "admin", "app", "test"]);
  });

  it("draws each step's work from the actor who acted, in time order", () => {
    expect(seq.bands.map((band) => band.actor)).toEqual(["member", "member", "admin"]);
    expect(seq.bands[1]?.items.map((item) => (item.kind === "check" ? `✓ ${item.text}` : `${item.from}>${item.to} ${item.text}`))).toEqual([
      "member>app checkout.create · write",
      "test>test stripe_charge · write",
      "member>app order_created · write",
      "member>app opens /receipt/:id via /checkout/confirm",
      "✓ The receipt shows",
    ]);
  });

  it("folds a step's reads into one arrow", () => {
    const admin = seq.bands[2]?.items.filter((item) => item.kind === "message").map((item) => item.kind === "message" && item.text);
    expect(admin).toEqual(["opens /admin/orders", "2 reads · orders.list, users.get"]);
  });

  it("writes Mermaid that names the step and escapes what Mermaid reads as syntax", () => {
    const text = sequenceMermaid({
      lifelines: ["member", "app"],
      bands: [{ number: 0, title: "Pay; then #check", at: 1, time: "0:01", actor: "member", items: [] }],
    });
    expect(text).toContain("participant p0 as member");
    expect(text).toContain("Note over p0,p1: 1 · Pay#59; then #35;check (0:01)");
  });

  it("draws SVG whose parts seek the video", () => {
    const svg = sequenceSvg(seq);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain('data-at="3"');
    expect(sequenceSvg(sequenceOf({ ...bought, events: [{ at: 0, kind: "step", text: "<b>" }] }))).toContain("&lt;b&gt;");
  });
});

describe("the page map", () => {
  const lanes = pagesOf(bought);

  it("has a lane per actor with the pages in the order they were reached", () => {
    expect(lanes.map((lane) => [lane.actor, lane.nodes.map((node) => node.route)])).toEqual([
      ["member", ["/plans", "/checkout", "/receipt/:id"]],
      ["admin", ["/admin/orders"]],
    ]);
  });

  it("labels each move with its step and keeps the redirects it went through", () => {
    expect(lanes[0]?.edges.map((edge) => [edge.label, edge.redirects])).toEqual([
      ["1 · Pick the Pro plan", []],
      ["2 · Pay with the test card", ["/checkout/confirm"]],
    ]);
  });

  it("puts the shown actor's screenshots and each check on the page they happened on", () => {
    expect(lanes[0]?.nodes.map((node) => node.shot)).toEqual([undefined, "shots/a-002.png", "shots/a-003.png"]);
    expect(lanes[0]?.nodes[2]?.checks).toEqual([{ text: "The receipt shows", ok: true, at: expect.any(Number) }]);
    expect(lanes[1]?.nodes[0]?.checks).toEqual([{ text: "The new order is listed", ok: true, at: expect.any(Number) }]);
  });

  it("writes Mermaid with dotted edges for redirects, and SVG with the pictures given", () => {
    expect(pagesMermaid(lanes)).toContain('p0_1 -. "2 · Pay with the test card via /checkout/confirm" .-> p0_2');
    expect(pagesSvg(lanes, { "shots/a-002.png": "data:image/png;base64,AAAA" })).toContain('href="data:image/png;base64,AAAA"');
  });
});

describe("the diagrams in the run's files", () => {
  it("go into summary.md as Mermaid and into the player as SVG", () => {
    const run = { against: "local", baseUrl: app, commit: "abc", startedAt: at(0), flows: [bought] };
    expect(summaryOf(run)).toContain("## Diagrams");
    expect(mermaidOf(bought).match(/```mermaid/g)).toHaveLength(2);
    const html = playerOf(run);
    const about = JSON.parse(/id="about">([^<]*)</.exec(html)![1]!) as { diagrams: Array<{ svg: string }> };
    expect(about.diagrams.length).toBeGreaterThan(0);
    expect(html).not.toMatch(/id="about">[^<]*<svg/);
  });
});

describe("the player's script", () => {
  it("parses, with the diagrams beside the rest of the player", () => {
    const run = { against: "local", baseUrl: app, commit: "abc", startedAt: at(0), flows: [bought] };
    const html = playerOf(run);
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((match) => match[1] ?? "");
    for (const script of scripts) expect(() => new Function(script)).not.toThrow();
  });
});
