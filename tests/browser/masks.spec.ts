import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { capturePage } from "../../src/capture.js";
import { Masks, type Mask } from "../../src/masking.js";

const secret = "7391-2048";

const page = `<!doctype html><title>Code ${secret}</title>
<style>.g::before{content:"${secret}"} p,div{margin:4px} .loud{-webkit-text-fill-color:red;color:red}</style>
<p id=plain class=s>${secret} <b class=loud>${secret}</b> <i style="position:absolute;left:500px">${secret}</i></p>
<div class=s style="display:contents">${secret} <b>${secret}</b></div>
<div class="s g">x</div>
<div class=s id=host></div><div class=s><div id=inner></div></div>
<div class=s><template shadowrootmode=open><b class=loud>${secret}</b></template></div>
<input class=s value="${secret}"><input class=s placeholder="${secret}"><textarea class=s>${secret}</textarea>
<select class=s><option>${secret}</option></select><button class=s id=button>${secret}</button>
<svg class=s width=100 height=20><text y=15>${secret}</text></svg><canvas class=s id=canvas width=100 height=20></canvas>
<iframe class=s srcdoc="${secret}" height=40></iframe>
<span class=s style="background:linear-gradient(red,blue);background-clip:text;-webkit-text-fill-color:transparent">${secret}</span>
<script>
for (const id of ["host","inner"]) document.getElementById(id).attachShadow({mode:"closed"}).innerHTML='<style>b{-webkit-text-fill-color:red}</style>${secret} <b>${secret}</b>';
document.getElementById("canvas").getContext("2d").fillText("${secret}",0,15);
document.adoptedStyleSheets = [];
document.getElementById("button").onclick = () => (document.title = "clicked");
</script>`;

async function opened(context: BrowserContext, html: string, mask: Mask[], headers: Record<string, string> = {}): Promise<{ page: Page; masks: Masks }> {
  const masks = new Masks(mask);
  await masks.onto(context);
  await context.route("http://app.test/**", (route) => route.fulfill({ contentType: "text/html", body: html, headers }));
  const one: Page = await context.newPage();
  await one.goto("http://app.test/");
  return { page: one, masks };
}

/** The colours in a picture of the page that are neither white nor the mask's own grey. */
async function colours(one: Page): Promise<number> {
  const png: Buffer = await one.screenshot();
  return one.context().newPage().then(async (reader) => {
    const count: number = await reader.evaluate(async (data) => {
      const image = await createImageBitmap(await (await fetch(data)).blob());
      const canvas = new OffscreenCanvas(image.width, image.height);
      const at = canvas.getContext("2d")!;
      at.drawImage(image, 0, 0);
      const { data: all } = at.getImageData(0, 0, image.width, image.height);
      let other = 0;
      for (let i = 0; i < all.length; i += 4) {
        const [r, g, b] = [all[i]!, all[i + 1]!, all[i + 2]!];
        if (!(r > 250 && g > 250 && b > 250) && !(r === 0x9a && g === 0xa0 && b === 0xa8)) other += 1;
      }
      return other;
    }, `data:image/png;base64,${png.toString("base64")}`);
    await reader.close();
    return count;
  });
}

test("a masked element shows nothing of itself, wherever its text is", async ({ context }) => {
  const plain = `<style>input,textarea,select,button{border:0 !important;appearance:none;resize:none;border-radius:0;outline:0}</style>`;
  const { page: one, masks } = await opened(context, page.replace("<style>", `${plain}<style>`), [{ selector: ".s", name: "code" }]);
  await expect(one.locator("#plain")).toBeVisible();
  expect(await colours(one)).toBe(0);
  await one.click("#button");
  await expect(one).toHaveTitle("clicked");
  expect([...masks.matched]).toEqual(["code"]);
  expect(masks.secrets.some((each) => each.value === secret)).toBe(true);
  const saved: string = await capturePage(one);
  expect(saved).not.toContain(secret);
});

test("masks hold on a page with a strict content policy", async ({ context }) => {
  const { page: one } = await opened(context, `<p class=s>${secret}</p>`, [".s"], { "content-security-policy": "default-src 'none'" });
  expect(await colours(one)).toBe(0);
});

test("a masked value is hidden in any text and field, also when it is split or comes later", async ({ context }) => {
  const { page: one, masks } = await opened(context, `<style>*{color:white;border:0 !important}</style><p id=a>73<b>91-20</b>48</p><p id=later></p><input id=f><div id=s></div>`, [{ value: secret, name: "code" }]);
  await one.evaluate((text) => {
    document.getElementById("later")!.innerHTML = `<span style="color:red">${text}</span>`;
    (document.getElementById("f") as HTMLInputElement).style.color = "red";
    (document.getElementById("f") as HTMLInputElement).value = text;
    const root = document.getElementById("s")!.attachShadow({ mode: "closed" });
    root.innerHTML = `<b style="-webkit-text-fill-color:red">${text}</b><input style="color:red;border:0" value="${text}">`;
  }, secret);
  expect(await colours(one)).toBe(0);
  expect([...masks.matched]).toEqual(["code"]);
  expect(await one.locator("#f").inputValue()).toBe(secret);
  const saved: string = await capturePage(one);
  expect(saved.replace(/<[^>]*>/g, "")).not.toContain(secret);
  expect(saved).not.toContain("91-20");
});

const places: Record<string, string> = {
  "selected text": `<p class=v>${secret}</p><script>getSelection().selectAllChildren(document.querySelector("p"))</script>`,
  "a selected field": `<input class=v value="${secret}" style="border:0;outline:0"><script>document.querySelector("input").select()</script>`,
  "a shadow of the text": `<p class=v style="text-shadow:0 20px red">${secret}</p>`,
  "text in an SVG": `<svg width=200 height=40><text class=v y=20 fill=red>${secret}</text></svg>`,
  "a list that stands open": `<select size=3 style="border:0;border-radius:0"><option>one</option><option class=v>${secret}</option></select>`,
  "a tooltip drawn from an attribute": `<style>[data-tip]::after{content:attr(data-tip);color:red}</style><p data-tip="${secret}"></p>`,
  "the words of a broken picture": `<img src="/none.png" alt="${secret}" width=200 height=40 style="color:red">`,
  "a soft hyphen and a line break": `<p>73&shy;91-20&shy;48</p><p style="color:red">7391-2\n  048</p><style>p{color:red}</style><p>73<br>91-2048</p>`,
  "one letter to a box": `<style>input{width:12px;border:0;outline:0;color:red}</style>${[...secret].map((each) => `<input maxlength=1 value="${each}">`).join("")}`,
  "a frame that runs no script": `<iframe sandbox srcdoc="<p class=v style='color:red'>${secret}</p>" style="border:0"></iframe>`,
  "a page that clears its highlights": `<p style="color:red">${secret}</p><script>setInterval(() => CSS.highlights.clear(), 5)</script>`,
  "an element moved into a frame": `<div id=x></div><iframe style="border:0"></iframe><p id=y style="color:red"></p><script>const x = document.getElementById("x"); x.attachShadow({mode:"open"}).innerHTML = "<b style='color:red'>${secret}</b>"; setTimeout(() => { document.querySelector("iframe").contentDocument.body.append(x); document.getElementById("y").textContent = "${secret}" }, 50)</script>`,
};
for (const [place, html] of Object.entries(places)) {
  test(`a masked value is covered in ${place}`, async ({ context }) => {
    const { page: one, masks } = await opened(context, `<!doctype html><style>*{caret-color:transparent}</style>${html}`, [{ value: secret, name: "code" }]);
    await one.waitForTimeout(150);
    await expect.poll(() => colours(one)).toBe(0);
    expect([...masks.matched]).toEqual(["code"]);
    expect((await capturePage(one)).replace(/<[^>]*>|\s|\u00ad/g, "")).not.toContain(secret);
  });
}

test("a masked value is covered in a window the page writes itself, and with forced colours", async ({ context }) => {
  const { page: one } = await opened(context, `<button>Print</button><script>document.querySelector("button").onclick = () => { const w = open(""); w.document.write("<p style='color:red'>${secret}</p>"); w.document.close(); }</script>`, [{ value: secret, name: "code" }]);
  const [print] = await Promise.all([context.waitForEvent("page"), one.click("button")]);
  await print.emulateMedia({ forcedColors: "active" });
  await expect.poll(() => colours(print)).toBe(0);
});

test("a common password is covered in its field, also when the page makes a new one to show it", async ({ context }) => {
  const { page: one, masks } = await opened(context, `<style>*{border:0 !important;outline:0;caret-color:transparent;color:red}</style><input type=password><p style="color:transparent">sunshine</p>`, []);
  await one.locator("input").pressSequentially("sunshine");
  await one.evaluate(() => {
    const field = document.querySelector("input")!;
    const shown = document.createElement("input");
    shown.value = field.value;
    field.replaceWith(shown);
  });
  await expect.poll(() => colours(one)).toBe(0);
  expect(masks.secrets.map((each) => each.value)).toEqual(["sunshine"]);
});

test("the page's own list of style sheets works as if there were no masks", async ({ context }) => {
  const { page: one } = await opened(context, `<p class=s>${secret}</p><i>x</i>`, [".s"]);
  const seen = await one.evaluate(() => {
    const before: number = document.adoptedStyleSheets.length;
    const mine = new CSSStyleSheet();
    mine.replaceSync("i { width: 77px; display: block }");
    document.adoptedStyleSheets.push(mine);
    const after: number = document.adoptedStyleSheets.length;
    const width: number = document.querySelector("i")!.offsetWidth;
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((each) => each !== mine);
    return { before, after, width, last: document.adoptedStyleSheets.length, same: document.adoptedStyleSheets === document.adoptedStyleSheets };
  });
  expect(seen).toEqual({ before: 0, after: 1, width: 77, last: 0, same: true });
  await one.evaluate(() => document.querySelector("i")!.remove());
  expect(await colours(one)).toBe(0);
});

test("a typed password stays hidden when it is shown, and on the next page", async ({ context }) => {
  const form = `<style>*{color:red}</style><label style="color:white">Password<input id=p type=password style="border:0;outline:0;caret-color:transparent"></label><p id=echo></p>`;
  const { page: one, masks } = await opened(context, form, []);
  await one.locator("#p").pressSequentially("hunter2-longer");
  await one.evaluate(() => {
    (document.getElementById("p") as HTMLInputElement).type = "text";
    document.getElementById("echo")!.textContent = (document.getElementById("p") as HTMLInputElement).value;
  });
  expect(await colours(one)).toBe(0);
  expect(masks.secrets).toEqual([{ value: "hunter2-longer", name: 'password field "Password"' }]);
  expect(await capturePage(one)).not.toContain("hunter2");
  await context.route("http://app.test/next", (route) => route.fulfill({ contentType: "text/html", body: `<p style="color:red">hunter2-longer</p>` }));
  await one.goto("http://app.test/next");
  await expect.poll(() => colours(one)).toBe(0);
});

test("a page written with setContent has its masks too", async ({ context }) => {
  const { page: one, masks } = await opened(context, "", [".s"]);
  await one.setContent(`<p class=s>${secret}</p><input type=password style="border:0;outline:0">`);
  expect(await colours(one)).toBe(0);
  await one.fill("input", "pa55word!");
  await expect.poll(() => masks.secrets.map((each) => each.value)).toContain("pa55word!");
});

test("masking changes nothing the page can measure", async ({ browser }) => {
  const sizes: string[] = [];
  for (const mask of [[], [".s"]]) {
    const context: BrowserContext = await browser.newContext();
    const { page: one } = await opened(context, page, mask);
    sizes.push(
      await one.evaluate(() => JSON.stringify([...document.querySelectorAll("*")].map((el) => [el.localName, el.attributes.length, ...Object.values(el.getBoundingClientRect().toJSON() as Record<string, number>)]))),
    );
    await context.close();
  }
  expect(sizes[1]).toBe(sizes[0]);
});

test("a mask that is written wrong is refused, in words", async ({ context }) => {
  await expect(new Masks(["[data-secret"]).onto(context)).rejects.toThrow('The mask "[data-secret" is not a CSS selector the browser can read');
  expect(() => new Masks([{ value: undefined as unknown as string, name: "API key" }])).toThrow('The mask "API key" has no value to hide. If it comes from the environment, the variable is not set.');
  expect(() => new Masks([{} as Mask])).toThrow("A mask is a CSS selector");
  expect(() => new Masks(".s" as unknown as Mask[])).toThrow('mask takes a list, such as mask: [".recovery-code"].');
});


test("a password is covered from the first frame it is shown in, also with a transition and on the next page", async ({ context }) => {
  const { page: one } = await opened(context, `<style>*{transition:all 2s;border:0 !important;outline:0;caret-color:transparent;color:red}</style><input type=password>`, []);
  await one.fill("input", "Maple-Rocket-52!");
  const firstFrame = await one.evaluate(
    () =>
      new Promise((done) => {
        const field = document.querySelector("input")!;
        field.type = "text";
        requestAnimationFrame(() => done(getComputedStyle(field).getPropertyValue("-webkit-text-security")));
      }),
  );
  expect(firstFrame).toBe("disc");
  const next = `<p>Password: Maple-Rocket-52!</p><script>requestAnimationFrame(() => { window.covered = CSS.highlights.get("proof-masked")?.size ?? 0; })</script>`;
  await context.route("http://app.test/next", (route) => route.fulfill({ contentType: "text/html", body: next }));
  for (let time = 0; time < 5; time += 1) {
    await one.goto("http://app.test/next");
    expect(await one.waitForFunction(() => (window as unknown as { covered?: number }).covered).then((each) => each.jsonValue())).toBe(1);
  }
});

test("a masked value is covered while it is typed", async ({ context }) => {
  const { page: one } = await opened(context, `<style>*{border:0 !important;outline:0;caret-color:transparent;color:red}</style><input>`, [{ value: "kr_prod_81Hs", name: "key" }]);
  await one.locator("input").pressSequentially("kr_p");
  expect(await colours(one)).toBe(0);
});

test("what a masked element says is covered wherever else it stands, but not the plain words of a masked card", async ({ context }) => {
  const { page: one } = await opened(context, `<div class=s><h2>Recovery code</h2><b>${secret}</b></div><p id=copied style="color:red"></p>`, [".s"]);
  await one.evaluate((text) => (document.getElementById("copied")!.textContent = `Copied ${text}`), secret);
  const covered = () => one.evaluate(() => [...CSS.highlights.get("proof-masked")!].filter((each) => document.getElementById("copied")!.contains(each.startContainer)).map(String));
  await expect.poll(covered).toEqual([secret]);
  await one.evaluate(() => (document.getElementById("copied")!.textContent = "Recovery code"));
  await expect.poll(covered).toEqual([]);
});
