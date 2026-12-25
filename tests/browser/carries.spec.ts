import { expect, test } from "@playwright/test";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prove, type Proven } from "./prove";
import { carriedSecrets as secret } from "./secrets";
import { html, startSite, type Site } from "./site";

/** What a player carries: nothing that was masked or typed as a password, and a word about the rest. */

const session = "s3ss10nZx81Kq90TvB";
let site: Site;
/** Sessions the server still knows. */
let live: Set<string>;
let signIns = 0;

const form = `<h1>Sign in</h1><form><label>Password <input type="password" id="p" style="width:300px"></label><button type="button" onclick="p.type='text'">Show</button><button>Sign in</button></form>
  <script>document.forms[0].onsubmit = async (event) => { event.preventDefault(); console.error("trying " + p.value); await fetch(location.origin + "/sign-in", { method: "POST" }); location.href = "/account"; };</script>`;

function setCookie(response: ServerResponse): void {
  signIns += 1;
  const id = `${session}${signIns}`;
  live.add(id);
  response.setHeader("set-cookie", [`sid=${id}; HttpOnly; Path=/`, "theme=dark; Path=/"]);
}

test.beforeEach(async () => {
  live = new Set();
  signIns = 0;
  site = await startSite((request, response, path) => {
    const sid: string | undefined = /sid=([^;]+)/.exec(request.headers.cookie ?? "")?.[1];
    if (request.method === "POST") {
      loggedOut = false;
      if (path === "/sign-in" && request.headers.referer?.endsWith("/spa")) {
        signIns += 1;
        return html(response, "ok");
      }
      setCookie(response);
      return html(response, "ok");
    }
    if (path.startsWith("/magic") || path === "/sign-in") return html(response, form);
    if (path === "/leak") {
      setCookie(response);
      return html(response, `<h1>Hello</h1><p>${encodeURIComponent(`${session}${signIns}`)}</p>`);
    }
    if (path === "/account" && guarded && !(sid && live.has(sid))) {
      response.writeHead(302, { location: "/sign-in" });
      return response.end();
    }
    if (path === "/me") {
      const isIn = request.headers.authorization === "Bearer tab-t0ken-91Kd82Lx55" && !loggedOut;
      response.writeHead(isIn ? 200 : 401).end();
      return;
    }
    if (path.startsWith("/echo?")) return html(response, `<h1>Account</h1><p>${path.slice(6)}</p>`);
    if (path === "/spa") return html(response, spa);
    return html(response, `<title>Code ${secret.code}</title><h1>Account</h1><p>Your code <b class="code">${secret.code}</b></p><p id="key">Key ${secret.key}</p><script>fetch(location.origin + "/api/x?key=${secret.key}&code=${secret.code}")</script>`);
  });
});
let guarded = false;
let loggedOut = false;

/** Draws itself in the browser, and finds out there whether someone is signed in. */
const spa = `<div id=app></div><script>
const app = document.getElementById("app");
const show = async () => {
  const token = sessionStorage.getItem("token");
  const answer = await fetch("/me", { headers: { authorization: "Bearer " + token } });
  if (answer.ok) return (app.innerHTML = "<h1>Account</h1>");
  setTimeout(() => {
    app.innerHTML = "<label>Email <input></label><label>Password <input type=password></label><button>Sign in</button>";
    app.querySelector("button").onclick = async () => {
      await fetch("/sign-in", { method: "POST", body: app.querySelector("[type=password]").value });
      sessionStorage.setItem("token", "tab-t0ken-91Kd82Lx55");
      show();
    };
  }, 100);
};
show();
</script>`;

test.afterEach(async () => {
  guarded = false;
  loggedOut = false;
  await site.close();
});

function everyText(folder: string): { file: string; text: string }[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(html|json|md)$/.test(file))
    .map((file) => ({ file, text: readFileSync(join(folder, file), "utf8") }));
}

test("no planted secret is left in any text it writes or prints", async ({ page }) => {
  const made: Proven = await prove("carries", {
    baseURL: site.origin.replace("//", "//staging:basic-Pw-77@"),
    use: `mask: [{ selector: ".code", name: "recovery code" }, { value: ${JSON.stringify(secret.key)}, name: "API key" }, ".never"], htmlMoments: "all"`,
  });
  const folder: string = made.folder!;
  // Playwright's own lines about a failure are its own. What the tool prints begins with the count.
  const ours: string = made.said.slice(made.said.lastIndexOf("2 proved, 2 failed."));
  const { password, variation, code, key, link, fragment, path } = secret;
  for (const each of [password, "hunter2", variation, code, key, link, fragment, path, "basic-Pw-77", session]) {
    for (const { file, text } of everyText(folder)) expect(text.includes(each), `${each} in ${file}`).toBe(false);
    if (each !== "hunter2") expect(ours.includes(each), `${each} in the terminal`).toBe(false);
  }
  expect(existsSync(join(folder, "parts"))).toBe(false);
  const { run } = made;
  expect(run!.flows.map((flow) => flow.verdict)).toEqual(["proved", "failed", "failed", "proved"]);
  expect(run!.flows[0]!.events.filter((event) => event.kind === "step")[1]!.text).toBe("Ada reads [hidden: recovery code] out loud");
  expect(run!.flows[0]!.visits![0]!.url).toBe(`${site.origin}/magic?token=…&step=…`);
  expect(run!.flows[3]!.scenario!.params).toEqual({ email: "ada@app.test", password: "[hidden]", apiKey: "[hidden]" });
  expect(made.said).toContain("Signed in: user.");
  expect(made.said).toContain("A mask that matched nothing: .never.");
  expect(made.said).toContain("Masked: recovery code (only on the pages of 3 proofs), API key (only on the pages of 3 proofs).");
  // Chromium's own page about an address that doesn't open shows all of it, so the recording has the token. Its headless shell shows an empty one.
  await page.goto(`http://127.0.0.1:1/?token=${link}`).catch(() => undefined);
  if ((await page.locator("body").innerText()).includes(link)) expect(made.said).toMatch(/✕ Not safe to send:\n {2}✕ "token" in an address is in “fails on an address with a token”: what is on screen at the fail/);
  else expect(made.said).toContain("No known secrets found in the text, or on the pages at each step and check.");
  expect(made.said).not.toMatch(/✕ .* is in “(?!fails on an address)/);
  expect(made.said).toContain('Not searched for, because they don\'t look like a sign-in: cookie "theme".');
});

test("a session in the page's text makes the file unsafe, and the command fails", async () => {
  const made: Proven = await prove("leaks", { baseURL: site.origin });
  expect(made.status).toBe(1);
  expect(made.run!.flows[0]!.verdict).toBe("proved");
  expect(made.said).toMatch(/✕ Not safe to send:\n {2}✕ cookie "sid" is in “a page that prints the session”: the page saved at [\d.]+ s, what is on screen at the check “It says hello”, what is on screen at the snapshot “The page”\./);
  expect(readFileSync(join(made.folder!, "index.html"), "utf8")).toContain("Not safe to send");
  const harmless: Proven = await prove("leaks", { baseURL: site.origin, reporter: `harmless: ['cookie "sid"']` });
  expect(harmless.status).toBe(0);
  expect(harmless.said).toContain('Called harmless by whoever ran it: cookie "sid".');
});

const signIn = `signedIn: { ada: { account: process.env.ACCOUNT, signIn: async (page) => { await page.goto("/sign-in"); await page.getByLabel("Password").fill("pa55-word-9"); await page.getByRole("button", { name: "Sign in" }).click(); await page.waitForURL("**/account"); } } }`;

test("a sign-in is saved for one address and one account, and made again when it has run out", async () => {
  guarded = true;
  // Beside the config, wherever the command is run.
  const kept = "test-results/.auth";
  const saved = (): string[] => (existsSync(kept) ? readdirSync(kept).filter((name) => name.includes(new URL(site.origin).port)) : []);
  const first: Proven = await prove("sign-ins", { baseURL: site.origin, use: signIn, env: { ACCOUNT: "ada@app.test" } });
  expect(first.said, first.said).toContain("Signed in: ada.");
  expect(first.status).toBe(0);
  expect(signIns).toBe(1);
  expect(saved()).toHaveLength(1);
  expect(statSync(join(kept, saved()[0]!)).mode & 0o077).toBe(0);
  expect(readFileSync(`${kept}/.gitignore`, "utf8")).toBe("*\n");

  const again: Proven = await prove("sign-ins", { baseURL: site.origin, use: signIn, env: { ACCOUNT: "ada@app.test" } });
  expect(signIns, "it was used again").toBe(1);
  expect(again.said).toContain("its password was not known, and not searched for: ada.");
  const told: Proven = await prove("sign-ins", { baseURL: site.origin, use: signIn, env: { ACCOUNT: "ada@app.test", ADA_PASSWORD: "pa55-word-9" } });
  expect(told.said, "the environment told it").not.toContain("not searched for: ada.");
  const another: Proven = await prove("sign-ins", { baseURL: site.origin, use: signIn, env: { ACCOUNT: "ada@app.test", DB_PASSWORD: "postgres-Local-1" } });
  expect(another.said, "that is another password").toContain("not searched for: ada.");
  await prove("sign-ins", { baseURL: site.origin, use: signIn, env: { ACCOUNT: "eve@app.test" } });
  expect(signIns, "another account signs in by itself").toBe(2);
  await prove("sign-ins", { baseURL: site.origin.replace("127.0.0.1", "localhost"), use: signIn, env: { ACCOUNT: "ada@app.test" } });
  expect(signIns, "and so does another address").toBe(3);

  live.clear();
  const renewed: Proven = await prove("sign-ins", { baseURL: site.origin, use: signIn, env: { ACCOUNT: "ada@app.test" } });
  expect(renewed.status, renewed.said).toBe(0);
  expect(signIns).toBe(4);
  expect(renewed.run!.flows[0]!.visits!.map((visit) => new URL(visit.url).pathname)).toEqual(["/account"]);
  expect(everyText(renewed.folder!).some(({ text }) => text.includes(session) || text.includes("pa55-word-9"))).toBe(false);
  for (const name of saved()) rmSync(join(kept, name));
});

test("a sign-in from a file stops the proof when it is for another address or has run out", async () => {
  guarded = true;
  const work: string = mkdtempSync(join(tmpdir(), "proof-state-"));
  const path: string = join(work, "ada.json");
  const cookie = (domain: string, expires: number): void => writeFileSync(path, JSON.stringify({ cookies: [{ name: "sid", value: `${session}0`, domain, path: "/", expires, httpOnly: true, secure: false, sameSite: "Lax" }], origins: [] }));
  const use = `signedIn: { ada: ${JSON.stringify(path)} }`;
  cookie("staging.app.test", -1);
  expect((await prove("sign-ins", { baseURL: site.origin, use })).said).toContain(`was made on staging.app.test, and this proof is of ${new URL(site.origin).host}`);
  const { port } = new URL(site.origin);
  writeFileSync(path, JSON.stringify({ cookies: [], origins: [{ origin: "http://127.0.0.1:1", localStorage: [{ name: "a", value: "b" }] }] }));
  expect((await prove("sign-ins", { baseURL: site.origin, use })).said).toContain(`was made on 127.0.0.1:1, and this proof is of 127.0.0.1:${port}`);
  cookie("127.0.0.1", 1_700_000_000);
  expect((await prove("sign-ins", { baseURL: site.origin, use })).said).toContain("has run out. Run the setup project again.");
  cookie("127.0.0.1", -1);
  expect((await prove("sign-ins", { baseURL: site.origin, use })).said).toContain("has run out: /account led to the sign-in page /sign-in.");
  const nobody: Proven = await prove("sign-ins", { baseURL: site.origin, use: signIn, env: { ACCOUNT: "" } });
  expect(nobody.said).toContain("signedIn.ada has no account. If it comes from the environment, the variable is not set.");
});

test("a sign-in that never ends stops soon, and says where it was left", async () => {
  const use = `signedIn: { ada: { account: "ada@app.test", signIn: async (page) => { await page.goto("/sign-in"); await page.getByRole("button", { name: "Log on" }).click({ timeout: 500 }); } } }`;
  const proven: Proven = await prove("sign-ins", { baseURL: site.origin, use });
  expect(proven.run!.flows[0]).toMatchObject({ verdict: "failed" });
  expect(proven.run!.flows[0]!.error).toMatch(/^Signing in "ada" did not work\. .*Log on.* It was left on \/sign-in\.$/);
});

test("a list of masks holds every one of them, however it is written", async () => {
  const proven: Proven = await prove("mask-lists", { baseURL: site.origin, use: `mask: [{ selector: ".code", name: "code" }, { value: "${secret.key}", name: "key" }]` });
  expect(proven.run!.flows.map((flow) => [flow.title, flow.carries?.masks]), proven.said).toEqual([
    ["first in the list", ["code", "key"]],
    ["one of a file", ["code", "key"]],
    ["one of the config", ["code", "key"]],
  ]);
  for (const { file, text } of everyText(proven.folder!)) for (const value of [secret.code, secret.key]) expect(text.includes(value), `${value} in ${file}`).toBe(false);
});

test("a sign-in that lives in the tab is kept, and made again when the page itself finds that it has run out", async () => {
  const use = `signedIn: { ada: { account: "ada-in-a-tab@app.test", signIn: async (page) => { await page.goto("/spa"); await page.getByLabel("Email").fill("ada"); await page.getByLabel("Password").fill("pa55-word-9"); await page.getByRole("button").click(); await page.getByRole("heading", { name: "Account" }).waitFor(); } } }`;
  const env = { WHERE: "/spa" };
  const first: Proven = await prove("sign-ins", { baseURL: site.origin, use, env });
  expect(first.status, first.said).toBe(0);
  expect(signIns).toBe(1);
  expect((await prove("sign-ins", { baseURL: site.origin, use, env })).status).toBe(0);
  expect(signIns, "it was used again").toBe(1);
  loggedOut = true;
  const renewed: Proven = await prove("sign-ins", { baseURL: site.origin, use, env });
  expect(renewed.status, renewed.said).toBe(0);
  expect(signIns, "and made again").toBe(2);
});

test("someone who was signed in another way is not called signed out", async () => {
  const work: string = mkdtempSync(join(tmpdir(), "proof-state-"));
  const path: string = join(work, "ada.json");
  const token = "k2V9x7Qm4Lp8Rt6Wz3Nc";
  const kept = JSON.stringify({ auth: JSON.stringify({ token }), theme: "dark" });
  writeFileSync(path, JSON.stringify({ cookies: [], origins: [{ origin: site.origin, localStorage: [{ name: "persist:root", value: kept }] }] }));
  const proven: Proven = await prove("sign-ins", { baseURL: site.origin, use: `storageState: ${JSON.stringify(path)}`, env: { WHERE: `/echo?${token}` } });
  expect(proven.said).toContain("The browser held a session, which may be a sign-in: ada.");
  expect(proven.said).not.toContain("Nobody was signed in");
  // The page says the token out loud, which is only known from two layers deep.
  expect(proven.said).toContain("Not safe to send");
});
