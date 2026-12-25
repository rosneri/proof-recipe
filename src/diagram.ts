import { clockOf as watched, clockText, seenAt } from "./clock.js";
import { withoutRetries } from "./result.js";
import type { PageVisit, ProofEvent, ProvenFlow, TrailRow } from "./types.js";

/**
 * Two diagrams of one proof, built only from what the run recorded:
 * - a sequence diagram: who acted in each step, what the app and the test did, what was checked;
 * - a page map: the pages each actor landed on, in order, with redirects and the step screenshots.
 * Each comes as data, as Mermaid (for summary.md, which GitHub renders) and as SVG (for the player).
 */

export type Tone = "plain" | "write" | "test" | "bad";

export interface SeqMessage {
  kind: "message";
  from: string;
  to: string;
  text: string;
  tone: Tone;
  /** Seconds into the video, to seek to. */
  at: number;
}

export interface SeqCheck {
  kind: "check";
  on: string;
  text: string;
  ok: boolean;
  at: number;
}

export type SeqItem = SeqMessage | SeqCheck;

export interface SeqBand {
  /** Counted from 0; -1 for what came before the first step. */
  number: number;
  title: string;
  at: number;
  /** When the player shows it: "0:42". */
  time: string;
  actor: string;
  items: SeqItem[];
}

export interface Sequence {
  /** Actors first, then "app" and "test" when anything reached them. */
  lifelines: string[];
  bands: SeqBand[];
}

export interface PageNode {
  id: string;
  route: string;
  url: string;
  at: number;
  step: number;
  /** The screenshot taken first while the shown actor was on this page. */
  shot?: string;
  checks: { text: string; ok: boolean; at: number }[];
}

export interface PageEdge {
  from: string;
  to: string;
  label: string;
  step: number;
  at: number;
  redirects: string[];
}

export interface PageLane {
  actor: string;
  nodes: PageNode[];
  edges: PageEdge[];
}

export const appLine = "app";
export const testLine = "test";

const failed = /^(refused|failed|error)$/;

interface Band {
  /** Which step it is, counted from 0; -1 for what came before the first. */
  number: number;
  title: string;
  at: number;
  actor: string;
  events: ProofEvent[];
  /** The step itself. */
  event?: ProofEvent;
}

/** The flow's steps as the player groups them: events before the first step form their own. */
/** Whose recording is shown, or who else did it: a proof of values alone has nobody. */
function nameOfShown(flow: ProvenFlow): string {
  return flow.shown && flow.shown !== "none" ? flow.shown : (flow.actors?.[0] ?? (flow.shown === "none" ? "the test" : "user"));
}

function bandsOf(flow: ProvenFlow): Band[] {
  const shown: string = nameOfShown(flow);
  const bands: Band[] = [];
  const early: boolean = [...flow.trail, ...(flow.visits ?? [])].some((each) => each.step < 0);
  if (early || (flow.events[0] && flow.events[0].kind !== "step")) {
    bands.push({ number: -1, title: "Before the first step", at: 0, actor: shown, events: [] });
  }
  let number = -1;
  for (const event of flow.events) {
    if (event.kind === "step") {
      number += 1;
      const actor: string = event.actor ?? bands.at(-1)?.actor ?? shown;
      bands.push({ number, title: event.text, at: event.at, actor, events: [], event });
    }
    bands.at(-1)?.events.push(event);
  }
  return bands;
}

/** Turns runner-clock ISO times into video seconds. Older players don't say when second 0 was, so there any event that has both tells. */
function clockOf(flow: ProvenFlow): (iso: string, fallback: number) => number {
  const anchor: ProofEvent | undefined = flow.events.find((event) => event.takenAt !== undefined);
  if (flow.zeroAt === undefined && anchor?.takenAt === undefined) return (_iso, fallback) => fallback;
  const zero: number = flow.zeroAt ?? Date.parse(anchor?.takenAt ?? "") - (anchor?.at ?? 0) * 1000;
  return (iso, fallback) => {
    const ms: number = Date.parse(iso);
    return Number.isNaN(ms) ? fallback : Math.max(0, (ms - zero) / 1000);
  };
}

/** Whose page an event is about, when the recording says. */
function lookedAt(flow: ProvenFlow): (event: ProofEvent) => string | undefined {
  return (event) => (event.page === undefined ? undefined : flow.clips?.[event.page]?.actor);
}

/** A page's address as a route: the path, with ids folded so /orders/12 and /orders/13 match. */
export function routeOf(url: string, origin?: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const path: string = parsed.pathname
    .split("/")
    .map((part) =>
      /^\d+$/.test(part) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(part) || /^[0-9a-f]{16,}$/i.test(part)
        ? ":id"
        : part,
    )
    .join("/");
  return origin === undefined || parsed.origin === origin ? path || "/" : parsed.host + path;
}

function sorted<T>(items: { item: T; ms: number }[]): T[] {
  return items.sort((a, b) => a.ms - b.ms).map((each) => each.item);
}

export function sequenceOf(flow: ProvenFlow): Sequence {
  const bands: Band[] = bandsOf(flow);
  const seconds = clockOf(flow);
  const origin: string | undefined = firstOrigin(flow.visits ?? []);
  const actorOf = lookedAt(flow);
  const clock = watched(flow);
  const counting = new Set(withoutRetries(flow.events));

  const out: SeqBand[] = bands.map((band) => {
    const timed: { item: SeqItem; ms: number }[] = [];
    const msOf = (iso: string | undefined, at: number): number =>
      iso === undefined ? at * 1000 : (seconds(iso, at) as number) * 1000;

    for (const visit of (flow.visits ?? []).filter((each) => each.step === band.number)) {
      const via: string = visit.redirects?.length ? ` via ${visit.redirects.map((url) => routeOf(url, origin)).join(", ")}` : "";
      timed.push({
        item: {
          kind: "message",
          from: visit.actor,
          to: appLine,
          text: `opens ${routeOf(visit.url, origin)}${via}`,
          tone: "plain",
          at: visit.at,
        },
        ms: msOf(visit.takenAt, visit.at),
      });
    }

    const rows: TrailRow[] = flow.trail.filter((row) => row.step === band.number && row.matched !== "time");
    const reads: TrailRow[] = rows.filter((row) => row.source !== "test" && (!row.effect || row.effect === "read") && !failed.test(row.outcome ?? ""));
    if (reads.length > 0) {
      const names: string = [...new Set(reads.map((row) => row.name))].join(", ");
      const first: TrailRow = reads[0] as TrailRow;
      timed.push({
        item: {
          kind: "message",
          from: band.actor,
          to: appLine,
          text: reads.length === 1 ? names : `${reads.length} reads · ${names}`,
          tone: "plain",
          at: seconds(first.at, band.at),
        },
        ms: msOf(first.at, band.at),
      });
    }
    for (const row of rows.filter((each) => !reads.includes(each))) {
      const bad: boolean = failed.test(row.outcome ?? "");
      const fromTest: boolean = row.source === "test";
      const internal: boolean = row.effect === "system";
      const write: boolean = row.effect === "write" || row.effect === "destructive";
      timed.push({
        item: {
          kind: "message",
          from: fromTest ? testLine : internal ? appLine : band.actor,
          to: fromTest ? testLine : appLine,
          text: [row.name, ...(row.effect && row.effect !== "note" && !row.standIn ? [row.effect] : []), ...(bad ? [row.outcome] : [])].join(" · "),
          tone: bad ? "bad" : fromTest ? "test" : write ? "write" : "plain",
          at: seconds(row.at, band.at),
        },
        ms: msOf(row.at, band.at),
      });
    }

    for (const event of band.events) {
      if ((event.kind !== "check" && event.kind !== "fail") || !counting.has(event)) continue;
      timed.push({
        item: { kind: "check", on: actorOf(event) ?? band.actor, text: event.text, ok: event.kind === "check", at: event.at },
        ms: msOf(event.takenAt, event.at),
      });
    }

    return { number: band.number, title: band.title, at: band.at, time: clockText(band.event === undefined ? seenAt(clock, band.at) : clock.moments[flow.events.indexOf(band.event)]!), actor: band.actor, items: sorted(timed) };
  });

  const used = new Set<string>();
  for (const band of out) {
    used.add(band.actor);
    for (const item of band.items) {
      if (item.kind === "message") used.add(item.from).add(item.to);
      else used.add(item.on);
    }
  }
  const actors: string[] = [...(flow.actors ?? []), ...[...used].filter((name) => !(flow.actors ?? []).includes(name))]
    .filter((name) => name !== appLine && name !== testLine && used.has(name));
  const lifelines: string[] = [...actors, ...[appLine, testLine].filter((name) => used.has(name))];
  return { lifelines, bands: out };
}

function firstOrigin(visits: PageVisit[]): string | undefined {
  for (const visit of visits) {
    try {
      return new URL(visit.url).origin;
    } catch {
      continue;
    }
  }
  return undefined;
}

/** Both diagrams of a flow, as Mermaid, for summary.md. Empty when there is nothing to draw. */
export function mermaidOf(flow: ProvenFlow): string {
  const seq: Sequence = sequenceOf(flow);
  const lanes: PageLane[] = pagesOf(flow);
  const blocks: string[] = [];
  if (seq.bands.length > 0) blocks.push("```mermaid\n" + sequenceMermaid(seq) + "\n```");
  if (lanes.length > 0) blocks.push("```mermaid\n" + pagesMermaid(lanes) + "\n```");
  return blocks.join("\n\n");
}

export function pagesOf(flow: ProvenFlow): PageLane[] {
  const visits: PageVisit[] = flow.visits ?? [];
  const origin: string | undefined = firstOrigin(visits);
  const bands: Band[] = bandsOf(flow);
  const actorOf = lookedAt(flow);
  const shown: string = nameOfShown(flow);
  const counting = new Set(withoutRetries(flow.events));
  const order: string[] = [...new Set([...(flow.actors ?? []), ...visits.map((visit) => visit.actor)])];

  const lanes: PageLane[] = order
    .map((actor, lane) => {
      const mine: PageVisit[] = visits.filter((visit) => visit.actor === actor);
      const nodes: PageNode[] = [];
      const edges: PageEdge[] = [];
      let previous: PageNode | undefined;
      for (const visit of mine) {
        const route: string = routeOf(visit.url, origin);
        let node: PageNode | undefined = nodes.find((each) => each.route === route);
        if (!node) {
          node = { id: `p${lane}-${nodes.length}`, route, url: visit.url, at: visit.at, step: visit.step, checks: [] };
          nodes.push(node);
        }
        const redirects: string[] = (visit.redirects ?? []).map((url) => routeOf(url, origin));
        if (previous && (previous !== node || redirects.length > 0)) {
          const from: string = previous.id;
          const to: string = node.id;
          if (!edges.some((edge) => edge.from === from && edge.to === to)) {
            const band: Band | undefined = bands.find((each) => each.number === visit.step);
            const label: string = visit.step < 0 ? "before the first step" : band ? `${visit.step + 1} · ${band.title}` : `step ${visit.step + 1}`;
            edges.push({ from, to, label, step: visit.step, at: visit.at, redirects });
          }
        }
        previous = node;
      }
      return { actor, nodes, edges };
    })
    .filter((lane) => lane.nodes.length > 0);

  /** The node an actor was on at a moment of the runner's clock. */
  function nodeAt(actor: string, iso: string): PageNode | undefined {
    const lane: PageLane | undefined = lanes.find((each) => each.actor === actor);
    const ms: number = Date.parse(iso);
    const last: PageVisit | undefined = visits
      .filter((visit) => visit.actor === actor && Date.parse(visit.takenAt) <= ms)
      .at(-1);
    return last && lane?.nodes.find((node) => node.route === routeOf(last.url, origin));
  }

  for (const band of bands) {
    for (const event of band.events) {
      if (event.takenAt === undefined) continue;
      if (event.shot !== undefined) {
        const node: PageNode | undefined = nodeAt(actorOf(event) ?? shown, event.takenAt);
        if (node && node.shot === undefined) node.shot = event.shot;
      }
      if ((event.kind === "check" || event.kind === "fail") && counting.has(event)) {
        nodeAt(actorOf(event) ?? band.actor, event.takenAt)?.checks.push({ text: event.text, ok: event.kind === "check", at: event.at });
      }
    }
  }
  return lanes;
}

// ---------- Mermaid ----------

function mermaidText(text: string): string {
  const codes: Record<string, string> = { "#": "#35;", ";": "#59;", '"': "#quot;" };
  return text
    .replace(/\s+/g, " ")
    .replace(/[#;"]/g, (char) => codes[char] ?? char)
    .trim();
}

export function sequenceMermaid(seq: Sequence): string {
  const id = new Map(seq.lifelines.map((name, index) => [name, `p${index}`]));
  const lines: string[] = ["sequenceDiagram"];
  for (const name of seq.lifelines) lines.push(`  participant ${id.get(name)} as ${mermaidText(name)}`);
  const first: string = id.get(seq.lifelines[0] ?? "") ?? "p0";
  const last: string = id.get(seq.lifelines.at(-1) ?? "") ?? first;
  seq.bands.forEach((band) => {
    const span: string = first === last ? first : `${first},${last}`;
    lines.push(`  Note over ${span}: ${band.number < 0 ? "" : `${band.number + 1} · `}${mermaidText(band.title)} (${band.time})`);
    for (const item of band.items) {
      if (item.kind === "check") {
        lines.push(`  Note right of ${id.get(item.on)}: ${item.ok ? "✓" : "✕"} ${mermaidText(item.text)}`);
      } else {
        const arrow: string = item.tone === "test" ? "-->>" : item.tone === "bad" ? "-x" : "->>";
        lines.push(`  ${id.get(item.from)}${arrow}${id.get(item.to)}: ${mermaidText(item.text)}`);
      }
    }
  });
  return lines.join("\n");
}

export function pagesMermaid(lanes: PageLane[]): string {
  const lines: string[] = ["flowchart LR"];
  lanes.forEach((lane, index) => {
    lines.push(`  subgraph a${index}["${mermaidText(lane.actor)}"]`);
    for (const node of lane.nodes) {
      const checks: string = node.checks.map((check) => `<br/>${check.ok ? "✓" : "✕"} ${mermaidText(check.text)}`).join("");
      lines.push(`    ${node.id.replace("-", "_")}["${mermaidText(node.route)}${checks}"]`);
    }
    lines.push("  end");
    for (const edge of lane.edges) {
      const from: string = edge.from.replace("-", "_");
      const to: string = edge.to.replace("-", "_");
      const via: string = edge.redirects.length ? ` via ${edge.redirects.join(", ")}` : "";
      const label: string = mermaidText(edge.label + via);
      lines.push(edge.redirects.length ? `  ${from} -. "${label}" .-> ${to}` : `  ${from} -- "${label}" --> ${to}`);
    }
  });
  return lines.join("\n");
}

// ---------- SVG ----------

function esc(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Cuts text to about `width` pixels at 12px, ending with an ellipsis. */
function fit(text: string, width: number): string {
  const most: number = Math.max(3, Math.floor(width / 6.6));
  return text.length <= most ? text : `${text.slice(0, most - 1)}…`;
}

function wrap(text: string, width: number, lines: number): string[] {
  const most: number = Math.max(4, Math.floor(width / 6.6));
  const out: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && (line + " " + word).length > most) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  if (out.length <= lines) return out;
  const kept: string[] = out.slice(0, lines);
  kept[lines - 1] = fit(`${kept[lines - 1]} ${out.slice(lines).join(" ")}`, width);
  return kept;
}

const toneColor: Record<Tone, string> = {
  plain: "currentColor",
  write: "var(--ink, currentColor)",
  test: "var(--mute, currentColor)",
  bad: "var(--bad, #ff8579)",
};

/** `name` sets the drawing apart from the others on its page, whose arrowheads would otherwise answer to the same name. */
const arrowDefs = (name: string): string => (Object.keys(toneColor) as Tone[])
  .map(
    (tone) =>
      `<marker id="${name}-arrow-${tone}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${toneColor[tone]}"/></marker>`,
  )
  .join("");

function mark(x: number, y: number, ok: boolean): string {
  const color: string = ok ? "var(--ok, #4cd38a)" : "var(--bad, #ff8579)";
  const glyph: string = ok
    ? `<path d="M${x - 3.5} ${y}l2.5 2.5 4.5-5" fill="none" stroke="var(--bg, #16191c)" stroke-width="1.8"/>`
    : `<path d="M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6" stroke="var(--bg, #16191c)" stroke-width="1.8"/>`;
  return `<circle cx="${x}" cy="${y}" r="7" fill="${color}"/>${glyph}`;
}

export function sequenceSvg(seq: Sequence, name = "seq"): string {
  if (seq.bands.length === 0) return "";
  const gutter = 150;
  const column = 160;
  const tail = 190;
  const head = 64;
  const row = 28;
  const xOf = new Map(seq.lifelines.map((name, index) => [name, gutter + column / 2 + index * column]));
  const width: number = gutter + seq.lifelines.length * column + tail;
  const parts: string[] = [];
  let y: number = head;

  seq.bands.forEach((band, index) => {
    const titleLines: string[] = wrap(band.title, gutter - 22, 3);
    const height: number = Math.max(24 + titleLines.length * 15, 16 + band.items.length * row);
    const shade: string = index % 2 === 0 ? `<rect x="0" y="${y}" width="${width}" height="${height}" fill="currentColor" opacity=".06"/>` : "";
    const title: string = titleLines
      .map((line, at) => `<text x="12" y="${y + 36 + at * 15}">${esc(line)}</text>`)
      .join("");
    parts.push(
      `<g class="seek" tabindex="0" role="button" data-at="${band.at}">${shade}<text x="12" y="${y + 20}" font-weight="700">${band.number < 0 ? "" : `${band.number + 1} · `}${band.time}</text>${title}<title>${esc(band.title)}</title></g>`,
    );

    band.items.forEach((item, at) => {
      const cy: number = y + 22 + at * row;
      if (item.kind === "check") {
        const x: number = xOf.get(item.on) ?? gutter;
        const room: number = width - x - 30;
        parts.push(
          `<g class="seek" tabindex="0" role="button" data-at="${item.at}">${mark(x, cy, item.ok)}<text x="${x + 13}" y="${cy + 4}"${item.ok ? "" : ' fill="var(--bad, #ff8579)"'}>${esc(fit(item.text, room))}</text><title>${esc(item.text)}</title></g>`,
        );
        return;
      }
      const color: string = toneColor[item.tone];
      const dash: string = item.tone === "test" ? ' stroke-dasharray="5 3"' : "";
      const from: number = xOf.get(item.from) ?? gutter;
      const to: number = xOf.get(item.to) ?? gutter;
      const weight: string = item.tone === "write" || item.tone === "bad" ? ' font-weight="700"' : "";
      let shape: string;
      let label: string;
      if (from === to) {
        shape = `<path d="M${from} ${cy - 8}h26v14h-24" fill="none" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#${name}-arrow-${item.tone})"/>`;
        label = `<text x="${from + 34}" y="${cy + 4}" fill="${color}"${weight}>${esc(fit(item.text, width - from - 50))}</text>`;
      } else {
        const left: number = Math.min(from, to);
        const end: number = to > from ? to - 2 : to + 2;
        shape = `<line x1="${from}" y1="${cy}" x2="${end}" y2="${cy}" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#${name}-arrow-${item.tone})"/>`;
        label = `<text x="${left + 10}" y="${cy - 6}" fill="${color}"${weight}>${esc(fit(item.text, width - left - 30))}</text>`;
      }
      parts.push(`<g class="seek" tabindex="0" role="button" data-at="${item.at}">${shape}${label}<title>${esc(item.text)}</title></g>`);
    });
    y += height;
  });

  const heads: string = seq.lifelines
    .map((line) => {
      const x: number = xOf.get(line) ?? 0;
      const own: boolean = line === appLine || line === testLine;
      const stroke: string = line === testLine ? "var(--mute, currentColor)" : "currentColor";
      return (
        `<line x1="${x}" y1="${head - 14}" x2="${x}" y2="${y + 8}" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 4"/>` +
        `<rect x="${x - 60}" y="14" width="120" height="30" rx="6" fill="var(--panel, none)" stroke="${stroke}"${own ? ' stroke-dasharray="4 3"' : ""}/>` +
        `<text x="${x}" y="34" text-anchor="middle" font-weight="600">${esc(fit(line, 110))}</text>`
      );
    })
    .join("");
  const height: number = y + 16;
  return `<svg class="diagram" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="group" aria-label="Sequence of the proof's steps" fill="currentColor" font-size="12" font-family="system-ui, sans-serif"><defs>${arrowDefs(name)}</defs>${heads}${parts.join("")}</svg>`;
}

/** `images` maps a screenshot's path (shots/…) to what an <image> can load: a data: URI or the path. */
export function pagesSvg(lanes: PageLane[], images: Record<string, string> = {}, name = "map"): string {
  if (lanes.length === 0) return "";
  const card = 220;
  const gap = 150;
  // The shape of an ordinary window, so its picture is whole.
  const thumb = Math.round(((card - 16) * 9) / 16);
  const pad = 14;
  const laneTop = 26;
  const parts: string[] = [];
  let y = 0;
  let widest = 0;

  lanes.forEach((lane, index) => {
    const pictured: boolean = lane.nodes.some((node) => node.shot !== undefined && images[node.shot] !== undefined);
    /** A page's checks as its card says them: what failed first and all of it, then as many as fit. */
    const listed = new Map(
      lane.nodes.map((node) => {
        const sorted = [...node.checks.filter((check) => !check.ok), ...node.checks.filter((check) => check.ok)];
        const most: number = Math.max(3, node.checks.filter((check) => !check.ok).length);
        return [node, { checks: sorted.slice(0, most), more: Math.max(0, sorted.length - most) }] as const;
      }),
    );
    const lines: number = Math.max(0, ...[...listed.values()].map((each) => each.checks.length + (each.more > 0 ? 1 : 0)));
    const labels = new Map(lane.edges.map((edge) => [edge, wrap(edge.redirects.length > 0 ? `${edge.label} · via ${edge.redirects.join(", ")}` : edge.label, gap - 12, 5)]));
    const tallest: number = Math.max(0, ...lane.edges.filter((edge) => lane.nodes.findIndex((node) => node.id === edge.to) === lane.nodes.findIndex((node) => node.id === edge.from) + 1).map((edge) => labels.get(edge)!.length));
    const cardHeight: number = Math.max((pictured ? thumb + 10 : 0) + 32 + lines * 16, 44 + tallest * 14);
    const xOf = (at: number): number => pad + at * (card + gap);
    const top: number = y + laneTop;
    parts.push(`<text x="${pad}" y="${y + 16}" font-weight="700">${esc(lane.actor)}</text>`);

    const backs: number[] = [];
    lane.edges.forEach((edge, at) => {
      const from: number = lane.nodes.findIndex((node) => node.id === edge.from);
      const to: number = lane.nodes.findIndex((node) => node.id === edge.to);
      const redirected: boolean = edge.redirects.length > 0;
      const tone: Tone = "plain";
      const color: string = toneColor[tone];
      const dash: string = redirected ? ' stroke-dasharray="5 3"' : "";
      const text: string = redirected ? `${edge.label} · via ${edge.redirects.join(", ")}` : edge.label;
      let shape: string;
      let label: string;
      if (to === from + 1) {
        const ay: number = top + 30;
        const x1: number = xOf(from) + card;
        const x2: number = xOf(to) - 2;
        shape = `<line x1="${x1}" y1="${ay}" x2="${x2}" y2="${ay}" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#${name}-arrow-${tone})"/>`;
        label = labels
          .get(edge)!
          .map((line, n) => `<text x="${x1 + 6}" y="${ay + 18 + n * 14}" fill="${color}">${esc(line)}</text>`)
          .join("");
      } else {
        const depth: number = 22 + (backs.length % 3) * 14;
        backs.push(at);
        const x1: number = xOf(from) + card / 2 + (to < from ? -20 : 20);
        const x2: number = xOf(to) + card / 2 + (to < from ? 20 : -20);
        const base: number = top + cardHeight;
        shape = `<path d="M${x1} ${base} C${x1} ${base + depth * 2}, ${x2} ${base + depth * 2}, ${x2} ${base + 2}" fill="none" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#${name}-arrow-${tone})"/>`;
        label = `<text x="${(x1 + x2) / 2}" y="${base + depth * 1.5 + 14}" text-anchor="middle" fill="${color}">${esc(fit(text, Math.abs(x2 - x1) + gap))}</text>`;
      }
      parts.push(`<g class="seek" tabindex="0" role="button" data-at="${edge.at}">${shape}${label}<title>${esc(text)}</title></g>`);
    });

    lane.nodes.forEach((node, at) => {
      const x: number = xOf(at);
      const image: string | undefined = node.shot === undefined ? undefined : images[node.shot];
      const picture: string =
        pictured && image !== undefined
          ? `<clipPath id="${name}-clip-${node.id}"><rect x="${x + 8}" y="${top + 8}" width="${card - 16}" height="${thumb}" rx="4"/></clipPath><image href="${esc(image)}" x="${x + 8}" y="${top + 8}" width="${card - 16}" height="${thumb}" preserveAspectRatio="xMinYMin slice" clip-path="url(#${name}-clip-${node.id})"/>`
          : pictured
            ? `<rect x="${x + 8}" y="${top + 8}" width="${card - 16}" height="${thumb}" rx="4" fill="currentColor" opacity=".08"/><text x="${x + card / 2}" y="${top + 8 + thumb / 2 + 4}" text-anchor="middle" opacity=".7">No picture of this page</text>`
            : "";
      const textTop: number = top + (pictured ? thumb + 10 : 0);
      const { checks: said, more } = listed.get(node)!;
      const checks: string = said
        .map((check, n) => {
          const cy: number = textTop + 40 + n * 16;
          const color: string = check.ok ? "var(--ok, #4cd38a)" : "var(--bad, #ff8579)";
          // Each check seeks to its own moment, not to the page's arrival before it.
          return `<g class="seek" tabindex="0" role="button" data-at="${check.at}"><text x="${x + 10}" y="${cy}" fill="${color}">${check.ok ? "✓" : "✕"} ${esc(fit(check.text, card - 34))}</text><title>${esc(check.text)}</title></g>`;
        })
        .join("");
      parts.push(
        `<g class="seek" tabindex="0" role="button" data-at="${node.at}"><rect x="${x}" y="${top}" width="${card}" height="${cardHeight}" rx="8" fill="var(--panel, none)" stroke="currentColor"/>${picture}<text x="${x + 10}" y="${textTop + 22}" font-weight="700">${esc(fit(node.route, card - 20))}</text><title>${esc(node.url)}</title></g>${checks}${more > 0 ? `<text x="${x + 10}" y="${textTop + 40 + said.length * 16}" opacity=".75">+ ${more} more that held</text>` : ""}`,
      );
    });

    const hasBacks: boolean = backs.length > 0;
    y = top + cardHeight + (hasBacks ? 74 : 24);
    widest = Math.max(widest, xOf(lane.nodes.length - 1) + card + pad);
  });

  return `<svg class="diagram" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${widest} ${y}" width="${widest}" height="${y}" role="group" aria-label="Pages each actor landed on" fill="currentColor" font-size="12" font-family="system-ui, sans-serif"><defs>${arrowDefs(name)}</defs>${parts.join("")}</svg>`;
}
