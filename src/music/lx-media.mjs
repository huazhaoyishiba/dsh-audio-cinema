// 落雪平台曲库的封面/歌词补全。
// 接口与解码规则参考 lx-music-desktop 2.x（Apache-2.0）的 kw/kg/tx/wy/mg lyric、pic 适配器，
// 以及 Binaryify/NeteaseCloudMusicApi 的 eapi 参数生成方式；来源与修改说明见随包 NOTICE。
// 这里只做 HTTP 读取与文本/压缩数据解码，不执行上游返回的任何脚本。
import { createCipheriv, createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

const DEFAULT_TIMEOUT = 12000;
const MAX_TEXT_BYTES = 4 * 1024 * 1024;
const MAX_LYRIC_LENGTH = 200000;
const KG_UA = 'KuGou2012-9020-ExpandSearchManager';
const MG_UA = 'Mozilla/5.0 (Linux; Android 5.1.1; Nexus 6 Build/LYZ28E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/59.0.3071.115 Mobile Safari/537.36';
const TX_UA = 'Mozilla/5.0 (Windows NT 10.0; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/86.0.4240.198 Safari/537.36';

const decodeMap = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodeEntities(value) {
  return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      try { return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole; } catch { return whole; }
    }
    return decodeMap[body.toLowerCase()] ?? whole;
  });
}

function cleanText(value) {
  return String(value ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
}

function hasTimeTag(text) {
  return /\[\d{1,3}:\d{1,2}(?:[.:]\d{1,4})?\]/.test(text);
}

function stripWordTimes(text) {
  return text.replace(/<-?\d+,-?\d+(?:,-?\d+)?>/g, '');
}

function normalizeImageUrl(value) {
  let url = String(value ?? '').trim().replace(/^["']|["']$/g, '').trim();
  if (!url) return '';
  if (url.startsWith('//')) url = `https:${url}`;
  if (!/^https?:\/\//i.test(url)) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 2000);
  } catch {
    return '';
  }
}

function abortError() {
  const error = new Error('请求已取消');
  error.name = 'AbortError';
  return error;
}

async function requestBytes(url, { fetchImpl, timeoutMs, signal, headers = {}, method = 'GET', body, maxBytes = MAX_TEXT_BYTES } = {}) {
  if (typeof fetchImpl !== 'function') throw new Error('当前环境不支持网络请求');
  if (signal?.aborted) throw abortError();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, Math.max(1000, Number(timeoutMs) || DEFAULT_TIMEOUT));
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const response = await fetchImpl(url, { method, headers, body, redirect: 'follow', signal: controller.signal });
    if (!response || typeof response.ok !== 'boolean') throw new Error('上游响应无效');
    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error(`上游请求失败（HTTP ${response.status}）`);
    }
    const declared = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error('上游响应过大');
    }
    const data = await response.arrayBuffer();
    if (data.byteLength > maxBytes) throw new Error('上游响应过大');
    return Buffer.from(data);
  } catch (error) {
    if (signal?.aborted) throw abortError();
    if (timedOut) throw new Error('请求超时');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function requestText(url, options = {}) {
  return (await requestBytes(url, options)).toString('utf8').replace(/^\uFEFF/, '');
}

async function requestJson(url, options = {}) {
  const text = await requestText(url, options);
  try { return JSON.parse(text); }
  catch { throw new Error('上游返回的数据不是有效 JSON'); }
}

// ---------- 封面 ----------

/** 酷我歌手/专辑封面接口返回纯文本 URL；搜索补图和播放补图共用。 */
export async function fetchKwPic(songmid, { fetchImpl = globalThis.fetch, timeoutMs, signal } = {}) {
  const id = String(songmid ?? '').trim().replace(/^MUSIC_/i, '');
  if (!/^\d+$/.test(id)) return '';
  const url = `http://artistpicserver.kuwo.cn/pic.web?corp=kuwo&type=rid_pic&pictype=500&size=500&rid=${id}`;
  const text = await requestText(url, {
    fetchImpl,
    timeoutMs: Math.min(Number(timeoutMs) || 5000, 5000),
    signal,
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36' },
    maxBytes: 4096,
  });
  return normalizeImageUrl(text.trim().split(/\s+/)[0] ?? '');
}

function kgCover(raw) {
  const union = raw?.trans_param?.union_cover;
  if (typeof union === 'string' && union) return normalizeImageUrl(union.replace('{size}', '400'));
  return normalizeImageUrl(raw?.album_sizable_cover || raw?.img);
}

/** 获取 LX 曲目的封面。优先使用搜索结果自带地址，历史/残缺条目再按平台补取。 */
export async function fetchLxCover(provider, raw, options = {}) {
  const source = String(provider ?? raw?.source ?? '').toLowerCase();
  const direct = normalizeImageUrl(raw?.img ?? raw?.cover);
  if (direct) return direct;
  if (!raw || typeof raw !== 'object') return '';
  switch (source) {
    case 'kw':
      return fetchKwPic(raw.songmid ?? raw.rid ?? raw.id ?? raw.MUSICRID, options);
    case 'kg':
      return kgCover(raw);
    case 'tx': {
      const albumMid = raw.albummid || raw.albumMid || raw.album?.mid;
      return /^[\w-]+$/.test(String(albumMid ?? '')) && String(albumMid) !== '空'
        ? normalizeImageUrl(`https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`)
        : '';
    }
    case 'wy': {
      const pic = raw.al?.picUrl || raw.album?.picUrl || raw.picUrl;
      return normalizeImageUrl(pic);
    }
    case 'mg':
      return normalizeImageUrl(raw.img3 || raw.img2 || raw.img1);
    default:
      return '';
  }
}

// ---------- 歌词解码 ----------

/** 解密酷我 mobi.s 响应：TP=content 头后是 zlib 流。encrypted=true 时解 base64+XOR（lrcx=1）。 */
export function decodeKwLyric(input, encrypted = false) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  let lrc;
  if (buf.subarray(0, 10).toString('utf8').toLowerCase() === 'tp=content') {
    const offset = buf.indexOf('\r\n\r\n');
    if (offset < 0) throw new Error('蜗牛音乐歌词响应格式无效');
    try { lrc = inflateSync(buf.subarray(offset + 4)).toString('utf8'); }
    catch { throw new Error('蜗牛音乐歌词解压失败'); }
  } else {
    lrc = buf.toString('utf8');
  }
  // 服务端偶尔忽略 lrcx=0，仍返回 lrcx=1 的 base64+XOR 内容；按内容特征兜底识别。
  if (encrypted || !hasTimeTag(lrc)) {
    const decoded = Buffer.from(cleanText(lrc), 'base64');
    const key = Buffer.from('yeelion');
    for (let i = 0; i < decoded.length; i += 1) decoded[i] ^= key[i % key.length];
    const candidate = decoded.toString('utf8');
    if (encrypted || hasTimeTag(candidate)) lrc = candidate;
  }
  return stripWordTimes(cleanText(decodeEntities(lrc)));
}

const KG_XOR_KEY = Buffer.from([0x40, 0x47, 0x61, 0x77, 0x5e, 0x32, 0x74, 0x47, 0x51, 0x36, 0x31, 0x2d, 0xce, 0xd2, 0x6e, 0x69]);

function formatKgTime(ms) {
  const safe = Math.max(0, Number(ms) || 0);
  const minutes = Math.floor(safe / 60000);
  const seconds = Math.floor((safe % 60000) / 1000);
  const millis = Math.floor(safe % 1000);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** 解码酷狗 KRC（base64 → 去 4 字节头 → XOR → zlib）并转换为标准 LRC 文本。 */
export function decodeKgLyric(content) {
  const raw = Buffer.from(String(content ?? ''), 'base64').subarray(4);
  if (raw.length === 0) throw new Error('枸杞音乐歌词内容为空');
  for (let i = 0; i < raw.length; i += 1) raw[i] ^= KG_XOR_KEY[i % KG_XOR_KEY.length];
  let text;
  try { text = inflateSync(raw).toString('utf8'); }
  catch { throw new Error('枸杞音乐歌词解压失败'); }
  text = cleanText(text).replace(/^.*\[id:\$\w+\]\n?/, '');
  const language = text.match(/\[language:([\w=\\/+]+)\]/);
  if (language) text = text.replace(/\[language:[\w=\\/+]+\]\n?/, '');
  const lines = [];
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('[language:')) continue;
    const timed = line.match(/^\[(\d+),(\d+)\](.*)$/);
    if (timed) {
      const words = timed[3].replace(/<-?\d+,-?\d+(?:,-?\d+)?>/g, '');
      lines.push(`[${formatKgTime(parseInt(timed[1], 10))}]${decodeEntities(words)}`);
    } else if (/^\[[a-z]+:/i.test(line)) {
      lines.push(decodeEntities(line));
    }
  }
  return cleanText(lines.join('\n'));
}

/** 兼容 KRC 搜索返回的标准 LRC 歌词（base64 文本）。 */
export function decodeKgLrc(content) {
  return cleanText(decodeEntities(Buffer.from(String(content ?? ''), 'base64').toString('utf8')));
}

// ---------- 歌词请求 ----------

async function fetchKwLyric(raw, options) {
  const id = String(raw.songmid ?? raw.rid ?? raw.id ?? '').replace(/^MUSIC_/i, '');
  if (!id) throw new Error('缺少蜗牛音乐歌曲 ID');
  const url = `http://mlyric.kuwo.cn/mobi.s?f=web&type=lyric&lrcx=0&rid=${encodeURIComponent(id)}&encode=utf8`;
  const bytes = await requestBytes(url, {
    ...options,
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36', Referer: 'https://www.kuwo.cn/' },
  });
  const lyric = decodeKwLyric(bytes, false);
  if (!hasTimeTag(lyric)) throw new Error('蜗牛音乐暂未返回带时间轴的歌词');
  return lyric.slice(0, MAX_LYRIC_LENGTH);
}

function kgDurationMs(raw) {
  const rawInterval = Number(raw._interval);
  if (Number.isFinite(rawInterval) && rawInterval > 0) return rawInterval < 2000 ? Math.round(rawInterval * 1000) : Math.round(rawInterval);
  const parts = String(raw.interval ?? '').split(':').map(Number);
  if (parts.length >= 2 && parts.every(Number.isFinite)) return Math.round(((parts[0] || 0) * 60 + parts[1]) * 1000);
  return 0;
}

function kgHeaders() {
  return {
    'KG-RC': '1',
    'KG-THash': 'expand_search_manager.cpp:852736169:451',
    'User-Agent': KG_UA,
  };
}

async function fetchKgLyric(raw, options) {
  const hash = String(raw.hash ?? raw.FileHash ?? raw._types?.['128k']?.hash ?? '').trim();
  if (!hash) throw new Error('缺少枸杞音乐歌曲 hash');
  const name = String(raw.name ?? raw.title ?? '').replace(/\s*\.(mp3|flac|ape|wav)$/i, '').trim();
  if (!name) throw new Error('缺少枸杞音乐歌曲名');
  const time = kgDurationMs(raw);
  const headers = kgHeaders();
  const keywords = [...new Set([name, `${name} ${String(raw.singer ?? raw.artist ?? '').trim()}`.trim()].filter(Boolean))];
  let candidate = null;
  for (const keyword of keywords) {
    const searchUrl = `https://lyrics.kugou.com/search?ver=1&man=yes&client=pc&keyword=${encodeURIComponent(keyword)}&hash=${encodeURIComponent(hash)}&timelength=${time}&lrctxt=1`;
    const found = await requestJson(searchUrl, { ...options, headers });
    const list = Array.isArray(found?.candidates) ? found.candidates : [];
    if (list.length > 0) { candidate = list[0]; break; }
  }
  if (!candidate || !candidate.id || !candidate.accesskey) throw new Error('枸杞音乐暂未找到匹配歌词');
  const fmt = Number(candidate.krctype) === 1 && Number(candidate.contenttype) !== 1 ? 'krc' : 'lrc';
  const downloadUrl = `https://lyrics.kugou.com/download?ver=1&client=pc&id=${encodeURIComponent(candidate.id)}&accesskey=${encodeURIComponent(candidate.accesskey)}&fmt=${fmt}&charset=utf8`;
  const body = await requestJson(downloadUrl, { ...options, headers });
  if (body?.status !== undefined && Number(body.status) !== 200) throw new Error('枸杞音乐歌词下载失败');
  const actualFmt = String(body?.fmt ?? fmt).toLowerCase();
  let lyric;
  if (actualFmt === 'krc') lyric = decodeKgLyric(body.content);
  else if (actualFmt === 'lrc') lyric = decodeKgLrc(body.content);
  else throw new Error(`不支持的枸杞音乐歌词格式：${actualFmt}`);
  // LRC 的纯文本响应有时不经过 base64；做一次兜底。
  if (!hasTimeTag(lyric) && actualFmt === 'lrc' && /\[\d{1,3}:\d{2}/.test(String(body.content ?? ''))) lyric = cleanText(String(body.content));
  if (!hasTimeTag(lyric)) throw new Error('枸杞音乐暂未返回带时间轴的歌词');
  return lyric.slice(0, MAX_LYRIC_LENGTH);
}

async function fetchTxLyric(raw, options) {
  const songmid = String(raw.songmid ?? raw.mid ?? '').trim();
  if (!songmid) throw new Error('缺少秋叶音乐歌曲 mid');
  const url = `https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?songmid=${encodeURIComponent(songmid)}&format=json&nobase64=1&g_tk=5381&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&platform=yqq`;
  const body = await requestJson(url, {
    ...options,
    headers: { 'User-Agent': TX_UA, Referer: 'https://y.qq.com/portal/player.html' },
  });
  if ((body?.code !== undefined && Number(body.code) !== 0) || (body?.retcode !== undefined && Number(body.retcode) !== 0)) throw new Error('秋叶音乐歌词接口返回错误');
  let text = decodeEntities(String(body?.lyric ?? ''));
  if (text && !hasTimeTag(text)) {
    const decoded = decodeEntities(Buffer.from(text.trim(), 'base64').toString('utf8'));
    if (hasTimeTag(decoded)) text = decoded;
  }
  text = cleanText(text);
  if (!hasTimeTag(text)) throw new Error('秋叶音乐暂未找到带时间轴的歌词');
  return text.slice(0, MAX_LYRIC_LENGTH);
}

function eapiParams(apiPath, data) {
  const text = JSON.stringify(data);
  const digest = createHash('md5').update(`nobody${apiPath}use${text}md5forencrypt`).digest('hex');
  const message = `${apiPath}-36cd479b6b5-${text}-36cd479b6b5-${digest}`;
  const cipher = createCipheriv('aes-128-ecb', Buffer.from('e82ckenh8dichen8'), null);
  cipher.setAutoPadding(true);
  return Buffer.concat([cipher.update(message, 'utf8'), cipher.final()]).toString('hex').toUpperCase();
}

function normalizeWyLyric(text) {
  return cleanText(String(text ?? '')).replace(/\[(\d{2}:\d{2}):(\d{2})\]/g, '[$1.$2]');
}

async function fetchWyLyric(raw, options) {
  const id = raw.songmid ?? raw.id;
  if (!id) throw new Error('缺少云朵音乐歌曲 ID');
  const apiPath = '/api/song/lyric/v1';
  const data = { id, cp: false, tv: 0, lv: 0, rv: 0, kv: 0, yv: 0, ytv: 0, yrv: 0 };
  const params = eapiParams(apiPath, data);
  const body = await requestJson('https://interface3.music.163.com/eapi/song/lyric/v1', {
    ...options,
    method: 'POST',
    headers: {
      'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.3112.90 Safari/537.36',
      Origin: 'https://music.163.com',
      Referer: 'https://music.163.com/',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ params }).toString(),
  });
  if (Number(body?.code) !== 200 || !body?.lrc?.lyric) throw new Error('云朵音乐暂未返回歌词');
  const lyric = normalizeWyLyric(body.lrc.lyric);
  if (!hasTimeTag(lyric)) throw new Error('云朵音乐暂未返回带时间轴的歌词');
  return lyric.slice(0, MAX_LYRIC_LENGTH);
}

async function fetchMgLyric(raw, options) {
  const url = normalizeImageUrl(raw.lrcUrl || raw.lrc_url);
  if (!url) throw new Error('蜜糖音乐暂未提供可用歌词地址');
  const text = await requestText(url, {
    ...options,
    headers: {
      Referer: 'https://app.c.nf.migu.cn/',
      'User-Agent': MG_UA,
      channel: '0146921',
    },
  });
  const lyric = cleanText(decodeEntities(text));
  if (!hasTimeTag(lyric)) throw new Error('蜜糖音乐暂未返回带时间轴的歌词');
  return lyric.slice(0, MAX_LYRIC_LENGTH);
}

/** 获取 LX 曲目的 LRC 歌词；失败时抛出带平台原因的错误，由引擎转成界面的提示。 */
export async function fetchLxLyric(provider, raw, options = {}) {
  const source = String(provider ?? raw?.source ?? '').toLowerCase();
  if (!raw || typeof raw !== 'object') throw new Error('歌曲缺少音源附加信息，请重新搜索');
  const normalized = { fetchImpl: globalThis.fetch, timeoutMs: DEFAULT_TIMEOUT, ...options };
  switch (source) {
    case 'kw': return fetchKwLyric(raw, normalized);
    case 'kg': return fetchKgLyric(raw, normalized);
    case 'tx': return fetchTxLyric(raw, normalized);
    case 'wy': return fetchWyLyric(raw, normalized);
    case 'mg': return fetchMgLyric(raw, normalized);
    default: throw new Error(`暂不支持 ${source || '该平台'} 的歌词`);
  }
}
