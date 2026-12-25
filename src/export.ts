import type { Browser, Page } from "@playwright/test";
import { availableParallelism } from "node:os";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { reelSource, reelStyle } from "./reel-view.js";
import { clockOf, clockText } from "./clock.js";
import { linkOf } from "./about.js";
import { Mistake } from "./mistake.js";
import { named, noneNamed } from "./named.js";
import { saidOf, verdicts } from "./result.js";
import { shortVersionText, whereText } from "./version.js";
import { filmsOf, stillsOf, type InlinedVideo } from "./media.js";
import { readPlayer } from "./player.js";
import type { ProofRun, ProvenFlow } from "./types.js";
import { webmOf, type EncodedFrame } from "./webm.js";

export interface ExportOptions {
  /** Size of the exported video in pixels. Default 1920×1080. */
  width?: number;
  height?: number;
  /** Frames per second. Default 25, the rate Playwright records at. */
  fps?: number;
  /** Show the side panel with the steps and the server's work. Default true; false keeps captions and the timeline. */
  panel?: boolean;
  /** Stand still at each check long enough to read it, as the player does. Default true. */
  hold?: boolean;
  /** Open on a card with the claim, the result and the version. Default true. */
  card?: boolean;
  /** Where and which version it was, for that card. */
  where?: string;
  /** What the run is about, for that card. */
  subject?: string;
  /** @deprecated Say `hold`. */
  slow?: boolean;
  /** Target bitrate in bits per second. Default 6 Mb/s. */
  bitrate?: number;
  /** Pages filming at once, each encoding its own part. Default: one per core, up to four. */
  parallel?: number;
  /** Told about each frame as it is filmed, for progress. */
  progress?: (done: number, total: number) => void;
}

const origin = "http://localhost";
const keyEvery = 2;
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
export function framesOf(flow: Pick<ProvenFlow, "events" | "touches" | "cuts">, length: number, fps: number, hold = true): Shown[] {
  const { holds } = clockOf(flow);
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

const style: string = `
:root{--bg:#16191c;--panel:#1f2327;--row:#262b30;--ink:#eef1f3;--mute:#a3adb5;--line:#353b41;--ok:#4cd38a;--bad:#f0b429;--snap:#6cb6ff}
*{box-sizing:border-box;min-width:0}
html,body{margin:0;width:100%;height:100%;overflow:hidden}
body{background:var(--bg);color:var(--ink);font:22px/1.4 system-ui,sans-serif;display:grid;grid-template-columns:minmax(0,1fr) 30%;grid-template-rows:minmax(0,1fr) auto;gap:20px;padding:24px}
body.nopanel{grid-template-columns:minmax(0,1fr)}
body.nopanel .panel{display:none}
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
const video = reelOf(flow, async (file) => URL.createObjectURL(await (await fetch("/film/" + encodeURIComponent(file))).blob()), 1 / settings.sourceFps);
$("stage").prepend(video);
const stage = $("stage");
if (!settings.panel) document.body.classList.add("nopanel");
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
const captioned = flow.events.filter((event) => event.kind === "check" || event.kind === "fail" || event.kind === "snapshot");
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
  const current = captioned.filter((event) => momentOf(event) <= time + 1e-6).pop();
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

let encoder = null;
const chunks = [];
window.startEncoder = async (config) => {
  const support = await VideoEncoder.isConfigSupported(config);
  if (!support.supported) throw new Error("This browser cannot encode " + config.codec);
  encoder = new VideoEncoder({
    output: (chunk) => {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      let binary = "";
      for (let index = 0; index < data.length; index += 0x8000) binary += String.fromCharCode.apply(null, data.subarray(index, index + 0x8000));
      chunks.push({ at: chunk.timestamp / 1000, key: chunk.type === "key", data: btoa(binary) });
    },
    error: (error) => { window.encodeError = String(error); },
  });
  encoder.configure(config);
  encoder.width = config.width;
  encoder.height = config.height;
};
window.encode = async (jpeg, index, fps, key) => {
  if (window.encodeError) throw new Error(window.encodeError);
  const bitmap = await createImageBitmap(await (await fetch("data:image/jpeg;base64," + jpeg)).blob(), { resizeWidth: encoder.width, resizeHeight: encoder.height });
  const frame = new VideoFrame(bitmap, { timestamp: Math.round((index * 1e6) / fps), duration: Math.round(1e6 / fps) });
  encoder.encode(frame, { keyFrame: key });
  frame.close();
  bitmap.close();
  while (encoder.encodeQueueSize > 2) await new Promise((done) => encoder.addEventListener("dequeue", done, { once: true }));
};
window.take = () => chunks.splice(0, chunks.length);
window.finish = async () => { await encoder.flush(); encoder.close(); if (window.encodeError) throw new Error(window.encodeError); return window.take(); };
`;

/** The export layout of one flow: the recording, a caption for the latest check, the side panel and the timeline. */
export function exportPageOf(flow: ProvenFlow, options: { panel?: boolean; rows?: number; where?: string; subject?: string } = {}): string {
  const { holds, moments } = clockOf(flow);
  const settings = { said: saidOf(flow), moments, holds, where: options.where, subject: options.subject, held: holds.reduce((sum, hold) => sum + hold.for, 0), panel: options.panel ?? true, rows: options.rows ?? 8, sourceFps: recordedFps };
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${flow.flow}</title>
<style>${style}</style></head><body>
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
    show(film: number, seen: number, card?: boolean): Promise<void>;
    startEncoder(config: Record<string, unknown>): Promise<void>;
    encode(jpeg: string, index: number, fps: number, key: boolean): Promise<void>;
    take(): EncodedChunk[];
    finish(): Promise<EncodedChunk[]>;
  }
}

interface EncodedChunk {
  at: number;
  key: boolean;
  data: string;
}

/**
 * Films one flow's export layout in Chromium, one frame at a time, and encodes it as VP9 WebM.
 * `recordings` holds the flow's .webm files by name, or is the one file of a flow with one page.
 */
export async function exportFlow(browser: Browser, flow: ProvenFlow, recordings: ReadonlyMap<string, Uint8Array> | Uint8Array, options: ExportOptions = {}): Promise<Uint8Array> {
  return (await filmed(browser, flow, recordings, options)).video;
}

/** The video, and its length in seconds. */
async function filmed(
  browser: Browser,
  flow: ProvenFlow,
  recordings: ReadonlyMap<string, Uint8Array> | Uint8Array,
  options: ExportOptions,
): Promise<{ video: Uint8Array; length: number }> {
  const films: ReadonlyMap<string, Uint8Array> = recordings instanceof Uint8Array ? new Map([[flow.video ?? "", recordings]]) : recordings;
  const width: number = options.width ?? 1920;
  const height: number = options.height ?? 1080;
  const fps: number = options.fps ?? 25;
  const html: string = exportPageOf(flow, { panel: options.panel, ...(options.where !== undefined && { where: options.where }), ...(options.subject && { subject: options.subject }) });
  // The layout is drawn for a 1080-pixel-high screen and scaled to the asked size, so text keeps its proportion.
  const scale: number = height / layoutHeight;
  const viewport = { width: Math.round(width / scale), height: layoutHeight };
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale });
  try {
    // localhost is a secure context, which WebCodecs needs.
    await context.route(`${origin}/**`, (route) => {
      const path: string = new URL(route.request().url()).pathname;
      const film: Uint8Array | undefined = path.startsWith("/film/") ? films.get(decodeURIComponent(path.slice(6))) : undefined;
      if (film) return route.fulfill({ body: Buffer.from(film), contentType: path.endsWith(".webm") ? "video/webm" : path.endsWith(".jpg") ? "image/jpeg" : "image/png", headers: { "accept-ranges": "none" } });
      if (path.startsWith("/film/")) return route.fulfill({ status: 404 });
      return route.fulfill({ body: html, contentType: "text/html; charset=utf-8" });
    });
    const opened = async () => {
      const page = await context.newPage();
      await page.goto(`${origin}/export`);
      const length: number = await page.evaluate(() => window.ready);
      return { page, length };
    };
    const first = await opened();
    const card: Shown[] = options.card === false ? [] : Array.from({ length: Math.round(cardSeconds(flow) * fps) }, () => ({ film: 0, seen: 0, card: true as const }));
    const times: Shown[] = [...card, ...framesOf(flow, first.length, fps, options.hold ?? options.slow ?? true)];

    // Each page films one run of whole key-frame groups with its own encoder; VP9 groups that
    // start on a key frame join into one stream.
    const group: number = fps * keyEvery;
    const groups: number = Math.ceil(times.length / group);
    const workers: number = Math.max(1, Math.min(options.parallel ?? defaultParallel(), groups));
    const per: number = Math.ceil(groups / workers) * group;
    let done = 0;

    const film = async (page: Page, from: number, to: number): Promise<EncodedFrame[]> => {
      const frames: EncodedFrame[] = [];
      const collect = (chunks: EncodedChunk[]): void => {
        for (const chunk of chunks) frames.push({ at: chunk.at, key: chunk.key, data: Buffer.from(chunk.data, "base64") });
      };
      // The DevTools screenshot hands back base64 directly and can skip its slower encoder settings.
      const cdp = await context.newCDPSession(page);
      await page.evaluate(
        (config) => window.startEncoder(config),
        { codec: "vp09.00.10.08", width, height, bitrate: options.bitrate ?? 6_000_000, framerate: fps },
      );
      for (let index = from; index < to; index += 1) {
        await page.evaluate(({ film, seen, card }: Shown) => window.show(film, seen, card), times[index] ?? { film: 0, seen: 0 });
        const shot = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 92, optimizeForSpeed: true });
        await page.evaluate(
          ([data, at, rate, key]) => window.encode(data, at, rate, key),
          [shot.data, index, fps, (index - from) % group === 0] as const,
        );
        if ((index - from) % 50 === 49) collect(await page.evaluate(() => window.take()));
        done += 1;
        options.progress?.(done, times.length);
      }
      collect(await page.evaluate(() => window.finish()));
      return frames;
    };

    const parts: Promise<EncodedFrame[]>[] = [];
    for (let worker = 0; worker < workers; worker += 1) {
      const from: number = worker * per;
      const to: number = Math.min(times.length, from + per);
      if (from >= to) break;
      parts.push((worker === 0 ? Promise.resolve(first) : opened()).then(({ page }) => film(page, from, to)));
    }
    const frames: EncodedFrame[] = (await Promise.all(parts)).flat().sort((a, b) => a.at - b.at);
    return { video: webmOf({ codec: "V_VP9", width, height, fps }, frames), length: times.length / fps };
  } finally {
    await context.close();
  }
}

/** One page per core, up to four. */
function defaultParallel(): number {
  return Math.max(1, Math.min(4, availableParallelism()));
}

/** The recordings of the player read last: its flows are asked for one after another. */
let carried: { index: string; written: number; media: InlinedVideo[] } | undefined;

/** Reads a recording from the run folder, or from index.html when the run inlined it. */
export function recordingOf(folder: string, file: string): Uint8Array | undefined {
  const path: string = join(folder, file);
  if (existsSync(path)) return readFileSync(path);
  const index: string = join(folder, "index.html");
  if (!existsSync(index)) return undefined;
  const written: number = statSync(index).mtimeMs;
  if (carried?.index !== index || carried.written !== written) carried = { index, written, media: readPlayer(readFileSync(index, "utf8")).media };
  const entry = carried.media.find((each) => each.file === file);
  return entry ? Buffer.from(entry.base64, "base64") : undefined;
}

export interface ExportRunOptions extends ExportOptions {
  /** Only flows whose name or title contains this text. */
  only?: string;
  /** Only the flows that failed. */
  failed?: boolean;
  /** Told when each flow starts and finishes. */
  log?: (line: string) => void;
}

/** The exported file of a flow, relative to the run folder: videos/<the recording's name>. */
export function exportNameOf(flow: ProvenFlow): string | undefined {
  return flow.video ? join("videos", basename(flow.video)) : undefined;
}

/** Exports every chosen flow of a run folder to videos/, and returns the files written, relative to it. */
export async function exportRun(
  browser: Browser,
  folder: string,
  run: ProofRun,
  options: ExportRunOptions = {},
): Promise<string[]> {
  const written: string[] = [];
  const latest: ProvenFlow[] = run.flows.filter((flow) => flow.triedAgain !== true);
  const meant: ProvenFlow[] = options.only ? named(latest, options.only) : latest;
  if (options.only && meant.length === 0) throw new Mistake(noneNamed(latest, options.only));
  const chosen: ProvenFlow[] = meant.filter((flow) => !options.failed || (verdicts[flow.verdict] ?? verdicts.failed).fails);
  for (const flow of chosen) {
    const name: string | undefined = exportNameOf(flow);
    const recordings = new Map<string, Uint8Array>();
    for (const file of [...filmsOf([flow]), ...stillsOf(flow)]) {
      const recording: Uint8Array | undefined = recordingOf(folder, file);
      if (recording) recordings.set(file, recording);
    }
    if (!name || recordings.size === 0) {
      options.log?.(`${flow.title}: no recording, skipped`);
      continue;
    }
    const started: number = Date.now();
    const { video, length } = await filmed(browser, flow, recordings, { where: whereText(flow.recorded ?? run, shortVersionText(flow.recorded ?? run)), subject: [run.title, linkOf(run.link)?.text].filter(Boolean).join(" · "), ...options });
    mkdirSync(join(folder, "videos"), { recursive: true });
    writeFileSync(join(folder, name), video);
    written.push(name);
    options.log?.(`${flow.title}: ${name}, ${clockText(length)} long (made in ${Math.round((Date.now() - started) / 1000)} s)`);
  }
  return written;
}
