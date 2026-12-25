/**
 * Addresses as they are written down: the path and the names of the parameters. Never a value, a
 * sign-in, or the part after "#", unless the flow says a parameter is safe to show.
 */

/** Stands where something was left out of an address. */
const gone = "…";

function kinds(text: string): number {
  return [/[a-z]/, /[A-Z]/, /\d/].filter((each) => each.test(text)).length;
}

function changes(text: string): number {
  return (text.match(/\d(?=[A-Za-z])|[A-Za-z](?=\d)/g) ?? []).length;
}

/** Whether a word is random letters and digits, such as a key, and not something a person wrote. */
export function looksRandom(word: string): boolean {
  if (/^eyJ[\w-]+\.[\w-]+/.test(word)) return true;
  if (/^[0-9a-f]{20,}$/i.test(word) && /\d/.test(word) && /[a-f]/i.test(word)) return true;
  if (word.length >= 16 && kinds(word) === 3 && !/^[A-Za-z]+-?\d{1,4}$/.test(word) && (changes(word) >= 2 || !/[-_.]/.test(word))) return true;
  return word.split(/[-_.~]/).some((part) => (part.length >= 16 && changes(part) >= 4) || (part.length >= 20 && kinds(part) >= 2 && changes(part) >= 2));
}

const uuid = /^([0-9a-f]{4})[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Words before a part that lets someone in: /reset/Kd82nVb5XqZt, /accept-invite/8h2kq5w9zt. */
const lettingIn = /^(accept|approve|magiclink|recover|recovery|reset|password|verify|verification|confirm|confirmation|activate|activation|invite|invites|invitation|invitations|magic|token|tokens|unsubscribe|join|share|shared|login|signin|sign-in|callback|session|sessions)$/i;

/** Whether this part of a path lets someone in, by itself or by the word before it. */
function isToken(part: string, before: string | undefined): boolean {
  if (looksRandom(part)) return true;
  if (/^[A-Za-z0-9_-]{8,}$/.test(part) && kinds(part) === 3 && changes(part) >= 4) return true;
  const words: string[] = before?.replace(/([a-z])([A-Z])/g, "$1-$2").split(/[-_.]/) ?? [];
  // "step-2" is not one, and nor is a year.
  return words.some((word) => lettingIn.test(word)) && part.length >= 6 && /\d/.test(part) && !/^(\d{4}|[A-Za-z]{3,}-\d{1,3})$/.test(part);
}

function pathPart(part: string, at = 0, all: string[] = []): string {
  let plain: string = part;
  try {
    plain = decodeURIComponent(part);
  } catch {
    // Kept as it is.
  }
  // An id: its beginning tells two pages apart and opens nothing.
  const id: string | undefined = uuid.exec(plain)?.[1];
  if (id !== undefined) return `${id}${gone}`;
  return isToken(plain, all[at - 1]) ? gone : part;
}

function parameters(query: string, shown: ReadonlySet<string>): string {
  const parts: string[] = query.split("&").filter((each) => each !== "").map((each) => {
    const at: number = each.indexOf("=");
    if (at === -1) return looksRandom(each) ? gone : each;
    const name: string = each.slice(0, at);
    return shown.has(name) ? each : `${looksRandom(name) ? gone : name}=${each.length === at + 1 ? "" : gone}`;
  });
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

/** Changes an address and leaves the full stop or colon of the sentence it stands in. */
function inSentence(address: string, change: (address: string) => string): string {
  let end: string = /[.,:;!]*$/.exec(address)?.[0] ?? "";
  // A bracket that was opened before the address closes after it.
  for (let last = address.at(-1 - end.length); last && ")]}".includes(last); last = address.at(-1 - end.length)) {
    const inside: string = address.slice(0, address.length - end.length);
    const opens: string = "([{"[")]}".indexOf(last)]!;
    if (inside.split(opens).length > inside.split(last).length - 1) break;
    end = `${last}${end}`;
    end = `${/[.,:;!]*$/.exec(address.slice(0, address.length - end.length))?.[0] ?? ""}${end}`;
  }
  return `${change(address.slice(0, address.length - end.length))}${end}`;
}

/** An address in its parts. The part after "#" has no use here. */
function split(address: string): { path: string; query: string | undefined } {
  const [before = ""] = address.split("#");
  const at: number = before.indexOf("?");
  return at === -1 ? { path: before, query: undefined } : { path: before.slice(0, at), query: before.slice(at + 1) };
}

export type Addresses = (text: string) => string;

/** One rule for every text: `shown` names the parameters whose values may be read. */
export function addressRule(shown: Iterable<string> = []): Addresses {
  const names = new Set(shown);
  const rest = (address: string): string => {
    const { path, query } = split(address);
    return `${path.split("/").map(pathPart).join("/")}${query === undefined ? "" : parameters(query, names)}`;
  };
  return (text) =>
    text
      // A whole address: https://ada:pw@host/path?name=value#part
      .replace(/\b([a-z][a-z0-9+.-]*:\/\/)(?:[^\s/?#"'<>@]*@)?([^\s/?#"'<>()[\]{}]*)([^\s"'<>]*)/gi, (_, scheme: string, host: string, more: string) =>
        more === "" ? `${scheme}${host}` : `${scheme}${host}${inSentence(more, rest)}`,
      )
      // One without its host: /path?name=value#part
      .replace(/(?<![\w:/.<…])\/[^\s"'<>]*/g, (all) => inSentence(all, rest));
}

/** The values an address carries: what `addressRule` leaves out, with what it is. */
export function carriedBy(url: string, shown: Iterable<string> = []): { value: string; name: string }[] {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [];
  }
  const names = new Set(shown);
  const read = (query: string): { value: string; name: string }[] => [...new URLSearchParams(query)].filter(([name, value]) => value !== "" && !names.has(name)).map(([name, value]) => ({ value, name: `"${name}" in an address` }));
  return [
    ...(parsed.password ? [{ value: decodeURIComponent(parsed.password), name: "the password in an address" }] : []),
    ...read(parsed.search),
    ...(parsed.hash.includes("=") ? read(parsed.hash.replace(/^#\/?/, "").replace(/^[^?]*\?/, "")) : []),
    ...parsed.pathname.split("/").filter((part, at, all) => isToken(part, all[at - 1])).map((value) => ({ value, name: "a part of an address" })),
  ].filter(({ value }) => looksRandom(value) || value.length >= 8 && /\d/.test(value) && /[a-z]/i.test(value));
}

const secretWords = new Set(["pass", "password", "passwd", "passphrase", "passcode", "pwd", "pw", "secret", "secrets", "token", "tokens", "jwt", "credential", "credentials", "otp", "pin", "cvv", "cvc", "ssn", "cookie", "bearer", "auth", "authorization", "signature"]);

/** Whether a field with this name holds something to keep: `apiKey`, `card_cvc`, `PASSWORD`. */
export function namesSecret(name: string): boolean {
  const words: string[] = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/);
  return words.some((word, at) => secretWords.has(word) || (word === "key" && /^(api|access|private|secret|encryption|signing|session|client|auth|service)$/.test(words[at - 1] ?? ""))) || /(password|apikey|secretkey|accesskey|privatekey|cardnumber|token)/.test(words.join("")) ;
}
