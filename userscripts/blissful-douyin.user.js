// ==UserScript==
// @name         Blissful Faraday — 抖音浏览同步
// @namespace    blissful-faraday
// @version      1.0.0
// @description  正常浏览抖音网页版时，把页面上已加载的视频（aweme JSON 里的官方直链）自动同步到本地 blissful-faraday 画廊（抖音库）。
// @updateURL    https://gallery.example.com:8443/userscripts/blissful-douyin.user.js
// @downloadURL  https://gallery.example.com:8443/userscripts/blissful-douyin.user.js
// @match        https://www.douyin.com/*
// @match        https://douyin.com/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @connect      gallery.example.com
// @connect      localhost
// @connect      127.0.0.1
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
    const isH265 = (b) => b && (b.is_h265 === true || b.is_h265 === 1 || (b.play_addr && (b.play_addr.is_h265 === true || b.play_addr.is_h265 === 1)));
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
    if (!aweme || typeof aweme !== 'object') return 0;
    const idRaw = aweme.aweme_id;
    if (idRaw === undefined || idRaw === null) return 0;
    const id = String(idRaw).trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return 0;
    // 跳过直播/回放/广告/没有视频的图文（v1 只收视频；图文需要时另开分支）
    if (aweme.cell_room || aweme.live_replay_data || aweme.room_id || aweme.raw_ad_data || aweme.is_ads) return 0;
    const video = aweme.video;
    if (!video || typeof video !== 'object') return 0;
    const urls = pickVideoUrls(video);
    if (!urls.length) return 0;
    if (seenThisSession.has(id)) return 0;
    const author = aweme.author || aweme.user || {};
    const username = safeAccountName(author);
    if (!username) return 0;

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
    if (!text || typeof text !== 'string' || text.length > 20 * 1024 * 1024) return;
    if (text.indexOf('aweme_id') === -1) return;
    try {
      const json = JSON.parse(text);
      walkAwemes(json, 0, new Set());
    } catch { }
  }

  function handleApiJsonObj(json) {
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
      badgeEl.style.cssText = 'position:fixed;left:14px;bottom:14px;z-index:2147483646;background:rgba(15,18,28,.88);color:#e8e6f0;font:12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:6px 10px;border-radius:10px;border:1px solid rgba(168,85,247,.45);box-shadow:0 2px 10px rgba(0,0,0,.4);pointer-events:none;max-width:46vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      document.body.appendChild(badgeEl);
    } catch { }
    return badgeEl;
  }

  function renderBadge() {
    if (flashTimer) return; // 闪报文案优先，勿覆盖
    const el = ensureBadge();
    if (!el) return;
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
})();
