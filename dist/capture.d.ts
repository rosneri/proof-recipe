import type { Page } from "@playwright/test";
import type { Loaded } from "./loaded.js";
import { type Mask } from "./masking.js";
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
/** The page as one self-contained HTML file, at this moment. */
export declare function capturePage(page: Page, options?: CaptureOptions): Promise<string>;
