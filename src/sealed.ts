import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Secret } from "./hidden.js";

/**
 * How a worker tells the reporter which values must not end up in the player. They pass through a
 * file, so they are encrypted with a key that only this run's processes hold, and that is gone
 * when the run is.
 */

/** Set by the reporter for the workers it starts. */
export const sealingKey = "PROOF_KEY";

/** The sealed file's name among the parts of a proof. */
export const sealedName = "known.sealed";

export interface Known extends Secret {
  /** "hidden" ones are taken out of every text. "session" ones let someone in, and are searched for. */
  kind: "hidden" | "session";
}

export function newKey(): string {
  return randomBytes(32).toString("hex");
}

export function seal(known: Known[], key: string): Buffer {
  const start: Buffer = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), start);
  const body: Buffer = Buffer.concat([cipher.update(JSON.stringify(known), "utf8"), cipher.final()]);
  return Buffer.concat([start, cipher.getAuthTag(), body]);
}

export function unseal(sealed: Buffer, key: string): Known[] {
  const cipher = createDecipheriv("aes-256-gcm", Buffer.from(key, "hex"), sealed.subarray(0, 12));
  cipher.setAuthTag(sealed.subarray(12, 28));
  return JSON.parse(Buffer.concat([cipher.update(sealed.subarray(28)), cipher.final()]).toString("utf8")) as Known[];
}
