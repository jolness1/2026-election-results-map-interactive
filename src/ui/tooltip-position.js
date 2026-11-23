const clamp = (value, min, max) =>
  Math.max(min, Math.min(value, Math.max(min, max)));
const overlap = (a, b) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

// Prefer free space beside the feature, with map-edge positions as a fallback
// when the feature itself occupies most of the viewport. Never move the camera.
export function positionTooltip({
  point,
  width,
  height,
  viewport,
  bounds,
  protectedBounds = [],
  controls = [],
  inset = 8,
  gap = 12,
}) {
  const maxX = viewport.width - width - inset;
  const maxY = viewport.height - height - inset;
  const centeredX = point.x - width / 2;
  const centeredY = point.y - height / 2;
  const candidates = [
    ...(bounds
      ? [
          [bounds.right + gap, centeredY],
          [bounds.left - gap - width, centeredY],
          [centeredX, bounds.top - gap - height],
          [centeredX, bounds.bottom + gap],
        ]
      : []),
    [inset, centeredY],
    [maxX, centeredY],
    [centeredX, inset],
    [centeredX, maxY],
    [inset, inset],
    [maxX, inset],
    [inset, maxY],
    [maxX, maxY],
    [point.x + gap, point.y + gap],
    [point.x - gap - width, point.y + gap],
    [point.x + gap, point.y - gap - height],
    [point.x - gap - width, point.y - gap - height],
  ];
  const area = Math.max(1, width * height);
  const diagonal = Math.max(1, Math.hypot(viewport.width, viewport.height));
  const cursor = {
    left: point.x - gap,
    top: point.y - gap,
    right: point.x + gap,
    bottom: point.y + gap,
  };
  return candidates
    .map(([x, y]) => {
      const left = clamp(x, inset, maxX),
        top = clamp(y, inset, maxY);
      const rect = { left, top, right: left + width, bottom: top + height };
      const featureOverlap = [bounds, ...protectedBounds]
        .filter(Boolean)
        .reduce(
          (sum, b) =>
            sum +
            overlap(rect, {
              left: b.left - gap,
              top: b.top - gap,
              right: b.right + gap,
              bottom: b.bottom + gap,
            }),
          0,
        );
      const controlOverlap = controls.reduce(
        (sum, b) =>
          sum +
          overlap(rect, {
            left: b.left - gap,
            top: b.top - gap,
            right: b.right + gap,
            bottom: b.bottom + gap,
          }),
        0,
      );
      const dx = Math.max(left - point.x, 0, point.x - rect.right),
        dy = Math.max(top - point.y, 0, point.y - rect.bottom);
      return {
        left,
        top,
        score:
          (featureOverlap / area) * 10 +
          (controlOverlap / area) * 30 +
          (overlap(rect, cursor) > 0 ? 100 : 0) +
          (Math.hypot(dx, dy) / diagonal) * 0.01,
      };
    })
    .sort((a, b) => a.score - b.score)[0];
}
