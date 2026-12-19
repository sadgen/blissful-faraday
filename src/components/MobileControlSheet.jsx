import React, { useEffect } from 'react';
import {
  Monitor, Library, SlidersHorizontal, Grid2x2, Gauge, Sparkles, Film, LayoutGrid,
  ArrowUpDown, Images, Filter, Instagram, FolderOpen, History, Trash2, RotateCcw, Shuffle,
  Shield, Minus, Plus
} from 'lucide-react';
import SecurityCenter from './SecurityCenter';
import AccountList from './AccountList';

// 三个页签：显示（怎么看）/ 图库（看什么）/ 配置（服务器侧的系统设置，对应桌面「高级系统设置」抽屉）
const TABS = [
  { id: 'display', label: '显示设置', icon: Monitor },
  { id: 'gallery', label: '图库设置', icon: Library },
  { id: 'config', label: '配置', icon: SlidersHorizontal },
];

const TRANSITION_EFFECTS = [
  { id: 'ken-burns', label: '温和缩放' },
  { id: 'fade', label: '平滑渐变' },
  { id: 'slide', label: '滑入' },
  { id: 'none', label: '关闭' },
];
const TRANSITION_LABEL = Object.fromEntries(TRANSITION_EFFECTS.map(e => [e.id, e.label]));

const SORT_METHODS = [
  { id: 'random', label: '随机乱序' },
  { id: 'name', label: '按名称' },
  { id: 'date', label: '按时间' },
];

const DAY_RANGES = [['0', '全部'], ['1', '1天'], ['3', '3天'], ['7', '7天'], ['14', '14天'], ['30', '30天'], ['90', '90天']];

/** 滑杆行：[-] 滑杆 [+] 当前值；不传 onStep 则只有滑杆和数值 */
function SliderRow({ min, max, step, value, onChange, display, onStep, ariaLabel }) {
  return (
    <div className="mobile-sheet-slider">
      {onStep && (
        <button type="button" className="mobile-step-btn" aria-label="减小" onClick={() => onStep(-1)}>
          <Minus size={16} />
        </button>
      )}
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="mobile-range-slider"
      />
      {onStep && (
        <button type="button" className="mobile-step-btn" aria-label="增大" onClick={() => onStep(1)}>
          <Plus size={16} />
        </button>
      )}
      <span className="mobile-range-value">{display}</span>
    </div>
  );
}

function Card({ icon: Icon, title, value, children }) {
  return (
    <div className="mobile-sheet-card">
      <div className="mobile-sheet-card-head">
        <div className="mobile-sheet-card-title"><Icon size={15} /> {title}</div>
        {value && <span className="mobile-sheet-value">{value}</span>}
      </div>
      {children}
    </div>
  );
}

export default function MobileControlSheet({
  isOpen,
  onClose,
  activeTab,
  onTabChange,
  isLibraryMode = false,
  collections = [],
  tileCount,
  setTileCount,
  setIsAutoTiling,
  globalSpeed,
  setGlobalSpeed,
  sortMethod,
  setSortMethod,
  sortDirs,
  setSortDirs,
  shuffleAllTiles,
  zoomScale,
  setZoomScale,
  zoomIn,
  zoomOut,
  inputScanDir,
  setInputScanDir,
  handleSaveDirectory,
  dirError,
  isSubmittingDir,
  scanDirectory,
  fetchCollections,
  fetchCacheInfo,
  directoryHistory = [],
  onRemoveHistoryItem,
  // Security props
  adminConfig,
  authError,
  fetchAdminConfig,
  onUpdateConfig,
  onRevokeSession,
  onClearLogs,
  onLogout,
  isSyncMode,
  setIsSyncMode,
  globalTransitionEffect = 'none',
  setGlobalTransitionEffect,
  videoSpeed,
  setVideoSpeed,
  imageSort,
  setImageSort,
  recentPostDays,
  setRecentPostDays,
  recentDlDays,
  setRecentDlDays,
  personFilter = '-',
  setPersonFilter,
  accountFilter = [],
  onSelectAccount,
  pinnedAccounts = {},
  onUnpinTile,
  onClearAllPins,
  onOpenGridView,
  onRestartPlayback,
}) {
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(false);
  const historyRef = React.useRef(null);
  // 「恢复内置目录」两步确认：误触会让画廊看起来像空了（见 2026-09-12 事故）
  const [confirmReset, setConfirmReset] = React.useState(false);
  const [isResetting, setIsResetting] = React.useState(false);
  const [resetError, setResetError] = React.useState('');
  const [libraries, setLibraries] = React.useState([]);

  React.useEffect(() => {
    let alive = true;
    fetch('/api/libraries').then(r => (r.ok ? r.json() : null)).then(d => {
      if (alive && d && Array.isArray(d.libraries)) setLibraries(d.libraries);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  React.useEffect(() => {
    function handleClickOutside(event) {
      if (historyRef.current && !historyRef.current.contains(event.target)) {
        setIsHistoryOpen(false);
      }
    }
    if (isHistoryOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isHistoryOpen]);

  // Fetch cache info on load/open
  useEffect(() => {
    if (isOpen) {
      fetchCacheInfo();
    }
  }, [isOpen]);

  // 切到「配置」页签才拉安全配置
  useEffect(() => {
    if (isOpen && activeTab === 'config') {
      fetchAdminConfig();
    }
  }, [isOpen, activeTab, fetchAdminConfig]);

  // 非默认项角标：提醒有设置与默认不同
  const displayDirty = zoomScale !== 1 || globalTransitionEffect !== 'none' || isSyncMode || videoSpeed !== 2;
  const galleryDirty = sortMethod !== 'random' || imageSort !== 'name' || recentPostDays > 0 || recentDlDays > 0
    || personFilter !== '-' || (Array.isArray(accountFilter) ? accountFilter.length > 0 : !!accountFilter);
  const tabDots = { display: displayDirty, gallery: galleryDirty, config: false };

  const handleGridPresetClick = (count) => {
    setIsAutoTiling(false);
    setTileCount(count);
  };

  const stepSpeed = (dir) => setGlobalSpeed(Math.min(5000, Math.max(500, globalSpeed + dir * 500)));
  const stepVideoSpeed = (dir) => setVideoSpeed(Math.min(5, Math.max(1, Math.round((videoSpeed + dir * 0.5) * 10) / 10)));

  const sortDirDisabled = sortMethod === 'random';
  const activeSortDir = sortDirDisabled ? null : sortDirs?.[sortMethod];
  const sortValue = sortDirDisabled
    ? '随机'
    : sortMethod === 'name'
      ? (activeSortDir === 'desc' ? '名称 Z→A' : '名称 A→Z')
      : (activeSortDir === 'asc' ? '时间 最早在前' : '时间 最新在前');

  // 恢复为项目内置 resources/（与桌面抽屉同一条接口），成功后重新拉图集
  const handleResetToDefault = async () => {
    setIsResetting(true);
    setResetError('');
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scanDirectory: 'RESET_TO_DEFAULT' })
      });
      const data = await res.json();
      if (!res.ok || data.error) throw new Error(data.error || '无法恢复内置目录');
      setInputScanDir(data.scanDirectory || '');
      setConfirmReset(false);
      await fetchCollections();
    } catch (err) {
      setResetError(err.message || '无法恢复内置目录');
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <>
      {/* 1. Semi-transparent backdrop blur */}
      <div
        className={`mobile-sheet-backdrop ${isOpen ? 'open' : ''}`}
        onClick={onClose}
      />

      {/* 2. Slide-up bottom sheet panel */}
      <div className={`mobile-control-sheet ${isOpen ? 'open' : ''}`} role="dialog" aria-label="设置">
        {/* Visual Drag Handle */}
        <div className="mobile-sheet-handle" onClick={onClose} />

        {/* Content Container */}
        <div className="mobile-sheet-content">

          {/* 页签栏（吸顶：滚到哪都能切类） */}
          <div className="mobile-sheet-tabs" role="tablist">
            {TABS.map(tab => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={`mobile-sheet-tab ${activeTab === tab.id ? 'active' : ''}`}
                  onClick={() => onTabChange(tab.id)}
                >
                  <Icon size={14} />
                  {tab.label}
                  {tabDots[tab.id] && <i className="mobile-tab-dot" aria-label="有非默认设置" />}
                </button>
              );
            })}
          </div>

          {activeTab === 'display' && (
            <div className="mobile-sheet-tabpane" role="tabpanel">

              <Card icon={Grid2x2} title={isLibraryMode ? '图集卡片大小' : '分屏布局'} value={`${tileCount} 屏`}>
                <div className="mobile-grid-selectors">
                  {[1, 2, 4, 6].map(count => (
                    <button
                      key={count}
                      type="button"
                      className={`mobile-capsule-btn ${tileCount === count ? 'active' : ''}`}
                      onClick={() => handleGridPresetClick(count)}
                    >
                      {count} 屏
                    </button>
                  ))}
                </div>
              </Card>

              <Card icon={LayoutGrid} title="图集显示大小" value={`${Math.round(zoomScale * 100)}%`}>
                <SliderRow
                  ariaLabel="图集显示大小"
                  min={0.3} max={1.5} step={0.05} value={zoomScale}
                  onChange={setZoomScale}
                  onStep={dir => (dir > 0 ? zoomIn() : zoomOut())}
                  display={`${Math.round(zoomScale * 100)}%`}
                />
                <div className="mobile-sheet-hint">在屏幕右边缘滑动，可随时呼出竖向缩放滑杆</div>
              </Card>

              <Card icon={Gauge} title="轮播" value={`${globalSpeed / 1000}秒 · ${isSyncMode ? '同步' : '异步'}`}>
                <SliderRow
                  ariaLabel="自动轮播速度"
                  min={0.5} max={5} step={0.5} value={globalSpeed / 1000}
                  onChange={v => setGlobalSpeed(v * 1000)}
                  onStep={stepSpeed}
                  display={`${globalSpeed / 1000}秒`}
                />
                <div className="mobile-sheet-row-label">切换模式</div>
                <div className="mobile-capsule-group">
                  <button
                    type="button"
                    className={`mobile-capsule-btn ${!isSyncMode ? 'active' : ''}`}
                    onClick={() => setIsSyncMode(false)}
                  >
                    各自独立
                  </button>
                  <button
                    type="button"
                    className={`mobile-capsule-btn ${isSyncMode ? 'active' : ''}`}
                    onClick={() => setIsSyncMode(true)}
                  >
                    同时切换
                  </button>
                </div>
              </Card>

              <Card icon={Sparkles} title="过渡动画" value={TRANSITION_LABEL[globalTransitionEffect] || '关闭'}>
                <div className="mobile-capsule-group">
                  {TRANSITION_EFFECTS.map(effect => (
                    <button
                      key={effect.id}
                      type="button"
                      className={`mobile-capsule-btn ${globalTransitionEffect === effect.id ? 'active' : ''}`}
                      onClick={() => setGlobalTransitionEffect(effect.id)}
                    >
                      {effect.label}
                    </button>
                  ))}
                </div>
                <div className="mobile-sheet-hint">短间隔（1~2 秒）建议用「平滑渐变」，观感更柔和</div>
              </Card>

              <Card icon={Film} title="视频播放倍速" value={`${videoSpeed}x`}>
                <SliderRow
                  ariaLabel="视频播放倍速"
                  min={1} max={5} step={0.5} value={videoSpeed}
                  onChange={setVideoSpeed}
                  onStep={stepVideoSpeed}
                  display={`${videoSpeed}x`}
                />
              </Card>

              <div className="mobile-sheet-section">
                <button
                  type="button"
                  className="mobile-action-btn"
                  onClick={() => {
                    onClose();
                    onOpenGridView && onOpenGridView();
                  }}
                >
                  <LayoutGrid size={16} /> 打开平铺检视
                </button>
                <div className="mobile-sheet-hint">平铺查看当前图库的全部图片（跟随当前扫描目录的库），支持快速缩放与人像纠偏</div>
              </div>
            </div>
          )}

          {activeTab === 'gallery' && (
            <div className="mobile-sheet-tabpane" role="tabpanel">

              <div className="mobile-action-btn-row">
                <button
                  type="button"
                  className="mobile-action-btn"
                  title="清空本次已看记录，重新播放一轮"
                  onClick={() => { onRestartPlayback(); onClose(); }}
                >
                  <RotateCcw size={16} />新一轮
                </button>
                <button
                  type="button"
                  className="mobile-action-btn"
                  title="重新打乱所有分屏的图集顺序"
                  onClick={() => { shuffleAllTiles(); onClose(); }}
                >
                  <Shuffle size={16} />打乱重组
                </button>
              </div>

              <Card icon={ArrowUpDown} title="图集排序" value={sortValue}>
                <div className="mobile-capsule-group">
                  {SORT_METHODS.map(method => (
                    <button
                      key={method.id}
                      type="button"
                      className={`mobile-capsule-btn ${sortMethod === method.id ? 'active' : ''}`}
                      onClick={() => setSortMethod(method.id)}
                    >
                      {method.label}
                    </button>
                  ))}
                </div>
                {!sortDirDisabled && (
                  <div className="mobile-capsule-group">
                    <button
                      type="button"
                      className={`mobile-capsule-btn ${activeSortDir === 'asc' ? 'active' : ''}`}
                      onClick={() => setSortDirs(prev => ({ ...prev, [sortMethod]: 'asc' }))}
                    >
                      {sortMethod === 'name' ? '正序 A→Z' : '最早在前'}
                    </button>
                    <button
                      type="button"
                      className={`mobile-capsule-btn ${activeSortDir === 'desc' ? 'active' : ''}`}
                      onClick={() => setSortDirs(prev => ({ ...prev, [sortMethod]: 'desc' }))}
                    >
                      {sortMethod === 'name' ? '倒序 Z→A' : '最新在前'}
                    </button>
                  </div>
                )}
              </Card>

              <Card icon={Images} title="图集内图片顺序" value={imageSort === 'date' ? '按时间' : '按名称'}>
                <div className="mobile-capsule-group">
                  {[
                    { id: 'name', label: '按名称' },
                    { id: 'date', label: '按时间' },
                  ].map(method => (
                    <button
                      key={method.id}
                      type="button"
                      className={`mobile-capsule-btn ${imageSort === method.id ? 'active' : ''}`}
                      onClick={() => setImageSort(method.id)}
                    >
                      {method.label}
                    </button>
                  ))}
                </div>
              </Card>

              <Card icon={Filter} title="筛选" value={galleryDirty ? '已启用' : '全部'}>
                <div className="mobile-sheet-row">
                  <div className="mobile-sheet-row-label">发布范围</div>
                  <div className="mobile-chip-row">
                    {DAY_RANGES.map(([v, l]) => (
                      <button
                        key={v}
                        type="button"
                        className={`mobile-chip ${String(recentPostDays) === v ? 'active' : ''}`}
                        onClick={() => setRecentPostDays(parseInt(v, 10))}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mobile-sheet-row">
                  <div className="mobile-sheet-row-label">下载范围</div>
                  <div className="mobile-chip-row">
                    {DAY_RANGES.map(([v, l]) => (
                      <button
                        key={v}
                        type="button"
                        className={`mobile-chip ${String(recentDlDays) === v ? 'active' : ''}`}
                        onClick={() => setRecentDlDays(parseInt(v, 10))}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mobile-sheet-row">
                  <div className="mobile-sheet-row-label">人像</div>
                  <div className="mobile-chip-row">
                    {[
                      { v: '-', l: '全部' },
                      { v: '1', l: '只看人像' },
                      { v: '0', l: '非人像' },
                    ].map(opt => (
                      <button
                        key={opt.v}
                        type="button"
                        className={`mobile-chip ${personFilter === opt.v ? 'active' : ''}`}
                        onClick={() => setPersonFilter && setPersonFilter(opt.v)}
                      >
                        {opt.l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mobile-sheet-hint">
                  发布按帖子时间，下载按落盘时间；开启发布范围后，没有发布时间的普通图集会隐藏。人像筛选只对开启人像识别的库（Instagram/抖音）生效，其它图集默认全部按人像计
                </div>
              </Card>

              {/* 账号过滤（懒挂载：抽屉打开才请求账号清单；抖音/IG 按当前库） */}
              {isOpen && (
                <div className="mobile-sheet-section">
                  <div className="mobile-sheet-card-head">
                    <div className="mobile-sheet-card-title"><Instagram size={15} /> 账号</div>
                    <span className="mobile-sheet-value">
                      {accountFilter.length ? `已选 ${accountFilter.length} 个` : '全部账号'}
                    </span>
                  </div>
                  <div className="mobile-sheet-hint">勾选账号（可多选）后只播放勾选账号的帖子；点击图片上的 @账号名可把单个窗口固定到该账号</div>
                  <AccountList
                    accountFilter={accountFilter}
                    onSelectAccount={(u) => {
                      // 多选勾选：保持抽屉打开便于连续勾选
                      onSelectAccount && onSelectAccount(u);
                    }}
                    pinnedAccounts={pinnedAccounts}
                    onUnpinTile={onUnpinTile}
                    onClearAllPins={onClearAllPins}
                    maxHeight={320}
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === 'config' && (
            <div className="mobile-sheet-tabpane" role="tabpanel">

              <Card icon={FolderOpen} title="扫描目录" value={`${collections ? collections.length : 0} 个图集`}>
                <div className="mobile-sheet-path" title={scanDirectory}>{scanDirectory || './resources'}</div>
                <form
                  ref={historyRef}
                  onSubmit={(e) => {
                    setIsHistoryOpen(false);
                    handleSaveDirectory(e);
                  }}
                  className="mobile-dir-form"
                  style={{ position: 'relative' }}
                >
                  <div className="mobile-dir-input-row">
                    <input
                      type="text"
                      value={inputScanDir}
                      onChange={(e) => setInputScanDir(e.target.value)}
                      className="mobile-text-input"
                      placeholder="输入服务器上的目录路径（支持 ~/...）"
                      aria-label="扫描目录路径"
                    />
                    {directoryHistory.length > 0 && (
                      <button
                        type="button"
                        className={`mobile-icon-btn ${isHistoryOpen ? 'active' : ''}`}
                        onClick={() => setIsHistoryOpen(!isHistoryOpen)}
                        title="历史扫描目录"
                        aria-label="历史扫描目录"
                      >
                        <History size={16} />
                      </button>
                    )}
                  </div>

                  {isHistoryOpen && directoryHistory.length > 0 && (
                    <div
                      className="glass-panel"
                      style={{
                        position: 'absolute',
                        bottom: 'calc(100% + 4px)',
                        left: 0,
                        right: 0,
                        zIndex: 100,
                        padding: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        boxShadow: '0 -10px 25px rgba(0,0,0,0.5)',
                        border: '1px solid rgba(255,255,255,0.12)'
                      }}
                    >
                      <div className="history-title" style={{ padding: '2px 4px 6px 4px', borderBottom: '1px solid rgba(255,255,255,0.06)', marginBottom: 4 }}>
                        <History size={12} />
                        历史扫描目录 (点击选择):
                      </div>
                      <div className="history-list" style={{ maxHeight: '140px', overflowY: 'auto' }}>
                        {directoryHistory.map((dir, idx) => (
                          <div
                            key={idx}
                            className="history-item"
                            onClick={() => {
                              setInputScanDir(dir);
                              setIsHistoryOpen(false);
                            }}
                            style={{ margin: 0, background: 'rgba(255,255,255,0.02)' }}
                          >
                            <span className="history-item-text" title={dir} style={{ fontSize: '0.75rem' }}>
                              {dir}
                            </span>
                            <button
                              type="button"
                              className="history-item-delete"
                              title="删除此历史记录"
                              onClick={(e) => {
                                e.stopPropagation();
                                onRemoveHistoryItem(dir);
                              }}
                              style={{ background: 'none', border: 'none', padding: 0 }}
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {libraries.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, margin: '2px 0 8px' }}>
                      <span className="mobile-sheet-hint" style={{ margin: 0 }}>库快捷填入:</span>
                      {libraries.map(lib => (
                        <button
                          key={lib.id}
                          type="button"
                          className="mobile-chip"
                          onClick={() => setInputScanDir(lib.root)}
                          disabled={!lib.exists}
                          style={{ opacity: lib.exists ? 1 : 0.45 }}
                          title={lib.exists ? lib.root : `${lib.root} 不存在`}
                        >
                          {lib.label} 库
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="mobile-action-btn-row">
                    <button
                      type="button"
                      onClick={() => {
                        setInputScanDir(scanDirectory);
                        setIsHistoryOpen(false);
                      }}
                      className="mobile-action-btn"
                      disabled={isSubmittingDir}
                    >
                      重置
                    </button>
                    <button
                      type="submit"
                      className="mobile-action-btn primary"
                      disabled={isSubmittingDir || !inputScanDir.trim() || inputScanDir.trim() === scanDirectory}
                    >
                      {isSubmittingDir ? '保存中...' : '应用并重扫'}
                    </button>
                  </div>
                  {dirError && <div className="mobile-sheet-error">⚠️ {dirError}</div>}
                </form>

                <div className="mobile-sheet-divider" />

                {confirmReset ? (
                  <div className="mobile-inline-confirm">
                    <div className="mobile-sheet-hint">恢复为项目内置的 resources/ 目录？当前扫描目录会被覆盖。</div>
                    <div className="mobile-action-btn-row">
                      <button type="button" className="mobile-action-btn" onClick={() => setConfirmReset(false)} disabled={isResetting}>
                        取消
                      </button>
                      <button type="button" className="mobile-action-btn danger" onClick={handleResetToDefault} disabled={isResetting}>
                        {isResetting ? '恢复中...' : '确认恢复'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="mobile-action-btn" onClick={() => { setConfirmReset(true); setResetError(''); }}>
                    <RotateCcw size={16} /> 恢复为内置 resources/ 目录
                  </button>
                )}
                {resetError && <div className="mobile-sheet-error">⚠️ {resetError}</div>}
              </Card>

              <div className="mobile-sheet-section">
                <div className="mobile-sheet-card-title" style={{ padding: '0 2px' }}><Shield size={15} /> 安全中心</div>
                <SecurityCenter
                  adminConfig={adminConfig}
                  authError={authError}
                  onUpdateConfig={onUpdateConfig}
                  onRevokeSession={onRevokeSession}
                  onClearLogs={onClearLogs}
                  onLogout={onLogout}
                />
              </div>
            </div>
          )}

        </div>
      </div>
    </>
  );
}
