import type { BrowserContext, Request } from "@playwright/test";
import type { Known } from "./sealed.js";
/** What would let someone in as an actor: cookies, stored tokens, sign-in headers, tokens in addresses. */
export declare class Session {
    private readonly safeParams;
    private readonly known;
    /** The browsers that held one of them: whoever used it may have been signed in. */
    readonly heldBy: Set<BrowserContext>;
    /** Cookies that don't look like a sign-in, by name. */
    readonly notSearched: Set<string>;
    constructor(safeParams: string[]);
    get secrets(): Known[];
    private add;
    address(url: string): void;
    request(request: Request): void;
    /** Reads what the context holds now. Signing out takes it away, so it is read at every moment of the flow. */
    read(context: BrowserContext): Promise<void>;
}
