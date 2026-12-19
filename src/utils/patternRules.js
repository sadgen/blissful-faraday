// 九宫格手势的纯规则（无 DOM / 无 React，便于单测）。
// 点编号：行优先 0..8（0 1 2 / 3 4 5 / 6 7 8）。
// 规则同 Android：至少 MIN_NODES 个点、不能重复，隔点相连时必须经过中间那个点——
// 中点还没被选中就先被选中（从左上直接划到右上，会记成 左上→上中→右上）。

export const MIN_NODES = 4;

/** a、b 在同一行 / 同一列 / 同一对角线上且正好隔一格时返回中点编号，否则 -1 */
export function midpointBetween(a, b) {
  const dr = Math.floor(b / 3) - Math.floor(a / 3);
  const dc = (b % 3) - (a % 3);
  const twoApart = (Math.abs(dr) === 2 && dc === 0) || (Math.abs(dc) === 2 && dr === 0) || (Math.abs(dr) === 2 && Math.abs(dc) === 2);
  if (!twoApart) return -1;
  return ((Math.floor(a / 3) + Math.floor(b / 3)) / 2) * 3 + ((a % 3) + (b % 3)) / 2;
}

/** 把 idx 接到手势 nodes 末尾（跨点自动补中点）。已在手势里返回 null，否则返回新数组 */
export function appendNode(nodes, idx) {
  if (nodes.includes(idx)) return null;
  const next = [...nodes];
  const last = next[next.length - 1];
  if (last !== undefined) {
    const mid = midpointBetween(last, idx);
    if (mid >= 0 && !next.includes(mid)) next.push(mid);
  }
  next.push(idx);
  return next;
}
