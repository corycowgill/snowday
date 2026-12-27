/** A 2D canvas off the page. Older Safari has no OffscreenCanvas; a detached element does the same job. */
export function canvas2d(w: number, h: number): { cv: OffscreenCanvas; g: OffscreenCanvasRenderingContext2D } {
  let cv: OffscreenCanvas;
  if (typeof OffscreenCanvas !== 'undefined') cv = new OffscreenCanvas(w, h);
  else { const e = document.createElement('canvas'); e.width = w; e.height = h; cv = e as unknown as OffscreenCanvas; }
  // baked once and uploaded: on the GPU path long bakes freeze the whole browser
  return { cv, g: cv.getContext('2d', { willReadFrequently: true })! };
}
/** Fingers are the main way in: a phone or a tablet, not a laptop that happens to have a touch screen. */
export const touchFirst = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
