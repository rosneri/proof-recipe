/** What a flow and a config use. The rest has a place of its own: `/reporter`, `/player`, `/summary`, `/export`. */
export {
  test,
  expect,
  variations,
  type Actors,
  type ClaimOptions,
  type Mask,
  type SignIn,
  type ProofOptions,
  type RecordingSize,
  type ScenarioOption,
  type VariationArgs,
  type VariationOptions,
  type VideoFrom,
} from "./proof.js";
export {
  narrator,
  recordName,
  type CheckOptions,
  type HtmlMoments,
  type Narrator,
  type NarratorOptions,
  type Proof,
  type StepOptions,
  type TrackOptions,
  type WatchOptions,
} from "./narrator.js";
export type * from "./types.js";
export { runFormat } from "./types.js";
export { capturePage, type CaptureOptions } from "./capture.js";
export { rememberLoaded, type Loaded, type LoadedFile } from "./loaded.js";
export { describeUpdate, lookedOver, updateProofs, type Update, type UpdateOptions } from "./update.js";
export { contentsOf, contentsText, isUnsafe, type Contents } from "./contents.js";
