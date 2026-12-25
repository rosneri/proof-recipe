import { appendFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Page } from "@playwright/test";
import type { ServerRow } from "../../src/types";

/**
 * Harbor: the small app the self-test proves, so the example reads like a real project. Crew
 * members sign in, update their profile and an admin looks at the crew. It is a real local server
 * (a redirect is only followed against one) and every run starts it fresh, so a run never depends
 * on an earlier one: the same people, the same words, nothing that changes with the clock.
 */
interface Member {
  id: string;
  email: string;
  password: string;
  name: string;
  role: "member" | "admin";
  recoveryCode: string;
  notify: boolean;
}

export const people = {
  ada: { email: "ada@harbor.test", password: "correct-horse" },
  grace: { email: "grace@harbor.test", password: "battery-staple" },
} as const;

function crew(): Member[] {
  return [
    { id: "ada", email: people.ada.email, password: people.ada.password, name: "Ada", role: "member", recoveryCode: "7391-2048", notify: false },
    { id: "grace", email: people.grace.email, password: people.grace.password, name: "Grace", role: "admin", recoveryCode: "5520-1187", notify: true },
    { id: "lin", email: "lin@harbor.test", password: "unused", name: "Lin", role: "member", recoveryCode: "1043-9921", notify: false },
  ];
}

const styles = `body{font:20px system-ui;margin:0;color:#1d2433}header{display:flex;justify-content:space-between;
padding:14px 40px;background:#16324f;color:#fff}main{padding:28px 40px;max-width:720px}label{display:block;margin:12px 0 4px}
input:not([type=checkbox]){font:inherit;padding:6px 8px;width:320px;max-width:100%;box-sizing:border-box}
button{font:inherit;padding:6px 16px;margin:12px 8px 0 0}nav button{margin:0 8px 16px 0}
header a{color:inherit}#outcome,#problem{min-height:1.5em}#problem{color:#b3261e}`;

function page(title: string, who: string, body: string): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width"><style>${styles}</style></head><body>
<header><strong>Harbor</strong><span>Signed in as <span id="who">${who}</span> · <a href="/sign-out">Sign out</a></span></header><main>${body}</main></body></html>`;
}

function signInPage(): string {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Sign in</title>
<meta name="viewport" content="width=device-width"><style>${styles}</style></head><body><main>
<h1>Sign in to Harbor</h1>
<form id="form"><label for="email">Email</label><input id="email" type="email">
<label for="password">Password</label><input id="password" type="password">
<p id="problem" role="alert"></p><button type="submit">Sign in</button></form>
<script>
form.onsubmit = async (event) => {
  event.preventDefault();
  const response = await fetch("/api/session", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: email.value, password: password.value }) });
  if (response.ok) location.assign("/welcome");
  else problem.textContent = (await response.json()).error;
};
</script></main></body></html>`;
}

function accountPage(member: Member): string {
  return page(
    "Profile",
    member.name,
    `<h1>Profile</h1>
<form id="form">
  <label for="display">Display name</label><input id="display" value="${member.name}">
  <label for="email">Email</label><input id="email" value="${member.email}" readonly>
  <label for="code">Recovery code</label><input id="code" aria-label="Recovery code" value="${member.recoveryCode}" data-secret>
  <label for="confirm">Confirm password</label><input id="confirm" type="password" aria-label="Confirm password">
  <label><input id="notify" type="checkbox" aria-label="Email me about new crew"${member.notify ? " checked" : ""}> Email me about new crew</label>
  <details id="advanced"><summary>Advanced</summary><p>Your profile id is ${member.id}.</p></details>
  <button type="submit">Save</button>
</form>
<p id="outcome" role="status"></p>
<canvas id="avatar" width="96" height="48" aria-label="Avatar"></canvas>
<div id="security"></div>
<iframe title="Help" srcdoc="<p style='font:16px system-ui'>Need a hand? Crew support answers within a day.</p>" width="360" height="56"></iframe>
<script>
  const gl = avatar.getContext("webgl"); gl.clearColor(0.09, 0.45, 0.62, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  security.attachShadow({ mode: "open" }).innerHTML = "<p>Two-step sign-in is on</p>";
  form.onsubmit = async (event) => {
    event.preventDefault();
    const response = await fetch("/api/profile", { method: "PUT", headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: display.value, notify: notify.checked }) });
    const body = await response.json();
    if (response.ok) { who.textContent = body.name; display.value = body.name; outcome.textContent = "Saved"; }
    else outcome.textContent = body.error;
  };
</script>`,
  );
}

function adminPage(members: Member[]): string {
  const rows = members.map((m) => `<li data-member="${m.id}">${m.name} (${m.role})</li>`).join("");
  return page(
    "Crew",
    "Grace",
    `<h1>Crew admin</h1>
<nav><button id="go-crew">Crew</button><button id="go-billing">Billing</button></nav>
<section id="crew"><h2>Crew</h2><ul>${rows}</ul></section>
<section id="billing" hidden><h2>Billing</h2><p>Invoices are issued per member.</p></section>
<script>
  const show = (name) => { crew.hidden = name !== "crew"; billing.hidden = name !== "billing"; };
  document.getElementById("go-crew").onclick = () => { history.pushState({}, "", "/admin/crew"); show("crew"); };
  document.getElementById("go-billing").onclick = () => { history.pushState({}, "", "/admin/billing"); show("billing"); };
  if (location.pathname === "/admin/billing") show("billing");
</script>`,
  );
}

export interface Harbor {
  origin: string;
  close: () => Promise<void>;
}

/** Where Harbor listens: the address the run is told to prove, so its requests are tagged and its commit is found. */
function portOf(address: string | undefined): number {
  return address?.startsWith("http://127.0.0.1:") ? Number(new URL(address).port) : 0;
}

let asked = 0;

/** What one request did, written down for the server lane as a real app would (see harbor-trail.ts). */
function recorder(request: IncomingMessage): (row: Omit<ServerRow, "at">) => void {
  const started: number = Date.now();
  const traceId: string | undefined = /^00-([0-9a-f]{32})-/.exec(String(request.headers.traceparent ?? ""))?.[1];
  asked += 1;
  const requestId = `${process.pid}-${asked}`;
  return (row) => {
    if (!process.env.HARBOR_LOG) return;
    const done: ServerRow = { at: new Date().toISOString(), requestId, ...(traceId && { traceId }), milliseconds: Date.now() - started, ...row };
    appendFileSync(process.env.HARBOR_LOG, `${JSON.stringify(done)}\n`);
  };
}

export async function startHarbor(): Promise<Harbor> {
  const members: Member[] = crew();
  const find = (id: string | undefined): Member | undefined => members.find((m) => m.id === id);
  const whoIs = (request: IncomingMessage): Member | undefined =>
    find(/(?:^|; )harbor=([a-z]+)/.exec(request.headers.cookie ?? "")?.[1]);

  const body = (request: IncomingMessage): Promise<Record<string, unknown>> =>
    new Promise((resolve) => {
      let text = "";
      request.on("data", (chunk: Buffer) => (text += chunk));
      request.on("end", () => resolve(text ? (JSON.parse(text) as Record<string, unknown>) : {}));
    });
  const json = (response: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}): void => {
    response.writeHead(status, { "content-type": "application/json", ...headers });
    response.end(JSON.stringify(value));
  };
  const redirect = (response: ServerResponse, to: string): void => {
    response.writeHead(302, { location: to });
    response.end();
  };
  const html = (response: ServerResponse, text: string): void => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end(text);
  };

  const server: Server = createServer(async (request, response) => {
    const path: string = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const me: Member | undefined = whoIs(request);
    const did = recorder(request);
    const who = me && { actor: me.id };

    if (path === "/api/session" && request.method === "POST") {
      const { email, password } = await body(request);
      const found: Member | undefined = members.find((m) => m.email === email && m.password === password);
      did({ name: "session.create", effect: "write", outcome: found ? "ok" : "refused", ...(found && { actor: found.id }) });
      if (!found) return json(response, 401, { error: "That email and password do not match" });
      did({ name: "sign_in_email.queue", effect: "system", outcome: "ok" });
      return json(response, 200, { id: found.id }, { "set-cookie": `harbor=${found.id}; Path=/` });
    }
    if (path === "/api/profile" && request.method === "PUT") {
      if (!me) return json(response, 401, { error: "Sign in first" });
      const { name, notify } = await body(request);
      const trimmed: string = String(name ?? "").trim();
      if (trimmed.length < 1 || trimmed.length > 24) {
        did({ name: "profile.update", effect: "write", outcome: "refused", ...who, detail: { reason: "length" } });
        return json(response, 422, { error: "Display names are 1 to 24 characters" });
      }
      me.name = trimmed;
      me.notify = Boolean(notify);
      did({ name: "profile.update", effect: "write", outcome: "ok", ...who });
      return json(response, 200, { name: me.name });
    }
    if (path.startsWith("/api/invoices/")) {
      did({ name: "invoice.read", effect: "read", outcome: me?.role === "admin" ? "failed" : "refused", ...who });
      if (me?.role !== "admin") return json(response, 403, { error: "Admins only" });
      return json(response, 404, { error: `No invoice for ${path.split("/").pop()}` });
    }

    if (path === "/") return redirect(response, "/start");
    if (path === "/sign-out") {
      response.writeHead(302, { location: "/sign-in", "set-cookie": "harbor=; Path=/; Max-Age=0" });
      return void response.end();
    }
    if (path === "/sign-in") return html(response, signInPage());
    if (path === "/welcome") return redirect(response, "/start");
    if (path === "/start") return redirect(response, me?.role === "admin" ? "/admin/crew" : "/account");
    if (!me) return redirect(response, "/sign-in");
    if (path === "/account") {
      did({ name: "profile.read", effect: "read", outcome: "ok", ...who });
      return html(response, accountPage(me));
    }
    if (path === "/admin/crew" || path === "/admin/billing") {
      did({ name: "crew.list", effect: "read", outcome: me.role === "admin" ? "ok" : "refused", ...who });
      return me.role === "admin" ? html(response, adminPage(members)) : redirect(response, "/account");
    }
    response.writeHead(404, { "content-type": "text/plain" });
    response.end("Not found");
  });

  await new Promise<void>((resolve) => server.listen(portOf(process.env.PROOF_BASE_URL), "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("Harbor did not bind a port.");
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

/** Fills the sign-in form and submits it (the steps and checks around it belong to the flow). */
export async function fillSignIn(page: Page, who: { email: string; password: string }): Promise<void> {
  await page.getByLabel("Email").fill(who.email);
  await page.getByLabel("Password").fill(who.password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
