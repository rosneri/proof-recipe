import type { EncodedFrame } from "./webm.js";

/** Writes one H.264 track as an MP4 file that plays while it loads: what a player needs first comes first. */

export interface Mp4Track {
  width: number;
  height: number;
  /** The encoder's own description of its stream (an AVCDecoderConfigurationRecord). */
  description: Uint8Array;
  /** Milliseconds the last frame stays. */
  lastFor: number;
  /** Whether the colours use all 256 levels, as those of a screen do. */
  fullRange?: boolean;
}

/** Ticks in a second. A frame of any usual rate begins on one. */
const ticks = 90_000;

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

function u16(...values: number[]): Uint8Array {
  return bytes(...values.flatMap((value) => [(value >>> 8) & 255, value & 255]));
}

function u32(...values: number[]): Uint8Array {
  const out = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((value, index) => out.setUint32(index * 4, value));
  return new Uint8Array(out.buffer);
}

function letters(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function joined(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function box(kind: string, ...parts: Uint8Array[]): Uint8Array {
  const body: Uint8Array = joined(parts);
  return joined([u32(body.length + 8), letters(kind), body]);
}

/** A box with a version and flags. */
function full(kind: string, flags: number, ...parts: Uint8Array[]): Uint8Array {
  return box(kind, u32(flags), ...parts);
}

const upright: Uint8Array = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

/** Equal lengths after each other are written once. */
function runsOf(lengths: number[]): [number, number][] {
  const runs: [number, number][] = [];
  for (const each of lengths) {
    const last = runs.at(-1);
    if (last?.[1] === each) last[0] += 1;
    else runs.push([1, each]);
  }
  return runs;
}

export function mp4Of(track: Mp4Track, frames: EncodedFrame[]): Uint8Array {
  if (!frames[0]?.key) throw new Error("A video must start on a key frame.");
  const { width, height } = track;
  const starts: number[] = frames.map(({ at }) => Math.round((at * ticks) / 1000));
  const end: number = Math.round((((frames.at(-1)?.at ?? 0) + track.lastFor) * ticks) / 1000);
  const lengths: number[] = starts.map((start, index) => (starts[index + 1] ?? end) - start);
  const keys: number[] = frames.flatMap(({ key }, index) => (key ? [index + 1] : []));
  const size: number = frames.reduce((sum, { data }) => sum + data.length, 0);
  if (size > 0xf0000000) throw new Error("The video is too large for one file.");

  const kind: Uint8Array = box("ftyp", letters("isom"), u32(512), letters("isomiso2avc1mp41"));
  const picture: Uint8Array = box(
    "avc1",
    bytes(0, 0, 0, 0, 0, 0), u16(1), new Uint8Array(16), u16(width, height), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff),
    box("avcC", track.description),
    // BT.709 colours with the curve of a screen, as they were drawn.
    box("colr", letters("nclx"), u16(1, 13, 1), bytes(track.fullRange ? 0x80 : 0)),
    box("pasp", u32(1, 1)),
  );
  const runs = runsOf(lengths);
  const moovAt = (firstByte: number): Uint8Array =>
    box("moov",
      full("mvhd", 0, u32(0, 0, ticks, end, 0x10000), u16(0x100, 0), u32(0, 0), upright, new Uint8Array(24), u32(2)),
      box("trak",
        full("tkhd", 3, u32(0, 0, 1, 0, end, 0, 0), u16(0, 0, 0, 0), upright, u32(width * 65536, height * 65536)),
        box("mdia",
          full("mdhd", 0, u32(0, 0, ticks, end), u16(0x55c4, 0)),
          full("hdlr", 0, u32(0), letters("vide"), u32(0, 0, 0), letters("proof-recipe\0")),
          box("minf",
            full("vmhd", 1, u16(0, 0, 0, 0)),
            box("dinf", full("dref", 0, u32(1), full("url ", 1))),
            box("stbl",
              full("stsd", 0, u32(1), picture),
              full("stts", 0, u32(runs.length, ...runs.flat())),
              full("stss", 0, u32(keys.length, ...keys)),
              // All frames stand after each other, as one chunk.
              full("stsc", 0, u32(1, 1, frames.length, 1)),
              full("stsz", 0, u32(0, frames.length), u32(...frames.map(({ data }) => data.length))),
              full("stco", 0, u32(1, firstByte)),
            ),
          ),
        ),
      ),
    );
  const before: number = kind.length + moovAt(0).length + 8;
  return joined([kind, moovAt(before), u32(size + 8), letters("mdat"), ...frames.map(({ data }) => data)]);
}
