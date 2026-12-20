/** One encoded video frame, as WebCodecs hands it out. */
export interface EncodedFrame {
  /** Milliseconds from the start of the video. */
  at: number;
  key: boolean;
  data: Uint8Array;
}

export interface WebmTrack {
  /** The Matroska codec id, e.g. "V_VP9" or "V_VP8". */
  codec: string;
  width: number;
  height: number;
  /** Frames per second, written as the track's default frame duration. */
  fps: number;
}

const ids = {
  ebml: 0x1a45dfa3,
  ebmlVersion: 0x4286,
  ebmlReadVersion: 0x42f7,
  ebmlMaxIdLength: 0x42f2,
  ebmlMaxSizeLength: 0x42f3,
  docType: 0x4282,
  docTypeVersion: 0x4287,
  docTypeReadVersion: 0x4285,
  segment: 0x18538067,
  seekHead: 0x114d9b74,
  seek: 0x4dbb,
  seekId: 0x53ab,
  seekPosition: 0x53ac,
  info: 0x1549a966,
  timecodeScale: 0x2ad7b1,
  muxingApp: 0x4d80,
  writingApp: 0x5741,
  duration: 0x4489,
  tracks: 0x1654ae6b,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  trackUid: 0x73c5,
  trackType: 0x83,
  flagLacing: 0x9c,
  codecId: 0x86,
  defaultDuration: 0x23e383,
  video: 0xe0,
  pixelWidth: 0xb0,
  pixelHeight: 0xba,
  cluster: 0x1f43b675,
  timecode: 0xe7,
  simpleBlock: 0xa3,
  cues: 0x1c53bb6b,
  cuePoint: 0xbb,
  cueTime: 0xb3,
  cueTrackPositions: 0xb7,
  cueTrack: 0xf7,
  cueClusterPosition: 0xf1,
} as const;

type Part = Uint8Array;

function idBytes(id: number): Part {
  const bytes: number[] = [];
  for (let rest = id; rest > 0; rest = Math.floor(rest / 256)) bytes.unshift(rest % 256);
  return Uint8Array.from(bytes);
}

/** An EBML variable-length size, in the fewest bytes (or exactly `width` bytes). */
function sizeBytes(size: number, width?: number): Part {
  let length = width ?? 1;
  if (width === undefined) while (size >= 2 ** (7 * length) - 1) length += 1;
  const out = new Uint8Array(length);
  let rest = size;
  for (let index = length - 1; index >= 0; index -= 1) {
    out[index] = rest % 256;
    rest = Math.floor(rest / 256);
  }
  out[0] = (out[0] ?? 0) | (1 << (8 - length));
  return out;
}

function uintBytes(value: number, width?: number): Part {
  const bytes: number[] = [];
  for (let rest = value; rest > 0 || bytes.length === 0; rest = Math.floor(rest / 256)) bytes.unshift(rest % 256);
  while (width !== undefined && bytes.length < width) bytes.unshift(0);
  return Uint8Array.from(bytes);
}

function joined(parts: Part[]): Part {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function element(id: number, body: Part | Part[]): Part {
  const data: Part = Array.isArray(body) ? joined(body) : body;
  return joined([idBytes(id), sizeBytes(data.length), data]);
}

const uint = (id: number, value: number, width?: number): Part => element(id, uintBytes(value, width));
const text = (id: number, value: string): Part => element(id, new TextEncoder().encode(value));

function float(id: number, value: number): Part {
  const data = new Uint8Array(8);
  new DataView(data.buffer).setFloat64(0, value);
  return element(id, data);
}

function block(frame: EncodedFrame, clusterAt: number): Part {
  const head = new Uint8Array(4);
  head[0] = 0x81;
  new DataView(head.buffer).setInt16(1, Math.round(frame.at) - clusterAt);
  head[3] = frame.key ? 0x80 : 0;
  return element(ids.simpleBlock, [head, frame.data]);
}

/** Frames grouped so each cluster starts on a key frame and stays within a block's 16-bit time offset. */
function clustersOf(frames: EncodedFrame[]): EncodedFrame[][] {
  const clusters: EncodedFrame[][] = [];
  for (const frame of frames) {
    const open = clusters[clusters.length - 1];
    const first: EncodedFrame | undefined = open?.[0];
    const fits: boolean = first !== undefined && Math.round(frame.at) - Math.round(first.at) < 30_000;
    if (open === undefined || frame.key || !fits) clusters.push([frame]);
    else open.push(frame);
  }
  return clusters;
}

/**
 * Writes one video track as a WebM file with a seek head and cues, so players can seek in it.
 * The first frame must be a key frame.
 */
export function webmOf(track: WebmTrack, frames: EncodedFrame[]): Uint8Array {
  if (frames.length > 0 && !frames[0]?.key) throw new Error("A WebM file must start on a key frame.");
  const frameMs: number = 1000 / track.fps;
  const last: EncodedFrame | undefined = frames[frames.length - 1];
  const durationMs: number = last === undefined ? 0 : last.at + frameMs;

  const header: Part = element(ids.ebml, [
    uint(ids.ebmlVersion, 1),
    uint(ids.ebmlReadVersion, 1),
    uint(ids.ebmlMaxIdLength, 4),
    uint(ids.ebmlMaxSizeLength, 8),
    text(ids.docType, "webm"),
    uint(ids.docTypeVersion, 4),
    uint(ids.docTypeReadVersion, 2),
  ]);
  const info: Part = element(ids.info, [
    uint(ids.timecodeScale, 1_000_000),
    text(ids.muxingApp, "proof-recipe"),
    text(ids.writingApp, "proof-recipe"),
    float(ids.duration, durationMs),
  ]);
  const tracks: Part = element(ids.tracks, [
    element(ids.trackEntry, [
      uint(ids.trackNumber, 1),
      uint(ids.trackUid, 1),
      uint(ids.trackType, 1),
      uint(ids.flagLacing, 0),
      text(ids.codecId, track.codec),
      uint(ids.defaultDuration, Math.round(frameMs * 1_000_000)),
      element(ids.video, [uint(ids.pixelWidth, track.width), uint(ids.pixelHeight, track.height)]),
    ]),
  ]);

  const grouped: EncodedFrame[][] = clustersOf(frames);
  const startOf = (group: EncodedFrame[]): number => Math.round(group[0]?.at ?? 0);
  const clusters: Part[] = grouped.map((group) => {
    const at: number = startOf(group);
    return element(ids.cluster, [uint(ids.timecode, at), ...group.map((frame) => block(frame, at))]);
  });

  const seekHeadOf = (positions: number[]): Part =>
    element(
      ids.seekHead,
      [ids.info, ids.tracks, ids.cues].map((id, index) =>
        element(ids.seek, [element(ids.seekId, idBytes(id)), uint(ids.seekPosition, positions[index] ?? 0, 8)]),
      ),
    );
  const seekHeadLength: number = seekHeadOf([0, 0, 0]).length;
  const infoAt: number = seekHeadLength;
  const tracksAt: number = infoAt + info.length;
  let clusterAt: number = tracksAt + tracks.length;
  const cuePoints: Part[] = grouped.map((group, index) => {
    const point = element(ids.cuePoint, [
      uint(ids.cueTime, startOf(group)),
      element(ids.cueTrackPositions, [uint(ids.cueTrack, 1), uint(ids.cueClusterPosition, clusterAt)]),
    ]);
    clusterAt += clusters[index]?.length ?? 0;
    return point;
  });
  const cues: Part = element(ids.cues, cuePoints);
  const seekHead: Part = seekHeadOf([infoAt, tracksAt, clusterAt]);

  return joined([header, element(ids.segment, [seekHead, info, tracks, ...clusters, cues])]);
}
