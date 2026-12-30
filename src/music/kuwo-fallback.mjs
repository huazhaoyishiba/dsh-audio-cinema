// 酷我音源兜底：
// 1) 脚本依赖 HEAD 校验，但部分完整音轨（car-lv.kuwo.cn）HEAD 返回 416，脚本会误判失败；这里直接调 nmobi 接口并用 Range GET 校验，优先 320k。
// 2) 部分版权歌曲 nmobi 只给 5 秒试听，此时改走公开 anti 接口取 128k 完整流，并用同一套 Range GET 长度门槛拒绝占位文件。
const NMOBI_URL = 'http://nmobi.kuwo.cn/mobi.s?f=web&user=0&source=kwplayerhd_ar_1.1.4.5_tianbao_T1A_qirui.apk&type=convert_url_with_sign&rid=';
const ANTI_URL = 'https://antiserver.kuwo.cn/anti.s?type=convert_url&format=mp3&response=url&rid=';
const USER_AGENT = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36';

function ridOf(raw) {
  if (!raw || typeof raw !== 'object') return '';
  const value = raw.rid ?? raw.musicrid ?? raw.songmid ?? raw.id ?? '';
  const match = String(value).match(/(\d+)/);
  return match ? match[1] : '';
}

function withTimeout(fetchImpl, url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(500, timeoutMs));
  return Promise.resolve()
    .then(() => fetchImpl(url, { ...options, signal: controller.signal }))
    .finally(() => clearTimeout(timer));
}

function extractUrl(body) {
  const text = String(body ?? '').trim();
  if (!text) return '';
  const match = text.match(/https?:\/\/[^\s"'<>\\]+/i);
  if (!match) return '';
  try {
    const url = new URL(match[0]);
    return /^https?:$/.test(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function minimumBytes(duration) {
  const seconds = Number(duration) || 0;
  // 128k 完整音轨约 16KB/s；占位/试听通常只有 85KB~180KB。按至少 64kbps 估算下限。
  return Math.max(128000, Math.round(seconds * 8000));
}

/** 用 Range GET 校验音频地址：状态 200/206、音频类型、总长度达到按时长估算的下限。 */
async function validateAudio(fetchImpl, url, duration, timeoutMs) {
  try {
    const response = await withTimeout(fetchImpl, url, {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT, Referer: 'https://www.kuwo.cn/', Accept: '*/*', Range: 'bytes=0-1023' },
    }, timeoutMs);
    if (!response) return false;
    const ok = response.status === 200 || response.status === 206;
    const type = String(response.headers?.get?.('content-type') ?? '').toLowerCase();
    const range = String(response.headers?.get?.('content-range') ?? '');
    const totalMatch = range.match(/\/(\d+)\s*$/);
    const length = totalMatch ? Number(totalMatch[1]) : Number(response.headers?.get?.('content-length') ?? NaN);
    // 只校验响应头，及时释放连接，避免下载完整音轨。
    try { await response.body?.cancel?.(); } catch { /* ignore */ }
    if (!ok) return false;
    if (!/audio|octet-stream|application\/ogg/.test(type) || /html|json|text\//.test(type)) return false;
    return Number.isFinite(length) && length >= minimumBytes(duration);
  } catch {
    return false;
  }
}

/** 调 nmobi 移动接口取完整地址；接口返回 JSON，url 字段在 data.url。 */
async function tryNmobi(fetchImpl, rid, br, duration, timeoutMs) {
  try {
    const response = await withTimeout(fetchImpl, `${NMOBI_URL}${rid}&br=${br}`, {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT, Referer: 'https://www.kuwo.cn/', Accept: '*/*' },
    }, timeoutMs);
    if (!response || !response.ok) return null;
    let data;
    try { data = JSON.parse(await response.text()); } catch { return null; }
    const info = data && data.data;
    if (!info || typeof info !== 'object') return null;
    // 部分版权歌曲会返回 bitrate=1 的 5 秒试听，直接丢弃。
    if (Number(info.bitrate) < 128) return null;
    const seconds = Number(duration) || 0;
    if (seconds > 0 && Number(info.duration) > 0 && Number(info.duration) < seconds - 5) return null;
    const url = typeof info.url === 'string' && /^https?:\/\//i.test(info.url) ? info.url : '';
    if (!url) return null;
    return (await validateAudio(fetchImpl, url, duration, timeoutMs)) ? url : null;
  } catch {
    return null;
  }
}

async function tryAnti(fetchImpl, rid, duration, timeoutMs) {
  try {
    const response = await withTimeout(fetchImpl, `${ANTI_URL}${rid}`, {
      method: 'GET',
      headers: { 'User-Agent': USER_AGENT, Referer: 'https://www.kuwo.cn/', Accept: '*/*' },
    }, timeoutMs);
    if (!response || !response.ok) return null;
    const url = extractUrl(await response.text());
    if (!url) return null;
    return (await validateAudio(fetchImpl, url, duration, timeoutMs)) ? url : null;
  } catch {
    return null;
  }
}

/**
 * 依次尝试：nmobi 320k → nmobi 128k → anti 128k；返回通过校验的完整音频地址与音质，全失败返回 null。
 * @param {{ fetchImpl: Function, raw: object, duration?: number, timeoutMs?: number }} options
 */
export async function resolveKuwoAudio({ fetchImpl, raw, duration = 0, timeoutMs = 8000 }) {
  const rid = ridOf(raw);
  if (!rid || typeof fetchImpl !== 'function') return null;
  const budget = Math.max(1000, Math.min(Number(timeoutMs) || 8000, 12000));
  const deadline = Date.now() + budget;
  const left = () => deadline - Date.now();
  for (const [br, quality] of [['320kmp3', '320k'], ['128kmp3', '128k']]) {
    if (left() < 400) break;
    const url = await tryNmobi(fetchImpl, rid, br, duration, Math.min(left(), budget));
    if (url) return { url, quality };
  }
  if (left() >= 400) {
    const url = await tryAnti(fetchImpl, rid, duration, Math.min(left(), budget));
    if (url) return { url, quality: '128k' };
  }
  return null;
}

/** 仅 anti 线路（保留给单测/特定场景）。 */
export async function resolveKuwoAnti({ fetchImpl, raw, duration = 0, timeoutMs = 8000 }) {
  const rid = ridOf(raw);
  if (!rid || typeof fetchImpl !== 'function') return null;
  const budget = Math.max(1000, Math.min(Number(timeoutMs) || 8000, 12000));
  return tryAnti(fetchImpl, rid, duration, budget);
}
