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

/** A heavy part of this file. It is whole once something follows it, or the file has been read to its end. */
function part(kind, name) {
  const find = () => document.querySelector('script[data-' + kind + '="' + CSS.escape(String(name)) + '"]');
  const whole = (node) => node && (node.nextElementSibling || document.readyState !== "loading");
  return new Promise((done) => {
    (function look() {
      const node = find();
      if (whole(node)) done(node.textContent);
      else if (document.readyState !== "loading") done(undefined);
      else setTimeout(look, 60);
    })();
  });
}
/** A picture's address: from inside this file or, when it isn't here, from the folder beside it. */
function pictureOf(file) {
  const at = about.pictures[file];
  return at === undefined ? Promise.resolve(file) : part("stored", at).then((data) => data || file);
}
function picture(file, alt, gone) {
  const image = document.createElement("img");
  image.alt = alt || "";
  image.addEventListener("error", () => { (gone || image).remove(); });
  pictureOf(file).then((address) => { image.src = address; });
  return image;
}
const films = new Map();
function film(file) {
  if (!about.media.includes(file)) return file;
  if (!films.has(file)) films.set(file, part("film", file).then((data) => {
    if (!data) return file;
    const letters = atob(data);
    const bytes = new Uint8Array(letters.length);
    for (let at = 0; at < letters.length; at += 1) bytes[at] = letters.charCodeAt(at);
    return URL.createObjectURL(new Blob([bytes], { type: "video/webm" }));
  }));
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
function sign(event) { return text("span", signOf(event), "sign " + (event.kind === "fail" ? "bad" : "good")); }
/** The sign of what a proof came to, with its name for whoever can't see it. */
function resultSign(flow) {
  const node = text("span", came(flow).sign, "sign " + came(flow).tone);
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", came(flow).label);
  return node;
}
const checksOf = (flow) => flow.events.filter((event, index) => isCheck(event) && !told.get(flow).retried.includes(index));
/** "24 Dec 2026, 18:28 (3 days ago)" in the viewer's own time. */
function dated(iso) {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const days = Math.floor((Date.now() - at.getTime()) / 86400000);
  const ago = days < 0 ? "" : days === 0 ? "" : days === 1 ? " (a day ago)" : days < 60 ? " (" + days + " days ago)" : " (" + Math.round(days / 30.4) + " months ago)";
  return at.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) + ago;
}
document.querySelectorAll("time[datetime]").forEach((each) => { each.textContent = dated(each.getAttribute("datetime")); });
let toastTimer = 0;
function toast(message) {
  const node = document.getElementById("toast");
  node.textContent = message;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 2500);
}
`;
