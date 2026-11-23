import { test } from "node:test";
import assert from "node:assert/strict";
import { positionTooltip } from "../src/ui/tooltip-position.js";
const options = {
  point: { x: 400, y: 250 },
  width: 250,
  height: 230,
  viewport: { width: 850, height: 540 },
  bounds: { left: 300, top: 150, right: 500, bottom: 350 },
};
const intersects = (p, b, w = 250, h = 230) =>
  p.left < b.right &&
  p.left + w > b.left &&
  p.top < b.bottom &&
  p.top + h > b.top;
function inside(p, o = options) {
  assert.ok(p.left >= 8 && p.top >= 8);
  assert.ok(p.left + o.width <= o.viewport.width - 8);
  assert.ok(p.top + o.height <= o.viewport.height - 8);
}
test("tooltip fits beside a central hovered feature without covering it", () => {
  const p = positionTooltip(options);
  inside(p);
  assert.equal(intersects(p, options.bounds), false);
});
test("a feature at the right edge puts the tooltip on a free side", () => {
  const o = {
    ...options,
    point: { x: 780, y: 250 },
    bounds: { left: 700, top: 100, right: 850, bottom: 400 },
  };
  const p = positionTooltip(o);
  inside(p);
  assert.ok(p.left + 250 <= 700 - 12);
});
test("placement avoids a pinned selection and map controls as well as hover", () => {
  const selected = { left: 550, top: 100, right: 850, bottom: 450 },
    control = { left: 8, top: 8, right: 170, bottom: 55 };
  const p = positionTooltip({
    ...options,
    protectedBounds: [selected],
    controls: [control],
  });
  inside(p);
  assert.equal(intersects(p, options.bounds), false);
  assert.equal(intersects(p, selected), false);
  assert.equal(intersects(p, control), false);
});
test("a feature larger than the viewport still keeps the popup inside and away from the pointer", () => {
  const o = {
    ...options,
    bounds: { left: -100, top: -100, right: 1000, bottom: 800 },
  };
  const p = positionTooltip(o);
  inside(p);
  assert.equal(
    intersects(p, { left: 388, top: 238, right: 412, bottom: 262 }),
    false,
  );
});
test("small viewport fallback stays within the map", () => {
  const o = {
    point: { x: 150, y: 170 },
    width: 250,
    height: 260,
    viewport: { width: 300, height: 340 },
    bounds: { left: 10, top: 20, right: 290, bottom: 320 },
  };
  inside(positionTooltip(o), o);
});
