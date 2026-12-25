import { randomBytes } from "node:crypto";
import type { ElementHandle, Frame, JSHandle, Page } from "@playwright/test";
import { cropped, pngSize } from "./crop.js";
import type { Loaded, LoadedFile } from "./loaded.js";
import { overlay, unmarked } from "./clicks.js";
import { covered, Masks, masksOnPage, type Mask } from "./masking.js";

/**
 * Captures the shown page as one HTML file that opens without the app: styles inlined, typed
 * values written into the markup, open shadow roots as declarative shadow DOM, and every iframe
 * (cross-origin too) captured the same way into a sandboxed srcdoc. What HTML can't hold (a WebGL
 * canvas, a video, an embed, an iframe that refuses) is photographed where it sits.
 *
 * It takes only what the page shows, and only from what the browser has already loaded: it sends
 * no request, follows no link and changes nothing on the page. The file is a still: its links and
 * forms do nothing, it runs no script and contacts no server.
 */

export interface CaptureOptions {
  /** What must not be stored. Leave it out when the page's context has its masks on already. */
  mask?: Mask[];
  /** What the page's context has loaded (see `rememberLoaded`). Without it, pictures are left out. */
  loaded?: Loaded;
  /** A PNG of the window at this moment, when there is one already. */
  picture?: Buffer;
  /** Filled with what the page showed and the capture could not keep, in words. */
  missing?: string[];
}

/** What the in-page script answers for one frame, beside the elements it points at. */
interface Serialized {
  html: string;
  photos: { id: number; why: string }[];
  frames: number[];
  assets: { url: string; kind: "image" | "css" | "import" }[];
}

/** Nothing a capture holds may run, load or submit, wherever the file is opened. */
const policy =
  "default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";

/** Runs inside each frame. Kept as a string so it needs no bundling and runs on any page. */
const inPage = `({ token, policy, masks }) => {
  let n = 0;
  const photos = [];
  const frames = [];
  const assets = [];
  const elements = {};
  const hidden = window[Symbol.for(masks)] || { hides: () => false, places: () => new Map(), values: () => [], sheets: new Set() };
  hidden.look?.();
  /** Which parts of the texts are hidden, per root. */
  const places = new Map();
  const placesOf = (x) => {
    const root = x.getRootNode();
    if (!places.has(root)) places.set(root, hidden.places(root));
    return places.get(root).get(x);
  };
  const clean = (text) => hidden.values().reduce((left, value) => left.split(value).join(""), text);
  const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const asset = (url, kind) => { assets.push({ url, kind }); return token + (assets.length - 1) + "@"; };
  const resolved = (url, base) => { try { return new URL(url, base || document.baseURI).href; } catch { return ""; } };
  const place = (url, base, kind) => {
    if (url.startsWith("#") || url.startsWith("data:")) return url;
    const full = resolved(url, base);
    return /^https?:/.test(full) ? asset(full, kind) : "data:,";
  };
  const urls = (css, base) => css.replace(/url\\(\\s*(?:"((?:[^"\\\\]|\\\\.)*)"|'((?:[^'\\\\]|\\\\.)*)'|([^)"'\\s]+))\\s*\\)/g, (all, a, b, c) => {
    const url = a ?? b ?? c;
    return url.startsWith("#") || url.startsWith("data:") ? all : 'url("' + place(url.replace(/\\\\(.)/g, "$1"), base, "css") + '")';
  });
  const within = (media, css) => media && media !== "all" ? "@media " + media + "{" + css + "}\\n" : css;
  function rules(list, base) {
    let out = "";
    for (const rule of list) {
      if (rule instanceof CSSImportRule) {
        let inner = "";
        if (rule.styleSheet) { try { inner = rules(rule.styleSheet.cssRules, rule.styleSheet.href || base); } catch { inner = asset(rule.styleSheet.href, "import"); } }
        out += within(rule.media.mediaText, inner);
        continue;
      }
      out += urls(rule.cssText, base) + "\\n";
    }
    return out;
  }
  function sheets(root) {
    let out = "";
    for (const sheet of [...root.styleSheets, ...(root.adoptedStyleSheets || [])]) {
      if (sheet.disabled || hidden.sheets.has(sheet)) continue;
      let css = "";
      try { css = rules(sheet.cssRules, sheet.href || document.baseURI); }
      catch { if (sheet.href) css = asset(sheet.href, "import"); }
      out += within(sheet.media.mediaText, css);
    }
    return clean(out).replace(/<\\//g, "<\\\\/");
  }
  const documentCss = sheets(document);
  // An attribute that only the app's scripts or a screen reader would read is not on screen.
  // One that a style rule looks at decides how the page looks, so it stays.
  const styled = (name) => documentCss.includes("[" + name);
  const kept = new Set(("class id style lang dir type rows cols width height colspan rowspan span align valign bgcolor border cellpadding cellspacing " +
    "disabled readonly multiple size start reversed hidden label min max step low high optimum wrap open slot part").split(" "));
  function attributes(el, extra) {
    const all = {};
    const drawing = el.namespaceURI !== "http://www.w3.org/1999/xhtml";
    for (const { name, value } of el.attributes) {
      if (/^on/i.test(name) || /^(xlink:)?href$|^src$|^srcset$/i.test(name)) continue;
      if (!kept.has(name) && !styled(name) && (!drawing || /^(data|aria)-/.test(name))) continue;
      all[name] = name === "style" || /url\\(/.test(value) ? urls(value) : value;
    }
    Object.assign(all, extra);
    return Object.entries(all).filter(([, value]) => value !== undefined).map(([key, value]) => value === "" ? " " + key : " " + key + '="' + escape(key === "src" || key === "srcdoc" || key === "href" ? value : clean(String(value))) + '"').join("");
  }
  function photo(el, why) {
    const id = ++n;
    elements[id] = el;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    photos.push({ id, why });
    return "<img " + token + "photo" + id + '@ alt="' + escape(why) + '" style="display:' + (style.display === "inline" ? "inline-block" : style.display) +
      ";box-sizing:border-box;padding:" + token + "pad" + id + "@;width:" + box.width + "px;height:" + box.height + "px;vertical-align:" + style.verticalAlign + ";margin:" + style.margin + ";float:" + style.float + ";position:" + style.position +
      ";top:" + style.top + ";left:" + style.left + ";right:" + style.right + ";bottom:" + style.bottom + ";z-index:" + style.zIndex + '">';
  }
  /** The picture of an img: a loaded file, or its pixels when only this page can read it. */
  function picture(el) {
    const url = el.currentSrc || el.src;
    if (!url || el.naturalWidth === 0) return undefined;
    if (url.startsWith("data:")) return url;
    if (/^https?:/.test(url)) return asset(url, "image");
    try {
      const copy = document.createElement("canvas");
      copy.width = el.naturalWidth;
      copy.height = el.naturalHeight;
      copy.getContext("2d").drawImage(el, 0, 0);
      return copy.toDataURL();
    } catch { return undefined; }
  }
  /** A canvas's own pixels. A WebGL one often answers blank, and asking it for a context could break the app. */
  function pixels(el) {
    try {
      const blank = document.createElement("canvas");
      blank.width = el.width;
      blank.height = el.height;
      const data = el.toDataURL();
      return data === blank.toDataURL() ? undefined : data;
    } catch { return undefined; }
  }
  const empty = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
  const typed = /^(checkbox|radio|file|password|image)$/;
  const blanked = (text) => text.replace(/\\S/g, "\\u00b7");
  /** \`unseen\` is true inside something that takes up room but shows nothing. */
  function node(x, unseen) {
    if (x.nodeType === 3) {
      const written = (text) => escape(unseen ? blanked(text) : text).replace(/&quot;/g, '"');
      let out = "";
      let from = 0;
      for (const [start, end] of (placesOf(x) || []).sort((a, b) => a[0] - b[0])) {
        if (end <= from) continue;
        out += written(x.data.slice(from, Math.max(from, start))) + '<span style="color:transparent;background:${covered}">' + "\u2007".repeat(end - Math.max(from, start)) + "</span>";
        from = end;
      }
      return out + written(x.data.slice(from));
    }
    if (x.nodeType !== 1) return "";
    const el = x;
    const tag = el.localName;
    if (/^(script|noscript|template|style|base|link|source|track|param|${overlay})$/.test(tag)) return "";
    if (tag === "meta") return /^(viewport|color-scheme)$/i.test(el.name || "") ? '<meta name="' + escape(el.name) + '" content="' + escape(el.content) + '">' : "";
    if (tag === "title") return "<title>" + escape(clean(document.title)) + "</title>";
    if (tag === "input" && el.type === "hidden") return "";
    const root = tag === "html" || tag === "head" || tag === "body";
    const style = getComputedStyle(el);
    // Kept as an empty shell, so rules that count siblings still match.
    if (!root && style.display === "none") return empty.test(tag) ? "" : "<" + tag + attributes(el, { style: "display:none", id: undefined }) + "></" + tag + ">";
    const box = el.getBoundingClientRect();
    const clipped = !root && box.width <= 1 && box.height <= 1 && style.overflow !== "visible" && style.display !== "contents";
    unseen = unseen || Number(style.opacity) === 0 || clipped;
    const blind = unseen || style.visibility !== "visible";

    if (!root && hidden.hides(el)) {
      // An empty box of the same size, in the same place, and nothing else of it.
      const boxed = "box-sizing:border-box;width:" + box.width + "px;height:" + box.height + "px;background:${covered};" + (style.display === "inline" ? "display:inline-block;vertical-align:bottom" : "display:" + style.display);
      const shell = /^(td|th|tr|tbody|thead|tfoot|table|li|dt|dd|p|div|h[1-6]|section|article|label|button|form|ul|ol)$/.test(tag) ? tag : "span";
      const name = el.getAttribute("class");
      return "<" + shell + (name ? ' class="' + escape(clean(name)) + '"' : "") + (shell === "button" ? ' form="proof-still"' : "") + ' style="' + escape(boxed + (shell === "span" && style.display !== "inline" ? ";position:" + style.position + ";margin:" + style.margin + ";float:" + style.float + ";top:" + style.top + ";left:" + style.left + ";right:" + style.right + ";bottom:" + style.bottom : "")) + '" data-proof-masked=""></' + shell + ">";
    }

    if (!blind) {
      if (tag === "canvas") {
        const src = pixels(el);
        return src ? "<img" + attributes(el, { src, width: String(el.width), height: String(el.height) }) + ">" : photo(el, "canvas");
      }
      if (tag === "video" || tag === "audio") return photo(el, tag);
      if (tag === "embed" || tag === "object") return photo(el, "embedded " + tag);
      if (tag === "svg" && [...el.querySelectorAll("use")].some((use) => !(use.getAttribute("href") || use.getAttribute("xlink:href") || "#").startsWith("#"))) return photo(el, "icon drawn from another file");
      if (tag === "iframe" || tag === "frame") {
        const id = ++n;
        elements[id] = el;
        frames.push(id);
        return "<iframe" + attributes(el, { srcdoc: token + "frame" + id + "@", sandbox: "" }) + "></iframe>";
      }
    }
    const extra = {};
    if (tag === "img") {
      extra.src = blind ? undefined : picture(el);
      if (!extra.src && !blind) extra.alt = el.alt;
    }
    if (tag === "image" && !blind) extra.href = place(el.getAttribute("href") || el.getAttribute("xlink:href") || "#", document.baseURI, "image");
    else if (el.namespaceURI !== "http://www.w3.org/1999/xhtml" && tag !== "a") {
      const own = el.getAttribute("href") || el.getAttribute("xlink:href");
      if (own && own.startsWith("#")) extra.href = own;
    }
    // Still drawn as a link, but it leads nowhere.
    if ((tag === "a" || tag === "area") && (el.hasAttribute("href") || el.hasAttribute("xlink:href"))) extra.href = "#proof-still";
    // Still drawn as a form, but its fields and buttons belong to none, so nothing can send it.
    if (tag === "form") extra.method = "dialog";
    if (/^(button|input|select|textarea)$/.test(tag) && el.type !== "radio") extra.form = "proof-still";
    if (tag === "input" && !blind) {
      if (el.type === "checkbox" || el.type === "radio") extra.checked = el.checked ? "" : undefined;
      if (el.type === "radio" && el.name) extra.name = el.name;
      if (el.type === "password") extra.value = el.value ? "\\u2022".repeat(8) : undefined;
      if (el.type === "image" && el.src) extra.src = place(el.src, document.baseURI, "image");
      if (!typed.test(el.type)) extra.value = el.value;
    }
    if ((tag === "input" || tag === "textarea") && !blind && !el.value && el.placeholder) extra.placeholder = el.placeholder;
    if (tag === "li" && el.hasAttribute("value")) extra.value = el.getAttribute("value");
    if ((tag === "progress" || tag === "meter") && el.hasAttribute("value")) extra.value = String(el.value);
    if (tag === "option") extra.selected = el.selected ? "" : undefined;
    if (tag === "select" && !el.multiple && el.size <= 1) extra.style = (el.getAttribute("style") ? el.getAttribute("style") + ";" : "") + "box-sizing:border-box;width:" + box.width + "px";
    if (tag === "details" || tag === "dialog") extra.open = el.open ? "" : undefined;
    if (el.scrollTop > 0 || el.scrollLeft > 0) extra["data-proof-scroll"] = el.scrollLeft + "," + el.scrollTop;
    if (el === document.activeElement && el !== document.body) extra["data-proof-focus"] = "";
    let inner = "";
    if (el.shadowRoot) {
      const css = sheets(el.shadowRoot);
      inner += '<template shadowrootmode="open">' + (css ? "<style>" + css + "</style>" : "") + [...el.shadowRoot.childNodes].map((child) => node(child, unseen)).join("") + "</template>";
    }
    let children = [...el.childNodes];
    // Only the chosen option of a closed list is on screen, and only the summary of a closed details.
    if (tag === "select" && !el.multiple && el.size <= 1) children = [...el.selectedOptions];
    if (tag === "details" && !el.open) children = children.filter((child) => child === el.querySelector(":scope > summary"));
    if (tag === "textarea") inner += blind ? "" : escape(clean(el.value));
    else inner += children.map((child) => node(child, unseen || blind)).join("");
    if (tag === "head") inner = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy + '"><style>' + documentCss + "</style>" + inner;
    if (tag === "html") extra["data-proof-viewport"] = innerWidth + "x" + innerHeight;
    if (tag === "html" && (scrollX > 0 || scrollY > 0)) extra["data-proof-scroll"] = scrollX + "," + scrollY;
    const open = "<" + tag + attributes(el, extra) + ">";
    return empty.test(tag) ? open : open + inner + "</" + tag + ">";
  }
  const html = "<!DOCTYPE html>" + node(document.documentElement, false);
  return { answer: { html, photos, frames, assets }, elements };
}`;

function attribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

/** Where the missing thing is, without the values in its address. */
function named(url: string): string {
  try {
    return new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? new URL(url).host;
  } catch {
    return "one without a name";
  }
}

interface Photo {
  png: Buffer;
  /** How much of the element was outside the window, in px. */
  cut: { top: number; right: number; bottom: number; left: number };
}

/** The whole window, photographed at most once for a capture. */
type Picture = () => Promise<Buffer>;

/**
 * Photographs the part of an element that is in the window. Never scrolls to it: that would change
 * the page. It is cut from a picture of the whole window, because asking the browser for a part
 * makes that part fill the recording for a moment.
 */
async function shot(page: Page, picture: Picture, element: ElementHandle | null): Promise<Photo | undefined> {
  try {
    const box = await element?.boundingBox();
    const size = page.viewportSize() ?? (await page.evaluate(() => ({ width: innerWidth, height: innerHeight })));
    if (!box) return undefined;
    const x: number = Math.max(0, box.x);
    const y: number = Math.max(0, box.y);
    const right: number = Math.min(size.width, box.x + box.width);
    const bottom: number = Math.min(size.height, box.y + box.height);
    if (right - x < 1 || bottom - y < 1) return undefined;
    const whole: Buffer = await picture();
    const scale: number = pngSize(whole).width / size.width;
    const png: Buffer = cropped(whole, { x: x * scale, y: y * scale, width: (right - x) * scale, height: (bottom - y) * scale });
    return { png, cut: { top: y - box.y, right: box.x + box.width - right, bottom: box.y + box.height - bottom, left: x - box.x } };
  } catch {
    return undefined;
  }
}

function pictured(photo: Photo | undefined, why: string): string {
  const title = `title="${attribute(`Photo: ${why} can't be kept as HTML`)}" data-proof-photo="${attribute(why)}"`;
  if (!photo) return `${title} data-proof-missing=""`;
  return `src="data:image/png;base64,${photo.png.toString("base64")}" ${title}`;
}

const cssUrl = /url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)"'\s]+))\s*\)/g;
const cssImport = /@import\s+(?:url\(\s*)?(?:"([^"]+)"|'([^']+)'|([^)"'\s;]+))\s*\)?\s*([^;]*);/g;

class Keeper {
  constructor(
    private readonly loaded: Loaded | undefined,
    private readonly missing: Set<string>,
  ) {}

  /** The file as a data: address, or undefined when the browser never loaded it or let it go. */
  async data(url: string, wanted: boolean): Promise<string | undefined> {
    const file: LoadedFile | undefined = await this.loaded?.get(url);
    if (file) return `data:${file.type};base64,${file.body.toString("base64")}`;
    if (wanted || this.loaded?.has(url)) this.missing.add(`a picture or font (${named(url)})`);
    return undefined;
  }

  /** A style sheet the page's own script may not read (from another site), with what it loads. */
  async sheet(url: string, depth = 0): Promise<string> {
    const file: LoadedFile | undefined = depth > 4 ? undefined : await this.loaded?.get(url);
    if (!file) {
      this.missing.add(`a style sheet (${named(url)})`);
      return "";
    }
    const css: string = file.body.toString("utf8");
    const imported: string = await replaced(css, cssImport, async (match) => {
      const inner: string = await this.sheet(new URL((match[1] ?? match[2] ?? match[3]) as string, url).href, depth + 1);
      return match[4]?.trim() ? `@media ${match[4]}{${inner}}` : inner;
    });
    const whole: string = await replaced(imported, cssUrl, async (match) => {
      const inner = (match[1] ?? match[2] ?? match[3]) as string;
      if (/^(data:|#)/.test(inner)) return match[0];
      return `url("${(await this.data(new URL(inner, url).href, false)) ?? "data:,"}")`;
    });
    return whole.replaceAll("</", "<\\/");
  }
}

async function replaced(text: string, pattern: RegExp, by: (match: RegExpMatchArray) => Promise<string>): Promise<string> {
  let out = "";
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    out += text.slice(from, match.index) + (await by(match));
    from = (match.index ?? 0) + match[0].length;
  }
  return out + text.slice(from);
}

async function captured(page: Page, frame: Frame, keeper: Keeper, missing: Set<string>, depth: number, picture: Picture): Promise<string> {
  // Unguessable, so no text on the page can pass for one of the places to fill in.
  const token = `@${randomBytes(9).toString("hex")}-`;
  const answered: JSHandle = await frame.evaluateHandle(`(${inPage})(${JSON.stringify({ token, policy, masks: masksOnPage })})`);
  try {
    const { html, photos, frames, assets } = (await answered.evaluate((all) => (all as { answer: unknown }).answer)) as Serialized;
    const elementOf = async (id: number): Promise<ElementHandle | null> =>
      (await answered.evaluateHandle((all, each) => (all as { elements: Record<number, Element> }).elements[each], id)).asElement() as ElementHandle | null;

    const filled = new Map<string, string>();
    for (const { id, why } of photos) {
      const photo: Photo | undefined = await shot(page, picture, await elementOf(id));
      if (!photo) missing.add(`a picture of the ${why}, which was not in the window`);
      const { top, right, bottom, left } = photo?.cut ?? { top: 0, right: 0, bottom: 0, left: 0 };
      filled.set(`photo${id}`, pictured(photo, why));
      filled.set(`pad${id}`, `${top}px ${right}px ${bottom}px ${left}px`);
    }
    for (const id of frames) {
      const element: ElementHandle | null = await elementOf(id);
      let inner: string;
      try {
        const child: Frame | null = element ? await element.contentFrame() : null;
        if (!child || depth > 4) throw new Error("no frame");
        inner = await captured(page, child, keeper, missing, depth + 1, picture);
      } catch {
        const photo: Photo | undefined = await shot(page, picture, element);
        if (!photo) missing.add("a frame inside the page");
        inner = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${policy}"><body style="margin:0"><img style="display:block;width:100%" ${pictured(photo, "a frame that could not be read")}></body>`;
      }
      filled.set(`frame${id}`, attribute(inner));
    }
    for (const [index, { url, kind }] of assets.entries()) {
      if (kind === "import") filled.set(String(index), await keeper.sheet(url));
      // A rule can name a picture for something that isn't on this page: the browser never asked for it.
      else filled.set(String(index), (await keeper.data(url, kind === "image")) ?? "data:,");
    }
    return html.replace(new RegExp(`${token}(\\w+)@`, "g"), (_, key: string) => filled.get(key) ?? "");
  } finally {
    await answered.dispose().catch(() => undefined);
  }
}

/** The page as one self-contained HTML file, at this moment. */
export async function capturePage(page: Page, options: CaptureOptions = {}): Promise<string> {
  const missing = new Set<string>();
  let taken: Promise<Buffer> | undefined = options.picture && Promise.resolve(options.picture);
  const picture = (): Promise<Buffer> => (taken ??= page.screenshot({ timeout: 2_000, caret: "initial", ...unmarked }));
  if (options.mask?.length) await new Masks(options.mask).now(page);
  const html: string = await captured(page, page.mainFrame(), new Keeper(options.loaded, missing), missing, 0, picture);
  options.missing?.push(...missing);
  return html;
}
