// Test-only static server: reproduce a production /elections/2026/precincts/ prefix, not an SPA fallback.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";

const root = resolve(process.env.BUILD_ROOT || ".test-build");
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".geojson": "application/json",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};
createServer(async (request, response) => {
  const pathname = new URL(request.url, "http://localhost").pathname;
  if (pathname === "/newspack-embed-test") {
    let snippet = (await readFile("deployment/newspack-embed.html", "utf8")).replace(
      "https://projects.montanafreepress.org/elections/2026/precincts/index.html",
      "http://127.0.0.1:4176/elections/2026/precincts/index.html",
    );
    if (new URL(request.url, "http://localhost").searchParams.has("strip-styles"))
      snippet = snippet.replace(/^<style>[\s\S]*?<\/style>/m, "");
    if (new URL(request.url, "http://localhost").searchParams.has("lazy")) {
      snippet = snippet.replace('  src="http://127.0.0.1:4176/', '  data-src="http://127.0.0.1:4176/');
      snippet += `<script>requestAnimationFrame(() => {const iframe = document.querySelector("iframe.mtfp-election-embed");iframe.src = iframe.dataset.src;});</script>`;
    }
    response.setHeader("Content-Type", "text/html");
    response.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}main{max-width:677px;margin:auto}main iframe.mtfp-election-embed{height:850px!important;width:100%!important;max-width:100%!important;left:0!important;transform:none!important}</style><main>${snippet}</main>`);
    return;
  }
  if (pathname === "/article") {
    response.setHeader("Content-Type", "text/html");
    response.end(
      '<!doctype html><html lang="en"><title>Embed test</title><body style="margin:0"><iframe title="Montana election results" src="/elections/2026/precincts/index.html" style="display:block;border:0;width:100vw;height:100vh"></iframe></body></html>',
    );
    return;
  }
  const path = resolve(
    root,
    `.${pathname.replace(new RegExp("^/elections/2026/precincts"), "")}`,
  );
  if (
    !pathname.startsWith("/elections/2026/precincts/") ||
    !path.startsWith(`${root}/`)
  ) {
    response.writeHead(404).end();
    return;
  }
  try {
    const contents = await readFile(path);
    response.setHeader(
      "Content-Type",
      types[extname(path)] || "application/octet-stream",
    );
    response.end(contents);
  } catch {
    response.writeHead(404).end();
  }
}).listen(Number(process.env.PORT || 4176), "127.0.0.1");
