import type { Browser, BrowserContext, Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { looksRandom } from "./address.js";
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

const folder = ".auth";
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
function fileOf(name: string, account: string, baseURL: string | undefined): string {
  const who: string = createHash("sha256").update(`${account}\n${baseURL ?? ""}`).digest("hex").slice(0, 10);
  const plain = (text: string): string => text.replace(/[^\w.-]+/g, "-").slice(0, 40);
  return join(folder, `${plain(hostOf(baseURL))}-${plain(name)}-${who}.json`);
}

function ownFolder(): void {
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
function fromFile(name: string, path: string, baseURL: string | undefined): State {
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

export class SignedIn {
  constructor(
    private readonly browser: Browser,
    private readonly baseURL: string | undefined,
    private readonly ways: Record<string, string | SignIn>,
    /** Called with the context of a sign-in before anything is typed, so the password is known as one. */
    private readonly guard: (context: BrowserContext) => Promise<void>,
  ) {}

  private readonly made = new Set<string>();

  /** Whether this person started with a sign-in kept from before, so nobody typed their password now. */
  wasKept(name: string): boolean {
    return this.ways[name] !== undefined && !this.made.has(name);
  }

  /** What this person's browser starts with; undefined for someone who isn't signed in. */
  async stateOf(name: string): Promise<State | undefined> {
    const how: string | SignIn | undefined = this.ways[name];
    if (how === undefined) return undefined;
    return typeof how === "string" ? fromFile(name, how, this.baseURL) : this.saved(name, how, false);
  }

  private async saved(name: string, how: SignIn, again: boolean): Promise<State> {
    if (typeof how.signIn !== "function") throw new Error(`signedIn.${name} needs signIn: async (page) => { … }, or the path of a saved sign-in.`);
    if (typeof how.account !== "string" || how.account.trim() === "") throw new Error(`signedIn.${name} has no account. If it comes from the environment, the variable is not set.`);
    const path: string = fileOf(name, how.account, this.baseURL);
    const asked: number = Date.now();
    const usable = (): State | undefined => {
      if (!existsSync(path)) return undefined;
      const made: number = statSync(path).mtimeMs;
      // Two flows can find out at the same time that it has run out. The second takes what the first made.
      if (again ? made < asked : Date.now() - made > (how.freshFor ?? hour)) return undefined;
      const state = JSON.parse(readFileSync(path, "utf8")) as State;
      return isPast(state, hostOf(this.baseURL)) ? undefined : state;
    };
    const kept: State | undefined = usable();
    if (kept) return kept;
    ownFolder();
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

  private async make(name: string, how: SignIn, path: string): Promise<State> {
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
        throw new Error(`Signing in "${name}" did not work. ${sentence}${left}\n${full}`);
      }
      const state: State = await context.storageState();
      if (state.cookies.length === 0 && state.origins.length === 0) {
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
  watchFirstLoad(name: string, page: Page, startOver: () => void): void {
    const how: string | SignIn | undefined = this.ways[name];
    if (how === undefined) return;
    const { goto } = page;
    let looked = false;
    page.goto = async (url, options) => {
      const answer = await goto.call(page, url, options);
      if (looked) return answer;
      looked = true;
      const landed: string | undefined = await signInPage(page, url);
      if (landed === undefined) return answer;
      if (typeof how === "string") throw new Error(`The saved sign-in for "${name}" at ${how} has run out: ${pathOf(url)} led to the sign-in page ${landed}. Run the setup project again. ${howInstead}`);
      await this.renew(name, how, page);
      startOver();
      const second = await goto.call(page, url, options);
      if ((await signInPage(page, url)) !== undefined) throw new Error(`"${name}" was signed in again, and ${pathOf(url)} still led to the sign-in page ${landed}.`);
      return second;
    };
  }

  private async renew(name: string, how: SignIn, page: Page): Promise<void> {
    const { cookies, origins } = await this.saved(name, how, true);
    const context: BrowserContext = page.context();
    await context.clearCookies();
    await context.addCookies(cookies);
    const here: string = new URL(page.url()).origin;
    for (const { origin, localStorage: stored } of origins) {
      if (origin !== here) continue;
      await page.evaluate((all) => {
        localStorage.clear();
        for (const { name: key, value } of all) localStorage.setItem(key, value);
      }, stored);
    }
  }
}

function pathOf(url: string): string {
  return URL.canParse(url) ? new URL(url).pathname : (url.split(/[?#]/)[0] ?? url);
}

/** The path of the sign-in page someone was sent to instead of the one they asked for. */
async function signInPage(page: Page, asked: string): Promise<string | undefined> {
  const landed: string = pathOf(page.url());
  if (landed === pathOf(asked)) return undefined;
  const shows: boolean = await page
    .locator("input[type=password]")
    .first()
    .isVisible()
    .catch(() => false);
  return shows ? landed : undefined;
}
