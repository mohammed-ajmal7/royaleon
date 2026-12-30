export type SwipeSample = {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  elapsedMs: number;
  viewportWidth: number;
};

const EDGE_PX = 24;
const MIN_TRAVEL_PX = 72;
const MAX_DURATION_MS = 550;
const DIRECTION_RATIO = 2.2;

/** 1 = next section, -1 = previous, 0 = not a deliberate horizontal swipe. */
export function swipeStep(sample: SwipeSample): -1 | 0 | 1 {
  const { startX, viewportWidth, elapsedMs } = sample;
  // The screen edges belong to the browser's own back and forward gestures.
  if (startX < EDGE_PX || startX > viewportWidth - EDGE_PX) return 0;
  const dx = sample.endX - startX;
  const dy = sample.endY - sample.startY;
  if (elapsedMs > MAX_DURATION_MS || Math.abs(dx) < MIN_TRAVEL_PX || Math.abs(dx) < Math.abs(dy) * DIRECTION_RATIO) return 0;
  return dx < 0 ? 1 : -1;
}

const NO_SWIPE = "input, textarea, select, dialog, [popover], [role='dialog'], [role='slider'], [role='listbox'], .ri-header, [data-no-swipe]";

/** True when the gesture belongs to a control, a dialog, or something that scrolls sideways itself. */
export function ownsHorizontalGesture(target: Element): boolean {
  if (target.closest(NO_SWIPE)) return true;
  for (let node: Element | null = target; node && node !== document.body; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}
