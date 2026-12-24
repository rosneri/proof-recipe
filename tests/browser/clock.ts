import type { Page } from "@playwright/test";

/**
 * A page that shows the time, and which page it is, as 24 black or white squares, redrawn in every
 * frame. Reading them back from a picture or a video tells when it was really taken.
 */
export function clockPage(id: number): string {
  return `<body style="margin:0"><canvas id="c" width="1280" height="100" style="display:block;width:100vw"></canvas>
<p id="state">waiting</p><button onclick="state.textContent='waiting';setTimeout(()=>state.textContent='ready',300);setTimeout(()=>state.textContent='gone',900)">Go</button>
<a href="/clock/3" target="_blank">Another</a>
<script>const x=c.getContext("2d");(function f(){const t=(Date.now()%1048576)+${id}*1048576;for(let i=0;i<24;i++){x.fillStyle=Math.floor(t/2**i)%2?"#fff":"#000";x.fillRect(i*53,0,53,100)}requestAnimationFrame(f)})()</script>`;
}

export interface Read {
  /** Which page the picture shows. */
  id: number;
  /** Milliseconds between the runner's clock at `ms` and the time in the picture. */
  off: number;
}

export function readClock(bits: number[], ms: number): Read {
  const value: number = bits.reduce((sum, bit, index) => sum + bit * 2 ** index, 0);
  const round = 1048576;
  const apart: number = (((value % round) - (ms % round)) % round + round) % round;
  return { id: Math.floor(value / round), off: apart > round / 2 ? apart - round : apart };
}

/** The squares of whichever recording a player section has on screen now, or of an image. */
export function bitsOf(page: Page, selector: string): Promise<number[]> {
  return page.evaluate(async (what) => {
    const source = [...document.querySelectorAll(what)].find((each) => (each as HTMLElement).offsetParent !== null || each instanceof HTMLImageElement) as HTMLVideoElement | HTMLImageElement;
    const width: number = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 40;
    const paint = canvas.getContext("2d")!;
    paint.drawImage(source, 0, 0, width, (width * 40) / 1280, 0, 0, 1280, 40);
    return [...Array(24).keys()].map((index) => (paint.getImageData(index * 53 + 26, 20, 1, 1).data[0]! > 128 ? 1 : 0));
  }, selector);
}
