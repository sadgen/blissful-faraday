import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';

// 手势（九宫格）登录：走真实的 API handler，认证配置指到临时文件，不碰仓库里的 .auth-config.json
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'faraday-pattern-test-'));
process.env.BLISSFUL_AUTH_CONFIG = path.join(tmpDir, 'auth.json');
const { createApiHandler } = await import('../api-handler.js');

const PASSWORD = 'test-password-1';
const PATTERN = [0, 1, 4, 7, 8]; // 顶行左→右、中心、底行左→右

// 每次请求默认换一个内网 IP：登录限速是每 IP 每分钟 5 次，测试里会打很多次登录
let ipSeq = 1;
function call(handler, { method = 'GET', url = '/api/auth/status', headers = {}, body, lan = true, cookie, ip } = {}) {
  return new Promise((resolve) => {
    const req = new EventEmitter();
    req.url = url;
    req.method = method;
    req.headers = { host: '192.168.1.5:3000', ...headers };
    // 公网 = 经反代进来：对端是反代地址，并带 X-Forwarded-For
    req.socket = { remoteAddress: ip || (lan ? `10.9.${Math.floor(ipSeq / 250) % 250}.${ipSeq++ % 250 + 1}` : '192.168.1.2') };
    if (!lan) req.headers['x-forwarded-for'] = '203.0.113.9';
    if (cookie) req.headers.cookie = cookie;
    const res = {
      statusCode: 200, headers: {}, payload: '',
      writeHead(status, hdrs) { this.statusCode = status; this.headers = hdrs || {}; },
      end(chunk) { this.payload = chunk ? String(chunk) : ''; resolve(this); }
    };
    handler(req, res, () => resolve({ next: true }));
    if (body !== undefined) {
      req.emit('data', Buffer.from(JSON.stringify(body)));
      req.emit('end');
    }
  });
}
const json = (res) => JSON.parse(res.payload || '{}');
const sessionCookie = (res) => (res.headers['Set-Cookie'] || '').split(';')[0];
const login = (handler, body, opts) => call(handler, { method: 'POST', url: '/api/auth/login', body, ...opts });
// 每个用例都从「没有认证配置」开始
const resetAuth = () => fs.rmSync(process.env.BLISSFUL_AUTH_CONFIG, { force: true });

after(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

test('内网手势登录：设置手势后内网可画手势登录，公网仍必须密码', async () => {
  resetAuth();
  const handler = createApiHandler();

  // 首次设置密码 + 开启防护 + 设置手势（防护未开时后台接口不需要会话）
  const setup = await call(handler, { method: 'POST', url: '/api/auth/admin/update', body: { newPassword: PASSWORD, enabled: true, newPattern: PATTERN } });
  assert.equal(setup.statusCode, 200, setup.payload);

  // 未登录：status 如实报告这条线路是否允许手势
  const stLan = json(await call(handler));
  assert.deepEqual(stLan, { enabled: true, authenticated: false, patternAllowed: true });
  const stPublic = json(await call(handler, { lan: false }));
  assert.equal(stPublic.patternAllowed, false);
  // 对端是公网地址、也没带转发头（直连公网）→ 同样不算内网
  const stDirectPublic = json(await call(handler, { ip: '203.0.113.50' }));
  assert.equal(stDirectPublic.patternAllowed, false);
  // IPv6 映射的内网地址也算内网直连
  const stV6 = json(await call(handler, { ip: '::ffff:192.168.3.223' }));
  assert.equal(stV6.patternAllowed, true);
  // 带了 X-Real-IP（经反代的另一种写法）也不算内网直连
  const stRealIp = json(await call(handler, { headers: { 'x-real-ip': '192.168.3.223' } }));
  assert.equal(stRealIp.patternAllowed, false);

  // 内网：画对手势 → 建会话
  const ok = await login(handler, { pattern: PATTERN });
  assert.equal(ok.statusCode, 200, ok.payload);
  const cookie = sessionCookie(ok);
  assert.match(cookie, /^bf_session=[0-9a-f]{64}$/);
  assert.equal(json(ok).success, true);
  // 手势登录拿到的会话能访问受保护接口，后台如实报告已设手势
  const admin = await call(handler, { url: '/api/auth/admin/config', cookie });
  assert.equal(admin.statusCode, 200);
  assert.equal(json(admin).hasPattern, true);
  const logs = json(admin).accessLogs.map(l => l.event);
  assert.ok(logs.includes('手势登录成功'), logs.join(','));

  // 公网：手势被拒（403），密码照常可用
  const publicPattern = await login(handler, { pattern: PATTERN }, { lan: false });
  assert.equal(publicPattern.statusCode, 403);
  assert.match(json(publicPattern).error, /内网/);
  const publicPassword = await login(handler, { password: PASSWORD }, { lan: false });
  assert.equal(publicPassword.statusCode, 200, publicPassword.payload);

  // 内网：密码登录照常可用
  const lanPassword = await login(handler, { password: PASSWORD });
  assert.equal(lanPassword.statusCode, 200);
});

test('手势输错 / 格式不对 / 没设手势 / 限速', async () => {
  resetAuth();
  const handler = createApiHandler();
  const setup = await call(handler, { method: 'POST', url: '/api/auth/admin/update', body: { newPassword: PASSWORD, enabled: true } });
  assert.equal(setup.statusCode, 200, setup.payload);

  // 防护已开启：之后的后台更新都要带已登录会话
  const cookie = sessionCookie(await login(handler, { password: PASSWORD }));

  // 没设手势：status 不允许手势；即便发来手势也只会 401（不会误当成密码）
  assert.equal(json(await call(handler)).patternAllowed, false);
  const noPattern = await login(handler, { pattern: PATTERN });
  assert.equal(noPattern.statusCode, 401);

  const setOk = await call(handler, { method: 'POST', url: '/api/auth/admin/update', body: { newPattern: [2, 4, 6, 8], oldPassword: PASSWORD }, cookie });
  assert.equal(setOk.statusCode, 200, setOk.payload);

  // 手势错误
  const wrong = await login(handler, { pattern: [2, 4, 6, 7] });
  assert.equal(wrong.statusCode, 401);
  assert.match(json(wrong).error, /手势/);
  // 格式不对：不足 4 点 / 重复 / 越界 / 不是数组 / null
  for (const bad of [[0, 1, 2], [0, 1, 2, 2], [0, 1, 2, 9], '0123', null]) {
    const res = await login(handler, { pattern: bad });
    assert.equal(res.statusCode, 400, JSON.stringify(bad) + ' → ' + res.payload);
  }
  // 手势登录同样受「每 IP 每分钟 5 次」限速：同一个内网 IP 连打 6 次，第 6 次起 429
  const burst = [];
  for (let i = 0; i < 6; i++) burst.push((await login(handler, { pattern: [4, 3, 2, 1] }, { ip: '10.77.0.5' })).statusCode);
  assert.deepEqual(burst, [401, 401, 401, 401, 401, 429], burst.join(','));
});

test('设置/更换手势要出示当前密码；清除后立即失效；首次设密码会清掉偷设的手势', async () => {
  resetAuth();
  const handler = createApiHandler();
  const setup = await call(handler, { method: 'POST', url: '/api/auth/admin/update', body: { newPassword: PASSWORD, enabled: true } });
  assert.equal(setup.statusCode, 200, setup.payload);

  const cookie = sessionCookie(await login(handler, { password: PASSWORD }));

  // 没有原密码 → 拒绝；密码错 → 拒绝；密码对 → 成功
  assert.equal((await call(handler, { method: 'POST', url: '/api/auth/admin/update', cookie, body: { newPattern: PATTERN } })).statusCode, 403);
  assert.equal((await call(handler, { method: 'POST', url: '/api/auth/admin/update', cookie, body: { newPattern: PATTERN, oldPassword: 'wrong' } })).statusCode, 403);
  assert.equal((await call(handler, { method: 'POST', url: '/api/auth/admin/update', cookie, body: { newPattern: PATTERN, oldPassword: PASSWORD } })).statusCode, 200);
  assert.equal((await login(handler, { pattern: PATTERN })).statusCode, 200);

  // 清除后手势立刻失效，密码不受影响
  assert.equal((await call(handler, { method: 'POST', url: '/api/auth/admin/update', cookie, body: { clearPattern: true } })).statusCode, 200);
  assert.equal(json(await call(handler)).patternAllowed, false);
  assert.equal((await login(handler, { pattern: PATTERN })).statusCode, 401);
  assert.equal((await login(handler, { password: PASSWORD })).statusCode, 200);

  // 防护没开时被人偷设了手势：管理员首次设置密码时会把它清掉
  resetAuth();
  const h2 = createApiHandler();
  assert.equal((await call(h2, { method: 'POST', url: '/api/auth/admin/update', body: { newPattern: PATTERN } })).statusCode, 200);
  assert.equal((await call(h2, { method: 'POST', url: '/api/auth/admin/update', body: { newPassword: PASSWORD, enabled: true } })).statusCode, 200);
  assert.equal(json(await call(h2)).patternAllowed, false);
  assert.equal((await login(h2, { pattern: PATTERN })).statusCode, 401);
});

test('同一请求里首次设置密码并顺手设置手势：手势保留', async () => {
  resetAuth();
  const handler = createApiHandler();
  const res = await call(handler, { method: 'POST', url: '/api/auth/admin/update', body: { newPassword: PASSWORD, enabled: true, newPattern: [6, 3, 0, 1, 4] } });
  assert.equal(res.statusCode, 200, res.payload);
  assert.equal(json(await call(handler)).patternAllowed, true);
  assert.equal((await login(handler, { pattern: [6, 3, 0, 1, 4] })).statusCode, 200);
});

test('手势没校验通过时整趟请求都不改：同请求里的改密码也不生效', async () => {
  resetAuth();
  const handler = createApiHandler();
  assert.equal((await call(handler, { method: 'POST', url: '/api/auth/admin/update', body: { newPassword: PASSWORD, enabled: true } })).statusCode, 200);
  const cookie = sessionCookie(await login(handler, { password: PASSWORD }));

  // 手势不合法（只有 3 个点）→ 400，密码还是原来的
  const tooShort = await call(handler, { method: 'POST', url: '/api/auth/admin/update', cookie, body: { newPassword: 'new-password-1', oldPassword: PASSWORD, newPattern: [0, 1, 2] } });
  assert.equal(tooShort.statusCode, 400);
  assert.equal((await login(handler, { password: PASSWORD })).statusCode, 200);
  assert.equal((await login(handler, { password: 'new-password-1' })).statusCode, 401);
  assert.equal(json(await call(handler)).patternAllowed, false);

  // 手势合法但原密码不对 → 403，同样什么都不改
  const badPwd = await call(handler, { method: 'POST', url: '/api/auth/admin/update', cookie, body: { newPassword: 'new-password-1', oldPassword: 'wrong', newPattern: PATTERN } });
  assert.equal(badPwd.statusCode, 403);
  assert.equal((await login(handler, { password: PASSWORD })).statusCode, 200);
  assert.equal(json(await call(handler)).patternAllowed, false);

  // 都对 → 密码与手势一起生效
  const ok = await call(handler, { method: 'POST', url: '/api/auth/admin/update', cookie, body: { newPassword: 'new-password-1', oldPassword: PASSWORD, newPattern: PATTERN } });
  assert.equal(ok.statusCode, 200, ok.payload);
  assert.equal((await login(handler, { password: 'new-password-1' })).statusCode, 200);
  assert.equal((await login(handler, { pattern: PATTERN })).statusCode, 200);
});

test('会话保持时长：可设到 5 分钟，越界值被服务端拒绝', async () => {
  resetAuth();
  const handler = createApiHandler();
  assert.equal((await call(handler, { method: 'POST', url: '/api/auth/admin/update', body: { newPassword: PASSWORD, enabled: true } })).statusCode, 200);
  const cookie = sessionCookie(await login(handler, { password: PASSWORD }));
  const setAge = (sessionMaxAge) => call(handler, { method: 'POST', url: '/api/auth/admin/update', cookie, body: { sessionMaxAge } });

  assert.equal((await setAge(5 * 60 * 1000)).statusCode, 200);
  assert.equal(json(await call(handler, { url: '/api/auth/admin/config', cookie })).sessionMaxAge, 5 * 60 * 1000);
  // 5 分钟会话拿到的 Cookie 也是 5 分钟
  const short = await login(handler, { password: PASSWORD });
  assert.match(short.headers['Set-Cookie'], /Max-Age=300(;|$)/);

  // NaN / Infinity 经 JSON 会变成 null，到不了服务端，这里只测能真实传输的越界值
  for (const bad of [0, 1000, 30 * 24 * 3600 * 1000 + 1]) {
    assert.equal((await setAge(bad)).statusCode, 400, String(bad));
  }
  assert.equal(json(await call(handler, { url: '/api/auth/admin/config', cookie })).sessionMaxAge, 5 * 60 * 1000);
  assert.equal((await setAge(30 * 24 * 3600 * 1000)).statusCode, 200);
});
