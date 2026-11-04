export function usesMobileLayout({ width, userAgent = '', view }) {
  if (view === 'mobile') return true;
  if (view === 'desktop') return false;
  return width < 768 || /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);
}
