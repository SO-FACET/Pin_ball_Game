export const GRID_SIZE = 12;
const cellCount = GRID_SIZE ** 2;
const orientations = ['portrait', 'landscape'];

export function addTouch(grid, x, y, width, height) {
  if (![x, y, width, height].every(Number.isFinite) ||
      x < 0 || y < 0 || x >= width || y >= height) return;
  const orientation = height >= width ? 'portrait' : 'landscape';
  const counts = grid[orientation] ??= Array(cellCount).fill(0);
  const index = Math.floor(y / height * GRID_SIZE) * GRID_SIZE + Math.floor(x / width * GRID_SIZE);
  counts[index] = Math.min(255, counts[index] + 1);
}

// An optional client annotation. Only fixed-size, bounded counts can enter the
// verification queue or operator logs. Malformed annotations leave scoring intact.
export function cleanTouchGrid(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const clean = {};
  for (const orientation of orientations) {
    const counts = value[orientation];
    if (Array.isArray(counts) && counts.length === cellCount &&
        counts.every(n => Number.isInteger(n) && n >= 0 && n <= 255) && counts.some(n => n > 0)) {
      clean[orientation] = counts.slice();
    }
  }
  return Object.keys(clean).length ? clean : undefined;
}
