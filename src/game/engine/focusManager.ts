/**
 * Centralized focus management helper for Salmon Drift.
 * Guarantees keyboard focus reliably returns to the WebGL canvas after
 * closing any modal or leaving the garage (preserving the Firefox blur fix).
 */
export function focusGameCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  try {
    if (canvas.tabIndex < 0) canvas.tabIndex = 0;
    canvas.focus({ preventScroll: true });
    if (typeof window !== 'undefined') window.focus();
  } catch {
    // Browser may reject programmatic focus; capture-phase keydown listeners remain active.
  }
}

export function clearAndRefocusGame(
  clearInputs: () => void,
  focusGame: () => void,
): void {
  clearInputs();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => focusGame());
  } else {
    focusGame();
  }
}
