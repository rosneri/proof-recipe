import type { BrowserContext, Request } from "@playwright/test";
import { carriedBy, looksRandom, namesSecret } from "./address.js";
import { unheard } from "./looks.js";
import type { Known } from "./sealed.js";

/** What would let someone in as an actor: cookies, stored tokens, sign-in headers, tokens in addresses. */
export class Session {
  private readonly known = new Map<string, Known>();
  /** Cookies that don't look like a sign-in, by name. */
  readonly notSearched = new Set<string>();

  constructor(private readonly safeParams: string[]) {}

  get secrets(): Known[] {
    return [...this.known.values()];
  }

  private add(value: string, name: string): void {
    if (value.length >= 8) this.known.set(value, { value, name, kind: "session" });
  }

  address(url: string): void {
    for (const { value, name } of carriedBy(url, this.safeParams)) this.add(value, name);
  }

  request(request: Request): void {
    const header: string | undefined = request.headers()["authorization"];
    if (header) this.add(header.replace(/^(bearer|basic|token)\s+/i, ""), "the Authorization header");
  }

  /** Reads what the context holds now. Signing out takes it away, so it is read at every moment of the flow. */
  async read(context: BrowserContext): Promise<void> {
    try {
      for (const { name, value, httpOnly } of await context.cookies()) {
        const plain: string = decoded(value);
        if (looksRandom(value) || looksRandom(plain) || (httpOnly && value.length >= 8)) this.add(value, `cookie "${name}"`);
        else this.notSearched.add(`cookie "${name}"`);
      }
    } catch {
      // The browser is gone, and its cookies with it.
    }
    for (const page of context.pages()) {
      try {
        const stored: [string, string][] = await soon(unheard(() => page.evaluate(() => [...Object.entries({ ...localStorage }), ...Object.entries({ ...sessionStorage })] as [string, string][])));
        for (const [name, value] of stored) for (const each of textsIn(value)) if (looksRandom(each) || namesSecret(name)) this.add(each, `"${name}" in the browser's storage`);
      } catch {
        // A page without storage of its own, or one that has closed.
      }
    }
  }
}

/** A page that is stuck does not hold up the flow. */
async function soon<T>(asked: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([asked, new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error("no answer")), 2_000)))]);
  } finally {
    clearTimeout(timer);
  }
}

function decoded(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** The texts in a stored value: itself, or the ones inside its JSON. */
function textsIn(value: string): string[] {
  try {
    const texts: string[] = [];
    JSON.parse(value, (_, each: unknown) => {
      if (typeof each === "string") texts.push(each);
      return each;
    });
    return texts;
  } catch {
    return [value];
  }
}
