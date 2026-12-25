import { setTimeout as sleep } from "node:timers/promises";
import { hideable } from "./hidden.js";
import { unheard } from "./looks.js";
/** Tells which secrets a page shows. A picture and a recording can't be searched, but the page they are of can. */
/** Every text that is drawn in a frame, without what a mask covers. */
function drawnText() {
    let text = "";
    const isDrawn = (el) => {
        const style = getComputedStyle(el);
        return style.getPropertyValue("--proof-masked").trim() !== "1" && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    };
    const read = (root) => {
        for (const node of root.childNodes) {
            if (node instanceof Text) {
                if (node.data.trim() !== "" && node.parentElement && isDrawn(node.parentElement))
                    text += node.data;
            }
            else if (node instanceof Element && !/^(script|style|template|noscript)$/.test(node.localName)) {
                if ((node instanceof HTMLInputElement && !/^(password|hidden)$/.test(node.type)) || node instanceof HTMLTextAreaElement)
                    text += isDrawn(node) ? `\n${node.value}\n` : "";
                if (node.shadowRoot)
                    read(node.shadowRoot);
                read(node);
            }
        }
    };
    if (document.body)
        read(document.body);
    return text;
}
/** What each frame of `page` shows now. It never waits long, and never fails. */
export async function textsOn(page) {
    if (page.isClosed())
        return [];
    const texts = await unheard(() => Promise.all(page.frames().map((frame) => Promise.race([frame.evaluate(drawnText).catch(() => ""), sleep(500, "")]))));
    return texts.filter((text) => text !== "");
}
/**
 * What was on screen at each moment. It stays in memory, because what is a secret may be learned
 * only later: a token is kept by the page after it was shown, or sent with a later request.
 */
export class OnScreen {
    seen = new Map();
    saw(texts, where) {
        for (const text of texts) {
            const one = this.seen.get(text) ?? { where: new Set(), shows: new Map() };
            one.where.add(where);
            this.seen.set(text, one);
        }
    }
    /** Those of these secrets that were on screen, and at which moments. */
    found(secrets) {
        const all = new Map();
        for (const { name, value } of secrets) {
            if (!hideable(value))
                continue;
            const own = value.trim();
            for (const [text, { where, shows }] of this.seen) {
                if (!shows.has(own))
                    shows.set(own, text.includes(own));
                if (shows.get(own))
                    all.set(name, new Set([...(all.get(name) ?? []), ...where]));
            }
        }
        return [...all].map(([name, where]) => ({ name, where: [...where] }));
    }
}
