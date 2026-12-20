/** Runs inside each frame. Kept as a string so it needs no bundling and runs on any page. */
const inPage = `(mask) => {
  let n = 0;
  const photos = [];
  const frames = [];
  const masked = new Set();
  for (const selector of mask) { try { document.querySelectorAll(selector).forEach((el) => masked.add(el)); } catch {} }
  const absolute = (url) => { try { return new URL(url, document.baseURI).href; } catch { return url; } };
  const escape = (value) => String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const urls = (css, base) => css.replace(/url\\((['"]?)([^'")]+)\\1\\)/g, (all, quote, url) => url.startsWith("data:") ? all : 'url("' + new URL(url, base || document.baseURI).href + '")');
  function rules(list, base) {
    let out = "";
    for (const rule of list) {
      if (rule instanceof CSSImportRule && rule.styleSheet) {
        try { out += rules(rule.styleSheet.cssRules, rule.styleSheet.href || base); continue; } catch {}
      }
      out += urls(rule.cssText, base) + "\\n";
    }
    return out;
  }
  function sheets(root) {
    let out = "";
    const owned = root === document ? [...document.styleSheets] : [];
    for (const sheet of owned) {
      try { out += rules(sheet.cssRules, sheet.href || document.baseURI); }
      catch { if (sheet.href) out += '@import url("' + sheet.href + '");\\n'; }
    }
    for (const sheet of root.adoptedStyleSheets || []) out += rules(sheet.cssRules, document.baseURI);
    return out;
  }
  function attributes(el, extra) {
    const all = {};
    for (const attribute of el.attributes) {
      if (/^on/i.test(attribute.name) || attribute.name === "nonce" || attribute.name === "integrity") continue;
      all[attribute.name] = attribute.value;
    }
    for (const key of ["src", "href", "poster", "action"]) if (all[key] && !/^(data|blob|javascript):/.test(all[key])) all[key] = absolute(all[key]);
    if (all.href && all.href.startsWith("javascript:")) delete all.href;
    if (all.srcset) delete all.srcset;
    if (el.localName === "img" && el.currentSrc) all.src = el.currentSrc;
    if (all.style) all.style = urls(all.style);
    Object.assign(all, extra);
    return Object.entries(all).filter(([, value]) => value !== undefined).map(([key, value]) => value === "" ? " " + key : " " + key + '="' + escape(value) + '"').join("");
  }
  function photo(el, why) {
    const id = ++n;
    el.setAttribute("data-proof-mark", String(id));
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    photos.push({ id, why });
    return '<img data-proof-photo="' + id + '" data-proof-why="' + escape(why) + '" alt="' + escape(why) + '" style="display:' + (style.display === "inline" ? "inline-block" : style.display) +
      ";width:" + box.width + "px;height:" + box.height + "px;vertical-align:" + style.verticalAlign + ";margin:" + style.margin + ";float:" + style.float + ";position:" + style.position +
      ";top:" + style.top + ";left:" + style.left + ";right:" + style.right + ";bottom:" + style.bottom + ";z-index:" + style.zIndex + '">';
  }
  const empty = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;
  function node(x) {
    if (x.nodeType === 3) return x.parentNode && masked.has(x.parentNode) ? "" : escape(x.data).replace(/&quot;/g, '"');
    if (x.nodeType !== 1) return "";
    const el = x;
    const tag = el.localName;
    if (/^(script|noscript|template|style|base)$/.test(tag)) return "";
    if (tag === "link" && !/icon/i.test(el.rel)) return "";
    if (tag === "meta" && !/^(viewport|color-scheme)$/i.test(el.name || "") && !el.getAttribute("charset")) return "";
    if (tag === "input" && el.type === "hidden") return "";
    if (tag === "canvas") {
      let flat = false;
      try { flat = el.getContext("2d") !== null; } catch {}
      if (flat) { try { return "<img" + attributes(el, { src: el.toDataURL(), width: String(el.width), height: String(el.height) }) + ">"; } catch {} }
      return photo(el, "canvas drawn with WebGL");
    }
    if (tag === "video" || tag === "audio") return photo(el, tag);
    if (tag === "embed" || tag === "object") return photo(el, "embedded " + tag);
    if (tag === "iframe" || tag === "frame") {
      const id = ++n;
      el.setAttribute("data-proof-mark", String(id));
      frames.push(id);
      return "<iframe" + attributes(el, { src: undefined, srcdoc: "@@proof-frame-" + id + "@@", sandbox: "", loading: undefined }) + "></iframe>";
    }
    const extra = {};
    if (tag === "input") {
      if (el.type === "checkbox" || el.type === "radio") extra.checked = el.checked ? "" : undefined;
      else if (el.type === "password") extra.value = "•".repeat(el.value.length);
      else if (el.type !== "file") extra.value = masked.has(el) ? "" : el.value;
    }
    if (tag === "option") extra.selected = el.selected ? "" : undefined;
    if (tag === "details") extra.open = el.open ? "" : undefined;
    if (tag === "dialog") extra.open = el.open ? "" : undefined;
    if (el.scrollTop > 0 || el.scrollLeft > 0) extra["data-proof-scroll"] = el.scrollLeft + "," + el.scrollTop;
    if (el === document.activeElement && el !== document.body) extra["data-proof-focus"] = "";
    let inner = "";
    if (el.shadowRoot) {
      const style = sheets(el.shadowRoot) + [...el.shadowRoot.querySelectorAll("style")].map((s) => urls(s.textContent)).join("\\n");
      inner += '<template shadowrootmode="open">' + (style ? "<style>" + style + "</style>" : "") + [...el.shadowRoot.childNodes].map(node).join("") + "</template>";
    }
    if (tag === "textarea") inner += masked.has(el) ? "" : escape(el.value);
    else if (!masked.has(el)) inner += [...el.childNodes].map(node).join("");
    if (tag === "head") inner = '<meta charset="utf-8"><style>' + sheets(document) + "</style>" + inner;
    if (tag === "html") extra["data-proof-viewport"] = innerWidth + "x" + innerHeight;
    if (tag === "html" && (scrollX > 0 || scrollY > 0)) extra["data-proof-scroll"] = scrollX + "," + scrollY;
    const open = "<" + tag + attributes(el, extra) + ">";
    return empty.test(tag) ? open : open + inner + "</" + tag + ">";
  }
  const html = "<!DOCTYPE html>" + node(document.documentElement);
  return { html, photos, frames, width: innerWidth, height: innerHeight };
}`;
const unmark = `() => document.querySelectorAll("[data-proof-mark]").forEach((el) => el.removeAttribute("data-proof-mark"))`;
function attribute(value) {
    return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}
function pictured(png, id, why) {
    const src = png ? `data:image/png;base64,${png.toString("base64")}` : "";
    return `src="${src}" title="${attribute(`Photo: ${why} can't be kept as HTML`)}" data-proof-photo="${id}"`;
}
async function shot(element) {
    if (!element)
        return undefined;
    try {
        return await element.screenshot({ timeout: 2_000, animations: "disabled", caret: "initial" });
    }
    catch {
        return undefined;
    }
}
async function frameOf(frame, mask) {
    return (await frame.evaluate(`(${inPage})(${JSON.stringify(mask)})`));
}
async function captured(frame, mask, depth) {
    const page = await frameOf(frame, mask);
    let html = page.html;
    try {
        for (const { id, why } of page.photos) {
            const png = await shot(await frame.$(`[data-proof-mark="${id}"]`));
            html = html.replace(`data-proof-photo="${id}"`, pictured(png, id, why));
        }
        for (const id of page.frames) {
            const element = await frame.$(`[data-proof-mark="${id}"]`);
            let inner;
            try {
                const child = element ? await element.contentFrame() : null;
                if (!child || depth > 4)
                    throw new Error("no frame");
                inner = await captured(child, mask, depth + 1);
            }
            catch {
                const png = await shot(element);
                inner = `<!DOCTYPE html><body style="margin:0"><img style="display:block;width:100%" ${pictured(png, id, "a frame that could not be read")}></body>`;
            }
            html = html.replace(`@@proof-frame-${id}@@`, attribute(inner));
        }
    }
    finally {
        await frame.evaluate(unmark).catch(() => undefined);
    }
    return html;
}
const remote = /(?:\b(?:src|poster|href)="|url\(")(https?:\/\/[^"]+)"/g;
function decoded(url) {
    return url.replaceAll("&amp;", "&");
}
/** Replaces every image, font and stylesheet the snapshot still loads with a data: URI. */
async function withAssets(page, html, assets) {
    const found = new Set([...html.matchAll(remote)].map((match) => match[1]));
    const imports = [...html.matchAll(/@import url\("(https?:\/\/[^"]+)"\);/g)].map((m) => m[1]);
    let out = html;
    for (const url of imports) {
        const css = await fetched(page, decoded(url), assets, true);
        if (css !== undefined) {
            out = out.replace(`@import url("${url}");`, css);
            for (const match of css.matchAll(/url\("?(https?:\/\/[^")]+)"?\)/g))
                found.add(match[1]);
        }
    }
    for (const url of found) {
        if (/\.(html?|php|aspx?)(\?|$)/i.test(url))
            continue;
        const data = await fetched(page, decoded(url), assets, false);
        if (data !== undefined)
            out = out.replaceAll(url, data);
    }
    return out;
}
async function fetched(page, url, assets, asText) {
    const key = `${asText ? "text" : "data"}:${url}`;
    if (assets.has(key))
        return assets.get(key);
    try {
        const response = await page.request.get(url, { timeout: 5_000 });
        if (!response.ok())
            return undefined;
        const type = (response.headers()["content-type"] ?? "application/octet-stream").split(";")[0];
        if (asText && !type.includes("css"))
            return undefined;
        if (!asText && /html/.test(type))
            return undefined;
        const body = await response.body();
        const value = asText ? body.toString("utf8") : `data:${type};base64,${body.toString("base64")}`;
        assets.set(key, value);
        return value;
    }
    catch {
        return undefined;
    }
}
/** The page as one self-contained HTML file, at this moment. */
export async function capturePage(page, options = {}) {
    const html = await captured(page.mainFrame(), options.mask ?? [], 0);
    return withAssets(page, html, options.assets ?? new Map());
}
