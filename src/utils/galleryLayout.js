const GRIDS = {
  1: { cols: 1, rows: 1 },
  2: { cols: 1, rows: 2 },
  3: { cols: 3, rows: 1 },
  4: { cols: 2, rows: 2 },
  5: { cols: 5, rows: 1 },
  6: { cols: 2, rows: 3 },
  12: { cols: 6, rows: 2 },
};

export function galleryGrid(tileCount) {
  return GRIDS[tileCount] || GRIDS[1];
}

export function libraryGeometry({ width, height, tileCount, isMobile }) {
  const { cols, rows } = galleryGrid(tileCount);
  const gap = isMobile ? 4 : 0;
  const cellWidth = Math.max(1, (width - gap * (cols - 1)) / cols);
  const cellHeight = Math.max(1, (height - gap * (rows - 1)) / rows);
  return { columns: cols, rows, gap, width: cellWidth, height: cellHeight, rowHeight: cellHeight + gap };
}
