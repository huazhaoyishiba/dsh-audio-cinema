// 咪咕官方试听直连：listenSong.do 用 copyrightId + contentId 返回 302，Location 即音频直链。
// 外部落雪脚本依赖的第三方解析服务可能失效；这里匿名取 128k 完整流并用 Range GET 校验长度。
const ENDPOINT = 'https://app.pd.nf.migu.cn/MIGUM2.0/v1.0/content/sub/listenSong.do';
const CHANNEL = '014000D';
const USER_ID = '15512345678';
const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36';
const ID_PATTERN = /^[A-Za-z0-9-]{1,32}$/;

function idOf(raw, key, fallback) {
  if (!raw || typeof raw !== 'object') return '';
  const value = String(raw[key] ?? raw[fallback] ?? '').trim();
  return ID_PATTERN.test(value) ? value : '';
}

function withTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(300, timeoutMs));
  return Promise.resolve()
    .then(() => fetchImpl(url, { ...options, signal: controller.signal }))
    .finally(() => clearTimeout(timer));
}

function minimumBytes(duration) {
  const seconds = Number(duration) || 0;
  return Math.max(128000, Math.round(seconds * 8000));
}

async function validateAudio(fetchImpl, url, duration, timeoutMs) {
  try {
    const response = await withTimeout(fetchImpl, url, {
      method: 'GET',
      headers: { 'User-Agent': MOBILE_UA, Referer: 'https://music.migu.cn/', Accept: '*/*', Range: 'bytes=0-1023' },
    }, timeoutMs);
    if (!response) return false;
    const ok = response.status === 200 || response.status === 206;
    const type = String(response.headers?.get?.('content-type') ?? '').toLowerCase();
    const range = String(response.headers?.get?.('content-range') ?? '');
    const totalMatch = range.match(/\/(\d+)\s*$/);
    const length = totalMatch ? Number(totalMatch[1]) : Number(response.headers?.get?.('content-length') ?? NaN);
    try { await response.body?.cancel?.(); } catch { /* ignore */ }
    if (!ok) return false;
    if (!/audio|octet-stream|application\/ogg/.test(type) || /html|json|text\//.test(type)) return false;
    return Number.isFinite(length) && length >= minimumBytes(duration);
  } catch {
    return false;
  }
}

/**
 * 解析咪咕官方匿名试听地址；返回 { url, quality: '128k' }，失败返回 null。
 * @param {{ fetchImpl: Function, raw: object, duration?: number, timeoutMs?: number }} options
 */
export async function resolveMiguAudio({ fetchImpl, raw, duration = 0, timeoutMs = 8000 }) {
  if (typeof fetchImpl !== 'function') return null;
  const copyrightId = idOf(raw, 'copyrightId', 'copyright_id');
  const contentId = idOf(raw, 'contentId', 'content_id');
  if (!copyrightId || !contentId) return null;
  const budget = Math.max(1000, Math.min(Number(timeoutMs) || 8000, 12000));
  const deadline = Date.now() + budget;
  const left = () => Math.max(300, deadline - Date.now());
  try {
    const query = new URLSearchParams({
      channel: CHANNEL, copyrightId, contentId, toneFlag: 'PQ', userId: USER_ID, netType: '00',
    });
    const response = await withTimeout(fetchImpl, `${ENDPOINT}?${query}`, {
      method: 'GET', redirect: 'manual', headers: { 'User-Agent': MOBILE_UA, channel: CHANNEL, Referer: 'https://app.c.nf.migu.cn/' },
    }, left());
    if (!response) return null;
    const location = String(response.headers?.get?.('location') ?? '').trim();
    try { await response.body?.cancel?.(); } catch { /* ignore */ }
    if (![301, 302, 303, 307, 308].includes(response.status) || !location) return null;
    const target = new URL(location, ENDPOINT);
    if (!/^https?:$/.test(target.protocol)) return null;
    if (target.protocol === 'http:') target.protocol = 'https:';
    const url = target.href;
    if (!(await validateAudio(fetchImpl, url, duration, left()))) return null;
    return { url, quality: '128k' };
  } catch {
    return null;
  }
}
