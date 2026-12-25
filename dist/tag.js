function headerOf(headers, name) {
    return Object.entries(headers).find(([each]) => each.toLowerCase() === name)?.[1];
}
/** Whether a page on `from` may send `traceparent` to this address, asked the way its browser would ask. */
async function accepts(url, method, from) {
    try {
        const answer = await fetch(url, {
            method: "OPTIONS",
            headers: { origin: from, "access-control-request-method": method, "access-control-request-headers": "traceparent" },
            redirect: "manual",
            signal: AbortSignal.timeout(3_000),
        });
        const origins = answer.headers.get("access-control-allow-origin") ?? "";
        const names = (answer.headers.get("access-control-allow-headers") ?? "").toLowerCase().split(/\s*,\s*/);
        // "*" does not count for a request that carries cookies, and whether it does can't be seen here.
        return answer.ok && (origins === "*" || origins === from) && names.includes("traceparent");
    }
    catch {
        return false;
    }
}
/** Starts tagging in `browser` until `stop`. Chromium only: elsewhere it says so and tags nothing. */
export async function tagRequests(browser, options) {
    const refused = new Map();
    const own = options.origin;
    const also = new Set((options.also ?? []).map((each) => new URL(each).origin).filter((each) => each !== own));
    const answers = new Map();
    let session;
    try {
        if (!browser)
            throw new Error("no browser");
        session = await browser.newBrowserCDPSession();
    }
    catch {
        refused.set(own, "this browser can't tag requests, only Chromium can");
        return { refused, stop: () => Promise.resolve() };
    }
    /** Same-site requests and page loads can carry any header. A cross-site one needs the other side's yes. */
    async function safe({ resourceType, request }) {
        if (resourceType === "Document")
            return true;
        const target = new URL(request.url).origin;
        const from = headerOf(request.headers, "origin");
        if (from === undefined || from === target) {
            const referer = headerOf(request.headers, "referer");
            return target === own ? referer === undefined || new URL(referer).origin === own : referer !== undefined && new URL(referer).origin === target;
        }
        if (!also.has(target))
            return false;
        const asked = answers.get(`${from} ${target}`) ?? accepts(request.url, request.method, from);
        answers.set(`${from} ${target}`, asked);
        if (await asked)
            return true;
        refused.set(target, "it does not accept the traceparent header from the app's pages");
        return false;
    }
    session.on("Fetch.requestPaused", (paused) => {
        void (async () => {
            const tagged = await safe(paused).catch(() => false);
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
        patterns: [own, ...also].map((each) => ({ urlPattern: `${each}/*`, requestStage: "Request" })),
    });
    return {
        refused,
        async stop() {
            await session.send("Fetch.disable").catch(() => undefined);
            await session.detach().catch(() => undefined);
        },
    };
}
