/** Keeps values that must not be read out of every text the tool writes. */

/** A value to keep out, and what a reader sees in its place. */
export interface Secret {
  value: string;
  /** What it is, never what it says: `recovery code`, `password field "Password"`. */
  name: string;
}

/**
 * Whether a value can be taken out of texts without taking words out with it. "Saved" or "2024"
 * stands in many sentences that have nothing to do with it, and "7391-2048" in none.
 */
export function hideable(value: string): boolean {
  const text: string = value.trim();
  if (text.length < 5) return false;
  if (/^\p{L}+$/u.test(text)) return text.length >= 14 || (text.length >= 8 && /\p{Ll}\p{Lu}/u.test(text));
  if (/^\d+$/.test(text)) return text.length >= 6;
  return text.length >= 6 || /[^\p{L}\p{N}\s]/u.test(text);
}

/**
 * Passwords and keys in the environment, where flows take them from. They are known also when nobody
 * types them this time, because a kept sign-in was used.
 */
export function fromEnvironment(names: (name: string) => boolean, env: Record<string, string | undefined> = process.env): Secret[] {
  return Object.entries(env).flatMap(([name, value]) => {
    const about: string = name.split("_").slice(-2).join("_");
    if (value === undefined || !names(about) || name === "PROOF_KEY" || /^\/|^[A-Za-z]:\\|:\/\//.test(value) || !hideable(value)) return [];
    return [{ value, name }];
  });
}

export function hiddenAs(name: string): string {
  return `[hidden: ${name}]`;
}

/** The value in another form of the same text: with its line breaks folded, or as an address writes it. */
function formsOf(value: string): string[] {
  const text: string = value.trim();
  return [...new Set([text, text.replace(/\s+/g, " "), JSON.stringify(text).slice(1, -1), encodeURIComponent(text)])].filter(hideable);
}

export class Hidden {
  private readonly names = new Map<string, string>();
  private pattern: RegExp | undefined;
  /** What holds a value too short or too common to take out of texts. */
  readonly left = new Set<string>();

  constructor(secrets: Iterable<Secret> = []) {
    for (const each of secrets) this.add(each);
  }

  add({ value, name }: Secret): void {
    if (value.trim() === "") return;
    if (!hideable(value)) {
      this.left.add(name);
      return;
    }
    for (const form of formsOf(value)) if (!this.names.has(form)) this.names.set(form, name);
    this.pattern = undefined;
  }

  /** The same for a saved page, where a name could end up inside its markup. */
  html(html: string): string {
    let clean: string = html;
    for (const value of [...this.names.keys()].sort((a, b) => b.length - a.length)) {
      for (const form of new Set([value, value.replaceAll("&", "&amp;").replaceAll("<", "&lt;"), value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;")])) clean = clean.replaceAll(form, "•••");
    }
    return clean;
  }

  text(text: string): string {
    if (this.names.size === 0) return text;
    // The longest first, so a value that holds another one goes as a whole.
    this.pattern ??= new RegExp([...this.names.keys()].sort((a, b) => b.length - a.length).map((each) => each.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("|"), "g");
    return this.withoutBeginnings(text.replace(this.pattern, (found) => hiddenAs(this.names.get(found) ?? "value")));
  }

  /** A text cut short can end in the beginning of a value: "Expected "eyJhbGciOi…". */
  private withoutBeginnings(text: string): string {
    if (!/…|\.\.\./.test(text)) return text;
    const parts: string[] = text.split(/(…|\.\.\.)/);
    for (let at = 0; at < parts.length - 1; at += 2) {
      for (const [value, name] of this.names) {
        const part: string = parts[at]!;
        const from: number = part.lastIndexOf(value.slice(0, 6));
        if (from !== -1 && value.length > part.length - from && value.startsWith(part.slice(from))) parts[at] = part.slice(0, from) + hiddenAs(name);
      }
    }
    return parts.join("");
  }
}

/** Fields that name a file or hold an id of the tool's own. No text rule is for them. */
export const ownFields: ReadonlySet<string> = new Set(["file", "shot", "html", "video", "extraVideos", "traceId", "at", "takenAt", "startedAt", "commit"]);

/** The same data with `change` made to every text in it. Names of fields stay. */
export function everyText<T>(data: T, change: (text: string) => string, key = ""): T {
  if (typeof data === "string") return (ownFields.has(key) ? data : change(data)) as T;
  if (Array.isArray(data)) return data.map((each) => everyText(each as unknown, change, key)) as T;
  if (data === null || typeof data !== "object") return data;
  return Object.fromEntries(Object.entries(data).map(([name, value]) => [name, everyText(value as unknown, change, name)])) as T;
}
