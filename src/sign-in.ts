import type { Browser, BrowserContext, Page, Request, Response } from "@playwright/test";
import { createHash, randomBytes, scryptSync } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { looksRandom } from "./address.js";
import { textsOn } from "./on-screen.js";
import { whyOf } from "./why.js";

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

/** What is kept of a sign-in. */
interface Kept extends State {
  /** What the tab itself held, which Playwright does not keep. */
  tab?: { origin: string; stored: [string, string][] };
  /** The passwords that were typed, in a form that only tells whether another text is one of them. */
  typed?: { salt: string; hash: string }[];
}

function hashOf(text: string, salt: string): string {
  return scryptSync(text, salt, 32, { N: 4096 }).toString("hex");
}

const hour = 60 * 60 * 1000;
/** How long another worker may take to sign the same person in. */
const longest = 90_000;

/** How long one act of a sign-in may take. Loading a page may take twice as long. */
const patience = 10_000;

/** Whether the run that held this lock is gone. */
function isLeft(lock: string): boolean {
  try {
    const pid = Number(readFileSync(lock, "utf8"));
    if (pid > 0) process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ESRCH";
  }
}

function hostOf(address: string | undefined): string {
  return address !== undefined && URL.canParse(address) ? new URL(address).host : "nowhere";
}

/** The file of this person's sign-in on this address. */
function fileOf(folder: string, name: string, account: string, baseURL: string | undefined): string {
  const who: string = createHash("sha256").update(`${account}\n${baseURL ?? ""}`).digest("hex").slice(0, 10);
  const plain = (text: string): string => text.replace(/[^\w.-]+/g, "-").slice(0, 40);
  return join(folder, `${plain(hostOf(baseURL))}-${plain(name)}-${who}.json`);
}

function own(folder: string): void {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  if (!existsSync(join(folder, ".gitignore"))) writeFileSync(join(folder, ".gitignore"), "*\n");
}

function cookiesFor(state: State, host: string): State["cookies"] {
  const bare: string = host.replace(/:\d+$/, "");
  return state.cookies.filter(({ domain }) => bare === domain.replace(/^\./, "") || (domain.startsWith(".") && bare.endsWith(domain)));
}

/** Whether the cookies that look like a sign-in are all past their time. */
function isPast(state: State, host: string): boolean {
  const own = cookiesFor(state, host).filter(({ value, httpOnly }) => httpOnly || looksRandom(value));
  return own.length > 0 && own.every(({ expires }) => expires > 0 && expires * 1000 < Date.now());
}

const howInstead = 'Or let the tool sign in when it has to: signedIn: { member: { account: process.env.MEMBER_EMAIL, signIn: async (page) => { … } } }.';

/** A sign-in someone else's setup saved in a file: used as it is, when it can be for this address. */
function fromFile(name: string, path: string, baseURL: string | undefined): Kept {
  if (!existsSync(path)) throw new Error(`No saved sign-in for "${name}" at ${path}: run the setup project first. ${howInstead}`);
  const state = JSON.parse(readFileSync(path, "utf8")) as State;
  const { cookies = [], origins = [] } = state;
  const host: string = hostOf(baseURL);
  const madeOn: string[] = [...new Set([...cookies.map((each) => each.domain.replace(/^\./, "")), ...origins.map((each) => hostOf(each.origin))])];
  if (baseURL !== undefined && madeOn.length > 0 && cookiesFor({ cookies, origins }, host).length === 0 && !origins.some((each) => hostOf(each.origin) === host)) {
    throw new Error(`The saved sign-in for "${name}" at ${path} was made on ${madeOn.join(", ")}, and this proof is of ${host}. Run the setup project against ${host}. ${howInstead}`);
  }
  // Cookies don't say their port. What the browser stored does.
  const elsewhere: string | undefined = origins.map((each) => hostOf(each.origin)).find((each) => each !== host && each.split(":")[0] === host.split(":")[0]);
  if (elsewhere !== undefined && !origins.some((each) => hostOf(each.origin) === host)) {
    throw new Error(`The saved sign-in for "${name}" at ${path} was made on ${elsewhere}, and this proof is of ${host}. Run the setup project against ${host}. ${howInstead}`);
  }
  if (isPast({ cookies, origins }, host)) throw new Error(`The saved sign-in for "${name}" at ${path} has run out. Run the setup project again. ${howInstead}`);
  return { cookies, origins };
}

/** A sign-in that did not work, with what its page looked like. */
export class SignInFailed extends Error {
  picture?: Buffer;
  /** Every text of that page. */
  texts?: string[];
}

/** What a page says went wrong, where one says it to a screen reader. */
function complaintOn(page: Page): Promise<string | undefined> {
  return page
    .locator("[role=alert]:visible, [aria-live=assertive]:visible, [aria-invalid=true] ~ *:visible, .error:visible")
    .allInnerTexts()
    .then((all) => all.map((each) => each.replace(/\s+/g, " ").trim()).find((each) => each !== "" && each.length < 200))
    .catch(() => undefined);
}

function hasPassword(page: Page): Promise<boolean> {
  return page.locator("input[type=password]").first().isVisible().catch(() => false);
}

export class SignedIn {
  constructor(
    private readonly browser: Browser,
    /** The app's address, and the folder sign-ins are kept in. */
    { baseURL, folder }: { baseURL: string | undefined; folder: string },
    private readonly ways: Record<string, string | SignIn>,
    /** Called with the context of a sign-in before anything is typed, so the password is known as one. */
    private readonly guard: (context: BrowserContext) => Promise<void>,
    /** What was typed into the password fields of that context. */
    private readonly passwordsIn: (context: BrowserContext) => string[],
    /** Told of a sign-in that did not work: whoever reports it later only has its words. */
    private readonly onFailed: (failed: SignInFailed) => void,
  ) {
    this.baseURL = baseURL;
    this.folder = folder;
  }

  private readonly baseURL: string | undefined;
  private readonly folder: string;

  private readonly made = new Set<string>();
  /** The kept sign-ins that were used, and when each was made. */
  private readonly keptAt = new Map<string, { path: string; at: number }>();
  /** What each person's browser started with. */
  private readonly given = new Map<string, Kept>();
  private readonly compared = new Map<string, boolean>();

  /** For someone who started with a kept sign-in: tells whether every password it was made with is among these values. */
  passwordOf(name: string): ((values: string[]) => boolean) | undefined {
    if (this.ways[name] === undefined || this.made.has(name)) return undefined;
    const typed = this.given.get(name)?.typed;
    if (!typed) return () => false;
    const isIt = (value: string, { salt, hash }: { salt: string; hash: string }): boolean => {
      const key = `${salt} ${value}`;
      if (!this.compared.has(key)) this.compared.set(key, hashOf(value, salt) === hash);
      return this.compared.get(key)!;
    };
    return (values) => typed.every((each) => values.some((value) => isIt(value, each)));
  }

  /** Takes away the sign-ins from before that this proof used, so that the next one makes its own. Gives whose they were, and how old in minutes. */
  forget(): { name: string; minutes: number }[] {
    return [...this.keptAt].map(([name, { path, at }]) => {
      // Another flow may have made a new one by now.
      if (existsSync(path) && statSync(path).mtimeMs === at) rmSync(path, { force: true });
      return { name, minutes: Math.floor((Date.now() - at) / 60_000) };
    });
  }

  /** What this person's browser starts with; undefined for someone who isn't signed in. */
  async stateOf(name: string): Promise<State | undefined> {
    const how: string | SignIn | undefined = this.ways[name];
    if (how === undefined) return undefined;
    const { typed, tab, ...state } = typeof how === "string" ? fromFile(name, existsSync(how) ? how : resolve(dirname(this.folder), how), this.baseURL) : await this.saved(name, how, false);
    this.given.set(name, { ...state, ...(typed && { typed }), ...(tab && { tab }) });
    return state;
  }

  private async saved(name: string, how: SignIn, again: boolean): Promise<Kept> {
    if (typeof how.signIn !== "function") throw new Error(`signedIn.${name} needs signIn: async (page) => { … }, or the path of a saved sign-in.`);
    if (typeof how.account !== "string" || how.account.trim() === "") throw new Error(`signedIn.${name} has no account. If it comes from the environment, the variable is not set.`);
    const path: string = fileOf(this.folder, name, how.account, this.baseURL);
    const asked: number = Date.now();
    const usable = (): Kept | undefined => {
      if (!existsSync(path)) return undefined;
      const made: number = statSync(path).mtimeMs;
      // Two flows can find out at the same time that it has run out. The second takes what the first made.
      if (again ? made < asked : Date.now() - made > (how.freshFor ?? hour)) return undefined;
      const state = JSON.parse(readFileSync(path, "utf8")) as Kept;
      if (isPast(state, hostOf(this.baseURL))) return undefined;
      this.keptAt.set(name, { path, at: made });
      return state;
    };
    const kept: Kept | undefined = usable();
    if (kept) return kept;
    own(this.folder);
    return this.alone(`${path}.lock`, async () => usable() ?? (await this.make(name, how, path)));
  }

  /** One worker signs a person in, and the others wait for it. */
  private async alone<T>(lock: string, work: () => Promise<T>): Promise<T> {
    const until: number = Date.now() + longest;
    for (;;) {
      try {
        const file: number = openSync(lock, "wx");
        writeSync(file, String(process.pid));
        closeSync(file);
        break;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        if (Date.now() > until || isLeft(lock) || (existsSync(lock) && Date.now() - statSync(lock).mtimeMs > longest)) rmSync(lock, { force: true });
        await sleep(200);
      }
    }
    try {
      return await work();
    } finally {
      rmSync(lock, { force: true });
    }
  }

  private async make(name: string, how: SignIn, path: string): Promise<Kept> {
    const context: BrowserContext = await this.browser.newContext();
    context.setDefaultTimeout(patience);
    context.setDefaultNavigationTimeout(2 * patience);
    this.made.add(name);
    try {
      await this.guard(context);
      const page: Page = await context.newPage();
      try {
        await how.signIn(page);
      } catch (error) {
        const { sentence, full } = whyOf(error);
        const left: string = /^https?:/.test(page.url()) ? ` It was left on ${pathOf(page.url())}.` : "";
        const said: string | undefined = await complaintOn(page);
        const empty: string = this.passwordsIn(context).length === 0 && (await hasPassword(page)) ? " No password was typed there: if it comes from the environment, the variable is not set." : "";
        // Whose account it is stays out of the picture, as everywhere.
        const picture: Buffer | undefined = await page.screenshot({ timeout: 2_000, mask: [page.locator("input, textarea")] }).catch(() => undefined);
        const failed = new SignInFailed(`Signing in "${name}" did not work.${said ? ` The page says “${said.replace(/\.$/, "")}”.` : ""}${empty} ${sentence}${left}\n${full}`);
        if (picture) Object.assign(failed, { picture, texts: await textsOn(page) });
        this.onFailed(failed);
        throw failed;
      }
      const stored: [string, string][] = await page.evaluate(() => Object.entries({ ...sessionStorage })).catch(() => []);
      const typed = this.passwordsIn(context).map((text) => {
        const salt: string = randomBytes(16).toString("hex");
        return { salt, hash: hashOf(text, salt) };
      });
      const state: Kept = {
        ...(await context.storageState({ indexedDB: true })),
        typed,
        ...(stored.length > 0 && { tab: { origin: new URL(page.url()).origin, stored } }),
      };
      if (state.cookies.length === 0 && state.origins.length === 0 && !state.tab) {
        throw new Error(`Signing in "${name}" left nothing in the browser. Let signIn wait until the app shows that it worked, such as await page.waitForURL("/account").`);
      }
      writeFileSync(path, JSON.stringify(state), { mode: 0o600 });
      return state;
    } finally {
      await context.close();
    }
  }

  /**
   * Looks at where a signed-in person's first page led. When that is a sign-in page, what was saved
   * has run out: they are signed in again if the flow says how, and the page is opened once more.
   */
  watchFirstLoad(name: string, page: Page, startOver: (name: string) => void): void {
    const how: string | SignIn | undefined = this.ways[name];
    if (how === undefined) return;
    const { goto } = page;
    let looked = false;
    /** Opens the page in a tab that holds what the tab of the sign-in held. */
    const open = async (...[url, options]: Parameters<Page["goto"]>) => {
      const { tab } = this.given.get(name) ?? {};
      const seed = tab && (await page.addInitScript((held) => {
        if (location.origin === held.origin) for (const [key, value] of held.stored) sessionStorage.setItem(key, value);
      }, tab));
      try {
        return await goto.call(page, url, options);
      } finally {
        await seed?.dispose().catch(() => undefined);
      }
    };
    page.goto = async (url, options) => {
      if (looked) return goto.call(page, url, options);
      looked = true;
      const loading = new Loading(page);
      const answer = await open(url, options);
      const isKept: boolean = !this.made.has(name);
      const landed: string | undefined = await signInPage(page, url, isKept ? loading : undefined, typeof how !== "string");
      loading.stop();
      if (landed === undefined) return answer;
      if (typeof how === "string") throw new Error(`The saved sign-in for "${name}" at ${how} has run out: ${pathOf(url)} led to the sign-in page ${landed}. Run the setup project again. ${howInstead}`);
      await this.renew(name, how, page);
      startOver(name);
      const second = await open(url, options);
      if ((await signInPage(page, url)) !== undefined) throw new Error(`"${name}" was signed in again, and ${pathOf(url)} still led to the sign-in page ${landed}.`);
      return second;
    };
  }

  private async renew(name: string, how: SignIn, page: Page): Promise<void> {
    const kept: Kept = await this.saved(name, how, true);
    this.given.set(name, kept);
    await page.context().setStorageState({ cookies: kept.cookies, origins: kept.origins });
  }
}

/** What a page asks its server for while it loads, and whether it was turned away. */
class Loading {
  refused = false;
  private readonly asked = new Set<Request>();

  constructor(private readonly page: Page) {
    page.on("request", this.began);
    page.on("requestfinished", this.ended);
    page.on("requestfailed", this.ended);
    page.on("response", this.answered);
  }

  stop(): void {
    this.page.off("request", this.began);
    this.page.off("requestfinished", this.ended);
    this.page.off("requestfailed", this.ended);
    this.page.off("response", this.answered);
  }

  private readonly began = (request: Request): void => {
    if (/^(fetch|xhr)$/.test(request.resourceType())) this.asked.add(request);
  };
  private readonly ended = (request: Request): void => void this.asked.delete(request);
  private readonly answered = (response: Response): void => {
    const own: boolean = /^(fetch|xhr|document)$/.test(response.request().resourceType());
    if (own && (response.status() === 401 || response.status() === 403)) this.refused = true;
  };

  /** Waits for the first answers, as the flow would have to. */
  async settled(): Promise<void> {
    const until: number = Date.now() + 1_500;
    while (this.asked.size > 0 && !this.refused && Date.now() < until) await sleep(25);
  }
}

function pathOf(url: string): string {
  return URL.canParse(url) ? new URL(url).pathname : (url.split(/[?#]/)[0] ?? url);
}

/** Whether a password is asked for, and whether it looks like signing in: with a name or an email beside it. */
async function asksIn(page: Page): Promise<"no" | "a password" | "a sign-in"> {
  const seen = await page
    .evaluate(() => {
      const shown = (selector: string): number => [...document.querySelectorAll(selector)].filter((each) => each.checkVisibility()).length;
      return { passwords: shown("input[type=password]"), names: shown("input:not([type]), input[type=text], input[type=email], input[type=tel]") };
    })
    .catch(() => undefined);
  if (!seen || seen.passwords === 0) return "no";
  return seen.passwords === 1 && seen.names === 1 ? "a sign-in" : "a password";
}

/**
 * The path of the sign-in page someone was sent to instead of the one they asked for. An app that
 * draws itself in the browser finds out only after its first answers, so `loading` is waited for.
 */
async function signInPage(page: Page, asked: string, loading?: Loading, canRetry = false): Promise<string | undefined> {
  const look = async (): Promise<string | undefined> => {
    const shows = await asksIn(page);
    if (shows === "no") return undefined;
    const landed: string = pathOf(page.url());
    // At the address that was asked for, a password field can also be the page's own.
    return landed !== pathOf(asked) || loading?.refused || (canRetry && loading && shows === "a sign-in") ? landed : undefined;
  };
  const now: string | undefined = await look();
  if (now !== undefined || !loading) return now;
  await loading.settled();
  const until: number = Date.now() + (loading.refused ? 2_000 : 1_000);
  for (;;) {
    const landed: string | undefined = await look();
    if (landed !== undefined || Date.now() > until) return landed;
    // Nothing was refused, and there is something on the page: it is the one that was asked for.
    if (!loading.refused && !(await isEmpty(page))) return undefined;
    await sleep(50);
  }
}

async function isEmpty(page: Page): Promise<boolean> {
  return page.evaluate(() => (document.body?.innerText.trim() ?? "") === "").catch(() => true);
}
