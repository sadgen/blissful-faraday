import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libraryOverlap } from '../../src/utils/libraryOverlap.js';

const grid = { startRow: 0, endRow: 2, columns: 2, count: 4, width: 100, height: 100, rowHeight: 100, gap: 0 };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);

test('unscaled and reduced windows remain entirely opaque', () => {
  for (const zoom of [0.5, 1]) {
    const regions = libraryOverlap({ ...grid, zoom });
    assert.ok(Object.values(regions).every(rects => rects.length === 0));
  }
});

test('only the upper window receives its horizontal/vertical/corner overlap mask', () => {
  const regions = libraryOverlap({ ...grid, zoom: 1.2 });
  assert.deepEqual(regions[0], []);
  assert.equal(regions[1].length, 1);
  assert.equal(regions[1][0].x, 0);
  assert.equal(regions[1][0].y, 0);
  near(regions[1][0].w, 1 / 6);
  near(regions[1][0].h, 1);
  assert.equal(regions[3].length, 3);
  for (const rects of Object.values(regions)) for (const rect of rects) {
    assert.ok(rect.x >= 0 && rect.y >= 0 && rect.w > 0 && rect.h > 0);
    assert.ok(rect.x + rect.w <= 1 + 1e-10 && rect.y + rect.h <= 1 + 1e-10);
  }
});

test('mobile spacing stays opaque until scaled windows actually meet', () => {
  const mobile = { ...grid, rowHeight: 104, gap: 4 };
  assert.ok(Object.values(libraryOverlap({ ...mobile, zoom: 1.02 })).every(rects => rects.length === 0));
  const regions = libraryOverlap({ ...mobile, zoom: 1.1 });
  near(regions[1][0].w, 6 / 110);
  near(regions[2][0].h, 6 / 110);
});

test('far-down scrolling and partial last pages only compute mounted windows', () => {
  const far = libraryOverlap({ ...grid, startRow: 50000, endRow: 50004, columns: 6, count: 1000000, zoom: 1.5 });
  assert.equal(Object.keys(far).length, 24);
  assert.deepEqual(far[300000], []);
  assert.ok(far[300006].length > 0);
  const last = libraryOverlap({ ...grid, endRow: 3, count: 5, zoom: 1.2 });
  assert.equal(Object.keys(last).length, 5);
  assert.equal(last[5], undefined);
});
