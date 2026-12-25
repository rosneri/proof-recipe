import { chromium, expect, test, type Frame, type Page } from "@playwright/test";
import { hearTouches, type Touch } from "../../src/clicks";
import { html, startSite, type Site } from "./site";

/** A click in a frame lands where the person saw it, whichever site the frame is of and whichever process draws it. */

let site: Site;
let other: string;
const button = (name: string): string => `<button style="position:absolute;left:30px;top:40px;width:100px;height:20px" onclick="this.textContent='Pressed'">${name}</button>`;
const frame = (src: string, style: string): string => `<iframe src="${src}" style="position:absolute;width:400px;height:300px;${style}"></iframe>`;

test.beforeAll(async () => {
  site = await startSite((_request, response, path) => {
    if (path === "/") return html(response, `<body style="margin:0;height:4000px">${button("Page")}${frame("/own", "left:200px;top:50px;border:4px solid")}${frame(`${other}/theirs`, "left:700px;top:70px;border:5px solid;padding:6px")}${frame(`${other}/below`, "left:100px;top:3000px")}${frame("/below", "left:600px;top:2000px")}`);
    if (path === "/own") return html(response, `<body style="margin:0">${button("Own")}${frame("/leaf", "left:10px;top:100px;width:200px")}`);
    // The first site again, inside the other one, and drawn at half its size.
    if (path === "/theirs") return html(response, `<body style="margin:0">${button("Theirs")}${frame(`${site.origin}/back`, "left:10px;top:100px;border:2px solid;transform:scale(.5);transform-origin:0 0")}`);
    if (path === "/back") return html(response, `<body style="margin:0">${button("Back")}${frame("/leaf", "left:150px;top:20px;width:200px")}`);
    return html(response, `<body style="margin:0">${button(path === "/leaf" ? "Leaf" : "Below")}`);
  });
  other = site.origin.replace("127.0.0.1", "localhost");
});
test.afterAll(() => site.close());

/** Where the middle of each frame's button is in the window. */
const places: [path: string, around: string | undefined, x: number, y: number][] = [
  ["/", undefined, 80, 50],
  ["/own", "/", 284, 104],
  ["/leaf", "/own", 296, 206],
  ["/theirs", "/", 791, 131],
  ["/back", "/theirs", 762, 207],
  ["/leaf", "/back", 838, 218],
];
const pathOf = (one: Frame | null): string | undefined => (one ? new URL(one.url()).pathname : undefined);

for (const [name, args] of [["in one process", ["--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process"]], ["in a process for each site", ["--site-per-process"]]] as const) {
  test(`a click in a frame is known by its place in the window, ${name}`, async ({ launchOptions }) => {
    const browser = await chromium.launch({ ...launchOptions, args: [...args] });
    try {
      const page = await browser.newPage();
      const touches: Promise<Touch | undefined>[] = [];
      await hearTouches(page, (touch) => void touches.push(Promise.resolve(touch)), () => undefined);
      await page.goto(site.origin);
      const session = page.context().newCDPSession(page.frames().find((each) => each.url() === `${other}/theirs`)!);
      expect(await session.then(() => "its own", () => "shared")).toBe(name === "in one process" ? "shared" : "its own");
      await page.waitForTimeout(300);
      const heard = async (): Promise<Touch> => {
        await expect.poll(() => touches.length).toBe(1);
        const touch = await touches.pop();
        expect(touch).toBeDefined();
        return touch!;
      };
      for (const [path, around, x, y] of places) {
        const within = page.frames().find((each) => pathOf(each) === path && pathOf(each.parentFrame()) === around)!;
        // By the mouse: Playwright does not press what is in a frame that is drawn smaller and has its own process.
        await page.mouse.click(x, y);
        await expect(within.getByRole("button"), `${path} in ${around}`).toHaveText("Pressed");
        const touch = await heard();
        expect([touch.x, touch.y], `${path} in ${around}`).toEqual([expect.closeTo(x, 0), expect.closeTo(y, 0)]);
        expect(touch.since === "unseen" ? touch.ms : (touch.since ?? 0), `${path} in ${around}`).toBeLessThan(touch.ms - 200);
      }
      // The page scrolls to the frame, in which nothing moves: that it just came is known all the same.
      for (const each of page.frames().filter((one) => pathOf(one) === "/below")) {
        const target = each.getByRole("button");
        await target.click();
        const touch = await heard();
        const box = (await target.boundingBox())!;
        expect([touch.x, touch.y], each.url()).toEqual([expect.closeTo(box.x + 50, 0), expect.closeTo(box.y + 10, 0)]);
        expect(touch.since === "unseen" || touch.since! > touch.ms - 150, `${each.url()}: ${touch.since}, pressed ${touch.ms}`).toBe(true);
      }
    } finally {
      await browser.close();
    }
  });
}
