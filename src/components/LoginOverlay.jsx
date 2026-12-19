import { useState } from 'react';
import { Lock, Eye, EyeOff, Loader2, ArrowRight, Fingerprint } from 'lucide-react';
import PatternLock from './PatternLock';

// 画廊密码页。patternAllowed（来自 /api/auth/status：已设手势 + 内网直连）为真时默认显示九宫格手势，
// 并保留「使用密码登录」；否则只有密码表单。外层始终是 .login-overlay——桌面壳靠它判定 App 是否锁着。
export default function LoginOverlay({ patternAllowed = false, onLoginSuccess }) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [shake, setShake] = useState(false);
  const [mode, setMode] = useState(() => (patternAllowed ? 'pattern' : 'password'));
  const [patternShake, setPatternShake] = useState(false);

  const triggerShake = (isPattern) => {
    if (isPattern) {
      setPatternShake(true);
      setTimeout(() => setPatternShake(false), 450);
    } else {
      setShake(true);
      setTimeout(() => setShake(false), 400); // 抖动动画时长 400ms
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!password.trim()) return;

    setIsLoading(true);
    setError('');

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || '登录验证失败');
      }

      // 登录成功
      onLoginSuccess();
    } catch (err) {
      console.error(err);
      setError(err.message);
      triggerShake(false);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePattern = async (nodes) => {
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pattern: nodes })
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '手势验证失败');
        if (res.status === 403) {
          // 这条线路不许用手势（比如经反代从公网进来）：退回密码表单
          setMode('password');
          triggerShake(false);
        } else {
          triggerShake(true);
        }
        return;
      }

      onLoginSuccess();
    } catch (err) {
      console.error(err);
      setError(err.message || '手势验证失败');
      triggerShake(true);
    }
  };

  return (
    <div className="login-overlay">
      <div className={`glass-panel login-card ${shake ? 'shake' : ''}`}>

        {/* Header */}
        <div className="login-header">
          <div className="login-icon-wrap">
            {mode === 'pattern' ? <Fingerprint size={24} style={{ color: '#a855f7' }} /> : <Lock size={24} style={{ color: '#a855f7' }} />}
          </div>
          <h2 className="login-title">BLISSFUL FARADAY</h2>
          <p className="login-subtitle">
            {mode === 'pattern' ? '画廊受密码保护，请画出手势解锁' : '画廊受密码保护，请输入访问密码'}
          </p>
        </div>

        {mode === 'pattern' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <PatternLock onComplete={handlePattern} onIncomplete={() => setError('至少连 4 个点')} shake={patternShake} />

            {error && (
              <div style={{
                color: '#f87171',
                fontSize: '0.75rem',
                textAlign: 'center',
                padding: '6px 12px',
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.2)',
                borderRadius: '8px'
              }}>
                ⚠️ {error}
              </div>
            )}

            <span className="pattern-hint">至少连 4 个点 · 仅内网可用手势</span>

            <button type="button" className="login-switch" onClick={() => { setError(''); setMode('password'); }}>
              使用密码登录
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="login-input-container">
              <Lock size={16} className="login-input-icon" />
              <input
                type={showPassword ? "text" : "password"}
                className="login-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码..."
                autoFocus
                required
                disabled={isLoading}
              />
              <button
                type="button"
                className="login-input-toggle"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {error && (
              <div style={{
                color: '#f87171',
                fontSize: '0.75rem',
                textAlign: 'center',
                padding: '6px 12px',
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.2)',
                borderRadius: '8px'
              }}>
                ⚠️ {error}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || !password.trim()}
              className="login-button"
            >
              {isLoading ? (
                <>
                  <Loader2 size={16} style={{ animation: 'spin 1s linear infinite' }} />
                  <span>正在验证安全证书...</span>
                </>
              ) : (
                <>
                  <span>验证并安全登录</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>

            {patternAllowed && (
              <button type="button" className="login-switch" style={{ alignSelf: 'center' }} onClick={() => { setError(''); setMode('pattern'); }}>
                使用手势解锁
              </button>
            )}
          </form>
        )}

      </div>


    </div>
  );
}
