import { readdirSync, readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cropped, pngSize } from "../src/crop";

const shots: string = new URL("../examples/selftest/shots/", import.meta.url).pathname;
const png: Buffer = readFileSync(shots + readdirSync(shots).sort()[0]);

describe("cutting a piece out of a picture", () => {
  it("gives the asked size, and the same piece however it is cut", () => {
    const large: Buffer = cropped(png, { x: 10, y: 20, width: 300, height: 200 });
    expect(pngSize(large)).toEqual({ width: 300, height: 200 });
    const once: Buffer = cropped(png, { x: 40, y: 70, width: 30, height: 40 });
    expect(cropped(large, { x: 30, y: 50, width: 30, height: 40 }).equals(once)).toBe(true);
  });

  it("stays inside the picture", () => {
    const { width, height } = pngSize(png);
    expect(pngSize(cropped(png, { x: width - 5, y: height - 5, width: 50, height: 50 }))).toEqual({ width: 5, height: 5 });
  });

  it("writes checksums a reader accepts", () => {
    const piece: Buffer = cropped(png, { x: 0, y: 0, width: 8, height: 8 });
    expect(piece.readUInt32BE(29)).toBe(crc32(piece.subarray(12, 29)));
  });
});
