export function usesMobileLayout({ width, userAgent = '', view }) {
  if (view === 'mobile') return true;
  if (view === 'desktop') return false;
  return width < 768 || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);
}

// 安卓壳（jellyfinfaraday-android）给画廊 WebView 注入 window.FaradayGalleryBridge，并在左下角
// 常驻「影视 / 画廊 / 锁 / 设置」竖条。识别到自己在壳里时给 <html> 打标记，样式据此留空间。
export const EMBEDDED_SHELL_CLASS = 'bf-embedded-shell';

export function markEmbeddedShell(win = globalThis.window, doc = globalThis.document) {
  if (!win || !doc || !win.FaradayGalleryBridge || !doc.documentElement) return false;
  doc.documentElement.classList.add(EMBEDDED_SHELL_CLASS);
  return true;
}
