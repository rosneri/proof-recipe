import type { Page } from "@playwright/test";
/**
 * Captures the shown page as one HTML file that opens without the app: styles inlined, typed
 * values written into the markup, open shadow roots as declarative shadow DOM, every iframe
 * (cross-origin too) captured the same way into a sandboxed srcdoc, and scripts removed.
 * What HTML can't hold (a WebGL canvas, a video, an embed, an iframe that refuses) is
 * photographed where it sits and placed as an image marked `data-proof-photo`.
 */
export interface CaptureOptions {
    /** Selectors whose content is blanked before it is stored. */
    mask?: string[];
    /** Fetched assets, shared between captures of one test so each is downloaded once. */
    assets?: Map<string, string>;
}
/** The page as one self-contained HTML file, at this moment. */
export declare function capturePage(page: Page, options?: CaptureOptions): Promise<string>;
