import { useRef, useState, useCallback } from 'react';
import { MIN_NODES, appendNode } from '../utils/patternRules';

// 九宫格手势盘（内网手势解锁 / 后台设置手势共用）。
// 指针事件统一处理鼠标拖动与手指滑动；连线规则（至少 4 个点、不重复、跨点补中点）见 utils/patternRules。

const VIEW = 300;              // SVG 逻辑边长，实际显示尺寸由 CSS 决定
const CENTER = [0.22, 0.5, 0.78]; // 三列/三行的中心位置（比例）
const HIT_R = 0.15;            // 命中半径（占边长比例）

const DOT_POS = Array.from({ length: 9 }, (_, i) => ({
  x: CENTER[i % 3] * VIEW,
  y: CENTER[Math.floor(i / 3)] * VIEW
}));

export default function PatternLock({
  onComplete,
  onIncomplete,
  disabled = false,
  shake = false,
  className = ''
}) {
  const padRef = useRef(null);
  const nodesRef = useRef([]);
  const drawingRef = useRef(false);
  const [nodes, setNodes] = useState([]);
  const [pointer, setPointer] = useState(null);   // 手指/鼠标当前点（画线末端），逻辑坐标

  // 指针 → 手势盘逻辑坐标
  const toLocal = (e) => {
    const rect = padRef.current.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * VIEW,
      y: ((e.clientY - rect.top) / rect.height) * VIEW
    };
  };

  // 离指针最近、且在命中半径内的未选中点；没有返回 -1
  const hitTest = (pt) => {
    let best = -1;
    let bestDist = HIT_R * VIEW;
    DOT_POS.forEach((pos, i) => {
      if (nodesRef.current.includes(i)) return;
      const d = Math.hypot(pt.x - pos.x, pt.y - pos.y);
      if (d <= bestDist) { bestDist = d; best = i; }
    });
    return best;
  };

  const addNode = (idx) => {
    const next = appendNode(nodesRef.current, idx);
    if (!next) return;
    nodesRef.current = next;
    setNodes(next);
    try { navigator.vibrate?.(8); } catch { /* 无震动能力时忽略 */ }
  };

  const finish = useCallback(() => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setPointer(null);
    const done = nodesRef.current;
    // 画完先停一瞬让用户看清轨迹，再清盘
    setTimeout(() => {
      nodesRef.current = [];
      setNodes([]);
    }, done.length >= MIN_NODES ? 260 : 140);
    if (done.length >= MIN_NODES) onComplete?.(done);
    else onIncomplete?.(done);
  }, [onComplete, onIncomplete]);

  const handleDown = (e) => {
    if (disabled) return;
    // 只跟一根手指/主键
    if (e.button !== undefined && e.button !== 0) return;
    const pt = toLocal(e);
    const hit = hitTest(pt);
    if (hit < 0) return;
    e.preventDefault();
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* 捕获失败时仍可继续画 */ }
    drawingRef.current = true;
    nodesRef.current = [];
    setNodes([]);
    setPointer(pt);
    addNode(hit);
  };

  const handleMove = (e) => {
    if (!drawingRef.current) return;
    const pt = toLocal(e);
    setPointer(pt);
    const hit = hitTest(pt);
    if (hit >= 0) addNode(hit);
  };

  const points = nodes.map(i => DOT_POS[i]);
  const trail = pointer && points.length > 0 ? [...points, pointer] : points;

  return (
    <div
      ref={padRef}
      className={`pattern-lock ${shake ? 'shake' : ''} ${disabled ? 'disabled' : ''} ${className}`}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={finish}
      onPointerCancel={finish}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="九宫格手势"
    >
      <svg viewBox={`0 0 ${VIEW} ${VIEW}`} aria-hidden="true">
        {trail.length > 1 && (
          <polyline
            className="pattern-trail"
            points={trail.map(p => `${p.x},${p.y}`).join(' ')}
          />
        )}
        {DOT_POS.map((pos, i) => {
          const selected = nodes.includes(i);
          return (
            <g key={i} className={selected ? 'pattern-dot selected' : 'pattern-dot'}>
              {selected && <circle className="pattern-dot-halo" cx={pos.x} cy={pos.y} r={30} />}
              <circle className="pattern-dot-core" cx={pos.x} cy={pos.y} r={selected ? 15 : 11} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
