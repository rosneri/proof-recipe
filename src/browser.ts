import type { Browser, LaunchOptions } from "@playwright/test";

/** A browser of the tool's own, for work after the proofs. `like` is how the run's config starts one. */
export async function openBrowser(like: LaunchOptions = {}): Promise<Browser> {
  const { chromium } = await import("@playwright/test");
  const executablePath: string | undefined = process.env.PROOF_CHROMIUM || like.executablePath;
  return chromium.launch({ ...(like.channel && { channel: like.channel }), ...(like.args && { args: like.args }), ...(executablePath && { executablePath }) });
}
