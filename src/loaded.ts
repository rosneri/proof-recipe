import type { BrowserContext, Response } from "@playwright/test";

/**
 * What a page has already loaded: its pictures, fonts and style sheets, by address. A capture is
 * built from these, so saving a page never sends a request of its own.
 */
export interface Loaded {
  /** The body and its type, or undefined when the browser no longer has it. */
  get(url: string): Promise<LoadedFile | undefined>;
  /** True when the page did load this address, so leaving it out is worth saying. */
  has(url: string): boolean;
}

export interface LoadedFile {
  type: string;
  body: Buffer;
}

/** A fragment names a place in a file, not another file. */
function fileOf(url: string): string {
  return url.split("#")[0] as string;
}

/** Remembers the pictures, fonts and style sheets every page of `context` loads from now on. */
export function rememberLoaded(context: BrowserContext): Loaded {
  const responses = new Map<string, Response>();
  const files = new Map<string, Promise<LoadedFile | undefined>>();

  context.on("response", (response) => {
    const kind: string = response.request().resourceType();
    if (kind !== "image" && kind !== "font" && kind !== "stylesheet") return;
    const url: string = fileOf(response.url());
    let asked = response.request();
    responses.set(url, response);
    files.delete(url);
    // The page names the address it asked for, not the one a redirect led to.
    for (let from = asked.redirectedFrom(); from; from = asked.redirectedFrom()) {
      asked = from;
      responses.set(fileOf(from.url()), response);
      files.delete(fileOf(from.url()));
    }
  });

  async function read(response: Response): Promise<LoadedFile | undefined> {
    if (!response.ok()) return undefined;
    try {
      const body: Buffer = await response.body();
      const type: string = (response.headers()["content-type"] ?? "").split(";")[0]!.trim().toLowerCase();
      return { body, type: /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream" };
    } catch {
      return undefined;
    }
  }

  return {
    has: (url) => responses.has(fileOf(url)),
    get(url) {
      const key: string = fileOf(url);
      const response: Response | undefined = responses.get(key);
      if (!response) return Promise.resolve(undefined);
      const known = files.get(key) ?? read(response);
      files.set(key, known);
      return known;
    },
  };
}
