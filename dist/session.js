import { carriedBy, looksRandom, namesSecret } from "./address.js";
import { unheard } from "./looks.js";
/** What would let someone in as an actor: cookies, stored tokens, sign-in headers, tokens in addresses. */
export class Session {
    safeParams;
    known = new Map();
    /** The browsers that held one of them: whoever used it may have been signed in. */
    heldBy = new Set();
    /** Cookies that don't look like a sign-in, by name. */
    notSearched = new Set();
    constructor(safeParams) {
        this.safeParams = safeParams;
    }
    get secrets() {
        return [...this.known.values()];
    }
    add(value, name) {
        if (value.length >= 8)
            this.known.set(value, { value, name, kind: "session" });
    }
    address(url) {
        for (const { value, name } of carriedBy(url, this.safeParams))
            this.add(value, name);
    }
    request(request) {
        const header = request.headers()["authorization"];
        if (header)
            this.add(header.replace(/^(bearer|basic|token)\s+/i, ""), "the Authorization header");
    }
    /** Reads what the context holds now. Signing out takes it away, so it is read at every moment of the flow. */
    async read(context) {
        try {
            for (const { name, value, httpOnly } of await context.cookies()) {
                const plain = decoded(value);
                if (looksRandom(value) || looksRandom(plain) || (httpOnly && value.length >= 8)) {
                    this.add(value, `cookie "${name}"`);
                    this.heldBy.add(context);
                }
                else
                    this.notSearched.add(`cookie "${name}"`);
            }
        }
        catch {
            // The browser is gone, and its cookies with it.
        }
        for (const page of context.pages()) {
            try {
                const stored = await soon(unheard(() => page.evaluate(() => [...Object.entries({ ...localStorage }), ...Object.entries({ ...sessionStorage })])));
                for (const [name, value] of stored)
                    for (const [each, field] of textsIn(value, name)) {
                        if (!looksRandom(each) && !namesSecret(field))
                            continue;
                        this.add(each, `"${name}" in the browser's storage`);
                        if (each.length >= 16)
                            this.heldBy.add(context);
                    }
            }
            catch {
                // A page without storage of its own, or one that has closed.
            }
        }
    }
}
/** A page that is stuck does not hold up the flow. */
async function soon(asked) {
    let timer;
    try {
        return await Promise.race([asked, new Promise((_, fail) => (timer = setTimeout(() => fail(new Error("no answer")), 2_000)))]);
    }
    finally {
        clearTimeout(timer);
    }
}
function decoded(value) {
    try {
        return decodeURIComponent(value);
    }
    catch {
        return value;
    }
}
/** Every text in a stored value with the name of its field, also when it holds JSON that holds JSON. */
function textsIn(value, name, deep = 0) {
    if (deep > 4 || !/^\s*[[{"]/.test(value))
        return [[value, name]];
    let held;
    try {
        held = JSON.parse(value);
    }
    catch {
        return [[value, name]];
    }
    const inside = (each, called) => {
        if (typeof each === "string")
            return textsIn(each, called, deep + 1);
        if (typeof each !== "object" || each === null)
            return [];
        return Object.entries(each).flatMap(([field, one]) => inside(one, Array.isArray(each) ? called : field));
    };
    return inside(held, name);
}
