/**
 * One proof on the page: what it came to, its recording with one row of controls, its steps, and
 * everything else about it below. Plain JavaScript, run by the page.
 */
export const proofSource: string = String.raw`
const options = { hold: remembered("hold", true), html: remembered("html", true), caption: remembered("overlay", true), clicks: remembered("clicks", true) };
const kinds = { fail: true };
Object.entries({ overview: true, check: true, snapshot: true, step: false, hint: false }).forEach(([kind, on]) => { kinds[kind] = remembered("mark-" + kind, on); });
const severities = ["critical", "major", "minor"];
const chosen = new Set(severities.filter((level) => remembered("sev-" + level, true)));
const severityOf = (event) => event.severity || "major";
// A failed check is always shown and always held on: no filter may hide a failure.
const wanted = (event) => !isCheck(event) || event.kind === "fail" || chosen.has(severityOf(event));
/** How fast every recording plays. */
let pace = 1;
/** Every player there is, so a setting changed in one holds in all. */
const players = new Set();
const frame = 1 / 25;

/** What the flow came to and why, in one line, with the moment to go to. */
function resultLine(entry, jump) {
  const { flow } = entry;
  const result = came(flow);
  const line = text("p", result.sign + " " + result.label, "came " + result.tone);
  const failedAt = told.get(flow).failedAt;
  if (failedAt !== undefined) {
    line.append(" ");
    if (jump) { const go = action("at " + failedAt, "jump", jump); go.title = "Go to the moment it failed"; line.append(go); }
    else line.append(text("span", "at " + failedAt));
  }
  if (flow.error) line.append(text("span", ". " + flow.error, "reason"));
  return line;
}

function proofView(entry) {
  const { flow, number, name, group } = entry;
  const section = document.createElement("section");
  section.className = "proof" + (group ? " variation" : "");
  section.id = "flow-" + number;
  const top = box("top");
  let player = null;
  top.append(resultLine(entry, flow.events.length ? () => player && player.toFailure() : null));
  const title = text(group ? "h3" : "h2", name);
  title.tabIndex = -1;
  top.append(title);
  const where = whereOf(flow);
  if (flow.project && flow.project !== "default") where.append(" · " + flow.project);
  if (group && paramsText(flow.scenario)) where.append(" · " + paramsText(flow.scenario));
  // The page's own header says it when all proofs are on it.
  const subject = document.querySelector("header .subject");
  // What a run is about is not what the recording from before it was.
  if (subject && !flow.before) {
    const same = document.createElement("span");
    same.className = "subject";
    same.append(...subject.cloneNode(true).childNodes, " · ");
    where.prepend(same);
  }
  top.append(where);
  if (flow.note) top.append(text("p", flow.note, "mute"));
  section.append(top);
  entry.view = section;
  entry.top = top;
  if (flow.video || flow.events.length) {
    player = playerOf(entry);
    entry.player = player;
  }
  const story = [...(player ? [player.node] : []), moreOf(entry, player)];
  section.append(...(befores.has(flow) ? [beforeAndNow(entry, player, story)] : story));
  return section;
}

/** Where, when and on which version a proof was recorded. */
function whereOf(flow) {
  const { kept, where, at } = told.get(flow);
  const line = text("p", (kept ? "Kept from an earlier run · " : "") + (about.where[where] || ""), "mute where");
  if (at) line.append(" · ", dated(at));
  return line;
}

/** Everything about a proof that is not its story: errors, tries, diagrams, and how to run it again. */
function moreOf(entry, player) {
  const { flow, number } = entry;
  const more = box("more");
  if (flow.errorFull && flow.errorFull !== flow.error) more.append(folded("The full error", text("pre", flow.errorFull)));
  const problems = flow.problems || [];
  if (problems.length) {
    const list = document.createElement("ul");
    problems.forEach((problem) => list.append(text("li", clock(player ? player.deck.seen(problem.at) : problem.at) + " · " + problem.kind + ((flow.actors || []).length > 1 ? " · " + problem.actor : "") + " · " + problem.text + (problem.times ? " (" + problem.times + " times)" : ""))));
    const fold = folded("The app itself reported " + many(problems.length, "problem"), list);
    fold.open = came(flow).tone === "bad";
    more.append(fold);
  }
  // On a proof that opens on its card, the card lists these too.
  if ((flow.notCovered || []).length && !player) more.append(text("p", "Not covered: " + flow.notCovered.join("; "), "mute"));
  const tries = earlier.get(flow) || [];
  if (tries.length) {
    const row = box("tries");
    const holder = box("");
    const opens = tries.map((at) => {
      const before = run.flows[at];
      let shown = null;
      const button = action("Try " + before.tries + ": " + came(before).label, "", () => {
        if (shown) { shown.player && shown.player.close(); shown.view.remove(); shown = null; used = null; }
        else {
          shown = { flow: before, number: at, name: "Try " + before.tries, group: true, of: entry, slug: entry.slug + "/try-" + before.tries };
          const view = proofView(shown);
          view.classList.add("earlier");
          holder.append(view);
          if (shown.player) { shown.player.open(); handTo(shown.player); }
          view.scrollIntoView({ block: "nearest" });
        }
        button.setAttribute("aria-expanded", String(shown !== null));
      });
      button.setAttribute("aria-expanded", "false");
      row.append(button);
      return { number: before.tries, open: () => { if (!shown) button.click(); return shown; } };
    });
    /** Opens an earlier try, for a link to it. */
    entry.tryOf = (number) => { const one = opens.find((each) => each.number === number); return one && one.open(); };
    more.append(row, holder);
  }
  const drawn = about.diagrams[number] || {};
  const drawings = [["pages", "Pages"], ["sequence", "Sequence"]].filter(([kind]) => drawn[kind]);
  if (drawings.length && player) {
    const holder = box("diagrams");
    const tabs = box("dtabs");
    const view = box("view");
    const buttons = drawings.map(([kind, label]) => action(label, "", (click) => {
      // The pictures are in this file, so none may be asked for by its name on the way in.
      view.innerHTML = drawn[kind].replaceAll('<image href="shots/', '<image data-shot="shots/');
      view.querySelectorAll("image[data-shot]").forEach((image) => pictureOf(image.dataset.shot).then((address) => image.setAttribute("href", address)));
      buttons.forEach((each) => each.setAttribute("aria-pressed", String(each === click.currentTarget)));
    }));
    tabs.append(text("h4", "Diagrams"), ...buttons, text("span", "Click a step, page or arrow to see it", "mute"));
    const go = (event) => {
      const hit = event.target.closest(".seek");
      if (!hit) return;
      event.preventDefault();
      player.toMoment(Number(hit.dataset.at));
      player.node.scrollIntoView({ block: "nearest", behavior: calm() ? "auto" : "smooth" });
    };
    view.addEventListener("click", go);
    view.addEventListener("keydown", (key) => { if (key.key === "Enter" || (key.key === " " && !byPointer)) { key.stopPropagation(); go(key); } });
    holder.append(tabs, view);
    more.append(holder);
    buttons[0].click();
  }
  const again = told.get(flow).again;
  if (again) {
    const command = text("pre", again.command);
    const copy = action("Copy", "", () => copied(again.command, "Command copied"));
    more.append(folded("Run this yourself", box("again", command, copy), text("p", again.version, "mute")));
  }
  return more;
}

/** What a proof opens on: what it shows, over a real picture of it, with one Play button. */
function cardOf(entry, play, lengthText, jump) {
  const { flow, group } = entry;
  const card = box("lead");
  const checks = checksOf(flow);
  const broke = flow.events.filter((event) => event.kind === "fail" && event.outside);
  // Where it broke, or else where it ended up.
  const still = [...broke, ...checks.filter((event) => event.kind === "fail")].filter((event) => event.shot).pop() || checks.filter((event) => event.shot).pop() || flow.events.filter((event) => event.shot).pop();
  if (still) { const image = picture(still.shot, "The page at: " + still.text, true); image.className = "still"; card.append(image); }
  const words = box("words");
  if (group && flow.scenario && flow.scenario.groupDescription) words.append(text("p", flow.scenario.groupDescription, "about"));
  const steps = flow.events.filter((event) => event.kind === "step").map((event) => event.text);
  const said = flow.scenario ? flow.scenario.description || (steps.length ? "This variation: " + steps.join(", then ") + "." : "") : flow.description;
  if (said) words.append(text("p", said, "about what"));
  const listed = (kicker, items) => { const list = document.createElement("ul"); list.append(...items); words.append(text("p", kicker, "kicker"), list); };
  const toGo = (event) => { const item = document.createElement("li"); const go = action("", "go", () => jump(event)); go.append(sign(event), text("span", event.text)); item.append(go); return item; };
  if (broke.length) listed("It broke outside a check", broke.map(toGo));
  if (checks.length) {
    const failing = checks.filter((event) => event.kind === "fail").length;
    const held = checks.length - failing;
    listed(failing ? (held ? held + " of " + many(checks.length, "check") + " held" : checks.length === 1 ? "The check did not hold" : "None of " + many(checks.length, "check") + " held") : checks.length === 1 ? "The check held" : "All " + checks.length + " checks held",
      // The failure first: it is what someone opens this for.
      [...checks.filter((event) => event.kind === "fail"), ...checks.filter((event) => event.kind === "check")].map(toGo));
  }
  const end = flow.events[flow.events.length - 1];
  if (end && end.kind === "fail" && !end.soft && end.at === flow.failedAt) words.append(text("p", "The test stopped there. What it had still to do did not run.", "detail"));
  if ((flow.notCovered || []).length) listed("Not covered", flow.notCovered.map((what) => text("li", what)));
  if (flow.events.length && !(flow.clips || []).length && !flow.video) words.append(text("p", flow.events.some((event) => event.shot) ? "Nothing was filmed. There is a picture of where it ended." : "No page was opened, so there is nothing to see. The checks are on the timeline.", "detail"));
  // The load is cut from the video, so a slow one is said here.
  if (flow.loadSeconds >= 5) words.append(text("p", "The first page took " + flow.loadSeconds.toFixed(1) + " s to show. That wait is not in the video.", "detail"));
  const start = action("", "start", play);
  start.append(text("span", "▶", "tri"), text("span", "Play"), lengthText);
  card.append(box("sheet", words, start));
  card.words = words;
  return card;
}

function playerOf(entry) {
  const { flow, group } = entry;
  const steps = stepsOf(flow);
  const times = told.get(flow).clock.moments;
  const timed = new Map(flow.events.map((event, index) => [event, times[index]]));
  const timeOf = (event) => timed.get(event);
  const holds = told.get(flow).clock.holds;
  /** Not shown among the checks: a try that did not hold is on the way to the answer. */
  const hasSeverity = flow.events.some((event) => isCheck(event) && event.severity);
  // What was chosen in another proof means nothing in one that never says how much a check matters.
  const held = (event) => !hasSeverity || wanted(event);
  const counts = (event) => held(event) && !isRetried(flow, event);
  const intro = { kind: "overview", text: "The overview" };
  const momentOf = (event) => (event === intro ? 0 : timeOf(event));
  let peek = false, picked = null, pageFile = null, open = false;

  const node = box("play-area");
  const player = box("player");
  player.setAttribute("role", "group");
  player.setAttribute("aria-label", "Recording of " + entry.name);
  const reel = reelOf(flow, (file) => (/\.webm$/.test(file) ? film(file) : pictureOf(file)), undefined, false, filmBytes);
  const deck = deckOf(reel, holds, (index) => !options.hold || (holds[index].event === undefined ? !options.clicks : !held(flow.events[holds[index].event])));
  player.deck = deck;
  const filmed = reel.clips.some((clip) => clip.file);
  if (!filmed) player.style.setProperty("--ar", "3.2");

  // ---- Whose page is on screen ----
  const whose = box("whose");
  whose.hidden = reel.clips.length < 2;
  const people = reel.clips.map((clip, index) => action(clip.label, "", () => { reel.pinned = reel.pinned === index ? null : index; whoseNow(); }));
  const following = action("Follow the proof", "", () => { reel.pinned = null; whoseNow(); });
  function whoseNow() {
    people.forEach((button, index) => {
      button.classList.toggle("on", index === reel.shown);
      button.setAttribute("aria-pressed", String(index === reel.pinned));
      button.title = index === reel.pinned ? "Go back to the page in use" : "Stay on this page";
    });
    following.hidden = reel.pinned === null;
  }
  whose.append(text("span", "On screen"), ...people, following);
  reel.addEventListener("switch", whoseNow);
  whoseNow();

  // ---- The screen: the recording, the page as HTML over it, or the card a proof opens on ----
  const screen = box("screen");
  const page = document.createElement("iframe");
  page.className = "page";
  page.setAttribute("sandbox", "allow-same-origin");
  page.setAttribute("title", "The page as HTML at this moment");
  page.tabIndex = -1;
  page.hidden = true;
  const loading = text("p", "Loading the recording…", "loading");
  loading.setAttribute("role", "status");
  loading.hidden = true;
  const total = text("span", "", "length");
  const card = cardOf(entry, () => { deck.time = 0; begin(); play.focus({ preventScroll: true }); }, total, (event) => { toEvent(event); toFilm(); });
  screen.append(reel, page, loading, card);
  const words = card.words;
  // On a narrow screen the words would cover the whole picture, so they stand below the player.
  const narrow = matchMedia("(max-width: 720px)");
  const placeWords = () => { if (narrow.matches) player.after(words); else card.lastChild.prepend(words); };

  // ---- One line under the video: the step and what was checked ----
  const caption = box("caption");
  const captionStep = text("p", "", "at-step");
  const captionSaid = text("p", "", "said-now");
  captionSaid.setAttribute("aria-live", "polite");
  const captionEnd = box("ending");
  const pagebar = box("pagebar");
  const pageLabel = text("span", "Page as HTML");
  const pageOpen = action("Open ↗", "", () => savedPage(pageFile).then((html) => window.open(html === undefined ? pageFile : URL.createObjectURL(new Blob([stilled(html)], { type: "text/html" })), "_blank", "noopener")));
  pageOpen.title = "Open this capture in its own tab, to inspect it";
  const pageVideo = action("Show the video", "", () => { peek = !peek; paint(); });
  pagebar.append(pageLabel, pageOpen, pageVideo);
  caption.append(box("lines", captionStep, captionSaid), pagebar, captionEnd);

  // ---- The timeline ----
  const track = box("track");
  const segments = box("segments");
  const markBox = box("marks");
  const scrub = document.createElement("input");
  scrub.type = "range";
  scrub.className = "scrub";
  scrub.min = "0";
  scrub.step = "any";
  scrub.value = "0";
  scrub.setAttribute("aria-label", "Position in the recording");
  const tip = box("tip");
  tip.hidden = true;
  track.append(segments, scrub, markBox, tip);

  // ---- One row of controls ----
  const controls = box("controls");
  const play = action("", "play icon", () => playPause());
  const back = action("‹", "icon hop", () => hop(-1));
  const onward = action("›", "icon hop", () => hop(1));
  back.setAttribute("aria-label", "Previous check");
  back.title = "Previous check (←)";
  onward.setAttribute("aria-label", "Next check");
  onward.title = "Next check (→)";
  const time = text("span", "", "time");
  const speed = document.createElement("select");
  speed.setAttribute("aria-label", "Speed");
  speed.title = "Speed";
  [0.25, 0.5, 1, 1.5, 2, 4].forEach((rate) => { const option = text("option", rate + "×"); option.value = String(rate); option.selected = rate === pace; speed.append(option); });
  const full = action("⛶", "icon", () => present(entry));
  full.setAttribute("aria-label", "Full screen");
  full.title = "Full screen (P)";
  const gear = action("⚙", "icon", () => showSettings(settings.hidden));
  gear.setAttribute("aria-label", "Settings");
  gear.setAttribute("aria-expanded", "false");
  gear.title = "Settings";
  const settings = box("settings");
  settings.hidden = true;
  settings.setAttribute("role", "group");
  settings.setAttribute("aria-label", "Settings");
  controls.append(play, back, onward, time, box("gap"), speed, full, gear, settings);
  player.append(whose, screen, caption, track, controls);
  const also = box("also");
  const left = box("left", player, also);

  // ---- Settings: everything that isn't needed at a glance ----
  function showSettings(on) {
    settings.hidden = !on;
    gear.setAttribute("aria-expanded", String(on));
    // Where there is little room above the controls, as on a phone, it scrolls inside rather than out of the window.
    settings.style.maxHeight = Math.max(180, Math.min(window.innerHeight * 0.7, controls.getBoundingClientRect().top - (presenting() ? 0 : bar.offsetHeight) - 14)) + "px";
    if (on) settings.querySelector("button").focus({ preventScroll: true });
  }
  settings.addEventListener("keydown", (key) => { if (key.key === "Escape") { key.stopPropagation(); showSettings(false); gear.focus({ preventScroll: true }); } });
  document.addEventListener("pointerdown", (click) => { if (!settings.hidden && !settings.contains(click.target) && click.target !== gear) showSettings(false); });
  const switches = [];
  function toggle(label, value, flip) {
    const button = action(label, "switch", () => { flip(); players.forEach((each) => each.refresh()); });
    button.setAttribute("role", "switch");
    switches.push(() => button.setAttribute("aria-checked", String(value())));
    return button;
  }
  function grouped(title, ...inside) { return box("setting", text("h4", title), box("choices", ...inside)); }
  settings.append(
    toggle("Hold on each check to read it", () => options.hold, () => { options.hold = !options.hold; remember("hold", options.hold); }),
    ...(holds.some((hold) => hold.touch !== undefined) ? [toggle("Point at each click", () => options.clicks, () => { options.clicks = !options.clicks; remember("clicks", options.clicks); })] : []),
    toggle("Say the step and check under the video", () => options.caption, () => { options.caption = !options.caption; remember("overlay", options.caption); }),
    toggle("Show the page as HTML when stopped on it", () => options.html, () => { options.html = !options.html; remember("html", options.html); peek = false; }),
    grouped("On the timeline", ...[["Overview", "overview"], ["Checks", "check"], ["Snapshots", "snapshot"], ["Steps", "step"], ["Hints", "hint"]].map(([label, kind]) => toggle(label, () => kinds[kind], () => { kinds[kind] = !kinds[kind]; remember("mark-" + kind, kinds[kind]); }))),
    ...(hasSeverity ? [grouped("Checks to show and hold on", ...severities.map((level) => toggle(level[0].toUpperCase() + level.slice(1), () => chosen.has(level), () => { if (chosen.has(level)) chosen.delete(level); else chosen.add(level); remember("sev-" + level, chosen.has(level)); })))] : []),
    grouped("One frame", action("‹ Back", "", () => nudge(-1)), action("Forward ›", "", () => nudge(1))),
    grouped("This moment", action(linkable() ? "Copy a link" : "Copy where it is", "", () => { showSettings(false); copyMoment(entry); })),
    action("All keys (?)", "", () => { showSettings(false); showKeys(); }),
  );

  // ---- The steps beside it ----
  const side = box("side");
  const noted = flow.trail.filter((row) => row.source === "test").length;
  const lane = (flow.trailFailed ? "the server could not be read" : !flow.trailRead ? "" : flow.trailStandIn ? many(flow.trail.length - noted, "made-up server row") + " (stand-in)" : "the server did " + many(flow.trail.length - noted, "thing")) + (noted ? " · the test noted " + noted : "");
  const untagged = flow.untagged || [];
  const heading = text("span", "Steps" + (lane ? " · " + lane.replace(/^ · /, "") : "") + (untagged.length ? " · some requests not tagged" : ""));
  if (flow.trailFailed) heading.title = flow.trailFailed;
  else if (untagged.length) heading.title = "Server work for these is matched by time only: " + untagged.join("; ");
  const foldAll = action("Fold all", "", () => {
    const close = shut.size < steps.length;
    steps.forEach((step, at) => (close ? shut.add(at) : shut.delete(at)));
    foldAll.textContent = close ? "Open all" : "Fold all";
    draw();
  });
  const list = box("list");
  const unseen = box("unseen");
  side.append(box("bar", heading, foldAll), unseen, list);
  /** A check that a setting leaves out is not gone without a word. */
  function sayUnseen() {
    const count = checksOf(flow).filter((event) => !held(event)).length;
    unseen.hidden = count === 0;
    unseen.replaceChildren(text("span", many(count, "check") + " hidden by your settings"), action("Show", "", () => { severities.forEach((level) => { chosen.add(level); remember("sev-" + level, true); }); players.forEach((each) => each.refresh()); }));
  }
  const shut = new Set();
  const opened = new Set();
  const rows = [];

  const failedRow = (row) => /^(refused|failed|error)$/.test(row.outcome || "");
  function serverRow(row) {
    const bad = failedRow(row);
    const details = document.createElement("details");
    details.className = "r" + (bad ? " bad" : "");
    const line = document.createElement("summary");
    line.append(text("span", bad ? "✕" : "", bad ? "sign bad" : "d " + (row.source === "test" ? "test" : row.effect || "read")), text("span", row.name + (bad ? " · " + row.outcome : ""), "name"), text("span", row.milliseconds === undefined ? "" : row.milliseconds + " ms", "ms"));
    const more = box("more-row");
    [row.standIn && "made up by the flow in place of the app", row.effect, row.outcome, row.actor && "by " + row.actor, ...Object.entries(row.detail || {}).map(([key, value]) => key + " " + value)]
      .filter(Boolean).forEach((each) => more.append(text("span", each)));
    details.append(line, more);
    return details;
  }
  function foldedRows(key, title, inside, className) {
    const details = folded(title, ...inside);
    details.className = "fold " + (className || "");
    details.open = opened.has(key);
    details.addEventListener("toggle", () => { if (details.open) opened.add(key); else opened.delete(key); });
    return details;
  }
  /** One thing the test said, as a button that goes to its moment, and one that copies where it is. */
  function saidRow(event) {
    const retried = isRetried(flow, event);
    const row = box("ev" + (event.kind === "fail" && !retried ? " fail" : ""));
    const go = action("", "go", () => { toEvent(event); toFilm(); });
    const what = text("span", event.text + " ", "what");
    go.append(retried ? signed("·", "none", "Did not hold yet") : isCheck(event) ? sign(event) : text("span", event.kind === "snapshot" ? "▣" : "·", "sign none"), what);
    if (hasSeverity && isCheck(event) && !event.outside && !retried) what.append(text("span", severityOf(event), "sevtag " + severityOf(event)));
    if (event.why && !event.outside) go.append(text("span", event.why.sentence, "why"));
    if ((event.tested || []).length) go.append(text("span", "Tested: " + event.tested.join("; ") + (event.notFilmed ? ". It looked at a page the flow opened by itself, which was not filmed. Open it with actors.open(…) and it will be" : event.valuesOnly ? ". Values only, no page was looked at" : ""), "tested"));
    const label = labelOf(flow, event.page);
    if (label && isCheck(event) && !event.valuesOnly && !event.notFilmed) what.append(text("span", [label, ...(event.also || []).map((other) => labelOf(flow, other.page))].join(" and "), "pg"));
    if (event.before) what.append(text("span", "before the recording", "pg"));
    if (event.html) what.append(text("span", "HTML", "pg"));
    else if (event.missing) { const none = text("span", event.missing.join() === "a picture of this moment" ? "No picture" : "HTML not kept", "pg"); none.title = event.missing.join("; "); what.append(none); }
    row.append(go, copyButton(event));
    rows.push({ row, at: timeOf(event) });
    return row;
  }
  function copyButton(event) {
    const copy = action("⧉", "copy", () => copyMoment(entry, event));
    copy.title = linkable() ? "Copy a link to this" : "Copy where this is";
    copy.setAttribute("aria-label", copy.title);
    copy.tabIndex = -1;
    return copy;
  }
  function draw() {
    sayUnseen();
    list.replaceChildren();
    rows.length = 0;
    steps.forEach((step, at) => {
      if (group && group !== true && step.title && step.number === flow.scenario.forksAt) {
        const others = group.entries.filter((other) => other !== entry);
        const fork = box("fork", text("p", "From here the variations differ"));
        const picks = box("choices");
        others.forEach((other) => { const pick = action("", "", () => group.pick(other)); pick.append(resultSign(other.flow), " " + other.name); picks.append(pick); });
        fork.append(picks);
        list.append(fork);
      }
      const holder = box("step" + (shut.has(at) ? " closed" : ""));
      const own = flow.trail.filter((row) => row.step === step.number);
      // Matched by nothing but the clock: another proof may have caused them.
      const loose = own.filter((row) => row.matched === "time");
      const mine = own.filter((row) => !loose.includes(row));
      const failing = mine.filter((row) => row.source !== "test" && failedRow(row)).length;
      const head = box("head");
      const chevron = action("▾", "chev", () => { if (shut.has(at)) shut.delete(at); else shut.add(at); draw(); });
      chevron.setAttribute("aria-expanded", String(!shut.has(at)));
      chevron.setAttribute("aria-label", (step.title ? step.title.text : "Before the first step") + ", details");
      const start = step.title ? timeOf(step.title) : 0;
      const go = action("", "go", () => { if (step.title) toEvent(step.title); else seekTo(0.001); toFilm(); });
      go.append(text("span", step.title ? step.number + 1 + ". " + step.title.text : "Before the first step", "what"), text("span", clock(start), "t"));
      if (mine.length) go.append(text("span", failing ? many(mine.length, "row") + ", " + failing + " refused or failed" : many(mine.length, "row"), "n"));
      head.append(chevron, go);
      if (step.title) head.append(copyButton(step.title));
      const body = box("body");
      step.events.forEach(({ event }) => { if (event.kind !== "step" && counts(event)) body.append(saidRow(event)); });
      const before = step.events.map(({ event }) => event).filter((event) => isRetried(flow, event));
      if (before.length) body.append(foldedRows("before-" + at, many(before.length, "earlier try", "earlier tries") + " of a check that then held", before.map(saidRow)));
      // Reads say little, so they are folded away, but never one that failed.
      const reads = mine.filter((row) => (!row.effect || row.effect === "read") && !failedRow(row));
      const rest = mine.filter((row) => !reads.includes(row));
      const kids = new Set(rest.filter((row) => row.effect === "system" && row.requestId && rest.some((other) => other !== row && other.effect !== "system" && other.requestId === row.requestId)));
      rest.filter((row) => !kids.has(row)).forEach((row) => {
        body.append(serverRow(row));
        rest.filter((kid) => kids.has(kid) && kid.requestId === row.requestId).forEach((kid) => body.append(box("kid", serverRow(kid))));
      });
      if (reads.length) body.append(foldedRows("reads-" + at, many(reads.length, "read") + " · " + [...new Set(reads.map((row) => row.name))].join(", "), reads.map(serverRow)));
      if (loose.length) body.append(foldedRows("loose-" + at, loose.length + (loose.length === 1 ? " row that" : " rows that") + " may belong to another proof (matched by time only)", loose.map(serverRow), "apart"));
      holder.append(head, body);
      step.box = holder;
      list.append(holder);
    });
    last = -2;
    paint();
  }

  // ---- The page as HTML ----
  // A capture is a still. New ones carry this themselves; ones made by older versions don't.
  const still = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; font-src data:; style-src \'unsafe-inline\'; form-action \'none\'; base-uri \'none\'">';
  const stillStyle = "<style>html{background:#fff}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}[data-proof-photo]{outline:2px dashed #d6127e;outline-offset:-2px}[data-proof-focus]{outline:2px solid #4c9ffe!important;outline-offset:1px}</style>";
  const stilled = (html, more) => html.replace(/<head([^>]*)>/i, (head) => head + still + (more || ""));
  let viewport = null;
  function fitPage() {
    if (page.hidden || !pageFile) return;
    const [width, height] = viewport || [reel.videoWidth || 1280, reel.videoHeight || 720];
    page.style.width = width + "px";
    page.style.height = height + "px";
    const scale = Math.min(screen.clientWidth / width, screen.clientHeight / height);
    page.style.transform = "scale(" + scale + ")";
    page.style.left = (screen.clientWidth - width * scale) / 2 + "px";
    page.style.top = (screen.clientHeight - height * scale) / 2 + "px";
  }
  // Safari's engine runs no listener in a page without scripts, not even this one's. The keys would end there.
  let heard = false;
  window.addEventListener("blur", () => setTimeout(() => { if (!heard && document.activeElement === page) { page.blur(); window.focus(); } }));
  page.addEventListener("load", () => {
    const inside = page.contentDocument;
    if (!inside) return;
    heard = false;
    inside.addEventListener("proof-heard", () => { heard = true; });
    inside.dispatchEvent(new Event("proof-heard"));
    inside.querySelectorAll("[data-proof-scroll]").forEach((each) => {
      const [x, y] = each.getAttribute("data-proof-scroll").split(",").map(Number);
      if (each === inside.documentElement) page.contentWindow.scrollTo(x, y); else { each.scrollLeft = x; each.scrollTop = y; }
    });
    // Keys pressed inside the page belong to the player too, so arrows keep working after a click or scroll in it.
    inside.addEventListener("keydown", (key) => {
      const forwarded = new KeyboardEvent("keydown", { key: key.key, shiftKey: key.shiftKey, bubbles: true, cancelable: true });
      player.dispatchEvent(forwarded);
      if (forwarded.defaultPrevented) key.preventDefault();
    });
    for (const kind of ["click", "auxclick", "submit"]) inside.addEventListener(kind, (event) => { if (kind === "submit" || (event.target.closest && event.target.closest("a, area, button, input"))) event.preventDefault(); }, true);
  });
  function showPage(event) {
    const on = event !== null && !peek;
    screen.classList.toggle("html", on);
    page.hidden = !on;
    pagebar.hidden = event === null;
    pageOpen.hidden = pageLabel.hidden = !on;
    pageVideo.textContent = peek ? "Show the page as HTML" : "Show the video";
    if (!on) return;
    if (pageFile !== event.html) {
      const file = (pageFile = event.html);
      savedPage(file).then((html) => {
        if (pageFile !== file) return;
        const found = /data-proof-viewport="(\d+)x(\d+)"/.exec(html || "");
        viewport = found ? [Number(found[1]), Number(found[2])] : null;
        if (html !== undefined) { page.removeAttribute("src"); page.srcdoc = stilled(html, stillStyle); }
        else { page.removeAttribute("srcdoc"); page.src = file; }
        fitPage();
      });
    }
    const missing = event.missing || [];
    pageLabel.textContent = "This is the page as HTML" + (missing.length ? ", " + many(missing.length, "part") + " not kept" : "");
    pageLabel.title = missing.length ? "Not kept: " + missing.join("; ") : "";
    fitPage();
  }

  // ---- What is on screen now ----
  let last = -2, alsoOf = null;
  /** The last thing said by now, of the kinds asked for. */
  const latest = (now, of) => { let found = null; flow.events.forEach((event, index) => { if (times[index] <= now + 1e-6 && of(event)) found = event; }); return found; };
  function paint() {
    const now = deck.time;
    let at = -1;
    steps.forEach((step, index) => { if ((step.title ? timeOf(step.title) : 0) <= now + 1e-6) at = index; });
    // A proof opens on its card, and so does going back to its start.
    const opening = deck.paused && now < frame && !peek && (!picked || picked === intro);
    steps.forEach((step, index) => {
      step.box.classList.toggle("now", index === at && !opening);
      if (index === at && !opening) step.box.setAttribute("aria-current", "step"); else step.box.removeAttribute("aria-current");
      step.box.classList.toggle("fail", step.events.some(({ event }) => event.kind === "fail" && !isRetried(flow, event)));
    });
    rows.forEach(({ row, at: from }) => row.classList.toggle("on", !opening && from <= now + 1e-6));
    scrub.value = String(now);
    scrub.setAttribute("aria-valuetext", clock(now) + " of " + clock(deck.length));
    fillSegments();
    time.textContent = clock(now) + " / " + clock(deck.length);
    total.textContent = clock(deck.length);
    card.hidden = !opening;
    whose.classList.toggle("later", opening);
    screen.classList.toggle("opening", opening);
    const step = at < 0 ? null : steps[at];
    const said = latest(now, (event) => event.kind !== "step" && event.kind !== "hint" && counts(event));
    const inStep = said && step && step.events.some(({ event }) => event === said) ? said : null;
    const hint = latest(now, (event) => event.kind === "hint" || event.kind === "step");
    caption.hidden = !options.caption;
    captionStep.textContent = opening ? many(steps.filter((each) => each.title).length, "step") + ", " + many(checksOf(flow).length, "check") : !step ? "" : (step.title ? "Step " + (step.number + 1) + " of " + (steps[steps.length - 1].number + 1) + ". " + step.title.text : "Before the first step");
    const ended = deck.ended;
    captionSaid.className = "said-now" + (inStep ? " " + inStep.kind : "") + (deck.holding ? " held" : "");
    if (opening) captionSaid.textContent = filmed ? "Press Play, or pick a check to go straight to it." : "";
    else if (ended) captionSaid.replaceChildren(text("span", came(flow).sign, "sign " + came(flow).tone), text("span", " " + came(flow).label + (checksOf(flow).length ? ". " + checksOf(flow).filter((event) => event.kind === "check").length + " of " + many(checksOf(flow).length, "check") + " held." : ".")));
    else if (inStep) {
      if (captionSaid.of !== inStep) captionSaid.replaceChildren(isCheck(inStep) ? sign(inStep) : "", text("span", (isCheck(inStep) ? " " : "Snapshot: ") + inStep.text + (inStep.why && !inStep.outside ? ". " + inStep.why.sentence : "") + (inStep.notFilmed ? " (it looked at a page that was not filmed)" : inStep.valuesOnly && reel.clips.length ? " (compares values, so the page used last is shown)" : "")));
    } else captionSaid.textContent = hint && hint.kind === "hint" ? hint.text : "";
    captionSaid.of = opening || ended ? null : inStep;
    captionEnd.hidden = !(ended && after(entry));
    if (ended && captionEnd.of !== true) { const next = after(entry); captionEnd.replaceChildren(...(next ? [action("Next: " + next.name + " ›", "", next.go)] : [])); }
    captionEnd.of = ended;
    const stopped = !opening && deck.paused && picked && Math.abs(momentOf(picked) - now) < 0.05 ? picked : null;
    // Nothing is in the way of a check that is being read.
    reel.pointAt(holds, opening ? null : now, calm(), options.clicks && !stopped && !(deck.holding && deck.holding.event !== undefined));
    // The other pages this check looked at, as they were at that moment.
    const others = stopped && stopped.also ? stopped : null;
    if (alsoOf !== others) {
      alsoOf = others;
      also.replaceChildren(...(others ? others.also : []).filter((other) => other.shot).map((other) => {
        const figure = document.createElement("figure");
        figure.append(text("figcaption", "Also looked at: " + (labelOf(flow, other.page) || "another page")), picture(other.shot, "", figure));
        return figure;
      }));
    }
    // The page replaces the video only when stopped on its moment, never while playing or paused somewhere after it.
    const nearest = stopped && stopped.html ? stopped : deck.paused && !opening ? latest(now, (event) => event.html) : null;
    showPage(!opening && deck.paused && options.html && nearest && nearest.html && now - momentOf(nearest) < 1.5 * frame ? nearest : null);
    standing = opening ? intro : stopped;
    showStanding();
    if (at !== last && at >= 0) {
      last = at;
      const holder = steps[at].box;
      if (list.scrollHeight > list.clientHeight + 4) list.scrollTo({ top: holder.offsetTop - list.offsetTop - Math.max(0, (list.clientHeight - holder.clientHeight) / 2), behavior: calm() ? "auto" : "smooth" });
    }
  }

  // ---- The timeline's marks ----
  let markNodes = [], standing = null;
  /** The mark that is stopped on. */
  const showStanding = () => markNodes.forEach(({ node: mark, event }) => mark.classList.toggle("picked", event === standing));
  const shown = () => (kinds.overview ? [intro] : []).concat(flow.events.filter((event) => kinds[event.kind] && counts(event)));
  function showTip(event) {
    const width = markBox.clientWidth || 1;
    const x = (momentOf(event) / deck.length) * width;
    const near = event === intro ? [intro] : shown().filter((other) => other !== intro && Math.abs((momentOf(other) / deck.length) * width - x) < 8);
    tip.replaceChildren(...near.map((other) => box("line", isCheck(other) ? sign(other) : "", text("span", saidBy[other.kind], "kind"), text("span", clock(momentOf(other)), "when"), text("p", other.text))));
    if (near.some((other) => other.html)) tip.append(text("p", "Stop here to see the page as HTML", "mute"));
    if (event.shot) tip.append(picture(event.shot));
    else if ((event.missing || []).length) tip.append(text("p", "Not kept: " + event.missing.join("; "), "mute"));
    tip.hidden = false;
    tip.style.left = Math.min(width - tip.offsetWidth / 2, Math.max(tip.offsetWidth / 2, x)) + "px";
  }
  const fillSegments = () => [...segments.children].forEach((segment) => { segment.firstChild.style.width = Math.max(0, Math.min(1, (deck.time - segment.from) / (segment.to - segment.from))) * 100 + "%"; });
  function layMarks() {
    const width = markBox.clientWidth || 800;
    const all = shown();
    const spots = all.filter(isCheck).map((event) => (momentOf(event) / deck.length) * width);
    // With room a mark carries its sign. Close together they are bars, and only a failure keeps its sign.
    track.classList.toggle("dense", spots.some((spot, index) => index > 0 && spot - spots[index - 1] < 17));
    markNodes = all.map((event) => {
      const mark = action(isCheck(event) ? signOf(event) : "", "mk " + event.kind + (isCheck(event) ? " sev-" + severityOf(event) : ""), () => { tip.hidden = true; toEvent(event); });
      mark.style.left = (momentOf(event) / deck.length) * 100 + "%";
      mark.setAttribute("aria-label", saidBy[event.kind] + " at " + clock(momentOf(event)) + (event === intro ? "" : ": " + event.text));
      mark.addEventListener("pointerenter", (pointer) => { if (pointer.pointerType === "mouse") showTip(event); });
      mark.addEventListener("focus", () => { if (mark.matches(":focus-visible")) showTip(event); });
      mark.addEventListener("pointerleave", () => { tip.hidden = true; });
      mark.addEventListener("blur", () => { tip.hidden = true; });
      return { node: mark, event };
    });
    // The marks are laid again when a recording's length arrives: the one with the focus keeps it.
    const held = [...markBox.children].indexOf(document.activeElement);
    markBox.replaceChildren(...markNodes.map((each) => each.node));
    if (held >= 0 && markNodes[held]) markNodes[held].node.focus({ preventScroll: true });
    showStanding();
    segments.replaceChildren(...steps.map((step, index) => {
      const from = index === 0 ? 0 : timeOf(step.title);
      const to = steps[index + 1] ? timeOf(steps[index + 1].title) : deck.length;
      const segment = box("segment", document.createElement("i"));
      segment.from = from;
      segment.to = Math.max(to, from + 0.001);
      segment.style.left = (from / deck.length) * 100 + "%";
      segment.style.width = ((segment.to - from) / deck.length) * 100 + "%";
      return segment;
    }));
    scrub.max = String(deck.length);
    fillSegments();
  }

  // ---- Moving about ----
  function seekTo(at, event) {
    deck.pause();
    picked = event || null;
    peek = false;
    deck.time = at;
    paint();
  }
  /** Stopped on something said, with the page as it was then. */
  function toEvent(event) { load(); seekTo(event === intro ? 0 : momentOf(event) + 1e-6, event); }
  /** Stopped at a moment of the recording: on what was said then, if anything was. */
  function toMoment(film) {
    const event = flow.events.find((each) => each.at === film && isCheck(each)) || flow.events.find((each) => each.at === film);
    if (event) toEvent(event); else { load(); seekTo(deck.seen(film) + 1e-6); }
  }
  function toFailure() {
    const failure = flow.events.find((event) => event.kind === "fail" && event.at === flow.failedAt) || flow.events.filter((event) => event.kind === "fail").pop();
    if (failure) toEvent(failure); else if (flow.failedAt !== undefined) toMoment(flow.failedAt);
  }
  /** Where the steps stand below the recording, it comes into view. */
  function toFilm() { if (narrow.matches && player.getBoundingClientRect().top < 0) player.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" }); }
  function hop(direction) {
    const now = deck.time;
    // From a check that is stopped on, its neighbour. From anywhere else, the nearest one that way.
    const all = shown();
    const at = picked && Math.abs(momentOf(picked) - now) < 0.05 ? all.indexOf(picked) : -1;
    const found = at >= 0 ? all[at + direction] : direction > 0 ? all.find((event) => momentOf(event) > now + 0.001) : all.filter((event) => momentOf(event) < now - 0.05).pop();
    if (found) toEvent(found);
  }
  function nudge(direction) {
    load();
    const filmAt = Math.floor(deck.film(deck.time) / frame + 1e-6) * frame + direction * frame;
    seekTo(Math.max(0, deck.seen(Math.max(0, filmAt)) + 0.001));
  }
  function begin() { load(); picked = null; peek = false; deck.play(); }
  function playPause() { if (deck.paused) begin(); else deck.pause(); }
  /** The recording is read out of this file only when someone comes to watch it. */
  function load() {
    if (open) return;
    open = true;
    reel.open();
    if (filmed) setTimeout(() => { loading.hidden = reel.ready; }, 300);
  }
  reel.addEventListener("click", playPause);
  page.addEventListener("click", playPause);
  speed.addEventListener("change", () => {
    pace = Number(speed.value);
    players.forEach((each) => each.keepPace());
    if (byPointer) speed.blur();
  });
  // A recording that is dragged while it plays goes on from where it is let go.
  let goesOn = false;
  scrub.addEventListener("pointerdown", () => { goesOn = !deck.paused; });
  scrub.addEventListener("input", () => { load(); seekTo(Number(scrub.value)); });
  scrub.addEventListener("change", () => { if (goesOn) { goesOn = false; begin(); } });
  player.addEventListener("keydown", (key) => {
    // The slider moves by its own small amounts otherwise, and a button's own Space presses it.
    if (key.target === scrub && /^Arrow(Left|Right)$/.test(key.key)) key.preventDefault();
  });
  function sayPlaying() {
    play.textContent = deck.paused ? "▶" : "❚❚";
    play.setAttribute("aria-label", deck.paused ? "Play" : "Pause");
    play.title = (deck.paused ? "Play" : "Pause") + " (Space)";
    player.classList.toggle("playing", !deck.paused);
  }
  deck.addEventListener("play", () => { sayPlaying(); paint(); });
  deck.addEventListener("pause", () => { sayPlaying(); paint(); });
  deck.addEventListener("ended", paint);
  deck.addEventListener("time", paint);
  reel.addEventListener("seeked", paint);
  reel.addEventListener("durationchange", () => { layMarks(); paint(); });
  // The first recording sets the shape of the screen, so it doesn't jump from page to page.
  let shaped = false;
  function shape(width, height) {
    if (shaped || !width || !height) return;
    shaped = true;
    player.style.setProperty("--ar", String(width / height));
    node.style.setProperty("--ar", String(width / height));
  }
  reel.addEventListener("loadedmetadata", () => { loading.hidden = true; shape(reel.videoWidth, reel.videoHeight); fit(); layMarks(); paint(); });
  const cover = card.querySelector(".still");
  if (cover) cover.addEventListener("load", () => { if (filmed) shape(cover.naturalWidth, cover.naturalHeight); fit(); });
  function fit() {
    // The video takes the room that is left, so it, its caption, the timeline and the controls are seen together.
    const around = player.offsetHeight - screen.offsetHeight;
    const above = screen.getBoundingClientRect().top + window.scrollY;
    node.style.setProperty("--room", Math.max(narrow.matches ? 180 : Math.min(260, window.innerHeight * 0.6), window.innerHeight - above - around + whose.offsetHeight - 10) + "px");
    side.style.height = narrow.matches ? "" : Math.max(320, left.clientHeight) + "px";
    fitPage();
  }
  const sized = new ResizeObserver(() => { fit(); layMarks(); });
  sized.observe(left);
  sized.observe(entry.top);
  const resized = () => { placeWords(); fit(); layMarks(); };
  window.addEventListener("resize", resized);

  node.append(left, side);
  const self = {
    node, deck, player, reel, toEvent, toMoment, toFailure, hop, nudge, playPause, seekTo, fit, load,
    momentOf, stoppedOn: () => (picked && Math.abs(momentOf(picked) - deck.time) < 0.05 ? picked : null),
    entry,
    keepPace: () => { speed.value = String(pace); deck.rate = pace; },
    refresh: () => { switches.forEach((each) => each()); layMarks(); draw(); },
    /** The first time it is seen it is on its card. Later it is where it was left. */
    open: () => { placeWords(); fit(); layMarks(); if (deck.paused) { deck.time = deck.time; reel.again(); } paint(); },
    stop: () => deck.pause(),
    close: () => { deck.pause(); sized.disconnect(); window.removeEventListener("resize", resized); players.delete(self); },
  };
  players.add(self);
  self.keepPace();
  sayPlaying();
  switches.forEach((each) => each());
  layMarks();
  draw();
  placeWords();
  return self;
}
function paramsText(scenario) {
  return paramsOf(Object.entries((scenario && scenario.params) || {}));
}
/** A value with spaces in it is quoted: they may be the whole point. */
function paramsOf(all) {
  return all.map(([key, value]) => key + " " + (/^$|\s/.test(value) ? JSON.stringify(value) : value)).join(" · ");
}
`;
