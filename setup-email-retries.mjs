import { readFile, writeFile } from "node:fs/promises";

import { resolve } from "node:path";

import { pathToFileURL } from "node:url";

import { parse, modify, applyEdits } from "jsonc-parser";

export function addEmailSchedule(source) {
  const errors = [];
  const config = parse(source, errors, {
    allowTrailingComma: true
  });
  if (errors.length || !config || typeof config !== "object" || Array.isArray(config)) throw new Error("Invalid Wrangler configuration");
  if (config.triggers !== undefined && (!config.triggers || typeof config.triggers !== "object" || Array.isArray(config.triggers))) throw new Error("Invalid trigger configuration");
  const schedules = config.triggers?.crons ?? [];
  if (!Array.isArray(schedules) || schedules.some(value => typeof value !== "string")) throw new Error("Invalid trigger schedules");
  if (schedules.includes("*/5 * * * *")) return source;
  return applyEdits(source, modify(source, [ "triggers", "crons" ], [ ...schedules, "*/5 * * * *" ], {
    formattingOptions: {
      insertSpaces: true,
      tabSize: 2,
      eol: source.includes("\r\n") ? "\r\n" : "\n"
    }
  }));
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const filename = new URL("../wrangler.jsonc", import.meta.url);
    const source = await readFile(filename, "utf8");
    const updated = addEmailSchedule(source);
    if (updated !== source) await writeFile(filename, updated);
    console.log(updated === source ? "The booking email retry schedule is already present." : "Added the booking email retry schedule. Deploy the website to activate it.");
  } catch {
    console.error("Could not update the email retry schedule. Check that wrangler.jsonc exists and contains valid configuration.");
    process.exitCode = 1;
  }
}
