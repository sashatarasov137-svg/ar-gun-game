// Boxes are { x, y, w, h, at } in 0..1 units of the video; `at` is when the frame was seen.
export const MAX_AGE_MS = 500;
// The spotter can miss a person for a frame or two, so remember them briefly.
const MEMORY_MS = 250;
// People don't fill their box edge to edge, so trim the sides a bit.
const SIDE_TRIM = 0.1;

const fresh = (b, now) => now - b.at <= MAX_AGE_MS;

export function remember(old, found, now) {
  return found.length ? found : old.filter((b) => now - b.at <= MEMORY_MS);
}

// The crosshair sits in the middle of the video at any zoom, so it is always (0.5, 0.5).
// Returns the person being aimed at (the closest one), or null.
export function targetInCrosshair(boxes, now) {
  const hits = boxes.filter((b) => {
    const trim = b.w * SIDE_TRIM;
    return fresh(b, now) && b.x + trim <= 0.5 && 0.5 <= b.x + b.w - trim && b.y <= 0.5 && 0.5 <= b.y + b.h;
  });
  return hits.sort((a, b) => b.h - a.h)[0] ?? null;
}

// The video is cropped to fill the screen, and the scope zooms in.
// Turns a video box into a screen box, where 0..1 is what the player can see.
export function toScreen(b, { videoAspect, screenAspect, zoom = 1 }) {
  const sx = Math.max(1, videoAspect / screenAspect) * zoom;
  const sy = Math.max(1, screenAspect / videoAspect) * zoom;
  return { x: (b.x - 0.5) * sx + 0.5, y: (b.y - 0.5) * sy + 0.5, w: b.w * sx, h: b.h * sy };
}

// The biggest person the player can really see on screen, as a screen box, or null.
export function personOnScreen(boxes, now, shape) {
  const seen = boxes.filter((b) => fresh(b, now)).map((b) => toScreen(b, shape)).filter((b) => {
    const shown = Math.min(1, b.x + b.w) - Math.max(0, b.x);
    return shown >= Math.min(b.w * 0.25, 0.25) && b.y < 1 && b.y + b.h > 0;
  });
  return seen.sort((a, b) => b.h - a.h)[0] ?? null;
}
