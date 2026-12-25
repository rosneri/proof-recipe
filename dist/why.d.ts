import type { Why } from "./types.js";
export declare function plain(text: string): string;
/** `getByRole('button', { name: 'Save' })` → `the button “Save”`. Anything unusual stays as it is written. */
export declare function thingOf(locator: string): string;
/** Two texts that look the same but aren't: the first place they part, by name. */
export declare function hiddenDifference(expected: string, seen: string): string | undefined;
export declare function whyOf(error: unknown): Why;
