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
const place = (left: number, top: number, width = 120, height = 30): string => `position:absolute;box-sizing:border-box;left:${left}px;top:${top}px;width:${width}px;height:${height}px`;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  site = await startSite((_request, response, path) => {
    if (path === "/receipt") return html(response, `<!doctype html><script>let wrong = "none"; addEventListener("error", (event) => (wrong = event.message)); setInterval(() => (document.querySelector("[data-testid=errors]").textContent = wrong), 50)</script><p data-testid="errors" style="${place(20, 140)}"></p><button style="${place(20, 20)}" onclick="document.querySelector('[role=status]').textContent='printed'">Print</button><p role="status" style="${place(20, 80)}">new</p>`);
    if (path === "/card") return html(response, `<body style="margin:0"><label>Card <input style="${place(10, 10)}"></label><button style="${place(10, 50)}" onclick="document.querySelector('[role=status]').textContent='paid'">Pay</button><p role="status" style="${place(10, 90)}">new</p>`);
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
    ["ada", "click", 160, 115],
    ["ada", "click", 160, 115],
    ["ada", "type", 222, 322],
    ["ada", "click", 282, 377],
    ["ada", "click", 760, 115],
    ["ada, window 2", "click", 80, 35],
  ];
  expect(at.map(([page, kind]) => [page, kind])).toEqual(wanted.map(([page, kind]) => [page, kind]));
  at.forEach(([, , x, y], index) => expect(near(x, wanted[index]![2]) && near(y, wanted[index]![3]), `${index}: ${x}, ${y}`).toBe(true));
  expect(flow.touches![5]!.width! * width).toBeCloseTo(120, 0);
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
  // The double click is one.
  expect(holds.map((hold) => hold.touch)).toEqual([0, 1, 2, 3, 5, 6, 7, 8]);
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
