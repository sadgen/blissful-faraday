/**
 * Blissful Faraday Service Worker
 *
 * 唯一目的是让 Chromium 系浏览器（Chrome / Edge）把本站判定为可安装的
 * Web App：有 fetch 处理器时「安装」才会生成无浏览器 UI 的独立窗口，
 * 否则只会得到一个带地址栏的普通快捷方式。
 *
 * 画廊内容（/api/*、图片、视频）全部实时变化，这里刻意不做任何缓存，
 * 避免装了 App 之后看到过期的图集或页面。除页面导航外一律不拦截，
 * 导航也原样走网络，行为与不装 SW 完全一致。
 */

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request));
  }
});
