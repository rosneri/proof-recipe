/**
 * The page around the proofs: the bar, the list of all of them, moving between them, one at a time
 * or all on one page, full screen, keys and links. Plain JavaScript, run by the page.
 */
export const shellSource: string = String.raw`
/** Each proof's earlier tries, by their place in the run. They come right after it. */
const earlier = new Map();
/** Where the recording of the version before is, of a proof that has one. */
const befores = new Map();
/** What the page shows, in order: a proof, or a claim with its variations. */
const items = [];
{
  let latest = null;
  const claims = new Map();
  run.flows.forEach((flow, number) => {
    if (flow.before && latest) { befores.set(latest, number); return; }
    if (flow.triedAgain && latest) { earlier.set(latest, [...(earlier.get(latest) || []), number]); return; }
    latest = flow;
    if (!flow.scenario) { items.push({ flow, number, name: flow.title }); return; }
    const key = [flow.flow, flow.project, flow.scenario.group].join("\u0000");
    let claim = claims.get(key);
    if (!claim) { claim = { name: flow.scenario.group, entries: [] }; claims.set(key, claim); items.push(claim); }
    claim.entries.push({ flow, number, name: variationName(flow.scenario), group: claim });
  });
}
const flowsOf = (item) => (item.entries ? item.entries.map((entry) => entry.flow) : [item.flow]);
const entriesOf = (item) => item.entries || [item];
/** The proof of an item that is on screen, or undefined while its variations are compared. */
const entryOf = (item) => (item.entries ? (item.now && !item.now.compare ? item.now : undefined) : item);

// ---- Names in links, from titles, so they still fit after the proof is recorded again ----
const slug = (name) => name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "proof";
{
  const used = new Set();
  const free = (name) => { let one = name; for (let n = 2; used.has(one); n += 1) one = name + "-" + n; used.add(one); return one; };
  items.forEach((item) => { item.slug = free(slug(item.name)); if (item.entries) item.entries.forEach((entry) => { entry.slug = free(item.slug + "/" + slug(entry.name)); }); });
}

const main = document.getElementById("flows");
main.replaceChildren();
/** Whether an item is why the run is not proved. */
const troubled = (item) => flowsOf(item).some((flow) => came(flow).fails);
/** What is not proved comes first, and then what was recorded last. */
const isNew = (item) => flowsOf(item).some((flow) => !told.get(flow).kept);
let at = [(item) => troubled(item) && isNew(item), troubled, isNew].map((each) => items.findIndex(each)).find((index) => index >= 0) || 0;
let focus = items.length > 0 && remembered("focus", true);
const focused = () => focus;

// ---- The bar ----
const bar = document.getElementById("topbar");
const listButton = action("", "all", () => showList());
const goBack = action("‹", "turn", () => showItem(at - 1));
goBack.append(text("span", " Previous", "long"));
goBack.title = "Previous proof (↑)";
const place = text("span", "", "place");
const goOn = action("", "turn", () => showItem(at + 1));
goOn.append(text("span", "Next ", "long"), "›");
goBack.setAttribute("aria-label", "Previous proof");
goOn.setAttribute("aria-label", "Next proof");
goOn.title = "Next proof (↓)";
const spread = action("", "spread", () => setFocus(!focus));
spread.id = "spread";
const help = action("?", "icon", () => showKeys());
help.title = "All keys (?)";
help.setAttribute("aria-label", "All keys");
listButton.append(text("span", "☰", "burger"), text("span", items.length === 1 ? "This proof" : "All proofs", "long"), text("b", about.headline, "long " + about.tone), text("b", about.short, "brief " + about.tone));
listButton.setAttribute("aria-haspopup", "dialog");
listButton.title = about.headline;
bar.append(listButton, box("gap"), goBack, place, goOn, spread, help);
if (items.length < 2) [goBack, place, goOn].forEach((each) => { each.hidden = true; });
bar.hidden = false;

// ---- The list of all proofs ----
function rowOf(item, index, chosen, here) {
  const row = document.createElement("li");
  const link = (entry, sub) => {
    const button = action("", (sub ? "sub " : "") + "to", () => { chosen(); showItem(index, entry); });
    const flows = sub ? [entry.flow] : flowsOf(item);
    const flow = flows[0];
    button.append(sub || !item.entries ? resultSign(flow) : text("span", { bad: "✕", good: "✓", none: "–" }[toneOf(flows)], "sign " + toneOf(flows)));
    const checks = checksOf(flow).length;
    button.append(text("span", sub ? entry.name : item.name, "name"), text("span", item.entries && !sub ? provedOf(flows) + " of " + flows.length + " proved" : (came(flow).tone === "good" ? (checks ? many(checks, "check") : "") : came(flow).label) + (told.get(flow).kept ? " · earlier run" : ""), "mute"));
    if ((sub || !item.entries) && came(flow).tone !== "good" && flow.error) button.append(text("span", flow.error, "why"));
    if (here && index === at && (!sub || entry === item.now)) button.setAttribute("aria-current", "true");
    return button;
  };
  row.append(link(undefined, false));
  if (item.entries) { const inner = document.createElement("ul"); item.entries.forEach((entry) => { const each = document.createElement("li"); each.append(link(entry, true)); inner.append(each); }); row.append(inner); }
  return row;
}
/** What is not proved comes first. */
function listOf(chosen, here) {
  const holder = box("proofs");
  const parts = [["Not proved", troubled], ["Skipped, or known to fail", (item) => !troubled(item) && toneOf(flowsOf(item)) === "none"], ["Proved", (item) => !troubled(item) && toneOf(flowsOf(item)) === "good"]].map(([title, belongs]) => [title, items.map((item, index) => ({ item, index })).filter(({ item }) => belongs(item))]).filter(([, all]) => all.length);
  parts.forEach(([title, all]) => {
    const list = document.createElement("ul");
    list.append(...all.map(({ item, index }) => rowOf(item, index, chosen, here)));
    if (parts.length > 1) holder.append(text("h3", title + " · " + all.reduce((sum, { item }) => sum + entriesOf(item).length, 0)));
    holder.append(list);
  });
  return holder;
}
function dialogOf(title, ...inside) {
  const dialog = document.createElement("dialog");
  const close = action("Close", "", () => dialog.close());
  dialog.setAttribute("aria-label", title);
  dialog.append(box("dialog-top", text("h2", title), close), ...inside);
  dialog.addEventListener("click", (click) => { if (click.target === dialog) dialog.close(); });
  dialog.addEventListener("close", () => dialog.remove());
  // Full screen shows only what is inside it, and a dialog on top of everything.
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
function showList() {
  const dialog = dialogOf(about.headline, listOf(() => dialog.close(), true));
  dialog.classList.add("drawer");
  const current = dialog.querySelector("[aria-current]");
  if (current) { current.scrollIntoView({ block: "nearest" }); current.focus(); }
}
const keysOf = () => [
  ["Space", "Play or pause"],
  ["← →", "Previous or next check"],
  ["Shift + ← →", "One frame back or forward"],
  ...(focus ? [["↑ ↓", "Previous or next proof"]] : []),
  ["[ ]", "Previous or next variation"],
  ["F", focus ? "All proofs on one page" : "One proof at a time"],
  ["P", "Full screen, to present it. Esc ends it"],
  ["L", "The list of all proofs"],
  ["C", linkable() ? "Copy a link to this moment" : "Copy where this moment is"],
  ["?", "This list"],
];
function showKeys() {
  const list = document.createElement("dl");
  keysOf().forEach(([keys, does]) => { list.append(text("dt", keys), text("dd", does)); });
  dialogOf("Keys", list);
}

// ---- One proof at a time, or all on one page ----
function build(item) {
  if (item.view) return item.view;
  if (item.entries) { const view = claimView(item); item.view = view; }
  else proofView(item);
  item.shell.replaceChildren(item.view);
  return item.view;
}
/** Does this without the page moving, not even when it is shorter for a moment and the browser goes to its end. */
function still(work) {
  const was = window.scrollY;
  const isPut = meant >= 0 && !strayed();
  work();
  if (focus || !tops || presenting()) return;
  if (isPut) { putOn(meant); holdOn(); return; }
  if (window.scrollY !== was) window.scrollTo({ top: was, behavior: "instant" });
  stayPut();
}
const seen = new IntersectionObserver((all) => all.forEach((each) => { if (each.isIntersecting) { const item = each.target.item; seen.unobserve(each.target); still(() => { build(item); const entry = entryOf(item); if (entry && entry.player) entry.player.open(); }); } }), { rootMargin: "600px" });
items.forEach((item) => {
  item.shell = box("shell");
  item.shell.item = item;
  // Until it is built it is there by name, to be found on the page and to be heard.
  item.shell.append(text("h2", item.name), text("p", came(flowsOf(item).find((flow) => came(flow).tone !== "good") || flowsOf(item)[0]).label, "mute"));
  main.append(item.shell);
});
/** The proof someone is reading on the full page: the last one to begin above the middle of the window. */
function readNow() {
  let found = 0;
  items.forEach((item, index) => { if (item.shell.getBoundingClientRect().top <= window.innerHeight / 2) found = index; });
  return found;
}
// What is being read stays where it is, whatever is built or changes its height above it.
/** Where each proof began when the page was last put right, and the part of a pixel that is still owed. */
let tops = null, owed = 0;
const topOf = (shell) => shell.getBoundingClientRect().top + window.scrollY;
function holdOn() { tops = items.map((item) => topOf(item.shell)); owed = 0; }
/** The proof the page was put on, until someone scrolls. The last ones can't come to the top, and are meant all the same. */
let meant = -1, put = 0, tall = 0;
function putOn(index) {
  items[index].shell.scrollIntoView({ behavior: "instant" });
  meant = index;
  put = window.scrollY;
  tall = document.documentElement.scrollHeight;
}
/** Whether someone scrolled away from where the page was put. One that got shorter moves by itself, to its end. */
function strayed() {
  const all = document.documentElement.scrollHeight;
  return Math.abs(window.scrollY - put) >= 2 && !(all < tall && window.scrollY >= all - window.innerHeight - 2);
}
/** How far into its proof someone has read, for when the window gets another width and everything another height. */
let reading = null, turning = 0;
function noteReading() {
  if (focus || !items[at]) return;
  const place = items[at].shell.getBoundingClientRect();
  reading = { at, above: -place.top, part: -place.top / (place.height || 1), width: window.innerWidth };
}
function readOn() {
  at = reading.at;
  if (meant >= 0) { putOn(meant); return; }
  const { shell } = items[at];
  window.scrollTo({ top: topOf(shell) + (reading.part > 0 ? reading.part * shell.offsetHeight : reading.above), behavior: "instant" });
}
window.addEventListener("resize", () => {
  if (focus || presenting() || !reading || window.innerWidth === reading.width) return;
  clearTimeout(turning);
  readOn();
  turning = setTimeout(() => { readOn(); turning = 0; holdOn(); moved(); noteReading(); }, 500);
});
function stayPut() {
  if (focus || !tops || presenting()) return;
  if (turning) { readOn(); return; }
  if (meant >= 0 && !strayed()) { putOn(meant); holdOn(); return; }
  meant = -1;
  // Someone may have scrolled just now, before the page heard of it: what counts is where they are.
  const was = window.scrollY;
  let read = 0;
  tops.forEach((top, index) => { if (top - was <= window.innerHeight / 2) read = index; });
  const moved = topOf(items[read].shell) - tops[read] + owed;
  if (Math.abs(moved) >= 1) window.scrollBy({ top: moved, behavior: "instant" });
  // A browser scrolls by whole pixels, so what is left over counts the next time.
  const left = moved - (window.scrollY - was);
  holdOn();
  if (Math.abs(left) < 1) owed = left;
}
const heights = new ResizeObserver(stayPut);
items.forEach((item) => heights.observe(item.shell));
window.addEventListener("scroll", () => {
  if (focus || presenting() || !settledIn || turning || (reading && window.innerWidth !== reading.width)) return;
  if (meant >= 0) {
    if (Math.abs(window.scrollY - put) < 2) return;
    if (!strayed()) { putOn(meant); return; }
    meant = -1;
  }
  stayPut();
  const now = readNow();
  if (now !== at) {
    at = now;
    moved();
  }
  noteReading();
}, { passive: true });
function moved() {
  if (presenting()) spotlight();
  const item = items[at];
  if (!item) return;
  // Counted as the headline counts: a claim's variations are proofs of their own.
  const before = items.slice(0, at).reduce((sum, each) => sum + entriesOf(each).length, 0);
  const own = entriesOf(item).length;
  place.textContent = before + 1 + (own > 1 ? "–" + (before + own) : "") + " of " + items.reduce((sum, each) => sum + entriesOf(each).length, 0);
  goBack.disabled = at === 0;
  goOn.disabled = at === items.length - 1;
  const entry = entryOf(item);
  document.title = titleFor(item);
  if (settledIn) try { history.replaceState(null, "", "#" + encodeURI((entry || item).slug)); } catch {}
}
const titleFor = (item) => { const flows = flowsOf(item); const sign = { bad: "✕", good: "✓", none: "–" }[toneOf(flows)]; return items.length === 1 ? about.title : sign + " " + item.name + " · " + about.title.slice(2); };
let settledIn = false;
function showItem(to, entry) {
  // The ends do not wrap: the last proof's next, and the first one's previous, stay put and say so.
  if (to >= items.length) { toast("This is the last proof"); return; }
  if (to < 0) { toast("This is the first proof"); return; }
  const changed = to !== at;
  if (changed) entriesOf(items[at]).forEach((each) => { if (each.player) each.player.stop(); });
  at = to;
  const item = items[at];
  items.forEach((each) => each.shell.classList.toggle("current", each === item));
  still(() => {
    build(item);
    if (entry && item.entries) item.pick(entry);
    const { player } = entryOf(item) || {};
    if (player) player.open();
  });
  const now = entryOf(item);
  moved();
  if (focus) window.scrollTo(0, 0);
  else { putOn(at); holdOn(); noteReading(); }
  if (settledIn && !document.querySelector("dialog[open]")) { const title = item.view.querySelector("h2"); if (title && !presenting()) title.focus({ preventScroll: true }); }
  if (now && now.player) readyUp(now.player);
}
/** Reads the recording once the page has been drawn, so Play answers at once. */
function readyUp(player) { setTimeout(() => { const entry = entryOf(items[at]); if (entry && entry.player === player) player.load(); }, 250); }
function setFocus(on) {
  focus = on && items.length > 0;
  document.body.classList.toggle("focus", focus);
  spread.textContent = focus ? "All on one page" : "One at a time";
  spread.title = (focus ? "All proofs on one page" : "One proof at a time") + " (F)";
  if (settledIn) remember("focus", focus);
  if (!focus) items.forEach((item) => { if (!item.view) seen.observe(item.shell); });
  showItem(at);
  if (!focus) buildOn();
}
/** Builds the others one at a time, whenever the page has nothing else to do, those further down first. */
function buildOn() {
  const item = focus ? undefined : items.find((each, index) => index > at && !each.view) || items.findLast((each) => !each.view);
  if (item) (window.requestIdleCallback || setTimeout)(() => { still(() => { build(item); const entry = entryOf(item); if (entry && entry.player) entry.player.open(); }); buildOn(); });
}
addEventListener("beforeprint", () => { (focus ? [items[at]] : items).forEach((item) => { if (!item) return; build(item); if (item.entries) item.all(); }); });
/** What comes after a proof has played: its claim's next variation, or the next proof. */
function after(entry) {
  if (entry.group && entry.group.entries) {
    const next = entry.group.entries[entry.group.entries.indexOf(entry) + 1];
    if (next) return { name: next.name, go: () => entry.group.pick(next) };
  }
  const index = items.findIndex((item) => entriesOf(item).includes(entry));
  const next = index < 0 ? undefined : items[index + 1];
  return next && { name: next.name, go: () => showItem(index + 1) };
}

// ---- Full screen, for presenting: the recording with its caption, timeline, controls and keys ----
const presenting = () => document.body.classList.contains("present");
let wasFocused = true;
/** The one that fills the screen: an earlier try that was asked for, or whatever the page is on. */
let presented = null;
function spotlight(player) {
  const now = player || (entryOf(items[at]) || {}).player;
  if (presented && presented !== now) { presented.stop(); presented.player.classList.remove("presented"); }
  presented = now || null;
  if (presented) { presented.player.classList.add("presented"); presented.fit(); }
}
function present(entry) {
  if (presenting()) { endPresenting(); return; }
  const index = items.findIndex((item) => entriesOf(item).includes(entry.of || entry));
  wasFocused = focus;
  if (index >= 0) at = index;
  if (!focus) { focus = true; document.body.classList.add("focus"); showItem(at); }
  document.body.classList.add("present");
  spotlight(entry.player);
  // Where a browser has no full screen for a page (an iPhone), filling the window is as close as it gets.
  if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
function endPresenting() {
  document.body.classList.remove("present");
  if (presented) presented.player.classList.remove("presented");
  presented = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (!wasFocused) setFocus(false);
  players.forEach((player) => player.fit());
}
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && presenting()) endPresenting(); });

// ---- Links to a moment ----
/** On a page of its own on the web. Inside another page its address is not this one's to give. */
function linkable() { return /^https?:$/.test(location.protocol) && window.top === window; }
function whereIs(entry, event) {
  const { flow } = entry;
  const all = checksOf(flow);
  if (event && all.includes(event)) return { mark: "check-" + (all.indexOf(event) + 1), words: "check " + (all.indexOf(event) + 1) };
  if (event && event.kind === "step") { const steps = flow.events.filter((each) => each.kind === "step"); return { mark: "step-" + (steps.indexOf(event) + 1), words: "step " + (steps.indexOf(event) + 1) }; }
  return undefined;
}
const titleOf = (entry) => (entry.group && entry.group.name ? entry.group.name + ", " : "") + entry.name;
function copyMoment(entry, event) {
  const stopped = event || entry.player.stoppedOn();
  const named = whereIs(entry, stopped);
  const time = stopped && stopped.kind !== "overview" ? entry.player.momentOf(stopped) : entry.player.deck.time;
  const title = (entry.of ? titleOf(entry.of) + ", " : "") + titleOf(entry);
  if (!linkable()) { copied(title + (named ? ", " + named.words : "") + ", at " + clock(time)); return; }
  copied(location.href.split("#")[0] + "#" + encodeURI(entry.slug) + "@" + (named ? named.mark : Math.round(time * 100) / 100), "Link copied");
}
function copied(value, said) {
  const done = () => toast(said || "Copied: " + value);
  const byHand = () => {
    const field = document.createElement("textarea");
    field.value = value;
    field.className = "offscreen";
    document.body.append(field);
    field.select();
    const ok = document.execCommand("copy");
    field.remove();
    if (ok) done(); else toast(value);
  };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(value).then(done, byHand); else byHand();
}
/** Opens what the address names. An address of another version of this file may name nothing here. */
function follow(hash) {
  let wanted = "";
  try { wanted = decodeURIComponent(hash.replace(/^#/, "")); } catch { return false; }
  if (!wanted) return false;
  const [whole, mark] = wanted.split("@");
  // A variation may be called "Try 2" itself.
  const own = items.some((item) => entriesOf(item).some((each) => each.slug === whole));
  const [, name, ofTry] = own ? [whole, whole] : /^(.*?)(?:\/(?:try-(\d+)|before))?$/.exec(whole);
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const entry = entriesOf(item).find((each) => each.slug === name) || (item.slug === name ? null : undefined);
    if (entry === undefined) continue;
    showItem(index, entry || undefined);
    let now = entryOf(item);
    if (whole === name + "/before" && now && now.beforeOf) now = now.beforeOf();
    if (ofTry && now && now.tryOf) now = now.tryOf(Number(ofTry)) || now;
    if (!mark || !now || !now.player) return true;
    const [, kind, number] = /^(check|step)-(\d+)$/.exec(mark) || [];
    const event = kind && (kind === "check" ? checksOf(now.flow) : now.flow.events.filter((each) => each.kind === "step"))[number - 1];
    if (event) { now.player.toEvent(event); if (now.of) now.view.scrollIntoView(); }
    else if (!kind && Number.isFinite(Number(mark))) { now.player.load(); now.player.seekTo(Number(mark)); }
    else toast("This recording has no " + mark.replace("-", " "));
    return true;
  }
  toast("This file has no proof called " + whole.replaceAll("-", " "), 8000);
  return false;
}
window.addEventListener("hashchange", () => follow(location.hash));

// ---- Keys, wherever the focus is ----
/** The last one that was clicked in: an earlier try stands below its proof. */
let used = null;
/** Gives a player the keys, as a click in it would. */
function handTo(player) { used = player; byPointer = true; }
document.addEventListener("pointerdown", (click) => { used = [...players].find((player) => player.node.contains(click.target)) || null; }, true);
function currentPlayer(target) {
  if (presented) return presented;
  const inside = [...players].find((player) => player.node.contains(target)) || (byPointer && players.has(used) && used.node.offsetParent !== null ? used : null);
  if (inside) return inside;
  const entry = items[at] && entryOf(items[at]);
  // Side by side there is no one recording to play.
  return entry && !entry.comparing ? entry.player : undefined;
}
document.addEventListener("keydown", (key) => {
  // Many keyboards have [ and ] behind Option or AltGr, which counts as Ctrl and Alt.
  const typed = /^[[\]?]$/.test(key.key) && key.altKey === (key.ctrlKey || key.altKey);
  if (key.metaKey || (!typed && (key.altKey || key.ctrlKey)) || document.querySelector("dialog[open]")) return;
  const target = key.target;
  if (/^(SELECT|TEXTAREA)$/.test(target.tagName) || (target.tagName === "INPUT" && target.type !== "range")) return;
  const player = currentPlayer(target);
  const pressable = !byPointer && /^(BUTTON|SUMMARY|A)$/.test(target.tagName);
  const press = key.key.length === 1 ? key.key.toLowerCase() : key.key;
  const act = {
    ArrowLeft: player && (() => (key.shiftKey ? player.nudge(-1) : player.hop(-1))),
    ArrowRight: player && (() => (key.shiftKey ? player.nudge(1) : player.hop(1))),
    " ": !pressable && (() => {
      // The button would be pressed as well when the key comes up.
      if (/^(BUTTON|SUMMARY|A)$/.test(target.tagName)) target.blur();
      if (player) player.playPause(); else toast("Pick a recording to play it");
    }),
    ArrowUp: focus && !key.shiftKey && (() => showItem(at - 1)),
    ArrowDown: focus && !key.shiftKey && (() => showItem(at + 1)),
    f: () => { if (!presenting()) setFocus(!focus); },
    p: () => { if (player) present(player.entry); else toast("Pick a recording to show it in full screen"); },
    l: () => showList(),
    c: () => { if (player) copyMoment(player.entry); else toast("Pick a recording to copy a link to it"); },
    "?": () => showKeys(),
    "[": () => stepVariation(-1),
    "]": () => stepVariation(1),
    Escape: presenting() && (() => endPresenting()),
  }[press];
  if (!act) return;
  key.preventDefault();
  act();
});
function stepVariation(by) {
  const item = items[at];
  if (!item || !item.entries) return;
  const next = item.entries[item.entries.indexOf(item.now) + by];
  if (next) item.pick(next); else toast(by > 0 ? "This is the last variation" : "This is the first variation");
}

// ---- Begin ----
document.getElementById("verdicts").append(items.length > 1 ? listOf(() => {}) : "");
document.body.classList.add("ready");
if (items.length) {
  document.body.classList.toggle("focus", focus);
  // Where the page was is found by its address, not by how far down it was.
  try { history.scrollRestoration = "manual"; } catch {}
  setFocus(focus);
  follow(location.hash);
}
settledIn = true;
`;
