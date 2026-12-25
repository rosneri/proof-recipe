import { deflateSync, inflateSync } from "node:zlib";

/** Cuts a piece out of a PNG that Chromium wrote (8 bits a channel, not interlaced). */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

const signature: Buffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** The checksum PNG asks for. Node has its own only from 22.2 on. */
const table: number[] = [...Array(256).keys()].map((byte) => {
  let value: number = byte;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

function crc32(data: Buffer): number {
  let sum = 0xffffffff;
  for (const byte of data) sum = table[(sum ^ byte) & 255]! ^ (sum >>> 8);
  return (sum ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const body: Buffer = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out: Buffer = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

export function pngSize(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

export function cropped(png: Buffer, box: Box): Buffer {
  const { width, height } = pngSize(png);
  const [depth, color, , , interlaced] = png.subarray(24, 29);
  const channels: number | undefined = color === 2 ? 3 : color === 6 ? 4 : undefined;
  if (depth !== 8 || interlaced !== 0 || channels === undefined) throw new Error("Not a PNG of the kind Chromium writes.");
  const packed: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const size: number = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT") packed.push(png.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw: Buffer = inflateSync(Buffer.concat(packed));
  const row: number = width * channels;
  const left: number = Math.max(0, Math.min(width - 1, Math.round(box.x)));
  const top: number = Math.max(0, Math.min(height - 1, Math.round(box.y)));
  const wide: number = Math.max(1, Math.min(width - left, Math.round(box.width)));
  const high: number = Math.max(1, Math.min(height - top, Math.round(box.height)));

  const out: Buffer = Buffer.alloc((wide * channels + 1) * high);
  let above: Buffer = Buffer.alloc(row);
  // Each line is written as its difference from its neighbours, so all lines up to the last one are undone.
  for (let y = 0; y < top + high; y += 1) {
    const filter: number = raw[y * (row + 1)]!;
    const line: Buffer = raw.subarray(y * (row + 1) + 1, (y + 1) * (row + 1));
    for (let i = 0; i < row; i += 1) {
      const a: number = i >= channels ? line[i - channels]! : 0;
      const b: number = above[i]!;
      const c: number = i >= channels ? above[i - channels]! : 0;
      let guess = 0;
      if (filter === 1) guess = a;
      else if (filter === 2) guess = b;
      else if (filter === 3) guess = (a + b) >> 1;
      else if (filter === 4) {
        const pa: number = Math.abs(b - c);
        const pb: number = Math.abs(a - c);
        const pc: number = Math.abs(a + b - 2 * c);
        guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      line[i] = (line[i]! + guess) & 255;
    }
    if (y >= top) line.copy(out, (y - top) * (wide * channels + 1) + 1, left * channels, (left + wide) * channels);
    above = line;
  }
  const header: Buffer = Buffer.from(png.subarray(16, 29));
  header.writeUInt32BE(wide, 0);
  header.writeUInt32BE(high, 4);
  return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(out)), chunk("IEND", Buffer.alloc(0))]);
}
