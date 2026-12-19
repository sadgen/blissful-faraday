import { test } from 'node:test';
import assert from 'node:assert/strict';
import { midpointBetween, appendNode, MIN_NODES } from '../../src/utils/patternRules.js';

// 九宫格编号（行优先）：0 1 2 / 3 4 5 / 6 7 8

test('同行 / 同列 / 同对角线隔一格的两点有中点', () => {
  assert.equal(midpointBetween(0, 2), 1);
  assert.equal(midpointBetween(2, 0), 1);
  assert.equal(midpointBetween(0, 6), 3);
  assert.equal(midpointBetween(1, 7), 4);
  assert.equal(midpointBetween(0, 8), 4);
  assert.equal(midpointBetween(2, 6), 4);
  assert.equal(midpointBetween(6, 8), 7);
  assert.equal(midpointBetween(3, 5), 4);
});

test('相邻点、斜着相邻的点、日字跳法都没有中点', () => {
  for (const [a, b] of [[0, 1], [1, 2], [0, 3], [0, 4], [2, 4], [4, 6], [1, 3], [1, 5], [0, 5], [0, 7], [1, 6], [2, 7], [2, 3], [4, 7]]) {
    assert.equal(midpointBetween(a, b), -1, `${a}→${b}`);
    assert.equal(midpointBetween(b, a), -1, `${b}→${a}`);
  }
  assert.equal(midpointBetween(4, 4), -1);
});

test('跨点相连自动补中点；中点已选中则不重复', () => {
  assert.deepEqual(appendNode([], 0), [0]);
  assert.deepEqual(appendNode([0], 2), [0, 1, 2]);     // 左上直接到右上 → 经过上中
  assert.deepEqual(appendNode([0, 1], 2), [0, 1, 2]);
  assert.deepEqual(appendNode([0, 2], 8), [0, 2, 5, 8]); // 右上到右下 → 经过右中
  assert.deepEqual(appendNode([6], 8), [6, 7, 8]);
  assert.deepEqual(appendNode([6], 2), [6, 4, 2]);       // 左下到右上穿过中心
  assert.deepEqual(appendNode([2], 6), [2, 4, 6]);       // 反方向同理
  // 中点已在手势里（回划）：不再重复加入
  assert.deepEqual(appendNode([0, 1, 2, 4], 6), [0, 1, 2, 4, 6]);
});

test('斜向相邻不会误插中点', () => {
  assert.deepEqual(appendNode([2], 4), [2, 4]);
  assert.deepEqual(appendNode([4], 6), [4, 6]);
  assert.deepEqual(appendNode([0, 4], 8), [0, 4, 8]);
});

test('已在手势里的点不会重复加入', () => {
  assert.equal(appendNode([0, 1, 4], 4), null);
  assert.equal(appendNode([0, 1, 4], 0), null);
});

test('至少连 4 个点', () => {
  assert.equal(MIN_NODES, 4);
});
