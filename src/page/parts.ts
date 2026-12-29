/**
 * What the player's page is told, and small helpers. The page script runs before the heavy parts of
 * the file (recordings, pictures, saved pages) have been read, so each of those is waited for.
 * Plain JavaScript, run by the page.
 */
export const partsSource: string = String.raw`
const json = (id) => JSON.parse(document.getElementById(id).textContent);
const run = json("run");
const about = json("about");
const told = new Map(run.flows.map((flow, index) => [flow, about.flows[index]]));
const came = (flow) => told.get(flow).said;

/**
 * A heavy part of this file. It is whole once something follows it, or the file has been read to its end. Some
 * viewers don't read a file as a browser does: they put it into a page piece by piece, and this script runs before
 * the pieces after it are there, in a page that says it is loaded. So a part that isn't there is waited for a while.
 */
function part(kind, name) {
  const find = () => document.querySelector('script[data-' + kind + '="' + CSS.escape(String(name)) + '"]');
  const whole = (node) => node && (node.nextElementSibling || document.readyState !== "loading");
  return new Promise((done) => {
    let waits = 50;
    (function look() {
      const node = find();
      if (whole(node)) done(node.textContent);
      else if (document.readyState !== "loading" && (waits -= 1) < 0) done(undefined);
      else setTimeout(look, 60);
    })();
  });
}
/** A picture's address: from inside this file or, when it isn't here, from the folder beside it. */
function pictureOf(file) {
  const at = about.pictures[file];
  return at === undefined ? Promise.resolve(file) : part("stored", at).then((data) => data || file);
}
/** Without its picture it says so, or 'gone' goes: an element, or true for the picture itself. */
function picture(file, alt, gone) {
  const image = document.createElement("img");
  image.alt = alt || "";
  image.addEventListener("error", () => { if (gone) (gone === true ? image : gone).remove(); else image.replaceWith(text("span", "The picture is not in this file", "mute")); });
  pictureOf(file).then((address) => { image.src = address; });
  return image;
}
const films = new Map();
/** The bytes of a recording inside this file, or undefined. */
function filmBytes(file) {
  if (!about.media.includes(file)) return Promise.resolve(undefined);
  return part("film", file).then((data) => {
    if (!data) return undefined;
    const letters = atob(data);
    const bytes = new Uint8Array(letters.length);
    for (let at = 0; at < letters.length; at += 1) bytes[at] = letters.charCodeAt(at);
    return bytes;
  });
}
function film(file) {
  if (!about.media.includes(file)) return file;
  if (!films.has(file)) films.set(file, filmBytes(file).then((bytes) => (bytes ? URL.createObjectURL(new Blob([bytes], { type: "video/webm" })) : file)));
  return films.get(file);
}
const savedPages = new Map();
/** A page kept as HTML, or undefined when it is beside this file. */
function savedPage(file) {
  if (!about.pages.includes(file)) return Promise.resolve(undefined);
  if (!savedPages.has(file)) savedPages.set(file, part("page", file).then(async (data) => {
    if (!data) return undefined;
    const html = JSON.parse(data);
    const wanted = [...new Set([...html.matchAll(/proof-stored:(\d+);/g)].map((each) => each[1]))];
    const kept = new Map(await Promise.all(wanted.map(async (at) => [at, (await part("stored", at)) || ""])));
    return html.replace(/proof-stored:(\d+);/g, (_, at) => kept.get(at));
  }));
  return savedPages.get(file);
}

function text(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}
function box(className, ...inside) {
  const node = document.createElement("div");
  if (className) node.className = className;
  node.append(...inside);
  return node;
}
function action(label, className, act) {
  const button = text("button", label, className);
  button.type = "button";
  if (act) button.addEventListener("click", act);
  return button;
}
function folded(title, ...inside) {
  const details = document.createElement("details");
  details.append(text("summary", title), ...inside);
  return details;
}
/** "0:42", as every time on this page. */
function clock(seconds) {
  const whole = Math.max(0, Math.floor(seconds + 1e-6));
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}
const many = (count, one, more) => count + " " + (count === 1 ? one : more || one + "s");
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const remembered = (key, fallback) => { try { const value = localStorage.getItem("proof-player." + key); return value === null ? fallback : value === "1"; } catch { return fallback; } };
const remember = (key, value) => { try { localStorage.setItem("proof-player." + key, value ? "1" : "0"); } catch {} };
const isCheck = (event) => event.kind === "check" || event.kind === "fail";
const signOf = (event) => (event.kind === "fail" ? "✕" : "✓");
const saidBy = { overview: "Overview", check: "Held", fail: "Did not hold", snapshot: "Snapshot", step: "Step", hint: "Hint" };
function signed(sign, tone, name) {
  const node = text("span", sign, "sign " + tone);
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", name);
  return node;
}
function sign(event) { return signed(signOf(event), event.kind === "fail" ? "bad" : "good", saidBy[event.kind]); }
/** The sign of what a proof came to, with its name for whoever can't see it. */
const resultSign = (flow) => signed(came(flow).sign, came(flow).tone, came(flow).label);
/** A try that did not hold, of a check that then did. */
const isRetried = (flow, event) => told.get(flow).retried.includes(flow.events.indexOf(event));
const checksOf = (flow) => flow.events.filter((event) => isCheck(event) && !event.outside && !isRetried(flow, event));
/** "24 Dec 2026, 18:28 (3 days ago)" in the viewer's own time. */
function dated(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const days = Math.floor((Date.now() - at.getTime()) / 86400000);
  const ago = days < 0 ? "" : days === 0 ? "" : days === 1 ? " (a day ago)" : days < 60 ? " (" + days + " days ago)" : " (" + Math.round(days / 30.4) + " months ago)";
  return at.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + ago;
}
document.querySelectorAll("time[datetime]").forEach((each) => { each.textContent = dated(each.getAttribute("datetime")); });
/** Whether the last thing done was with a mouse or a finger. A button that was pressed that way does not keep the keys. */
let byPointer = false;
document.addEventListener("pointerdown", () => { byPointer = true; }, true);
document.addEventListener("keydown", (key) => { if (key.key === "Tab") byPointer = false; }, true);
let toastTimer = 0;
function toast(message, long) {
  const node = document.getElementById("toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, long || 2500);
}
`;
