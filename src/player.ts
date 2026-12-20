import type { InlinedVideo } from "./media.js";
import type { ProofRun } from "./types.js";

function inline(run: ProofRun): string {
  return JSON.stringify(run).replaceAll("<", "\\u003c");
}

const style: string = `
:root{color-scheme:dark;--bg:#16191c;--panel:#1f2327;--row:#262b30;--ink:#eef1f3;--mute:#a3adb5;--line:#353b41;--now:#eef1f3;--on-now:#16191c;--ok:#4cd38a;--bad:#f0b429}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
header,section{padding:16px max(4vw,16px)}
h1{font-size:22px;margin:0 0 4px}h2{font-size:18px;margin:0 0 10px}
.mute{color:var(--mute)}
.verdicts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.verdicts a{color:var(--ink);text-decoration:none;background:var(--panel);border-radius:8px;padding:6px 10px}
.proved{color:var(--ok)}.failed{color:var(--bad)}
.flow{display:grid;grid-template-columns:minmax(0,2fr) minmax(300px,1fr);gap:16px;align-items:start}
@media(max-width:720px){.flow{grid-template-columns:minmax(0,1fr)}}
video{width:100%;max-height:80vh;border-radius:10px;background:#000;display:block}
.caption{margin-top:8px;background:#000;border-radius:8px;padding:8px 12px;min-height:40px}
.caption b{color:var(--mute);margin-inline-end:8px}
.side{background:var(--panel);border-radius:10px;display:flex;flex-direction:column;overflow:hidden;height:60vh}
.bar{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid var(--line);color:var(--mute);font-size:13px}
.bar button{min-height:32px;padding:0 10px;border-radius:6px;border:1px solid var(--line);background:none;color:var(--ink);font:inherit;cursor:pointer}
.list{flex:1;overflow-y:auto;padding:8px}
.step{margin-bottom:6px}
.head{display:flex;align-items:center;gap:8px;width:100%;min-height:40px;padding:6px 10px;border:0;border-radius:8px;background:var(--row);color:var(--ink);font:500 14px system-ui,sans-serif;text-align:start;cursor:pointer}
.head .n,.head .t{font-size:12px;color:var(--mute)}.head .t{margin-inline-start:auto}
.chev{display:inline-block;width:12px;transition:transform .15s}.closed .chev{transform:rotate(-90deg)}
@media(prefers-reduced-motion:reduce){.chev{transition:none}}
.step.now>.head{background:var(--now);color:var(--on-now)}.step.now>.head .n,.step.now>.head .t{color:var(--on-now)}
.step.fail>.head{outline:2px solid var(--bad)}
.closed .body{display:none}
.body{margin-inline-start:16px;padding:4px 0 2px 14px;border-inline-start:2px solid var(--line)}
.ev{font-size:14px;padding:3px 6px;color:var(--mute);cursor:pointer}.ev.on{color:var(--ink)}.ev.fail{color:var(--bad)}
.k{font-size:12px;opacity:.75;margin-inline-end:6px}
.r{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 8px;align-items:center;padding:4px 6px;border-radius:6px;font:12.5px/1.4 ui-monospace,monospace;cursor:pointer}
.r:hover{background:var(--row)}
.d{width:8px;height:8px;border-radius:50%;background:var(--mute)}.d.write,.d.destructive{background:var(--ink)}.d.system{background:none;border:2px solid var(--ink)}.d.test{background:none;border:2px dashed var(--ok);border-radius:2px}
.ms{color:var(--mute);font-size:12px}
.r.bad span:nth-child(2){color:var(--bad)}
.more{grid-column:2/4;font:12.5px/1.5 system-ui,sans-serif;color:var(--mute);display:none}.r.open .more{display:block}
.more span{display:inline-block;margin-inline-end:12px}
.kid{margin-inline-start:16px;border-inline-start:2px dashed var(--line)}
.fold{font-size:13px;color:var(--mute);padding:4px 6px;cursor:pointer}
[hidden]{display:none!important}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.tab{display:flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:none;color:var(--ink);font:500 13px system-ui,sans-serif;cursor:pointer}
.tab.on{background:var(--now);color:var(--on-now);border-color:var(--now)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ok);flex:none}.dot.bad{background:var(--bad)}
.compare{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px;align-items:start}
.col{display:flex;flex-direction:column;gap:5px;padding:10px;border:0;border-radius:10px;background:var(--panel);color:var(--ink);font:13px/1.4 system-ui,sans-serif;text-align:start;cursor:pointer}
.col:hover{outline:1px solid var(--line)}
.col h4{display:flex;align-items:center;gap:6px;margin:0;font-size:14px}
.col img{width:100%;border-radius:6px;display:block;margin:2px 0}
.params{font-size:12px;color:var(--mute)}
.st{background:var(--row);border-radius:6px;padding:5px 8px}.st.diff{outline:1.5px solid var(--ink)}
.said{font-size:12.5px;padding:0 8px;color:var(--ok)}.said.fail{color:var(--bad)}
.same{color:var(--mute)}.said.same{color:var(--mute)}
.fork{font-size:12px;color:var(--ink);font-weight:600;padding-top:2px}
.variation{padding:0}.variation h3{font-size:16px;margin:0 0 4px}
.extras{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;margin-top:8px}.extras video{max-height:40vh}
`;

const script: string = `
const run = JSON.parse(document.getElementById("run").textContent);
const media = Object.fromEntries(JSON.parse(document.getElementById("media").textContent).map((video) => [video.file, video.base64]));
function source(file) {
  const data = media[file];
  if (!data) return file;
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: "video/webm" }));
}
function text(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}
function seconds(value) {
  return value.toFixed(1) + " s";
}
const verdicts = document.getElementById("verdicts");
const flows = document.getElementById("flows");
function flowSection(flow, number, inGroup) {
  const section = document.createElement("section");
  section.id = "flow-" + number;
  if (inGroup) section.className = "variation";
  section.append(text(inGroup ? "h3" : "h2", inGroup ? flow.scenario.name : flow.title));
  section.append(text("p", flow.project + (flow.error ? " · " + flow.error : ""), "mute"));
  const grid = document.createElement("div");
  grid.className = "flow";
  const left = document.createElement("div");
  const video = document.createElement("video");
  video.controls = true;
  video.muted = true;
  video.playsInline = true;
  if (flow.video) video.src = source(flow.video);
  const caption = document.createElement("div");
  caption.className = "caption";
  left.append(video, caption);
  const side = document.createElement("div");
  side.className = "side";
  const bar = document.createElement("div");
  bar.className = "bar";
  const noted = flow.trail.filter((entry) => entry.source === "test").length;
  const lane = (!flow.trailRead ? "server not read" : flow.trail.length - noted + " on the server") + (noted ? " · " + noted + " from the test" : "");
  const foldAll = text("button", "Fold all");
  foldAll.type = "button";
  bar.append(text("span", "Timeline · " + lane), foldAll);
  const list = document.createElement("div");
  list.className = "list";
  side.append(bar, list);
  const steps = [];
  let open = null;
  flow.events.forEach((event, index) => {
    if (event.kind === "step" || open === null) {
      open = { at: event.at, title: event.kind === "step" ? event : null, events: [], index: steps.length };
      steps.push(open);
    }
    open.events.push({ event, index });
  });
  const folded = new Set();
  const readsOpen = new Set();
  const evNodes = [];
  function seek(at) { video.currentTime = at + 0.05; video.pause(); }
  function row(entry) {
    const node = document.createElement("div");
    node.className = "r" + (/^(refused|failed|error)$/.test(entry.outcome || "") ? " bad" : "");
    node.append(text("span", "", "d " + (entry.source === "test" ? "test" : entry.effect || "read")), text("span", entry.name), text("span", entry.milliseconds === undefined ? "" : entry.milliseconds + " ms", "ms"));
    const more = document.createElement("div");
    more.className = "more";
    [entry.effect, entry.outcome, entry.actor && "by " + entry.actor, ...Object.entries(entry.detail || {}).map(([key, value]) => key + " " + value)]
      .filter(Boolean).forEach((part) => more.append(text("span", part)));
    node.append(more);
    node.addEventListener("click", () => node.classList.toggle("open"));
    return node;
  }
  function draw() {
    list.replaceChildren();
    evNodes.length = 0;
    steps.forEach((step, at) => {
      const box = document.createElement("div");
      box.className = "step" + (folded.has(at) ? " closed" : "");
      const rows = flow.trail.filter((entry) => entry.step === at);
      const head = document.createElement("button");
      head.type = "button";
      head.className = "head";
      const next = steps[at + 1];
      const end = next ? next.at : Number.isFinite(video.duration) ? video.duration : flow.events[flow.events.length - 1].at;
      head.append(text("span", "▾", "chev"), document.createTextNode(step.title ? step.title.text : "Before the first step"),
        text("span", rows.length ? rows.length + (rows.length === 1 ? " row" : " rows") : "", "n"), text("span", end > step.at ? seconds(end - step.at) : "", "t"));
      head.addEventListener("click", () => { folded.has(at) ? folded.delete(at) : folded.add(at); draw(); });
      const body = document.createElement("div");
      body.className = "body";
      step.events.forEach(({ event, index }) => {
        if (event.kind === "step") return;
        const node = text("div", "", "ev" + (event.kind === "fail" ? " fail" : ""));
        node.append(text("span", event.kind, "k"), document.createTextNode(event.text));
        node.addEventListener("click", () => seek(event.at));
        node.dataset.at = event.at;
        evNodes.push(node);
        body.append(node);
      });
      const reads = rows.filter((entry) => !entry.effect || entry.effect === "read");
      const rest = rows.filter((entry) => !reads.includes(entry));
      const kids = new Set(rest.filter((entry) => entry.effect === "system" && entry.requestId && rows.some((other) => other !== entry && other.effect !== "system" && other.requestId === entry.requestId)));
      rest.filter((entry) => !kids.has(entry)).forEach((entry) => {
        body.append(row(entry));
        rest.filter((kid) => kids.has(kid) && kid.requestId === entry.requestId).forEach((kid) => {
          const wrap = document.createElement("div");
          wrap.className = "kid";
          wrap.append(row(kid));
          body.append(wrap);
        });
      });
      if (reads.length) {
        const names = [...new Set(reads.map((entry) => entry.name))].join(", ");
        const fold = text("div", (readsOpen.has(at) ? "▾ " : "▸ ") + reads.length + (reads.length === 1 ? " read · " : " reads · ") + names, "fold");
        fold.addEventListener("click", () => { readsOpen.has(at) ? readsOpen.delete(at) : readsOpen.add(at); draw(); });
        body.append(fold);
        if (readsOpen.has(at)) reads.forEach((entry) => body.append(row(entry)));
      }
      box.append(head, body);
      step.box = box;
      list.append(box);
    });
    last = -2;
    paint();
  }
  foldAll.addEventListener("click", () => {
    const close = folded.size < steps.length;
    steps.forEach((step, at) => (close ? folded.add(at) : folded.delete(at)));
    foldAll.textContent = close ? "Open all" : "Fold all";
    draw();
  });
  if (flow.extraVideos.length) {
    const extras = document.createElement("div");
    extras.className = "extras";
    flow.extraVideos.forEach((file) => {
      const clip = document.createElement("video");
      clip.controls = true;
      clip.muted = true;
      clip.playsInline = true;
      clip.src = source(file);
      clip.title = file;
      extras.append(clip);
    });
    left.append(extras);
  }
  grid.append(left, side);
  section.append(grid);
  let last = -2;
  function paint() {
    const time = video.currentTime;
    let now = -1;
    steps.forEach((step, at) => { if (step.at <= time) now = at; });
    steps.forEach((step, at) => {
      step.box.classList.toggle("now", at === now);
      step.box.classList.toggle("fail", step.events.some(({ event }) => event.kind === "fail" && event.at <= time));
    });
    evNodes.forEach((node) => node.classList.toggle("on", Number(node.dataset.at) <= time));
    const said = flow.events.filter((event) => event.at <= time).pop();
    caption.replaceChildren();
    if (said) caption.append(text("b", said.kind), document.createTextNode(said.text));
    if (now !== last && now >= 0) {
      last = now;
      const box = steps[now].box;
      list.scrollTo({ top: box.offsetTop - list.offsetTop - Math.max(0, (list.clientHeight - box.clientHeight) / 2), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }
  function fit() {
    if (matchMedia("(min-width: 721px)").matches && video.clientHeight > 0) side.style.height = left.clientHeight + "px";
    else side.style.height = "";
  }
  video.addEventListener("timeupdate", paint);
  video.addEventListener("seeked", paint);
  video.addEventListener("loadedmetadata", () => { fit(); draw(); });
  const sized = new ResizeObserver(fit);
  sized.observe(left);
  draw();
  return section;
}
function paramsText(scenario) {
  return Object.entries(scenario.params || {}).map(([key, value]) => key + " " + value).join(" · ");
}
function dot(flow) {
  return text("span", "", "dot" + (flow.verdict === "proved" ? "" : " bad"));
}
function column(flow, forksAt, pick) {
  // Each column pictures where its variation ended up.
  const box = document.createElement("button");
  box.type = "button";
  box.className = "col";
  box.addEventListener("click", pick);
  const head = text("h4", "");
  head.append(dot(flow), document.createTextNode(flow.scenario.name));
  box.append(head);
  const params = paramsText(flow.scenario);
  if (params) box.append(text("div", params, "params"));
  const pictured = flow.events.filter((event) => event.shot).pop();
  if (pictured) {
    const shot = document.createElement("img");
    shot.src = pictured.shot;
    shot.alt = "The page at: " + pictured.text;
    shot.loading = "lazy";
    shot.addEventListener("error", () => shot.remove());
    box.append(shot);
  }
  let at = -1;
  let node = null;
  flow.events.forEach((event) => {
    if (event.kind === "step") {
      at += 1;
      if (at === forksAt) box.append(text("div", "Forks here", "fork"));
      node = text("div", event.text, "st " + (forksAt === undefined || at < forksAt ? "same" : "diff"));
      box.append(node);
      return;
    }
    if (event.kind === "hint") return;
    const said = text("div", (event.kind === "fail" ? "✗ " : "✓ ") + event.text, "said" + (event.kind === "fail" ? " fail" : ""));
    if (forksAt !== undefined && at < forksAt) said.classList.add("same");
    box.append(said);
  });
  return box;
}
function groupSection(item) {
  const section = document.createElement("section");
  section.id = "group-" + item.numbers[0];
  section.className = "group";
  const proved = item.flows.filter((flow) => flow.verdict === "proved").length;
  const forksAt = item.flows[0].scenario.forksAt;
  section.append(text("h2", item.group));
  section.append(text("p", item.flows[0].project + " · " + proved + " of " + item.flows.length + " variations proved" + (forksAt === undefined ? "" : " · forks at step " + (forksAt + 1)), "mute"));
  const tabs = document.createElement("div");
  tabs.className = "tabs";
  tabs.setAttribute("role", "tablist");
  const compare = document.createElement("div");
  compare.className = "compare";
  const views = [compare];
  const buttons = [];
  function pick(index) {
    views.forEach((view, at) => (view.hidden = at !== index));
    buttons.forEach((button, at) => {
      button.classList.toggle("on", at === index);
      button.setAttribute("aria-selected", String(at === index));
    });
  }
  function tab(label, flow) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tab";
    button.setAttribute("role", "tab");
    if (flow) button.append(dot(flow));
    button.append(document.createTextNode(label));
    const index = buttons.length;
    button.addEventListener("click", () => pick(index));
    buttons.push(button);
    tabs.append(button);
  }
  tab("Compare all");
  item.flows.forEach((flow, at) => {
    tab(flow.scenario.name, flow);
    compare.append(column(flow, forksAt, () => pick(at + 1)));
    const view = flowSection(flow, item.numbers[at], true);
    const params = paramsText(flow.scenario);
    if (params) view.querySelector("p").textContent += " · " + params;
    views.push(view);
  });
  section.append(tabs, ...views);
  pick(0);
  return section;
}
const shown = [];
const groups = new Map();
run.flows.forEach((flow, number) => {
  if (!flow.scenario) {
    shown.push({ flow, number });
    return;
  }
  const key = [flow.flow, flow.project, flow.scenario.group].join("\u0000");
  const known = groups.get(key);
  if (known) {
    known.flows.push(flow);
    known.numbers.push(number);
    return;
  }
  const item = { group: flow.scenario.group, flows: [flow], numbers: [number] };
  groups.set(key, item);
  shown.push(item);
});
shown.forEach((item) => {
  if (item.flow) {
    const link = text("a", item.flow.title + ": " + item.flow.verdict, item.flow.verdict);
    link.href = "#flow-" + item.number;
    verdicts.append(link);
    flows.append(flowSection(item.flow, item.number, false));
    return;
  }
  const proved = item.flows.filter((flow) => flow.verdict === "proved").length;
  const link = text("a", item.group + ": " + proved + " of " + item.flows.length + " proved", proved === item.flows.length ? "proved" : "failed");
  link.href = "#group-" + item.numbers[0];
  verdicts.append(link);
  flows.append(groupSection(item));
});
`;

export function playerOf(run: ProofRun, videos: InlinedVideo[] = []): string {
  const proved: number = run.flows.filter((flow) => flow.verdict === "proved").length;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Proof run</title>
<style>${style}</style></head><body>
<header><h1>Proved ${proved} of ${run.flows.length} flows</h1>
<p class="mute" id="where"></p><nav class="verdicts" id="verdicts"></nav></header>
<main id="flows"></main>
<script type="application/json" id="run">${inline(run)}</script>
<script type="application/json" id="media">${JSON.stringify(videos)}</script>
<script>{${script}
document.getElementById("where").textContent = run.against + " · " + run.baseUrl + " · " + run.commit + " · " + run.startedAt;
}</script>
</body></html>
`;
}
