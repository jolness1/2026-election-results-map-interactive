// An iframe cannot size itself to cross-origin content through CSS alone.
export function reportEmbedHeight(app) {
  if (window.parent === window) return;
  let previousHeight = 0;
  let frame = 0;
  function report(force = false) {
    const height = Math.ceil(app.getBoundingClientRect().bottom + window.scrollY);
    if (height > 0 && (force || height !== previousHeight)) {
      window.parent.postMessage({ type: "mtfp-election:height", height }, "*");
      previousHeight = height;
    }
  }
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => report());
  });
  observer.observe(app);
  window.addEventListener("message", (event) => {
    if (event.source === window.parent && event.data?.type === "mtfp-election:request-height")
      report(true);
  });
  window.addEventListener("pagehide", () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  }, { once: true });
}
