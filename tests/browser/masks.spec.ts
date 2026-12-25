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
});

