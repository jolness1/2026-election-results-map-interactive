import { existsSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { build } from "vite";
import { parseEnv } from "node:util";

const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--plan-only"))
  throw new Error("Usage: build-production.mjs [--plan-only]");
const planOnly = args.includes("--plan-only");
// Never silently use the developer's .env.local token for a release.
if (
  !planOnly &&
  !process.env.VITE_MAPBOX_TOKEN &&
  !existsSync(".env.production.local")
) {
  throw new Error(
    "Set VITE_MAPBOX_TOKEN in the build environment or create .env.production.local with the production public token.",
  );
}
const token =
  process.env.VITE_MAPBOX_TOKEN ||
  (existsSync(".env.production.local")
    ? parseEnv(readFileSync(".env.production.local", "utf8")).VITE_MAPBOX_TOKEN
    : "") ||
  "";
if (!planOnly && (!token.startsWith("pk.") || token.includes("placeholder"))) {
  throw new Error("A production public Mapbox token (pk.) is required.");
}
await build({
  mode: "production",
  define: { "import.meta.env.VITE_MAPBOX_TOKEN": JSON.stringify(token) },
});
const files = {};
function inventory(directory, prefix = "") {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === ".DS_Store") continue;
    const relative = prefix + entry.name;
    if (entry.isDirectory())
      inventory(`${directory}/${entry.name}`, `${relative}/`);
    else
      files[relative] = createHash("sha256")
        .update(readFileSync(`${directory}/${entry.name}`))
        .digest("hex");
  }
}
inventory("dist");
// Local release receipt: never uploaded, contains no token.
writeFileSync(
  "dist/.production-build.json",
  JSON.stringify(
    { builtAt: new Date().toISOString(), publishable: !planOnly, files },
    null,
    2,
  ),
);
console.log(
  planOnly
    ? "Local plan build ready; receipt forbids publication. Configure a production token and rebuild for release."
    : "Production build ready. Preview dist/ before applying the deployment plan.",
);
