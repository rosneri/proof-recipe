import { readFileSync, writeFileSync } from "node:fs";
import { withParts } from "./reference-parts.js";

/** Writes the commands, options and variables into docs/reference.md, as the code has them. */
const path: string = new URL("../docs/reference.md", import.meta.url).pathname;
writeFileSync(path, withParts(readFileSync(path, "utf8")));
