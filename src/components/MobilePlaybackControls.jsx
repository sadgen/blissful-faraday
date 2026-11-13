import React, { useRef, useEffect, useState } from 'react';
import { Play, Pause, Settings, Library, ZoomIn, ZoomOut } from 'lucide-react';
import MobileControlSheet from './MobileControlSheet';
import MediaGridView from './MediaGridView';
import FaradaySuiteMenu from './FaradaySuiteMenu';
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
  const sliderTimeoutRef = useRef(null);

  // 手机返回键/边缘侧滑：配置抽屉与平铺检视打开时只收起浮层。
  // 注意声明顺序在前：与平铺检视同拍交接时先释放抽屉的哨兵，检视再继承。
  useOverlayBackClose(isSettingsOpen, () => setIsSettingsOpen(false));
  useOverlayBackClose(isGridViewOpen, () => setIsGridViewOpen(false));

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
        <div className="mobile-floating-pill">
          {/* Faraday Suite Switcher */}
          <FaradaySuiteMenu currentApp="gallery" direction="up" />

          {/* Settings Trigger */}
          <button 
            type="button"
            className="mobile-pill-btn"
            onClick={() => setIsSettingsOpen(true)}
          >
            <Settings size={18} />
          </button>

          <button type="button" className="mobile-pill-btn mobile-library-entry"
            title={isLibraryMode ? '返回固定窗口' : '切换到图集库'} aria-label={isLibraryMode ? '固定窗口' : '图集库'} onClick={onOpenLibrary}>
            <Library size={18} /><span>{isLibraryMode ? '固定窗口' : '图集库'}</span>
          </button>

          {/* Central Play/Pause button */}
          <button 
            type="button"
            className="mobile-pill-btn play-pause"
            onClick={() => setGlobalIsPlaying(!globalIsPlaying)}
          >
            {globalIsPlaying ? <Pause size={20} style={{ fill: 'white' }} /> : <Play size={20} style={{ fill: 'white' }} />}
          </button>
        </div>
      )}

      {/* 4. Glassmorphic Slide-Up Settings Drawer */}
      <MobileControlSheet
        isLibraryMode={isLibraryMode}
        onOpenLibrary={onOpenLibrary} onRestartPlayback={onRestartPlayback}
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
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
