import type { Browser, BrowserContext, Page } from "@playwright/test";
import { availableParallelism } from "node:os";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { reelSource, reelStyle } from "./reel-view.js";
import { clockOf, clockText, inVideo, type Hold } from "./clock.js";
import { linkOf } from "./about.js";
import { Mistake } from "./mistake.js";
import { named, noneNamed } from "./named.js";
import { saidOf, verdicts } from "./result.js";
import { shortVersionText, whereText } from "./version.js";
import { megabytes } from "./contents.js";
import { escaped } from "./page/plain.js";
import { exportsOf, filmsOf, stillsOf } from "./media.js";
import { readPlayer, type PlayerData } from "./player.js";
import { playerPage } from "./update.js";
import type { ProofRun, ProvenFlow } from "./types.js";
import { mp4Of } from "./mp4.js";
import { framesIn, webmOf, type EncodedFrame } from "./webm.js";

export interface ExportOptions {
  /** Size of the exported video in pixels. Default 1920×1080. */
  width?: number;
  height?: number;
  /** Frames per second. Default 25, the rate Playwright records at. */
  fps?: number;
  /** Draw the layout around the recording. Default true; false gives the recording alone, with no card and no stops. */
  layout?: boolean;
  /** Seconds the video stands on each check. Default 1.5. A check with a `pause` of its own keeps it. */
  pause?: number;
  /** Only the recording and the caption of each check: no card, side panel or timeline. Default false. */
  minimal?: boolean;
  /** Show the side panel with the steps and the server's work. Default true; false keeps captions and the timeline. */
  panel?: boolean;
  /** Stand still at each check long enough to read it, as the player does. Default true. */
  hold?: boolean;
  /** Only the seconds around each check and failure, for a place that takes small files. */
  cut?: boolean;
  /** Open on a card with the claim, the result and the version. Default true. */
  card?: boolean;
  /** CSS after the layout's own. `exportRun` takes the player's. */
  theme?: string;
  /** Where and which version it was, for that card. */
  where?: string;
  /** What the run is about, for that card. */
  subject?: string;
  /** @deprecated Say `hold`. */
  slow?: boolean;
  /** Target bitrate in bits per second. Default 8 Mb/s for a video of the default size, and as much less for a smaller one. */
  bitrate?: number;
  /** Pages filming at once, each encoding its own part. Default: two, on more than one core. */
  parallel?: number;
  /** Told about each frame as it is filmed, for progress. */
  progress?: (done: number, total: number) => void;
}

const origin = "http://localhost";
/** Seconds between whole pictures, which is how closely someone can jump in it. */
const keyEvery = 4;
/** The frame rate Playwright records at. */
const recordedFps = 25;
const layoutHeight = 1080;

function json(value: unknown): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

/** What an exported frame shows: a moment of the recording, and when a viewer sees it, or the opening card. */
export interface Shown {
  film: number;
  seen: number;
  card?: true;
}

/** Long enough to read what the card says. */
export function cardSeconds({ title, scenario, description }: Pick<ProvenFlow, "title" | "scenario" | "description">): number {
  const letters: number = [title, scenario?.groupDescription, scenario?.description ?? description].join("").length;
  return Math.round(Math.min(8, Math.max(3, 1 + letters / 25)) * 10) / 10;
}

/**
 * The exported frames, by the player's clock: the recording at real speed, standing still at each
 * check and click. Without the holds each moment keeps the time it has with them.
 */
export function framesOf(flow: Pick<ProvenFlow, "events" | "touches" | "cuts">, length: number, fps: number, hold = true, pause = inVideo): Shown[] {
  const { holds } = clockOf(flow, pause);
  const frames: Shown[] = [];
  let held = 0;
  let from = 0;
  const film = (until: number): void => {
    for (; from < until - 1e-6; from += 1 / fps) frames.push({ film: from, seen: from + held });
  };
  for (const { at, for: long } of holds) {
    film(Math.min(at, length));
    if (hold) for (let still = 0; still < long - 1e-6; still += 1 / fps) frames.push({ film: Math.min(at, length), seen: at + held + still });
    held += long;
  }
  film(length);
  return frames;
}

/** Seconds of the recording kept before a check, to see what led to it, and after it. */
const before = 1.5;
const after = 0.4;

/** The frames around each check and failure, and the last ones. */
export function cutTo(flow: Pick<ProvenFlow, "events" | "touches" | "cuts">, frames: Shown[], pause = inVideo): Shown[] {
  const told: Hold[] = clockOf(flow, pause).holds.filter(({ event }) => event !== undefined && ["check", "fail"].includes(flow.events[event]!.kind));
  if (told.length === 0) return frames;
  return frames.filter(({ film, seen }) => told.some((hold) => film >= hold.at - before && film <= hold.at + after && seen < hold.seen + hold.for + after + 1e-6));
}

const style: string = `
:root{--bg:#16191c;--panel:#1f2327;--row:#262b30;--ink:#eef1f3;--mute:#a3adb5;--line:#353b41;--ok:#4cd38a;--bad:#ff8579;--snap:#6cb6ff}
*{box-sizing:border-box;min-width:0}
html,body{margin:0;width:100%;height:100%;overflow:hidden}
body{background:var(--bg);color:var(--ink);font:22px/1.4 system-ui,sans-serif;display:grid;grid-template-columns:minmax(0,1fr) 30%;grid-template-rows:minmax(0,1fr) auto;gap:20px;padding:24px}
body.nopanel{grid-template-columns:minmax(0,1fr)}
body.nopanel .panel{display:none}
body.minimal{grid-template-rows:minmax(0,1fr)}
body.minimal .timeline{display:none}
.stage{position:relative;border-radius:12px;background:#000;overflow:hidden}
${reelStyle}
.reel{position:absolute;aspect-ratio:auto}
.whose{position:absolute;padding:4px 14px;border-radius:8px;background:var(--panel);font-size:20px;white-space:nowrap}
.whose[hidden]{display:none}
.cap{position:absolute;display:flex;align-items:flex-start;gap:12px;padding:10px 16px;border-radius:10px;background:var(--panel);font-size:24px;line-height:1.3;overflow:hidden}
.cap[hidden]{visibility:hidden}
.cap .sq{margin-top:.45em}
.cap b{color:var(--mute);font-weight:500;font-size:18px;white-space:nowrap;padding-top:.2em}
.cap .say{flex:1 1 0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.cap.fail{outline:3px solid var(--bad)}
.sq{flex:none;width:16px;height:16px;border-radius:4px;background:var(--mute)}.sq.check{background:var(--ok)}.sq.fail{background:var(--bad)}.sq.hint{background:none;border:2px solid var(--mute)}.sq.snapshot{background:var(--snap)}
.panel{display:flex;flex-direction:column;gap:14px;background:var(--panel);border-radius:12px;padding:20px;overflow:hidden}
h1{margin:0;font-size:28px;line-height:1.2}
.meta{display:flex;flex-wrap:wrap;gap:8px;align-items:center;color:var(--mute);font-size:18px}
.verdict{padding:2px 10px;border-radius:6px;font-weight:600;color:#16191c;background:var(--ok)}.verdict.bad{background:var(--bad)}.verdict.none{background:var(--mute)}
.steps{flex:1;overflow:hidden;display:flex;flex-direction:column;gap:6px;position:relative}
.step{border-radius:10px;padding:8px 12px;background:var(--row);color:var(--mute)}
.step .t{display:flex;gap:10px}.step .n{flex:none;width:1.6em;color:var(--mute)}
.step.done{color:var(--ink)}.step.done .n::before{content:"✓";color:var(--ok)}.step.done .n span{display:none}
.step.now{background:var(--ink);color:#16191c}.step.now .n{color:#16191c}
.step.fail{outline:3px solid var(--bad)}.step.fail .n::before{content:"✕";color:var(--bad)}.step.fail .n span{display:none}
.evs{margin:6px 0 0 calc(1.6em + 10px);display:none;font-size:18px}
.step.now .evs{display:block}
.ev{display:flex;gap:8px;align-items:center;opacity:.45}.ev.on{opacity:1}
.ev .sq{width:12px;height:12px}
.server{border-top:1px solid var(--line);padding-top:12px;font:17px/1.5 ui-monospace,monospace;color:var(--mute)}
.server h2{margin:0 0 6px;font:600 16px system-ui,sans-serif;color:var(--mute)}
.r{display:grid;grid-template-columns:12px minmax(0,1fr) auto;gap:10px;align-items:center;color:var(--ink)}
.r .name{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.r.bad .name{color:var(--bad)}
.r .ms{color:var(--mute)}
.d{width:10px;height:10px;border-radius:50%;background:var(--mute)}.d.write,.d.destructive{background:var(--ink)}.d.system{background:none;border:2px solid var(--ink)}.d.test{background:none;border:2px dashed var(--ok);border-radius:2px}
.error{color:var(--bad);font-size:18px}
.error[hidden],.server[hidden]{display:none}
.timeline{grid-column:1/-1;display:flex;align-items:center;gap:20px}
.track{position:relative;flex:1;height:40px}
.track::before{content:"";position:absolute;left:0;right:0;bottom:6px;height:4px;border-radius:2px;background:var(--line)}
.played{position:absolute;left:0;bottom:6px;height:4px;border-radius:2px;background:var(--ink)}
.mk{position:absolute;bottom:6px;width:6px;height:28px;margin-left:-3px;border-radius:3px;background:var(--ok)}
.mk.k-step{background:var(--mute);height:14px;width:4px;margin-left:-2px}
.mk.k-hint{background:none;border:2px solid var(--mute);height:14px}
.mk.k-fail{background:var(--bad);width:10px;margin-left:-5px;height:34px}
.mk.k-snapshot{background:var(--snap);height:20px}
.mk.minor{height:18px}.mk.critical{height:36px;width:8px}
.head{position:absolute;bottom:0;width:4px;height:40px;margin-left:-2px;border-radius:2px;background:#fff;box-shadow:0 0 0 2px var(--bg)}
#card{position:absolute;inset:0;z-index:9;display:flex;flex-direction:column;justify-content:center;gap:22px;padding:0 14%;background:var(--bg)}
#card[hidden]{display:none}
#card h2{margin:0;font-size:52px;line-height:1.15}#card p{margin:0;font-size:28px;color:var(--ink)}#card .mute{color:var(--mute);font-size:22px;overflow-wrap:anywhere}
#card .verdict{align-self:flex-start;font-size:26px}
.time{font:20px ui-monospace,monospace;color:var(--mute);white-space:nowrap}
body.bare .reel>video,body.bare .pointing{visibility:hidden}
`;

/**
 * Where the recording and the caption strip go in the stage. The strip is reserved along the
 * bottom and the recording is fitted into what is left above it, so a caption never covers the
 * recording. Plain JavaScript: the export page runs this source and the tests run the same text.
 */
export const layoutSource: string = `function layoutOf(box, ratio, strip, gap) {
  const room = Math.max(0, box.height - strip - gap);
  let width = box.width, height = width / ratio;
  if (height > room) { height = room; width = room * ratio; }
  return {
    video: { left: (box.width - width) / 2, top: (room - height) / 2, width, height },
    strip: { left: 0, top: box.height - strip, width: box.width, height: strip },
  };
}`;

const script: string = `
${layoutSource}
${reelSource}
const flow = JSON.parse(document.getElementById("flow").textContent);
const settings = JSON.parse(document.getElementById("settings").textContent);
const $ = (id) => document.getElementById(id);
const el = (tag, className, value) => { const node = document.createElement(tag); if (className) node.className = className; if (value !== undefined) node.textContent = value; return node; };
/** A recording comes in parts, because Chromium takes no message of 100 MB. */
async function filmOf(file) {
  const parts = [];
  for (let from = 0, whole = 1; from < whole; ) {
    const answer = await fetch("/film/" + encodeURIComponent(file) + "?from=" + from);
    if (!answer.ok) throw new Error("There is no recording " + file);
    const part = await answer.blob();
    parts.push(part);
    whole = Number(answer.headers.get("x-whole"));
    from += part.size || whole;
  }
  return new Blob(parts, { type: parts[0].type });
}
const video = reelOf(flow, async (file) => URL.createObjectURL(await filmOf(file)), 1 / settings.sourceFps);
$("stage").prepend(video);
const stage = $("stage");
if (!settings.panel) document.body.classList.add("nopanel");
if (settings.minimal) document.body.classList.add("minimal", "nopanel");
$("title").textContent = flow.title;
const verdict = el("span", "verdict " + settings.said.tone, settings.said.sign + " " + settings.said.label);
$("meta").append(verdict, el("span", "", flow.project));
if (flow.scenario && flow.scenario.params) $("meta").append(el("span", "", Object.entries(flow.scenario.params).map(([key, value]) => key + ": " + value).join(" · ")));
$("error").textContent = flow.error || "";
const scenario = flow.scenario || {};
$("card").append(...[
  el("span", "verdict " + settings.said.tone, settings.said.sign + " " + settings.said.label),
  el("h2", "", flow.title),
  scenario.groupDescription && el("p", "", scenario.groupDescription),
  (scenario.description || flow.description) && el("p", "", scenario.description || flow.description),
  flow.error && el("p", "", flow.error),
  settings.where && el("p", "mute", settings.where),
  settings.subject && el("p", "mute", settings.subject),
  settings.cut && el("p", "mute", "Cut to the seconds around each check"),
].filter(Boolean));

const steps = stepsOf(flow).map((step) => ({ ...step, events: step.events.map((each) => each.event).filter((event) => event.kind !== "step") }));
steps.forEach((step) => {
  step.box = el("div", "step");
  const line = el("div", "t");
  const n = el("span", "n");
  if (step.title) n.append(el("span", "", String(step.number + 1)));
  line.append(n, el("span", "", step.title ? step.title.text : "Before the first step"));
  const evs = el("div", "evs");
  step.evNodes = step.events.map((event) => {
    const node = el("div", "ev");
    node.append(el("span", "sq " + event.kind), el("span", "", event.text));
    evs.append(node);
    return node;
  });
  step.box.append(line, evs);
  $("steps").append(step.box);
});

const isCheck = (event) => event.kind === "check" || event.kind === "fail";
const hasSeverity = flow.events.some((event) => isCheck(event) && event.severity);
const severityOf = (event) => event.severity || "major";
const captioned = flow.events.filter((event) => event.kind === "check" || event.kind === "fail" || (event.kind === "snapshot" && !settings.minimal));
let length = 0, filmed = 0;
const timed = new Map(flow.events.map((event, index) => [event, settings.moments[index]]));
const momentOf = (event) => timed.get(event);
const clock = (seconds) => Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");

const gap = 16, pad = 16, lowest = 44;
// The tallest caption (three lines at most) decides the strip's height once, so the recording never changes size between frames.
function stripHeight(width) {
  const cap = $("cap");
  cap.style.width = Math.max(width - pad * 2, 200) + "px";
  cap.hidden = false;
  let tallest = 0;
  captioned.forEach((event) => { fillCaption(event); tallest = Math.max(tallest, cap.offsetHeight); });
  cap.replaceChildren();
  return captioned.length ? Math.max(tallest, lowest) : lowest;
}

function fitVideo() {
  const box = stage.getBoundingClientRect();
  const ratio = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9;
  const strip = stripHeight(box.width);
  const tag = video.clips.length > 1 ? 44 : 0;
  const at = layoutOf({ width: box.width, height: box.height - pad - tag }, ratio, strip, gap);
  at.video.top += tag;
  at.strip.top += tag;
  $("whose").style.left = at.video.left + "px";
  Object.assign(video.style, { left: at.video.left + "px", top: at.video.top + "px", width: at.video.width + "px", height: at.video.height + "px" });
  Object.assign($("cap").style, { left: pad + "px", top: at.strip.top + "px", maxWidth: at.strip.width - pad * 2 + "px" });
}

function fillCaption(current) {
  const cap = $("cap");
  cap.className = "cap" + (current && current.kind === "fail" ? " fail" : "");
  cap.replaceChildren();
  if (current) cap.append(el("span", "sq " + current.kind), el("b", "", current.kind + (hasSeverity && current.kind === "check" ? " · " + severityOf(current) : "")), el("span", "say", current.text + (current.notFilmed ? " (on a page that was not filmed)" : current.valuesOnly && video.clips.length ? " (compares values)" : "")));
}

function layMarks() {
  const track = $("track");
  flow.events.forEach((event) => {
    const mark = el("span", "mk k-" + event.kind + (isCheck(event) && event.kind !== "fail" ? " " + severityOf(event) : ""));
    mark.style.left = (momentOf(event) / length) * 100 + "%";
    track.insertBefore(mark, $("head"));
  });
}

function rowOf(entry) {
  const node = el("div", "r" + (/^(refused|failed|error)$/.test(entry.outcome || "") ? " bad" : ""));
  node.append(el("span", "d " + (entry.source === "test" ? "test" : entry.effect || "read")), el("span", "name", entry.name + (entry.outcome && entry.outcome !== "ok" ? " · " + entry.outcome : "")), el("span", "ms", entry.milliseconds === undefined ? "" : entry.milliseconds + " ms"));
  return node;
}

let lastStep = -2;
function paint(time) {
  let now = -1;
  steps.forEach((step, at) => { if ((step.title ? momentOf(step.title) : 0) <= time + 1e-6) now = at; });
  steps.forEach((step, at) => {
    const failed = step.events.some((event) => event.kind === "fail" && momentOf(event) <= time + 1e-6);
    step.box.classList.toggle("now", at === now);
    step.box.classList.toggle("done", at < now && !failed);
    step.box.classList.toggle("fail", failed);
    step.events.forEach((event, index) => step.evNodes[index].classList.toggle("on", momentOf(event) <= time + 1e-6));
  });
  if (now !== lastStep) {
    lastStep = now;
    const list = $("steps");
    if (now >= 0) {
      // The step before the current one stays in view at the top, so the list reads as progress.
      const box = steps[now].box;
      const before = steps[Math.max(0, now - 1)].box;
      list.scrollTop = box.offsetTop + box.offsetHeight > list.clientHeight ? before.offsetTop : 0;
    }
    const rows = now < 0 ? [] : flow.trail.filter((entry) => entry.step === steps[now].number && entry.matched !== "time");
    $("rows-title").textContent = flow.trailStandIn ? "Made-up server rows (stand-in)" : rows.length > 0 && rows.every((row) => row.source === "test") ? "Noted by the test in this step" : "On the server in this step";
    $("server").hidden = !flow.trailRead && rows.length === 0;
    $("rows").replaceChildren(...rows.slice(0, settings.rows).map(rowOf));
    if (rows.length > settings.rows) $("rows").append(el("div", "", "+ " + (rows.length - settings.rows) + " more"));
    if (rows.length === 0) $("rows").append(el("div", "", "Nothing on the server in this step"));
  }
  $("error").hidden = !flow.error || !flow.events.some((event) => event.kind === "fail" && momentOf(event) <= time + 1e-6);
  const latest = captioned.filter((event) => momentOf(event) <= time + 1e-6).pop();
  // A check is said only while the video stands on what it saw: after that the screen may show something else.
  const stood = latest && latest.kind === "check" && settings.holds.find((hold) => flow.events[hold.event] === latest);
  const current = stood && time >= stood.seen + stood.for - 1e-6 ? undefined : latest;
  $("whose").hidden = video.clips.length < 2;
  $("whose").textContent = labelOf(flow, video.shown);
  $("cap").hidden = !current;
  fillCaption(current);
  $("time").textContent = clock(time) + " / " + clock(length);
  $("played").style.width = (time / length) * 100 + "%";
  $("head").style.left = (time / length) * 100 + "%";
}

const frame = () => new Promise((done) => requestAnimationFrame(done));

window.ready = (async () => {
  // The proof is as long as its longest recording. An older one says its length only once its end is sought.
  if (!flow.clips) {
    const film = video.querySelector("video");
    if (film) {
      if (!film.readyState) await new Promise((done, fail) => { film.onloadedmetadata = done; film.onerror = () => fail(new Error("The recording did not load")); });
      if (!Number.isFinite(film.duration)) {
        film.currentTime = 1e7;
        await new Promise((done) => { film.onseeked = done; });
      }
    }
  }
  const films = [...video.querySelectorAll("video")];
  const opening = films.find((film) => !film.hidden);
  if (opening && !opening.readyState) await new Promise((done, fail) => { opening.addEventListener("loadedmetadata", done); opening.onerror = () => fail(new Error("The recording did not load")); });
  filmed = video.duration;
  length = filmed + settings.held;
  fitVideo();
  layMarks();
  return filmed;
})();

// The reel shows the middle of a recorded frame, so moments within one frame (as when slowed) seek once.
window.show = async (time, seen, card) => {
  $("card").hidden = !card;
  // Another page may have to come up first, and a page that just came up has to load.
  // Just past the moment, so the frame shown is the one a check looked at.
  video.currentTime = Math.min(filmed, time + 0.001);
  const film = [...video.querySelectorAll("video")].find((each) => !each.hidden);
  await video.settled;
  while (film && (film.seeking || film.readyState < 2)) {
    if (film.error) throw new Error("The recording did not load");
    await frame();
  }
  paint(seen);
  // Nothing is in the way of a check that is being read.
  const reading = settings.holds.some((hold) => hold.event !== undefined && hold.seen <= seen + 1e-6 && seen < hold.seen + hold.for);
  video.pointAt(settings.holds, seen, false, !reading);
  await video.stilled;
  await frame();
};

// ---- Making the video: what rarely changes is a picture of this page, and the rest is drawn over it. ----
const ratio = window.devicePixelRatio;
const roundOf = (box) => { const at = box.getBoundingClientRect(); return { x: at.left * ratio, y: at.top * ratio, width: at.width * ratio, height: at.height * ratio }; };

/** The pictures of a recording one after the other. Seeking a video goes back to its last whole picture each time. */
async function decoded(file) {
  const answer = await fetch("/frames/" + encodeURIComponent(file));
  if (!answer.ok || !window.VideoDecoder) return null;
  const { codec, frames } = await answer.json();
  if (!(await VideoDecoder.isConfigSupported({ codec })).supported) return null;
  const bytes = new Uint8Array(await (await filmOf(file)).arrayBuffer());
  const come = [];
  let broken = null, wake = () => {}, fed = 0, now = null, ended = false;
  const decoder = new VideoDecoder({ output: (picture) => { come.push(picture); wake(); }, error: (error) => { broken = error; wake(); } });
  decoder.configure({ codec });
  return async (seconds) => {
    const until = Math.round(seconds * 1e6);
    // Far ahead, it goes on from the last whole picture before.
    let key = -1;
    for (let index = fed; index < frames.length && frames[index].at * 1000 <= until; index += 1) if (frames[index].key) key = index;
    if (key > fed) fed = key;
    for (;;) {
      if (broken) throw new Error("The recording could not be read: " + broken.message);
      while (come.length && (!now || come[0].timestamp <= until)) { if (now) now.close(); now = come.shift(); }
      if (come.length || (ended && now)) return now;
      if (fed === frames.length) {
        if (ended) return null;
        await decoder.flush();
        ended = true;
        continue;
      }
      while (fed < frames.length && decoder.decodeQueueSize < 8) {
        const { at, key: whole, from, size } = frames[fed];
        decoder.decode(new EncodedVideoChunk({ type: whole ? "key" : "delta", timestamp: Math.round(at * 1000), data: bytes.subarray(from, from + size) }));
        fed += 1;
      }
      await new Promise((done) => { wake = done; if (come.length || broken) done(); decoder.addEventListener("dequeue", done, { once: true }); });
    }
  };
}
/** The same from the page's own video, for a recording that can't be taken apart. */
const soughtIn = (film) => async (seconds) => {
  if (Math.abs(film.currentTime - seconds) > 1e-6) await new Promise((done) => { film.addEventListener("seeked", done, { once: true }); film.currentTime = seconds; });
  return film;
};

const handPath = new Path2D("M1 1v13.2l3.3-3 2.1 5 2.4-1-2.1-4.9h4.4z");
function drawPointing(to) {
  const { node, ring, field, hand } = video.pointing;
  if (node.hidden) return;
  const area = roundOf(node);
  to.save();
  to.beginPath();
  to.rect(area.x, area.y, area.width, area.height);
  to.clip();
  const outlined = (shape, line) => {
    to.lineWidth = line * ratio;
    to.strokeStyle = "#7c3aed";
    shape(line / 2);
    to.stroke();
    to.lineWidth = 2 * ratio;
    to.strokeStyle = "#fff";
    shape(-1);
    to.stroke();
  };
  if (!field.hidden) {
    const at = roundOf(field);
    outlined((inset) => { const by = inset * ratio; to.beginPath(); to.roundRect(at.x + by, at.y + by, at.width - 2 * by, at.height - 2 * by, Math.max(0, 5 * ratio - by)); }, 3);
  }
  if (!ring.hidden) {
    const at = roundOf(ring);
    const x = at.x + at.width / 2, y = at.y + at.height / 2;
    const circle = (inset) => { to.beginPath(); to.arc(x, y, at.width / 2 - inset * ratio, 0, 2 * Math.PI); };
    circle(0);
    to.fillStyle = "rgba(124,58,237,.2)";
    to.fill();
    outlined(circle, 3);
  }
  if (!hand.hasAttribute("hidden")) {
    const at = roundOf(hand);
    to.translate(at.x, at.y);
    to.scale(at.width / 12, at.height / 18);
    to.lineJoin = "round";
    to.shadowColor = "rgba(0,0,0,.5)";
    to.shadowBlur = 4 * ratio;
    to.shadowOffsetY = ratio;
    to.fillStyle = "#111";
    to.fill(handPath);
    to.shadowColor = "transparent";
    to.strokeStyle = "#fff";
    to.lineWidth = 1.2;
    to.stroke(handPath);
  }
  to.restore();
}

const pictureOf = async (area) => {
  await frame();
  return createImageBitmap(await (await fetch("data:image/png;base64," + await window.snap(area ? { x: area.x / ratio, y: area.y / ratio, width: area.width / ratio, height: area.height / ratio, scale: 1 } : undefined))).blob());
};

/** Makes the frames from one place to another, and hands them over in order. */
window.make = async ({ times, first, width, height, fps, config, every, bare }) => {
  video.frozen = true;
  const time = $("time");
  time.textContent = clock(length) + " / " + clock(length);
  const longest = time.textContent, timeWidth = time.getBoundingClientRect().width * ratio;
  time.style.minWidth = Math.ceil(time.getBoundingClientRect().width) + "px";
  fitVideo();
  const canvas = new OffscreenCanvas(width, height);
  const to = canvas.getContext("2d", { alpha: false, willReadFrequently: true });
  to.imageSmoothingQuality = "medium";
  // The line of the timeline as it is at the end. As much of it is shown as has been played.
  const line = roundOf($("track"));
  const strip = { x: 0, y: Math.floor(line.y / ratio) * ratio, width, height: Math.min(height, Math.ceil((line.y + line.height) / ratio) * ratio) - Math.floor(line.y / ratio) * ratio };
  $("card").hidden = true;
  $("head").style.visibility = "hidden";
  $("played").style.width = "100%";
  time.style.visibility = "hidden";
  const played = settings.minimal ? null : await pictureOf(strip);
  $("played").style.visibility = "hidden";
  document.body.classList.add("bare");
  const written = getComputedStyle(time);
  const stageAt = roundOf(stage), reelAt = roundOf(video), timeAt = roundOf(time);

  let failed = null, given = [], description = null;
  const support = await VideoEncoder.isConfigSupported(config);
  if (!support.supported) throw new Error("This browser cannot encode " + config.codec);
  const encoder = new VideoEncoder({
    output: (chunk, about) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      const own = about && about.decoderConfig;
      if (own && own.description && !description) description = { data: textOf(new Uint8Array(ArrayBuffer.isView(own.description) ? own.description.buffer.slice(own.description.byteOffset, own.description.byteOffset + own.description.byteLength) : own.description)), fullRange: Boolean(own.colorSpace && own.colorSpace.fullRange) };
      given.push({ at: chunk.timestamp / 1000, key: chunk.type === "key", data: textOf(data) });
    },
    error: (error) => { failed = error; },
  });
  encoder.configure(config);
  const readers = new Map();
  let scene = null, key = "", last = -1, whole = -Infinity, before = "";
  for (let index = 0; index < times.length; index += 1) {
    const { film, seen, card } = times[index];
    $("card").hidden = !card;
    video.currentTime = Math.min(filmed, film + 0.001);
    const now = card ? null : video.film;
    if (now && !now.video.readyState) await new Promise((done, fail) => { now.video.addEventListener("loadedmetadata", done, { once: true }); now.video.addEventListener("error", () => fail(new Error("The recording did not load")), { once: true }); });
    paint(seen);
    const reading = settings.holds.some((hold) => hold.event !== undefined && hold.seen <= seen + 1e-6 && seen < hold.seen + hold.for);
    video.pointAt(settings.holds, seen, false, !reading);
    await video.stilled;
    // The card needs few pictures. A proof gets every one, or the line of its timeline jumps.
    const still = card ? "card" : JSON.stringify([film, video.laid, video.pointing.node.hidden ? "" : seen, sceneOf(seen)]);
    const rest = !bare && card && still === before && index - last < fps;
    before = still;
    if (rest && index < times.length - 1) continue;
    last = index;
    const wanted = card ? "card" : sceneOf(seen);
    if (!bare && wanted !== key) {
      if (scene) scene.close();
      scene = await pictureOf();
      key = wanted;
    }
    if (bare) { to.fillStyle = "#000"; to.fillRect(0, 0, width, height); }
    else to.drawImage(scene, 0, 0, width, height);
    if (now && !video.laid) {
      if (!readers.has(now.file)) readers.set(now.file, (await decoded(now.file)) || soughtIn(now.video));
      const picture = await readers.get(now.file)(now.at);
      if (picture) {
        const own = { width: picture.displayWidth || picture.videoWidth, height: picture.displayHeight || picture.videoHeight };
        const box = bare ? { x: 0, y: 0, width, height } : reelAt;
        const scale = Math.min(box.width / own.width, box.height / own.height);
        to.save();
        if (!bare) {
          to.beginPath();
          to.roundRect(stageAt.x, stageAt.y, stageAt.width, stageAt.height, 12 * ratio);
          to.clip();
        }
        to.drawImage(picture, box.x + (box.width - own.width * scale) / 2, box.y + (box.height - own.height * scale) / 2, own.width * scale, own.height * scale);
        to.restore();
      }
    }
    if (!bare && !card) drawPointing(to);
    if (!bare && !card && !settings.minimal) {
      const x = line.x + (seen / length) * line.width;
      if (x > line.x) to.drawImage(played, 0, 0, (x * played.width) / width, played.height, 0, strip.y, x, strip.height);
      const head = { x: x - 2 * ratio, y: line.y + line.height - 40 * ratio, width: 4 * ratio, height: 40 * ratio };
      for (const [colour, by] of [["#16191c", 2 * ratio], ["#fff", 0]]) { to.fillStyle = colour; to.beginPath(); to.roundRect(head.x - by, head.y - by, head.width + 2 * by, head.height + 2 * by, 2 * ratio + by); to.fill(); }
      to.font = 20 * ratio + "px " + written.fontFamily;
      to.fillStyle = written.color;
      // The page rounds the width of a digit with some fonts, and a canvas doesn't.
      to.letterSpacing = "0px";
      to.letterSpacing = (timeWidth - to.measureText(longest).width) / longest.length + "px";
      const size = to.measureText("0");
      to.fillText(clock(seen) + " / " + clock(length), timeAt.x, timeAt.y + (timeAt.height - size.fontBoundingBoxAscent - size.fontBoundingBoxDescent) / 2 + size.fontBoundingBoxAscent);
    }
    const isWhole = index - whole >= every;
    if (isWhole) whole = index;
    const picture = new VideoFrame(canvas, { timestamp: Math.round(((first + index) * 1e6) / fps) });
    encoder.encode(picture, { keyFrame: isWhole });
    picture.close();
    while (encoder.encodeQueueSize > 2 && !failed) await new Promise((done) => encoder.addEventListener("dequeue", done, { once: true }));
    if (failed) throw failed;
    if (given.length >= 50) await window.give(given.splice(0), first + index);
  }
  await encoder.flush();
  if (failed) throw failed;
  await window.give(given.splice(0), first + times.length);
  encoder.close();
  return description;
};
function textOf(data) {
  let binary = "";
  for (let index = 0; index < data.length; index += 0x8000) binary += String.fromCharCode.apply(null, data.subarray(index, index + 0x8000));
  return btoa(binary);
}
/** Names what the page looks like at a moment, but for the recording, the pointer and the timeline. */
function sceneOf(seen) {
  const on = flow.events.filter((event) => momentOf(event) <= seen + 1e-6).length;
  return [on, lastStep, video.shown, video.laid || "", video.film ? 1 : 0].join(" ");
}
`;

/** The export layout of one flow: the recording, a caption for the latest check, the side panel and the timeline. */
export function exportPageOf(flow: ProvenFlow, options: { theme?: string; panel?: boolean; minimal?: boolean; rows?: number; where?: string; subject?: string; cut?: boolean; pause?: number } = {}): string {
  const { holds, moments } = clockOf(flow, options.pause ?? inVideo);
  const settings = { said: saidOf(flow), moments, holds, where: options.where, subject: options.subject, cut: options.cut ?? false, held: holds.reduce((sum, hold) => sum + hold.for, 0), panel: options.panel ?? true, minimal: options.minimal ?? false, rows: options.rows ?? 8, sourceFps: recordedFps };
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${escaped(flow.flow)}</title>
<style>${style}</style>${options.theme === undefined ? "" : `<style>${options.theme}</style>`}</head><body>
<div id="card" hidden></div>
<div class="stage" id="stage"><div class="whose" id="whose" hidden></div><div class="cap" id="cap" hidden></div></div>
<aside class="panel"><h1 id="title"></h1><div class="meta" id="meta"></div><div class="steps" id="steps"></div><div class="error" id="error" hidden></div><div class="server" id="server"><h2 id="rows-title">On the server in this step</h2><div id="rows"></div></div></aside>
<div class="timeline"><div class="track" id="track"><span class="played" id="played"></span><span class="head" id="head"></span></div><span class="time" id="time"></span></div>
<script type="application/json" id="flow">${json(flow)}</script>
<script type="application/json" id="settings">${json(settings)}</script>
<script>{${script}}</script>
</body></html>
`;
}

declare global {
  interface Window {
    ready: Promise<number>;
    /** Puts the page itself at a moment, with the recording as a video in it. The checks look at it that way. */
    show(film: number, seen: number, card?: boolean): Promise<void>;
    make(part: { times: Shown[]; first: number; width: number; height: number; fps: number; config: Record<string, unknown>; every: number; bare: boolean }): Promise<{ data: string; fullRange: boolean } | null>;
    snap(clip?: Area): Promise<string>;
    give(chunks: EncodedChunk[], done: number): Promise<void>;
  }
}

interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

interface EncodedChunk {
  at: number;
  key: boolean;
  data: string;
}

/** A video, and what it is. */
export interface Exported {
  video: Uint8Array;
  kind: "mp4" | "webm";
  /** Seconds. */
  length: number;
  /** Why it is not an MP4. */
  why?: string;
}

function defaultBitrate(width: number, height: number, fps: number): number {
  return Math.round((width * height * fps * 8_000_000) / (1920 * 1080 * 25));
}

function blocksOf(width: number, height: number): number {
  return Math.ceil(width / 16) * Math.ceil(height / 16);
}

/** H.264 as GitHub, Safari and QuickTime take it: the smallest level that holds the size. */
function h264For(width: number, height: number, fps: number): string {
  const blocks: number = blocksOf(width, height);
  return blocks <= 8_192 && blocks * fps <= 245_760 ? "avc1.640028" : blocks <= 8_704 && blocks * fps <= 522_240 ? "avc1.64002a" : "avc1.640033";
}

/** The most bytes of a recording in one message to the browser. They travel as base64, a third longer. */
const mostAtOnce = 32 * 1024 * 1024;

/** A browser window with the export page of a flow in it, and the flow's recordings where the page looks for them. */
async function staged(browser: Browser, flow: ProvenFlow, recordings: ReadonlyMap<string, Uint8Array> | Uint8Array, options: ExportOptions): Promise<{ context: BrowserContext; width: number; height: number }> {
  const films: ReadonlyMap<string, Uint8Array> = recordings instanceof Uint8Array ? new Map([[flow.video ?? "", recordings]]) : recordings;
  const width: number = options.width ?? 1920;
  const height: number = options.height ?? 1080;
  const html: string = exportPageOf(flow, { ...(options.theme !== undefined && { theme: options.theme }), ...(options.panel !== undefined && { panel: options.panel }), ...(options.where !== undefined && { where: options.where }), ...(options.subject && { subject: options.subject }), ...(options.cut && { cut: true }), ...(options.minimal && { minimal: true }), ...(options.pause !== undefined && { pause: options.pause }) });
  // The layout is drawn for a 1080-pixel-high screen and scaled to the asked size, so text keeps its proportion.
  const scale: number = height / layoutHeight;
  // Dark, as the layout is drawn: a theme may have a light look too.
  const context = await browser.newContext({ colorScheme: "dark", viewport: { width: Math.round(width / scale), height: layoutHeight }, deviceScaleFactor: scale });
  // localhost is a secure context, which WebCodecs needs.
  await context.route(`${origin}/**`, (route) => {
    const { pathname: path, searchParams } = new URL(route.request().url());
    const [, folder, name = ""] = /^\/(film|frames)\/(.*)$/.exec(path) ?? [];
    if (folder === undefined) return route.fulfill({ body: html, contentType: "text/html; charset=utf-8" });
    const film: Uint8Array | undefined = films.get(decodeURIComponent(name));
    if (film === undefined) return route.fulfill({ status: 404 });
    const from = Number(searchParams.get("from") ?? 0);
    if (folder === "film") return route.fulfill({ body: Buffer.from(film.subarray(from, from + mostAtOnce)), contentType: name.endsWith(".webm") ? "video/webm" : name.endsWith(".jpg") ? "image/jpeg" : "image/png", headers: { "accept-ranges": "none", "x-whole": String(film.length) } });
    const known = framesIn(film);
    return known ? route.fulfill({ body: JSON.stringify(known), contentType: "application/json" }) : route.fulfill({ status: 404 });
  });
  return { context, width, height };
}

/** One picture of a flow's story, as a PNG: at what went wrong, or else at the last thing that held. */
export async function pictureOf(browser: Browser, flow: ProvenFlow, recordings: ReadonlyMap<string, Uint8Array>, options: ExportOptions = {}): Promise<Uint8Array> {
  const { context } = await staged(browser, flow, recordings, options);
  try {
    const page = await context.newPage();
    await page.goto(`${origin}/export`);
    await page.evaluate(() => window.ready);
    const told: Hold[] = clockOf(flow, options.pause ?? inVideo).holds.filter(({ event }) => event !== undefined);
    const last = (kind: string): Hold | undefined => told.filter(({ event }) => flow.events[event!]!.kind === kind).at(-1);
    const at: Hold | undefined = last("fail") ?? last("check");
    await page.evaluate(([film, seen, card]) => window.show(film, seen, card), [at?.at ?? 0, (at?.seen ?? 0) + 0.01, at === undefined] as const);
    return await page.screenshot();
  } finally {
    await context.close();
  }
}

/**
 * Makes a video of one flow in Chromium, as an MP4, or as a WebM where the browser can't.
 * `recordings` holds the flow's .webm files by name, or is the one file of a flow with one page.
 */
export async function exportFlow(browser: Browser, flow: ProvenFlow, recordings: ReadonlyMap<string, Uint8Array> | Uint8Array, options: ExportOptions = {}): Promise<Exported> {
  // The minimal layout says only what can be seen, and a check of a value is on no page.
  if (options.minimal && flow.clips?.length) flow = { ...flow, events: flow.events.filter((event) => !(event.kind === "check" && event.valuesOnly)) };
  const fps: number = options.fps ?? 25;
  const { context, width, height } = await staged(browser, flow, recordings, options);
  try {
    /** What each page has handed over, by the page. */
    const given = new Map<Page, EncodedFrame[]>();
    const came = new Map<Page, number>();
    let total = 0;
    await context.exposeBinding("give", ({ page }, chunks: EncodedChunk[], done: number) => {
      given.get(page)!.push(...chunks.map(({ at, key, data }) => ({ at, key, data: Buffer.from(data, "base64") })));
      came.set(page, done);
      options.progress?.([...came.values()].reduce((sum, each) => sum + each, 0), total);
    });
    const opened = async () => {
      const page = await context.newPage();
      given.set(page, []);
      // The DevTools screenshot hands back base64 directly and can skip its slower encoder settings.
      const cdp = await context.newCDPSession(page);
      await page.exposeFunction("snap", async (clip?: Area) => (await cdp.send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true, ...(clip && { clip }) })).data);
      await page.goto(`${origin}/export`);
      const length: number = await page.evaluate(() => window.ready);
      return { page, length };
    };
    const first = await opened();
    const card: Shown[] = options.card === false || options.minimal || options.layout === false ? [] : Array.from({ length: Math.round(cardSeconds(flow) * fps) }, () => ({ film: 0, seen: 0, card: true as const }));
    const whole: Shown[] = framesOf(flow, first.length, fps, options.layout !== false && (options.hold ?? options.slow ?? true), options.pause);
    const times: Shown[] = [...card, ...(options.cut ? cutTo(flow, whole, options.pause) : whole)];
    total = times.length;

    const bitrate: number = options.bitrate ?? defaultBitrate(width, height, fps);
    const common = { width, height, bitrate, framerate: fps, latencyMode: "quality" };
    const h264 = { ...common, codec: h264For(width, height, fps), avc: { format: "avc" } };
    const vp9 = { ...common, codec: "vp09.00.51.08" };
    const canMp4: boolean = await first.page.evaluate(async (config) => {
      try {
        return Boolean((await VideoEncoder.isConfigSupported(config as unknown as VideoEncoderConfig)).supported);
      } catch {
        return false;
      }
    }, h264);

    // Each page makes a part of the video with its own encoder. A part begins on a whole picture, so the parts join into one stream.
    const every: number = Math.round(fps * keyEvery);
    const workers: number = Math.max(1, Math.min(options.parallel ?? defaultParallel(), Math.ceil(times.length / (every * 5))));
    const per: number = Math.ceil(times.length / workers);
    const parts = Array.from({ length: workers }, (_, index) => ({ from: index * per, times: times.slice(index * per, (index + 1) * per) })).filter((part) => part.times.length > 0);
    const make = async ({ from, times: own }: (typeof parts)[number], index: number) => {
      const { page } = index === 0 ? first : await opened();
      const description = await page.evaluate((part) => window.make(part), { times: own, first: from, width, height, fps, config: canMp4 ? h264 : vp9, every, bare: options.layout === false });
      const frames: EncodedFrame[] = given.get(page)!;
      await page.close();
      return { description, frames };
    };
    const made = await Promise.all(parts.map(make));
    const frames: EncodedFrame[] = made.flatMap((each) => each.frames);
    const length: number = times.length / fps;
    if (!canMp4) return { video: webmOf({ codec: "V_VP9", width, height, fps }, frames), kind: "webm", length, why: blocksOf(width, height) > 36_864 ? `an MP4 can't be ${width}x${height}` : "the browser that made it can't write MP4" };
    const { description } = made[0]!;
    if (!description || made.some((each) => each.description?.data !== description.data)) throw new Error("The parts of the video don't fit each other.");
    const lastFor: number = length * 1000 - frames.at(-1)!.at;
    return { video: mp4Of({ width, height, description: Buffer.from(description.data, "base64"), lastFor, fullRange: description.fullRange }, frames), kind: "mp4", length };
  } finally {
    await context.close();
  }
}

/** Each page takes about half a gigabyte, so two, whatever the cores: a third saves a few seconds in a minute. */
function defaultParallel(): number {
  return Math.min(2, availableParallelism());
}

/** The player read last: its proofs are asked for one after another. */
let carried: { page: string; written: number; player: PlayerData } | undefined;

/** Reads a recording or a picture from beside the player, or from the player when it holds it. `path` is the player's folder or its page. */
export function recordingOf(path: string, file: string): Uint8Array | undefined {
  const isPage: boolean = existsSync(path) && statSync(path).isFile();
  const beside: string = join(isPage ? dirname(path) : path, file);
  const page: string = isPage ? path : join(path, "index.html");
  const isIndex: boolean = basename(page) === "index.html";
  if (isIndex && existsSync(beside)) return readFileSync(beside);
  if (!existsSync(page)) return undefined;
  const written: number = statSync(page).mtimeMs;
  if (carried?.page !== page || carried.written !== written) carried = { page, written, player: readPlayer(readFileSync(page, "utf8")) };
  const { media, pictures } = carried.player;
  const base64: string | undefined = media.find((each) => each.file === file)?.base64 ?? pictures.find((each) => each.file === file)?.data.replace(/^data:[^,]*,/, "");
  if (base64 !== undefined) return Buffer.from(base64, "base64");
  return existsSync(beside) ? readFileSync(beside) : undefined;
}

export interface ExportRunOptions extends ExportOptions {
  /** Only flows whose name or title contains this text. */
  only?: string;
  /** Only the flows that failed. */
  failed?: boolean;
  /** The most bytes a video may take. One that takes more is made again, smaller. */
  most?: number;
  /** Told about a video that takes more than `most` all the same. */
  tooLarge?: (file: string) => void;
  /** Told when each flow is done, or why it isn't. */
  log?: (line: string) => void;
}

/** GitHub takes a video of up to 10 MB from an account that doesn't pay. */
export const mostOnGitHub = 10_000_000;

/** The exported file of a flow, relative to the run folder: videos/<the recording's name>.mp4. */
export function exportNameOf(flow: ProvenFlow, { kind = "mp4", cut = false }: { kind?: Exported["kind"]; cut?: boolean } = {}): string | undefined {
  return flow.video ? exportsOf(flow.video).find((name) => name.endsWith(`${cut ? ".cut" : ""}.${kind}`) && (cut || !name.includes(".cut."))) : undefined;
}

/** The recordings of a flow and the pictures shown over them, by name. */
export function recordingsOf(path: string, flow: ProvenFlow): Map<string, Uint8Array> {
  const found = new Map<string, Uint8Array>();
  for (const file of [...filmsOf([flow]), ...stillsOf(flow)]) {
    const recording: Uint8Array | undefined = recordingOf(path, file);
    if (recording) found.set(file, recording);
  }
  return found;
}

/** What the card says about where and when a flow was recorded. */
export function cardOf(run: ProofRun, flow: ProvenFlow): Pick<ExportOptions, "where" | "subject"> {
  const at = flow.recorded ?? run;
  return { where: whereText(at, shortVersionText(at)), subject: [run.title, linkOf(run.link)?.text].filter(Boolean).join(" · ") };
}

/**
 * A video of at most so many bytes: as asked when that fits, or else smaller and with fewer bits.
 * It takes two or three goes, as how well a recording compresses shows only when it is made.
 */
export async function exportWithin(browser: Browser, flow: ProvenFlow, recordings: ReadonlyMap<string, Uint8Array>, most: number, options: ExportOptions = {}): Promise<Exported> {
  let made: Exported = await exportFlow(browser, flow, recordings, options);
  const { width = 1920, height = 1080 } = options;
  const by: number = Math.min(1, 720 / Math.min(width, height));
  const small = { width: Math.round((width * by) / 2) * 2, height: Math.round((height * by) / 2) * 2 };
  let bitrate: number = Math.min(defaultBitrate(small.width, small.height, options.fps ?? 25), (most * 8 * 0.9) / made.length);
  for (let go = 0; go < 3 && made.video.length > most; go += 1) {
    made = await exportFlow(browser, flow, recordings, { ...options, ...small, bitrate: Math.round(bitrate) });
    bitrate *= (0.9 * most) / made.video.length;
  }
  return made;
}

/** What to do about a video that GitHub won't take. */
function smaller(options: ExportRunOptions): string {
  const ways: string[] = [...(options.most ? [] : ["--max 10 makes one that fits, less sharp"]), ...(options.cut ? [] : ["--cut keeps only the seconds around each check"])];
  return `That is more than the 10 MB GitHub takes in a pull request on a free plan${ways.length > 0 ? `: ${ways.join(", and ")}` : ""}.`;
}

/**
 * Exports every chosen flow of a player to videos/, and returns the files written, relative to its
 * folder. `path` is the player's folder, or its page when that is all there is: then the videos go
 * to a folder named after it.
 */
export async function exportRun(browser: Browser, path: string, run: ProofRun, options: ExportRunOptions = {}): Promise<string[]> {
  const written: string[] = [];
  const page: string = playerPage(path);
  const folder: string = dirname(page);
  const isIndex: boolean = basename(page) === "index.html";
  const latest: ProvenFlow[] = run.flows.filter((flow) => flow.triedAgain !== true);
  const meant: ProvenFlow[] = options.only ? named(latest, options.only) : latest;
  if (options.only && meant.length === 0) throw new Mistake(noneNamed(latest, options.only));
  const chosen: ProvenFlow[] = meant.filter((flow) => !options.failed || (verdicts[flow.verdict] ?? verdicts.failed).fails);
  const theme: string | undefined = existsSync(page) ? readPlayer(readFileSync(page, "utf8")).theme : undefined;
  for (const flow of chosen) {
    const recordings: Map<string, Uint8Array> = recordingsOf(page, flow);
    if (!flow.video || recordings.size === 0) {
      options.log?.(`${flow.title}: no recording, skipped`);
      continue;
    }
    const started: number = Date.now();
    const wanted: ExportOptions = { ...cardOf(run, flow), ...(theme !== undefined && { theme }), ...options };
    const { video, length, kind, why } = options.most ? await exportWithin(browser, flow, recordings, options.most, wanted) : await exportFlow(browser, flow, recordings, wanted);
    const inRun: string = exportNameOf(flow, { kind, cut: options.cut ?? false })!;
    const name: string = isIndex ? inRun : join(`${basename(page).replace(/\.html?$/i, "")}-videos`, basename(inRun));
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), video);
    // The same video from before, in the other format, would be taken for this one.
    rmSync(join(folder, name.replace(/\w+$/, kind === "mp4" ? "webm" : "mp4")), { force: true });
    written.push(name);
    options.log?.(`${flow.title}: ${name}, ${clockText(length)} long, ${megabytes(video.length)} (made in ${Math.round((Date.now() - started) / 1000)} s)`);
    if (why) options.log?.(`  It is a WebM, because ${why}. Safari and QuickTime may not play it.`);
    if (options.most && video.length > options.most) {
      options.tooLarge?.(name);
      options.log?.(`  It could not be made to take ${megabytes(options.most)} or less, because too much moves in it.${options.cut ? "" : " --cut keeps only the seconds around each check."}`);
    } else if (video.length > mostOnGitHub) options.log?.(`  ${smaller(options)}`);
  }
  return written;
}
