import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import { markEmbeddedShell } from './utils/layoutMode.js';
import './index.css';

markEmbeddedShell();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// PWA：生产环境注册 Service Worker，使 Edge/Chrome「安装」按独立窗口打开。
// 仅 dev 不注册，避免开发时被旧缓存干扰。
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
