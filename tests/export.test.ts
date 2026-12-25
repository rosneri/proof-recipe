import { describe, expect, it } from "vitest";
import { clockOf } from "../src/clock";
import { exportNameOf, exportPageOf, framesOf, layoutSource } from "../src/export";
import { provenFlow } from "../src/folder";
import type { ProofEvent, ProvenFlow } from "../src/types";
import { webmOf, type EncodedFrame } from "../src/webm";

interface Element {
  id: number;
  start: number;
  dataStart: number;
  end: number;
}

function vint(bytes: Uint8Array, at: number, keepMarker: boolean): { value: number; length: number } {
  const first = bytes[at] ?? 0;
  let length = 1;
  while (length <= 8 && !(first & (0x80 >> (length - 1)))) length += 1;
  let value = keepMarker ? first : first & (0xff >> length);
  for (let index = 1; index < length; index += 1) value = value * 256 + (bytes[at + index] ?? 0);
  return { value, length };
}

/** The elements directly inside bytes[from, to). */
function children(bytes: Uint8Array, from: number, to: number): Element[] {
  const out: Element[] = [];
  for (let at = from; at < to; ) {
    const id = vint(bytes, at, true);
    const size = vint(bytes, at + id.length, false);
    const dataStart = at + id.length + size.length;
    out.push({ id: id.value, start: at, dataStart, end: dataStart + size.value });
    at = dataStart + size.value;
  }
  return out;
}

function uintOf(bytes: Uint8Array, element: Element): number {
  let value = 0;
  for (let at = element.dataStart; at < element.end; at += 1) value = value * 256 + (bytes[at] ?? 0);
  return value;
}

const events: ProofEvent[] = [
  { at: 0.2, kind: "step", text: "Open it" },
  { at: 1, kind: "check", text: "It opened" },
  { at: 2, kind: "step", text: "Close it" },
];

describe("framesOf", () => {
  it("advances one recorded frame per exported frame away from checks", () => {
    const frames = framesOf({ events: [] }, 1, 25);
    expect(frames).toHaveLength(25);
    expect(frames[1]!.film).toBeCloseTo(0.04);
  });

  it("stands still at a check for as long as the player does, and is at real speed otherwise", () => {
    const { holds } = clockOf({ events });
    const hold = holds.find((each) => each.event === 1)!;
    const all: number = holds.reduce((total, each) => total + each.for, 0);
    const frames = framesOf({ events }, 3, 25);
    expect(Math.abs(frames.filter((each) => each.film === hold.at).length - hold.for * 25)).toBeLessThanOrEqual(1);
    expect(frames.length).toBeCloseTo((3 + all) * 25, 0);
    frames.slice(1).forEach((each, index) => expect(each.seen - frames[index]!.seen).toBeCloseTo(0.04, 1));
  });

  it("leaves every moment its time when it doesn't stand still", () => {
    const all: number = clockOf({ events }).holds.reduce((total, each) => total + each.for, 0);
    const frames = framesOf({ events }, 3, 25, false);
    expect(frames).toHaveLength(75);
    expect(frames.at(-1)!.seen).toBeCloseTo(2.96 + all);
  });
});

describe("webmOf", () => {
  const frame = (index: number, key: boolean): EncodedFrame => ({
    at: index * 40,
    key,
    data: Uint8Array.from([index, index, index]),
  });
  const frames = Array.from({ length: 120 }, (_, index) => frame(index, index % 50 === 0));
  const bytes = webmOf({ codec: "V_VP9", width: 1920, height: 1080, fps: 25 }, frames);
  const [header, segment] = children(bytes, 0, bytes.length);

  it("writes an EBML header for webm and one segment", () => {
    expect(header?.id).toBe(0x1a45dfa3);
    expect(new TextDecoder().decode(bytes.subarray(header!.dataStart, header!.end))).toContain("webm");
    expect(segment?.id).toBe(0x18538067);
    expect(segment?.end).toBe(bytes.length);
  });

  it("starts a cluster on each key frame and points the cues and seek head at the right places", () => {
    const top = children(bytes, segment!.dataStart, segment!.end);
    const clusters = top.filter((element) => element.id === 0x1f43b675);
    expect(clusters).toHaveLength(3);
    const cues = top.find((element) => element.id === 0x1c53bb6b)!;
    const positions = children(bytes, cues.dataStart, cues.end).map((point) => {
      const [time, track] = children(bytes, point.dataStart, point.end);
      const cluster = children(bytes, track!.dataStart, track!.end).find((element) => element.id === 0xf1)!;
      return { time: uintOf(bytes, time!), at: uintOf(bytes, cluster) };
    });
    expect(positions.map((cue) => cue.time)).toEqual([0, 2000, 4000]);
    expect(positions.map((cue) => cue.at + segment!.dataStart)).toEqual(clusters.map((cluster) => cluster.start));

    const seekHead = top[0]!;
    expect(seekHead.id).toBe(0x114d9b74);
    const targets = children(bytes, seekHead.dataStart, seekHead.end).map((seek) => {
      const [, position] = children(bytes, seek.dataStart, seek.end);
      return children(bytes, segment!.dataStart + uintOf(bytes, position!), segment!.end)[0]?.id;
    });
    expect(targets).toEqual([0x1549a966, 0x1654ae6b, 0x1c53bb6b]);
  });

  it("refuses to start on a frame that is not a key frame", () => {
    expect(() => webmOf({ codec: "V_VP9", width: 2, height: 2, fps: 25 }, [frame(0, false)])).toThrow();
  });
});

describe("exportPageOf", () => {
  const flow: ProvenFlow = provenFlow({
    flow: "open-it",
    title: "a visitor opens </script><b>it</b>",
    project: "web",
    status: "passed",
    expected: "passed",
    record: { shown: "visitor", actors: ["visitor"], traces: [], events },
    video: "open-it-web-1-visitor.webm",
    extraVideos: [],
  });

  it("carries the flow as data that cannot close its script", () => {
    const html = exportPageOf(flow);
    expect(html).not.toContain("</script><b>");
    expect(html).toContain('"panel":true');
    expect(exportPageOf(flow, { panel: false })).toContain('"panel":false');
  });

  it("names the export after the recording, under videos/", () => {
    expect(exportNameOf(flow)).toBe("videos/open-it-web-1-visitor.webm");
  });
});

describe("the export layout", () => {
  const layoutOf = new Function(`${layoutSource}; return layoutOf;`)() as (
    box: { width: number; height: number },
    ratio: number,
    strip: number,
    gap: number,
  ) => { video: Rect; strip: Rect };
  interface Rect { left: number; top: number; width: number; height: number }
  const overlaps = (a: Rect, b: Rect): boolean =>
    a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

  for (const [width, height, ratio, strip] of [
    [1300, 980, 16 / 9, 44],
    [1300, 980, 16 / 9, 140],
    [1300, 980, 4 / 3, 140],
    [900, 980, 16 / 9, 140],
    [1300, 500, 1, 200],
    [1300, 980, 16 / 9, 0],
  ] as const) {
    it(`keeps the caption strip off the recording (${width}×${height}, ratio ${ratio.toFixed(2)}, strip ${strip})`, () => {
      const at = layoutOf({ width, height }, ratio, strip, 16);
      expect(overlaps(at.video, at.strip)).toBe(false);
      expect(at.video.top).toBeGreaterThanOrEqual(0);
      expect(at.video.left).toBeGreaterThanOrEqual(0);
      expect(at.video.left + at.video.width).toBeLessThanOrEqual(width + 1e-6);
      expect(at.strip.top + at.strip.height).toBeLessThanOrEqual(height + 1e-6);
      expect(at.video.width / at.video.height).toBeCloseTo(ratio);
    });
  }

  it("puts no empty band above the recording: it is centred in what the strip leaves", () => {
    const at = layoutOf({ width: 1300, height: 980 }, 16 / 9, 100, 16);
    expect(at.video.top).toBeCloseTo(at.strip.top - 16 - (at.video.top + at.video.height));
  });
});
