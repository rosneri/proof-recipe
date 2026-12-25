/**
 * Plays a proof by the clock a viewer watches by: the recording at real speed, standing still at
 * each check and click. With a hold turned off it is passed over, so every moment keeps its time.
 * Plain JavaScript, run by the page.
 */
export const deckSource: string = String.raw`
function deckOf(reel, holds, skips) {
  const deck = new EventTarget();
  const starts = holds.map((hold) => hold.seen);
  const total = holds.reduce((sum, hold) => sum + hold.for, 0);
  const before = (index) => (index < holds.length ? starts[index] - holds[index].at : total);
  let position = 0, playing = false, rate = 1, wall = 0, held = -1, next = 0;
  const say = (kind) => deck.dispatchEvent(new Event(kind));
  /** Seconds of recording, at least up to the last thing said. */
  const filmed = () => Math.max(reel.duration, holds.length ? holds[holds.length - 1].at : 0);
  const length = () => filmed() + total;
  /** Which hold a time is in (-1 for none), the moment of the recording, and the next hold. */
  function at(time) {
    let index = 0;
    while (index < holds.length && time >= starts[index] - 1e-9) {
      if (time < starts[index] + holds[index].for - 1e-9) return { film: holds[index].at, hold: index, next: index + 1 };
      index += 1;
    }
    return { film: time - before(index), hold: -1, next: index };
  }
  function place() {
    const now = at(position);
    held = now.hold;
    next = now.next;
    // Just past the moment, so the frame shown is the one the check looked at.
    reel.currentTime = Math.min(filmed(), now.film + 0.001);
  }
  function roll() {
    if (held >= 0 || reel.ended) return;
    reel.playbackRate = rate;
    reel.play();
  }
  function tick() {
    if (!playing) return;
    const now = performance.now();
    const passed = ((now - wall) / 1000) * rate;
    wall = now;
    if (held >= 0) {
      const end = starts[held] + holds[held].for;
      position = skips(held) ? end : Math.min(end, position + passed);
      if (position >= end) { held = -1; }
    }
    if (held < 0) {
      const film = reel.currentTime;
      if (next < holds.length && (film >= holds[next].at - 0.001 || reel.ended)) {
        position = starts[next];
        if (skips(next)) { position += holds[next].for; next += 1; }
        else { held = next; next += 1; reel.pause(); }
      } else {
        position = Math.max(position, film + before(next));
        if (reel.ended || position >= length() - 0.005) { position = length(); stop(); say("ended"); return; }
        if (reel.paused) roll();
      }
    }
    say("time");
    requestAnimationFrame(tick);
  }
  function stop() {
    if (!playing) return;
    playing = false;
    reel.pause();
    say("pause");
  }
  Object.defineProperties(deck, {
    time: { get: () => position, set: (to) => { position = Math.min(length(), Math.max(0, to)); place(); if (playing) { wall = performance.now(); if (held >= 0) reel.pause(); else roll(); } say("time"); } },
    length: { get: length },
    paused: { get: () => !playing },
    ended: { get: () => !playing && position >= length() - 0.005 },
    /** The hold it stands in while playing, if any. */
    holding: { get: () => (playing && held >= 0 ? holds[held] : null) },
    rate: { get: () => rate, set: (value) => { rate = value; reel.playbackRate = value; } },
  });
  /** When a moment of the recording is seen. */
  deck.seen = (film) => film + holds.reduce((sum, hold) => (hold.at < film ? sum + hold.for : sum), 0);
  deck.film = (time) => at(time).film;
  deck.play = () => {
    if (playing) return;
    if (deck.ended) position = 0;
    playing = true;
    place();
    wall = performance.now();
    say("play");
    roll();
    requestAnimationFrame(tick);
  };
  deck.pause = stop;
  return deck;
}
`;
