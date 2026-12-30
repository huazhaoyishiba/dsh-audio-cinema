// 各搜索平台的热门推荐（榜单）数据源：酷狗、QQ音乐、网易云音乐。
// 返回落雪结构的条目（与 lx-sdk.mjs 搜索输出一致），由 engine 经 lxItemToTrack 转成歌曲条目。
// 酷我（kw）的首页歌单/榜单在 kuwo-charts.mjs，不走这里。
import { upstreamText } from '../upstream.mjs';
import { eapiParams, formatPlayTime, formatSingerName, sizeFormate } from './lx-sdk.mjs';

export const CHART_LIMIT = 20;
const MAX_ITEMS = 30;
const MAX_BYTES = 4 * 1024 * 1024;
const KG_UA = 'Mozilla/5.0 (Windows NT 6.1; WOW64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/69.0.3497.100 Safari/537.36';
const TX_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const WY_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.3112.90 Safari/537.36';

/** 酷狗榜单（m.kugou.com/rank/list 实测可取，取歌走 mobilecdn.kugou.com 的 rank/song）。 */
export const KG_CHARTS = [
  { id: '8888', name: 'TOP500' },
  { id: '6666', name: '飙升榜' },
  { id: '74534', name: '新歌榜' },
  { id: '31308', name: '内地榜' },
  { id: '31310', name: '欧美榜' },
  { id: '33165', name: '粤语金曲榜' },
  { id: '82831', name: '网络热歌榜' },
  { id: '85897', name: '国潮音乐榜' },
  { id: '51341', name: '民谣榜' },
  { id: '52144', name: '短视频热歌榜' },
];

/** QQ音乐巅峰榜（c.y.qq.com 的 fcg_v8_toplist_cp.fcg，topid 与榜单名一一对应）。 */
export const TX_CHARTS = [
  { id: '26', name: '热歌榜' },
  { id: '27', name: '新歌榜' },
  { id: '62', name: '飙升榜' },
  { id: '4', name: '流行指数' },
  { id: '3', name: '欧美榜' },
  { id: '5', name: '内地榜' },
  { id: '60', name: '抖音热歌榜' },
  { id: '65', name: '国风热歌榜' },
  { id: '16', name: '韩国榜' },
  { id: '17', name: '日本榜' },
];

export const PROVIDER_CHART_IDS = ['kg', 'tx', 'wy'];

function cleanText(value) {
  if (value === undefined || value === null) return '';
  return String(value).replace(/\s+/g, ' ').trim();
}

function httpsUrl(value) {
  let url = cleanText(value);
  if (!url) return '';
  if (/^http:\/\//i.test(url)) url = `https://${url.slice(7)}`;
  return /^https:\/\//i.test(url) ? url : '';
}

function clampLimit(limit) {
  const value = Number(limit);
  if (!Number.isFinite(value)) return CHART_LIMIT;
  return Math.max(1, Math.min(MAX_ITEMS, Math.floor(value)));
}

function readChartId(value, label) {
  const id = cleanText(value);
  if (!/^\d{1,20}$/.test(id)) throw new Error(`${label}编号无效`);
  return id;
}

function parseJson(text, label) {
  try { return JSON.parse(text); }
  catch { throw new Error(`${label}榜单返回格式异常`); }
}

function buildTypes(candidates, fallback) {
  const types = [];
  const _types = {};
  for (const entry of candidates) {
    types.push({ type: entry.type, size: entry.size ?? '' });
    _types[entry.type] = { size: entry.size ?? '', ...(entry.hash ? { hash: entry.hash } : {}) };
  }
  if (fallback && !types.length) {
    types.push({ type: '128k', size: '' });
    _types['128k'] = { size: '' };
  }
  return { types, _types };
}

/** 酷狗 rank/song 响应 → 落雪结构条目（保留 hash/音质 hash 等 LX 脚本需要的字段）。 */
export function parseKgChart(data, limit = CHART_LIMIT) {
  const info = Array.isArray(data?.data?.info) ? data.data.info : [];
  const max = clampLimit(limit);
  const items = [];
  for (const song of info) {
    if (!song || typeof song !== 'object') continue;
    const hash = cleanText(song.hash);
    const name = cleanText(song.songname || (() => {
      const parts = cleanText(song.filename).split(' - ');
      return parts.length > 1 ? parts.slice(1).join(' - ') : cleanText(song.filename);
    })());
    if (!hash || !name) continue;
    const duration = Number(song.duration) || 0;
    const candidates = [];
    if (Number(song.filesize) > 0) candidates.push({ type: '128k', size: sizeFormate(song.filesize), hash });
    if (cleanText(song['320hash']) && Number(song['320filesize']) > 0) candidates.push({ type: '320k', size: sizeFormate(song['320filesize']), hash: cleanText(song['320hash']) });
    if (cleanText(song.sqhash) && Number(song.sqfilesize) > 0) candidates.push({ type: 'flac', size: sizeFormate(song.sqfilesize), hash: cleanText(song.sqhash) });
    const { types, _types } = buildTypes(candidates, true);
    const unionCover = cleanText(song.trans_param?.union_cover);
    const img = httpsUrl(unionCover ? unionCover.replace('{size}', '400') : song.imgurl);
    const authors = Array.isArray(song.authors) ? song.authors : [];
    let singer = authors.map((author) => cleanText(author?.author_name)).filter(Boolean).join('、');
    if (!singer) {
      // 个别曲目 authors 为空，退回 filename 的 "歌手 - 歌名" 前缀。
      const parts = cleanText(song.filename).split(' - ');
      if (parts.length > 1) singer = parts[0];
    }
    items.push({
      singer,
      name: name.slice(0, 300),
      albumName: cleanText(song.album_name || song.albumName),
      albumId: String(song.album_id ?? ''),
      songmid: String(song.audio_id ?? ''),
      albumAudioId: song.album_audio_id ?? '',
      source: 'kg',
      interval: formatPlayTime(duration),
      _interval: duration,
      hash,
      img: img.slice(0, 2000),
      lrc: null,
      types,
      _types,
      typeUrl: {},
    });
    if (items.length >= max) break;
  }
  return items;
}

export async function fetchKgChart(rankId, { fetchImpl = globalThis.fetch, timeoutMs = 10000, limit = CHART_LIMIT } = {}) {
  const id = readChartId(rankId, '酷狗榜单');
  const count = clampLimit(limit);
  // HTTP 而非 HTTPS：mobilecdn.kugou.com 的证书对不上（ERR_TLS_CERT_ALTNAME_INVALID）。
  const url = `http://mobilecdn.kugou.com/api/v3/rank/song?rankid=${id}&page=1&pagesize=${count}&version=9108&plat=0&with_res_tag=0`;
  const text = await upstreamText(fetchImpl, url, {
    headers: { 'User-Agent': KG_UA, Accept: 'application/json, text/plain, */*', Referer: 'https://m.kugou.com/' },
    timeoutMs,
    maxBytes: MAX_BYTES,
  });
  const data = parseJson(text, '酷狗');
  if (data?.err_code !== undefined && Number(data.err_code) !== 0) throw new Error(`酷狗榜单返回异常（${data.err_code}）`);
  return parseKgChart(data, count);
}

/** QQ音乐 topid 响应 → 落雪结构条目（data 里带 songmid/strMediaMid/各档位大小/歌手数组）。 */
export function parseTxChart(data, limit = CHART_LIMIT) {
  const list = Array.isArray(data?.songlist) ? data.songlist : [];
  const max = clampLimit(limit);
  const items = [];
  for (const entry of list) {
    const song = entry?.data && typeof entry.data === 'object' ? entry.data : entry;
    if (!song || typeof song !== 'object') continue;
    const songmid = cleanText(song.songmid || song.mid);
    const name = cleanText(song.songname || song.title);
    if (!songmid || !name) continue;
    const mediaMid = cleanText(song.strMediaMid || song.media_mid || songmid);
    const candidates = [];
    if (Number(song.size128) > 0) candidates.push({ type: '128k', size: sizeFormate(song.size128) });
    if (Number(song.size320) > 0) candidates.push({ type: '320k', size: sizeFormate(song.size320) });
    if (Number(song.sizeflac) > 0) candidates.push({ type: 'flac', size: sizeFormate(song.sizeflac) });
    const { types, _types } = buildTypes(candidates, true);
    const albumMid = cleanText(song.albummid);
    const singerMid = Array.isArray(song.singer) ? cleanText(song.singer[0]?.mid) : '';
    const img = albumMid && albumMid !== '空'
      ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg`
      : (singerMid ? `https://y.gtimg.cn/music/photo_new/T001R300x300M000${singerMid}.jpg` : '');
    items.push({
      singer: formatSingerName(song.singer, 'name'),
      name: name.slice(0, 300),
      albumName: cleanText(song.albumname),
      albumId: albumMid,
      source: 'tx',
      interval: formatPlayTime(song.interval),
      songId: song.songid,
      albumMid,
      strMediaMid: mediaMid,
      songmid,
      img: img.slice(0, 2000),
      lrc: null,
      types,
      _types,
      typeUrl: {},
    });
    if (items.length >= max) break;
  }
  return items;
}

export async function fetchTxChart(topId, { fetchImpl = globalThis.fetch, timeoutMs = 10000, limit = CHART_LIMIT } = {}) {
  const id = readChartId(topId, 'QQ音乐榜单');
  const count = clampLimit(limit);
  const url = 'https://c.y.qq.com/v8/fcg-bin/fcg_v8_toplist_cp.fcg'
    + `?topid=${id}&format=json&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=0&tpl=3&page=detail&type=top&song_begin=0&song_num=${count}`;
  const text = await upstreamText(fetchImpl, url, {
    headers: { 'User-Agent': TX_UA, Accept: 'application/json, text/plain, */*', Referer: 'https://y.qq.com/' },
    timeoutMs,
    maxBytes: MAX_BYTES,
  });
  const data = parseJson(text, 'QQ音乐');
  if (Number(data?.code) !== 0) throw new Error(`QQ音乐榜单返回异常（${data?.code ?? '未知'}）`);
  const listName = cleanText(data?.topinfo?.ListName);
  return { name: listName, items: parseTxChart(data, count) };
}

async function wyEapi(apiPath, data, { fetchImpl, timeoutMs }) {
  const params = eapiParams(apiPath, data);
  const text = await upstreamText(fetchImpl, 'https://interface.music.163.com/eapi/batch', {
    method: 'POST',
    headers: { 'User-Agent': WY_UA, Origin: 'https://music.163.com', Referer: 'https://music.163.com/', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ params }).toString(),
    timeoutMs,
    maxBytes: MAX_BYTES,
  });
  return parseJson(text, '网易云');
}

/** 网易云榜单列表（eapi /api/toplist）→ [{id,name}]，最多 20 个。 */
export function parseWyToplist(payload) {
  const list = Array.isArray(payload?.list) ? payload.list : [];
  const out = [];
  const seen = new Set();
  for (const entry of list) {
    const id = cleanText(entry?.id);
    const name = cleanText(entry?.name);
    if (!/^\d{1,20}$/.test(id) || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, name: name.slice(0, 40) });
    if (out.length >= 20) break;
  }
  return out;
}

/** 网易云歌单详情（eapi /api/playlist/detail）→ 落雪结构条目。 */
export function parseWyChart(payload, limit = CHART_LIMIT) {
  const result = payload?.result && typeof payload.result === 'object' ? payload.result : payload;
  const tracks = Array.isArray(result?.tracks) ? result.tracks
    : (Array.isArray(payload?.playlist?.tracks) ? payload.playlist.tracks : []);
  const max = clampLimit(limit);
  const items = [];
  for (const song of tracks) {
    if (!song || typeof song !== 'object') continue;
    const id = song.id ?? song.songmid;
    const name = cleanText(song.name);
    if (id === undefined || id === null || id === '' || !name) continue;
    const ar = Array.isArray(song.ar) ? song.ar : (Array.isArray(song.artists) ? song.artists : []);
    const al = song.al ?? song.album ?? {};
    const duration = (Number(song.dt) || Number(song.duration) || 0) / 1000;
    const { types, _types } = buildTypes([{ type: '128k', size: '' }, { type: '320k', size: '' }], true);
    items.push({
      singer: ar.map((item) => cleanText(item?.name)).filter(Boolean).join('、'),
      name: name.slice(0, 300),
      albumName: cleanText(al.name),
      albumId: al.id ?? '',
      source: 'wy',
      interval: formatPlayTime(duration),
      songmid: id,
      img: httpsUrl(al.picUrl).slice(0, 2000),
      lrc: null,
      types,
      _types,
      typeUrl: {},
    });
    if (items.length >= max) break;
  }
  return items;
}

async function fetchWyCharts(category, { fetchImpl, timeoutMs, limit }) {
  const top = parseWyToplist(await wyEapi('/api/toplist', {}, { fetchImpl, timeoutMs }));
  if (!top.length) throw new Error('榜单暂无数据');
  const wanted = cleanText(category);
  const chart = top.find((item) => item.id === wanted) ?? top[0];
  const payload = await wyEapi('/api/playlist/detail', { id: Number(chart.id), n: 30, s: 0 }, { fetchImpl, timeoutMs });
  const items = parseWyChart(payload, limit);
  if (!items.length) throw new Error('榜单暂无曲目');
  return { provider: 'wy', categories: top, category: chart.id, items };
}

/**
 * 取某个平台的热门推荐（榜单）。
 * - kg / tx：固定分类（KG_CHARTS / TX_CHARTS），category 不在列表里时回落第一个分类；
 * - wy：先取 /api/toplist 作为分类，再取选中分类的 /api/playlist/detail。
 * 返回 { provider, categories, category, items }；items 是落雪结构，条数 ≤ limit。
 */
export async function fetchProviderCharts(provider, { category = '', fetchImpl = globalThis.fetch, timeoutMs = 10000, limit = CHART_LIMIT } = {}) {
  const count = clampLimit(limit);
  const wanted = cleanText(category);
  if (provider === 'kg') {
    const chart = KG_CHARTS.find((item) => item.id === wanted) ?? KG_CHARTS[0];
    const items = await fetchKgChart(chart.id, { fetchImpl, timeoutMs, limit: count });
    if (!items.length) throw new Error('榜单暂无曲目');
    return { provider, categories: KG_CHARTS, category: chart.id, items };
  }
  if (provider === 'tx') {
    const chart = TX_CHARTS.find((item) => item.id === wanted) ?? TX_CHARTS[0];
    const result = await fetchTxChart(chart.id, { fetchImpl, timeoutMs, limit: count });
    if (!result.items.length) throw new Error('榜单暂无曲目');
    return { provider, categories: TX_CHARTS, category: chart.id, items: result.items };
  }
  if (provider === 'wy') return fetchWyCharts(wanted, { fetchImpl, timeoutMs, limit: count });
  throw new Error(`暂不支持该平台的推荐：${cleanText(provider) || '未知'}`);
}
