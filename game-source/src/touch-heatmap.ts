import {addTouch, cleanTouchGrid, GRID_SIZE} from '../../shared/touch-grid.js';

type Grid = Partial<Record<'portrait'|'landscape', number[]>>;
type Preferences = {sofacetCookiePreferences?: {allows(category:string):boolean}};

export function connectTouchHeatmap(toggle:HTMLInputElement, overlay:HTMLCanvasElement) {
  let grid:Grid = {};
  const consentHost = window.top || window;
  function allowed() {
    try { return (consentHost as Window & Preferences).sofacetCookiePreferences?.allows('analytics') === true }
    catch { return false }
  }
  overlay.width = overlay.height = GRID_SIZE;
  function draw() {
    overlay.hidden = !toggle.checked || !allowed();
    if (overlay.hidden) return;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, GRID_SIZE, GRID_SIZE);
    const counts = grid[innerHeight >= innerWidth ? 'portrait' : 'landscape'];
    counts?.forEach((n, i) => {
      if (!n) return;
      const strength = Math.min(1, Math.log2(n + 1) / 6);
      ctx.fillStyle = `hsla(${52 - 50 * strength},100%,55%,${.22 + .5 * strength})`;
      ctx.fillRect(i % GRID_SIZE, Math.floor(i / GRID_SIZE), 1, 1);
    });
  }
  function syncConsent() {
    toggle.disabled = !allowed();
    if (toggle.disabled) { grid = {}; toggle.checked = false }
    draw();
  }
  try { consentHost.addEventListener('sofacet:cookie-preferences', syncConsent) } catch {}
  window.addEventListener('resize', draw);
  toggle.addEventListener('change', draw);
  syncConsent();
  return {
    record(event:PointerEvent) {
      if (event.pointerType !== 'touch' || !allowed()) return;
      addTouch(grid, event.clientX, event.clientY, innerWidth, innerHeight);
      if (toggle.checked) draw();
    },
    reset() { grid = {}; draw() },
    snapshot() { return allowed() ? cleanTouchGrid(grid) : undefined }
  };
}
