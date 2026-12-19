import { memo, useCallback, useEffect, useMemo, useRef, useState, useId } from 'react';
import { LayoutGrid, X } from 'lucide-react';

import SlideshowTile from './SlideshowTile';
import ErrorBoundary from './ErrorBoundary';
import OverlapMask from './OverlapMask';
import { libraryOverlap } from '../utils/libraryOverlap';
import MobileSlideshowCard from './MobileSlideshowCard';
import useOverlayBackClose from '../hooks/useOverlayBackClose';
import { prettyCollectionName, isVideoFile } from '../utils/imageHelpers';
import { libraryWindow, sameLibraryViewport } from '../utils/libraryWindow';
import { libraryGeometry } from '../utils/galleryLayout';

const PAGE_SIZE = 24;

const LibraryCard = memo(function LibraryCard({ name, index, visible, progress, seen, onViewed, isMobile, onMaximizedChange, ...props }) {
  const saved = useMemo(() => progress.get(name) || null, [progress, name, visible]);
  const save = useCallback(frame => { progress.set(name, { ...progress.get(name), ...frame }); }, [progress, name]);
  const collections = useMemo(() => [name], [name]);
  const [viewed, setViewed] = useState(() => seen.has(name));
  useEffect(() => { setViewed(seen.has(name)); }, [seen, name]);
  const reportViewed = useCallback(() => { onViewed(name); setViewed(true); }, [onViewed, name]);
  const actions = useRef(null);
  const reportMaximized = useCallback(value => onMaximizedChange?.(value ? index : null), [onMaximizedChange, index]);
  if (!visible) {
    const cover = progress.get(name)?.firstName;
    return <div className="library-placeholder" aria-label={prettyCollectionName(name)}>
      {cover && !isVideoFile(cover) && <img src={`/api/image?collection=${encodeURIComponent(name)}&name=${encodeURIComponent(cover)}`} alt="" decoding="async" />}
      <span>{prettyCollectionName(name)}</span>
    </div>;
  }
  const Player = isMobile ? MobileSlideshowCard : SlideshowTile;
  return <div className="library-card-player" tabIndex={0} onKeyDown={e => {
    if (e.target.closest('select, input')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); actions.current?.previousSlide(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); actions.current?.nextSlide(); }
  }}><Player ref={actions}
    {...props} tileId={index} collections={collections} displayedCollections={collections}
    initialCollectionName={name} batchLoadIdx={Infinity} totalTiles={1} fixedCollection
    globalIsPlaying={props.globalIsPlaying}
    resumeFrame={saved} onFrameChange={save} onViewed={reportViewed} onMaximizedChange={reportMaximized}
  />{viewed && <span className="library-seen">本次已看</span>}</div>;
});

export default function CollectionLibrary({
  isOpen, onClose, scanDirectory, sortMethod, setSortMethod,
  globalSpeed, setGlobalSpeed, globalIsPlaying, setGlobalIsPlaying,
  globalTransitionEffect, videoSpeed, imageSort,
  personFilter, setPersonFilter, recentPostDays, setRecentPostDays,
  recentDlDays, setRecentDlDays, accountFilter, onSelectAccount,
  seen, onViewed, isMobile, tileCount, setTileCount, zoomScale, setZoomScale,
  playbackControls, controlsOpen = false, isSyncMode = false, refreshTrigger = 0, onQueueDelete,
}) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [maximized, setMaximized] = useState(null);
  const maskPrefix = `library-overlap-${useId().replace(/:/g, '')}`;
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
  const key = `${scanDirectory}:${query}:${reload}:${refreshTrigger}`;

  // Only mobile uses browser history for closing overlays.
  useOverlayBackClose(isMobile && isOpen, onClose);

  const [syncTrigger, setSyncTrigger] = useState(0);
  useEffect(() => {
    if (!isOpen || !isSyncMode || !globalIsPlaying) return;
    const timer = setInterval(() => setSyncTrigger(v => v + 1), globalSpeed);
    return () => clearInterval(timer);
  }, [isOpen, isSyncMode, globalIsPlaying, globalSpeed]);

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
        if (controlsOpen || document.querySelector('.collection-library [data-gallery-grid-view]')) return;
        onClose();
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [isOpen, controlsOpen, onClose]);

  const { columns, width, height, rowHeight, gap } = libraryGeometry({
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

  const overlapRegions = useMemo(() => libraryOverlap({
    startRow, endRow, columns, count: items.length, width, height, rowHeight, gap, zoom: zoomScale,
  }), [startRow, endRow, columns, items.length, width, height, rowHeight, gap, zoomScale]);

  const rows = [];
  if (isOpen) for (let row = startRow; row < endRow; row++) {
    const rowTop = row * rowHeight;
    const visible = row >= windowRows.first && row < windowRows.end;
    rows.push(<div key={row} className="library-row" style={{ top: rowTop, height, gap, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {items.slice(row * columns, (row + 1) * columns).map((item, column) => {
        const index = row * columns + column;
        const regions = overlapRegions[index] || [];
        const mask = maximized === null && regions.length ? `url(#${maskPrefix}-${index})` : undefined;
        return <article
        key={item.name} className="library-card" style={{ width: `${zoomScale * 100}%`, height: height * zoomScale, zIndex: maximized === index ? 500 : index - startRow * columns + 1, maskImage: mask, WebkitMaskImage: mask }} data-collection={item.name} data-visible={visible}
        aria-label={prettyCollectionName(item.name)}
      >
        <ErrorBoundary fallbackLabel="这个图集加载失败">
          <LibraryCard name={item.name} index={row * columns + column} visible={visible}
            progress={progress.current} seen={seen} onViewed={onViewed} isMobile={isMobile} isSingle={tileCount === 1} isSyncMode={isSyncMode} syncTrigger={syncTrigger}
            globalSpeed={globalSpeed} globalIsPlaying={globalIsPlaying}
            globalTransitionEffect={globalTransitionEffect} videoSpeed={videoSpeed}
            imageSort={imageSort} personFilter={personFilter} onMaximizedChange={setMaximized}
            onQueueDelete={onQueueDelete}
          />
        </ErrorBoundary>
      </article>; })}
    </div>);
  }

  return <section className={`collection-library${isMobile ? ' is-mobile' : ''}`} style={{ display: isOpen ? 'flex' : 'none' }} aria-label="图集库">
    {/* 手机版顶栏：说明当前在图集库、共多少图集，并提供返回固定窗口的出口 */}
    {isMobile && <header className="library-mobile-header">
      <LayoutGrid size={15} />
      <span className="library-mobile-title">图集库</span>
      <span className="library-mobile-count">{total ? `${total} 个图集` : ''}</span>
      <button type="button" className="tile-mini-btn" onClick={onClose} title="返回固定窗口" aria-label="返回固定窗口">
        <X size={15} />
      </button>
    </header>}
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute', pointerEvents: 'none' }}>
      <defs>{Object.entries(overlapRegions).map(([index, regions]) => regions.length > 0 &&
        <OverlapMask key={index} id={`${maskPrefix}-${index}`} intersections={regions} />
      )}</defs>
    </svg>
    <div ref={scroller} className="library-scroller" style={{ overflowY: maximized !== null ? 'hidden' : 'auto' }} onScroll={updateScroll}>
      <div className="library-canvas" style={{ height: rowCount * rowHeight }}>{rows}</div>
      <div className="library-status" role="status">
        {error ? <><span>{error}</span><button onClick={() => loadPage(!items.length)}>重试</button><button onClick={() => setReload(v => v + 1)}>更新列表</button></>
          : loading ? '正在加载图集…'
          : !total ? '当前范围没有图集'
          : hasMore ? <button onClick={() => loadPage()}>加载更多</button> : '已加载全部图集'}
      </div>
    </div>
    {isOpen && playbackControls}
  </section>;
}
