import { test } from 'node:test';
import assert from 'node:assert/strict';
import { usesMobileLayout } from '../../src/utils/layoutMode.js';
import { libraryWindow, sameLibraryViewport } from '../../src/utils/libraryWindow.js';

test('mobile devices use the independent layout even with a desktop-width viewport', () => {
  assert.equal(usesMobileLayout({ width: 1200, userAgent: 'Mozilla/5.0 (Linux; Android 15)' }), true);
  assert.equal(usesMobileLayout({ width: 1200, userAgent: 'Mozilla/5.0 (iPhone)' }), true);
  assert.equal(usesMobileLayout({ width: 1200, userAgent: 'Windows NT' }), false);
  assert.equal(usesMobileLayout({ width: 390, userAgent: 'Windows NT' }), true);
  assert.equal(usesMobileLayout({ width: 1200, view: 'mobile' }), true);
});

test('scrolling within the same visible rows does not update the React viewport', () => {
  const previous = { top: 2, width: 1200, height: 700 };
  assert.equal(sameLibraryViewport(previous, { ...previous, top: 50 }, 400), true);
  assert.equal(sameLibraryViewport(previous, { ...previous, top: 150 }, 400), false);
  assert.equal(sameLibraryViewport(previous, { ...previous, width: 1000 }, 400), false);
});

test('ten thousand albums still mount only viewport rows and two placeholder rows', () => {
  const rows = libraryWindow(50000, 800, 400, 10000);
  assert.deepEqual(rows, { first: 125, end: 127, start: 124, stop: 128 });
  assert.equal(rows.end - rows.first, 2);
  assert.deepEqual(libraryWindow(0, 800, 400, 1), { first: 0, end: 1, start: 0, stop: 1 });
});
