import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Library, Pause, Play, RefreshCw, Users, Settings, X } from 'lucide-react';
import SlideshowTile from './SlideshowTile';
import ErrorBoundary from './ErrorBoundary';
import AccountList from './AccountList';
import useOverlayBackClose from '../hooks/useOverlayBackClose';
import { prettyCollectionName, isVideoFile } from '../utils/imageHelpers';
import { libraryWindow, sameLibraryViewport } from '../utils/libraryWindow';
import { libraryGeometry } from '../utils/galleryLayout';

const PAGE_SIZE = 24;
const DAYS = [0, 1, 3, 7, 14, 30, 90];

const LibraryCard = memo(function LibraryCard({ name, index, visible, progress, seen, onViewed, ...props }) {
  const saved = useMemo(() => progress.get(name) || null, [progress, name, visible]);
  const save = useCallback(frame => { progress.set(name, { ...progress.get(name), ...frame }); }, [progress, name]);
  const collections = useMemo(() => [name], [name]);
  const [viewed, setViewed] = useState(() => seen.has(name));
  useEffect(() => { setViewed(seen.has(name)); }, [seen, name]);
  const reportViewed = useCallback(() => { onViewed(name); setViewed(true); }, [onViewed, name]);
  const actions = useRef(null);
  if (!visible) {
    const cover = progress.get(name)?.firstName;
    return <div className="library-placeholder" aria-label={prettyCollectionName(name)}>
      {cover && !isVideoFile(cover) && <img src={`/api/image?collection=${encodeURIComponent(name)}&name=${encodeURIComponent(cover)}`} alt="" decoding="async" />}
      <span>{prettyCollectionName(name)}</span>
    </div>;
  }
  return <div className="library-card-player" tabIndex={0} onKeyDown={e => {
    if (e.target.closest('select, input')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); actions.current?.previousSlide(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); actions.current?.nextSlide(); }
  }}><SlideshowTile ref={actions}
    {...props} tileId={index} collections={collections} displayedCollections={collections}
    initialCollectionName={name} batchLoadIdx={Infinity} totalTiles={1} fixedCollection
    globalIsPlaying={props.globalIsPlaying}
    resumeFrame={saved} onFrameChange={save} onViewed={reportViewed}
  />{viewed && <span className="library-seen">本次已看</span>}</div>;
});

export default function CollectionLibrary({
  isOpen, onClose, scanDirectory, sortMethod, setSortMethod,
  globalSpeed, setGlobalSpeed, globalIsPlaying, setGlobalIsPlaying,
  globalTransitionEffect, videoSpeed, imageSort,
  personFilter, setPersonFilter, recentPostDays, setRecentPostDays,
  recentDlDays, setRecentDlDays, accountFilter, onSelectAccount,
  seen, onViewed, isMobile, tileCount, setTileCount, zoomScale, setZoomScale,
}) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [showAccounts, setShowAccounts] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [viewport, setViewport] = useState({ width: 1000, height: 800, top: 0 });
  const scroller = useRef(null);
  const scrollFrame = useRef(null);
  const rowHeightRef = useRef(400);
  const overflowRef = useRef(0);
  const request = useRef(null);
  const nextCursor = useRef(null);
  const loadedKey = useRef('');
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const progress = useRef(new Map()); // scalar positions only, no media or DOM
  const openRef = useRef(isOpen);
  openRef.current = isOpen;
  const accounts = [...accountFilter].sort().join(',');
  const query = useMemo(() => new URLSearchParams({
    library: '1', expand: 'ig', sort: sortMethod, accounts,
    postDays: String(recentPostDays), dlDays: String(recentDlDays),
    person: personFilter, limit: String(PAGE_SIZE),
  }).toString(), [sortMethod, accounts, recentPostDays, recentDlDays, personFilter]);
  const key = `${scanDirectory}:${query}:${reload}`;

  // Only mobile uses browser history for closing overlays.
  useOverlayBackClose(isMobile && isOpen, onClose);
  useOverlayBackClose(isMobile && isOpen && settingsOpen, () => setSettingsOpen(false));
  useOverlayBackClose(isMobile && isOpen && showAccounts, () => setShowAccounts(false));

  const loadPage = useCallback(async (reset = false) => {
    if (!openRef.current || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const suffix = !reset && nextCursor.current ? `&cursor=${encodeURIComponent(nextCursor.current)}` : '';
      const response = await fetch(`/api/collections?${query}${suffix}`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `加载失败 (${response.status})`);
      if (controller.signal.aborted) return;
      nextCursor.current = data.nextCursor;
      setTotal(data.total);
      setHasMore(!!data.nextCursor);
      setItems(previous => reset ? data.items : [...previous, ...data.items]);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || '加载失败');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    if (loadedKey.current !== key) {
      loadedKey.current = key;
      nextCursor.current = null;
      setItems([]);
      setTotal(0);
      setHasMore(true);
      setError('');
      progress.current.clear();
      if (scroller.current) scroller.current.scrollTop = 0;
      setViewport(v => ({ ...v, top: 0 }));
      loadPage(true);
    } else if (!itemsRef.current.length) loadPage(true);
    return () => {
      request.current?.abort();
      request.current = null;
      setLoading(false);
    };
  }, [isOpen, key, loadPage]);

  useEffect(() => {
    if (!isOpen || !scroller.current) return;
    const el = scroller.current;
    const measure = () => setViewport({ width: el.clientWidth, height: el.clientHeight, top: el.scrollTop });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    measure();
    return () => observer.disconnect();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const keyboard = e => {
      if (e.key === 'Escape' && !document.querySelector('.collection-library .slideshow-tile.maximized')) {
        if (showAccounts) setShowAccounts(false);
        else if (settingsOpen) setSettingsOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [isOpen, showAccounts, settingsOpen, onClose]);

  const { columns, height, rowHeight, gap } = libraryGeometry({
    width: viewport.width, height: viewport.height, tileCount, isMobile,
  });
  const rowCount = Math.ceil(items.length / columns);
  rowHeightRef.current = rowHeight;
  const overflow = Math.max(0, (zoomScale - 1) * height / 2);
  overflowRef.current = overflow;
  const windowRows = libraryWindow(Math.max(0, viewport.top - overflow), viewport.height + overflow + Math.min(viewport.top, overflow), rowHeight, rowCount);
  const startRow = windowRows.start;
  const endRow = windowRows.stop;
  const updateScroll = useCallback(() => {
    if (scrollFrame.current !== null) return;
    scrollFrame.current = requestAnimationFrame(() => {
      scrollFrame.current = null;
      const el = scroller.current;
      if (!el) return;
      const next = { width: el.clientWidth, height: el.clientHeight, top: el.scrollTop };
      setViewport(previous => sameLibraryViewport(previous, next, rowHeightRef.current, overflowRef.current) ? previous : next);
    });
  }, []);
  useEffect(() => () => { if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current); }, []);

  useEffect(() => {
    if (isOpen && hasMore && !loading && !error && items.length && viewport.top + viewport.height + rowHeight * 2 >= rowCount * rowHeight) {
      loadPage();
    }
  }, [isOpen, hasMore, loading, error, items.length, viewport, rowHeight, rowCount, loadPage]);

  const rows = [];
  if (isOpen) for (let row = startRow; row < endRow; row++) {
    const rowTop = row * rowHeight;
    const visible = row >= windowRows.first && row < windowRows.end;
    rows.push(<div key={row} className="library-row" style={{ top: rowTop, height, gap, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {items.slice(row * columns, (row + 1) * columns).map((item, column) => <article
        key={item.name} className="library-card" style={{ width: `${zoomScale * 100}%`, height: height * zoomScale }} data-collection={item.name} data-visible={visible}
        aria-label={prettyCollectionName(item.name)}
      >
        <ErrorBoundary fallbackLabel="这个图集加载失败">
          <LibraryCard name={item.name} index={row * columns + column} visible={visible}
            progress={progress.current} seen={seen} onViewed={onViewed}
            globalSpeed={globalSpeed} globalIsPlaying={globalIsPlaying}
            globalTransitionEffect={globalTransitionEffect} videoSpeed={videoSpeed}
            imageSort={imageSort} personFilter={personFilter} onMaximizedChange={setMaximized}
          />
        </ErrorBoundary>
      </article>)}
    </div>);
  }

  return <section className={`collection-library${isMobile ? ' is-mobile' : ''}`} style={{ display: isOpen ? 'flex' : 'none' }} aria-label="图集库">
    <nav className={`library-control-dock${isMobile ? ' mobile-floating-pill' : ''}`} aria-label="图集库控制栏">
      <button type="button" title="返回播放模式" aria-label="返回播放模式" onClick={onClose}><ArrowLeft size={18} /><span className="library-dock-label">返回播放</span></button>
      {!isMobile && <span className="library-dock-title"><Library size={16} />图集库 · {total.toLocaleString()}</span>}
      <button type="button" title="图集库设置" aria-label="图集库设置" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(v => !v)}><Settings size={18} /><span className="library-dock-label">设置</span></button>
      <button type="button" title={globalIsPlaying ? '暂停图集库' : '播放图集库'} aria-label={globalIsPlaying ? '暂停图集库' : '播放图集库'} onClick={() => setGlobalIsPlaying(v => !v)}>
        {globalIsPlaying ? <Pause size={18} /> : <Play size={18} />}
      </button>
    </nav>
    {settingsOpen && <>
      <div className="library-settings-backdrop" onClick={() => showAccounts ? setShowAccounts(false) : setSettingsOpen(false)} />
      <aside className="library-settings-panel" aria-label="图集库设置面板">
        <div className="library-settings-heading"><strong><Library size={18} />图集库设置</strong><button type="button" title="收起图集库设置" aria-label="收起图集库设置" onClick={() => setSettingsOpen(false)}><X size={18} /></button></div>
        <p className="library-settings-count">{total.toLocaleString()} 个图集 · 布局与固定窗口共用</p>
        <div className="library-settings-form">
          <label>分屏<select aria-label="图集库分屏数量" value={tileCount} onChange={e => setTileCount(Number(e.target.value))}>
            {(isMobile ? [1, 2, 4, 6] : [1, 3, 5, 12]).map(count => <option key={count} value={count}>{count} 窗口</option>)}
          </select></label>
          <label>缩放<input aria-label="图集库窗口缩放" type="range" min="0.3" max="1.5" step="0.05" value={zoomScale} onChange={e => setZoomScale(Number(e.target.value))} /><span>{Math.round(zoomScale * 100)}%</span></label>
          <label>排序<select aria-label="图集库排序" value={sortMethod} onChange={e => setSortMethod(e.target.value)}>
            <option value="date">时间</option><option value="name">名称</option><option value="random">随机</option>
          </select></label>
          <label>间隔<select aria-label="图集库播放间隔" value={globalSpeed} onChange={e => setGlobalSpeed(Number(e.target.value))}>
            {[...new Set([1000, 2000, 3000, 5000, 10000, globalSpeed])].sort((a, b) => a - b).map(ms => <option key={ms} value={ms}>{ms / 1000} 秒</option>)}
          </select></label>
          <button title="筛选图集库账号" onClick={() => setShowAccounts(v => !v)}><Users size={16} />{accountFilter.length ? `${accountFilter.length} 个账号` : '全部账号'}</button>
          <label>人像<select aria-label="图集库人像筛选" value={personFilter} onChange={e => setPersonFilter(e.target.value)}>
            <option value="-">全部</option><option value="1">人像</option><option value="0">非人像</option>
          </select></label>
          <label>发布<select aria-label="图集库发布时间" value={recentPostDays} onChange={e => setRecentPostDays(Number(e.target.value))}>
            {DAYS.map(days => <option key={days} value={days}>{days ? `${days} 天内` : '全部'}</option>)}
          </select></label>
          <label>下载<select aria-label="图集库下载时间" value={recentDlDays} onChange={e => setRecentDlDays(Number(e.target.value))}>
            {DAYS.map(days => <option key={days} value={days}>{days ? `${days} 天内` : '全部'}</option>)}
          </select></label>
          <button title="更新图集库列表" onClick={() => setReload(v => v + 1)}><RefreshCw size={15} />更新列表</button>
        </div>
      </aside>
    </>}
    {showAccounts && <div className="library-account-panel">
      <button className="library-account-close" onClick={() => setShowAccounts(false)}>收起账号筛选</button>
      <AccountList accountFilter={accountFilter} onSelectAccount={onSelectAccount} />
    </div>}
    <div ref={scroller} className="library-scroller" style={{ overflowY: maximized ? 'hidden' : 'auto' }} onScroll={updateScroll}>
      <div className="library-canvas" style={{ height: rowCount * rowHeight }}>{rows}</div>
      <div className="library-status" role="status">
        {error ? <><span>{error}</span><button onClick={() => loadPage(!items.length)}>重试</button><button onClick={() => setReload(v => v + 1)}>更新列表</button></>
          : loading ? '正在加载图集…'
          : !total ? '当前范围没有图集'
          : hasMore ? <button onClick={() => loadPage()}>加载更多</button> : '已加载全部图集'}
      </div>
    </div>
  </section>;
}
