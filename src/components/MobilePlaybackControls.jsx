import React, { useRef, useEffect, useState } from 'react';
import { Play, Pause, Monitor, Library, SlidersHorizontal, Grid2x2, ZoomIn, ZoomOut } from 'lucide-react';
import MobileControlSheet from './MobileControlSheet';
import MediaGridView from './MediaGridView';
import useOverlayBackClose from '../hooks/useOverlayBackClose';

export default function MobilePlaybackControls({
  collections,
  displayedCollections,
  dirResetKey,
  handleCollectionChangeForTile,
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
  isSettingsOpen,
  setIsSettingsOpen,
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
  // 卡片级账号固定：tileId -> Instagram 用户名；tileCollectionsMap 为固定卡片的账号内图集池
  pinnedAccounts = {},
  tileCollectionsMap = {},
  onToggleTilePin,
  onUnpinTile,
  onClearAllPins,
  onQueueDelete,
  requestNextCollection,
  playbackRound,
  libraryOpen = false,
  onOpenLibrary,
  onRestartPlayback,
  isLibraryMode = false,
}) {
  const [showZoomSlider, setShowZoomSlider] = useState(false);
  const [isGridViewOpen, setIsGridViewOpen] = useState(false);
  // 设置面板当前页签：底部栏的「显示」「配置」各自直达，页签内可互切
  const [settingsTab, setSettingsTab] = useState('display');
  const sliderTimeoutRef = useRef(null);

  // 手机返回键/边缘侧滑：配置抽屉与平铺检视打开时只收起浮层。
  // 注意声明顺序在前：与平铺检视同拍交接时先释放抽屉的哨兵，检视再继承。
  useOverlayBackClose(isSettingsOpen, () => setIsSettingsOpen(false));
  useOverlayBackClose(isGridViewOpen, () => setIsGridViewOpen(false));

  // 没有图集时（空状态按钮打开的面板）：多半是扫描目录不对，直接落到「配置」
  useEffect(() => {
    if (isSettingsOpen && collections.length === 0) {
      setSettingsTab('config');
    }
  }, [isSettingsOpen, collections.length]);

  const triggerZoomSliderBriefly = () => {
    setShowZoomSlider(true);
    if (sliderTimeoutRef.current) {
      clearTimeout(sliderTimeoutRef.current);
    }
    sliderTimeoutRef.current = setTimeout(() => {
      setShowZoomSlider(false);
    }, 2500);
  };

  useEffect(() => {
    return () => {
      if (sliderTimeoutRef.current) {
        clearTimeout(sliderTimeoutRef.current);
      }
    };
  }, []);

  return <>
      {/* 3. Floating Bottom Control Pill */}
      {collections.length > 0 && (
        <div className="mobile-floating-pill" role="toolbar" aria-label="画廊控制栏">
          {/* 显示设置：分屏、缩放、轮播速度与动画 */}
          <button
            type="button"
            className={`mobile-pill-item ${isSettingsOpen && settingsTab === 'display' ? 'active' : ''}`}
            onClick={() => { setSettingsTab('display'); setIsSettingsOpen(true); }}
            title="显示设置：分屏、显示大小、轮播速度与过渡动画"
            aria-label="显示设置"
          >
            <Monitor size={19} />
            <span>显示</span>
          </button>

          {/* 图集库 ⇄ 固定窗口 */}
          <button
            type="button"
            className={`mobile-pill-item ${isLibraryMode ? 'library-mode' : ''}`}
            title={isLibraryMode ? '返回固定窗口' : '打开图集库'}
            aria-label={isLibraryMode ? '固定窗口' : '图集库'}
            onClick={onOpenLibrary}
          >
            {isLibraryMode ? <Grid2x2 size={19} /> : <Library size={19} />}
            <span>{isLibraryMode ? '固定窗口' : '图库'}</span>
          </button>

          {/* 配置：扫描目录、安全中心（原 Suite 切换器位置；App 内切换由外壳负责） */}
          <button
            type="button"
            className={`mobile-pill-item ${isSettingsOpen && settingsTab === 'config' ? 'active' : ''}`}
            onClick={() => { setSettingsTab('config'); setIsSettingsOpen(true); }}
            title="配置：扫描目录、恢复内置目录、安全中心"
            aria-label="配置"
          >
            <SlidersHorizontal size={19} />
            <span>配置</span>
          </button>

          {/* Central Play/Pause button */}
          <button
            type="button"
            className="mobile-pill-btn play-pause"
            onClick={() => setGlobalIsPlaying(!globalIsPlaying)}
            title={globalIsPlaying ? '暂停轮播' : '继续轮播'}
            aria-label={globalIsPlaying ? '暂停' : '播放'}
          >
            {globalIsPlaying ? <Pause size={20} style={{ fill: 'white' }} /> : <Play size={20} style={{ fill: 'white' }} />}
          </button>
        </div>
      )}

      {/* 4. Glassmorphic Slide-Up Settings Drawer */}
      <MobileControlSheet
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        activeTab={settingsTab}
        onTabChange={setSettingsTab}
        isLibraryMode={isLibraryMode}
        onOpenLibrary={onOpenLibrary} onRestartPlayback={onRestartPlayback}
        collections={collections}
        tileCount={tileCount}
        setTileCount={setTileCount}
        isAutoTiling={isAutoTiling}
        setIsAutoTiling={setIsAutoTiling}
        globalSpeed={globalSpeed}
        setGlobalSpeed={setGlobalSpeed}
        sortMethod={sortMethod}
        setSortMethod={setSortMethod}
        sortDirs={sortDirs}
        setSortDirs={setSortDirs}
        shuffleAllTiles={shuffleAllTiles}
        zoomScale={zoomScale}
        setZoomScale={setZoomScale}
        zoomIn={zoomIn}
        zoomOut={zoomOut}
        inputScanDir={inputScanDir}
        setInputScanDir={setInputScanDir}
        handleSaveDirectory={handleSaveDirectory}
        dirError={dirError}
        isSubmittingDir={isSubmittingDir}
        scanDirectory={scanDirectory}
        fetchCollections={fetchCollections}
        fetchCacheInfo={fetchCacheInfo}
        cacheInfo={cacheInfo}
        cacheMessage={cacheMessage}
        setCacheMessage={setCacheMessage}
        handleClearCache={handleClearCache}
        isClearingCache={isClearingCache}
        directoryHistory={directoryHistory}
        onRemoveHistoryItem={onRemoveHistoryItem}
        adminConfig={adminConfig}
        authError={authError}
        fetchAdminConfig={fetchAdminConfig}
        onUpdateConfig={onUpdateConfig}
        onRevokeSession={onRevokeSession}
        onClearLogs={onClearLogs}
        onLogout={onLogout}
        isSyncMode={isSyncMode}
        setIsSyncMode={setIsSyncMode}
        globalTransitionEffect={globalTransitionEffect}
        setGlobalTransitionEffect={setGlobalTransitionEffect}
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

      {/* 5. Media Grid View Modal for mobile */}
      <MediaGridView
        isOpen={isGridViewOpen}
        onClose={() => setIsGridViewOpen(false)}
        accountFilter={accountFilter}
        personFilter={personFilter}
      />

      {/* 6. Floating Vertical Zoom Slider on Right Screen Edge */}
      <div
        className="mobile-edge-zoom-sensor"
        onTouchStart={triggerZoomSliderBriefly}
        onTouchMove={triggerZoomSliderBriefly}
      />

      <div
        className={`mobile-edge-zoom-panel ${showZoomSlider ? 'visible' : ''}`}
        onTouchStart={triggerZoomSliderBriefly}
        onTouchMove={triggerZoomSliderBriefly}
      >
        <button
          type="button"
          className="mobile-edge-zoom-btn"
          onClick={() => {
            zoomIn();
            triggerZoomSliderBriefly();
          }}
        >
          <ZoomIn size={16} />
        </button>

        <div className="mobile-edge-zoom-slider-wrapper">
          <input
            type="range"
            min="0.3"
            max="1.5"
            step="0.05"
            value={zoomScale}
            onChange={(e) => {
              setZoomScale(parseFloat(e.target.value));
              triggerZoomSliderBriefly();
            }}
            className="mobile-edge-zoom-input"
          />
        </div>

        <button
          type="button"
          className="mobile-edge-zoom-btn"
          onClick={() => {
            zoomOut();
            triggerZoomSliderBriefly();
          }}
        >
          <ZoomOut size={16} />
        </button>

        {/* Zoom scale floating percentage bubble */}
        <div className="mobile-edge-zoom-bubble">
          {Math.round(zoomScale * 100)}%
        </div>
      </div>
  </>;
}
