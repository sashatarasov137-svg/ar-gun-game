// The crosshair sits in the middle of the video, so in 0..1 video units it is (0.5, 0.5).
// Boxes are { x, y, w, h, at } in the same units; `at` is when the frame was seen.
export const MAX_AGE_MS = 500;
// People don't fill their box edge to edge, so trim the sides a bit.
const SIDE_TRIM = 0.1;

export function personInCrosshair(boxes, now) {
  return boxes.some((b) => {
    if (now - b.at > MAX_AGE_MS) return false;
    const trim = b.w * SIDE_TRIM;
    return b.x + trim <= 0.5 && 0.5 <= b.x + b.w - trim && b.y <= 0.5 && 0.5 <= b.y + b.h;
  });
}
