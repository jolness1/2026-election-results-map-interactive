import { execFileSync } from "node:child_process";
import { existsSync, rmSync, renameSync } from "node:fs";
import { buildFinalData } from "./build-final-data.mjs";
const args = process.argv.slice(2),
  opts = {};
for (let i = 0; i < args.length; i += 2) {
  if (!["--input", "--out"].includes(args[i]) || !args[i + 1])
    throw new Error(
      "Usage: data:build -- [--input final-results-directory] [--out output-directory]",
    );
  opts[args[i]] = args[i + 1];
}
const target = opts["--out"] || "public/data";
const staging = `${target}.all-staging`,
  previous = `${target}.all-previous`;
rmSync(staging, { recursive: true, force: true });
try {
  buildFinalData({
    input: opts["--input"] || "sources/final-results",
    out: staging,
  });
  execFileSync(
    process.execPath,
    ["scripts/validate-election-data.mjs", staging],
    { stdio: "inherit" },
  );
  execFileSync(
    process.execPath,
    ["scripts/validate-historical-data.mjs", staging],
    { stdio: "inherit" },
  );
  rmSync(previous, { recursive: true, force: true });
  if (existsSync(target)) renameSync(target, previous);
  try {
    renameSync(staging, target);
  } catch (e) {
    if (existsSync(previous)) renameSync(previous, target);
    throw e;
  }
  rmSync(previous, { recursive: true, force: true });
} finally {
  rmSync(staging, { recursive: true, force: true });
}
