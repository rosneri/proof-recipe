import type { Browser, CDPSession } from "@playwright/test";

/**
 * Tags the app's requests with a W3C `traceparent`, so the server lane can match them to a step.
 *
 * It asks the browser itself to add the one header, below the page and below Playwright's own
 * routing. Routing would answer every cross-site permission check with "yes", repeat the app's
 * sign-in header after a redirect to another site, and switch the browser's cache off: the proof
 * would then pass where a real person's browser fails.
 */

export interface TagOptions {
  /** The app's own address. */
  origin: string;
  /** Other addresses to tag, such as an API on its own host. Each is asked first whether it accepts the header. */
  also?: string[];
  traceparent: () => string;
}

export interface Tagging {
  /** Addresses whose requests go untagged, and why. */
  readonly refused: Map<string, string>;
  stop(): Promise<void>;
}

interface Paused {
  requestId: string;
  resourceType: string;
  request: { url: string; method: string; headers: Record<string, string> };
}

function headerOf(headers: Record<string, string>, name: string): string | undefined {
  return Object.entries(headers).find(([each]) => each.toLowerCase() === name)?.[1];
}

/** Whether a page on `from` may send `traceparent` to this address, asked the way its browser would ask. */
async function accepts(url: string, method: string, from: string): Promise<boolean> {
  try {
    const answer: Response = await fetch(url, {
      method: "OPTIONS",
      headers: { origin: from, "access-control-request-method": method, "access-control-request-headers": "traceparent" },
      redirect: "manual",
      signal: AbortSignal.timeout(3_000),
    });
    const origins: string = answer.headers.get("access-control-allow-origin") ?? "";
    const names: string[] = (answer.headers.get("access-control-allow-headers") ?? "").toLowerCase().split(/\s*,\s*/);
    // "*" does not count for a request that carries cookies, and whether it does can't be seen here.
    return answer.ok && (origins === "*" || origins === from) && names.includes("traceparent");
  } catch {
    return false;
  }
}

/** Starts tagging in `browser` until `stop`. Chromium only: elsewhere it says so and tags nothing. */
export async function tagRequests(browser: Browser | null, options: TagOptions): Promise<Tagging> {
  const refused = new Map<string, string>();
  const own: string = options.origin;
  const also = new Set((options.also ?? []).map((each) => new URL(each).origin).filter((each) => each !== own));
  const answers = new Map<string, Promise<boolean>>();
  let session: CDPSession;
  try {
    if (!browser) throw new Error("no browser");
    session = await browser.newBrowserCDPSession();
  } catch {
    refused.set(own, "this browser can't tag requests, only Chromium can");
    return { refused, stop: () => Promise.resolve() };
  }

  /** Same-site requests and page loads can carry any header. A cross-site one needs the other side's yes. */
  async function safe({ resourceType, request }: Paused): Promise<boolean> {
    if (resourceType === "Document") return true;
    const target: string = new URL(request.url).origin;
    const from: string | undefined = headerOf(request.headers, "origin");
    if (from === undefined || from === target) {
      const referer: string | undefined = headerOf(request.headers, "referer");
      return target === own ? referer === undefined || new URL(referer).origin === own : referer !== undefined && new URL(referer).origin === target;
    }
    if (!also.has(target)) return false;
    const asked: Promise<boolean> = answers.get(`${from} ${target}`) ?? accepts(request.url, request.method, from);
    answers.set(`${from} ${target}`, asked);
    if (await asked) return true;
    refused.set(target, "it does not accept the traceparent header from the app's pages");
    return false;
  }

  session.on("Fetch.requestPaused", (paused: Paused) => {
    void (async () => {
      const tagged: boolean = await safe(paused).catch(() => false);
      const headers = Object.entries(paused.request.headers).map(([name, value]) => ({ name, value }));
      await session.send("Fetch.continueRequest", {
        requestId: paused.requestId,
        ...(tagged && headerOf(paused.request.headers, "traceparent") === undefined && {
          headers: [...headers, { name: "traceparent", value: options.traceparent() }],
        }),
      });
    })().catch(() => undefined); // The request was cancelled, or the browser has closed.
  });
  await session.send("Fetch.enable", {
    patterns: [own, ...also].map((each) => ({ urlPattern: `${each}/*`, requestStage: "Request" as const })),
  });

  return {
    refused,
    async stop() {
      await session.send("Fetch.disable").catch(() => undefined);
      await session.detach().catch(() => undefined);
    },
  };
}
