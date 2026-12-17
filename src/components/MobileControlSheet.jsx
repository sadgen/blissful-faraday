import React, { useEffect } from 'react';
import {
  Library, Grid, Compass, Sliders, FolderOpen,
  RefreshCw, Trash2, Shuffle, ZoomIn, ZoomOut, Check, History, Shield, Sparkles
} from 'lucide-react';
import SecurityCenter from './SecurityCenter';
import AccountList from './AccountList';

export default function MobileControlSheet({
  isOpen,
  onClose,
  collections = [],
  tileCount,
  setTileCount,
  isAutoTiling,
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
  fetchCacheInfo,
  cacheInfo,
  cacheMessage,
  setCacheMessage,
  handleClearCache,
  isClearingCache,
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
  accountFilter = '',
  onSelectAccount,
  pinnedAccounts = {},
  onUnpinTile,
  onClearAllPins,
  onOpenGridView,
  onOpenLibrary,
  isLibraryMode = false,
  onRestartPlayback,
}) {
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(false);
  const historyRef = React.useRef(null);
  const [activeTab, setActiveTab] = React.useState('storage');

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

  // Fetch admin config automatically when switching to security tab on mobile
  useEffect(() => {
    if (activeTab === 'security') {
      fetchAdminConfig();
    }
  }, [activeTab, fetchAdminConfig]);

  const handleSpeedChange = (speedMs) => {
    setGlobalSpeed(speedMs);
  };

  const handleGridPresetClick = (count) => {
    setIsAutoTiling(false);
    setTileCount(count);
  };

  return (
    <>
      {/* 1. Semi-transparent backdrop blur */}
      <div 
        className={`mobile-sheet-backdrop ${isOpen ? 'open' : ''}`} 
        onClick={onClose}
      />

      {/* 2. Slide-up bottom sheet panel */}
      <div className={`mobile-control-sheet ${isOpen ? 'open' : ''}`}>
        
        {/* Visual Drag Handle */}
        <div className="mobile-sheet-handle" onClick={onClose} />

        {/* Content Container */}
        <div className="mobile-sheet-content">

          {/* Settings Tabs for mobile */}
          <div className="settings-tabs" style={{ marginBottom: 16 }}>
            <button
              type="button"
              className={`settings-tab-btn ${activeTab === 'storage' ? 'active' : ''}`}
              onClick={() => setActiveTab('storage')}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              <FolderOpen size={14} />
              存储与播放
            </button>
            <button
              type="button"
              className={`settings-tab-btn ${activeTab === 'security' ? 'active' : ''}`}
              onClick={() => setActiveTab('security')}
              style={{ flex: 1, justifyContent: 'center' }}
            >
              <Shield size={14} />
              安全中心
            </button>
          </div>

          {activeTab === 'storage' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Quick Stats Panel */}
              <div className="mobile-sheet-summary" style={{
                background: 'rgba(255, 255, 255, 0.03)',
                borderRadius: '12px',
                padding: '12px 16px',
                border: '1px solid rgba(255, 255, 255, 0.05)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12
              }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, overflow: 'hidden', flex: 1 }}>
                  <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>当前扫描目录</span>
                  <span 
                    style={{ 
                      fontSize: '0.8rem', 
                      color: 'var(--text-primary)', 
                      whiteSpace: 'nowrap', 
                      overflow: 'hidden', 
                      textOverflow: 'ellipsis', 
                      direction: 'rtl', 
                      textAlign: 'left',
                      fontFamily: 'monospace'
                    }}
                    title={scanDirectory}
                  >
                    {scanDirectory || './resources'}
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0, alignItems: 'flex-end' }}>
                  <span style={{ fontSize: '0.65rem', color: 'var(--accent-pink)', textTransform: 'uppercase', letterSpacing: '0.05em', fontWeight: 600 }}>图片集总数</span>
                  <span style={{ fontSize: '0.95rem', color: 'var(--accent-purple)', fontWeight: 700 }}>
                    📁 {collections ? collections.length : 0} 个
                  </span>
                </div>
              </div>

              <div className="mobile-action-btn-row" style={{ marginBottom: 12 }}>
                <button type="button" className="mobile-action-btn primary" title={isLibraryMode ? '返回固定窗口' : '打开图集库'}
                  onClick={onOpenLibrary}><Library size={16} />{isLibraryMode ? '固定窗口' : '图集库'}</button>
                <button type="button" className="mobile-action-btn" title="清空本次已看记录，重新播放一轮"
                  onClick={onRestartPlayback}><RefreshCw size={16} />新一轮</button>
              </div>

              {/* Quick Action: Media Grid View */}
              <div style={{ marginBottom: 12 }}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenGridView && onOpenGridView();
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: 10,
                    background: 'rgba(168, 85, 247, 0.2)',
                    border: '1px solid rgba(168, 85, 247, 0.45)',
                    color: '#d8b4fe',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                    fontSize: '0.8rem',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                  }}
                >
                  <Grid size={15} /> 打开平铺图片检视 (快速缩放与纠偏)
                </button>
              </div>

              {/* SECTION A: Layout Grid (Split Tiles) */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  <Grid size={14} /> 分屏布局 (分屏数量)
                </div>

                {/* Layout Presets Buttons */}
                <div className="mobile-grid-selectors">
                  {[1, 2, 4, 6].map(count => {
                    const isActive = tileCount === count;
                    return (
                      <button
                        key={count}
                        className={`mobile-capsule-btn ${isActive ? 'active' : ''}`}
                        onClick={() => handleGridPresetClick(count)}
                        style={{ height: 44, borderRadius: 10 }}
                      >
                        {count} 屏
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* SECTION A2: Global tile zoom (右侧边缘也有快捷竖向滑杆) */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  <ZoomIn size={14} /> 图集显示大小（窗口全局缩放）
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 0' }}>
                  <button
                    type="button"
                    className="mobile-capsule-btn"
                    style={{ flex: '0 0 44px', width: 44, height: 44, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: 0 }}
                    onClick={zoomOut}
                    aria-label="缩小图集"
                  >
                    <ZoomOut size={18} />
                  </button>
                  <input
                    type="range"
                    className="mobile-range-slider"
                    min="0.3"
                    max="1.5"
                    step="0.05"
                    value={zoomScale}
                    onChange={(e) => setZoomScale(parseFloat(e.target.value))}
                  />
                  <button
                    type="button"
                    className="mobile-capsule-btn"
                    style={{ flex: '0 0 44px', width: 44, height: 44, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: 0 }}
                    onClick={zoomIn}
                    aria-label="放大图集"
                  >
                    <ZoomIn size={18} />
                  </button>
                  <span className="mobile-range-value">{Math.round(zoomScale * 100)}%</span>
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  也可直接在屏幕右边缘滑动呼出竖向缩放滑杆
                </div>
              </div>

              {/* SECTION B: Playback speed */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  <Compass size={14} /> 自动轮播速度
                </div>
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '4px 0'
                }}>
                  <input
                    type="range"
                    min="0.5"
                    max="5"
                    step="0.5"
                    value={globalSpeed / 1000}
                    onChange={(e) => setGlobalSpeed(parseFloat(e.target.value) * 1000)}
                    className="mobile-range-slider"
                    style={{ flex: 1, height: '6px' }}
                  />
                  <span style={{
                    fontSize: '0.85rem',
                    color: 'var(--accent-purple)',
                    fontWeight: 600,
                    minWidth: '48px',
                    textAlign: 'right'
                  }}>
                    {globalSpeed / 1000}秒
                  </span>
                </div>
              </div>

              {/* Sync/Async Mode Toggle */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  <Sliders size={14} /> 轮播模式
                </div>
                <div className="mobile-capsule-group">
                  <button
                    className={`mobile-capsule-btn ${!isSyncMode ? 'active' : ''}`}
                    onClick={() => setIsSyncMode(false)}
                  >
                    异步 (各自独立)
                  </button>
                  <button
                    className={`mobile-capsule-btn ${isSyncMode ? 'active' : ''}`}
                    onClick={() => setIsSyncMode(true)}
                  >
                    同步 (同时切换)
                  </button>
                </div>
              </div>

              {/* Transition Animation Effect（与桌面设置抽屉一致的全局过渡设置） */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  <Sparkles size={14} /> 过渡动画
                </div>
                <div className="mobile-capsule-group">
                  {[
                    { id: 'ken-burns', label: '温和缩放' },
                    { id: 'fade', label: '平滑渐变' },
                    { id: 'slide', label: '滑入' },
                    { id: 'none', label: '关闭动画' },
                  ].map(effect => (
                    <button
                      key={effect.id}
                      className={`mobile-capsule-btn ${globalTransitionEffect === effect.id ? 'active' : ''}`}
                      onClick={() => setGlobalTransitionEffect(effect.id)}
                    >
                      {effect.label}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  短间隔（1~2秒）建议用「平滑渐变」，观感更柔和
                </div>
              </div>

              {/* SECTION C: Image Sort Order */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  <Sliders size={14} /> 图片集排序方式
                </div>
                <div className="mobile-capsule-group">
                  {[
                    { id: 'random', label: '随机乱序' },
                    { id: 'name', label: '按名称排序' },
                    { id: 'date', label: '按时间排序' }
                  ].map(method => {
                    const isActive = sortMethod === method.id;
                    return (
                      <button
                        key={method.id}
                        className={`mobile-capsule-btn ${isActive ? 'active' : ''}`}
                        onClick={() => setSortMethod(method.id)}
                      >
                        {method.label}
                      </button>
                    );
                  })}
                </div>
                {sortMethod !== 'random' && (
                  <div className="mobile-capsule-group" style={{ marginTop: 8 }}>
                    {[
                      { id: 'asc', label: sortMethod === 'name' ? '正序 (A→Z)' : '正序 (最早在前)' },
                      { id: 'desc', label: sortMethod === 'name' ? '倒序 (Z→A)' : '倒序 (最新在前)' }
                    ].map(dir => (
                      <button
                        key={dir.id}
                        className={`mobile-capsule-btn ${sortDirs?.[sortMethod] === dir.id ? 'active' : ''}`}
                        onClick={() => setSortDirs(prev => ({ ...prev, [sortMethod]: dir.id }))}
                      >
                        {dir.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Internal Image Sort */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  <Grid size={14} /> 内部图片排序
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                  文件夹内图片的播放顺序
                </div>
                <div className="mobile-capsule-group">
                  {[
                    { id: 'name', label: '按名称' },
                    { id: 'date', label: '按时间' },
                  ].map(method => (
                    <button
                      key={method.id}
                      className={`mobile-capsule-btn ${imageSort === method.id ? 'active' : ''}`}
                      onClick={() => setImageSort(method.id)}
                    >
                      {method.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Instagram 账号过滤（懒挂载：抽屉打开才请求账号清单） */}
              {isOpen && (
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  📋 Instagram 账号
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                  勾选账号（可多选），分屏只播放勾选账号的帖子；下方附已选账号的 Instagram 主页链接
                </div>
                <AccountList
                  accountFilter={accountFilter}
                  onSelectAccount={(u) => {
                    // 多选勾选：保持抽屉打开便于连续勾选
                    onSelectAccount && onSelectAccount(u);
                  }}
                  pinnedAccounts={pinnedAccounts}
                  onUnpinTile={onUnpinTile}
                  onClearAllPins={onClearAllPins}
                  maxHeight={260}
                />
              </div>
              )}

              {/* Time Range Filters */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  🕐 时间范围
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                  只看最近几天发布/下载的内容（发布按帖子时间，下载按落盘时间；普通文件夹无发布时间，启用发布过滤时会隐藏）
                </div>
                {[
                  { label: '发布范围', value: recentPostDays, setter: setRecentPostDays },
                  { label: '下载范围', value: recentDlDays, setter: setRecentDlDays },
                ].map(f => (
                  <div key={f.label} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', width: '56px' }}>{f.label}</span>
                    <div className="mobile-capsule-group" style={{ flex: 1 }}>
                      {[['0', '全部'], ['1', '1天'], ['3', '3天'], ['7', '7天'], ['14', '14天'], ['30', '30天'], ['90', '90天']].map(([v, l]) => (
                        <button
                          key={v}
                          className={`mobile-capsule-btn ${String(f.value) === v ? 'active' : ''}`}
                          onClick={() => f.setter(parseInt(v, 10))}
                        >
                          {l}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* 人像智能筛选 */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  👤 人像智能筛选
                </div>
                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                  基于本地 AI 检测：是（只播人像图/视频）、否（只播非人像）、-（不筛选，全部播放）
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap', width: '56px' }}>筛选</span>
                  <div className="mobile-capsule-group" style={{ flex: 1 }}>
                    {[
                      { v: '-', l: '-（全部）' },
                      { v: '1', l: '是' },
                      { v: '0', l: '否' },
                    ].map(opt => (
                      <button
                        key={opt.v}
                        className={`mobile-capsule-btn ${personFilter === opt.v ? 'active' : ''}`}
                        onClick={() => setPersonFilter && setPersonFilter(opt.v)}
                      >
                        {opt.l}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Video Speed Control */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  🎬 视频播放倍速
                </div>
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 12, padding: '4px 0'
                }}>
                  <input
                    type="range"
                    min="1"
                    max="5"
                    step="0.5"
                    value={videoSpeed}
                    onChange={(e) => setVideoSpeed(parseFloat(e.target.value))}
                    className="mobile-range-slider"
                    style={{ flex: 1, height: '6px' }}
                  />
                  <span style={{
                    fontSize: '0.85rem', color: 'var(--accent-purple)', fontWeight: 600,
                    minWidth: '42px', textAlign: 'right'
                  }}>
                    {videoSpeed}x
                  </span>
                </div>
              </div>

              {/* SECTION D: Manual Control Panel */}
              <div className="mobile-sheet-section">
                <button
                  type="button"
                  className="mobile-action-btn primary w-full"
                  onClick={() => {
                    shuffleAllTiles();
                    onClose();
                  }}
                  style={{ gap: 8, height: 44, borderRadius: 10 }}
                >
                  <Shuffle size={14} /> 立即打乱重组所有分屏
                </button>
              </div>



              {/* SECTION E: Folder Scan Path Configuration */}
              <div className="mobile-sheet-section">
                <div className="mobile-sheet-section-title">
                  <FolderOpen size={14} /> 服务器照片扫描目录
                </div>
                <form 
                  ref={historyRef}
                  onSubmit={(e) => {
                    setIsHistoryOpen(false);
                    handleSaveDirectory(e);
                  }} 
                  className="mobile-dir-form"
                  style={{ position: 'relative' }}
                >
                  <div style={{ display: 'flex', gap: 8, width: '100%' }}>
                    <div className="mobile-input-wrapper" style={{ flex: 1, margin: 0 }}>
                      <input 
                        type="text"
                        value={inputScanDir}
                        onChange={(e) => setInputScanDir(e.target.value)}
                        className="mobile-text-input"
                        placeholder="例如 C:\Users\Pics"
                      />
                    </div>
                    {directoryHistory.length > 0 && (
                      <button
                        type="button"
                        className={`mobile-action-btn ${isHistoryOpen ? 'primary' : ''}`}
                        onClick={() => setIsHistoryOpen(!isHistoryOpen)}
                        style={{ flex: '0 0 44px', width: 44, height: 44, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: 0 }}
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

                  <div className="mobile-action-btn-row" style={{ marginTop: 12 }}>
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
                      {isSubmittingDir ? '保存中...' : '应用并 rescan'}
                    </button>
                  </div>
                  {dirError && <div className="mobile-sheet-error">⚠️ {dirError}</div>}
                </form>
              </div>
            </div>
          ) : (
            <div style={{ padding: '0 4px', maxHeight: '55vh', overflowY: 'auto' }}>
              <SecurityCenter
                adminConfig={adminConfig}
                authError={authError}
                onUpdateConfig={onUpdateConfig}
                onRevokeSession={onRevokeSession}
                onClearLogs={onClearLogs}
                onLogout={onLogout}
              />
            </div>
          )}

        </div>
      </div>
    </>
  );
}
