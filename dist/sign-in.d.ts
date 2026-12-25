import type { Browser, BrowserContext, Page } from "@playwright/test";
/**
 * Signed-in people. A saved sign-in belongs to one address and one account, so proving another
 * deployment, or as someone else, never picks up the wrong one.
 */
/** How a person signs in. The tool saves what it leaves in the browser, and does it again when that has run out. */
export interface SignIn {
    /** Whose sign-in it is, such as the email. It only keeps two accounts apart: it is written nowhere. */
    account: string | undefined;
    /** Signs in on a page of its own, which is not filmed. It ends when the app shows that it worked. */
    signIn(page: Page): Promise<void>;
    /** How long a saved sign-in is used before a new one is made, in milliseconds. Default: an hour. */
    freshFor?: number;
}
type State = Awaited<ReturnType<BrowserContext["storageState"]>>;
/** A sign-in that did not work, with what its page looked like. */
export declare class SignInFailed extends Error {
    picture?: Buffer;
    /** Every text of that page. */
    texts?: string[];
}
export declare class SignedIn {
    private readonly browser;
    private readonly ways;
    /** Called with the context of a sign-in before anything is typed, so the password is known as one. */
    private readonly guard;
    /** What was typed into the password fields of that context. */
    private readonly passwordsIn;
    /** Told of a sign-in that did not work: whoever reports it later only has its words. */
    private readonly onFailed;
    constructor(browser: Browser, 
    /** The app's address, and the folder sign-ins are kept in. */
    { baseURL, folder }: {
        baseURL: string | undefined;
        folder: string;
    }, ways: Record<string, string | SignIn>, 
    /** Called with the context of a sign-in before anything is typed, so the password is known as one. */
    guard: (context: BrowserContext) => Promise<void>, 
    /** What was typed into the password fields of that context. */
    passwordsIn: (context: BrowserContext) => string[], 
    /** Told of a sign-in that did not work: whoever reports it later only has its words. */
    onFailed: (failed: SignInFailed) => void);
    private readonly baseURL;
    private readonly folder;
    private readonly made;
    /** The kept sign-ins that were used, and when each was made. */
    private readonly keptAt;
    /** What each person's browser started with. */
    private readonly given;
    private readonly compared;
    /** For someone who started with a kept sign-in: tells whether every password it was made with is among these values. */
    passwordOf(name: string): ((values: string[]) => boolean) | undefined;
    /** Takes away the sign-ins from before that this proof used, so that the next one makes its own. Gives whose they were, and how old in minutes. */
    forget(): {
        name: string;
        minutes: number;
    }[];
    /** What this person's browser starts with; undefined for someone who isn't signed in. */
    stateOf(name: string): Promise<State | undefined>;
    private saved;
    /** One worker signs a person in, and the others wait for it. */
    private alone;
    private make;
    /**
     * Looks at where a signed-in person's first page led. When that is a sign-in page, what was saved
     * has run out: they are signed in again if the flow says how, and the page is opened once more.
     */
    watchFirstLoad(name: string, page: Page, startOver: (name: string) => void): void;
    private renew;
}
export {};
