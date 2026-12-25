import { pagesOf, pagesSvg, sequenceOf, sequenceSvg } from "./diagram.js";
import { contentsOf, isUnsafe } from "./contents.js";
import type { InlinedPage, InlinedVideo } from "./media.js";
import type { InlinedPicture } from "./pictures.js";
import { reelSource, reelStyle } from "./reel-view.js";
import { headlinesOf, isKept, saidOf } from "./result.js";
import type { ProofRun, ProvenFlow } from "./types.js";
import { notKnown, versionText } from "./version.js";

function inline(run: ProofRun): string {
  return JSON.stringify(run).replaceAll("<", "\\u003c");
}

function escaped(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
}

const style: string = `
:root{color-scheme:dark;--bg:#16191c;--panel:#1f2327;--row:#262b30;--ink:#eef1f3;--mute:#a3adb5;--line:#353b41;--now:#eef1f3;--on-now:#16191c;--ok:#4cd38a;--bad:#ff7a6e}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
header,section{padding:16px max(4vw,16px)}
h1{font-size:22px;margin:0 0 4px}h2{font-size:18px;margin:0 0 10px}
.mute{color:var(--mute)}
.verdicts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.verdicts a{color:var(--ink);text-decoration:none;background:var(--panel);border-radius:8px;padding:6px 10px}
.good{color:var(--ok)}.bad{color:var(--bad)}.none{color:var(--mute)}
.result{margin:0 0 12px;display:flex;flex-direction:column;gap:6px}
.result p{margin:0;overflow-wrap:anywhere}
.result .came{font-weight:600;font-size:16px}.result .came span{font-weight:400;color:var(--ink)}
.result summary{cursor:pointer;color:var(--mute);font-size:13px}
.result pre{margin:6px 0 0;padding:10px 12px;border-radius:8px;background:var(--panel);font:12.5px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:40vh;overflow-y:auto}
.result ul{margin:4px 0 0;padding-inline-start:20px;font-size:14px}
.tries{display:flex;gap:8px;flex-wrap:wrap}.tries button{min-height:32px;padding:0 10px;border-radius:6px;border:1px solid var(--line);background:none;color:var(--ink);font:inherit;font-size:13px;cursor:pointer}
.unsafe{font-weight:600;margin:6px 0}
.filenote{padding:0 max(4vw,16px)}.filenote p{margin:8px 0 0}
.carries{margin-top:8px;font-size:13px;color:var(--mute)}.carries summary{cursor:pointer}.carries ul{margin:6px 0 0;padding-inline-start:20px}.carries li{overflow-wrap:anywhere}.carries .bad{color:var(--bad)}.carries .warn{color:var(--ink)}
.earlier{margin-top:16px;padding-top:12px;border-top:1px dashed var(--line)}
.flow{display:grid;grid-template-columns:minmax(0,2fr) minmax(300px,1fr);gap:16px;align-items:start}
@media(max-width:720px){.flow{grid-template-columns:minmax(0,1fr)}}
${reelStyle}
.reel{border-radius:10px;cursor:pointer}
.whose{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;font-size:13px;color:var(--mute)}
.whose button{min-height:28px;padding:0 10px;border-radius:999px;border:1px solid var(--line);background:none;color:var(--ink);font:inherit;cursor:pointer}
.whose button.on{background:var(--now);color:var(--on-now);border-color:var(--now)}
.also{display:flex;flex-wrap:wrap;gap:10px;margin-top:8px}
.also figure{margin:0;width:min(280px,100%)}.also img{display:block;width:100%;border-radius:6px;background:#fff}.also figcaption{font-size:13px;color:var(--mute);margin-bottom:4px}
.tested{font-size:12.5px;color:var(--mute);overflow-wrap:anywhere}
.apart{margin-top:4px;padding-top:2px;border-top:1px dashed var(--line)}
.screen{--ar:1.7778;width:100%;max-width:min(100%,1280px,calc(78vh * var(--ar)));margin-inline:auto}
.flow{max-width:1800px;margin-inline:auto}
.player{border-radius:10px}.player:focus-visible{outline:2px solid var(--ink);outline-offset:4px}
.screen{position:relative}
.overlay{display:flex;align-items:flex-start;gap:8px;margin-top:8px;padding:6px 10px;border-radius:8px;background:var(--panel);font-size:14px;line-height:1.4;min-height:calc(2.8em + 12px);pointer-events:none}
.overlay[hidden]{display:none}
.overlay.empty{visibility:hidden}
.overlay .sq{margin-top:.4em}
.overlay .say{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.overlay b{color:var(--mute);font-weight:500;font-size:12px}
.sq{flex:none;width:10px;height:10px;border-radius:3px;background:var(--mute)}.sq.check{background:var(--ok)}.sq.fail{background:var(--bad)}.sq.hint{background:none;border:1px solid var(--mute)}
.page{position:absolute;left:0;top:0;border:0;background:#fff;transform-origin:0 0;border-radius:10px}
.page[hidden]{display:none}
.screen.html>.reel{visibility:hidden}
.lead{position:absolute;inset:0;display:flex;flex-direction:column;gap:8px;padding:20px 22px;border-radius:10px;background:linear-gradient(180deg,rgba(12,14,16,.55),rgba(12,14,16,.94));color:#eef1f3;overflow-y:auto}
.lead>:first-child{margin-top:auto}
.lead[hidden]{display:none}
.lead .kicker{margin:0;color:#a3adb5;font-size:13px;overflow-wrap:anywhere}
.lead .about{margin:0;font-size:14px;line-height:1.45;color:#d5dbe0;overflow-wrap:anywhere}.lead .about.what{font-size:15px;color:#eef1f3}
.lead h3{margin:0;font-size:22px;line-height:1.25}
.lead .detail{margin:0;color:#a3adb5;font-size:13px}
.lead ul{margin:4px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:4px}
.lead li{display:flex;align-items:flex-start;gap:8px;font-size:14px;overflow-wrap:anywhere}
.screen.lead-on>.reel{visibility:hidden}
.pagebar{position:absolute;right:12px;top:12px;display:flex;gap:6px;align-items:center;padding:4px 4px 4px 10px;border-radius:8px;background:rgba(0,0,0,.82);font-size:13px}
.pagebar[hidden]{display:none}
.pagebar button{min-height:28px;padding:0 8px;border-radius:6px;border:1px solid var(--line);background:none;color:var(--ink);font:inherit;cursor:pointer}
.sq.snapshot{background:#6cb6ff}
.mk.snapshot::before{background:#6cb6ff;height:16px}
.tip .has{color:#6cb6ff;font-size:12px;margin-top:4px}
.ev .pg{margin-inline-start:6px;font-size:11px;color:#6cb6ff;border:1px solid #6cb6ff;border-radius:4px;padding:0 4px}
.clock{position:absolute;right:12px;bottom:10px;padding:2px 8px;border-radius:6px;background:rgba(0,0,0,.75);font:12px ui-monospace,monospace;pointer-events:none}
.controls{display:flex;align-items:center;gap:8px;margin-top:8px}
.controls button,.tools button{min-height:34px;padding:0 10px;border-radius:6px;border:1px solid var(--line);background:none;color:var(--ink);font:inherit;font-size:13px;cursor:pointer}
.controls .play{min-width:72px;background:var(--row)}
.controls select{min-height:34px;border-radius:6px;border:1px solid var(--line);background:var(--panel);color:var(--ink);font:inherit;font-size:13px}
.track{position:relative;flex:1;height:44px}
.marks{position:absolute;inset:0 0 18px}
.controls .mk{position:absolute;top:0;width:14px;min-height:0;height:26px;margin-left:-7px;padding:0;border:0;border-radius:0;background:none;cursor:pointer}
.mk::before{content:"";position:absolute;left:50%;bottom:0;transform:translateX(-50%);width:4px;height:22px;border-radius:2px;background:var(--ok);box-sizing:border-box}
.mk.overview::before{background:#6cb6ff;width:8px;height:26px;border-radius:2px 8px 8px 2px}
.mk.step::before{background:var(--mute);height:12px}
.mk.hint::before{background:none;border:1px solid var(--mute);height:12px}
.mk.fail::before{background:var(--bad);width:8px}
.mk.sev-critical::before{height:26px;width:6px}.mk.sev-minor::before{height:14px}
.mk.check.sev-critical::before{box-shadow:0 0 0 1px var(--bg)}
.sevtag{margin-inline-start:6px;padding:0 5px;border-radius:4px;border:1px solid var(--line);font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:var(--mute)}.sevtag.critical{color:var(--ink);border-color:var(--ink)}
.mk.picked::before{box-shadow:0 0 0 2px var(--bg),0 0 0 4px var(--ink)}
.mk:focus-visible{outline:2px solid var(--ink);border-radius:3px}
.scrub{position:absolute;left:0;right:0;bottom:0;width:100%;height:18px;margin:0;-webkit-appearance:none;appearance:none;background:transparent;cursor:pointer}
.scrub::-webkit-slider-runnable-track{height:2px;background:var(--line)}
.scrub::-moz-range-track{height:2px;background:var(--line)}
.scrub::-webkit-slider-thumb{-webkit-appearance:none;width:4px;height:16px;margin-top:-7px;border-radius:2px;background:var(--ink)}
.scrub::-moz-range-thumb{width:4px;height:16px;border:0;border-radius:2px;background:var(--ink)}
.tip{position:absolute;bottom:calc(100% + 6px);z-index:2;width:260px;padding:8px;border-radius:8px;background:#000;border:1px solid var(--line);font-size:13px;pointer-events:none;transform:translateX(-50%)}
.tip[hidden]{display:none}
.tip .line{display:flex;align-items:center;gap:6px}.tip .line+.line{margin-top:4px}
.tip .when{margin-inline-start:auto;color:var(--mute);font:12px ui-monospace,monospace}
.tip .kind{color:var(--mute)}
.tip img{display:block;width:100%;margin-top:6px;border-radius:4px;background:#fff}
.tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-top:6px;font-size:13px;color:var(--mute)}
.tools button[aria-pressed=false]{color:var(--mute)}.tools button[aria-pressed=true]{background:var(--row)}
.tools .gap{flex:1}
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
.diagrams{margin-top:16px;background:var(--panel);border-radius:10px;overflow:hidden}
.dtabs{display:flex;gap:6px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--line);color:var(--mute);font-size:13px}
.dtabs button{min-height:32px;padding:0 12px;border-radius:6px;border:1px solid var(--line);background:none;color:var(--ink);font:inherit;cursor:pointer}
.dtabs button[aria-pressed=true]{background:var(--now);color:var(--on-now)}
.dtabs span{margin-inline-start:auto}
.view{overflow-x:auto;padding:12px;color:var(--ink)}
.view svg{display:block;max-width:none}
.seek{cursor:pointer}.seek:hover text{text-decoration:underline}
[hidden]{display:none!important}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.tab{display:flex;align-items:center;gap:6px;min-height:36px;max-width:100%;padding:6px 12px;border-radius:999px;border:1px solid var(--line);background:none;color:var(--ink);font:500 13px system-ui,sans-serif;cursor:pointer;text-align:start}
.tab.on{background:var(--now);color:var(--on-now);border-color:var(--now)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--ok);flex:none}.dot.bad{background:var(--bad)}.dot.none{background:var(--mute)}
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
.fork-box{margin-bottom:6px;border:1px dashed var(--line);border-radius:10px;padding:6px}
.fork-box .fork{padding:2px 4px 6px}
.var{margin-bottom:4px}.var>.head{background:none;border:1px solid var(--line)}.var.mine>.head{background:var(--row)}
.var .dot{margin-inline-end:2px}.var>.head .n{margin-inline-start:6px}
.var.mine .vbody{display:none;padding-top:6px}.var.mine.open .vbody{display:block}
.var:not(.mine)>.head .chev,.var.mine:not(.open)>.head .chev{transform:rotate(-90deg)}
.variation{padding:0}.variation h3{font-size:16px;margin:0 0 4px}
.focusbar{display:none;position:sticky;top:0;z-index:5;align-items:center;gap:10px;padding:8px max(4vw,16px);background:var(--panel);border-bottom:1px solid var(--line)}
.focusbar .what{flex:1;text-align:center;font-weight:500}
.focusbar button,.focustoggle{min-height:34px;padding:0 12px;border-radius:6px;border:1px solid var(--line);background:none;color:var(--ink);font:inherit;font-size:13px;cursor:pointer}
.focustoggle{margin-top:10px}.focustoggle[aria-pressed=true]{background:var(--row)}
body.focus .focusbar{display:flex}
body.focus header,body.focus .tabs,body.focus .compare{display:none}
body.focus main>section:not(.current){display:none}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10;padding:8px 14px;border-radius:8px;background:var(--now);color:var(--on-now);font-size:14px;pointer-events:none}
`;

const script: string = `
${reelSource}
const run = JSON.parse(document.getElementById("run").textContent);
const diagrams = JSON.parse(document.getElementById("diagrams").textContent);
const results = JSON.parse(document.getElementById("results").textContent);
const came = new Map(run.flows.map((flow, index) => [flow, results[index].said]));
const stamps = new Map(run.flows.map((flow, index) => [flow, results[index].stamp]));
const stored = JSON.parse(document.getElementById("stored").textContent);
const pages = Object.fromEntries(JSON.parse(document.getElementById("pages").textContent).map((page) => [page.file, page.html.replace(/proof-stored:(\\d+);/g, (_, at) => stored[at])]));
const pictures = JSON.parse(document.getElementById("pictures").textContent);
/** A picture from inside this file, or, when it isn't here, from the folder beside it. */
function inside(file) { return stored[pictures[file]] || file; }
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
function flowSection(flow, number, inGroup, group) {
  const section = document.createElement("section");
  section.id = "flow-" + number;
  if (inGroup) section.className = "variation";
  section.append(text(inGroup ? "h3" : "h2", inGroup ? variationName(flow.scenario) : flow.title));
  section.append(text("p", flow.project + (stamps.get(flow) ? " · " + stamps.get(flow) : ""), "mute"));
  if (flow.note) section.append(text("p", flow.note, "mute"));
  section.append(resultOf(flow));
  if (!flow.video && !flow.events.length) {
    // Skipped, or never started: the reason is all there is.
    section.stop = () => {};
    section.start = () => {};
    return section;
  }
  const grid = document.createElement("div");
  grid.className = "flow";
  const left = document.createElement("div");
  const player = document.createElement("div");
  player.className = "player";
  player.tabIndex = 0;
  player.setAttribute("aria-label", "Video of " + flow.title + ". Left and right arrows jump between marks, up and down arrows move between proofs in the focused view, Shift with an arrow steps one frame, Space plays or pauses.");
  const screen = document.createElement("div");
  screen.className = "screen";
  const video = reelOf(flow, source);
  if (!video.clips.some((clip) => clip.file)) screen.style.setProperty("--ar", "3.2");
  const whose = document.createElement("div");
  whose.className = "whose";
  whose.hidden = video.clips.length < 2;
  const people = video.clips.map((clip, index) => {
    const button = text("button", clip.label);
    button.type = "button";
    button.addEventListener("click", () => { video.pinned = video.pinned === index ? null : index; whoseNow(); });
    return button;
  });
  const following = text("button", "Follow the proof");
  following.type = "button";
  following.addEventListener("click", () => { video.pinned = null; whoseNow(); });
  function whoseNow() {
    people.forEach((button, index) => {
      button.classList.toggle("on", index === video.shown);
      button.setAttribute("aria-pressed", String(index === video.pinned));
      button.title = index === video.pinned ? "Go back to the page in use" : "Stay on this page";
    });
    following.hidden = video.pinned === null;
  }
  whose.append(text("span", "On screen"), ...people, following);
  video.addEventListener("switch", whoseNow);
  whoseNow();
  const overlay = text("div", "", "overlay");
  const clock = text("div", "", "clock");
  const page = document.createElement("iframe");
  page.className = "page";
  page.setAttribute("sandbox", "allow-same-origin");
  page.setAttribute("title", "The page as HTML at this moment");
  page.tabIndex = -1;
  page.hidden = true;
  const pagebar = document.createElement("div");
  pagebar.className = "pagebar";
  pagebar.hidden = true;
  const pageLabel = text("span", "Page as HTML");
  const pageOpen = text("button", "Open ↗");
  pageOpen.type = "button";
  pageOpen.title = "Open this capture in its own tab, to inspect it";
  const pageVideo = text("button", "Video");
  pageVideo.type = "button";
  pageVideo.title = "Show the video frame instead";
  pagebar.append(pageLabel, pageOpen, pageVideo);
  const lead = document.createElement("div");
  lead.className = "lead";
  lead.hidden = true;
  if (flow.scenario) {
    lead.append(text("p", flow.scenario.group, "kicker"));
    if (flow.scenario.groupDescription) lead.append(text("p", flow.scenario.groupDescription, "about"));
    lead.append(text("h3", variationName(flow.scenario)));
    const steps = flow.events.filter((event) => event.kind === "step").map((event) => event.text);
    const said = flow.scenario.description || (steps.length ? "This variation: " + steps.join(", then ") + "." : "");
    if (said) lead.append(text("p", said, "about what"));
  } else {
    lead.append(text("h3", flow.title));
    if (flow.description) lead.append(text("p", flow.description, "about what"));
  }
  // The load is cut from the video, so a slow one is said here.
  if (flow.loadSeconds >= 5) lead.append(text("p", "The first page took " + flow.loadSeconds.toFixed(1) + " s to show. That wait is not in the video.", "detail"));
  const checks = flow.events.filter((event) => event.kind === "check" || event.kind === "fail");
  if (checks.length) {
    const failing = checks.filter((event) => event.kind === "fail").length;
    lead.append(text("p", failing ? (checks.length === failing ? "What did not hold" : "What held, and what did not") : "What held", "kicker"));
    const list = document.createElement("ul");
    checks.forEach((event) => {
      const item = document.createElement("li");
      item.append(text("span", event.kind === "fail" ? "✕" : "✓", event.kind === "fail" ? "bad" : "good"), document.createTextNode(event.text));
      list.append(item);
    });
    lead.append(list);
  }
  if ((flow.notCovered || []).length) {
    lead.append(text("p", "Not covered", "kicker"));
    const list = document.createElement("ul");
    flow.notCovered.forEach((what) => list.append(text("li", what)));
    lead.append(list);
  }
  screen.append(video, page, lead, pagebar, clock);
  const controls = document.createElement("div");
  controls.className = "controls";
  const play = text("button", "Play", "play");
  play.type = "button";
  const track = document.createElement("div");
  track.className = "track";
  const markBox = document.createElement("div");
  markBox.className = "marks";
  const scrub = document.createElement("input");
  scrub.type = "range";
  scrub.className = "scrub";
  scrub.min = "0";
  scrub.step = "any";
  scrub.value = "0";
  scrub.setAttribute("aria-label", "Video position");
  const tip = text("div", "", "tip");
  tip.hidden = true;
  track.append(markBox, scrub, tip);
  const speed = document.createElement("select");
  speed.setAttribute("aria-label", "Speed");
  [1, 0.5, 0.25].forEach((rate) => { const option = text("option", rate + "×"); option.value = String(rate); speed.append(option); });
  const full = text("button", "Full screen");
  full.type = "button";
  controls.append(play, track, speed, full);
  const tools = document.createElement("div");
  tools.className = "tools";
  const caption = document.createElement("div");
  caption.className = "caption";
  const also = document.createElement("div");
  also.className = "also";
  player.append(whose, screen, overlay, controls, tools, also);
  left.append(player, caption);
  const side = document.createElement("div");
  side.className = "side";
  const bar = document.createElement("div");
  bar.className = "bar";
  const noted = flow.trail.filter((entry) => entry.source === "test").length;
  const lane = (flow.trailFailed ? "the server could not be read" : !flow.trailRead ? "server not read" : flow.trail.length - noted + (flow.trailStandIn ? " made-up server rows (stand-in)" : " on the server")) + (noted ? " · " + noted + " from the test" : "");
  const foldAll = text("button", "Fold all");
  foldAll.type = "button";
  const untagged = flow.untagged || [];
  const about = text("span", "Timeline · " + lane + (untagged.length ? " · some requests not tagged" : ""));
  if (flow.trailFailed) about.title = flow.trailFailed;
  else if (untagged.length) about.title = "Server work for these is matched by time only: " + untagged.join("; ");
  bar.append(about, foldAll);
  const list = document.createElement("div");
  list.className = "list";
  side.append(bar, list);
  const steps = stepsOf(flow);
  const folded = new Set();
  const readsOpen = new Set();
  const evNodes = [];
  function seek(at) { seekTo(at + 0.001, flow.events.find((event) => event.at === at)); }
  function row(entry) {
    const node = document.createElement("div");
    node.className = "r" + (/^(refused|failed|error)$/.test(entry.outcome || "") ? " bad" : "");
    node.append(text("span", "", "d " + (entry.source === "test" ? "test" : entry.effect || "read")), text("span", entry.name), text("span", entry.milliseconds === undefined ? "" : entry.milliseconds + " ms", "ms"));
    const more = document.createElement("div");
    more.className = "more";
    [entry.standIn && "made up by the flow in place of the app", entry.effect, entry.outcome, entry.actor && "by " + entry.actor, ...Object.entries(entry.detail || {}).map(([key, value]) => key + " " + value)]
      .filter(Boolean).forEach((part) => more.append(text("span", part)));
    node.append(more);
    node.addEventListener("click", () => node.classList.toggle("open"));
    return node;
  }
  let branch = null;
  function draw() {
    list.replaceChildren();
    evNodes.length = 0;
    branch = null;
    let into = list;
    steps.forEach((step, at) => {
      if (group && step.title && flow.scenario && flow.scenario.forksAt === steps.slice(0, at + 1).filter((each) => each.title).length - 1) {
        branch = { at: step.at, node: document.createElement("div"), open: null };
        branch.node.className = "fork-box";
        branch.node.append(text("div", "Variations fork here", "fork"));
        group.flows.forEach((other, index) => {
          const detail = variationDetail(other.scenario);
          const mine = index === group.index;
          const item = document.createElement("div");
          item.className = "var" + (mine ? " mine" : "");
          const label = document.createElement("button");
          label.type = "button";
          label.className = "head";
          label.append(text("span", "▾", "chev"), dot(other), document.createTextNode(variationName(other.scenario)), text("span", detail, "n"), text("span", mine ? "this one" : "show", "t"));
          label.addEventListener("click", () => {
            if (!mine) { group.pick(index); return; }
            branch.open = !(branch.open === null ? video.currentTime >= branch.at : branch.open);
            paint();
          });
          item.append(label);
          if (mine) { branch.body = document.createElement("div"); branch.body.className = "vbody"; item.append(branch.body); branch.item = item; }
          branch.node.append(item);
        });
        list.append(branch.node);
        into = branch.body;
      }
      const box = document.createElement("div");
      box.className = "step" + (folded.has(at) ? " closed" : "");
      const own = flow.trail.filter((entry) => entry.step === step.number);
      // Matched by nothing but the clock: another proof may have caused them.
      const loose = own.filter((entry) => entry.matched === "time");
      const rows = own.filter((entry) => !loose.includes(entry));
      const head = document.createElement("button");
      head.type = "button";
      head.className = "head";
      const next = steps[at + 1];
      const end = next ? next.at : video.duration;
      head.append(text("span", "▾", "chev"), document.createTextNode(step.title ? step.title.text : "Before the first step"),
        text("span", rows.length ? rows.length + (rows.length === 1 ? " row" : " rows") : "", "n"), text("span", end > step.at ? seconds(end - step.at) : "", "t"));
      head.addEventListener("click", () => { folded.has(at) ? folded.delete(at) : folded.add(at); draw(); });
      const body = document.createElement("div");
      body.className = "body";
      step.events.forEach(({ event, index }) => {
        if (event.kind === "step" || !wanted(event)) return;
        const node = text("div", "", "ev" + (event.kind === "fail" ? " fail" : ""));
        node.append(text("span", event.kind, "k"), document.createTextNode(event.text));
        if (hasSeverity && event.kind === "check") node.append(text("span", severityOf(event), "sevtag " + severityOf(event)));
        if (event.why && !event.outside) node.append(text("div", event.why.sentence));
        if ((event.tested || []).length) node.append(text("div", "Tested: " + event.tested.join("; ") + (event.notFilmed ? ". It looked at a page the flow opened by itself, which was not filmed. Open it with actors.open(…) and it will be" : event.valuesOnly ? ". Values only, no page was looked at" : ""), "tested"));
        const where = labelOf(flow, event.page);
        if (where && isCheck(event) && !event.valuesOnly && !event.notFilmed) node.append(text("span", [where, ...(event.also || []).map((other) => labelOf(flow, other.page))].join(" and "), "pg"));
        if (event.before) node.append(text("span", "before the recording", "pg"));
        if (event.html) node.append(text("span", "HTML", "pg"));
        else if (event.missing) { const none = text("span", event.missing.join() === "a picture of this moment" ? "No picture" : "HTML not kept", "pg"); none.title = event.missing.join("; "); node.append(none); }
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
      if (loose.length) {
        const key = "loose-" + at;
        const fold = text("div", (readsOpen.has(key) ? "▾ " : "▸ ") + loose.length + (loose.length === 1 ? " row that" : " rows that") + " may belong to another proof (matched by time only)", "fold apart");
        fold.addEventListener("click", () => { readsOpen.has(key) ? readsOpen.delete(key) : readsOpen.add(key); draw(); });
        body.append(fold);
        if (readsOpen.has(key)) loose.forEach((entry) => body.append(row(entry)));
      }
      box.append(head, body);
      step.box = box;
      into.append(box);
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
  grid.append(left, side);
  section.append(grid);
  section.stop = () => video.pause();
  // A proof that failed opens where it failed. Any other opens on its first frame.
  section.start = () => {
    const failure = flow.failedAt === undefined ? undefined : flow.events.find((event) => event.kind === "fail" && event.at === flow.failedAt);
    if (failure) seekTo(failure.at + 0.001, failure);
    else seekTo(0);
  };
  section.flow = flow;
  const drawn = diagrams[number] || {};
  const drawings = [["pages", "Pages"], ["sequence", "Sequence"]].filter(([kind]) => drawn[kind]);
  if (drawings.length) {
    const box = document.createElement("div");
    box.className = "diagrams";
    const tabs = document.createElement("div");
    tabs.className = "dtabs";
    const view = document.createElement("div");
    view.className = "view";
    const buttons = drawings.map(([kind, label]) => {
      const button = text("button", label);
      button.type = "button";
      button.addEventListener("click", () => {
        view.innerHTML = drawn[kind].replace(/href="(shots\\/[^"]+)"/g, (_, file) => 'href="' + inside(file) + '"');
        buttons.forEach((each) => each.setAttribute("aria-pressed", String(each === button)));
      });
      return button;
    });
    tabs.append(...buttons, text("span", "Click a step, page or arrow to see it"));
    view.addEventListener("click", (click) => {
      const hit = click.target.closest(".seek");
      if (!hit) return;
      seek(Number(hit.dataset.at));
      video.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
    box.append(tabs, view);
    section.append(box);
    buttons[0].click();
  }
  let last = -2;
  let alsoOf = null;
  function paint() {
    const time = video.currentTime;
    let now = -1;
    steps.forEach((step, at) => { if (step.at <= time) now = at; });
    steps.forEach((step, at) => {
      step.box.classList.toggle("now", at === now);
      step.box.classList.toggle("fail", step.events.some(({ event }) => event.kind === "fail" && event.at <= time));
    });
    evNodes.forEach((node) => node.classList.toggle("on", Number(node.dataset.at) <= time));
    scrub.value = String(time);
    if (branch) branch.item.classList.toggle("open", branch.open === null ? time >= branch.at : branch.open);
    clock.textContent = when(time);
    const current = shown().filter((event) => event.kind !== "overview" && event.at <= time).pop();
    // The opening frame of a proof is a card, not the video: what it is, and the checks about to play.
    const opening = video.paused && time < frame && !peek;
    lead.hidden = !opening;
    // The check's caption sits in its own strip under the video, so it never covers the recording.
    overlay.hidden = !options.overlay;
    overlay.classList.toggle("empty", opening || !current);
    overlay.replaceChildren();
    if (current && !opening) overlay.append(text("span", "", "sq " + current.kind), text("b", current.kind + sevText(current)), text("span", current.text + (current.notFilmed ? " (it looked at a page that was not filmed: open it with actors.open)" : current.valuesOnly && video.clips.length ? " (compares values, so the page used last is shown)" : ""), "say"));
    // The other pages this check looked at, as they were at that moment.
    const others = !opening && video.paused && current && current.also && time - current.at < 1.5 / 25 ? current : null;
    if (alsoOf !== others) {
      alsoOf = others;
      also.replaceChildren(...(others ? others.also : []).filter((other) => other.shot).map((other) => {
        const figure = document.createElement("figure");
        const picture = document.createElement("img");
        picture.src = inside(other.shot);
        picture.alt = "";
        picture.addEventListener("error", () => figure.remove());
        figure.append(text("figcaption", "Also looked at: " + (labelOf(flow, other.page) || "another page")), picture);
        return figure;
      }));
    }
    const said = flow.events.filter((event) => event.at <= time).pop();
    caption.replaceChildren();
    if (said) caption.append(text("b", said.kind), document.createTextNode(said.text));
    screen.classList.toggle("lead-on", opening);
    // The page replaces the video only when stopped on its mark (within a frame and a half of it), never while playing or paused somewhere after it.
    showPage(!opening && video.paused && options.html && !peek && said && said.html && time - said.at < 1.5 / 25 ? said : null);
    if (now !== last && now >= 0) {
      last = now;
      const box = steps[now].box;
      list.scrollTo({ top: box.offsetTop - list.offsetTop - Math.max(0, (list.clientHeight - box.clientHeight) / 2), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }
  const frame = 1 / 25;
  const kinds = { overview: true, check: true, fail: true, snapshot: true, step: false, hint: false };
  // A proof opens on an overview card (what it is, the checks about to play). It is a moment on the timeline too, so the arrows can land on it.
  const intro = { kind: "overview", at: 0, text: "Overview: " + (flow.scenario ? variationName(flow.scenario) : flow.title) };
  const remembered = (key, fallback) => { try { const value = localStorage.getItem("proof-player." + key); return value === null ? fallback : value === "1"; } catch { return fallback; } };
  const remember = (key, value) => { try { localStorage.setItem("proof-player." + key, value ? "1" : "0"); } catch {} };
  const severities = ["critical", "major", "minor"];
  const chosen = new Set(severities.filter((level) => remembered("sev-" + level, true)));
  const severityOf = (event) => event.severity || "major";
  const isCheck = (event) => event.kind === "check" || event.kind === "fail";
  const hasSeverity = flow.events.some((event) => isCheck(event) && event.severity);
  // A failed check stays visible and slows playback whatever its severity: the filter must not hide a failure.
  const wanted = (event) => !isCheck(event) || event.kind === "fail" || chosen.has(severityOf(event));
  const sevText = (event) => (hasSeverity && event.kind === "check" ? " [" + severityOf(event) + "]" : "");
  const options = { overlay: remembered("overlay", true), slow: remembered("slow", true), html: remembered("html", true) };
  let peek = false;
  let pageFile = null;
  // A capture is a still. New ones carry this themselves; ones made by older versions don't.
  const pageStill = "<meta http-equiv=\\"Content-Security-Policy\\" content=\\"default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'\\">";
  function keepStill() {
    const inside = page.contentDocument;
    if (!inside) return;
    for (const kind of ["click", "auxclick", "submit"]) inside.addEventListener(kind, (event) => { if (kind === "submit" || (event.target.closest && event.target.closest("a, area, button, input"))) event.preventDefault(); }, true);
  }
  const pageStyle = "<style>html{background:#fff}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}[data-proof-photo]{outline:2px dashed #d6127e;outline-offset:-2px}[data-proof-focus]{outline:2px solid #4c9ffe!important;outline-offset:1px}</style>";
  function viewportOf(file) {
    const found = /data-proof-viewport="(\\d+)x(\\d+)"/.exec(pages[file] || "");
    if (found) return [Number(found[1]), Number(found[2])];
    return [video.videoWidth || 1280, video.videoHeight || 720];
  }
  function fitPage() {
    if (page.hidden || !pageFile) return;
    const [width, height] = viewportOf(pageFile);
    page.style.width = width + "px";
    page.style.height = height + "px";
    const scale = Math.min(video.clientWidth / width, video.clientHeight / height);
    page.style.transform = "scale(" + scale + ")";
    page.style.left = (video.clientWidth - width * scale) / 2 + "px";
  }
  function restore() {
    try {
      const doc = page.contentDocument;
      if (!doc) return;
      doc.querySelectorAll("[data-proof-scroll]").forEach((el) => {
        const [x, y] = el.getAttribute("data-proof-scroll").split(",").map(Number);
        if (el === doc.documentElement) page.contentWindow.scrollTo(x, y); else { el.scrollLeft = x; el.scrollTop = y; }
      });
    } catch {}
  }
  function forwardKeys() {
    // Keys pressed inside the page belong to the player too, so arrows keep working after a click or scroll in it.
    try {
      page.contentDocument.addEventListener("keydown", (key) => {
        const forwarded = new KeyboardEvent("keydown", { key: key.key, shiftKey: key.shiftKey, bubbles: true, cancelable: true });
        player.dispatchEvent(forwarded);
        if (forwarded.defaultPrevented) key.preventDefault();
      });
    } catch {}
  }
  page.addEventListener("load", () => { restore(); forwardKeys(); keepStill(); });
  function showPage(event) {
    const on = event !== null;
    screen.classList.toggle("html", on);
    page.hidden = !on;
    pagebar.hidden = !on;
    if (!on) return;
    if (pageFile !== event.html) {
      pageFile = event.html;
      const html = pages[event.html];
      if (html !== undefined) { page.removeAttribute("src"); page.srcdoc = html.replace(/<head([^>]*)>/i, (head) => head + pageStill + pageStyle); }
      else { page.removeAttribute("srcdoc"); page.src = event.html; }
    }
    const missing = event.missing || [];
    pageLabel.textContent = "Page as HTML · " + event.kind + " at " + event.at.toFixed(2) + " s" + (missing.length ? " · " + missing.length + (missing.length === 1 ? " part" : " parts") + " not kept" : "");
    pageLabel.title = missing.length ? "Not kept: " + missing.join("; ") : "";
    fitPage();
  }
  pageOpen.addEventListener("click", () => {
    const html = pages[pageFile];
    const url = html === undefined ? pageFile : URL.createObjectURL(new Blob([html.replace(/<head([^>]*)>/i, (head) => head + pageStill)], { type: "text/html" }));
    window.open(url, "_blank", "noopener");
  });
  pageVideo.addEventListener("click", () => { peek = true; paint(); player.focus(); });
  let picked = null;
  let markNodes = [];
  function length() { return video.duration; }
  function shown() { return (kinds.overview ? [intro] : []).concat(flow.events.filter((event) => kinds[event.kind] && wanted(event))); }
  function toggle(label, on, flip) {
    const button = text("button", label);
    button.type = "button";
    button.setAttribute("aria-pressed", String(on));
    button.addEventListener("click", () => { const next = flip(); button.setAttribute("aria-pressed", String(next)); });
    return button;
  }
  tools.append(text("span", "Mark"));
  [["Overview", "overview"], ["Checks", "check"], ["Snapshots", "snapshot"], ["Steps", "step"], ["Hints", "hint"]].forEach(([label, kind]) => {
    tools.append(toggle(label, kinds[kind], () => { kinds[kind] = !kinds[kind]; layMarks(); paint(); return kinds[kind]; }));
  });
  if (hasSeverity) {
    tools.append(text("span", "Severity"));
    severities.forEach((level) => {
      tools.append(toggle(level[0].toUpperCase() + level.slice(1), chosen.has(level), () => {
        if (chosen.has(level)) chosen.delete(level); else chosen.add(level);
        remember("sev-" + level, chosen.has(level));
        layMarks(); draw(); paint();
        return chosen.has(level);
      }));
    });
  }
  tools.append(text("span", "", "gap"));
  [["◂ Mark", "Previous mark (←)", () => hop(-1)], ["◂ Frame", "Back one frame (Shift+←)", () => nudge(-1)],
   ["Frame ▸", "Forward one frame (Shift+→)", () => nudge(1)], ["Mark ▸", "Next mark (→)", () => hop(1)]].forEach(([label, title, act]) => {
    const button = text("button", label);
    button.type = "button";
    button.title = title;
    button.addEventListener("click", act);
    tools.append(button);
  });
  const switches = document.createElement("div");
  switches.className = "tools";
  switches.append(
    toggle("Check caption", options.overlay, () => { options.overlay = !options.overlay; remember("overlay", options.overlay); paint(); return options.overlay; }),
    toggle("Page as HTML when stopped", options.html, () => { options.html = !options.html; remember("html", options.html); peek = false; paint(); return options.html; }),
    toggle(hasSeverity ? "Slow down at selected severities" : "Slow down at checks", options.slow, () => { options.slow = !options.slow; remember("slow", options.slow); return options.slow; }),
  );
  player.insertBefore(switches, also);
  function seekTo(at, event) {
    video.pause();
    video.currentTime = Math.min(length(), Math.max(0, at));
    picked = event || null;
    peek = false;
    markNodes.forEach(({ node, event: marked }) => node.classList.toggle("picked", marked === picked));
    paint();
  }
  function hop(direction) {
    const time = video.currentTime;
    const list = shown();
    const found = direction > 0 ? list.find((event) => event.at > time - 0.0005) : list.filter((event) => event.at < time - 0.0015).pop();
    if (found) seekTo(found.at + 0.001, found);
  }
  function nudge(direction) { seekTo(Math.floor(video.currentTime / frame + 1e-6) * frame + direction * frame + 0.001); }
  function when(at) { return at.toFixed(2) + " s · frame " + Math.floor(at / frame + 1e-6); }
  function showTip(event) {
    const width = markBox.clientWidth || 1;
    const x = (event.at / length()) * width;
    const near = shown().filter((other) => Math.abs((other.at / length()) * width - x) < 8);
    tip.replaceChildren();
    near.forEach((other) => {
      const line = document.createElement("div");
      line.className = "line";
      line.append(text("span", "", "sq " + other.kind), text("span", other.kind, "kind"), text("span", when(other.at), "when"));
      tip.append(line, text("div", other.text));
    });
    if (near.some((other) => other.html)) tip.append(text("div", "Has the page as HTML: stop here to see it", "has"));
    if (event.shot) {
      const image = document.createElement("img");
      image.alt = "";
      image.src = inside(event.shot);
      image.addEventListener("error", () => image.remove());
      tip.append(image);
    } else if ((event.missing || []).length) tip.append(text("div", "Not kept: " + event.missing.join("; "), "has"));
    tip.style.left = Math.min(width - 130, Math.max(130, x)) + "px";
    tip.hidden = false;
  }
  function layMarks() {
    markBox.replaceChildren();
    markNodes = shown().map((event) => {
      const node = document.createElement("button");
      node.type = "button";
      node.className = "mk " + event.kind + (isCheck(event) ? " sev-" + severityOf(event) : "") + (event === picked ? " picked" : "");
      node.style.left = (event.at / length()) * 100 + "%";
      node.setAttribute("aria-label", event.kind + " at " + event.at.toFixed(2) + " s: " + event.text);
      node.addEventListener("mouseenter", () => showTip(event));
      node.addEventListener("focus", () => showTip(event));
      node.addEventListener("mouseleave", () => { tip.hidden = true; });
      node.addEventListener("blur", () => { tip.hidden = true; });
      node.addEventListener("click", () => seekTo(event.at + 0.001, event));
      markBox.append(node);
      return { node, event };
    });
  }
  function playPause() {
    if (video.paused) { if (video.ended || video.currentTime >= length() - 0.01) video.currentTime = 0; picked = null; layMarks(); video.play(); }
    else video.pause();
  }
  play.addEventListener("click", playPause);
  video.addEventListener("click", playPause);
  full.addEventListener("click", () => { if (document.fullscreenElement) document.exitFullscreen(); else screen.requestFullscreen?.(); });
  speed.addEventListener("change", () => { video.playbackRate = Number(speed.value); });
  scrub.addEventListener("input", () => seekTo(Number(scrub.value)));
  scrub.addEventListener("keydown", (event) => { if (event.key === "ArrowLeft" || event.key === "ArrowRight") event.preventDefault(); });
  player.addEventListener("keydown", (event) => {
    if (event.target.tagName === "SELECT") return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const direction = event.key === "ArrowRight" ? 1 : -1;
      if (event.shiftKey) nudge(direction); else hop(direction);
    } else if (event.key === " " && event.target.tagName !== "BUTTON") {
      event.preventDefault();
      playPause();
    }
  });
  function tick() {
    if (options.slow) {
      const time = video.currentTime;
      const near = flow.events.some((event) => isCheck(event) && wanted(event) && Math.abs(event.at - time) < 0.5);
      video.playbackRate = near ? Math.min(0.25, Number(speed.value)) : Number(speed.value);
    }
    paint();
    if (!video.paused) requestAnimationFrame(tick);
  }
  video.addEventListener("play", () => { play.textContent = "Pause"; requestAnimationFrame(tick); });
  video.addEventListener("pause", () => { play.textContent = "Play"; video.playbackRate = Number(speed.value); paint(); });
  video.addEventListener("durationchange", () => { scrub.max = String(length()); layMarks(); });
  scrub.max = String(length());
  layMarks();
  function fit() {
    if (matchMedia("(min-width: 721px)").matches && video.clientHeight > 0) side.style.height = left.clientHeight + "px";
    else side.style.height = "";
    fitPage();
  }
  video.addEventListener("timeupdate", paint);
  video.addEventListener("seeked", paint);
  // The first recording sets the shape of the screen, so it doesn't jump from page to page.
  let shaped = false;
  video.addEventListener("loadedmetadata", () => { if (video.videoWidth && !shaped) { shaped = true; screen.style.setProperty("--ar", String(video.videoWidth / video.videoHeight)); } fit(); draw(); scrub.max = String(length()); layMarks(); });
  const sized = new ResizeObserver(fit);
  sized.observe(left);
  draw();
  return section;
}
function paramsText(scenario) {
  return Object.entries(scenario.params || {}).map(([key, value]) => key + " " + value).join(" · ");
}
function titleCase(name) {
  return String(name).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\\s_\\-.]+/).filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}
function variationName(scenario) {
  return (scenario && (scenario.title || titleCase(scenario.name))) || "";
}
function variationDetail(scenario) {
  if (!scenario) return "";
  return paramsText(scenario);
}
function dot(flow) {
  return text("span", "", "dot " + came.get(flow).tone);
}
/** What the flow came to, why, and what goes with it. */
function resultOf(flow) {
  const box = document.createElement("div");
  box.className = "result";
  const result = came.get(flow);
  const line = text("p", result.sign + " " + result.label, "came " + result.tone);
  if (flow.failedAt !== undefined) line.append(text("span", " at " + flow.failedAt.toFixed(1) + " s"));
  if (flow.error) line.append(text("span", ". " + flow.error));
  box.append(line);
  // On a proof that opens on its card, the card lists these.
  const held = result.tone === "good" ? [] : flow.events.filter((event) => event.kind === "check").map((event) => event.text);
  if (held.length) box.append(text("p", "Held: " + held.join("; "), "mute"));
  if ((flow.notCovered || []).length) box.append(text("p", "Not covered: " + flow.notCovered.join("; "), "mute"));
  function folded(title, inside, open) {
    const details = document.createElement("details");
    details.open = open;
    details.append(text("summary", title), inside);
    box.append(details);
  }
  if (flow.errorFull && flow.errorFull !== flow.error) folded("The full error", text("pre", flow.errorFull), false);
  const problems = flow.problems || [];
  if (problems.length) {
    const list = document.createElement("ul");
    problems.forEach((problem) => list.append(text("li", problem.at.toFixed(1) + " s · " + problem.kind + ((flow.actors || []).length > 1 ? " · " + problem.actor : "") + " · " + problem.text + (problem.times ? " (" + problem.times + " times)" : ""))));
    folded("The app itself reported " + problems.length + (problems.length === 1 ? " problem" : " problems"), list, result.tone === "bad");
  }
  const tries = earlier.get(flow) || [];
  if (tries.length) {
    const row = document.createElement("div");
    row.className = "tries";
    tries.forEach((number) => {
      const before = run.flows[number];
      const button = text("button", "Try " + before.tries + ": " + came.get(before).label);
      button.type = "button";
      let view = null;
      button.setAttribute("aria-expanded", "false");
      button.addEventListener("click", () => {
        const holder = box.parentElement;
        if (view) { view.stop(); view.remove(); view = null; }
        else { view = flowSection(before, number, true); view.classList.add("earlier"); view.querySelector("h3").textContent = "Try " + before.tries; holder.append(view); view.start(); view.scrollIntoView(); }
        button.setAttribute("aria-expanded", String(view !== null));
      });
      row.append(button);
    });
    box.append(row);
  }
  return box;
}
function toneOf(flows) {
  const tones = flows.map((flow) => came.get(flow).tone);
  return tones.includes("bad") ? "bad" : tones.includes("good") ? "good" : "none";
}
function column(flow, forksAt, pick) {
  // Each column pictures where its variation ended up.
  const box = document.createElement("button");
  box.type = "button";
  box.className = "col";
  box.addEventListener("click", pick);
  const head = text("h4", "");
  head.append(dot(flow), document.createTextNode(variationName(flow.scenario)));
  box.append(head);
  const detail = variationDetail(flow.scenario);
  if (detail) box.append(text("div", detail, "params"));
  const pictured = flow.events.filter((event) => event.shot).pop();
  if (pictured) {
    const shot = document.createElement("img");
    shot.src = inside(pictured.shot);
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
  const proved = item.flows.filter((flow) => !flow.old && flow.verdict === "proved").length;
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
    tab(variationName(flow.scenario), flow);
    compare.append(column(flow, forksAt, () => pick(at + 1)));
    const view = flowSection(flow, item.numbers[at], true, { flows: item.flows, index: at, pick: (to) => pick(to + 1) });
    const detail = variationDetail(flow.scenario);
    if (detail) view.querySelector("p").textContent += " · " + detail;
    views.push(view);
  });
  section.append(tabs, ...views);
  section.pickVariation = (at) => pick(at + 1);
  section.variations = views.slice(1);
  pick(0);
  return section;
}
const shown = [];
const groups = new Map();
/** Each proof's earlier tries, by their place in the run. They come right after it. */
const earlier = new Map();
let latest = null;
run.flows.forEach((flow, number) => {
  if (flow.triedAgain && latest) { earlier.set(latest, [...(earlier.get(latest) || []), number]); return; }
  latest = flow;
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
let focusMode = false;
const proofs = [];
shown.forEach((item) => {
  if (item.flow) {
    const link = text("a", came.get(item.flow).sign + " " + item.flow.title + ": " + came.get(item.flow).label, came.get(item.flow).tone);
    link.href = "#flow-" + item.number;
    verdicts.append(link);
    const only = flowSection(item.flow, item.number, false);
    flows.append(only);
    proofs.push({ section: only, view: only, title: item.flow.title, flow: item.flow, stop: only.stop, start: only.start });
    return;
  }
  const proved = item.flows.filter((flow) => !flow.old && flow.verdict === "proved").length;
  const link = text("a", item.group + ": " + proved + " of " + item.flows.length + " proved", toneOf(item.flows));
  link.href = "#group-" + item.numbers[0];
  verdicts.append(link);
  const grouped = groupSection(item);
  flows.append(grouped);
  grouped.variations.forEach((view, at) => proofs.push({ section: grouped, view, title: item.group + " · " + variationName(item.flows[at].scenario), variation: at, flow: item.flows[at], stop: view.stop, start: view.start }));
});
// A run with a failure opens on the proof that failed.
let at = Math.max(0, proofs.findIndex((proof) => came.get(proof.flow).tone === "bad"));
let toastTimer = 0;
function toast(message) {
  const node = document.getElementById("toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 2000);
}
function showProof(next) {
  // The ends do not wrap: the last proof's next, and the first one's previous, stay put and say so.
  if (next >= proofs.length) { toast("This is the last proof"); return; }
  if (next < 0) { toast("This is the first proof"); return; }
  at = next;
  proofs.forEach((proof) => { proof.stop(); proof.section.classList.remove("current"); });
  const proof = proofs[at];
  proof.section.classList.add("current");
  if (proof.variation !== undefined) proof.section.pickVariation(proof.variation);
  document.getElementById("focuswhat").textContent = proof.title + " (" + (at + 1) + " of " + proofs.length + ")";
  window.scrollTo(0, 0);
  // The old player is hidden now, so focus would be lost: put it on the new one so the arrows work at once.
  const shownPlayer = [...proof.section.querySelectorAll(".player")].find((each) => each.offsetParent !== null);
  if (shownPlayer) {
    shownPlayer.focus({ preventScroll: true });
    proof.start();
  }
}
function setFocus(on) {
  focusMode = on && proofs.length > 0;
  document.body.classList.toggle("focus", focusMode);
  document.getElementById("focustoggle").setAttribute("aria-pressed", String(focusMode));
  try { localStorage.setItem("proof-player.focus", focusMode ? "1" : "0"); } catch {}
  if (focusMode) showProof(at);
  else {
    proofs.forEach((proof) => proof.section.classList.remove("current"));
    const proof = proofs[at];
    if (proof && proof.variation === undefined) proof.section.scrollIntoView();
  }
}
document.getElementById("focustoggle").addEventListener("click", () => setFocus(!focusMode));
document.getElementById("exitfocus").addEventListener("click", () => setFocus(false));
document.getElementById("prevproof").addEventListener("click", () => showProof(at - 1));
document.getElementById("nextproof").addEventListener("click", () => showProof(at + 1));
document.addEventListener("keydown", (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)) return;
  if (event.key === "f" || event.key === "F") { setFocus(!focusMode); return; }
  if (!focusMode) return;
  if (event.key === "Escape") setFocus(false);
  else if (!event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    event.preventDefault();
    showProof(at + (event.key === "ArrowDown" ? 1 : -1));
  }
});
let startFocused = true;
try { startFocused = localStorage.getItem("proof-player.focus") !== "0"; } catch {}
if (startFocused) setFocus(true);
else if (proofs[at] && came.get(proofs[at].flow).tone === "bad") {
  const first = proofs[at];
  if (first.variation !== undefined) first.section.pickVariation(first.variation);
  first.start();
}
`;

/** Each flow's diagrams as SVG. They name their pictures, and the page puts them in. */
function diagramsOf(run: ProofRun): { sequence: string; pages: string }[] {
  return run.flows.map((flow) => {
    const lanes = pagesOf(flow);
    const images: Record<string, string> = {};
    for (const node of lanes.flatMap((lane) => lane.nodes)) {
      if (node.shot) images[node.shot] = node.shot;
    }
    return { sequence: sequenceSvg(sequenceOf(flow)), pages: pagesSvg(lanes, images) };
  });
}

/** The page of a run. What `inside` holds plays from the one file, and the rest from files beside it. */
export function playerOf(run: ProofRun, inside: Partial<Pick<PlayerData, "media" | "pages" | "pictures">> = {}): string {
  return pageOf(playerDataOf(run, inside));
}

export function playerDataOf(run: ProofRun, { media = [], pages = [], pictures = [] }: Partial<Pick<PlayerData, "media" | "pages" | "pictures">> = {}): PlayerData {
  return { run, diagrams: diagramsOf(run), pages, media, pictures };
}

/** Everything a player page carries. `diagrams` is in the order of `run.flows`. */
export interface PlayerData {
  run: ProofRun;
  diagrams: { sequence: string; pages: string }[];
  pages: InlinedPage[];
  media: InlinedVideo[];
  pictures: InlinedPicture[];
}

/** Things that stand in several places, kept once: the list of them, and what to write in each place. */
class Once {
  readonly all: string[] = [];
  private readonly places = new Map<string, number>();

  place(data: string): number {
    const known: number | undefined = this.places.get(data);
    if (known !== undefined) return known;
    this.places.set(data, this.all.length);
    return this.all.push(data) - 1;
  }
}

/** A picture or font inside a saved page, long enough to be worth keeping once. */
const heavy = /data:[\w/+.-]+;base64,[A-Za-z0-9+/=]{200,}/g;
const stored = /proof-stored:(\d+);/g;

/** Reads the data back out of a built player, so it can be edited without its run folder. */
export function readPlayer(html: string): PlayerData {
  function read<T>(id: string, otherwise?: T): T {
    const open = `<script type="application/json" id="${id}">`;
    const start: number = html.indexOf(open);
    const end: number = html.indexOf("</script>", start);
    if (start === -1 && otherwise !== undefined) return otherwise;
    if (start === -1 || end === -1) throw new Error(`Not a proof player: it has no "${id}" data.`);
    return JSON.parse(html.slice(start + open.length, end)) as T;
  }
  const kept: string[] = read<string[]>("stored", []);
  return {
    run: read("run"),
    diagrams: read("diagrams"),
    pages: read<InlinedPage[]>("pages").map(({ file, html: page }) => ({ file, html: page.replace(stored, (_, at: string) => kept[Number(at)] ?? "") })),
    media: read("media"),
    pictures: Object.entries(read<Record<string, number>>("pictures", {})).map(([file, at]) => ({ file, data: kept[at] ?? "" })),
  };
}

/** Where, when and against which version a proof ran, when that isn't what the page's top says of all of them. */
function stampText(run: ProofRun, flow: ProvenFlow, always: boolean): string {
  const at = flow.recorded;
  if (at === undefined) return always ? versionText(run) : "";
  const when: string = isKept(flow, run) ? `, recorded ${at.startedAt}` : "";
  return `${at.against} · ${at.baseUrl ? `${at.baseUrl} · ` : ""}${versionText(at)}${when}`;
}

export function pageOf({ run, diagrams, pages, media, pictures }: PlayerData): string {
  const once = new Once();
  const shots = Object.fromEntries(pictures.map(({ file, data }) => [file, once.place(data)]));
  const slim: InlinedPage[] = pages.map(({ file, html }) => ({ file, html: html.replace(heavy, (data) => `proof-stored:${once.place(data)};`) }));
  const json = (value: unknown): string => JSON.stringify(value).replaceAll("<", "\\u003c");
  const { now, kept } = headlinesOf(run);
  const headline: string = escaped(now);
  const others: number = run.otherFailures ?? 0;
  const versions: string[] = [...new Set(run.flows.map((flow) => (flow.recorded ?? run).commit))].map((commit) => (commit === notKnown ? "one not known" : commit));
  const results = run.flows.map((flow) => ({ said: saidOf(flow), stamp: stampText(run, flow, versions.length > 1) }));

  const contents = contentsOf(run);
  const unsafe: boolean = isUnsafe(run);
  const list = (texts: string[], className: string): string => texts.map((each) => `<li class="${className}">${escaped(each)}</li>`).join("");

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${headline}</title>
<style>${style}</style></head><body>
<header><h1>${headline}</h1>
<p class="mute">${escaped(`${run.against} · ${run.baseUrl ? `${run.baseUrl} · ` : ""}${versionText(run)} · ${run.startedAt}`)}</p>${versions.length > 1 ? `
<p>These proofs are of ${versions.length} versions of the app: ${escaped(versions.join(", "))}. Each says which.</p>` : ""}
<nav class="verdicts" id="verdicts"></nav>
<button type="button" class="focustoggle" id="focustoggle" aria-pressed="false" title="Show one proof at a time (F)">Focused view</button></header>
<div class="focusbar" id="focusbar"><button type="button" id="prevproof" title="Previous proof (↑)">◂ Previous</button><span class="what"><span id="focuswhat"></span> <span class="mute">· ${headline}</span>${unsafe ? ` <b class="bad">Not safe to send</b>` : ""}</span><button type="button" id="nextproof" title="Next proof (↓)">Next ▸</button><button type="button" id="exitfocus" title="Back to the full page (F or Esc)">Show all</button></div>
<div class="filenote">${others > 0 ? `
<p class="mute">${others} other ${others === 1 ? "test" : "tests"} of the same run failed. ${others === 1 ? "It doesn't" : "They don't"} use proof, so nothing of ${others === 1 ? "it" : "them"} is here.</p>` : ""}${run.unfinished ? `<p class="bad">This run has not finished: ${run.unfinished.done} of ${run.unfinished.of} tests had ended when this was written.</p>` : ""}${kept === undefined ? "" : `<p>Kept from earlier runs: ${escaped(kept)}</p>`}${unsafe ? `
<p class="bad unsafe">Not safe to send: a secret of the run is in this file.</p>` : ""}
<details class="carries"${unsafe ? " open" : ""}><summary>What this file carries: ${escaped(contents.size)}${contents.warnings.length > 0 ? ` · ${contents.warnings.length} to look at` : ""}</summary><ul>${list(contents.bad, "bad")}${list(contents.warnings, "warn")}${list(contents.facts, "")}</ul></details></div>
<main id="flows"></main>
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
<script type="application/json" id="run">${inline(run)}</script>
<script type="application/json" id="results">${json(results)}</script>
<script type="application/json" id="diagrams">${json(diagrams)}</script>
<script type="application/json" id="pages">${json(slim)}</script>
<script type="application/json" id="pictures">${json(shots)}</script>
<script type="application/json" id="stored">${json(once.all)}</script>
<script type="application/json" id="media">${JSON.stringify(media)}</script>
<script>{${script}
}</script>
</body></html>
`;
}
