// Snapping while dragging: lines up an element's edges and centre with the page,
// the screen boundaries and the other elements.

// boxes: [{ x, y, w, h }] of the other elements.
export function snapTargets(boxes, width, screenHeight, screens) {
  const xs = [0, width / 2, width];
  const ys = [];
  for (let i = 0; i < screens; i++) ys.push(i * screenHeight, (i + 0.5) * screenHeight);
  ys.push(screens * screenHeight);
  for (const b of boxes) {
    xs.push(b.x, b.x + b.w / 2, b.x + b.w);
    ys.push(b.y, b.y + b.h / 2, b.y + b.h);
  }
  return { xs, ys };
}

function nearest(start, size, targets, threshold) {
  let best = null;
  for (const offset of [0, size / 2, size]) {
    for (const line of targets) {
      const delta = line - (start + offset);
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, line };
    }
  }
  return best;
}

// Returns the snapped position and the lines to show (null when nothing is close).
export function snap(box, targets, threshold) {
  const h = nearest(box.x, box.w, targets.xs, threshold);
  const v = nearest(box.y, box.h, targets.ys, threshold);
  return {
    x: Math.round(box.x + (h?.delta ?? 0)),
    y: Math.round(box.y + (v?.delta ?? 0)),
    lineX: h?.line ?? null,
    lineY: v?.line ?? null,
  };
}
