import { execFileSync } from "node:child_process";
import { existsSync, rmSync, renameSync } from "node:fs";
const args = process.argv.slice(2),
  outIndex = args.indexOf("--out");
if (outIndex !== -1 && !args[outIndex + 1])
  throw new Error("--out requires a directory");
const target = outIndex === -1 ? "public/data" : args[outIndex + 1];
const staging = `${target}.all-staging`,
  previous = `${target}.all-previous`;
const buildArgs = [...args];
if (outIndex === -1) buildArgs.push("--out", staging);
else buildArgs[outIndex + 1] = staging;
rmSync(staging, { recursive: true, force: true });
try {
  execFileSync(
    process.execPath,
    ["scripts/build-election-data.mjs", ...buildArgs],
    { stdio: "inherit" },
  );
  execFileSync(
    process.execPath,
    ["scripts/build-historical-data.mjs", staging],
    { stdio: "inherit" },
  );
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
