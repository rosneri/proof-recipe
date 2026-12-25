/** A fragment names a place in a file, not another file. */
function fileOf(url) {
    return url.split("#")[0];
}
/** Remembers the pictures, fonts and style sheets every page of `context` loads from now on. */
export function rememberLoaded(context) {
    const responses = new Map();
    const files = new Map();
    context.on("response", (response) => {
        const kind = response.request().resourceType();
        if (kind !== "image" && kind !== "font" && kind !== "stylesheet")
            return;
        const url = fileOf(response.url());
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
    async function read(response) {
        if (!response.ok())
            return undefined;
        try {
            const body = await response.body();
            const type = (response.headers()["content-type"] ?? "").split(";")[0].trim().toLowerCase();
            return { body, type: /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type : "application/octet-stream" };
        }
        catch {
            return undefined;
        }
    }
    return {
        has: (url) => responses.has(fileOf(url)),
        get(url) {
            const key = fileOf(url);
            const response = responses.get(key);
            if (!response)
                return Promise.resolve(undefined);
            const known = files.get(key) ?? read(response);
            files.set(key, known);
            return known;
        },
    };
}
