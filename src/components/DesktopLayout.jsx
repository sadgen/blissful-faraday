import React, { useRef, useEffect, useCallback } from 'react';
import { 
  RefreshCw, FolderOpen, Save, X, Settings, Image,
  AlertTriangle, Trash2, Sparkles, History, Shield
} from 'lucide-react';
import SlideshowTile from './SlideshowTile';
import ErrorBoundary from './ErrorBoundary';
import DesktopPlaybackControls from './DesktopPlaybackControls';

export default function DesktopLayout(props) {
  const {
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
} = props;
  const [mountedTiles, setMountedTiles] = React.useState(0);

  // Mount all tiles immediately on initial load
  React.useEffect(() => {
    setMountedTiles(activeTileCount);
  }, [activeTileCount]);

  // Track which tiles have loaded their first image (for sync mode delay)
  const [tilesReady, setTilesReady] = React.useState(new Set());
  const tilesReadyRef = useRef(new Set());

  // 键盘快捷键支持：鼠标悬停的瓦片 + 各瓦片通过 ref 暴露的删除动作句柄
  const hoveredTileRef = useRef(null);
  const tileActionsRef = useRef({});

  // 全局键盘快捷键（仅桌面布局）：
  //   空格            全局 播放 / 暂停
  //   ← / →          鼠标所停瓦片 回退 / 前进 到之前播放过的画面（可跨图集）
  // 删除不做键盘快捷键（误按风险高），保留瓦片上的删除按钮 + 10 秒撤销通道
  React.useEffect(() => {
    function handleKeyDown(e) {
      if (libraryOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;

      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (!collections.length) return;
      const idx = hoveredTileRef.current ?? 0;
      const actions = tileActionsRef.current[idx];
      if (!actions) return;
      e.preventDefault();
      if (e.key === 'ArrowLeft') actions.historyBack?.();
      else actions.historyForward?.();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [collections.length, setGlobalIsPlaying, libraryOpen]);

  // Stagger initial image loading in batches to avoid overwhelming backend on cold start
  const [batchLoadIdx, setBatchLoadIdx] = React.useState(0);
  const batchSize = 3;
  const [batchResetKey, setBatchResetKey] = React.useState(0); // must be declared BEFORE the effect that uses it
  React.useEffect(() => {
    // Ensure batch loading restarts when displayedCollections changes (new directory)
    // by making batchResetKey a deps — this forces the effect to re-run even when
    // activeTileCount stays the same and batchLoadIdx was already 0.
    if (!isSyncMode) {
      // Non-sync mode: load all at once
      setBatchLoadIdx(activeTileCount);
      return;
    }
    if (batchLoadIdx < activeTileCount) {
      const timer = setTimeout(() => setBatchLoadIdx(Math.min(batchLoadIdx + batchSize, activeTileCount)), 300);
      return () => clearTimeout(timer);
    }
  }, [batchLoadIdx, activeTileCount, isSyncMode, batchResetKey]);

  const handleTileReady = React.useCallback((tileId) => {
    if (!tilesReadyRef.current.has(tileId)) {
      tilesReadyRef.current = new Set([...tilesReadyRef.current, tileId]);
      setTilesReady(new Set(tilesReadyRef.current));
    }
  }, []);

  // Reset tilesReady and batch loading when scanned directory changes.
  // Uses dirResetKey instead of displayedCollections to avoid resetting all tiles
  // when only a single tile changes its collection (e.g. middle-click to skip).
  // NOTE: activeTileCount is deliberately NOT a dep — when tile count changes,
  // existing tiles keep their collections and won't re-report ready via onTileReady,
  // so tilesReady would never reach activeTileCount and allTilesReady stays false,
  // permanently killing the sync timer.
  React.useEffect(() => {
    tilesReadyRef.current = new Set();
    setTilesReady(new Set());
    setBatchLoadIdx(0);
    setBatchResetKey(k => k + 1);
  }, [dirResetKey]);

  const allTilesReady = tilesReady.size >= activeTileCount;

  // Sync mode: single timer that drives all tiles simultaneously
  const [syncTrigger, setSyncTrigger] = React.useState(0);
  const syncTimerRef = useRef(null);

  useEffect(() => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (!allTilesReady || !isSyncMode || !globalIsPlaying || !isDocumentVisible) return;

    let targetTime = Date.now() + globalSpeed;

    const tick = () => {
      setSyncTrigger(prev => prev + 1);
      const elapsed = Date.now() - targetTime;
      // Clamp minimum delay to 16ms (1 frame): if a tick ran late,
      // nextDelay=0 would spin a busy loop that starves rendering.
      const nextDelay = Math.max(16, globalSpeed - elapsed);
      targetTime += globalSpeed;
      syncTimerRef.current = setTimeout(tick, nextDelay);
    };

    syncTimerRef.current = setTimeout(tick, globalSpeed);

    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }
    };
  }, [allTilesReady, isSyncMode, globalSpeed, globalIsPlaying, isDocumentVisible]);

  return (
    <div className="app-container">
      
      {/* Viewport Tiled Grid */}
      {collections.length > 0 ? (
        <div className="viewport-grid" style={{ position: 'relative' }}>
          {/* Dynamic SVG Mask Definitions for Overlapping Windows */}
          <svg width="0" height="0" style={{ position: 'absolute', pointerEvents: 'none' }}>
            <defs>
              {displayedCollections.map((_, index) => {
                const intersections = tileIntersections[index] || [];
                const position = scaledPositions[index] || tilePositions[index] || { width: 350, height: 467 };
                return (
                  <mask id={`tile-mask-${index}`} key={index} maskContentUnits="userSpaceOnUse" mask-type="luminance">
                    {/* Entire tile is white by default (100% opaque) */}
                    <rect x="0" y="0" width={position.width} height={position.height} fill="white" />
                    {/* Overlapping parts are grey #7f7f7f (exactly 50% opaque) */}
                    {intersections.map((rect, rIdx) => (
                      <rect
                        key={rIdx}
                        x={rect.x}
                        y={rect.y}
                        width={rect.w}
                        height={rect.h}
                        fill="#7f7f7f"
                      />
                    ))}
                  </mask>
                );
              })}
            </defs>
          </svg>

          {/* Filter tiles */}
          {(() => {
            const filtered = displayedCollections;
            const globalCollections = collections;
            const tileDisplayedCollections = displayedCollections;
            return filtered.map((collName, index) => {
            if (index >= mountedTiles) return null;
            const position = scaledPositions[index] || tilePositions[index] || { left: 20, top: 20, width: 350, height: 467 };
            
            return (
              <div
                key={index}
                onMouseEnter={() => { hoveredTileRef.current = index; }}
                onMouseLeave={() => { if (hoveredTileRef.current === index) hoveredTileRef.current = null; }}
                style={{
                  position: 'absolute',
                  left: `${position.left}px`,
                  top: `${position.top}px`,
                  width: `${position.width}px`,
                  height: `${position.height}px`,
                  // 宽高比不同的图切换时瓦片尺寸会跳变，短过渡软化观感
                  transition: 'width 0.2s ease, height 0.2s ease'
                }}
              >
                <ErrorBoundary fallbackLabel="该窗口出现异常">
                  <SlideshowTile
                    ref={el => { if (el) tileActionsRef.current[index] = el; }}
                    tileId={index}
                    collections={tileCollectionsMap[index] || globalCollections}
                    displayedCollections={tileDisplayedCollections}
                    onCollectionChange={handleCollectionChangeForTile}
                    initialCollectionName={collName}
                    onTileReady={handleTileReady}
                    batchLoadIdx={batchLoadIdx}
                    globalSpeed={globalSpeed}
                    globalIsPlaying={globalIsPlaying && isDocumentVisible}
                    globalRefreshTrigger={globalRefreshTrigger}
                    isSingle={activeTileCount === 1}
                    globalTransitionEffect={globalTransitionEffect}
                    totalTiles={activeTileCount}
                    onAspectRatioChange={handleAspectRatioChange}
                    sortMethod={sortMethod}
                    onDragPositionChange={onDragPositionChange}
                    isOverlapping={overlappingTiles.has(index)}
                    intersections={tileIntersections[index] || []}
                    isSyncMode={isSyncMode}
                    syncTrigger={syncTrigger}
                    videoSpeed={videoSpeed}
                    imageSort={imageSort}
                    fetchCollections={fetchCollections}
                    onRequestNextCollection={options => requestNextCollection(index, options)}
                    playbackRound={playbackRound}
                    onQueueDelete={onQueueDelete}
                    pinnedAccount={pinnedAccounts[index] || null}
                    onSelectAccount={(u) => onToggleTilePin && onToggleTilePin(index, u)}
                    personFilter={personFilter}
                  />
                </ErrorBoundary>
              </div>
            );
          });})()}
        </div>
      ) : (
        /* Empty/Error State */
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100%',
          width: '100%',
          padding: 24,
          background: 'radial-gradient(circle at 50% 50%, #111827 0%, #030712 100%)'
        }}>
          <div className="glass-panel empty-state">
            <AlertTriangle size={48} style={{ color: '#f59e0b', filter: 'drop-shadow(0 0 10px rgba(245, 158, 11, 0.4))' }} />
            <h2 className="empty-state-title">未检测到有效图片集</h2>
            
            {fetchError ? (
              <p className="empty-state-desc" style={{ color: '#ef4444' }}>
                系统遇到错误: {fetchError}
              </p>
            ) : (
              <p className="empty-state-desc">
                我们扫描了本地目录，但未发现包含有效图片（JPG, PNG, WEBP等）的子文件夹。<br />
                默认扫描目录：<code style={{ background: 'rgba(0,0,0,0.3)', padding: '2px 6px', borderRadius: 4, fontSize: '0.8rem', display: 'inline-block', marginTop: 6 }}>{scanDirectory || './resources'}</code>
              </p>
            )}

            <div style={{ display: 'flex', gap: 12, marginTop: 10, width: '100%' }}>
              <button 
                onClick={fetchCollections} 
                className="glass-button active"
                style={{ flex: 1, justifyContent: 'center' }}
              >
                <RefreshCw size={14} /> 重新加载
              </button>
              <button 
                onClick={() => setIsSettingsOpen(true)} 
                className="glass-button"
                style={{ flex: 1, justifyContent: 'center' }}
              >
                <Settings size={14} /> 打开设置
              </button>
            </div>
          </div>
        </div>
      )}

      {!libraryOpen && <DesktopPlaybackControls {...props} />}

    </div>
  );
}
