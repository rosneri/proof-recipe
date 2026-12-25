import { expect, test } from "@playwright/test";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { prove } from "./prove";
import { html, startSite, type Site } from "./site";

/** What a run says about itself is so: about the picture, the secrets on it, and why it failed. */

const key = ["LV", "k3y", "9fQ2x7Zt4bWc"].join("-");
const session = ["tk", "Zq81mWv7", "Lr40xBn2Ks"].join("_");
let site: Site;
let paid = false;
let live = 0;

const signIn = `<body style="background: rgb(0, 0, 200)"><h1>Sign in</h1><div>v ${key}</div><form><input type="password"><button>Sign in</button></form><p role="alert" hidden>Wrong email or password.</p>
  <script>document.forms[0].onsubmit = async (event) => { event.preventDefault(); const { ok } = await fetch("/sign-in", { method: "POST", body: document.querySelector("input").value }); if (ok) location.href = "/account"; else document.querySelector("p").hidden = false; };</script>`;

test.beforeEach(async () => {
  paid = false;
  site = await startSite((request, response, path) => {
    if (path === "/pay") paid = true;
    if (path === "/stop") return void site.close();
    if (path === "/state") return html(response, paid ? "paid" : "open");
    if (path === "/sign-in" && request.method === "POST") {
      let body = "";
      request.on("data", (each: Buffer) => (body += each.toString())).on("end", () => {
        response.writeHead(body === "right-one-41" ? 200 : 401, body === "right-one-41" ? { "set-cookie": `sid=${(live += 1)}` } : {}).end();
      });
      return;
    }
    if (path === "/sign-in") return html(response, signIn);
    if (path === "/account" && !request.headers.cookie?.includes(`sid=${live}`)) return void response.writeHead(302, { location: "/sign-in" }).end();
    if (path === "/account") return html(response, "<h1>Account</h1>");
    if (path === "/public") return html(response, `<h1>${request.headers.cookie?.includes(`sid=${live}`) ? "Hello" : "Sign in"}</h1><input aria-label="Card">`);
    if (path === "/token") return html(response, `<h1>Token</h1><p>${session}</p><script>localStorage.setItem("token", "${session}")</script>`);
    if (path === "/later") return html(response, `<h1>Later</h1><p>${session}</p><button onclick="this.previousElementSibling.remove(); fetch('/state', { headers: { authorization: 'Bearer ${session}' } }).then(() => { this.textContent = 'Sent'; })">Send</button>`);
    if (path === "/invoice") {
      return html(response, `<h1>open</h1><script>setInterval(async () => { const now = await (await fetch("/state")).text(); document.querySelector("h1").textContent = now; document.body.style.background = now === "paid" ? "rgb(200, 0, 0)" : "rgb(0, 120, 0)"; }, 10)</script>`);
    }
    return html(response, `<h1>Settings</h1><p>API key: <b>LV-k3y-<i>9fQ2x7Zt4bWc</i></b></p>`);
  });
});
test.afterEach(() => site.close());

test("the recording stands on what a check saw, also when the change came from elsewhere", async ({ page }) => {
  const { folder, status, said } = await prove("told", { baseURL: site.origin, args: ["--grep", "from elsewhere"] });
  expect(status, said).toBe(0);
  await page.goto(`file://${join(folder!, "index.html")}`);
  const colour = async (): Promise<string> => {
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const film = [...document.querySelectorAll<HTMLVideoElement>(".screen video")].find((each) => !each.hidden)!;
      const canvas = Object.assign(document.createElement("canvas"), { width: film.videoWidth, height: film.videoHeight });
      const context = canvas.getContext("2d")!;
      context.drawImage(film, 0, 0);
      const [red = 0, green = 0] = context.getImageData(canvas.width / 2, canvas.height - 40, 1, 1).data;
      return red > green ? "red" : "green";
    });
  };
  expect(await colour()).toBe("green");
  expect(await colour()).toBe("red");
});

test("a secret of this machine on screen makes the player unsafe, unless it is masked", async () => {
  const env = { SETTINGS_API_KEY: key };
  const [shown, masked] = await Promise.all([
    prove("told", { baseURL: site.origin, env, args: ["--grep", "a key on screen"] }),
    prove("told", { baseURL: site.origin, env, args: ["--grep", "a key on screen"], use: `mask: ["b"]` }),
  ]);
  expect(shown.status).toBe(1);
  expect(shown.said).toContain("Not safe to send");
  expect(shown.said).toMatch(/SETTINGS_API_KEY.* is in “a key on screen”: what is on screen at the check “The settings show”/);
  expect(readFileSync(join(shown.folder!, "run.json"), "utf8")).not.toContain(key);
  expect(masked.status, masked.said).toBe(0);
});

test("a token on screen is found at the first check, and also when it shows itself to be one later", async () => {
  const [kept, later] = await Promise.all(["a kept token", "a token used later"].map((name) => prove("told", { baseURL: site.origin, args: ["--grep", name] })));
  expect(kept!.said).toMatch(/"token" in the browser's storage.*what is on screen at the check “The token shows”/);
  expect(later!.said).toMatch(/Authorization header.*what is on screen at the step “Look”/);
});

test("a test with an address of its own is told of that address", async () => {
  const other: Site = await startSite((_request, response) => html(response, "<h1>Settings</h1>"));
  const { run, said } = await prove("told", { baseURL: "http://127.0.0.1:48123", env: { OTHER_ADDRESS: other.origin }, args: ["--grep", "another app"] });
  await other.close();
  expect(run!.flows[0]!.verdict, said).toBe("proved");
  expect(run!.baseUrl).toBe(other.origin);
});

const member = (password: string): string => `signedIn: { member: { account: "ada", signIn: async (page) => { page.setDefaultTimeout(900); await page.goto("/sign-in"); await page.locator("input").fill(${JSON.stringify(password)}); await page.getByRole("button").click(); await page.waitForURL("**/account", { timeout: 900 }); } } }`;

test("a sign-in that is refused says what its page said, and shows it", async ({ page }) => {
  const wrong = await prove("told", { baseURL: site.origin, env: { SETTINGS_API_KEY: key }, args: ["--grep", "two people"], use: member("wrong-one-77") });
  const [failed] = wrong.run!.flows;
  expect(failed!.error).toContain('Signing in "member" did not work. The page says “Wrong email or password”.');
  expect(JSON.stringify(failed!.carries!.onScreen)).toContain("what is on screen at the fail “Signing in");
  const picture: string = readFileSync(join(wrong.folder!, failed!.events.at(-1)!.shot!)).toString("base64");
  const corner = await page.evaluate(async (data) => {
    const image = Object.assign(new Image(), { src: `data:image/png;base64,${data}` });
    await image.decode();
    const context = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }).getContext("2d")!;
    context.drawImage(image, 0, 0);
    return [...context.getImageData(image.width - 5, image.height - 5, 1, 1).data];
  }, picture);
  expect(corner).toEqual([0, 0, 200, 255]);
  const unset = await prove("told", { baseURL: site.origin, args: ["--grep", "two people"], use: member("") });
  expect(unset.run!.flows[0]!.error).toContain("No password was typed there: if it comes from the environment, the variable is not set.");
});

test("signing in anew keeps what others did before", async () => {
  // Kept beside the config, which this shares with other tests.
  const auth: string = join(process.cwd(), "test-results", ".auth");
  const before = new Set(existsSync(auth) ? readdirSync(auth) : []);
  await prove("told", { baseURL: site.origin, args: ["--grep", "two people"], use: member("right-one-41") });
  live += 1; // The server has forgotten the session that was kept.
  const { run, said } = await prove("told", { baseURL: site.origin, args: ["--grep", "two people"], use: member("right-one-41") });
  expect(run!.flows[0]!.verdict, said).toBe("proved");
  expect(run!.flows[0]!.visits!.map(({ actor, step }) => [actor, step])).toEqual([["guest", 0], ["member", 1]]);
  for (const name of existsSync(auth) ? readdirSync(auth) : []) if (!before.has(name)) rmSync(join(auth, name), { force: true });
});

test("a proof that failed on a kept sign-in says so, and the next one signs in anew", async () => {
  const use: string = member("right-one-41").replace("ada", "grace");
  await prove("told", { baseURL: site.origin, args: ["--grep", "two people"], use });
  live += 1;
  const args: string[] = ["--grep", "a page for everyone"];
  const failed = await prove("told", { baseURL: site.origin, args, use });
  expect(failed.run!.flows[0]!.error).toMatch(/member came in with a sign-in kept from just before: if the app has forgotten it, running again helps/);
  const again = await prove("told", { baseURL: site.origin, args, use });
  expect(again.run!.flows[0]!.verdict, again.said).toBe("proved");
});

test("a secret in the flow's own words is not told where it is said to be", async () => {
  const env = { SETTINGS_API_KEY: key };
  const { run, said, folder, status } = await prove("told", { baseURL: site.origin, env, args: ["--grep", "says a key"] });
  expect(status).toBe(1);
  expect(said).toMatch(/what is on screen at the hint “It is \[hidden: SETTINGS_API_KEY\]”/);
  expect(JSON.stringify(run) + said + readFileSync(join(folder!, "summary.md"), "utf8")).not.toContain(key);
  expect(readFileSync(join(folder!, "summary.md"), "utf8")).toMatch(/^\*\*Not safe to send:\*\* SETTINGS_API_KEY is in/m);
  const clean = await prove("told", { baseURL: site.origin, env, args: ["--grep", "a value typed"], reporter: `into: ${JSON.stringify(folder)}` });
  expect(clean.status, clean.said).toBe(1);
  expect(clean.run!.flows[0]!.carries!.signedIn).toEqual([]);
});

test("a setting misspelt in a flow stops it", async () => {
  const { said, status } = await prove("typo", { baseURL: site.origin });
  expect(status).toBe(1);
  expect(said).toContain("There is no setting maks. Did you mean mask?");
});

test("an app that stopped is named as the reason, and so is a known bug", async () => {
  const known = await prove("told", { baseURL: site.origin, args: ["--grep", "the plan is shown"] });
  expect(known.status, known.said).toBe(0);
  const [tablet, broken] = known.run!.flows;
  expect(tablet!.scenario).toMatchObject({ name: "tablet", title: "Tablet Mode", description: "The same on a tablet." });
  expect(broken!.error).toMatch(/^Known bug 12\. “The plan shows” did not hold/);
  const gone = await prove("told", { baseURL: site.origin, args: ["--grep", "goes away"] });
  expect(gone.run!.flows[0]!.error).toMatch(/^The app stopped answering while this ran\. “It is saved” did not hold/);
});
