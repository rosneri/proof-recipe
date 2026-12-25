/** How the command ends, so that a script or an agent can tell what to do about it. */
export const exits = {
  proved: 0,
  /** A proof did not hold, never ran, or checked nothing. */
  failed: 1,
  /** The command, the config or a setting is wrong. Nothing was recorded. */
  mistake: 2,
  /** A secret was found in what was made. */
  unsafe: 3,
  /** There is no browser or no recorder to record with. */
  noBrowser: 4,
  /** The app doesn't answer. */
  noApp: 5,
} as const;

/** Something to put right before it can work, in a sentence. It is shown without a stack trace. */
export class Mistake extends Error {
  constructor(message: string, readonly exit: number = exits.mistake) {
    super(message);
    this.name = "Mistake";
    this.stack = message;
  }
}

/** How many letters differ. Two that changed places count as one. */
function apart(a: string, b: string): number {
  const rows: number[][] = [[...Array(b.length + 1).keys()]];
  for (let i = 1; i <= a.length; i += 1) {
    const row: number[] = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const swapped: boolean = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1];
      row[j] = Math.min(rows[i - 1]![j]! + 1, row[j - 1]! + 1, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1), ...(swapped ? [rows[i - 2]![j - 2]! + 1] : []));
    }
    rows.push(row);
  }
  return rows[a.length]![b.length]!;
}

/** What someone probably meant, or nothing when none is close. */
export function nearest(asked: string, all: Iterable<string>): string | undefined {
  const name: string = asked.toLowerCase();
  return [...all]
    .map((each) => ({ each, far: apart(name, each.toLowerCase()), of: Math.max(name.length, each.length, 1) }))
    .filter(({ far, of }) => far > 0 && far < 4 && far / of < 0.4)
    .sort((a, b) => a.far - b.far)[0]?.each;
}

/** Whether two letters changed places, one is missing or doubled, or an s was added: "maks", "msk", "masks". */
function isSlip(typed: string, meant: string): boolean {
  if (typed[0] !== meant[0]) return false;
  if (typed === `${meant}s`) return true;
  if (typed.length === meant.length) return [...typed].sort().join("") === [...meant].sort().join("") && apart(typed, meant) === 1;
  const [short, long] = typed.length < meant.length ? [typed, meant] : [meant, typed];
  const at: number = [...long].findIndex((letter, index) => letter !== short[index]);
  return long.length - short.length === 1 && long.slice(0, at) + long.slice(at + 1) === short && (long === meant || long[at] === long[at - 1]);
}

/**
 * The word that was surely meant, for names that may also be someone's own: "user" is not "use", nor "paid"
 * "unpaid". A long word may have a wrong letter or two; in a short one only a slip of the fingers counts.
 */
export function surelyMeant(typed: string, all: Iterable<string>): string | undefined {
  const name: string = typed.toLowerCase();
  return [...all].find((each) => {
    const meant: string = each.toLowerCase();
    if (each === typed) return false;
    const length: number = Math.min(name.length, meant.length);
    return name === meant || isSlip(name, meant) || (length > 5 && name[0] === meant[0] && apart(name, meant) <= (length > 7 ? 2 : 1));
  });
}

export function didYouMean(asked: string, all: Iterable<string>): string {
  const near: string | undefined = nearest(asked, all);
  return near === undefined ? "" : ` Did you mean ${near}?`;
}

/** Any of these words, or a sentence that says which there are. */
export function oneOf<T>(value: unknown, all: readonly T[], what: string): T {
  if (all.includes(value as T)) return value as T;
  const listed: string = all.map((each) => JSON.stringify(each)).join(", ").replace(/, ([^,]*)$/, " or $1");
  throw new Mistake(`${what} is ${listed}, not ${JSON.stringify(value) ?? String(value)}.${typeof value === "string" ? didYouMean(value, all.filter((each) => typeof each === "string").map((each) => `"${each as string}"`)) : ""}`);
}
