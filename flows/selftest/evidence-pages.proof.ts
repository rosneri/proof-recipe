import { expect, test } from "../../src/proof";

/** Every kind of thing a page capture has to hold, so one proof exercises the whole capture. */
const page = `<!DOCTYPE html><html lang="en"><body style="font:20px system-ui;padding:30px">
<h1>Evidence</h1>
<label>Name <input id="name" aria-label="Name"></label>
<label>Password <input id="pass" type="password" aria-label="Password"></label>
<label>Code <input id="code" aria-label="Code" data-secret></label>
<label><input id="agree" type="checkbox" aria-label="Agree"> I agree</label>
<details id="more"><summary>More</summary><p>Hidden until opened</p></details>
<p id="secret" data-secret>Account 4242 4242</p>
<div id="host"></div>
<iframe srcdoc="<p style='font:16px system-ui'>Inside a frame</p>" width="240" height="50"></iframe>
<canvas id="gl" width="120" height="40"></canvas>
<script>
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = "<p>Inside a shadow root</p>";
  const c = gl.getContext("webgl"); c.clearColor(0.8, 0.3, 0.2, 1); c.clear(c.COLOR_BUFFER_BIT);
</script>
</body></html>`;

// Every check is captured, and what must not be stored is blanked.
test.use({ htmlMoments: "checks", htmlMask: ["[data-secret]"] });

test("a page is kept as HTML with its fields, frames and shadow roots", async ({ actors, proof }) => {
  const reader = await actors.open("reader");
  await reader.route("https://selftest.invalid/**", (route) =>
    route.fulfill({ contentType: "text/html", body: page }),
  );

  await proof.step("Open a page with every kind of content");
  await reader.goto("https://selftest.invalid/evidence");
  await proof.check("The heading shows", expect(reader.getByRole("heading", { name: "Evidence" })).toBeVisible());

  await proof.step("Fill in the fields");
  await reader.getByLabel("Name").fill("Ada");
  await reader.getByLabel("Password").fill("hunter2");
  await reader.getByLabel("Code").fill("123456");
  await reader.getByLabel("Agree").check();
  await reader.locator("#more summary").click();
  await proof.check("The name is typed", expect(reader.getByLabel("Name")).toHaveValue("Ada"));
  await proof.check("The details are open", expect(reader.locator("#more")).toHaveJSProperty("open", true));

  await proof.hint("The password and the masked fields are not stored in the capture");
  await proof.snapshot("The filled page, as HTML");
});
