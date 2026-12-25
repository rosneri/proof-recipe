/** A browser of the tool's own, for work after the proofs. `like` is how the run's config starts one. */
export async function openBrowser(like = {}) {
    const { chromium } = await import("@playwright/test");
    const executablePath = process.env.PROOF_CHROMIUM || like.executablePath;
    return chromium.launch({ ...(like.channel && { channel: like.channel }), ...(like.args && { args: like.args }), ...(executablePath && { executablePath }) });
}
