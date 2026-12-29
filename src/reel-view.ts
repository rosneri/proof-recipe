/**
 * What plays a proof's recordings in the player and the exported video: one screen that shows the
 * page in use at each moment, over all of them. It is an element that behaves like a <video>
 * (currentTime, duration, play, pause and their events), so the rest of the page needs to know
 * nothing about clips. Plain JavaScript, run by both pages.
 */

export const reelStyle: string = `
.reel{position:relative;width:100%;aspect-ratio:var(--ar,1.7778);background:#000;overflow:hidden}
.reel>video{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000;border-radius:0}
.reel>video[hidden]{display:none}
.reel>canvas.film{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}
.reel>canvas.film[hidden]{display:none}
.reel>.still{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;background:#000}
.reel>.still[hidden]{display:none}
.reel>.nofilm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;margin:0;padding:24px;color:#a3adb5;background:#0c0e10}
.reel>.nofilm[hidden]{display:none}
.reel>.pointing{position:absolute;pointer-events:none;overflow:hidden}
.reel>.pointing[hidden],.pointing>[hidden]{display:none}
.pointing>*{position:absolute}
.pointing>.ring{width:34px;height:34px;margin:-17px 0 0 -17px;border:3px solid #7c3aed;border-radius:50%;background:rgba(124,58,237,.2);box-shadow:0 0 0 2px #fff}
.pointing>.field{border:3px solid #7c3aed;border-radius:5px;box-shadow:0 0 0 2px #fff}
.pointing>.hand{width:18px;height:27px;margin:-2px 0 0 -2px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}
`;

export const reelSource: string = `
/** \`source\` gives the address of a file, or a promise of it. With a frame length given, a recording is always shown at the middle of one of its frames. A lazy one asks for its recordings once it is opened. */
function reelOf(flow, source, frame, lazy, bytes) {
  const root = document.createElement("div");
  root.className = "reel";
  const old = !flow.clips;
  const clips = old ? (flow.video ? [{ file: flow.video, label: flow.shown || "", from: 0 }] : []) : flow.clips;
  const cuts = flow.cuts && flow.cuts.length ? flow.cuts : [{ at: 0, page: 0 }];
  const none = document.createElement("p");
  none.className = "nofilm";
  none.hidden = true;
  const views = clips.map((clip) => {
    if (!clip.file) return null;
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.hidden = true;
    video.preload = "auto";
    root.append(video);
    // Chrome may keep showing an old frame of a video that nobody waits for frames of.
    if (video.requestVideoFrameCallback) { const waits = () => video.requestVideoFrameCallback(waits); waits(); }
    return video;
  });
  root.append(none);
  let position = 0, playing = false, rate = 1, shown = -1, pinned = null, wall = 0, sought = Promise.resolve();
  const lastEvent = flow.events.length ? flow.events[flow.events.length - 1].at : 0;
  function lengthNow() {
    const ends = clips.map((clip, index) => {
      const own = views[index] && Number.isFinite(views[index].duration) ? views[index].duration : 0;
      return clip.until !== undefined ? clip.until : clip.from + own;
    });
    const films = Math.max(0, ...ends);
    return films > 0 ? Math.max(films, old ? 0 : lastEvent + 0.2) : lastEvent + 2;
  }
  function load(index) {
    const video = views[index];
    if (lazy || !video || video.dataset.asked) return;
    video.dataset.asked = "1";
    listen(video, index);
    // A page that has to fetch the recording first gives a promise.
    Promise.resolve(source(clips[index].file)).then((from) => { video.src = from; });
  }
  function listen(video, index) {
    video.addEventListener("loadedmetadata", () => { say("loadedmetadata"); if (old) say("durationchange"); if (index === shown) place(index); });
    video.addEventListener("seeked", () => { if (index === shown) say("seeked"); });
    video.addEventListener("timeupdate", () => { if (index === shown) step(); });
    video.addEventListener("error", () => failed(video, index), { once: true });
  }
  /** A <video> that is refused gives way to a canvas, when the recording's bytes are at hand. */
  function failed(video, index) {
    Promise.resolve(video.tagName === "VIDEO" && bytes ? bytes(clips[index].file) : undefined).then((data) => {
      const drawnOn = data && typeof canvasFilm === "function" ? canvasFilm(data) : null;
      if (drawnOn) {
        listen(drawnOn, index);
        drawnOn.hidden = video.hidden;
        drawnOn.playbackRate = rate;
        video.replaceWith(drawnOn);
        views[index] = drawnOn;
        drawnOn.start();
        return;
      }
      views[index] = null;
      video.hidden = true;
      clips[index] = { ...clips[index], missing: data || String(video.src).startsWith("blob:") ? "This browser could not play it." : "It should be beside this page, in " + clips[index].file + ". Ask for the whole folder." };
      if (index === shown) { shown = -1; settle(); say("loadedmetadata"); }
    });
  }
  function say(kind) { root.dispatchEvent(new Event(kind)); }
  function pageAt(time) {
    if (pinned !== null) return pinned;
    let page = cuts[0].page;
    for (const cut of cuts) if (cut.at <= time + 1e-6) page = cut.page;
    return page;
  }
  /** Where in its own recording a page is at this moment: its first or last frame outside it. */
  function local(index, time) {
    const clip = clips[index];
    const last = clip.until !== undefined ? clip.until - clip.from : Infinity;
    const own = Number.isFinite(views[index].duration) ? views[index].duration : last;
    const at = Math.max(0, time - clip.from);
    return Math.max(0, Math.min(frame ? (Math.floor(at / frame + 1e-6) + 0.5) * frame : at, last, Math.max(0, own - 0.001)));
  }
  function runs(index, time) {
    return views[index] && time >= clips[index].from && local(index, time) >= time - clips[index].from - 1e-6;
  }
  function place(index) {
    const video = views[index];
    if (root.frozen || !video || !video.readyState) return Promise.resolve();
    const at = local(index, position);
    if (Math.abs(video.currentTime - at) < 1e-6) { say("seeked"); return Promise.resolve(); }
    return new Promise((done) => { video.addEventListener("seeked", done, { once: true }); video.currentTime = at; });
  }
  function show(index) {
    if (index === shown) return false;
    if (views[shown]) { views[shown].pause(); views[shown].hidden = true; }
    shown = index;
    const clip = clips[index];
    none.hidden = Boolean(views[index]);
    none.textContent = views[index] ? "" : clip ? (clip.file ? "The recording can't be shown. " : "There is no recording of this page. ") + (clip.missing || "") : flow.actors && flow.actors.length ? "There is no recording." : "No page was opened, so there is nothing to see. The checks are on the timeline.";
    if (views[index]) { views[index].hidden = false; load(index); }
    say("switch");
    return true;
  }
  /** Puts the reel at its position, on the page of that moment. */
  function settle() { show(pageAt(position)); sought = place(shown); return sought; }
  function run() {
    const video = views[shown];
    wall = performance.now();
    if (video && runs(shown, position)) { video.playbackRate = rate; video.play().catch(() => {}); }
    else if (video) video.pause();
  }
  let waiting = false;
  function step() {
    if (!playing || waiting) return;
    const video = views[shown];
    const now = performance.now();
    if (video && runs(shown, position) && !video.ended && !video.paused) position = Math.max(position, clips[shown].from + video.currentTime);
    else position += ((now - wall) / 1000) * rate;
    wall = now;
    if (position >= lengthNow() - 0.005) { position = lengthNow(); root.pause(); say("ended"); return; }
    if (pageAt(position) !== shown) {
      waiting = true;
      settle().then(() => { waiting = false; if (playing) run(); });
    } else if (video && video.paused && !video.ended && runs(shown, position)) run();
    say("timeupdate");
  }
  function loop() { if (!playing) return; step(); requestAnimationFrame(loop); }
  Object.defineProperties(root, {
    currentTime: { get: () => position, set: (at) => { position = Math.min(lengthNow(), Math.max(0, at)); settle(); if (playing) run(); say("timeupdate"); } },
    duration: { get: lengthNow },
    paused: { get: () => !playing },
    ended: { get: () => !playing && position >= lengthNow() - 0.005 },
    playbackRate: { get: () => rate, set: (value) => { rate = value; if (views[shown]) views[shown].playbackRate = value; } },
    videoWidth: { get: () => (views[shown] && views[shown].videoWidth) || 0 },
    videoHeight: { get: () => (views[shown] && views[shown].videoHeight) || 0 },
    /** The clips, the one on screen, and which one the viewer asked to stay on (null follows the proof). */
    clips: { value: clips },
    shown: { get: () => shown },
    pinned: { get: () => pinned, set: (index) => { pinned = index; settle(); if (playing) run(); } },
    settled: { get: () => sought },
    /** The recording of the page on screen, and the moment of it that belongs there; null when there is none. */
    film: { get: () => (views[shown] ? { video: views[shown], file: clips[shown].file, at: local(shown, position) } : null) },
    /** The picture that lies over the recording. */
    laid: { get: () => laid },
    /** The picture over the recording has loaded, if there is one. */
    stilled: { get: () => stilled },
    /** Whether what is on screen has loaded, or never will. */
    ready: { get: () => !views[shown] || views[shown].readyState > 0 },
  });
  // ---- Pointing at what is clicked. It is drawn over the recording, so it is in no evidence. ----
  const pointing = document.createElement("div");
  pointing.className = "pointing";
  pointing.hidden = true;
  const ring = document.createElement("span");
  ring.className = "ring";
  const field = document.createElement("span");
  field.className = "field";
  const hand = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  hand.setAttribute("viewBox", "0 0 12 18");
  hand.setAttribute("class", "hand");
  hand.innerHTML = '<path d="M1 1v13.2l3.3-3 2.1 5 2.4-1-2.1-4.9h4.4z" fill="#111" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/>';
  pointing.append(field, ring, hand);
  root.append(pointing);
  // Where the recording doesn't show a moment itself, a picture of it lies over the recording while it stands still.
  const stills = new Map();
  let laid = null, stilled = Promise.resolve();
  function stillOf(file) {
    if (!stills.has(file)) {
      const image = document.createElement("img");
      image.className = "still";
      image.alt = "";
      image.hidden = true;
      root.insertBefore(image, pointing);
      stills.set(file, { image, loaded: Promise.resolve(source(file)).then((from) => { image.src = from; return image.decode(); }).catch(() => { image.remove(); }) });
    }
    return stills.get(file);
  }
  const stillAt = (hold) => {
    const one = hold && (hold.touch !== undefined ? (flow.touches || [])[hold.touch] : flow.events[hold.event].still ? flow.events[hold.event] : null);
    return one && one.shot && one.page === shown ? one.shot : null;
  };
  function lay(file) {
    if (laid === file) return;
    if (laid) stillOf(laid).image.hidden = true;
    laid = file;
    stilled = file ? stillOf(file).loaded : Promise.resolve();
    if (file) stillOf(file).image.hidden = false;
  }
  const eased = (part) => (part < 0.5 ? 2 * part * part : 1 - 2 * (1 - part) * (1 - part));
  /**
   * Shows the click of this moment of the viewer's clock, if there is one: the pointer goes there while
   * the recording stands still. \`holds\` are the clock's. It isn't drawn unless \`points\`.
   */
  root.pointAt = (holds, seen, still, points) => {
    const touches = flow.touches || [];
    let now = -1;
    if (seen !== null) holds.forEach((hold, index) => { if (hold.seen <= seen + 1e-6 && seen < hold.seen + hold.for) now = index; });
    lay(now >= 0 && (points || holds[now].touch === undefined) ? stillAt(holds[now]) : null);
    const touch = !points || now < 0 || holds[now].touch === undefined ? undefined : touches[holds[now].touch];
    const video = views[shown];
    pointing.hidden = !touch || touch.page !== shown || !video || !video.videoWidth;
    if (pointing.hidden) return;
    const scale = Math.min(root.clientWidth / video.videoWidth, root.clientHeight / video.videoHeight);
    const width = video.videoWidth * scale, height = video.videoHeight * scale;
    Object.assign(pointing.style, { width: width + "px", height: height + "px", left: (root.clientWidth - width) / 2 + "px", top: (root.clientHeight - height) / 2 + "px" });
    const part = Math.max(0, (seen - holds[now].seen) / holds[now].for);
    field.hidden = touch.kind !== "type";
    ring.hidden = !field.hidden;
    hand.toggleAttribute("hidden", ring.hidden);
    if (!field.hidden) {
      Object.assign(field.style, { left: touch.x * width - 5 + "px", top: touch.y * height - 5 + "px", width: touch.width * width + 10 + "px", height: touch.height * height + 10 + "px" });
      return;
    }
    // It comes from where it clicked last on this page, or from below.
    const before = touches.slice(0, holds[now].touch).filter((each) => each.kind === "click" && each.page === touch.page).pop() || { x: Math.min(1, touch.x + 0.06), y: Math.min(1, touch.y + 0.1) };
    const gone = still ? 1 : eased(Math.min(1, part / 0.6));
    ring.hidden = part < 0.55 && !still;
    ring.style.left = touch.x * width + "px";
    ring.style.top = touch.y * height + "px";
    hand.style.left = (before.x + (touch.x - before.x) * gone) * width + "px";
    hand.style.top = (before.y + (touch.y - before.y) * gone) * height + "px";
  };
  root.pointing = { node: pointing, ring, field, hand };
  /** Safari's engine empties a paused recording that was out of sight, until it is sought anew. */
  root.again = () => { const video = views[shown]; if (video && video.readyState && !playing) video.currentTime = Math.max(0, local(shown, position) - 1e-4); };
  root.open = () => { lazy = false; load(shown); };
  root.play = () => { if (playing) return; playing = true; cuts.forEach((cut) => load(cut.page)); flow.events.forEach((event) => event.still && event.shot && stillOf(event.shot)); (flow.touches || []).forEach((touch) => touch.shot && stillOf(touch.shot)); settle().then(() => { if (playing) run(); }); wall = performance.now(); say("play"); requestAnimationFrame(loop); };
  root.pause = () => { if (!playing) return; playing = false; if (views[shown]) views[shown].pause(); say("pause"); };
  show(pageAt(0));
  return root;
}
/** The steps of a proof, each with what was said in it. What came before the first step has number -1. */
function stepsOf(flow) {
  const steps = [];
  let number = -1;
  const early = flow.trail.some((row) => row.step < 0) || (flow.visits || []).some((visit) => visit.step < 0 && visit.actor);
  flow.events.forEach((event, index) => {
    if (event.kind === "step") { number += 1; steps.push({ at: event.at, title: event, events: [], number }); }
    else if (steps.length === 0) steps.push({ at: 0, title: null, events: [], number: -1 });
    if (steps.length === 1 && number === 0 && early) steps.unshift({ at: 0, title: null, events: [], number: -1 });
    steps[steps.length - 1].events.push({ event, index });
  });
  return steps;
}
/** The name of the page on screen at a moment, when a proof has more than one. */
function labelOf(flow, page) {
  const clips = flow.clips || [];
  return clips.length > 1 && clips[page] ? clips[page].label : "";
}
`;
