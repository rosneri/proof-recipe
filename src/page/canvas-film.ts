import { framesIn, ids } from "../webm.js";

/**
 * A recording drawn on a canvas, for a viewer that lets a page run scripts and refuses it any <video>, such as a
 * chat's preview of an HTML file (its content security policy has no media-src). The frames are taken out of the
 * WebM and decoded one by one, which no such rule covers. It behaves as much like a <video> as the reel asks of one.
 * Plain JavaScript, run by both pages.
 */

export const canvasFilmSource: string = `
const canvasFilm = (() => {
  const __name = (what) => what;
  const ids = ${JSON.stringify(ids)};
  const framesIn = ${framesIn.toString()};
  return function canvasFilm(bytes) {
    const found = window.VideoDecoder && framesIn(bytes);
    if (!found) return null;
    const { codec, frames } = found;
    const canvas = document.createElement("canvas");
    canvas.className = "film";
    const length = (frames[frames.length - 1].at + 40) / 1000;
    let position = 0, playing = false, rate = 1, wall = 0, ready = 0, busy = false, wanted = null;
    let decoder = null, come = [], fed = 0, drawn = -1, flushed = false, broken = null, wake = () => {};
    const say = (kind) => canvas.dispatchEvent(new Event(kind));
    function restart(from) {
      if (decoder && decoder.state !== "closed") decoder.close();
      come.forEach((picture) => picture.close());
      come = []; fed = from; drawn = -1; flushed = false;
      decoder = new VideoDecoder({ output: (picture) => { come.push(picture); wake(); }, error: (error) => { broken = error; wake(); } });
      decoder.configure({ codec });
    }
    /** Draws the frame of this moment. It goes on from where it is, or back to the last whole picture before. */
    async function draw(seconds) {
      const until = Math.round(seconds * 1e6);
      let key = 0;
      for (let index = 0; index < frames.length && frames[index].at * 1000 <= until; index += 1) if (frames[index].key) key = index;
      if (!decoder || until < drawn || key > fed) restart(key);
      for (;;) {
        if (broken) throw broken;
        while (come.length && (drawn < 0 || come[0].timestamp <= until)) {
          const picture = come.shift();
          if (canvas.width !== picture.displayWidth) { canvas.width = picture.displayWidth; canvas.height = picture.displayHeight; }
          canvas.getContext("2d").drawImage(picture, 0, 0);
          drawn = picture.timestamp;
          picture.close();
        }
        if (come.length || (flushed && drawn >= 0)) return;
        if (fed === frames.length) { await decoder.flush(); flushed = true; continue; }
        while (fed < frames.length && decoder.decodeQueueSize < 8) {
          const { at, key: whole, from, size } = frames[fed];
          decoder.decode(new EncodedVideoChunk({ type: whole ? "key" : "delta", timestamp: Math.round(at * 1000), data: bytes.subarray(from, from + size) }));
          fed += 1;
        }
        await new Promise((done) => { wake = done; if (come.length || broken) done(); decoder.addEventListener("dequeue", done, { once: true }); });
      }
    }
    /** One drawing at a time, always of the moment asked for last. */
    async function show(seconds) {
      wanted = seconds;
      if (busy) return;
      busy = true;
      try {
        while (wanted !== null) {
          const next = wanted;
          wanted = null;
          await draw(next);
        }
        busy = false;
        if (!ready) { ready = 4; say("loadedmetadata"); }
        say("seeked");
      } catch {
        say("error");
      }
    }
    function tick(now) {
      if (!playing) return;
      position = Math.min(length, position + (Math.max(0, now - wall) / 1000) * rate);
      wall = now;
      show(position);
      say("timeupdate");
      if (position >= length) playing = false;
      else requestAnimationFrame(tick);
    }
    Object.defineProperties(canvas, {
      currentTime: { get: () => position, set: (at) => { position = Math.min(length, Math.max(0, at)); show(position); } },
      duration: { get: () => length },
      readyState: { get: () => ready },
      paused: { get: () => !playing },
      ended: { get: () => position >= length },
      playbackRate: { get: () => rate, set: (value) => { rate = value; } },
      videoWidth: { get: () => (ready ? canvas.width : 0) },
      videoHeight: { get: () => (ready ? canvas.height : 0) },
    });
    canvas.play = () => { if (!playing) { playing = true; wall = performance.now(); requestAnimationFrame(tick); } return Promise.resolve(); };
    canvas.pause = () => { playing = false; };
    canvas.start = () => { show(position); };
    return canvas;
  };
})();
`;
