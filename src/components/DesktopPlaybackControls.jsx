import React, { useRef, useEffect } from 'react';
import { RefreshCw, FolderOpen, Save, X, Settings, Image, AlertTriangle, Trash2, Sparkles, History, Shield } from 'lucide-react';
import ControlHUD from './ControlHUD';
import SecurityCenter from './SecurityCenter';
import MediaGridView from './MediaGridView';

export default function DesktopPlaybackControls({
  collections,
  displayedCollections,
  scaledPositions,
  tilePositions,
  handleCollectionChangeForTile,
  onDragPositionChange,
  overlappingTiles = new Set(),
  tileIntersections = {},
  globalSpeed,
  globalIsPlaying,
  isDocumentVisible,
  globalRefreshTrigger,
  activeTileCount,
  globalTransitionEffect,
  handleAspectRatioChange,
  sortMethod,
  isLoading,
  fetchError,
  scanDirectory,
  fetchCollections,
  setIsSettingsOpen,
  isSettingsOpen,
  tileCount,
  setTileCount,
  isAutoTiling,
  setIsAutoTiling,
  setGlobalSpeed,
  setGlobalIsPlaying,
  shuffleAllTiles,
  setGlobalTransitionEffect,
  setSortMethod,
  sortDirs,
  setSortDirs,
  zoomScale,
  setZoomScale,
  zoomIn,
  zoomOut,
  zoomSliderRef,
  inputScanDir,
  setInputScanDir,
  handleSaveDirectory,
  dirError,
  isSubmittingDir,
  fetchCacheInfo,
  setCacheMessage,
  cacheInfo,
  cacheMessage,
  handleClearCache,
  isClearingCache,
  gridConfig,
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
  // 窗口级账号固定：pinnedAccounts 为 tileId -> Instagram 用户名，
  // tileCollectionsMap 为对应窗口的账号内图集池（与 App 的 prop 名保持一致）
  pinnedAccounts = {},
  tileCollectionsMap = {},
  onToggleTilePin,
  onUnpinTile,
  onClearAllPins,
  dirResetKey,
  onQueueDelete,
  requestNextCollection,
  playbackRound,
  libraryOpen = false,
  onOpenLibrary,
  onRestartPlayback,
  isLibraryMode = false,
}) {
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(false);
  const [isGridViewOpen, setIsGridViewOpen] = React.useState(false);
  const [libraries, setLibraries] = React.useState([]);
  const historyRef = useRef(null);
  const [activeTab, setActiveTab] = React.useState('storage');
  // 快捷填入各库根路径（Instagram / 抖音）：设置面板打开时拉一次配置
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
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isHistoryOpen]);

  // Fetch cache info automatically when settings drawer opens
  React.useEffect(() => {
    if (isSettingsOpen) {
      fetchCacheInfo();
    }
  }, [isSettingsOpen, fetchCacheInfo]);

  // Fetch admin config automatically when switching to security tab
  React.useEffect(() => {
    if (activeTab === 'security') {
      fetchAdminConfig();
    }
  }, [activeTab, fetchAdminConfig]);

  useEffect(() => {
    const onKeyDown = e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (target && (target.matches('input, textarea, select') || target.isContentEditable)) return;
      if (e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
        setGlobalIsPlaying(g => !g);
        return;
      }

    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setGlobalIsPlaying]);

  return <>
      {/* Control HUD */}
      {collections.length > 0 && (
        <ControlHUD
          onOpenLibrary={onOpenLibrary} onRestartPlayback={onRestartPlayback} isLibraryMode={isLibraryMode}
          tileCount={tileCount}
          setTileCount={setTileCount}
          isAutoTiling={isAutoTiling}
          setIsAutoTiling={setIsAutoTiling}
          globalSpeed={globalSpeed}
          setGlobalSpeed={setGlobalSpeed}
          globalIsPlaying={globalIsPlaying}
          setGlobalIsPlaying={setGlobalIsPlaying}
          onShuffleAll={shuffleAllTiles}
          onOpenSettings={() => setIsSettingsOpen(true)}
          collectionsCount={collections.length}
          scanDirectory={scanDirectory}
          globalTransitionEffect={globalTransitionEffect}
          setGlobalTransitionEffect={setGlobalTransitionEffect}
          sortMethod={sortMethod}
          setSortMethod={setSortMethod}
          sortDirs={sortDirs}
          setSortDirs={setSortDirs}
          zoomScale={zoomScale}
          setZoomScale={setZoomScale}
          onZoomIn={zoomIn}
          onZoomOut={zoomOut}
          zoomSliderRef={zoomSliderRef}
          isSyncMode={isSyncMode}
          setIsSyncMode={setIsSyncMode}
          videoSpeed={videoSpeed}
          setVideoSpeed={setVideoSpeed}
          imageSort={imageSort}
          setImageSort={setImageSort}
          recentPostDays={recentPostDays}
          setRecentPostDays={setRecentPostDays}
          recentDlDays={recentDlDays}
          setRecentDlDays={setRecentDlDays}
          personFilter={personFilter}
          setPersonFilter={setPersonFilter}
          accountFilter={accountFilter}
          onSelectAccount={onSelectAccount}
          pinnedAccounts={pinnedAccounts}
          onUnpinTile={onUnpinTile}
          onClearAllPins={onClearAllPins}
          onOpenGridView={() => setIsGridViewOpen(true)}
        />
      )}

      {/* Settings Drawer Backdrop */}
      <div 
        className={`drawer-backdrop ${isSettingsOpen ? 'open' : ''}`}
        onClick={() => setIsSettingsOpen(false)}
      />

      {/* Settings Drawer Panel */}
      <div className={`glass-panel settings-drawer ${isSettingsOpen ? 'open' : ''}`}>
        <div className="drawer-header">
          <h3 className="drawer-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FolderOpen size={20} style={{ color: '#a855f7' }} />
            高级系统设置
          </h3>
          <button 
            className="tile-mini-btn"
            onClick={() => setIsSettingsOpen(false)}
          >
            <X size={16} />
          </button>
        </div>

        {/* Settings tabs */}
        <div className="settings-tabs" style={{ marginTop: 14 }}>
          <button
            type="button"
            className={`settings-tab-btn ${activeTab === 'storage' ? 'active' : ''}`}
            onClick={() => setActiveTab('storage')}
          >
            <FolderOpen size={14} />
            存储设置
          </button>
          <button
            type="button"
            className={`settings-tab-btn ${activeTab === 'security' ? 'active' : ''}`}
            onClick={() => setActiveTab('security')}
          >
            <Shield size={14} />
            安全中心
          </button>
        </div>

        {activeTab === 'storage' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: 1, overflowY: 'auto', paddingRight: 4, marginTop: 10 }}>
            <form 
              onSubmit={(e) => {
                setIsHistoryOpen(false);
                handleSaveDirectory(e);
              }}
              style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
            >
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)', display: 'block', marginBottom: 8 }}>
                  指定本地照片文件夹路径:
                </label>
                <div ref={historyRef} style={{ display: 'flex', gap: 8, position: 'relative' }}>
                  <input
                    type="text"
                    className="glass-input"
                    value={inputScanDir}
                    onChange={(e) => setInputScanDir(e.target.value)}
                    placeholder="例如: /home/sadgen/Pictures/instagram-scraped（支持 ~/...）"
                    style={{ flex: 1, fontSize: '0.85rem' }}
                    required
                  />
                  {directoryHistory.length > 0 && (
                    <button
                      type="button"
                      className={`glass-button ${isHistoryOpen ? 'active' : ''}`}
                      onClick={() => setIsHistoryOpen(!isHistoryOpen)}
                      title="历史记录"
                      style={{ padding: '0 12px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <History size={16} />
                    </button>
                  )}
                  
                  {isHistoryOpen && directoryHistory.length > 0 && (
                    <div 
                      className="glass-panel" 
                      style={{
                        position: 'absolute',
                        top: 'calc(100% + 4px)',
                        left: 0,
                        right: 0,
                        zIndex: 100,
                        padding: 8,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
                        border: '1px solid rgba(255,255,255,0.12)'
                      }}
                    >
                      <div className="history-title" style={{ padding: '2px 4px 6px 4px', borderBottom: '1px solid rgba(255,255,255,0.06)', marginBottom: 4 }}>
                        <History size={12} />
                        历史扫描目录 (点击选择):
                      </div>
                      <div className="history-list" style={{ maxHeight: '140px' }}>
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
                            <span className="history-item-text" title={dir}>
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
                </div>
                
                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', display: 'block', marginTop: 6, lineHeight: 1.4 }}>
                  * 默认扫描项目内的 <code>resources/</code> 目录。您可以指定本地电脑上的任何文件夹，系统会自动扫描该目录下包含图片的<strong>一级子目录</strong>，作为不同的播放"图片集"。
                </span>
                {libraries.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 8 }}>
                    <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>库快捷填入（点保存后切换）:</span>
                    {libraries.map(lib => (
                      <button
                        key={lib.id}
                        type="button"
                        className="glass-button"
                        onClick={() => setInputScanDir(lib.root)}
                        disabled={!lib.exists}
                        title={lib.exists ? `填入 ${lib.label} 库路径：${lib.root}` : `${lib.root} 不存在（先在服务器上创建目录）`}
                        style={{ fontSize: '0.65rem', padding: '2px 9px', opacity: lib.exists ? 1 : 0.45 }}
                      >
                        {lib.label} 库
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {dirError && (
                <div style={{ color: '#f87171', fontSize: '0.75rem', padding: '8px 12px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.2)', borderRadius: 6 }}>
                  {dirError}
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmittingDir}
                className="glass-button active"
                style={{ width: '100%', justifyContent: 'center', padding: '10px' }}
              >
                {isSubmittingDir ? (
                  <>
                    <RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} />
                    <span>正在重载目录...</span>
                  </>
                ) : (
                  <>
                    <Save size={14} />
                    <span>确认并重新扫描</span>
                  </>
                )}
              </button>
            </form>

            {/* Layout Info */}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 16, marginTop: 16 }}>
              <h4 style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Image size={16} />
                当前布局
              </h4>
              
              <div style={{  
                background: 'rgba(139, 92, 246, 0.1)', 
                border: '1px solid rgba(139, 92, 246, 0.2)',
                borderRadius: 6, 
                padding: 10,
                fontSize: '0.75rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.6
              }}>
                <div style={{ marginBottom: 6 }}>
                  <strong>分屏模式:</strong> {tileCount} 窗口 ({gridConfig.cols}×{gridConfig.rows})
                </div>
                <div style={{ color: 'var(--text-muted)' }}>
                  💡 使用底部缩放条调整窗口大小
                </div>
              </div>

              {/* Reset */}
              <button
                type="button"
                onClick={() => {
                  setInputScanDir('RESET_TO_DEFAULT');
                  fetch('/api/settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ scanDirectory: 'RESET_TO_DEFAULT' })
                  }).then(() => fetchCollections());
                }}
                className="glass-button"
                style={{ width: '100%', justifyContent: 'center', fontSize: '0.75rem', background: 'rgba(255, 255, 255, 0.03)', marginTop: 16 }}
              >
                重置为项目内置 resources/
              </button>
            </div>

            {/* Transition Animation Effect */}
            <div style={{ borderTop: '1px solid rgba(255,255,255,0.06)', paddingTop: 16, marginTop: 16 }}>
              <h4 style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Sparkles size={16} />
                过渡动画
              </h4>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[
                  { id: 'ken-burns', label: '温和缩放' },
                  { id: 'fade', label: '平滑渐变' },
                  { id: 'slide', label: '滑入' },
                  { id: 'none', label: '关闭动画' }
                ].map(effect => (
                  <button
                    key={effect.id}
                    onClick={() => setGlobalTransitionEffect(effect.id)}
                    style={{
                      background: globalTransitionEffect === effect.id ? 'var(--accent-purple)' : 'rgba(255,255,255,0.05)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      color: '#fff',
                      fontSize: '0.7rem',
                      padding: '4px 10px',
                      borderRadius: 6,
                      cursor: 'pointer',
                      transition: 'all 0.2s'
                    }}
                  >
                    {effect.label}
                  </button>
                ))}
              </div>
            </div>


          </div>
        ) : (
          <div style={{ flex: 1, overflowY: 'auto', paddingRight: 4, marginTop: 10 }}>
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

      {/* Media Grid View Modal */}
      <MediaGridView
        isOpen={isGridViewOpen}
        onClose={() => setIsGridViewOpen(false)}
        accountFilter={accountFilter}
        personFilter={personFilter}
      />

  </>;
}
