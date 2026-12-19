// ==UserScript==
// @name         Blissful Faraday — Instagram 浏览同步
// @namespace    blissful-faraday
// @version      1.7.1
// @description  正常浏览 Instagram / 抖音时，把看过的媒体自动同步到本地 blissful-faraday 画廊。Instagram：图片+视频、多图秒级提取、JSON 旁听、后台采集桥、增量深采；抖音：aweme JSON 视频直链采集 + 浏览器中继兜底（人像/平铺/账号清单随当前库生效）。
// @updateURL    https://gallery.example.com:8443/userscripts/blissful-harvest.user.js
// @downloadURL  https://gallery.example.com:8443/userscripts/blissful-harvest.user.js
// @match        https://www.instagram.com/*
// @match        https://www.douyin.com/*
// @match        https://douyin.com/*
// @match        https://gallery.example.com/*
// @match        http://localhost/*
// @match        http://bf-local.example/*
// @match-bf-lan
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_openInTab
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_listValues
// @grant        GM_deleteValue
// @grant        unsafeWindow
// @connect      localhost
// @connect      127.0.0.1
// @connect      gallery.example.com
// @connect      douyinvod.com
// @connect      douyincdn.com
// @connect      zjcdn.com
// @connect      snssdk.com
// @connect      amemv.com
// @connect      pstatp.com
// @connect      byteimg.com
// @connect      douyin.com
// ==/UserScript==

(function () {
  'use strict';

  // ─── 运行环境分流 ────────────────────────────────────────────────────────
  //  Instagram / 抖音 页面 = 采集端（本文件双平台共用，各自独立适配器）。
  //  画廊页面 = 后台采集桥：画廊「后台采集」按钮 postMessage 过来账号名，
  //  用 GM_openInTab(active:false) 在后台标签打开对应 Instagram 主页——
  //  页面加载后首屏采集自动开始，不打断当前正在浏览的画廊页面。
  //  脚本以 document-start 注入（抖音必须抢在页面发请求前挂 fetch/XHR）；
  //  抖音适配器立即启动；Instagram 采集依赖完整 DOM，延到 DOMContentLoaded。
  const ON_INSTAGRAM = /(^|\.)instagram\.com$/i.test(location.hostname);
  const ON_DOUYIN = /(^|\.)douyin\.com$/i.test(location.hostname);
  if (ON_DOUYIN) {
    initDouyinHarvest();
    return;
  }
  if (!ON_INSTAGRAM) {
    try {
      const uw = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      uw.__bfHarvestBridge = true; // 画廊据此判断桥可用，决定后台/前台打开
      const harvestTabs = new Map(); // username -> GM_openInTab 返回对象（画廊页存续期内去重）
      const reply = (msg) => { try { window.postMessage(msg, '*'); } catch { } };
      window.addEventListener('message', (ev) => {
        const d = ev && ev.data;
        if (!d || typeof d !== 'object') return;
        // 画廊「深采页数」设置同步（GM 存储同浏览器全站共享，Instagram 页实时读）
        if (d.type === 'bf-harvest-config') {
          const n = parseInt(d.deepScanMaxPages, 10);
          if (Number.isFinite(n) && n >= 0 && n <= 200) GM_setValue('deepScanMaxPages', n);
          return;
        }
        // 批量关闭本画廊页会话内打开的所有后台采集标签
        if (d.type === 'bf-harvest-close-all') {
          let n = 0;
          for (const tab of harvestTabs.values()) {
            try { if (!tab.closed) { tab.close(); n++; } } catch { }
          }
          harvestTabs.clear();
          reply({ type: 'bf-harvest-result', action: 'closed-all', count: n });
          return;
        }
        if (d.type !== 'bf-harvest-open' || typeof d.username !== 'string') return;
        if (!/^[A-Za-z0-9._]{1,30}$/.test(d.username)) return;
        // 该账号的采集标签页还开着 → 不重复开，回报画廊
        const prev = harvestTabs.get(d.username);
        if (prev && !prev.closed) {
          reply({ type: 'bf-harvest-result', username: d.username, action: 'exists' });
          return;
        }
        const url = `https://www.instagram.com/${encodeURIComponent(d.username)}/`;
        let tab = null;
        try { tab = GM_openInTab(url, { active: false, insert: true }); }
        catch { try { tab = GM_openInTab(url, true); } catch { } }
        if (tab) {
          harvestTabs.set(d.username, tab);
          try { tab.onclosed = () => harvestTabs.delete(d.username); } catch { }
        }
        reply({ type: 'bf-harvest-result', username: d.username, action: tab ? 'opened' : 'failed' });
      });
    } catch { }
    return;
  }

  // DOM 就绪后再启动 Instagram 适配器（document-start 注入，行为等价原 document-idle）
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initInstagramHarvest, { once: true });
  } else {
    initInstagramHarvest();
  }
  return;

  function initInstagramHarvest() {
  // ─── 配置 ────────────────────────────────────────────────────────────────
  // 同步目标是画廊服务器，与浏览用的电脑无关：在任何设备上刷到的图，
  // 都会汇入同一台服务器。跨机器使用时把地址填成服务器的局域网地址。
  const DEFAULT_GALLERY = 'https://gallery.example.com:8443/';
  const GALLERY = () => (GM_getValue('galleryUrl', DEFAULT_GALLERY) || '').replace(/\/+$/, '');
  // 「实际链接完整下载」会对 IG CDN 发起每视频一次的完整 GET（用你自己的
  // 浏览器会话）。量级等同正常看视频，但追求零额外请求可关闭，
  // 关闭后流式视频退回实时录制（零请求，画质=播放画面）。
  const FULL_DL_ENABLED = () => GM_getValue('fullDlEnabled', true) !== false;
  GM_registerMenuCommand((GM_getValue('fullDlEnabled', true) !== false ? '✅' : '⛔') + ' 切换：视频完整下载（每视频 1 次请求）', () => {
    const next = GM_getValue('fullDlEnabled', true) === false;
    GM_setValue('fullDlEnabled', next);
    alert(next ? '已开启：流式视频会用实际链接完整下载（原档画质，每视频 1 次请求）' : '已关闭：流式视频退回实时录制（零额外请求，画质=播放画面）');
  });

  // 「多图卡片横向并排预览」：时间线遇到多图帖子时，在卡片中横向平铺展示最多 4 张图片，免去翻页点击
  const CAROUSEL_PREVIEW_ENABLED = () => GM_getValue('carouselPreviewEnabled', true) !== false;
  GM_registerMenuCommand((GM_getValue('carouselPreviewEnabled', true) !== false ? '✅' : '⛔') + ' 切换：多图横向并排预览（最多 4 张）', () => {
    const next = GM_getValue('carouselPreviewEnabled', true) === false;
    GM_setValue('carouselPreviewEnabled', next);
    alert(next ? '已开启：多图帖子将直接横向并排展示最多 4 张，无需手动点翻页' : '已关闭：恢复 Instagram 默认单图轮播');
    if (!next) {
      document.querySelectorAll('.bf-carousel-preview').forEach(el => el.remove());
    }
  });

  // 「接口 JSON 旁听」：个人主页网格只渲染每个帖子的封面，多图帖的其余图片只存在于
  // IG 自己的接口响应 JSON 里（web_profile_info / feed/user 分页等，含全部轮播子项）。
  // 旁听这些页面本来就会发出的响应并从中提取，不产生任何额外对 IG 的请求。
  const JSON_LISTEN_ENABLED = () => GM_getValue('jsonListenEnabled', true) !== false;
  GM_registerMenuCommand((GM_getValue('jsonListenEnabled', true) !== false ? '✅' : '⛔') + ' 切换：个人主页多图全量采集（旁听接口 JSON）', () => {
    const next = GM_getValue('jsonListenEnabled', true) === false;
    GM_setValue('jsonListenEnabled', next);
    alert(next
      ? '已开启：旁听 Instagram 自己的接口响应，主页多图帖的全部图片无需点开即全量入库（零额外请求）'
      : '已关闭：仅采集页面上实际渲染出来的媒体');
  });

  // 「增量深采」：打开个人主页若首屏全是未采集的新帖，自动往下翻页加载更多；
  // 一旦某批回传遇到已入库帖子（新内容已见底）、或翻满最大页数、或已到主页
  // 底部，即自动停。维护中的账号只花首屏的请求；久未看的账号自动挖到旧内容
  // 为止；请求量永远只花在真正的新内容上。
  const DEEP_SCAN_ENABLED = () => GM_getValue('deepScanEnabled', true) !== false;
  GM_registerMenuCommand((GM_getValue('deepScanEnabled', true) !== false ? '✅' : '⛔') + ' 切换：增量深采（首屏有新内容时自动翻页）', () => {
    const next = GM_getValue('deepScanEnabled', true) === false;
    GM_setValue('deepScanEnabled', next);
    alert(next
      ? '已开启：打开个人主页若首屏有新内容，将自动往下翻页采集；整批均已采集、翻满页数或到底即停'
      : '已关闭：仅采集页面自然加载的内容');
  });
  // 最大翻页数实时读 GM 存储（画廊设置面板通过桥改它，Instagram 页即刻生效）；
  // 0 = 不限制：不按页数停，只靠"遇到已采集帖子 / 到主页底部"自然停。
  function deepScanMaxPages() {
    const v = parseInt(GM_getValue('deepScanMaxPages', 10), 10);
    return (Number.isFinite(v) && v >= 0 && v <= 200) ? v : 10;
  }
  GM_registerMenuCommand('设置增量深采最大翻页数（当前 ' + deepScanMaxPages() + '，0=不限）', () => {
    const v = parseInt(prompt('最多自动翻多少页（约等于加载批次）；填 0 = 不限制，翻到主页底部或遇到已采集帖子才停：', String(deepScanMaxPages())), 10);
    if (Number.isFinite(v) && v >= 0 && v <= 200) GM_setValue('deepScanMaxPages', v);
  });
  const ADDRESS_PROMPT = 'blissful-faraday 画廊地址（填好后需在该浏览器登录一次画廊）\n'
    + '· 推荐：https://gallery.example.com:8443 （地址固定，任何网络可用）\n'
    + '· 服务器本机浏览：http://localhost:3000\n'
    + '· 仅局域网：http://192.168.1.100:3000';
  GM_registerMenuCommand('设置画廊地址', () => {
    const v = prompt(ADDRESS_PROMPT, GM_getValue('galleryUrl', DEFAULT_GALLERY));
    if (v && v.trim()) GM_setValue('galleryUrl', v.trim().replace(/\/+$/, ''));
  });
  // 首次运行引导：新机器安装后主动询问目标地址，避免默默发往 localhost
  if (!GM_getValue('galleryUrl', '')) {
    const v = prompt(ADDRESS_PROMPT, DEFAULT_GALLERY);
    if (v && v.trim()) GM_setValue('galleryUrl', v.trim().replace(/\/+$/, ''));
  }


  // ─── 媒体地址识别 ────────────────────────────────────────────────────────
  const RESERVED = new Set(['p', 'reel', 'reels', 'stories', 'explore', 'accounts', 'direct',
    'tv', 'about', 'developer', 'legal', 'privacy', 'language', 'checkout', 'your_activity', 'archive']);
  const IG_CDN = /cdninstagram\.com$|fbcdn\.net$/i;

  // 仅在个人主页（含 /{user}/p/... 帖子浮层）时返回用户名，其余页面（首页/探索/故事）不采集
  function profileFromPath() {
    const parts = location.pathname.split('/').filter(Boolean);
    if (!parts.length) return null;
    const name = parts[0];
    if (RESERVED.has(name.toLowerCase())) return null;
    if (parts[1] && !['p', 'reel', 'reels'].includes(parts[1])) return null;
    return /^[A-Za-z0-9._]{1,30}$/.test(name) ? name : null;
  }

  // 媒体的稳定标识：CDN 路径里的文件名（含媒体 ID）。
  // 签名参数和尺寸变体（/p640x640/、stp=...）每次会话都变，不能用 URL 整体去重。
  function fileKey(urlString) {
    try { return decodeURIComponent(new URL(urlString).pathname.split('/').pop()); }
    catch { return null; }
  }

  function bestFromSrcset(img) {
    if (!img.srcset) return img.src || null;
    let best = null, bestW = -1;
    for (const part of img.srcset.split(',')) {
      const seg = part.trim().split(/\s+/);
      if (!seg[0]) continue;
      const d = seg[1] || '';
      const w = d.endsWith('w') ? parseInt(d, 10) : (d.endsWith('x') ? parseFloat(d) * 1000 : 0);
      if (w > bestW) { bestW = w; best = seg[0]; }
    }
    return best || img.src;
  }

  // IG 网格/时间线常给缩小版 URL。按已知规律还原全尺寸候选：
  // 1) 删除路径中的 /pNNNxNNN/、/sNNNxNNN/ 段；2) 删除 stp 参数中的尺寸后缀；3) 删除整个 stp 参数。
  // 签名不覆盖尺寸段，多数情况可还原；失败时服务端会回退到原始 URL。
  function fullResCandidates(urlString) {
    const cands = [];
    try {
      const url = new URL(urlString);
      const seg = url.pathname.match(/\/[ps]\d+x\d+\//);
      if (seg) cands.push(new URL(urlString.replace(seg[0], '/')).href);
      const stp = url.searchParams.get('stp');
      if (stp) {
        if (/_[ps]\d+x\d+/i.test(stp)) {
          const u2 = new URL(urlString);
          u2.searchParams.set('stp', stp.replace(/_[ps]\d+x\d+/gi, ''));
          cands.push(u2.href);
        }
        const u3 = new URL(urlString);
        u3.searchParams.delete('stp');
        cands.push(u3.href);
      }
    } catch { }
    return cands;
  }

  // ─── 采集状态 ────────────────────────────────────────────────────────────
  const seenThisSession = new Set();       // fileKey -> 防止重复处理同一媒体
  const pendingByUser = new Map();         // username -> Map(fileKey -> item)
  const failedCount = new Map();           // fileKey -> 连续失败次数（3 次后放弃）
  const sendingUsers = new Set();          // 正在回传中的用户：服务端串行下载耗时较长，
                                           // 在途期间不得重发同一批，否则并发重复下载
                                           // 会互相踩踏临时文件并触发 IG CDN 限流
  const inFlightByUser = new Map();        // username -> 在途入库中的媒体数，用于前端向用户展示实时下载进度
  const sessionStats = { downloaded: 0, skipped: 0 }; // 本次会话累计入库/跳过统计
  let pendingAddedNotify = 0;              // 待通知的新增数（含 DOM 扫描和 JSON 旁听多图）
  const blobQueue = [];                    // 流式视频待中继队列 {username, videoEl}
  const BATCH_MAX = 40;

  // ─── 视频封面去重 ────────────────────────────────────────────────────────
  // 视频入库后其封面图（同媒体 ID 前缀的图片变体）不再采集；已落盘的封面由
  // 服务端在视频入库时删除，避免"封面 + 视频"在画廊里重复出现。
  const videoPrefixes = (() => {
    try { return new Set(JSON.parse(GM_getValue('bf_videoPrefixes', '[]'))); }
    catch { return new Set(); }
  })();
  function mediaIdPrefix(urlString) {
    let s = String(urlString || '');
    try { s = decodeURIComponent(new URL(s).pathname.split('/').pop() || s); } catch { }
    const m = s.match(/^(\d{8,})_/);
    return m ? m[1] : null;
  }
  function registerVideoPrefix(urlString) {
    const pfx = mediaIdPrefix(urlString);
    if (!pfx || videoPrefixes.has(pfx)) return;
    videoPrefixes.add(pfx);
    const arr = [...videoPrefixes];
    if (arr.length > 2000) arr.splice(0, arr.length - 2000);
    GM_setValue('bf_videoPrefixes', JSON.stringify(arr));
  }
  // 视频元素上与画面重叠的图片即封面（poster 属性缺失时的兜底）
  function findPosterImg(videoEl) {
    try {
      const container = videoEl.closest('article') || videoEl.closest('div[role="dialog"]')
        || videoEl.closest('li') || videoEl.parentElement;
      if (!container) return null;
      const vr = videoEl.getBoundingClientRect();
      let best = null, bestRatio = 0;
      container.querySelectorAll('img').forEach(img => {
        const r = img.getBoundingClientRect();
        const ox = Math.min(vr.right, r.right) - Math.max(vr.left, r.left);
        const oy = Math.min(vr.bottom, r.bottom) - Math.max(vr.top, r.top);
        if (ox <= 0 || oy <= 0 || !r.width || !r.height) return;
        const ratio = (ox * oy) / (r.width * r.height);
        if (ratio > 0.5 && ratio > bestRatio) { bestRatio = ratio; best = img; }
      });
      return best;
    } catch { return null; }
  }
  function posterUrlOf(videoEl) {
    if (videoEl.poster) return videoEl.poster;
    const img = findPosterImg(videoEl);
    return img ? bestFromSrcset(img) : '';
  }


  // ─── 页面扫描 ────────────────────────────────────────────────────────────
  // 从容器内第一个站内链接归属用户名（帖子卡片/浮层头部的作者链接）
  function usernameFromContainer(container) {
    const a = container.querySelector('a[href^="/"]');
    if (!a) return null;
    const parts = (a.getAttribute('href') || '').split('?')[0].split('#')[0].split('/').filter(Boolean);
    const name = parts[0];
    if (!name || RESERVED.has(name.toLowerCase())) return null;
    return /^[A-Za-z0-9._]{1,30}$/.test(name) ? name : null;
  }

  // 判断某个 img 元素是否属于视频的封面图/占位图
  function isPosterImage(img) {
    try {
      // 1. 如果同容器内有 video 元素
      const container = img.closest('article') || img.closest('div[role="dialog"]')
        || img.closest('li') || img.parentElement;
      if (container && container.querySelector('video')) return true;

      // 2. 检查是否有视频相关的图标/SVG 或 Play 标识
      if (container && (container.querySelector('svg[aria-label*="视频"], svg[aria-label*="Video"], svg[aria-label*="Reel"], svg[aria-label*="Clip"]') || container.querySelector('[aria-label*="播放"], [aria-label*="Play"]'))) {
        return true;
      }

      // 3. 检查自身或父级是否有 video/poster 相关的 class 或 testid
      let cur = img;
      for (let i = 0; i < 4 && cur; i++) {
        const testId = cur.getAttribute('data-testid') || '';
        const ariaLabel = cur.getAttribute('aria-label') || '';
        if (/video|reel|play/i.test(testId) || /video|reel|play/i.test(ariaLabel)) return true;
        cur = cur.parentElement;
      }
    } catch {}
    return false;
  }

  function harvestImg(img, pending) {
    if (img.closest('header')) return 0; // 头像排除
    if (isPosterImage(img)) return 0;   // 视频封面/预览图直接拦截不下载！
    const rect = img.getBoundingClientRect();
    if (rect.width > 0 && rect.width < 80) return 0; // 小图标排除
    const src = bestFromSrcset(img);
    if (!src || !/^https:/.test(src)) return 0;
    try { if (!IG_CDN.test(new URL(src).hostname)) return 0; } catch { return 0; }
    // 头像专用 CDN 路径段（t51.2885-19），与普通帖子图（t51.2885-15）区分
    if (/\/t51\.2885-19\//.test(src)) return 0;
    const key = fileKey(src);
    if (!key || seenThisSession.has(key) || pending.has(key)) return 0;
    const vpfx = mediaIdPrefix(src);
    if (vpfx && videoPrefixes.has(vpfx)) return 0; // 已入库视频的封面图
    seenThisSession.add(key);
    pending.set(key, { key, url: src, alt: fullResCandidates(src), type: 'image', post: postFromContainer(img) || undefined });
    return 1;
  }

  // ─── React Fiber/Props 官方多图与高清直链探查 ────────────────────────────
  // Instagram 前端渲染帖子时，已将该帖完整元数据（包含 carousel_media 多图列表、
  // 各图最高清原图直链、video_versions 高清 mp4）缓存在 React 组件的 Fiber / Props 树中。
  // 一次探查即可全量秒级提取多图的所有图片和视频，无需等待 DOM 渲染或手动翻页。
  // 通用媒体收集器：在任意对象树（React Fiber / 接口 JSON）中查找
  // carousel_media / edge_sidecar_to_children / image_versions2 / video_versions
  // 及常见视频直链字段，全量收集图片与视频。visited 集合防止循环引用。
  function createMediaCollector(maxDepth = 14, opts = {}) {
    const images = [];
    const videos = [];
    const carouselItems = []; // [ { type: 'image'|'video', url, poster, thumbUrl } ]
    const visited = new Set();
    const seenUrls = new Set();
    // 帖子归属：url -> { id, ts, caption }。探查命中帖子节点（code/shortcode）时
    // 压栈，其子媒体全部归属栈顶帖子；画廊据此按 帖子时间倒序 + 帖内顺序 放映
    const postStack = [];
    const postByUrl = new Map();
    // JSON 旁听路径才收集单图节点的 display_url / thumbnail_src；
    // Fiber 路径不收集（时间线 DOM 里的视频封面没有 DOM 上下文可拦截）
    const includeDisplayUrl = !!opts.includeDisplayUrl;

    // 帖子级元数据：REST 为 code/taken_at/caption.text，GraphQL 为 shortcode/taken_at_timestamp/edge_media_to_caption
    function postMetaOf(obj) {
      if (!obj || typeof obj !== 'object') return null;
      const id = (typeof obj.code === 'string' && obj.code) || (typeof obj.shortcode === 'string' && obj.shortcode) || null;
      if (!id) return null;
      let ts = typeof obj.taken_at === 'number' ? obj.taken_at : obj.taken_at_timestamp;
      if (typeof ts !== 'number') ts = null;
      let caption = null;
      if (obj.caption && typeof obj.caption.text === 'string') caption = obj.caption.text;
      else if (obj.edge_media_to_caption && Array.isArray(obj.edge_media_to_caption.edges)
        && obj.edge_media_to_caption.edges[0] && obj.edge_media_to_caption.edges[0].node
        && typeof obj.edge_media_to_caption.edges[0].node.text === 'string') {
        caption = obj.edge_media_to_caption.edges[0].node.text;
      }
      if (typeof caption === 'string') caption = caption.trim().slice(0, 200) || null;
      return { id, ts, caption };
    }

    function currentPost() {
      return postStack.length ? postStack[postStack.length - 1] : null;
    }

    function addImg(url, thumbUrl) {
      if (!url || typeof url !== 'string' || !/^https:/.test(url) || seenUrls.has(url)) return;
      try { if (!IG_CDN.test(new URL(url).hostname)) return; } catch { return; }
      if (/\/t51\.2885-19\//.test(url)) return; // 头像不入库
      seenUrls.add(url);
      const post = currentPost();
      if (post) postByUrl.set(url, { id: post.id, ts: post.ts, caption: post.caption });
      images.push(url);
      carouselItems.push({ type: 'image', url, thumbUrl: thumbUrl || url });
    }

    function addVid(url, poster, thumbUrl) {
      if (!url || typeof url !== 'string' || !/^https:/.test(url) || !isVideoEntryUrl(url) || seenUrls.has(url)) return;
      seenUrls.add(url);
      const post = currentPost();
      if (post) postByUrl.set(url, { id: post.id, ts: post.ts, caption: post.caption });
      videos.push({ url, poster: poster || undefined });
      carouselItems.push({ type: 'video', url, poster, thumbUrl: thumbUrl || poster || url });
    }

    function searchObj(obj, depth = 0) {
      if (!obj || typeof obj !== 'object' || depth > maxDepth || visited.has(obj)) return;
      if (typeof Element !== 'undefined' && (obj instanceof Element || obj instanceof Node)) return;
      visited.add(obj);

      const meta = postMetaOf(obj);
      if (meta) postStack.push(meta);

      if (Array.isArray(obj)) {
        for (const item of obj) searchObj(item, depth + 1);
        return;
      }

      // 1. 命中标准 GraphQL / REST carousel_media 多图/多视频结构
      if (Array.isArray(obj.carousel_media) && obj.carousel_media.length > 0) {
        for (const item of obj.carousel_media) {
          if (!item || typeof item !== 'object') continue;
          let bestImg = null, thumb = null;
          if (item.image_versions2 && Array.isArray(item.image_versions2.candidates)) {
            const cands = item.image_versions2.candidates;
            bestImg = cands[0]?.url;
            thumb = cands[cands.length - 1]?.url || bestImg;
          }
          if (Array.isArray(item.video_versions) && item.video_versions.length > 0) {
            const bestV = item.video_versions[0];
            if (bestV && bestV.url) addVid(bestV.url, bestImg, thumb);
          } else if (bestImg) {
            addImg(bestImg, thumb);
          }
        }
      }

      // 2. 命中 GraphQL edge_sidecar_to_children 结构
      if (obj.edge_sidecar_to_children && Array.isArray(obj.edge_sidecar_to_children.edges)) {
        for (const edge of obj.edge_sidecar_to_children.edges) {
          const node = edge && edge.node;
          if (!node) continue;
          const bestImg = node.display_url || (Array.isArray(node.display_resources) && node.display_resources[node.display_resources.length - 1]?.src);
          const thumb = (Array.isArray(node.display_resources) && node.display_resources[0]?.src) || bestImg;
          if (node.is_video && node.video_url) {
            addVid(node.video_url, bestImg, thumb);
          } else if (bestImg) {
            addImg(bestImg, thumb);
          }
        }
      }

      // 3. 命中单图 image_versions2
      if (obj.image_versions2 && Array.isArray(obj.image_versions2.candidates)) {
        const cands = obj.image_versions2.candidates;
        const best = cands[0]?.url;
        const thumb = cands[cands.length - 1]?.url || best;
        if (best) addImg(best, thumb);
      }

      // 4. 命中单视频 video_versions
      if (Array.isArray(obj.video_versions) && obj.video_versions.length > 0) {
        for (const v of obj.video_versions) {
          if (v && v.url) addVid(v.url, null, null);
        }
      }

      // 5. 常见直链字段
      for (const key of ['video_url', 'videoUrl', 'playback_url', 'progressive_download_url']) {
        if (typeof obj[key] === 'string' && /^https:/.test(obj[key]) && isVideoEntryUrl(obj[key])) {
          addVid(obj[key], null, null);
        }
      }

      // 6. GraphQL 单图节点的 display_url / thumbnail_src（仅 JSON 旁听路径启用；
      //    视频节点跳过，避免封面图混入图片库）
      if (includeDisplayUrl && !obj.is_video) {
        if (typeof obj.display_url === 'string' && !obj.video_url) {
          const thumb = Array.isArray(obj.display_resources) && obj.display_resources[0]?.src;
          addImg(obj.display_url, thumb);
        } else if (typeof obj.thumbnail_src === 'string') {
          addImg(obj.thumbnail_src);
        }
      }

      for (const k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) {
          if (k.startsWith('__react') || k === 'stateNode' || k === 'child' || k === 'sibling' || k === 'memoizedProps' || k === 'memoizedState' || k === 'pendingProps' || k === 'return') {
            searchObj(obj[k], depth + 1);
          } else if (typeof obj[k] === 'object') {
            searchObj(obj[k], depth + 1);
          }
        }
      }

      if (meta) postStack.pop();
    }

    return { searchObj, images, videos, carouselItems, postByUrl };
  }

  function extractMediaFromFiber(rootEl) {
    const col = createMediaCollector();
    try {
      let cur = rootEl;
      let steps = 0;
      while (cur && steps < 8) {
        for (const key in cur) {
          if (key.startsWith('__reactFiber') || key.startsWith('__reactProps') || key.startsWith('__reactInternalInstance')) {
            col.searchObj(cur[key], 0);
          }
        }
        if (col.carouselItems.length > 0) break;
        cur = cur.parentElement;
        steps++;
      }
    } catch {}

    return { images: col.images, videos: col.videos, carouselItems: col.carouselItems, postByUrl: col.postByUrl };
  }

  // ─── 接口 JSON 旁听：个人主页网格多图全量采集 ────────────────────────────
  // 个人主页网格只为每个帖子渲染封面 <img>，多图帖其余图片只存在于 IG 自己的
  // 接口响应 JSON 里。旁听 fetch/XHR（页面本来就会发的请求）并提取，零额外请求。
  function isInstagramApiJsonUrl(urlStr) {
    try {
      const u = new URL(urlStr, location.href);
      if (!/(^|\.)instagram\.com$/i.test(u.hostname)) return false;
      return /\/api\//.test(u.pathname) || /\/graphql\b/.test(u.pathname);
    } catch { return false; }
  }

  // 头像 URL 会以字段形式出现在用户对象里，先剔除避免头像入库
  function stripProfilePicFields(obj, depth = 0) {
    if (!obj || typeof obj !== 'object' || depth > 12) return obj;
    if (Array.isArray(obj)) { obj.forEach(o => stripProfilePicFields(o, depth + 1)); return obj; }
    for (const k of Object.keys(obj)) {
      if (/^profile_pic_url/.test(k)) delete obj[k];
      else if (typeof obj[k] === 'object' && obj[k]) stripProfilePicFields(obj[k], depth + 1);
    }
    return obj;
  }

  // 归属用户名：唯一 user.username / owner.username → 该用户；响应里完全无
  // 用户名（纯 owner.id 的主页内容响应）→ 回退当前浏览的主页；含多个用户名
  // （推荐流/时间线混排）→ 放弃采集。多用户回退会把别人的帖子错存进当前
  // 浏览的账号（2026-09-06 实测 zhizhibooty/cindy 目录混入他人媒体，已收紧）
  function jsonAttributionUsername(json) {
    const found = new Set();
    (function walk(obj, depth) {
      if (!obj || typeof obj !== 'object' || depth > 10 || found.size > 3) return;
      if (Array.isArray(obj)) { for (const o of obj) walk(o, depth + 1); return; }
      const u = (obj.user && obj.user.username) || (obj.owner && obj.owner.username);
      if (typeof u === 'string' && /^[A-Za-z0-9._]{1,30}$/.test(u)) found.add(u);
      for (const k in obj) {
        if (Object.prototype.hasOwnProperty.call(obj, k)) walk(obj[k], depth + 1);
      }
    })(json, 0);
    if (found.size === 1) return [...found][0];
    if (found.size === 0) return profileFromPath();
    return null;
  }

  function harvestJsonMedia(jsonText) {
    if (!JSON_LISTEN_ENABLED()) return 0;
    let json;
    try { json = JSON.parse(jsonText); } catch { return 0; }
    const username = jsonAttributionUsername(json);
    if (!username) return 0;
    stripProfilePicFields(json);
    const col = createMediaCollector(14, { includeDisplayUrl: true });
    col.searchObj(json, 0);
    if (!col.images.length && !col.videos.length) return 0;
    if (!pendingByUser.has(username)) pendingByUser.set(username, new Map());
    const pending = pendingByUser.get(username);
    let added = 0;
    for (const imgUrl of col.images) {
      const key = fileKey(imgUrl);
      if (!key || seenThisSession.has(key) || pending.has(key)) continue;
      const vpfx = mediaIdPrefix(imgUrl);
      if (vpfx && videoPrefixes.has(vpfx)) continue;
      seenThisSession.add(key);
      pending.set(key, { key, url: imgUrl, alt: fullResCandidates(imgUrl), type: 'image', post: col.postByUrl.get(imgUrl) || undefined });
      added++;
    }
    for (const vid of col.videos) {
      const key = fileKey(vid.url);
      if (!key || seenThisSession.has(key) || pending.has(key)) continue;
      seenThisSession.add(key);
      pending.set(key, { key, url: vid.url, alt: [], type: 'video', poster: vid.poster, post: col.postByUrl.get(vid.url) || undefined });
      added++;
    }
    if (added > 0) {
      pendingAddedNotify += added;
      renderBadge();
    }
    return added;
  }

  function extractDirectVideoUrls(videoEl) {
    const media = extractMediaFromFiber(videoEl);
    return { urls: media.videos.map(v => v.url), postByUrl: media.postByUrl };
  }

  // ─── 网页端 UI：多图卡片横向并排预览（免去翻页点击）──────────────────────
  function renderCarouselPreview(container, carouselItems) {
    if (!CAROUSEL_PREVIEW_ENABLED() || !carouselItems || carouselItems.length <= 1) return;
    if (container.querySelector('.bf-carousel-preview')) return;

    // 挂载在帖子操作栏（点赞/评论 section）上方，或容器内合适位置
    const target = container.querySelector('section') || container;
    const bar = document.createElement('div');
    bar.className = 'bf-carousel-preview';
    bar.style.cssText = [
      'display: grid',
      `grid-template-columns: repeat(${Math.min(carouselItems.length, 4)}, minmax(0, 1fr))`,
      'gap: 6px',
      'padding: 8px 12px 4px',
      'box-sizing: border-box',
      'width: 100%',
      'user-select: none',
    ].join(';');

    const maxDisplay = 4;
    const showCount = Math.min(carouselItems.length, maxDisplay);
    const hasMore = carouselItems.length > maxDisplay;

    for (let i = 0; i < showCount; i++) {
      const item = carouselItems[i];
      const isLast = (i === maxDisplay - 1) && hasMore;
      const card = document.createElement('div');
      card.style.cssText = [
        'position: relative',
        'aspect-ratio: 1 / 1',
        'border-radius: 8px',
        'overflow: hidden',
        'background: rgba(128,128,128,.15)',
        'cursor: pointer',
        'border: 1px solid rgba(255,255,255,.14)',
        'transition: transform .15s ease, border-color .15s ease',
      ].join(';');

      card.onmouseenter = () => { card.style.transform = 'scale(1.03)'; card.style.borderColor = 'rgba(255,255,255,.5)'; };
      card.onmouseleave = () => { card.style.transform = 'scale(1)'; card.style.borderColor = 'rgba(255,255,255,.14)'; };

      const img = document.createElement('img');
      img.src = item.thumbUrl || item.poster || item.url;
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
      img.loading = 'lazy';
      card.appendChild(img);

      if (item.type === 'video') {
        const vidBadge = document.createElement('div');
        vidBadge.style.cssText = 'position:absolute;top:4px;right:4px;background:rgba(0,0,0,.68);border-radius:4px;padding:2px 5px;font-size:10px;color:#fff;line-height:1.2;font-family:sans-serif;';
        vidBadge.textContent = '▶ 视频';
        card.appendChild(vidBadge);
      }

      if (isLast) {
        const moreOverlay = document.createElement('div');
        moreOverlay.style.cssText = [
          'position: absolute', 'inset: 0',
          'background: rgba(0,0,0,.62)',
          'color: #fff',
          'display: flex', 'align-items: center', 'justify-content: center',
          'font-size: 14px', 'font-weight: bold', 'font-family: sans-serif',
          'backdrop-filter: blur(2px)',
        ].join(';');
        moreOverlay.textContent = `+${carouselItems.length - 3}`;
        card.appendChild(moreOverlay);
      }

      card.title = `第 ${i + 1}/${carouselItems.length} 张（点击新标签页打开高清原图）`;
      card.onclick = (e) => {
        e.stopPropagation();
        window.open(item.url, '_blank');
      };

      bar.appendChild(card);
    }

    if (target === container) {
      container.appendChild(bar);
    } else {
      target.parentNode.insertBefore(bar, target);
    }
  }

  function harvestFiberMedia(container, pending, username) {
    let added = 0;
    const media = extractMediaFromFiber(container);
    if (!media) return 0;

    // 1. 批量入库图片（多图及单图最高清直链）
    if (Array.isArray(media.images)) {
      for (const imgUrl of media.images) {
        const key = fileKey(imgUrl);
        if (!key || seenThisSession.has(key) || pending.has(key)) continue;
        const vpfx = mediaIdPrefix(imgUrl);
        if (vpfx && videoPrefixes.has(vpfx)) continue;
        seenThisSession.add(key);
        pending.set(key, { key, url: imgUrl, alt: fullResCandidates(imgUrl), type: 'image', post: media.postByUrl.get(imgUrl) || undefined });
        added++;
      }
    }

    // 2. 批量入库视频
    if (Array.isArray(media.videos)) {
      for (const vid of media.videos) {
        const key = fileKey(vid.url);
        if (!key || seenThisSession.has(key) || pending.has(key)) continue;
        seenThisSession.add(key);
        pending.set(key, { key, url: vid.url, alt: [], type: 'video', poster: vid.poster, post: media.postByUrl.get(vid.url) || undefined });
        added++;
      }
    }

    // 3. 挂载多图横向并排预览栏
    if (Array.isArray(media.carouselItems) && media.carouselItems.length > 1) {
      renderCarouselPreview(container, media.carouselItems);
    }

    return added;
  }

  // DOM 兜底路径的帖子归属，三级提取：
  //   1) 自元素起在所在容器（文章卡片/浮层/网格单元）内找最近的 /p|/reel 帖子链接——
  //      覆盖手机版网格「<a> 直接包裹图片、无 article 容器」的结构；
  //   2) 无容器（手机全屏看帖/Reel）时，页面 URL 直指帖子即整页归属；
  //   3) 找不到则放弃，交由「未归类」兜底。DOM 拿不到发帖时间，ts/caption 留空，
  //      服务端归并时若 Fiber 路径已补全会保留已有的值。
  function postFromContainer(el) {
    try {
      const boundary = el.closest && el.closest('article, div[role="dialog"], li');
      let cur = el;
      for (let i = 0; i < 8 && cur; i++) {
        let a = cur.tagName === 'A' ? cur : null;
        if (!a && cur.querySelector) a = cur.querySelector('a[href*="/p/"], a[href*="/reel/"]');
        const m = a && (a.getAttribute('href') || '').match(/\/(?:p|reel)\/([A-Za-z0-9_-]+)/);
        if (m) return { id: m[1], ts: null, caption: null };
        if (boundary && cur === boundary) break; // 不越出所属卡片，防止错认别的帖子的链接
        cur = cur.parentElement;
      }
      const isDialog = boundary && boundary.getAttribute && boundary.getAttribute('role') === 'dialog';
      if (!boundary || isDialog) {
        const mu = location.pathname.match(/\/(?:p|reel|reels)\/([A-Za-z0-9_-]+)/);
        if (mu) return { id: mu[1], ts: null, caption: null };
      }
    } catch { }
    return null;
  }

  function harvestVideo(v, pending, username) {
    const poster = posterUrlOf(v);

    // 1. 优先尝试从 React 内部状态提取官方 MP4 高清直链（秒存完整原档）
    const direct = extractDirectVideoUrls(v);
    const domPost = postFromContainer(v);
    if (direct.urls.length > 0) {
      let directAdded = 0;
      for (const dUrl of direct.urls) {
        const key = fileKey(dUrl);
        if (!key || seenThisSession.has(key) || pending.has(key)) continue;
        seenThisSession.add(key);
        pending.set(key, { key, url: dUrl, alt: [], type: 'video', poster, post: direct.postByUrl.get(dUrl) || domPost || undefined });
        directAdded++;
      }
      if (directAdded > 0) {
        v.dataset.bfHarvested = '1';
        return directAdded;
      }
    }

    // 2. 尝试从 <video> 标签读取 src 直链
    const src = v.currentSrc || v.src || (v.querySelector('source') && v.querySelector('source').src);
    if (!src) return 0;

    // 3. 流式播放源（blob:）若无直接 MP4，转后台中继与录制兜底队列
    if (src.startsWith('blob:')) {
      if (v.dataset.bfHarvested) return 0;
      v.dataset.bfHarvested = '1';
      blobQueue.push({ username, videoEl: v, post: domPost });
      return 0;
    }
    if (!/^https:/.test(src)) return 0;
    try { if (!IG_CDN.test(new URL(src).hostname)) return 0; } catch { return 0; }
    const key = fileKey(src);
    if (!key || seenThisSession.has(key) || pending.has(key)) return 0;
    seenThisSession.add(key);
    pending.set(key, { key, url: src, alt: [], type: 'video', poster, post: domPost || undefined });
    return 1;
  }

  function scan() {
    let added = 0;

    // 1) 个人主页：整页媒体都归属当前用户
    const username = profileFromPath();
    if (username !== deepScan.username) deepScanReset(); // SPA 换页/换账号时重判深采状态
    if (username) {
      if (!pendingByUser.has(username)) pendingByUser.set(username, new Map());
      const pending = pendingByUser.get(username);
      document.querySelectorAll('img[srcset], img[src]').forEach(img => { added += harvestImg(img, pending); });
      document.querySelectorAll('video').forEach(v => { added += harvestVideo(v, pending, username); });
    }

    // 2) 时间线等任何页面的帖子卡片：按卡片头部作者链接归属
    document.querySelectorAll('article').forEach(article => {
      const owner = usernameFromContainer(article);
      if (!owner) return;
      if (!pendingByUser.has(owner)) pendingByUser.set(owner, new Map());
      const pending = pendingByUser.get(owner);
      // 先通过 React Fiber 秒级全量提取（含多图所有图片/视频 + 挂载横向预览）
      added += harvestFiberMedia(article, pending, owner);
      // DOM 兜底扫描
      article.querySelectorAll('img[srcset], img[src]').forEach(img => { added += harvestImg(img, pending); });
      article.querySelectorAll('video').forEach(v => { added += harvestVideo(v, pending, owner); });
    });

    // 3) 从时间线点开的帖子浮层（URL 无用户名）：按浮层头部作者链接归属。
    //    卡片先于浮层处理，浮层内嵌的推荐帖子已被卡片归属，不会错记到浮层作者名下。
    document.querySelectorAll('div[role="dialog"]').forEach(dialog => {
      const owner = usernameFromContainer(dialog);
      if (!owner) return;
      if (!pendingByUser.has(owner)) pendingByUser.set(owner, new Map());
      const pending = pendingByUser.get(owner);
      added += harvestFiberMedia(dialog, pending, owner);
      dialog.querySelectorAll('img[srcset], img[src]').forEach(img => { added += harvestImg(img, pending); });
      dialog.querySelectorAll('video').forEach(v => { added += harvestVideo(v, pending, owner); });
    });

    const totalPending = [...pendingByUser.values()].reduce((n, m) => n + m.size, 0);
    if (added > 0) pendingAddedNotify += added;
    renderBadge(username);
  }

  // ─── 上传 ────────────────────────────────────────────────────────────────
  function flush() {
    for (const [username, pending] of pendingByUser) {
      if (!pending.size || sendingUsers.has(username)) continue;
      // 去重在服务器按文件名执行（已入库的回传会被跳过并补登帖子归属），
      // 浏览器不再维护同步名单：任何设备/会话刷到旧内容都能自动补全归属
      const items = [];
      for (const [key, item] of pending) {
        if ((failedCount.get(key) || 0) < 3) items.push(item);
        if (items.length >= BATCH_MAX) break;
      }
      if (!items.length) continue;

      sendingUsers.add(username);
      inFlightByUser.set(username, items.length);
      renderBadge(username);

      GM_xmlhttpRequest({
        method: 'POST',
        url: GALLERY() + '/api/instagram/harvest',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({ username, items }),
        timeout: 60000,
        onload: res => {
          sendingUsers.delete(username);
          inFlightByUser.delete(username);
          let data = {};
          try { data = JSON.parse(res.responseText); } catch { }
          if (res.status === 200 && data.success) {
            // 服务端逐条下载，failedUrls 是本轮下载失败的媒体地址；
            // 这些条目留在 pending 里等下一轮重试（failedCount 封顶 3 次后放弃）
            const failedSet = new Set(Array.isArray(data.failedUrls) ? data.failedUrls : []);
            items.forEach(it => {
              if (failedSet.has(it.url)) {
                failedCount.set(it.key, (failedCount.get(it.key) || 0) + 1);
                return;
              }
              pending.delete(it.key);
              failedCount.delete(it.key);
              if (it.type === 'video') { registerVideoPrefix(it.url); registerVideoPrefix(it.poster); }
            });
            const d = Number(data.downloaded) || 0;
            const s = Number(data.skipped) || 0;
            const f = Number(data.failed) || 0;
            sessionStats.downloaded += d;
            sessionStats.skipped += s;
            deepScanOnFlush(username, d, s);

            if (d > 0 || f > 0) {
              flashBadge(`@${username} 新存 ${d}` + (s ? ` · 跳过已存 ${s}` : '') + (f ? ` · 失败 ${f}` : ''));
            } else if (s > 0) {
              flashBadgeQuiet(`@${username} 均已在库（跳过已存 ${s}）`);
            }
          } else if (res.status === 401) {
            items.forEach(it => failedCount.set(it.key, 3)); // 未登录：本会话不再重试
            deepScanStop('请先登录画廊');
            flashBadge('请先在浏览器登录画廊，再刷新 Instagram');
          } else {
            items.forEach(it => failedCount.set(it.key, (failedCount.get(it.key) || 0) + 1));
            flashBadge(`画廊返回 ${res.status}：${data.error || '未知错误'}`);
          }
          renderBadge(username);
        },
        onerror: () => {
          sendingUsers.delete(username);
          inFlightByUser.delete(username);
          items.forEach(it => failedCount.set(it.key, (failedCount.get(it.key) || 0) + 1));
          flashBadge('画廊未连接（' + GALLERY() + '）');
          renderBadge(username);
        },
        ontimeout: () => {
          sendingUsers.delete(username);
          inFlightByUser.delete(username);
          items.forEach(it => failedCount.set(it.key, (failedCount.get(it.key) || 0) + 1));
          flashBadge('画廊响应超时');
          renderBadge(username);
        },
      });
    }
  }

  // ─── 流式视频中继 / 实时录制 ─────────────────────────────────────────────
  // blob: 播放源先尝试浏览器直读（部分视频是整段 Blob，可命中缓存零请求）；
  // 若是 MSE 分段流（不可读），退级为 MediaRecorder 实时录制——播多久录多久，
  // 播完（或切走 30 秒后）自动入库为 webm，画质等同播放画面。
  let blobBusy = false;

  function uploadVideoBlob(username, blob, onDone, opts) {
    const o = opts || {};
    const reader = new FileReader();
    reader.onerror = () => onDone('🎬 视频读取失败');
    reader.onload = () => {
      GM_xmlhttpRequest({
        method: 'POST',
        url: GALLERY() + '/api/instagram/harvest-blob',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({ username, data: reader.result, posterUrl: o.posterUrl || undefined, srcUrl: o.srcUrl || undefined, post: o.post || undefined, debug: o.debug || undefined }),
        timeout: 180000,
        onload: res => {
          let d = {}; try { d = JSON.parse(res.responseText); } catch { }
          if (res.status === 200 && d.success) {
            registerVideoPrefix(o.srcUrl || o.posterUrl);
            registerVideoPrefix(o.posterUrl);
            const pend = pendingByUser.get(username);
            const pfx = mediaIdPrefix(o.srcUrl || o.posterUrl);
            if (pend && pfx) for (const k of [...pend.keys()]) {
              if (mediaIdPrefix(k) === pfx) pend.delete(k); // 封面图不再上传
            }
            if (d.downloaded) {
              sessionStats.downloaded += 1;
              onDone(`${o.okPrefix || '🎬 视频已存'} @${username}（${d.sizeMB} MB）`);
            } else {
              sessionStats.skipped += 1;
              onDone('🎬 视频内容已存在，跳过');
            }
            renderBadge(username);
          } else if (res.status === 401) onDone('请先登录画廊，视频才能入库');
          else onDone(`🎬 视频入库失败 ${res.status}：${d.error || '未知错误'}`);
        },
        onerror: () => onDone('画廊未连接，视频未入库'),
        ontimeout: () => onDone('🎬 视频传输超时'),
      });
    };
    reader.readAsDataURL(blob);
  }

  // ─── 视频分片旁听（零请求拼装完整文件的前提）──────────────────────────
  // 播放器自己发的视频分片请求，旁听其响应并按 URL 分组记录字节区间。
  // 不产生任何新请求；若分片覆盖全文件即可零请求拼装出完整 mp4。
  const segGroups = new Map(); // origin+pathname → {url, chunks, total, lastSeen, ct}
  const VIDEO_HOST = /cdninstagram\.com|fbcdn\.net/i;

  function noteSegResponse(urlStr, status, getHeader, body) {
    try {
      const u = new URL(urlStr, location.href);
      if (!VIDEO_HOST.test(u.hostname) || (status !== 200 && status !== 206)) return;
      const ct = getHeader('content-type') || '';
      if (!ct.startsWith('video/') && !ct.includes('octet-stream')) return;
      const key = u.origin + u.pathname;
      let g = segGroups.get(key);
      if (!g) {
        if (segGroups.size > 40) { // 防长会话无限增长
          let oldest = null;
          for (const [k, v] of segGroups) if (!oldest || v.lastSeen < oldest[1].lastSeen) oldest = [k, v];
          if (oldest) segGroups.delete(oldest[0]);
        }
        g = { url: u.origin + u.pathname + u.search, chunks: new Map(), total: 0, lastSeen: 0, ct };
        segGroups.set(key, g);
      }
      g.lastSeen = Date.now();
      if (!body || !body.byteLength) return;
      const cr = getHeader('content-range');
      let start = 0, end = body.byteLength - 1, total = body.byteLength;
      const m = cr && cr.match(/bytes\s+(\d+)-(\d+)\/(\d+|\*)/);
      if (m) { start = +m[1]; end = +m[2]; total = m[3] === '*' ? 0 : +m[3]; }
      else { const cl = getHeader('content-length'); if (cl) total = +cl; }
      if (total > g.total) g.total = total;
      g.chunks.set(start, { end, data: body });
    } catch { }
  }

  function hookNetwork() {
    const uw = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    try {
      if (uw.fetch && !uw.__bfFetchHooked) {
        uw.__bfFetchHooked = true;
        const origFetch = uw.fetch;
        uw.fetch = function (...args) {
          const result = origFetch.apply(this, args);
          try {
            const raw = args[0];
            const u = typeof raw === 'string' ? raw : (raw && raw.url) || '';
            if (VIDEO_HOST.test(u)) {
              result.then(res => {
                try {
                  const ct = res.headers.get('content-type') || '';
                  if (!ct.startsWith('video/') && !ct.includes('octet-stream')) return;
                  res.clone().arrayBuffer().then(buf =>
                    noteSegResponse(res.url || u, res.status, n => res.headers.get(n), buf)
                  ).catch(() => { });
                } catch { }
              }).catch(() => { });
            }
            if (isInstagramApiJsonUrl(u)) {
              result.then(res => {
                try {
                  const ct = res.headers.get('content-type') || '';
                  if (!ct.includes('json')) return;
                  res.clone().text().then(t => { harvestJsonMedia(t); }).catch(() => { });
                } catch { }
              }).catch(() => { });
            }
          } catch { }
          return result;
        };
      }
    } catch { }
    try {
      const xp = uw.XMLHttpRequest && uw.XMLHttpRequest.prototype;
      if (xp && !xp.__bfXhrHooked) {
        xp.__bfXhrHooked = true;
        const origOpen = xp.open, origSend = xp.send;
        xp.open = function (method, url) { this.__bfUrl = url; return origOpen.apply(this, arguments); };
        xp.send = function () {
          const xhr = this;
          xhr.addEventListener('load', () => {
            try {
              const u = xhr.__bfUrl || '';
              if (VIDEO_HOST.test(u) && xhr.responseType === 'arraybuffer') {
                const ct = xhr.getResponseHeader('content-type') || '';
                if (ct.startsWith('video/') || ct.includes('octet-stream')) {
                  noteSegResponse(new URL(u, location.href).href, xhr.status, n => xhr.getResponseHeader(n), xhr.response);
                }
              }
              if (isInstagramApiJsonUrl(u)) {
                const ct = xhr.getResponseHeader('content-type') || '';
                if (ct.includes('json')) {
                  let text = null;
                  if (xhr.responseType === 'json') { try { text = JSON.stringify(xhr.response); } catch { } }
                  else if (xhr.responseType === '' || xhr.responseType === 'text') text = xhr.responseText;
                  if (text) harvestJsonMedia(text);
                }
              }
            } catch { }
          });
          return origSend.apply(this, arguments);
        };
      }
    } catch { }
  }

  function assembleSegGroup(g) {
    try {
      if (!g.total || !g.chunks.size) return null;
      const starts = [...g.chunks.keys()].sort((a, b) => a - b);
      let cursor = 0;
      const parts = [];
      for (const s of starts) {
        const c = g.chunks.get(s);
        if (s > cursor) return null; // 有空洞，未缓冲全
        if (c.end + 1 > cursor) {
          parts.push(c.data.slice(cursor - s));
          cursor = c.end + 1;
        }
      }
      if (cursor < g.total) return null; // 未覆盖全文件
      const out = new Uint8Array(cursor);
      let off = 0;
      for (const p of parts) { out.set(new Uint8Array(p), off); off += p.byteLength; }
      return out;
    } catch { return null; }
  }

  function bestSegGroup() {
    const now = Date.now();
    let best = null;
    for (const g of segGroups.values()) {
      if (now - g.lastSeen > 120000) continue; // 只看最近 2 分钟的分片
      if (!best || g.lastSeen > best.lastSeen) best = g;
    }
    return best;
  }

  function tapStats() {
    const now = Date.now();
    let groups = 0, bytes = 0;
    for (const g of segGroups.values()) {
      if (now - g.lastSeen > 120000) continue;
      groups++;
      for (const c of g.chunks.values()) bytes += c.data.byteLength;
    }
    return { groups, bytes };
  }

  // MSE 分片拼装优先；拼不全则用记录到的 URL 做一次缓存优先的完整 GET；
  // 仍失败才退级实时录制（onFail）。
  function trySegFullCapture(username, onFail, posterUrl, post) {
    const debug = tapStats();
    const g = bestSegGroup();
    if (!g) { onFail(); return; }
    const assembled = assembleSegGroup(g);
    if (assembled && assembled.byteLength > 65536) {
      uploadVideoBlob(username, new Blob([assembled], { type: g.ct || 'video/mp4' }),
        msg => flashBadge(msg), { okPrefix: '🎬 分片拼装完整视频已存', debug, posterUrl, srcUrl: g.url, post });
      return;
    }
    const pageFetch = (typeof unsafeWindow !== 'undefined' && unsafeWindow.fetch)
      ? unsafeWindow.fetch.bind(unsafeWindow) : window.fetch.bind(window);
    pageFetch(g.url).then(r => r.blob()).then(b => {
      if (b && b.size > 65536) uploadVideoBlob(username, b, msg => flashBadge(msg),
        { okPrefix: '🎬 完整视频已存（缓存补全）', debug, posterUrl, srcUrl: g.url, post });
      else onFail();
    }).catch(onFail);
  }

  // ─── 实际链接捕获（PerformanceObserver）────────────────────────────────
  // 播放器获取视频的每一个网络请求都会进 Performance 资源时间线（支持缓冲
  // 回放），从这里拿"实际链接"，再做一次完整 GET 下载原档。
  // VIDEO_HOST 复用分片旁听区块中的声明。
  const actualLinks = new Map(); // url → {size, lastSeen}

  function isVideoEntryUrl(urlStr) {
    try {
      const u = new URL(urlStr, location.href);
      if (!VIDEO_HOST.test(u.hostname)) return false;
      return /\.(mp4|webm|m4s)(\?|$)/i.test(u.pathname) || /\/o1\//i.test(u.pathname) ||
        /t50\.2886/i.test(u.pathname) || /^video\./i.test(u.hostname);
    } catch { return false; }
  }

  function noteActualLink(urlStr, size) {
    if (!isVideoEntryUrl(urlStr)) return;
    const prev = actualLinks.get(urlStr);
    actualLinks.set(urlStr, { size: Math.max(prev ? prev.size : 0, size || 0), lastSeen: Date.now() });
    if (actualLinks.size > 60) {
      let oldest = null;
      for (const [k, v] of actualLinks) if (!oldest || v.lastSeen < oldest[1].lastSeen) oldest = [k, v];
      if (oldest) actualLinks.delete(oldest[0]);
    }
  }

  function initPerfObserver() {
    try {
      const po = new PerformanceObserver(list => {
        for (const e of list.getEntries()) noteActualLink(e.name, e.decodedBodySize || e.transferSize || 0);
      });
      po.observe({ type: 'resource', buffered: true });
    } catch { }
  }

  function actualLinkCandidates() {
    const now = Date.now();
    const cands = [];
    for (const [url, v] of actualLinks) {
      if (now - v.lastSeen > 180000) continue; // 最近 3 分钟
      cands.push({ url, size: v.size, lastSeen: v.lastSeen });
    }
    cands.sort((a, b) => b.size - a.size || b.lastSeen - a.lastSeen);
    return cands;
  }

  // 按体积从大到小尝试最多 3 个实际链接，完整 GET 后校验视频魔数再入库
  function tryActualLinkCapture(username, onFail, posterUrl, post) {
    if (!FULL_DL_ENABLED()) { onFail(); return; }
    const cands = actualLinkCandidates();
    if (!cands.length) { onFail(); return; }
    const pageFetch = (typeof unsafeWindow !== 'undefined' && unsafeWindow.fetch)
      ? unsafeWindow.fetch.bind(unsafeWindow) : window.fetch.bind(window);
    let i = 0;
    const tryNext = () => {
      if (i >= cands.length || i >= 3) { onFail(); return; }
      const cand = cands[i++];
      pageFetch(cand.url).then(r => r.arrayBuffer()).then(buf => {
        const head = new Uint8Array(buf.slice(0, 12));
        const isMp4 = buf.byteLength > 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70; // ftyp
        const isWebm = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3; // EBML
        if (!(isMp4 || isWebm) || buf.byteLength < 300 * 1024) { tryNext(); return; }
        uploadVideoBlob(username, new Blob([buf], { type: isMp4 ? 'video/mp4' : 'video/webm' }),
          msg => flashBadge(msg),
          { okPrefix: '🎬 实际链接完整下载已存', debug: { links: cands.length, tried: i, bytes: buf.byteLength }, posterUrl, srcUrl: cand.url, post });
      }).catch(tryNext);
    };
    tryNext();
  }

  let activeRec = null; // 单录制槽：新录制抢占旧录制
  function startRecording(username, videoEl, post) {
    if (videoEl.dataset.bfRecording || videoEl.ended) return;
    videoEl.dataset.bfRecording = '1';
    const recPost = post || postFromContainer(videoEl);
    try {
      const stream = videoEl.captureStream
        ? videoEl.captureStream()
        : (videoEl.mozCaptureStream ? videoEl.mozCaptureStream() : null);
      const mimes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
      const mime = (typeof MediaRecorder !== 'undefined' && stream)
        ? mimes.find(m => MediaRecorder.isTypeSupported(m)) : null;
      if (!stream || !mime) { flashBadge('🎬 当前浏览器不支持录制流式视频'); return; }
      if (activeRec) { try { activeRec.rec.stop(); } catch { } }

      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8000000 });
      const chunks = [];
      let stopped = false;
      let pauseTimer = null;
      const stopOnce = () => {
        if (stopped) return;
        stopped = true;
        clearTimeout(maxTimer);
        clearTimeout(pauseTimer);
        try { if (rec.state !== 'inactive') rec.stop(); } catch { }
      };
      const maxTimer = setTimeout(stopOnce, 5 * 60 * 1000); // 单条上限 5 分钟

      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        activeRec = null;
        const blob = new Blob(chunks, { type: 'video/webm' });
        if (blob.size < 65536) { flashBadge('🎬 录制内容过短，未入库'); return; }
        flashBadge('🎬 录制完成，视频入库中...');
        uploadVideoBlob(username, blob, msg => flashBadge(msg), { okPrefix: '🎬 录制视频已存', posterUrl: posterUrlOf(videoEl), post: recPost });
      };
      videoEl.addEventListener('ended', stopOnce, { once: true });
      // 暂停（含缓冲）超过 30 秒视为看完，落库已录部分
      videoEl.addEventListener('pause', () => { pauseTimer = setTimeout(stopOnce, 30000); });
      videoEl.addEventListener('play', () => clearTimeout(pauseTimer));

      rec.start(2000);
      activeRec = { rec };
      flashBadge(`🎬 流式视频开始实时录制 @${username}（播完自动入库）`);
    } catch (err) {
      flashBadge('🎬 录制启动失败：' + err.message);
    }
  }

  function processBlobQueue() {
    if (blobBusy || !blobQueue.length) return;
    blobBusy = true;
    const { username, videoEl, post } = blobQueue.shift();
    const finish = (msg) => { flashBadge(msg); blobBusy = false; };
    const src = videoEl.currentSrc || videoEl.src;
    if (!username || !src || !src.startsWith('blob:')) { blobBusy = false; return; }
    const posterUrl = posterUrlOf(videoEl);
    const pageFetch = (typeof unsafeWindow !== 'undefined' && unsafeWindow.fetch)
      ? unsafeWindow.fetch.bind(unsafeWindow) : window.fetch.bind(window);
    pageFetch(src).then(r => r.blob()).then(blob => {
      if (!blob || blob.size < 65536) {
        blobBusy = false;
        trySegFullCapture(username, () => tryActualLinkCapture(username, () => startRecording(username, videoEl, post), posterUrl, post), posterUrl, post);
        return;
      }
      if (blob.size > 150 * 1024 * 1024) { finish('🎬 视频超过 150MB，已跳过'); return; }
      uploadVideoBlob(username, blob, msg => finish(msg), { posterUrl, post });
    }).catch(() => {
      blobBusy = false;
      trySegFullCapture(username, () => tryActualLinkCapture(username, () => startRecording(username, videoEl, post), posterUrl, post), posterUrl, post);
    });
  }

  // ─── 增量深采（自动翻页状态机）──────────────────────────────────────────
  // waiting（等首屏回传结果）→ scanning（自动翻页）→ stopped。
  // 起翻条件：首屏上传完毕且有任意新内容；停止条件：某批回传整体零新 /
  // 翻满最大页数 / 连续无新内容（到底）/ 首屏回传超时。
  const deepScan = {
    state: 'idle',   // idle(非主页) | waiting | scanning | stopped
    username: null,
    pages: 0,
    lastHeight: 0,
    stall: 0,
    since: 0,
    scroller: null,  // 已定位到的实际滚动容器（IG 某些版本内容不在 window 滚动）
  };

  // 找真正能滚动的容器：优先 document 滚动面；不行则找视口内最大的可滚动后代
  function deepScanScroller() {
    const se = document.scrollingElement || document.documentElement;
    if (se && se.scrollHeight > se.clientHeight + 40) return se;
    let best = null;
    let bestH = 0;
    try {
      document.querySelectorAll('div, main, section').forEach(el => {
        if (el.clientHeight < 300) return;
        const oy = getComputedStyle(el).overflowY;
        if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 40 && el.clientHeight > bestH) {
          best = el;
          bestH = el.clientHeight;
        }
      });
    } catch { }
    return best || se;
  }

  function deepScanReset() {
    const username = profileFromPath();
    deepScan.username = username;
    deepScan.state = (username && DEEP_SCAN_ENABLED()) ? 'waiting' : 'idle';
    deepScan.pages = 0;
    deepScan.lastHeight = 0;
    deepScan.stall = 0;
    deepScan.since = Date.now();
  }

  function deepScanStop(reason) {
    if (deepScan.state === 'stopped' || deepScan.state === 'idle') return;
    deepScan.state = 'stopped';
    if (reason) flashBadge(`增量深采停止：${reason}`);
  }

  // flush 回传结果驱动状态迁移（仅处理当前深采账号的批次）。
  // 启动：首屏回传完毕且有任意新内容——有新帖说明账号在更新，首屏之外可能
  // 还有没被时间线带到的新帖；整批零新（含纯已采集）不翻。
  // 停止：某一批回传整体零新 = 已越过新内容边界（时间线采集/置顶旧帖
  // 不会再卡死深采）；页数上限 / 到底 / 超时照旧。
  function deepScanOnFlush(username, downloaded, skipped) {
    if (username !== deepScan.username) return;
    if (deepScan.state === 'waiting') {
      const pending = pendingByUser.get(username);
      if (pending && pending.size > 0) return; // 首屏还没回传完，继续等
      if (downloaded > 0) {
        deepScan.state = 'scanning';
        deepScan.since = Date.now();
        flashBadge('增量深采开始：首屏有新内容，自动往下翻页');
      } else {
        deepScanStop('首屏无新内容');
      }
    } else if (deepScan.state === 'scanning') {
      if (downloaded === 0 && skipped > 0) deepScanStop('本批已全部采集过');
    }
  }

  function deepScanTick() {
    if (deepScan.state === 'waiting') {
      // 迟迟拿不到首屏回传结果（网络慢/未登录画廊）→ 放弃本次深采
      if (Date.now() - deepScan.since > 45000) deepScanStop('首屏回传超时');
      return;
    }
    if (deepScan.state !== 'scanning') return;
    // 后台标签不渲染，IG 的滚动分页不会触发，滚了也白滚；等标签页可见再继续
    if (document.visibilityState !== 'visible') return;
    // 翻页途中 SPA 跳走/换账号 → 按新主页重新判定
    if (profileFromPath() !== deepScan.username) { deepScanReset(); return; }
    const sc = deepScanScroller();
    if (!sc) return;
    const atBottom = sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 60;
    if (atBottom) {
      // 已在底部：高度不再增长说明 IG 没有更多内容了
      if (deepScan.lastHeight && sc.scrollHeight <= deepScan.lastHeight) {
        deepScan.stall++;
        if (deepScan.stall >= 4) { deepScanStop('已到主页底部'); return; }
      } else {
        deepScan.stall = 0;
      }
      deepScan.lastHeight = sc.scrollHeight;
    }
    // 每拍平滑下滚约一屏：可见、类人，且无论 window 还是内部容器都触发分页
    sc.scrollBy({ top: Math.max(300, Math.round(sc.clientHeight * 0.85)), behavior: 'smooth' });
    deepScan.pages++;
    renderBadge();
    const max = deepScanMaxPages();
    if (max > 0 && deepScan.pages >= max) deepScanStop(`已达最大翻页数 ${max}`);
  }

  // ─── 状态徽章 ────────────────────────────────────────────────────────────
  const badge = document.createElement('div');
  badge.style.cssText = [
    'position:fixed', 'bottom:14px', 'left:14px', 'z-index:2147483647',
    'padding:6px 12px', 'border-radius:20px', 'background:rgba(20,20,28,.82)',
    'color:#e8e6f0', 'font-size:12px', 'font-family:system-ui,sans-serif',
    'box-shadow:0 2px 10px rgba(0,0,0,.35)', 'cursor:default', 'user-select:none',
    'backdrop-filter:blur(6px)', 'transition:opacity .4s',
  ].join(';');
  document.documentElement.appendChild(badge);

  // 触屏设备上徽章会挡住 Instagram 底部导航：显示 5 秒后自动淡出（含指针事件），
  // 有新动态（文本变化）时自动浮现；桌面设备保持常驻。
  const isTouchDevice = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
  let badgeHideTimer = null;
  function showBadge(text) {
    badge.textContent = text;
    badge.style.opacity = '1';
    badge.style.pointerEvents = 'auto';
    if (badgeHideTimer) clearTimeout(badgeHideTimer);
    if (isTouchDevice) {
      badgeHideTimer = setTimeout(() => {
        badge.style.opacity = '0';
        badge.style.pointerEvents = 'none';
      }, 5000);
    }
  }
  function setBadge(text) {
    if (badge.textContent === text) return; // 内容未变化时不重置自动隐藏计时
    showBadge(text);
  }
  let flashTimer = null;
  let flashPriority = 0; // 1: 弱提示（如纯已有跳过），2: 强提示（新存/报错/录制）

  function flashBadge(text, priority = 2) {
    if (flashTimer && flashPriority > priority) return;
    const statSuffix = sessionStats.downloaded > 0 ? ` · 会话已存 ${sessionStats.downloaded}` : '';
    showBadge('📥 ' + text + statSuffix);
    flashPriority = priority;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => {
      flashTimer = null;
      flashPriority = 0;
      renderBadge();
    }, 4000);
  }

  function flashBadgeQuiet(text) {
    flashBadge(text, 1);
  }

  function renderBadge(usernameOverride) {
    if (flashTimer) return;
    const currentProfile = usernameOverride || profileFromPath();
    const totalPending = [...pendingByUser.values()].reduce((n, m) => n + m.size, 0);
    const totalInFlight = [...inFlightByUser.values()].reduce((n, count) => n + count, 0);

    // 未产生任何操作与数据时的初始待机态
    if (!totalPending && !totalInFlight && sessionStats.downloaded === 0 && sessionStats.skipped === 0) {
      let host = GALLERY();
      try { host = new URL(GALLERY()).host; } catch { }
      setBadge(`📥 待机 → ${host}（刷时间线或进主页自动采集）`);
      return;
    }

    const targetLabel = currentProfile ? `@${currentProfile}` : '时间线';
    const parts = [];

    // 1. 正在入库状态（向用户显式传达正在后台下载传输，消解卡死焦虑）
    if (totalInFlight > 0) {
      parts.push(`正在入库 ${totalInFlight} 项...`);
    }

    // 2. 待同步数量
    if (totalPending > 0) {
      parts.push(`待同步 ${totalPending}`);
    } else if (totalInFlight === 0) {
      parts.push('已全部同步');
    }

    // 3. 本次扫描或接口旁听的新增
    if (pendingAddedNotify > 0) {
      parts.push(`(+${pendingAddedNotify})`);
      pendingAddedNotify = 0;
    }

    // 4. 会话累计成果常驻
    if (sessionStats.downloaded > 0) {
      parts.push(`会话已存 ${sessionStats.downloaded}`);
    } else if (sessionStats.skipped > 0) {
      parts.push(`已核验 ${sessionStats.skipped}`);
    }

    // 5. 增量深采进行态
    if (deepScan.state === 'scanning') {
      const max = deepScanMaxPages();
      parts.push(`深采翻页 ${deepScan.pages}/${max > 0 ? max : '不限'}`);
    } else if (deepScan.state === 'waiting' && currentProfile) {
      parts.push('深采等待首屏结果');
    }

    setBadge(`📥 ${targetLabel} · ${parts.join(' · ')}`);
  }

  function updateBadge(username, pendingCount, added) {
    if (typeof added === 'number' && added > 0) pendingAddedNotify += added;
    renderBadge(username);
  }

  // ─── 定时器 ──────────────────────────────────────────────────────────────
  // 清理 v1.3.3 及之前"浏览器同步名单"的遗留存储（去重已改为服务器按文件名执行）
  try {
    let cleaned = 0;
    for (const k of GM_listValues()) {
      if (String(k).startsWith('bf_sent_')) { GM_deleteValue(k); cleaned++; }
    }
    if (cleaned) console.log(`[bf] 已清理 ${cleaned} 个旧版同步名单键`);
  } catch { }

  hookNetwork();       // 旁听播放器的视频分片请求（用于零请求拼装）
  initPerfObserver();  // 记录播放器的实际视频链接（用于完整 GET 下载）
  deepScanReset();     // 增量深采状态初始化（个人主页进入 waiting）
  setInterval(scan, 1500);
  setInterval(deepScanTick, 2500);
  setInterval(() => { flush(); processBlobQueue(); }, 5000);
  scan();
  } // initInstagramHarvest

  // ─── 抖音采集适配器 ──────────────────────────────────────────────────────
  // 与 Instagram 共用同一脚本、同一画廊地址配置（GM 存储按脚本共享）；
  // 独立适配器：document-start 旁听 /aweme/v1/* 响应取视频直链，回传 /api/douyin/harvest。
  function initDouyinHarvest() {

// 只在抖音网页版生效（本脚本不做画廊页桥；从画廊点开主页或自己浏览均可）
  if (!/(^|\.)douyin\.com$/i.test(location.hostname)) return;

  // ─── 配置 ────────────────────────────────────────────────────────────────
  // 同步目标是画廊服务器：任何设备上刷到的视频都会汇入 ~/Pictures/douyin-scraped/。
  // 把画廊地址填成服务器可访问的地址（公网反代或局域网 IP，与 Instagram 脚本一致）。
  const DEFAULT_GALLERY = 'https://gallery.example.com:8443/';
  const GALLERY = () => (GM_getValue('galleryUrl', DEFAULT_GALLERY) || '').replace(/\/+$/, '');
  GM_registerMenuCommand('设置画廊地址（当前 ' + GALLERY() + '）', () => {
    const v = prompt('填入 blissful-faraday 画廊地址（例如 https://gallery.example.com:8443 或局域网 http://192.168.1.100:3000）：', GALLERY());
    if (v && /^https?:\/\//i.test(v.trim())) {
      GM_setValue('galleryUrl', v.trim().replace(/\/+$/, ''));
      location.reload();
    }
  });

  // 服务端直连抖音 CDN 失败时，用浏览器登录态通过 GM_xmlhttpRequest 拉回视频字节，
  // 再以 base64 中继到画廊 /api/douyin/harvest-blob。选中转默认开启，可手动关闭。
  const BLOB_FALLBACK = () => GM_getValue('blobFallback', true) !== false;
  GM_registerMenuCommand((GM_getValue('blobFallback', true) !== false ? '✅' : '⛔') + ' 切换：服务端下载失败时用浏览器会话中继视频', () => {
    const next = GM_getValue('blobFallback', true) === false;
    GM_setValue('blobFallback', next);
    alert(next ? '已开启：服务端直连失败时会用当前浏览器会话拉取视频并中继到画廊' : '已关闭：服务端直连失败时只重试，不做浏览器中继');
  });

  // 「采集开关」：默认关闭——开启后才开始加载（避免随手刷抖音把不想要的视频自动入库）。
  // 点徽章或脚本菜单可切换，状态存 GM 刷新/重开页面保持。Instagram 分支不受此开关影响。
  const ENABLED_KEY = 'douyinHarvestEnabled';
  let douyinEnabled = GM_getValue(ENABLED_KEY, false) === true;
  // 超过该秒数的视频不采集（默认 1200 = 20 分钟；0=不限）：挡掉长影视解说/直播回放等
  function maxDurationSec() {
    const v = parseInt(GM_getValue('douyinMaxDurationSec', 1200), 10);
    return Number.isFinite(v) && v >= 0 ? v : 1200;
  }
  // 作者屏蔽名单（按账号目录名 unique_id/short_id/uid，逗号分隔存 GM）
  function blockedAuthors() {
    try {
      const arr = JSON.parse(GM_getValue('douyinBlockedAuthors', '[]'));
      return new Set(Array.isArray(arr) ? arr.map(String) : []);
    } catch { return new Set(); }
  }
  function toggleDouyinEnabled() {
    douyinEnabled = !douyinEnabled;
    GM_setValue(ENABLED_KEY, douyinEnabled);
    if (douyinEnabled) {
      scanEmbeddedState();
      flashBadge('▶ 抖音采集已开启：继续浏览/下滑即开始入库');
    } else {
      flashBadge('⏸ 抖音采集已暂停：点徽章或脚本菜单可重新开启');
    }
    renderBadge();
  }
  GM_registerMenuCommand(douyinEnabled ? '⏸ 暂停抖音采集（当前：采集中）' : '▶ 开启抖音采集（当前：已暂停，开启后才开始加载）', () => {
    toggleDouyinEnabled();
    try { location.reload(); } catch { } // 刷新页面：菜单文案/状态同步更新，开启后立即从当前页重新采集
  });
  GM_registerMenuCommand('设置抖音最大视频时长（当前 ' + maxDurationSec() + ' 秒，0=不限）', () => {
    const v = parseInt(prompt('超过多少秒的抖音视频不采集（默认 1200 = 20 分钟；填 0 表示不限时长）：', String(maxDurationSec())), 10);
    if (Number.isFinite(v) && v >= 0) GM_setValue('douyinMaxDurationSec', v);
  });
  GM_registerMenuCommand('屏蔽 / 解除屏蔽抖音作者（当前 ' + ([...blockedAuthors()].join(', ') || '无') + '）', () => {
    const cur = [...blockedAuthors()].join(',');
    const v = prompt('填写要屏蔽的作者目录名（抖音号/uid，逗号分隔；留空=不屏蔽）：', cur);
    if (v === null) return;
    const list = v.split(/[,，\s]+/).map(s => s.trim()).filter(Boolean).slice(0, 500);
    GM_setValue('douyinBlockedAuthors', JSON.stringify(list));
    alert(list.length ? '已屏蔽：' + list.join(', ') : '已清空屏蔽名单');
  });

  // ─── 采集状态 ────────────────────────────────────────────────────────────
  const seenThisSession = new Set();       // aweme_id -> 本会话已处理
  const pendingByUser = new Map();         // username -> Map(awemeId -> item)
  const failedCount = new Map();           // awemeId -> 连续失败次数（3 次后放弃）
  const sendingUsers = new Set();          // 正在回传中的账号：在途期间不重发同一批
  const inFlightByUser = new Map();        // username -> 在途入库中的视频数
  const blobTried = new Set();             // 已尝试过浏览器中继的 awemeId
  const sessionStats = { downloaded: 0, skipped: 0 };
  let pendingAddedNotify = 0;
  const BATCH_MAX = 20;                    // 抖音视频单条较大，每批少一点（服务端上限 60）

  // ─── 账号名与元数据 ──────────────────────────────────────────────────────
  // 画廊账号目录名只允许 [A-Za-z0-9._]{1,30}（与服务端校验一致）：
  // 优先用抖音号 unique_id；空/含中文时退 short_id、uid；再不行清洗+短哈希。
  function safeAccountName(author) {
    if (!author || typeof author !== 'object') return null;
    const cands = [author.unique_id, author.short_id, author.uid];
    for (const raw of cands) {
      if (raw === null || raw === undefined) continue;
      const s = String(raw).trim();
      if (s && s !== '0' && s !== '.' && s !== '..' && /^[A-Za-z0-9._]{1,30}$/.test(s)) return s;
    }
    const raw = String(author.uid || author.unique_id || author.nickname || '').normalize('NFKC');
    let s = raw.replace(/[^A-Za-z0-9._]+/g, '_').replace(/\.{2,}/g, '_').replace(/^[._]+|[._]+$/g, '').slice(0, 30);
    if (/^[A-Za-z0-9._]{1,30}$/.test(s)) return s;
    const seed = String(author.uid || author.unique_id || author.nickname || 'unknown');
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    return 'dy_' + h.toString(36);
  }

  function accountMetaOf(author) {
    const a = author && typeof author === 'object' ? author : {};
    return {
      secUid: typeof a.sec_uid === 'string' ? a.sec_uid : null,
      nickname: typeof a.nickname === 'string' ? a.nickname : null,
      uniqueId: a.unique_id !== undefined && a.unique_id !== null ? String(a.unique_id) : null,
    };
  }

  // ─── aweme → 视频直链 ────────────────────────────────────────────────────
  // 从 aweme.video.bit_rate[] 里选最高码率的 H.264 档（Chrome 兼容性优先；
  // 没有 H.264 标记时退最高码率档），把它与 video.play_addr 的所有 CDN 候选
  // 地址都交给服务端按顺序尝试（CDN 节点差异/单节点失败时可回退）。
  function pickVideoUrls(video) {
    if (!video || typeof video !== 'object') return [];
    const urls = [];
    const push = (u) => {
      if (typeof u === 'string' && /^https?:\/\//i.test(u) && !urls.includes(u)) urls.push(u);
    };
    const bitRates = Array.isArray(video.bit_rate) ? video.bit_rate : [];
    const valid = bitRates.filter(b => b && b.play_addr && Array.isArray(b.play_addr.url_list) && b.play_addr.url_list.length);
    const isH265 = (b) => b && (
      b.is_h265 === true || b.is_h265 === 1 || b.is_bytevc1 === true || b.is_bytevc1 === 1 || b.codec_type === 'hevc'
      || (b.play_addr && (b.play_addr.is_h265 === true || b.play_addr.is_h265 === 1 || b.play_addr.is_bytevc1 === true || b.play_addr.is_bytevc1 === 1))
    );
    const rank = (b) => (Number(b.bit_rate) || 0) || (Number(b.play_addr && b.play_addr.data_size) || 0);
    const h264 = valid.filter(b => !isH265(b));
    const chosen = (h264.length ? h264 : valid).slice().sort((a, b) => rank(b) - rank(a))[0];
    if (chosen && chosen.play_addr && Array.isArray(chosen.play_addr.url_list)) {
      chosen.play_addr.url_list.forEach(push);
    }
    if (video.play_addr && Array.isArray(video.play_addr.url_list)) video.play_addr.url_list.forEach(push);
    for (const k of ['play_addr_h264', 'play_addr_265']) {
      const pa = video[k];
      if (pa && Array.isArray(pa.url_list)) pa.url_list.forEach(push);
    }
    return urls.slice(0, 8);
  }

  function processAweme(aweme) {
    if (!douyinEnabled) return 0;
    if (!aweme || typeof aweme !== 'object') return 0;
    const idRaw = aweme.aweme_id;
    if (idRaw === undefined || idRaw === null) return 0;
    const id = String(idRaw).trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return 0;
    // 跳过直播/回放/广告/没有视频的图文（v1 只收视频；图文需要时另开分支）。
    // live replay 在抖音 web 接口里通常带 live_replay_* 字段，aweme_type 101 也是回放
    if (aweme.cell_room || aweme.live_replay_data || aweme.room_id || aweme.raw_ad_data || aweme.is_ads
      || aweme.is_live_replay || aweme.live_replay_reason || aweme.live_replay_id
      || Number(aweme.aweme_type) === 101) return 0;
    const video = aweme.video;
    if (!video || typeof video !== 'object') return 0;
    // 超长视频（影视解说/直播回放等）跳过；video.duration 单位毫秒
    const durMs = Number(video.duration) || Number(aweme.duration) || 0;
    const maxSec = maxDurationSec();
    if (maxSec > 0 && durMs > maxSec * 1000) return 0;
    const urls = pickVideoUrls(video);
    if (!urls.length) return 0;
    if (seenThisSession.has(id)) return 0;
    const author = aweme.author || aweme.user || {};
    const username = safeAccountName(author);
    if (!username) return 0;
    if (blockedAuthors().has(username)) return 0;

    seenThisSession.add(id);
    if (!pendingByUser.has(username)) pendingByUser.set(username, new Map());
    const pending = pendingByUser.get(username);
    if (pending.has(id)) return 0;
    const post = {
      id,
      ts: Number.isFinite(aweme.create_time) ? aweme.create_time : null,
      caption: (typeof aweme.desc === 'string' && aweme.desc.trim() ? aweme.desc.trim().slice(0, 480) : null),
    };
    pending.set(id, {
      key: id,
      url: urls[0],
      alt: urls.slice(1),
      type: 'video',
      post,
      account: accountMetaOf(author),
    });
    pendingAddedNotify++;
    renderBadge();
    return 1;
  }

  // 递归查找响应里所有 aweme（aweme_id + video/images）
  function walkAwemes(obj, depth, visited) {
    if (!obj || typeof obj !== 'object' || depth > 12 || visited.has(obj)) return 0;
    if (typeof Element !== 'undefined' && obj instanceof Element) return 0;
    visited.add(obj);
    let n = 0;
    if (Array.isArray(obj)) {
      for (const it of obj) n += walkAwemes(it, depth + 1, visited);
      return n;
    }
    if ((typeof obj.aweme_id === 'string' || typeof obj.aweme_id === 'number') && (obj.video || obj.images)) {
      n += processAweme(obj);
    }
    for (const k in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
      const v = obj[k];
      if (v && typeof v === 'object') n += walkAwemes(v, depth + 1, visited);
    }
    return n;
  }

  function isDouyinApiJson(urlStr) {
    try {
      const u = new URL(urlStr, location.href);
      return /(^|\.)douyin\.com$/i.test(u.hostname) && /\/aweme\/v1\//.test(u.pathname);
    } catch { return false; }
  }

  function handleApiJsonText(text) {
    if (!douyinEnabled) return;
    if (!text || typeof text !== 'string' || text.length > 20 * 1024 * 1024) return;
    if (text.indexOf('aweme_id') === -1) return;
    try {
      const json = JSON.parse(text);
      walkAwemes(json, 0, new Set());
    } catch { }
  }

  function handleApiJsonObj(json) {
    if (!douyinEnabled) return;
    try {
      if (json && typeof json === 'object') walkAwemes(json, 0, new Set());
    } catch { }
  }

  // ─── 网络旁听（fetch / XHR）────────────────────────────────────────────
  // 只旁听抖音页面自己发出的 /aweme/v1/* 响应（主页作品列表、视频详情、推荐流、
  // 搜索等），不产生任何额外抖音请求，也不需要自己算 a_bogus 签名。
  function hookNetwork() {
    try {
      const uw = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      if (!uw || uw.__bfDouyinHooked) return;
      uw.__bfDouyinHooked = true;

      const origFetch = uw.fetch;
      if (typeof origFetch === 'function') {
        uw.fetch = function (...args) {
          const p = origFetch.apply(this, args);
          try {
            const input = args[0];
            const u = typeof input === 'string' ? input : (input && input.url) || '';
            if (isDouyinApiJson(u) && p && typeof p.then === 'function') {
              p.then((res) => {
                try {
                  if (res && res.ok && typeof res.clone === 'function') {
                    res.clone().text().then(handleApiJsonText).catch(() => { });
                  }
                } catch { }
              }).catch(() => { });
            }
          } catch { }
          return p;
        };
      }

      const xp = uw.XMLHttpRequest && uw.XMLHttpRequest.prototype;
      if (xp && !xp.__bfDouyinHooked) {
        xp.__bfDouyinHooked = true;
        const origOpen = xp.open;
        const origSend = xp.send;
        xp.open = function (method, url) {
          try { this.__bfUrl = String(url || ''); } catch { }
          return origOpen.apply(this, arguments);
        };
        xp.send = function () {
          try {
            const u = this.__bfUrl || '';
            if (isDouyinApiJson(u)) {
              this.addEventListener('load', () => {
                try {
                  if (this.status < 200 || this.status >= 300) return;
                  const t = this.responseType;
                  if (!t || t === 'text') handleApiJsonText(this.responseText);
                  else if (t === 'json' && this.response) handleApiJsonObj(this.response);
                } catch { }
              });
            }
          } catch { }
          return origSend.apply(this, arguments);
        };
      }
    } catch { }
  }

  // ─── 首屏内嵌状态（SSR）：旧版 RENDER_DATA / _ROUTER_DATA ────────────────
  // 部分页面（尤其个人主页首屏）数据直接内嵌在 HTML 里，不走 XHR。
  function scanEmbeddedState() {
    if (!douyinEnabled) return;
    try {
      document.querySelectorAll('script#RENDER_DATA, script[type="application/json"]').forEach((sc) => {
        const txt = (sc.textContent || '').trim();
        if (!txt || txt.length < 50 || txt.indexOf('aweme') === -1 && txt.indexOf('%22aweme') === -1) return;
        let parsed = null;
        try { parsed = JSON.parse(txt); } catch {
          try { parsed = JSON.parse(decodeURIComponent(txt)); } catch { }
        }
        if (parsed) walkAwemes(parsed, 0, new Set());
      });
    } catch { }
    try {
      const uw = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
      const rd = uw._ROUTER_DATA || uw.__INITIAL_STATE__ || uw.__SSR_DATA__;
      if (rd) walkAwemes(rd, 0, new Set());
    } catch { }
  }

  // ─── 回传（/api/douyin/harvest）─────────────────────────────────────────
  function flush() {
    if (!douyinEnabled) return;
    for (const [username, pending] of pendingByUser) {
      if (!pending.size || sendingUsers.has(username)) continue;
      const entries = [];
      for (const [key, item] of pending) {
        if ((failedCount.get(key) || 0) < 3) entries.push(item);
        if (entries.length >= BATCH_MAX) break;
      }
      if (!entries.length) continue;

      sendingUsers.add(username);
      inFlightByUser.set(username, entries.length);
      renderBadge();

      const account = entries[0].account;
      const items = entries.map(it => ({ url: it.url, alt: it.alt, type: 'video', post: it.post }));
      GM_xmlhttpRequest({
        method: 'POST',
        url: GALLERY() + '/api/douyin/harvest',
        headers: { 'Content-Type': 'application/json' },
        data: JSON.stringify({ username, account, items }),
        timeout: 180000,
        onload: (res) => {
          sendingUsers.delete(username);
          inFlightByUser.delete(username);
          let data = {};
          try { data = JSON.parse(res.responseText); } catch { }
          if (res.status === 200 && data.success) {
            const failedSet = new Set(Array.isArray(data.failedUrls) ? data.failedUrls : []);
            entries.forEach((it) => {
              if (failedSet.has(it.url)) {
                failedCount.set(it.key, (failedCount.get(it.key) || 0) + 1);
                // 服务端直连 CDN 失败 → 用浏览器会话中继兜底
                if (BLOB_FALLBACK() && (failedCount.get(it.key) || 0) <= 2) tryBlobFallback(username, it);
                return;
              }
              pending.delete(it.key);
              failedCount.delete(it.key);
            });
            const d = Number(data.downloaded) || 0;
            const s = Number(data.skipped) || 0;
            const f = Number(data.failed) || 0;
            sessionStats.downloaded += d;
            sessionStats.skipped += s;
            if (d > 0 || f > 0) {
              flashBadge(`@${username} 新存 ${d}` + (s ? ` · 跳过已存 ${s}` : '') + (f ? ` · 失败 ${f}` : ''));
            } else if (s > 0) {
              flashBadge(`@${username} 均已在库（跳过已存 ${s}）`);
            }
            if (pending.size) setTimeout(flush, 800); // 继续下一批
          } else if (res.status === 401) {
            entries.forEach(it => failedCount.set(it.key, 3));
            flashBadge('请先在浏览器登录画廊，再刷新抖音');
          } else {
            entries.forEach(it => failedCount.set(it.key, (failedCount.get(it.key) || 0) + 1));
            flashBadge(`画廊返回 ${res.status}：${data.error || '未知错误'}`);
          }
          renderBadge();
        },
        onerror: () => {
          sendingUsers.delete(username);
          inFlightByUser.delete(username);
          entries.forEach(it => failedCount.set(it.key, (failedCount.get(it.key) || 0) + 1));
          flashBadge('画廊未连接（' + GALLERY() + '）');
          renderBadge();
        },
        ontimeout: () => {
          sendingUsers.delete(username);
          inFlightByUser.delete(username);
          entries.forEach(it => failedCount.set(it.key, (failedCount.get(it.key) || 0) + 1));
          flashBadge('画廊响应超时');
          renderBadge();
        },
      });
    }
  }

  // ─── 浏览器会话中继兜底（GM_xhr 拉视频 → base64 → /api/douyin/harvest-blob）──
  function arrayBufferToBase64(buf) {
    const bytes = new Uint8Array(buf);
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function tryBlobFallback(username, it) {
    if (blobTried.has(it.key)) return;
    blobTried.add(it.key);
    const cands = [it.url, ...(it.alt || [])].filter(u => typeof u === 'string' && /^https?:\/\//i.test(u)).slice(0, 3);
    let i = 0;
    const tryNext = () => {
      if (i >= cands.length) return;
      const url = cands[i++];
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType: 'arraybuffer',
        headers: { 'Referer': 'https://www.douyin.com/', 'Origin': 'https://www.douyin.com' },
        timeout: 180000,
        onload: (res) => {
          try {
            const buf = res.response;
            if (!(buf instanceof ArrayBuffer) || buf.byteLength < 64 * 1024 || buf.byteLength > 150 * 1024 * 1024) {
              tryNext();
              return;
            }
            const head = new Uint8Array(buf.slice(0, 12));
            const isMp4 = buf.byteLength > 12 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70; // ftyp
            const isWebm = head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3; // EBML
            if (!(isMp4 || isWebm)) {
              tryNext();
              return;
            }
            const mime = isMp4 ? 'video/mp4' : 'video/webm';
            flashBadge(`@${username} 服务端下载失败，浏览器中继视频中…`);
            GM_xmlhttpRequest({
              method: 'POST',
              url: GALLERY() + '/api/douyin/harvest-blob',
              headers: { 'Content-Type': 'application/json' },
              data: JSON.stringify({
                username,
                account: it.account,
                post: it.post,
                data: `data:${mime};base64,${arrayBufferToBase64(buf)}`,
              }),
              timeout: 300000,
              onload: (r2) => {
                let d2 = {};
                try { d2 = JSON.parse(r2.responseText); } catch { }
                if (r2.status === 200 && d2.success) {
                  const pend = pendingByUser.get(username);
                  if (pend) pend.delete(it.key);
                  failedCount.delete(it.key);
                  sessionStats.downloaded += Number(d2.downloaded) || 0;
                  sessionStats.skipped += Number(d2.skipped) || 0;
                  flashBadge(d2.downloaded
                    ? `@${username} 视频已通过浏览器中继入库（${d2.sizeMB} MB）`
                    : `@${username} 视频已在库（跳过）`);
                  renderBadge();
                } else {
                  flashBadge(`视频中继入库失败 ${r2.status}：${d2.error || '未知错误'}`);
                }
              },
              onerror: () => flashBadge('画廊未连接，视频中继失败'),
              ontimeout: () => flashBadge('视频中继超时'),
            });
          } catch {
            tryNext();
          }
        },
        onerror: () => tryNext(),
        ontimeout: () => tryNext(),
      });
    };
    tryNext();
  }

  // ─── 徽章 UI ──────────────────────────────────────────────────────────────
  let badgeEl = null;
  let flashTimer = null;

  function ensureBadge() {
    if (badgeEl && document.body && document.body.contains(badgeEl)) return badgeEl;
    try {
      if (!document.body) return null;
      badgeEl = document.createElement('div');
      badgeEl.id = 'bf-douyin-badge';
      badgeEl.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:2147483646;background:rgba(15,18,28,.88);color:#e8e6f0;font:12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:6px 10px;border-radius:10px;border:1px solid rgba(168,85,247,.45);box-shadow:0 2px 10px rgba(0,0,0,.4);pointer-events:auto;cursor:pointer;user-select:none;max-width:46vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      badgeEl.title = '点击切换抖音采集开关（开启后才开始加载）';
      badgeEl.addEventListener('click', () => { try { toggleDouyinEnabled(); } catch { } });
      document.body.appendChild(badgeEl);
    } catch { }
    return badgeEl;
  }

  function renderBadge() {
    if (flashTimer) return; // 闪报文案优先，勿覆盖
    const el = ensureBadge();
    if (!el) return;
    if (!douyinEnabled) {
      el.textContent = '⏸ 抖音同步已暂停（点此开启采集）';
      return;
    }
    const parts = [];
    for (const [u, pend] of pendingByUser) {
      const n = pend.size + (inFlightByUser.get(u) || 0);
      if (n > 0) parts.push(`@${u} 待存 ${n}`);
    }
    const stats = (sessionStats.downloaded || sessionStats.skipped)
      ? ` · 已存 ${sessionStats.downloaded}` + (sessionStats.skipped ? ` · 跳过 ${sessionStats.skipped}` : '')
      : '';
    el.textContent = parts.length
      ? `📥 抖音同步 · ${parts.join(' · ')}${stats}`
      : `📥 抖音同步${stats || ' · 待机'}`;
  }

  function flashBadge(text) {
    const el = ensureBadge();
    if (!el) return;
    if (flashTimer) clearTimeout(flashTimer);
    el.textContent = text;
    flashTimer = setTimeout(() => {
      flashTimer = null;
      renderBadge();
    }, 2600);
  }

  // ─── 启动 ────────────────────────────────────────────────────────────────
  hookNetwork(); // document-start：抢在页面任何脚本发请求之前挂钩

  setInterval(() => { flush(); }, 1500);
  setInterval(() => { renderBadge(); }, 3000);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      scanEmbeddedState();
      renderBadge();
    });
  } else {
    scanEmbeddedState();
    renderBadge();
  }
  window.addEventListener('load', () => {
    scanEmbeddedState();
    renderBadge();
  });

  }
})();
