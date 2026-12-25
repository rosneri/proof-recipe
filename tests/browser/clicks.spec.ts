import { expect, test, type Page } from "@playwright/test";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { clockOf } from "../../src/clock";
import type { ProvenFlow } from "../../src/types";
import { bitsOf } from "./clock";
import { prove, type Proven } from "./prove";
import { html, startSite, type Site } from "./site";

/** Where a click lands is known without touching the page, and the viewer is shown it. */

let site: Site;
let proven: Proven;
/** Each row has a colour of its own, and is black for a moment once its button was pressed. */
const colourOf = (row: number): [number, number, number] => [(row % 4) * 70 + 30, Math.floor(row / 4) * 70 + 30, 140];
const rowOf = (row: number, more = ""): string => `<div style="height:200px;background:rgb(${colourOf(row).join()});${more}"><button style="margin:80px 0 0 150px;width:120px;height:30px;border:0;background:none;color:#fff" onclick="press(this)">Row ${row}</button></div>`;
const pressing = `<script>const pressed=()=>{const s=(window.opener||window).document.querySelector("[role=status]");if(s)s.textContent=+s.textContent+1};function press(b){const d=b.parentNode,was=d.style.background;d.style.background="#000";setTimeout(()=>d.style.background=was,100);pressed()}</script>`;
const place = (left: number, top: number, width = 120, height = 30): string => `position:absolute;box-sizing:border-box;left:${left}px;top:${top}px;width:${width}px;height:${height}px`;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  site = await startSite((_request, response, path) => {
    if (path === "/receipt") return html(response, `<!doctype html><script>let wrong = "none"; addEventListener("error", (event) => (wrong = event.message)); setInterval(() => (document.querySelector("[data-testid=errors]").textContent = wrong), 50)</script><p data-testid="errors" style="${place(20, 140)}"></p><button style="${place(20, 20)}" onclick="document.querySelector('[role=status]').textContent='printed'">Print</button><p role="status" style="${place(20, 80)}">new</p>`);
    if (path === "/card") return html(response, `<body style="margin:0"><label>Card <input style="${place(10, 10)}"></label><button style="${place(10, 50)}" onclick="document.querySelector('[role=status]').textContent='paid'">Pay</button><p role="status" style="${place(10, 90)}">new</p>`);
    if (path === "/row9") return html(response, `<body style="margin:0">${rowOf(9)}${pressing}`);
    if (path === "/row2") return html(response, `<body style="margin:0">${rowOf(2)}${pressing}`);
    if (path === "/rows")
      return html(response, `<body style="margin:0">${pressing}<p role="status" style="position:fixed;right:10px;top:0">0</p><button style="position:fixed;right:10px;top:60px" onclick="open('/row2','_blank','width=500,height=400')">Window</button>
${Array.from({ length: 16 }, (_, row) => rowOf(row)).join("")}<iframe src="${site.origin.replace("127.0.0.1", "localhost")}/row9" style="width:600px;height:200px;border:9px solid;padding:3px"></iframe>
<script>document.querySelectorAll("button").forEach((b)=>b.textContent==="Row 7"&&b.addEventListener("click",()=>setTimeout(()=>{const p=document.createElement("div");p.style="position:fixed;left:300px;top:100px;width:400px;height:300px;background:rgb(${colourOf(5).join()})";p.innerHTML='<button style="margin:100px;border:0;background:none">Agree</button>';p.firstChild.onclick=()=>{pressed();p.remove()};document.body.append(p)},40)))</script>`);
    if (path === "/busy")
      return html(response, `<body style="margin:0;background:#c00"><a href="/slow">Go on</a><div id="n" style="font:99px monospace"></div>${"<i style='display:inline-block;width:60px;height:60px'></i>".repeat(40)}
<script>(function f(){n.textContent=Date.now();document.querySelectorAll("i").forEach((e,i)=>e.style.background="hsl("+(Date.now()/5+i*9)%360+" 90% 50%)");requestAnimationFrame(f)})()</script>`);
    if (path === "/slow") return void setTimeout(() => html(response, `<body style="margin:0;background:#00c"><h1>Slow page</h1>`), 2_500);
    if (path === "/count")
      return html(response, `<body style="margin:0"><canvas id="c" width="1280" height="100" style="display:block;width:100vw"></canvas><button>More</button><p role="status">0</p>
<script>const x=c.getContext("2d"),s=document.querySelector("[role=status]");let n=0;const draw=()=>{for(let i=0;i<24;i++){x.fillStyle=Math.floor(n/2**i)%2?"#fff":"#000";x.fillRect(i*53,0,53,100)}};draw();document.querySelector("button").onclick=()=>{s.textContent=++n;draw()}</script>`);
    return html(response, `<button style="${place(100, 100)}">Save</button><label>Name <input style="${place(300, 100)}"></label><label>Plan <select style="${place(500, 100)}"><option>Free<option>Pro</select></label>
<iframe src="/card" style="${place(200, 300, 400, 200)};border:5px solid;padding:7px"></iframe><button style="${place(100, 200)}" onclick="window.open('/receipt', '_blank', 'width=500,height=400')">Print one</button><label>PIN <input type="password" style="${place(900, 100)}"></label><a href="/receipt" target="_blank" style="${place(700, 100)}">Receipt</a>`);
  });
  proven = await prove("clicks", { baseURL: site.origin, env: { PROOF_MIN_HOLD: "500", PROOF_TAIL_HOLD: "300" } });
});
test.afterAll(() => site.close());

const flowOf = (title: string): ProvenFlow => {
  const flow = proven.run?.flows.find((each) => each.title === title);
  expect(flow?.verdict, proven.said).toBe("proved");
  return flow!;
};

async function open(page: Page, title: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(pathToFileURL(join(proven.folder!, "index.html")).href);
  await page.locator("#topbar button").first().click();
  await page.locator("dialog").getByRole("button", { name: title }).click();
}

/** Stops the player on a moment of its clock. */
async function stopAt(page: Page, time: number): Promise<void> {
  await page.locator(".shell.current .player").evaluate(async (node, to) => {
    const { deck } = node as unknown as { deck: { time: number } };
    deck.time = to;
    await (node.querySelector(".reel") as unknown as { settled: Promise<void> }).settled;
    await new Promise((done) => setTimeout(done, 100));
    deck.time = to;
  }, time);
}

test("each click and each field typed in is known by its place, and nothing the app does itself", () => {
  const flow = flowOf("everything that is done by hand");
  const [width, height] = [1280, 720];
  const near = (value: number, wanted: number): boolean => Math.abs(value - wanted) < 1.5;
  const at = flow.touches!.map(({ page, kind, x, y }) => [flow.clips![page]!.label, kind, Math.round(x * width), Math.round(y * height)] as const);
  const wanted: [string, string, number, number][] = [
    ["ada", "click", 160, 115],
    ["ada", "type", 300, 100],
    ["ada", "type", 500, 100],
    // The double click is one.
    ["ada", "click", 160, 115],
    ["ada", "type", 222, 322],
    ["ada", "click", 282, 377],
    ["ada", "click", 760, 115],
    ["ada, window 2", "click", 80, 35],
  ];
  expect(at.map(([page, kind]) => [page, kind])).toEqual(wanted.map(([page, kind]) => [page, kind]));
  at.forEach(([, , x, y], index) => expect(near(x, wanted[index]![2]) && near(y, wanted[index]![3]), `${index}: ${x}, ${y}`).toBe(true));
  expect(flow.touches![4]!.width! * width).toBeCloseTo(120, 0);
  expect(JSON.stringify(flow.touches)).not.toMatch(/Ada|4242|Pro/);
});

test("the masks of an empty window end with it, and no error reaches the app", () => {
  flowOf("a window opened after a password was typed");
});

test("the pointer goes to each click while the recording stands still, and is out of a check's way", async ({ page }) => {
  const flow = flowOf("everything that is done by hand");
  await open(page, flow.title);
  const clock = clockOf(flow);
  const holds = clock.holds.filter((hold) => hold.touch !== undefined);
  expect(holds.length).toBe(8);
  for (const hold of holds) {
    const touch = flow.touches![hold.touch!]!;
    await stopAt(page, hold.seen + hold.for - 0.05);
    const seen = await page.locator(".shell.current .reel").evaluate((reel) => {
      const film = [...reel.querySelectorAll("video")].find((video) => !video.hidden)!;
      const mark = reel.querySelector<HTMLElement>(".pointing > .ring:not([hidden]), .pointing > .field:not([hidden])")!;
      const [box, picture] = [mark.getBoundingClientRect(), film.getBoundingClientRect()];
      const scale = Math.min(picture.width / film.videoWidth, picture.height / film.videoHeight);
      const [left, top] = [picture.left + (picture.width - film.videoWidth * scale) / 2, picture.top + (picture.height - film.videoHeight * scale) / 2];
      return { x: (box.x + box.width / 2 - left) / (film.videoWidth * scale), y: (box.y + box.height / 2 - top) / (film.videoHeight * scale) };
    });
    expect(Math.abs(seen.x - touch.x - (touch.width ?? 0) / 2)).toBeLessThan(0.005);
    expect(Math.abs(seen.y - touch.y - (touch.height ?? 0) / 2)).toBeLessThan(0.005);
  }
  await page.locator(".shell.current .mk.check").first().click();
  await expect(page.locator(".shell.current .pointing")).toBeHidden();
});

test("the pointer is on what was pressed, as it was before the press", async ({ page }) => {
  const flow = flowOf("what was pressed is on screen");
  await open(page, flow.title);
  const rows = [0, 3, 12, 1, 14, 7, 5, 9, 13, 2];
  const clock = clockOf(flow);
  const holds = clock.holds.filter((hold) => hold.touch !== undefined);
  expect(flow.clips!.length).toBe(2);
  const found: (number | string)[] = [];
  for (const hold of holds) {
    await stopAt(page, hold.seen + hold.for / 2);
    await page.waitForTimeout(100);
    const { x, y } = await page.locator(".shell.current .pointing").evaluate((node, touch) => {
      const box = node.getBoundingClientRect();
      (node as HTMLElement).style.opacity = "0";
      return { x: box.x + touch.x * box.width, y: box.y + touch.y * box.height };
    }, flow.touches![hold.touch!]!);
    const picture: string = (await page.screenshot({ clip: { x: x + 24, y: y + 8, width: 1, height: 1 } })).toString("base64");
    await page.locator(".shell.current .pointing").evaluate((node) => ((node as HTMLElement).style.opacity = ""));
    const colour = await page.evaluate(async (data) => {
      const canvas = document.createElement("canvas");
      const paint = canvas.getContext("2d")!;
      paint.drawImage(await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), 0, 0);
      return [...paint.getImageData(0, 0, 1, 1).data];
    }, picture);
    const row: number = Array.from({ length: 16 }, (_, index) => index).findIndex((index) => colourOf(index).every((value, part) => Math.abs(value - colour[part]!) < 25));
    found.push(row !== -1 ? row : Math.max(...colour.slice(0, 3)) < 12 ? "black" : colour.join());
  }
  // One that was pressed before it was ever drawn there is shown on the next picture: it is black by then.
  expect(found.length, found.join(" | ")).toBe(rows.length);
  found.forEach((row, index) => expect([rows[index], "black"], `${index} in ${found.join(" | ")}`).toContain(row));
});

test("a page that came late is shown at its check, not the one before", async ({ page }) => {
  const flow = flowOf("a page that took long is seen once it is there");
  await open(page, flow.title);
  await page.locator(".shell.current .mk.check").click();
  await page.waitForTimeout(300);
  const reel = (await page.locator(".shell.current .reel").boundingBox())!;
  const picture: string = (await page.screenshot({ clip: { x: reel.x + reel.width / 2, y: reel.y + reel.height / 2, width: 1, height: 1 } })).toString("base64");
  const [red, , blue] = await page.evaluate(async (data) => {
    const canvas = document.createElement("canvas");
    const paint = canvas.getContext("2d")!;
    paint.drawImage(await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), 0, 0);
    return [...paint.getImageData(0, 0, 1, 1).data];
  }, picture);
  expect(blue! - red!, JSON.stringify(flow.events)).toBeGreaterThan(100);
});

test("the recording stands on what each check saw, not on the moment before", async ({ page }) => {
  const flow = flowOf("each check is seen on what it checked");
  await open(page, flow.title);
  const clock = clockOf(flow);
  const seen: number[] = [];
  for (const [index, event] of flow.events.entries()) {
    if (event.kind !== "check") continue;
    await stopAt(page, clock.moments[index]!);
    seen.push((await bitsOf(page, ".shell.current .reel > video")).reduce((sum, bit, at) => sum + bit * 2 ** at, 0));
  }
  expect(seen).toEqual(Array.from({ length: 15 }, (_, index) => index + 1));
});
