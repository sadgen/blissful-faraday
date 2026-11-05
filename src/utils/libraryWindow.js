// Quantize scrolling to row boundaries; scrolling inside the same rows does not
// require any React update or player reconciliation.
export function libraryWindow(top, height, rowHeight, rowCount) {
  const first = Math.max(0, Math.min(rowCount, Math.floor(top / rowHeight)));
  const end = Math.min(rowCount, Math.ceil((top + height) / rowHeight));
  return { first, end, start: Math.max(0, first - 1), stop: Math.min(rowCount, end + 1) };
}

export function sameLibraryViewport(previous, next, rowHeight, overflow = 0) {
  if (previous.width !== next.width || previous.height !== next.height) return false;
  return Math.floor(Math.max(0, previous.top - overflow) / rowHeight) === Math.floor(Math.max(0, next.top - overflow) / rowHeight)
    && Math.ceil((previous.top + previous.height + overflow) / rowHeight) === Math.ceil((next.top + next.height + overflow) / rowHeight);
}
