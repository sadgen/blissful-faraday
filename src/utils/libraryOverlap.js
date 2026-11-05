// Only inspect the virtualized rows, never the entire album list. Regions are
// relative to the later (upper) window so the lower window stays opaque.
export function libraryOverlap({ startRow, endRow, columns, count, width, height, rowHeight, gap, zoom }) {
  const positions = {};
  const regions = {};
  const first = startRow * columns;
  const last = Math.min(count, endRow * columns);
  for (let index = first; index < last; index++) {
    const row = Math.floor(index / columns);
    const col = index % columns;
    const scaledWidth = width * zoom;
    const scaledHeight = height * zoom;
    positions[index] = {
      left: col * (width + gap) + (width - scaledWidth) / 2,
      top: row * rowHeight + (height - scaledHeight) / 2,
      width: scaledWidth,
      height: scaledHeight,
    };
    regions[index] = [];
    if (zoom <= 1) continue;
    const upper = positions[index];
    for (let previous = first; previous < index; previous++) {
      const lower = positions[previous];
      const left = Math.max(upper.left, lower.left);
      const top = Math.max(upper.top, lower.top);
      const right = Math.min(upper.left + upper.width, lower.left + lower.width);
      const bottom = Math.min(upper.top + upper.height, lower.top + lower.height);
      if (right <= left || bottom <= top) continue;
      regions[index].push({
        x: (left - upper.left) / upper.width,
        y: (top - upper.top) / upper.height,
        w: (right - left) / upper.width,
        h: (bottom - top) / upper.height,
      });
    }
  }
  return regions;
}
