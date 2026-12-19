import { useState, useEffect, useCallback, useRef } from 'react';
import { RefreshCw, X, Instagram, Download, Pin } from 'lucide-react';

// 相对时间：账号面板里展示"最近更新"
function relativeTime(ms) {
  if (!ms) return '—';
  const diff = Date.now() - ms;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 86400000 * 30) return `${Math.floor(diff / 86400000)} 天前`;
  return new Date(ms).toLocaleDateString('zh-CN');
}

// 桌面小窗状态（模块级：跨 AccountList 挂载共享，桌面复用同一采集小窗）
let harvestWinRef = null;
let harvestWinUser = null;

// 后台采集：
// · 桌面（指针精确+宽屏）：打开一个固定复用的独立小窗加载该账号主页——
//   小窗保持可见即可触发 Instagram 的滚动分页，深采全自动跑完，不占用
//   焦点也不遮挡画廊主窗；无需油猴桥，脚本在小窗内自治采集。
//   同一账号小窗已开着就不重复打开；换账号则复用小窗导航过去。
// · 手机：走油猴桥（v1.4.0+）GM_openInTab 后台标签采首屏（深采等该标签
//   页可见时自动继续）；桥侧会对已开着的同账号标签去重并回报
//   bf-harvest-result；无桥降级前台新标签。
// 返回提示文案：让用户立刻知道走的哪条路。
// 非 Instagram 库（如抖音）没有采集桥/深采：桌面同样复用 bf_harvest_win 小窗
// （desktop-faraday 会拦截这个窗口名，改开壳内采集小窗并注入同一份油猴脚本）；
// 手机/无小窗时打开普通新窗口。
function openHarvest(username, profileUrl, isIg = true) {
  // desktop-faraday 壳的采集小窗约定：window.open(..., 'bf_harvest_win') 会被壳拦截并
  // 改开壳内小窗（注入同一份油猴脚本）；壳里 window.open 返回 null，别再走兜底分支。
  const isDesktopShell = typeof navigator !== 'undefined' && /\bElectron\//i.test(navigator.userAgent || '');
  if (!isIg) {
    if (!profileUrl) return `@${username} 暂无主页链接（缺少 sec_uid）`;
    if (isDesktopShell) {
      window.open(profileUrl, 'bf_harvest_win');
      return `已在桌面采集小窗打开 @${username}`;
    }
    const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
    const desktopLike = !isMobileUA
      && typeof window.matchMedia === 'function'
      && !window.matchMedia('(pointer: coarse)').matches
      && window.innerWidth >= 768;
    if (desktopLike) {
      if (harvestWinRef && !harvestWinRef.closed && harvestWinUser === username) {
        return `@${username} 已在小窗打开，未重复打开`;
      }
      const w = Math.min(460, Math.max(360, Math.round(window.innerWidth * 0.28)));
      const h = Math.min(760, Math.max(560, Math.round(window.innerHeight * 0.82)));
      const left = Math.max(0, (window.screen && window.screen.availWidth ? window.screen.availWidth : 1280) - w - 24);
      const win = window.open(profileUrl, 'bf_harvest_win', `width=${w},height=${h},left=${left},top=56`);
      if (win) {
        harvestWinRef = win;
        harvestWinUser = username;
        return `已在小窗打开 @${username}（浏览即自动采集；再次点击会复用同一小窗）`;
      }
    }
    const w2 = window.open(profileUrl, 'bf_harvest_win');
    return w2 ? `已打开 @${username} 的主页（浏览即自动采集）` : `@${username} 主页被弹窗拦截`;
  }
  const url = `https://www.instagram.com/${encodeURIComponent(username)}/`;
  if (isDesktopShell) {
    window.open(url, 'bf_harvest_win');
    return `已在桌面采集小窗打开 @${username}`;
  }
  // 桌面判定与画廊 App 的 isMobile 同源：UA 是移动端一律不算桌面
  // （部分手机浏览器会报宽视口+精确指针，单看这两项会把手机误进小窗路径）
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  const desktopLike = !isMobileUA
    && typeof window.matchMedia === 'function'
    && !window.matchMedia('(pointer: coarse)').matches
    && window.innerWidth >= 768;
  if (desktopLike) {
    if (harvestWinRef && !harvestWinRef.closed && harvestWinUser === username) {
      return `@${username} 已在小窗打开，未重复打开`;
    }
    const w = Math.min(460, Math.max(360, Math.round(window.innerWidth * 0.28)));
    const h = Math.min(760, Math.max(560, Math.round(window.innerHeight * 0.82)));
    const left = Math.max(0, (window.screen && window.screen.availWidth ? window.screen.availWidth : 1280) - w - 24);
    const win = window.open(url, 'bf_harvest_win', `width=${w},height=${h},left=${left},top=56`);
    if (win) {
      harvestWinRef = win;
      harvestWinUser = username;
      return `已在小窗打开 @${username}（小窗保持可见即自动深采，翻完自停；再次点击会复用同一小窗）`;
    }
    // 小窗被弹窗拦截 → 落回桥/后台标签路径
  }
  if (typeof window !== 'undefined' && window.__bfHarvestBridge) {
    window.postMessage({ type: 'bf-harvest-open', username }, '*');
    return `已交脚本后台打开 @${username}（首屏照常采集；深采需切到该标签页让它可见）`;
  }
  window.open(url, '_blank', 'noopener');
  return `未检测到脚本桥，已前台打开 @${username}（请把油猴脚本更新到 v1.6.0+）`;
}

// 增量深采最大页数（0=不限）：存本机 localStorage 并经油猴桥同步进脚本
// 的 GM 存储（同浏览器共享）；Instagram 页每次 tick 实时读取，改完即生效。
const DEEP_SCAN_KEY = 'bf_deepScanMaxPages';
const DEEP_SCAN_OPTIONS = [
  { v: 0, label: '不限' },
  { v: 3, label: '3' },
  { v: 5, label: '5' },
  { v: 10, label: '10' },
  { v: 20, label: '20' },
  { v: 50, label: '50' },
];

function readDeepScanMaxPages() {
  try {
    const v = parseInt(localStorage.getItem(DEEP_SCAN_KEY), 10);
    return Number.isFinite(v) && v >= 0 && v <= 200 ? v : 10;
  } catch { return 10; }
}

function pushDeepScanConfig(v) {
  try {
    if (typeof window !== 'undefined' && window.__bfHarvestBridge) {
      window.postMessage({ type: 'bf-harvest-config', deepScanMaxPages: v }, '*');
    }
  } catch { /* 无桥时仅存本机，脚本更新后打开画廊会重新同步 */ }
}

// 批量关闭采集页：桌面小窗直接 close；手机后台标签经桥关闭（桥回报数量后提示）
function closeAllHarvestPages() {
  const msgs = [];
  if (typeof window !== 'undefined' && harvestWinRef && !harvestWinRef.closed) {
    try { harvestWinRef.close(); msgs.push('已关闭采集小窗'); } catch { }
  }
  harvestWinUser = null;
  if (typeof window !== 'undefined' && window.__bfHarvestBridge) {
    window.postMessage({ type: 'bf-harvest-close-all' }, '*');
    return msgs.length ? msgs.join('；') : null; // 后台标签数量由桥回报后提示
  }
  return msgs.length ? msgs.join('；') : '没有可关闭的采集页';
}

/**
 * 账号清单（桌面 HUD 弹层与手机控制抽屉共用；按当前扫描目录所属库显示）。
 * 从 /api/instagram/accounts 拉取账号（帖子数/最近更新/平台主页链接），支持按
 * 更新时间或帖子数排序；账号行带多选框，勾选（可多选）后仅播放
 * 勾选账号的帖子；已选账号下方附当前库的主页直达链接。
 * 切换扫描目录到另一个库（Instagram / 抖音）时由接口返回的 library 决定
 * 平台链接与采集路径；普通图集目录返回空清单（显示提示）。
 */
export default function AccountList({
  accountFilter = [],
  onSelectAccount,
  pinnedAccounts = {},
  onUnpinTile,
  onClearAllPins,
  dense = false,
  maxHeight = 300,
}) {
  const [accounts, setAccounts] = useState([]);
  const [library, setLibrary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sortKey, setSortKey] = useState('recent'); // 'recent' | 'posts'
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);
  const [deepScanMax, setDeepScanMax] = useState(readDeepScanMaxPages);
  const isIg = !library || library.id === 'instagram';
  const platformLabel = library ? library.label : '';

  // 挂载时向油猴桥推一次当前设置（脚本重装/更新后打开画廊即恢复同步）
  useEffect(() => { pushDeepScanConfig(readDeepScanMaxPages()); }, []);

  // 桥侧对「同账号已开着的采集标签」去重后回报结果，覆盖默认提示
  useEffect(() => {
    function onBridgeResult(e) {
      const d = e && e.data;
      if (!d || d.type !== 'bf-harvest-result') return;
      if (d.action === 'exists' && typeof d.username === 'string') showToast(`@${d.username} 的采集页已在后台，未重复打开`);
      else if (d.action === 'failed' && typeof d.username === 'string') showToast(`@${d.username} 打开失败（脚本管理器拒绝），可稍后重试`);
      else if (d.action === 'closed-all' && Number(d.count) > 0) showToast(`已关闭 ${d.count} 个后台采集页`);
    }
    window.addEventListener('message', onBridgeResult);
    return () => window.removeEventListener('message', onBridgeResult);
  }, []);

  function setDeepScan(v) {
    setDeepScanMax(v);
    try { localStorage.setItem(DEEP_SCAN_KEY, String(v)); } catch { }
    pushDeepScanConfig(v);
  }

  function showToast(text) {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3500);
  }

  useEffect(() => () => { if (toastTimerRef.current) clearTimeout(toastTimerRef.current); }, []);

  // 兼容旧版单选字符串
  const selected = Array.isArray(accountFilter)
    ? accountFilter
    : (accountFilter ? [accountFilter] : []);

  // 窗口固定清单（按窗口号排序）；pins 会随配置持久化，刷新后仍生效
  const pinnedRows = Object.entries(pinnedAccounts)
    .filter(([, u]) => typeof u === 'string' && u)
    .sort((a, b) => Number(a[0]) - Number(b[0]));

  const fetchAccounts = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/instagram/accounts');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setLibrary(data.library || null);
      setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
    } catch (err) {
      setError(err.message || '加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const sorted = [...accounts].sort((a, b) => {
    if (sortKey === 'posts') {
      return (b.postCount - a.postCount) || (b.mediaCount - a.mediaCount);
    }
    const ua = Math.max(a.latestPostTs ? a.latestPostTs * 1000 : 0, a.mtime || 0);
    const ub = Math.max(b.latestPostTs ? b.latestPostTs * 1000 : 0, b.mtime || 0);
    return ub - ua;
  });

  const rowMinHeight = dense ? 34 : 46;
  const checkboxSize = dense ? 13 : 15;
  const profileByUser = {};
  const fullNameByUser = {};
  for (const a of accounts) {
    if (a && a.profileUrl) profileByUser[a.username] = a.profileUrl;
    if (a && a.fullName) fullNameByUser[a.username] = a.fullName;
  }

  if (!loading && !error && !library) {
    return (
      <div style={{ fontSize: dense ? '0.65rem' : '0.75rem', color: 'var(--text-muted)', padding: '8px 4px', lineHeight: 1.5 }}>
        当前扫描目录是普通图集目录，暂无账号清单。切到 Instagram 库或抖音库后可用。
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
      {/* 排序切换 + 刷新 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{ display: 'flex', gap: 3, background: 'rgba(0,0,0,0.2)', padding: '2px', borderRadius: 6, flex: 1 }}>
          {[
            { id: 'recent', label: '最近更新', title: '按最近发帖/入库时间排序' },
            { id: 'posts', label: '帖子数', title: '按已入库帖子数量排序' },
          ].map(s => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSortKey(s.id)}
              title={s.title}
              style={{
                flex: 1,
                background: sortKey === s.id ? 'var(--accent-purple)' : 'transparent',
                border: 'none',
                color: sortKey === s.id ? '#fff' : 'var(--text-secondary)',
                fontSize: dense ? '0.6rem' : '0.7rem',
                padding: dense ? '3px 6px' : '5px 8px',
                borderRadius: 4,
                cursor: 'pointer',
                fontWeight: sortKey === s.id ? 'bold' : 'normal',
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="tile-mini-btn"
          onClick={fetchAccounts}
          title="刷新账号列表"
          style={{ flexShrink: 0 }}
        >
          <RefreshCw size={dense ? 12 : 14} className={loading ? 'opencode-spin' : ''} />
        </button>
      </div>

      {/* 窗口固定清单：窗口级"只看该账号"（点击窗口上的账号名切换），刷新后仍生效 */}
      {pinnedRows.length > 0 && (
        <div
          style={{
            display: 'flex', flexDirection: 'column', gap: 4,
            background: 'rgba(168, 85, 247, 0.08)',
            border: '1px solid rgba(168, 85, 247, 0.3)',
            borderRadius: 8,
            padding: dense ? '5px 7px' : '7px 9px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: dense ? '0.6rem' : '0.68rem', color: '#d8b4fe', display: 'flex', alignItems: 'center', gap: 4, flex: 1, fontWeight: 600 }}>
              <Pin size={dense ? 10 : 12} /> 窗口固定（刷新后仍生效）
            </span>
            <button
              type="button"
              onClick={() => onClearAllPins && onClearAllPins()}
              title="解除所有窗口的固定，全部窗口恢复跟随面板范围播放"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 3,
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.14)',
                color: 'var(--text-secondary)',
                fontSize: dense ? '0.55rem' : '0.62rem',
                padding: dense ? '2px 6px' : '3px 8px',
                borderRadius: 10,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={dense ? 9 : 11} />
              清除全部固定
            </button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {pinnedRows.map(([tileId, username]) => (
              <span
                key={tileId}
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 4,
                  background: 'rgba(168, 85, 247, 0.16)',
                  border: '1px solid rgba(168, 85, 247, 0.45)',
                  color: '#d8b4fe',
                  fontSize: dense ? '0.6rem' : '0.7rem',
                  padding: dense ? '2px 6px' : '3px 8px',
                  borderRadius: 12,
                }}
              >
                <Pin size={dense ? 9 : 11} />
                窗口{Number(tileId) + 1} · {fullNameByUser[username] || `@${username}`}
                <button
                  type="button"
                  onClick={() => onUnpinTile && onUnpinTile(Number(tileId), username)}
                  title={`解除窗口 ${Number(tileId) + 1} 的固定（恢复跟随面板范围）`}
                  style={{
                    display: 'inline-flex', alignItems: 'center',
                    background: 'transparent', border: 'none',
                    color: '#d8b4fe', padding: 0, cursor: 'pointer', opacity: 0.75,
                  }}
                >
                  <X size={dense ? 9 : 11} />
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* 当前过滤提示：多选时显示已选数量，点击全部清空 */}
      {selected.length > 0 && (
        <button
          type="button"
          onClick={() => { [...selected].forEach(u => onSelectAccount && onSelectAccount(u)); }}
          title="取消全部勾选，显示全部账号"
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            background: 'rgba(168, 85, 247, 0.18)',
            border: '1px solid rgba(168, 85, 247, 0.45)',
            color: '#d8b4fe',
            fontSize: dense ? '0.65rem' : '0.75rem',
            padding: dense ? '4px 8px' : '7px 10px',
            borderRadius: 8,
            cursor: 'pointer',
          }}
        >
          <X size={dense ? 11 : 13} />
          已选 {selected.length} 个账号{selected.length <= 2 ? `（${selected.map(u => fullNameByUser[u] || `@${u}`).join('、')}）` : ''}（点击清空）
        </button>
      )}

      {/* 账号列表（多选框，勾选即播放） */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, overflowY: 'auto', maxHeight }}>
        {loading && accounts.length === 0 ? (
          <span style={{ fontSize: dense ? '0.65rem' : '0.75rem', color: 'var(--text-muted)', padding: '8px 4px' }}>
            正在加载账号...
          </span>
        ) : error ? (
          <span style={{ fontSize: dense ? '0.65rem' : '0.75rem', color: '#ef4444', padding: '8px 4px' }}>
            加载失败：{error}
          </span>
        ) : sorted.length === 0 ? (
          <span style={{ fontSize: dense ? '0.65rem' : '0.75rem', color: 'var(--text-muted)', padding: '8px 4px', lineHeight: 1.5 }}>
            {platformLabel
              ? `暂无 ${platformLabel} 账号。通过油猴脚本在 ${platformLabel} 页面采集后，账号会出现在这里。`
              : '暂无账号。'}
          </span>
        ) : (
          sorted.map(acc => {
            const active = selected.includes(acc.username);
            const updated = Math.max(acc.latestPostTs ? acc.latestPostTs * 1000 : 0, acc.mtime || 0);
            const hasManifest = acc.hasManifest !== false && (acc.hasManifest || acc.postCount > 0);
            return (
              <button
                key={acc.username}
                type="button"
                onClick={() => onSelectAccount && onSelectAccount(acc.username)}
                title={active ? `取消勾选 @${acc.username}` : `勾选 @${acc.username}（可多选，勾选的账号都会播放）`}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8,
                  minHeight: rowMinHeight,
                  padding: dense ? '4px 8px' : '7px 10px',
                  background: active ? 'rgba(168, 85, 247, 0.22)' : 'rgba(255,255,255,0.03)',
                  border: `1px solid ${active ? 'rgba(168, 85, 247, 0.5)' : 'rgba(255,255,255,0.06)'}`,
                  borderRadius: 8,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.15s',
                }}
              >
                {/* 多选框 */}
                <span
                  style={{
                    flexShrink: 0,
                    width: checkboxSize, height: checkboxSize,
                    borderRadius: 4,
                    border: `1.5px solid ${active ? '#a855f7' : 'rgba(255,255,255,0.3)'}`,
                    background: active ? '#a855f7' : 'transparent',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: checkboxSize - 5,
                    lineHeight: 1,
                    color: '#fff',
                    fontWeight: 'bold',
                  }}
                >
                  {active ? '✓' : ''}
                </span>
                <div style={{ flex: 1, minWidth: 0, lineHeight: 1.3 }}>
                  <div style={{
                    fontSize: dense ? '0.7rem' : '0.8rem',
                    fontWeight: active ? 'bold' : 600,
                    color: active ? '#d8b4fe' : 'var(--text-primary)',
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                  }}>
                    {acc.fullName || `@${acc.username}`}
                    {acc.fullName && (
                      <span style={{ fontWeight: 'normal', color: 'var(--text-muted)', marginLeft: 6, fontSize: dense ? '0.6rem' : '0.7rem' }}>
                        @{acc.username}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: dense ? '0.55rem' : '0.65rem', color: 'var(--text-muted)' }}>
                    {relativeTime(updated)}
                    {hasManifest && acc.unsortedCount > 0 ? ` · 未归类 ${acc.unsortedCount}` : ''}
                  </div>
                </div>
                <div style={{ flexShrink: 0, textAlign: 'right', lineHeight: 1.3 }}>
                  {hasManifest ? (
                    <>
                      <div style={{ fontSize: dense ? '0.65rem' : '0.75rem', color: 'var(--accent-purple)', fontWeight: 700 }}>
                        {acc.postCount} 帖
                      </div>
                      <div style={{ fontSize: dense ? '0.55rem' : '0.65rem', color: 'var(--text-muted)' }}>
                        {acc.mediaCount} 文件
                      </div>
                    </>
                  ) : (
                    <div style={{ fontSize: dense ? '0.65rem' : '0.75rem', color: 'var(--accent-purple)', fontWeight: 700 }}>
                      {acc.mediaCount} 文件
                    </div>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* 增量深采最大页数（仅 Instagram 油猴脚本支持；0=不限，翻到已采集帖子或主页底部才停） */}
      {isIg && (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span
          title="增量深采（首屏有新内容时自动往下翻页采集）的最大页数；0=不限制，整批均已采集或翻到主页底部才停。改动经油猴脚本桥实时同步，Instagram 页即刻生效"
          style={{ fontSize: dense ? '0.6rem' : '0.68rem', color: 'var(--text-muted)', flexShrink: 0, cursor: 'help' }}
        >
          深采页数
        </span>
        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
          {DEEP_SCAN_OPTIONS.map(o => (
            <button
              key={o.v}
              type="button"
              onClick={() => setDeepScan(o.v)}
              title={`增量深采最多自动翻 ${o.v === 0 ? '不限页数' : o.v + ' 页'}`}
              style={{
                background: deepScanMax === o.v ? 'var(--accent-purple)' : 'rgba(0,0,0,0.2)',
                border: 'none',
                color: deepScanMax === o.v ? '#fff' : 'var(--text-secondary)',
                fontSize: dense ? '0.6rem' : '0.68rem',
                padding: dense ? '3px 7px' : '4px 9px',
                borderRadius: 10,
                cursor: 'pointer',
                fontWeight: deepScanMax === o.v ? 'bold' : 'normal',
              }}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
      )}

      {/* 已选账号的主页直达链接（按当前库平台拼链接） */}
      {selected.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ fontSize: dense ? '0.6rem' : '0.68rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 4, flex: 1 }}>
              <Instagram size={dense ? 10 : 12} /> 已选账号主页（⬇ = {isIg ? '后台采集' : '打开主页'}）
            </span>
            {isIg && (
            <button
              type="button"
              onClick={() => { const m = closeAllHarvestPages(); if (m) showToast(m); }}
              title="批量关闭已打开的采集页（桌面采集小窗 + 手机后台采集标签）。刚点开的页面里未回传完的内容会丢失，建议等几十秒再关"
              style={{
                display: 'inline-flex', alignItems: 'center', gap: 3,
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.12)',
                color: 'var(--text-muted)',
                fontSize: dense ? '0.55rem' : '0.62rem',
                padding: dense ? '2px 6px' : '3px 8px',
                borderRadius: 10,
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={dense ? 9 : 11} />
              关闭采集页
            </button>
            )}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
            {selected.map(u => {
              const profileUrl = profileByUser[u] || (isIg ? `https://www.instagram.com/${encodeURIComponent(u)}/` : null);
              const pillStyle = {
                display: 'inline-flex', alignItems: 'center', gap: 4,
                background: 'rgba(168, 85, 247, 0.14)',
                border: '1px solid rgba(168, 85, 247, 0.4)',
                color: '#d8b4fe',
                fontSize: dense ? '0.6rem' : '0.7rem',
                padding: dense ? '3px 7px' : '4px 9px',
                borderRadius: 12,
                textDecoration: 'none',
                cursor: 'pointer',
              };
              return (
              <span key={u} style={{ display: 'inline-flex', alignItems: 'stretch', gap: 3 }}>
                {profileUrl ? (
                  <a
                    href={profileUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    title={`打开 ${fullNameByUser[u] ? `${fullNameByUser[u]}（@${u}）` : `@${u}`} 的${platformLabel || ''}主页（Ctrl/中键点击=后台标签页）`}
                    style={pillStyle}
                  >
                    <Instagram size={dense ? 10 : 12} />
                    {fullNameByUser[u] || `@${u}`} ↗
                  </a>
                ) : (
                  <span style={pillStyle} title={`${fullNameByUser[u] ? `${fullNameByUser[u]}（@${u}）` : `@${u}`} 暂无主页链接`}>
                    <Instagram size={dense ? 10 : 12} />
                    {fullNameByUser[u] || `@${u}`}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => showToast(openHarvest(u, profileByUser[u], isIg))}
                  title={isIg
                    ? `采集 @${u}：桌面=独立小窗（可见即自动深采）；手机=后台标签采首屏（深采需切到该标签页）。若手机点击前台打开了，说明还未装/更新油猴脚本`
                    : `打开 @${u} 的主页（浏览时脚本自动采集）`}
                  style={{
                    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    background: 'rgba(168, 85, 247, 0.14)',
                    border: '1px solid rgba(168, 85, 247, 0.4)',
                    color: '#d8b4fe',
                    borderRadius: 12,
                    padding: dense ? '3px 5px' : '4px 6px',
                    cursor: 'pointer',
                  }}
                >
                  <Download size={dense ? 10 : 12} />
                </button>
              </span>
              );
            })}
          </div>
        </div>
      )}

      {/* 后台采集点击反馈 */}
      {toast && (
        <div
          style={{
            position: 'fixed', bottom: 'calc(var(--hud-height) + 42px)', left: '50%', transform: 'translateX(-50%)',
            zIndex: 1200, maxWidth: '86vw',
            background: 'rgba(20,20,28,.92)', color: '#e8e6f0',
            border: '1px solid rgba(168,85,247,0.5)', borderRadius: 12,
            padding: '8px 14px', fontSize: '0.72rem', lineHeight: 1.5,
            boxShadow: '0 4px 18px rgba(0,0,0,.5)', pointerEvents: 'none',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
