export const appLine = "app";
export const testLine = "test";
const failed = /^(refused|failed|error)$/;
/** The flow's steps as the player groups them: events before the first step form their own. */
function bandsOf(flow) {
    const shown = flow.shown ?? flow.actors?.[0] ?? "user";
    const bands = [];
    for (const event of flow.events) {
        if (event.kind === "step" || bands.length === 0) {
            const actor = event.actor ?? bands.at(-1)?.actor ?? shown;
            const title = event.kind === "step" ? event.text : "Before the first step";
            bands.push({ title, at: event.at, actor, events: [] });
        }
        bands.at(-1)?.events.push(event);
    }
    return bands;
}
/** Turns runner-clock ISO times into video seconds, using any event that has both. */
function clockOf(flow) {
    const anchor = flow.events.find((event) => event.takenAt !== undefined);
    if (anchor?.takenAt === undefined)
        return (_iso, fallback) => fallback;
    const zero = Date.parse(anchor.takenAt) - anchor.at * 1000;
    return (iso, fallback) => {
        const ms = Date.parse(iso);
        return Number.isNaN(ms) ? fallback : Math.max(0, (ms - zero) / 1000);
    };
}
/** A page's address as a route: the path, with ids folded so /orders/12 and /orders/13 match. */
export function routeOf(url, origin) {
    let parsed;
    try {
        parsed = new URL(url);
    }
    catch {
        return url;
    }
    const path = parsed.pathname
        .split("/")
        .map((part) => /^\d+$/.test(part) || /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(part) || /^[0-9a-f]{16,}$/i.test(part)
        ? ":id"
        : part)
        .join("/");
    return origin === undefined || parsed.origin === origin ? path || "/" : parsed.host + path;
}
function sorted(items) {
    return items.sort((a, b) => a.ms - b.ms).map((each) => each.item);
}
export function sequenceOf(flow) {
    const bands = bandsOf(flow);
    const seconds = clockOf(flow);
    const origin = firstOrigin(flow.visits ?? []);
    const out = bands.map((band, index) => {
        const timed = [];
        const msOf = (iso, at) => iso === undefined ? at * 1000 : seconds(iso, at) * 1000;
        for (const visit of (flow.visits ?? []).filter((each) => each.step === index)) {
            const via = visit.redirects?.length ? ` via ${routeOf(visit.redirects[0] ?? "", origin)}` : "";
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
        const rows = flow.trail.filter((row) => row.step === index);
        const reads = rows.filter((row) => row.source !== "test" && (!row.effect || row.effect === "read"));
        if (reads.length > 0) {
            const names = [...new Set(reads.map((row) => row.name))].join(", ");
            const first = reads[0];
            timed.push({
                item: {
                    kind: "message",
                    from: band.actor,
                    to: appLine,
                    text: reads.length === 1 ? names : `${reads.length} reads · ${names}`,
                    tone: reads.some((row) => failed.test(row.outcome ?? "")) ? "bad" : "plain",
                    at: seconds(first.at, band.at),
                },
                ms: msOf(first.at, band.at),
            });
        }
        for (const row of rows.filter((each) => !reads.includes(each))) {
            const bad = failed.test(row.outcome ?? "");
            const fromTest = row.source === "test";
            const internal = row.effect === "system";
            const write = row.effect === "write" || row.effect === "destructive";
            timed.push({
                item: {
                    kind: "message",
                    from: fromTest ? testLine : internal ? appLine : band.actor,
                    to: fromTest ? testLine : appLine,
                    text: row.effect && row.effect !== "note" ? `${row.name} · ${row.effect}` : row.name,
                    tone: bad ? "bad" : fromTest ? "test" : write ? "write" : "plain",
                    at: seconds(row.at, band.at),
                },
                ms: msOf(row.at, band.at),
            });
        }
        for (const event of band.events) {
            if (event.kind !== "check" && event.kind !== "fail")
                continue;
            timed.push({
                item: { kind: "check", on: band.actor, text: event.text, ok: event.kind === "check", at: event.at },
                ms: msOf(event.takenAt, event.at),
            });
        }
        return { title: band.title, at: band.at, actor: band.actor, items: sorted(timed) };
    });
    const used = new Set();
    for (const band of out) {
        used.add(band.actor);
        for (const item of band.items) {
            if (item.kind === "message")
                used.add(item.from).add(item.to);
            else
                used.add(item.on);
        }
    }
    const actors = [...(flow.actors ?? []), ...[...used].filter((name) => !(flow.actors ?? []).includes(name))]
        .filter((name) => name !== appLine && name !== testLine && used.has(name));
    const lifelines = [...actors, ...[appLine, testLine].filter((name) => used.has(name))];
    return { lifelines, bands: out };
}
function firstOrigin(visits) {
    for (const visit of visits) {
        try {
            return new URL(visit.url).origin;
        }
        catch {
            continue;
        }
    }
    return undefined;
}
/** Both diagrams of a flow, as Mermaid, for summary.md. Empty when there is nothing to draw. */
export function mermaidOf(flow) {
    const seq = sequenceOf(flow);
    const lanes = pagesOf(flow);
    const blocks = [];
    if (seq.bands.length > 0)
        blocks.push("```mermaid\n" + sequenceMermaid(seq) + "\n```");
    if (lanes.length > 0)
        blocks.push("```mermaid\n" + pagesMermaid(lanes) + "\n```");
    return blocks.join("\n\n");
}
export function pagesOf(flow) {
    const visits = flow.visits ?? [];
    const origin = firstOrigin(visits);
    const bands = bandsOf(flow);
    const shown = flow.shown ?? flow.actors?.[0] ?? "user";
    const order = [...new Set([...(flow.actors ?? []), ...visits.map((visit) => visit.actor)])];
    const lanes = order
        .map((actor, lane) => {
        const mine = visits.filter((visit) => visit.actor === actor);
        const nodes = [];
        const edges = [];
        let previous;
        for (const visit of mine) {
            const route = routeOf(visit.url, origin);
            let node = nodes.find((each) => each.route === route);
            if (!node) {
                node = { id: `p${lane}-${nodes.length}`, route, url: visit.url, at: visit.at, step: visit.step, checks: [] };
                nodes.push(node);
            }
            const redirects = (visit.redirects ?? []).map((url) => routeOf(url, origin));
            if (previous && (previous !== node || redirects.length > 0)) {
                const from = previous.id;
                const to = node.id;
                if (!edges.some((edge) => edge.from === from && edge.to === to)) {
                    const band = bands[visit.step];
                    const label = band ? `${visit.step + 1} · ${band.title}` : `step ${visit.step + 1}`;
                    edges.push({ from, to, label, step: visit.step, at: visit.at, redirects });
                }
            }
            previous = node;
        }
        return { actor, nodes, edges };
    })
        .filter((lane) => lane.nodes.length > 0);
    /** The node an actor was on at a moment of the runner's clock. */
    function nodeAt(actor, iso) {
        const lane = lanes.find((each) => each.actor === actor);
        const ms = Date.parse(iso);
        const last = visits
            .filter((visit) => visit.actor === actor && Date.parse(visit.takenAt) <= ms)
            .at(-1);
        return last && lane?.nodes.find((node) => node.route === routeOf(last.url, origin));
    }
    for (const band of bands) {
        for (const event of band.events) {
            if (event.takenAt === undefined)
                continue;
            if (event.shot !== undefined) {
                const node = nodeAt(shown, event.takenAt);
                if (node && node.shot === undefined)
                    node.shot = event.shot;
            }
            if (event.kind === "check" || event.kind === "fail") {
                nodeAt(band.actor, event.takenAt)?.checks.push({ text: event.text, ok: event.kind === "check", at: event.at });
            }
        }
    }
    return lanes;
}
// ---------- Mermaid ----------
function mermaidText(text) {
    const codes = { "#": "#35;", ";": "#59;", '"': "#quot;" };
    return text
        .replace(/\s+/g, " ")
        .replace(/[#;"]/g, (char) => codes[char] ?? char)
        .trim();
}
export function sequenceMermaid(seq) {
    const id = new Map(seq.lifelines.map((name, index) => [name, `p${index}`]));
    const lines = ["sequenceDiagram"];
    for (const name of seq.lifelines)
        lines.push(`  participant ${id.get(name)} as ${mermaidText(name)}`);
    const first = id.get(seq.lifelines[0] ?? "") ?? "p0";
    const last = id.get(seq.lifelines.at(-1) ?? "") ?? first;
    seq.bands.forEach((band, index) => {
        const span = first === last ? first : `${first},${last}`;
        lines.push(`  Note over ${span}: ${index + 1} · ${mermaidText(band.title)} (${band.at.toFixed(1)} s)`);
        for (const item of band.items) {
            if (item.kind === "check") {
                lines.push(`  Note right of ${id.get(item.on)}: ${item.ok ? "✓" : "✗"} ${mermaidText(item.text)}`);
            }
            else {
                const arrow = item.tone === "test" ? "-->>" : item.tone === "bad" ? "-x" : "->>";
                lines.push(`  ${id.get(item.from)}${arrow}${id.get(item.to)}: ${mermaidText(item.text)}`);
            }
        }
    });
    return lines.join("\n");
}
export function pagesMermaid(lanes) {
    const lines = ["flowchart LR"];
    lanes.forEach((lane, index) => {
        lines.push(`  subgraph a${index}["${mermaidText(lane.actor)}"]`);
        for (const node of lane.nodes) {
            const checks = node.checks.map((check) => `<br/>${check.ok ? "✓" : "✗"} ${mermaidText(check.text)}`).join("");
            lines.push(`    ${node.id.replace("-", "_")}["${mermaidText(node.route)}${checks}"]`);
        }
        lines.push("  end");
        for (const edge of lane.edges) {
            const from = edge.from.replace("-", "_");
            const to = edge.to.replace("-", "_");
            const via = edge.redirects.length ? ` via ${edge.redirects.join(", ")}` : "";
            const label = mermaidText(edge.label + via);
            lines.push(edge.redirects.length ? `  ${from} -. "${label}" .-> ${to}` : `  ${from} -- "${label}" --> ${to}`);
        }
    });
    return lines.join("\n");
}
// ---------- SVG ----------
function esc(text) {
    return text
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}
/** Cuts text to about `width` pixels at 12px, ending with an ellipsis. */
function fit(text, width) {
    const most = Math.max(3, Math.floor(width / 6.6));
    return text.length <= most ? text : `${text.slice(0, most - 1)}…`;
}
function wrap(text, width, lines) {
    const most = Math.max(4, Math.floor(width / 6.6));
    const out = [];
    let line = "";
    for (const word of text.split(/\s+/)) {
        if (line && (line + " " + word).length > most) {
            out.push(line);
            line = word;
        }
        else
            line = line ? `${line} ${word}` : word;
    }
    if (line)
        out.push(line);
    if (out.length <= lines)
        return out;
    const kept = out.slice(0, lines);
    kept[lines - 1] = fit(`${kept[lines - 1]} ${out.slice(lines).join(" ")}`, width);
    return kept;
}
const toneColor = {
    plain: "currentColor",
    write: "var(--ink, currentColor)",
    test: "var(--ok, #4cd38a)",
    bad: "var(--bad, #f0b429)",
};
const arrowDefs = Object.keys(toneColor)
    .map((tone) => `<marker id="arrow-${tone}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${toneColor[tone]}"/></marker>`)
    .join("");
function mark(x, y, ok) {
    const color = ok ? "var(--ok, #4cd38a)" : "var(--bad, #f0b429)";
    const glyph = ok
        ? `<path d="M${x - 3.5} ${y}l2.5 2.5 4.5-5" fill="none" stroke="#16191c" stroke-width="1.8"/>`
        : `<path d="M${x - 3} ${y - 3}l6 6M${x + 3} ${y - 3}l-6 6" stroke="#16191c" stroke-width="1.8"/>`;
    return `<circle cx="${x}" cy="${y}" r="7" fill="${color}"/>${glyph}`;
}
export function sequenceSvg(seq) {
    if (seq.bands.length === 0)
        return "";
    const gutter = 150;
    const column = 160;
    const tail = 190;
    const head = 64;
    const row = 28;
    const xOf = new Map(seq.lifelines.map((name, index) => [name, gutter + column / 2 + index * column]));
    const width = gutter + seq.lifelines.length * column + tail;
    const parts = [];
    let y = head;
    seq.bands.forEach((band, index) => {
        const titleLines = wrap(band.title, gutter - 22, 3);
        const height = Math.max(24 + titleLines.length * 15, 16 + band.items.length * row);
        const shade = index % 2 === 0 ? `<rect x="0" y="${y}" width="${width}" height="${height}" fill="currentColor" opacity=".06"/>` : "";
        const title = titleLines
            .map((line, at) => `<text x="12" y="${y + 36 + at * 15}">${esc(line)}</text>`)
            .join("");
        parts.push(`<g class="seek" data-at="${band.at}">${shade}<text x="12" y="${y + 20}" font-weight="700">${index + 1} · ${band.at.toFixed(1)} s</text>${title}<title>${esc(band.title)}</title></g>`);
        band.items.forEach((item, at) => {
            const cy = y + 22 + at * row;
            if (item.kind === "check") {
                const x = xOf.get(item.on) ?? gutter;
                const room = width - x - 30;
                parts.push(`<g class="seek" data-at="${item.at}">${mark(x, cy, item.ok)}<text x="${x + 13}" y="${cy + 4}"${item.ok ? "" : ' fill="var(--bad, #f0b429)"'}>${esc(fit(item.text, room))}</text><title>${esc(item.text)}</title></g>`);
                return;
            }
            const color = toneColor[item.tone];
            const dash = item.tone === "test" ? ' stroke-dasharray="5 3"' : "";
            const from = xOf.get(item.from) ?? gutter;
            const to = xOf.get(item.to) ?? gutter;
            const weight = item.tone === "write" || item.tone === "bad" ? ' font-weight="700"' : "";
            let shape;
            let label;
            if (from === to) {
                shape = `<path d="M${from} ${cy - 8}h26v14h-24" fill="none" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#arrow-${item.tone})"/>`;
                label = `<text x="${from + 34}" y="${cy + 4}" fill="${color}"${weight}>${esc(fit(item.text, width - from - 50))}</text>`;
            }
            else {
                const left = Math.min(from, to);
                const end = to > from ? to - 2 : to + 2;
                shape = `<line x1="${from}" y1="${cy}" x2="${end}" y2="${cy}" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#arrow-${item.tone})"/>`;
                label = `<text x="${left + 10}" y="${cy - 6}" fill="${color}"${weight}>${esc(fit(item.text, width - left - 30))}</text>`;
            }
            parts.push(`<g class="seek" data-at="${item.at}">${shape}${label}<title>${esc(item.text)}</title></g>`);
        });
        y += height;
    });
    const heads = seq.lifelines
        .map((name) => {
        const x = xOf.get(name) ?? 0;
        const own = name === appLine || name === testLine;
        const stroke = name === testLine ? "var(--ok, #4cd38a)" : "currentColor";
        return (`<line x1="${x}" y1="${head - 14}" x2="${x}" y2="${y + 8}" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="3 4"/>` +
            `<rect x="${x - 60}" y="14" width="120" height="30" rx="6" fill="var(--panel, none)" stroke="${stroke}"${own ? ' stroke-dasharray="4 3"' : ""}/>` +
            `<text x="${x}" y="34" text-anchor="middle" font-weight="600">${esc(fit(name, 110))}</text>`);
    })
        .join("");
    const height = y + 16;
    return `<svg class="diagram" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="Sequence of the proof's steps" fill="currentColor" font-size="12" font-family="system-ui, sans-serif"><defs>${arrowDefs}</defs>${heads}${parts.join("")}</svg>`;
}
/** `images` maps a screenshot's path (shots/…) to what an <image> can load: a data: URI or the path. */
export function pagesSvg(lanes, images = {}) {
    if (lanes.length === 0)
        return "";
    const card = 180;
    const gap = 130;
    const thumb = 101;
    const pad = 14;
    const laneTop = 26;
    const parts = [];
    let y = 0;
    let widest = 0;
    lanes.forEach((lane, index) => {
        const pictured = lane.nodes.some((node) => node.shot !== undefined && images[node.shot] !== undefined);
        const checksMost = Math.min(3, Math.max(0, ...lane.nodes.map((node) => node.checks.length)));
        const cardHeight = (pictured ? thumb + 10 : 0) + 30 + checksMost * 16;
        const xOf = (at) => pad + at * (card + gap);
        const top = y + laneTop;
        parts.push(`<text x="${pad}" y="${y + 16}" font-weight="700">${esc(lane.actor)}</text>`);
        const backs = [];
        lane.edges.forEach((edge, at) => {
            const from = lane.nodes.findIndex((node) => node.id === edge.from);
            const to = lane.nodes.findIndex((node) => node.id === edge.to);
            const redirected = edge.redirects.length > 0;
            const tone = redirected ? "bad" : "plain";
            const color = toneColor[tone];
            const dash = redirected ? ' stroke-dasharray="5 3"' : "";
            const text = redirected ? `${edge.label} · via ${edge.redirects.join(", ")}` : edge.label;
            let shape;
            let label;
            if (to === from + 1) {
                const ay = top + 30;
                const x1 = xOf(from) + card;
                const x2 = xOf(to) - 2;
                shape = `<line x1="${x1}" y1="${ay}" x2="${x2}" y2="${ay}" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#arrow-${tone})"/>`;
                const lines = wrap(text, gap - 12, 4);
                label = lines
                    .map((line, n) => `<text x="${x1 + 6}" y="${ay + 18 + n * 14}" fill="${color}">${esc(line)}</text>`)
                    .join("");
            }
            else {
                const depth = 22 + (backs.length % 3) * 14;
                backs.push(at);
                const x1 = xOf(from) + card / 2 + (to < from ? -20 : 20);
                const x2 = xOf(to) + card / 2 + (to < from ? 20 : -20);
                const base = top + cardHeight;
                shape = `<path d="M${x1} ${base} C${x1} ${base + depth * 2}, ${x2} ${base + depth * 2}, ${x2} ${base + 2}" fill="none" stroke="${color}" stroke-width="1.5"${dash} marker-end="url(#arrow-${tone})"/>`;
                label = `<text x="${(x1 + x2) / 2}" y="${base + depth * 1.5 + 14}" text-anchor="middle" fill="${color}">${esc(fit(text, Math.abs(x2 - x1) + gap))}</text>`;
            }
            parts.push(`<g class="seek" data-at="${edge.at}">${shape}${label}<title>${esc(text)}</title></g>`);
        });
        lane.nodes.forEach((node, at) => {
            const x = xOf(at);
            const image = node.shot === undefined ? undefined : images[node.shot];
            const picture = pictured && image !== undefined
                ? `<clipPath id="clip-${node.id}"><rect x="${x + 8}" y="${top + 8}" width="${card - 16}" height="${thumb}" rx="4"/></clipPath><image href="${esc(image)}" x="${x + 8}" y="${top + 8}" width="${card - 16}" height="${thumb}" preserveAspectRatio="xMidYMin slice" clip-path="url(#clip-${node.id})"/>`
                : pictured
                    ? `<rect x="${x + 8}" y="${top + 8}" width="${card - 16}" height="${thumb}" rx="4" fill="currentColor" opacity=".08"/>`
                    : "";
            const textTop = top + (pictured ? thumb + 10 : 0);
            const checks = node.checks
                .slice(0, 3)
                .map((check, n) => {
                const cy = textTop + 40 + n * 16;
                const color = check.ok ? "var(--ok, #4cd38a)" : "var(--bad, #f0b429)";
                // Each check seeks to its own moment, not to the page's arrival before it.
                return `<g class="seek" data-at="${check.at}"><text x="${x + 10}" y="${cy}" fill="${color}">${check.ok ? "✓" : "✗"} ${esc(fit(check.text, card - 34))}</text><title>${esc(check.text)}</title></g>`;
            })
                .join("");
            parts.push(`<g class="seek" data-at="${node.at}"><rect x="${x}" y="${top}" width="${card}" height="${cardHeight}" rx="8" fill="var(--panel, none)" stroke="currentColor"/>${picture}<text x="${x + 10}" y="${textTop + 22}" font-weight="700">${esc(fit(node.route, card - 20))}</text>${checks}<title>${esc(node.url)}</title></g>`);
        });
        const hasBacks = backs.length > 0;
        y = top + cardHeight + (hasBacks ? 74 : 24);
        widest = Math.max(widest, xOf(lane.nodes.length - 1) + card + pad);
    });
    return `<svg class="diagram" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${widest} ${y}" width="${widest}" height="${y}" role="img" aria-label="Pages each actor landed on" fill="currentColor" font-size="12" font-family="system-ui, sans-serif"><defs>${arrowDefs}</defs>${parts.join("")}</svg>`;
}
