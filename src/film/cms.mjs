// 影视 CMS 适配器共用的工具：拼接口地址、取文本、清洗 HTML、拆分播放线路。
const UA = 'AudioCinema/0.2 (DeepSeek Harness plugin)';

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ensp: ' ', emsp: ' ',
  ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', hellip: '…', mdash: '—', ndash: '–', middot: '·',
  copy: '©', reg: '®', trade: '™', laquo: '«', raquo: '»', times: '×', divide: '÷',
};

export function decodeEntities(input) {
  return String(input ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (match, hex) => safeCodePoint(parseInt(hex, 16), match))
    .replace(/&#(\d+);/g, (match, dec) => safeCodePoint(parseInt(dec, 10), match))
    .replace(/&([a-zA-Z]+);/g, (match, name) => NAMED[name] ?? NAMED[name.toLowerCase()] ?? match);
}

function safeCodePoint(code, fallback) {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return fallback;
  try { return String.fromCodePoint(code); } catch { return fallback; }
}

/** 去掉 HTML 标签、解实体并压缩空白，得到适合展示的纯文本。 */
export function cleanText(input, max = 1200) {
  if (input === undefined || input === null) return '';
  let text = String(input);
  const cdata = text.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  if (cdata) text = cdata[1];
  text = text
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|h[1-6])>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  text = decodeEntities(text).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** 在 CMS 接口地址后设置查询参数，保留接口自带的已有参数。 */
export function buildApiUrl(api, params) {
  const url = new URL(api);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, String(value));
  return url.toString();
}

/** 把 CMS 返回的图片/播放地址解析为绝对 http(s) 地址，其他协议一律丢弃。 */
export function resolveMediaUrl(raw, base) {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  if (!value) return '';
  let candidate = value;
  if (candidate.startsWith('//')) {
    try { candidate = `${new URL(base).protocol}${candidate}`; } catch { return ''; }
  }
  try {
    const resolved = new URL(candidate, base);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString();
  } catch {
    return '';
  }
}

/** 拉取 CMS 接口文本，统一超时与错误语义。 */
export async function fetchCms(url, { fetchImpl = globalThis.fetch, timeoutMs = 15000, maxChars = 4 * 1024 * 1024, headers = {} } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('当前运行环境不支持网络请求');
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: { Accept: 'application/json, text/xml, application/xml, text/plain, */*', 'User-Agent': UA, ...headers },
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`站点接口返回 HTTP ${response.status}`);
    }
    const text = await response.text();
    if (text.length > maxChars) throw new Error('站点接口返回数据过大');
    return { text, url: response.url || url, contentType: response.headers.get('content-type') || '' };
  } catch (error) {
    if (timedOut || controller.signal.aborted) throw new Error('站点接口请求超时');
    throw error instanceof Error ? error : new Error(String(error));
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 拆分苹果 CMS 的 vod_play_from / vod_play_url 结构：
 * 线路之间用 $$$，线路内剧集用 #，每集是「名称$地址」。
 * 默认把相对地址解析为接口域名下的 http(s) 地址；站点配置了 playUrl 时（rawTokens）保留不带协议的原始播放值，
 * 供播放阶段按 zyfun 的约定与 playUrl 拼接 / 走 json: 解析接口。
 */
export function splitPlayLines(playFrom, playUrl, base, { rawTokens = false } = {}) {
  if (typeof playUrl !== 'string' || !playUrl.trim()) return [];
  const groups = playUrl.split('$$$');
  const names = typeof playFrom === 'string' ? playFrom.split('$$$') : [];
  const lines = [];
  groups.forEach((group, groupIndex) => {
    const episodes = [];
    for (const piece of group.split('#')) {
      const entry = piece.trim();
      if (!entry) continue;
      const cut = entry.indexOf('$');
      let name = '';
      let address = entry;
      if (cut >= 0) {
        name = entry.slice(0, cut).trim();
        address = entry.slice(cut + 1).trim();
      }
      let url;
      if (rawTokens && !/^https?:\/\//i.test(address) && !/^[a-z][a-z0-9+.-]*:/i.test(address)) {
        url = address;
      } else {
        url = resolveMediaUrl(address, base);
      }
      if (!url) continue;
      episodes.push({ name: (name || `第${episodes.length + 1}集`).slice(0, 80), url });
    }
    if (!episodes.length) return;
    const lineName = String(names[groupIndex] ?? '').trim().slice(0, 40) || `线路${groupIndex + 1}`;
    lines.push({ name: lineName, episodes });
  });
  return lines;
}

export function shortText(value, max = 80) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}
