#!/usr/bin/env node
import { main } from "./cli/main.js";

// Whoever reads this may stop early, as `| head` does.
process.stdout.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code !== "EPIPE") throw error;
});
process.exitCode = await main(process.argv.slice(2));
