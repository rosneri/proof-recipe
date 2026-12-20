export {
  test,
  expect,
  variations,
  type Actors,
  type ProofOptions,
  type RecordingSize,
  type ScenarioOption,
  type VariationArgs,
} from "./proof.js";
export {
  narrator,
  recordName,
  type HtmlMoments,
  type Narrator,
  type NarratorOptions,
  type Proof,
  type TrackOptions,
} from "./narrator.js";
export { clockOffset, placed } from "./place.js";
export { forkOf, paramsOf, shownOf, withForks, type Shown } from "./scenarios.js";
export { minimumHold, tailHold, waitBeforeNext } from "./hold.js";
export type * from "./types.js";
export { capturePage, type CaptureOptions } from "./capture.js";
