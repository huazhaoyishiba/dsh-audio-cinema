// 酷我音乐首页：页面内嵌 window.__NUXT__ 数据，包含五个榜单（首页只给每个 8 首）以及官方精选歌单入口；
// 歌单详情页同样是 SSR 页面，可解析前 20 首曲目；榜单分类再走公开的 kbangserver 接口取前 20 首（song_duration 为完整时长，
// 首页/接口给的 duration 是试听片段长度），并用 artistpicserver 补取封面。全部公开接口，不依赖需要 CSRF 的站内 API。
import vm from 'node:vm';
import { upstreamJson, UpstreamError } from '../upstream.mjs';
import { fetchKwPic } from './lx-media.mjs';

const HOME_URL = 'https://www.kuwo.cn/';
const PLAYLIST_URL = 'https://www.kuwo.cn/playlist_detail/';
const CHART_URL = 'https://kbangserver.kuwo.cn/ksong.s';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const MAX_ITEMS = 30;
/** 榜单分类一次展示的曲目数（首页 NUXT 只有 8 首，kbangserver 接口一页最多可取 30 首）。 */
export const KUWO_CHART_LIMIT = 20;

function cleanText(value) {
  return String(value ?? '').replace(/<[^>]*>/g, '').replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").trim();
}

function httpsUrl(value) {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('//')) return `https:${raw}`;
  if (/^http:\/\//i.test(raw)) return raw.replace(/^http:\/\//i, 'https://');
  return /^https:\/\//i.test(raw) ? raw : '';
}

/** 把页面里的歌曲对象整理成 LX 脚本可识别的 kw 音乐信息。 */
function toLxItem(song) {
  if (!song || typeof song !== 'object') return null;
  const name = cleanText(song.name);
  if (!name) return null;
  const fromMusicId = String(song.musicrid ?? '').replace(/^MUSIC_/i, '');
  const rawRid = song.rid ?? (fromMusicId || song.id);
  const rid = Number(rawRid);
  if (!Number.isSafeInteger(rid) || rid <= 0) return null;
  const cover = httpsUrl(song.albumpic || song.pic || song.pic120 || '');
  // kbangserver 的 duration 是试听片段（几十秒），song_duration 才是整首时长；NUXT 条目只有完整 duration。
  const interval = Math.round(Math.max(Number(song.duration) || 0, Number(song.song_duration) || 0));
  return {
    singer: cleanText(song.artist),
    name,
    albumName: cleanText(song.album),
    albumId: String(song.albumid ?? ''),
    source: 'kw',
    interval: Math.max(0, interval),
    songmid: String(rid),
    rid,
    img: cover,
    lrc: null,
    types: [{ type: '128k' }, { type: '320k' }],
    _types: { '128k': {}, '320k': {} },
    typeUrl: {},
  };
}

function toItems(musicList) {
  if (!Array.isArray(musicList)) return [];
  // 数据来自 vm 沙箱的不同 realm，用 Array.from 转回宿主数组，避免跨 realm 原型干扰后续断言与序列化。
  return Array.from(musicList, (song) => toLxItem(song)).filter(Boolean).slice(0, MAX_ITEMS);
}

/** 解析页面里的 window.__NUXT__ 对象。 */
function readNuxt(html) {
  if (typeof html !== 'string' || !html.includes('window.__NUXT__')) throw new Error('蜗牛音乐页面格式异常');
  const marker = 'window.__NUXT__=';
  const start = html.indexOf(marker);
  const end = html.indexOf('</script>', start);
  const code = html.slice(start + marker.length, end < 0 ? html.length : end).trim().replace(/;\s*$/, '');
  const sandbox = { window: {} };
  vm.runInNewContext(`window.__NUXT__=${code}`, sandbox, {
    timeout: 2000,
    contextCodeGeneration: { strings: false, wasm: false },
  });
  return sandbox.window && sandbox.window.__NUXT__;
}

function parseCharts(pages) {
  const page = pages.find((entry) => entry && Array.isArray(entry.bang));
  const bang = Array.isArray(page?.bang) ? page.bang : [];
  const charts = [];
  for (const chart of bang) {
    if (!chart || typeof chart !== 'object') continue;
    const id = String(chart.id ?? chart.bangId ?? '').trim();
    const name = cleanText(chart.name);
    if (!id || !name) continue;
    const items = toItems(chart.musicList);
    if (!items.length) continue;
    charts.push({ id: id.slice(0, 32), name: name.slice(0, 40), items });
  }
  return charts.slice(0, 20);
}

/** 从酷我首页 HTML 中解析榜单、歌单入口与 Banner 歌单（纯函数，便于测试）。 */
export function parseKuwoHome(html) {
  const nuxt = readNuxt(html);
  const pages = Array.isArray(nuxt?.data) ? nuxt.data : [];
  const charts = parseCharts(pages);
  const playlists = [];
  const seen = new Set();
  const addPlaylist = (rawId, rawName, extra = {}) => {
    const id = String(rawId ?? '').trim();
    const name = cleanText(rawName);
    if (!/^\d{1,20}$/.test(id) || !name || seen.has(id)) return;
    seen.add(id);
    playlists.push({
      id,
      name: name.slice(0, 60),
      total: Math.max(0, Math.round(Number(extra.total) || 0)),
      cover: httpsUrl(extra.cover || ''),
    });
  };
  for (const page of pages) {
    if (!page || typeof page !== 'object') continue;
    const list = Array.isArray(page.playlist?.list) ? page.playlist.list : [];
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      addPlaylist(item.id, item.name, { total: item.total, cover: item.img || item.img300 || item.img500 });
    }
    const banners = Array.isArray(page.banners) ? page.banners : [];
    for (const banner of banners) {
      if (!banner || typeof banner !== 'object') continue;
      const match = String(banner.url ?? '').match(/playlist_detail\/(\d{1,20})/);
      if (match) addPlaylist(match[1], banner.newPicText || banner.name);
    }
  }
  return { charts, playlists: playlists.slice(0, 30) };
}

/** 兼容旧调用：只返回首页榜单。 */
export function parseKuwoCharts(html) {
  return parseKuwoHome(html).charts;
}

/** 解析酷我榜单接口（kbangserver）返回的 JSON：musiclist 里 id 即歌曲 rid，song_duration 为完整时长（纯函数，便于测试）。 */
export function parseKuwoChart(data, limit = KUWO_CHART_LIMIT) {
  const list = Array.isArray(data?.musiclist) ? data.musiclist : (Array.isArray(data?.musicList) ? data.musicList : []);
  const max = Math.max(1, Math.min(MAX_ITEMS, Math.round(Number(limit) || KUWO_CHART_LIMIT)));
  return toItems(list).slice(0, max);
}

/** 从酷我歌单详情页 HTML 解析歌单信息与首屏曲目（纯函数）。 */
export function parseKuwoPlaylist(html, idHint = '') {
  const nuxt = readNuxt(html);
  if (!nuxt || typeof nuxt !== 'object') throw new Error('蜗牛音乐歌单页面格式异常');
  const pages = Array.isArray(nuxt.data) ? nuxt.data : [];
  const page = pages.find((entry) => entry && entry.playListInfo && typeof entry.playListInfo === 'object');
  const info = page?.playListInfo;
  if (!info) throw new Error('蜗牛音乐歌单页面格式异常');
  const id = String(info.id ?? idHint ?? '').trim();
  const name = cleanText(info.name);
  const items = toItems(info.musicList);
  return { id: id.slice(0, 32), name: name.slice(0, 60), total: Math.max(0, Math.round(Number(info.total) || 0)), items };
}

async function fetchPage(url, { fetchImpl = globalThis.fetch, timeoutMs = 10000, referer = HOME_URL, accept = 'text/html,application/xhtml+xml' } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: accept,
        Referer: referer,
      },
    });
    if (!response || !response.ok) throw new Error(`HTTP ${response?.status ?? '无响应'}`);
    return await response.text();
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('请求超时');
    throw error instanceof Error ? error : new Error('网络错误');
  } finally {
    clearTimeout(timer);
  }
}

/** 拉取酷我首页，返回榜单与精选歌单入口；失败时抛出带中文说明的错误。 */
export async function fetchKuwoHome(options = {}) {
  const html = await fetchPage(HOME_URL, options);
  const home = parseKuwoHome(html);
  if (!home.charts.length && !home.playlists.length) throw new Error('榜单暂无数据');
  return home;
}

/** 兼容旧调用：只拉取并返回首页榜单。 */
export async function fetchKuwoCharts(options = {}) {
  const { charts } = await fetchKuwoHome(options);
  if (!charts.length) throw new Error('榜单暂无数据');
  return charts;
}

async function fillChartCovers(items, { fetchImpl, timeoutMs }) {
  let cursor = 0;
  const worker = async () => {
    while (cursor < items.length) {
      const item = items[cursor];
      cursor += 1;
      if (item.img || !item.songmid) continue;
      try {
        const img = await fetchKwPic(item.songmid, { fetchImpl, timeoutMs });
        if (img) item.img = img;
      } catch {
        // 单条封面缺失不影响榜单加载，界面会回退成音符占位图。
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, items.length) }, () => worker()));
}

/** 拉取单个榜单前 limit 首（默认 20 首）并为缺封面的曲目补取封面；条目结构与首页榜单一致（interval 取整首时长）。 */
export async function fetchKuwoChart(bangId, { fetchImpl = globalThis.fetch, timeoutMs = 10000, limit = KUWO_CHART_LIMIT, withCovers = true } = {}) {
  const target = String(bangId ?? '').trim();
  if (!/^\d{1,20}$/.test(target)) throw new Error('榜单编号无效');
  const count = Math.max(1, Math.min(MAX_ITEMS, Math.round(Number(limit) || KUWO_CHART_LIMIT)));
  const url = `${CHART_URL}?from=pc&fmt=json&pn=0&rn=${count}&type=bang&data=content&id=${target}`;
  const text = await fetchPage(url, { fetchImpl, timeoutMs, referer: HOME_URL, accept: 'application/json, text/plain, */*' });
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('榜单返回格式异常'); }
  const items = parseKuwoChart(data, count);
  if (!items.length) throw new Error('榜单暂无曲目');
  if (withCovers) await fillChartCovers(items, { fetchImpl, timeoutMs: Math.min(Number(timeoutMs) || 5000, 4000) });
  return { id: target, name: cleanText(data.name), items };
}

/** 拉取某个酷我歌单详情页并解析首屏 20 首曲目。 */
export async function fetchKuwoPlaylist(id, { fetchImpl = globalThis.fetch, timeoutMs = 12000 } = {}) {
  const target = String(id ?? '').trim();
  if (!/^\d{1,20}$/.test(target)) throw new Error('歌单编号无效');
  const html = await fetchPage(`${PLAYLIST_URL}${target}`, {
    fetchImpl, timeoutMs, referer: `${PLAYLIST_URL}${target}`,
  });
  const playlist = parseKuwoPlaylist(html, target);
  if (!playlist.items.length) throw new Error('歌单暂无曲目');
  return playlist;
}

/** 分类接口返回的歌单没有创建日期，保留原始编号与播放量供界面排序。 */
export async function fetchKuwoPlaylists({ id, page }, { fetchImpl, timeoutMs }) {
  const url = 'https://wapi.kuwo.cn/api/pc/classify/playlist/getTagPlayList?' + new URLSearchParams({ id, pn: page, rn: 80 });
  const result = await upstreamJson(fetchImpl, url, { timeoutMs });
  const list = result?.data?.data;
  if (!Array.isArray(list)) throw new UpstreamError('酷我歌单列表格式异常');
  const unique = new Map();
  for (const entry of list) {
    const key = String(entry?.id ?? '');
    const name = cleanText(entry?.name).slice(0, 200);
    if (!/^[1-9]\d{0,19}$/.test(key) || !name) continue;
    unique.set(key, {
      id: key, name, creator: cleanText(entry.uname).slice(0, 100), cover: httpsUrl(entry.img),
      total: Math.max(0, Math.floor(Number(entry.total) || 0)),
      plays: Math.max(0, Math.floor(Number(entry.listencnt) || 0)),
    });
  }
  return [...unique.values()];
}

export async function fetchKuwoPlaylistPage({ id, page }, { fetchImpl, timeoutMs }) {
  const params = new URLSearchParams({
    op: 'getlistinfo', pid: id, pn: page - 1, rn: MAX_ITEMS, encode: 'utf8', keyset: 'pl2012',
    identity: 'kuwo', pcmp4: 1, vipver: 'MUSIC_9.1.1.2_BCS2', newver: 1,
  });
  const data = await upstreamJson(fetchImpl, 'https://nplserver.kuwo.cn/pl.svc?' + params, { timeoutMs });
  if (!Array.isArray(data?.musiclist)) throw new UpstreamError('酷我歌单曲目格式异常');
  const items = toItems(data.musiclist);
  return { items, hasMore: items.length > 0 && page * MAX_ITEMS < Number(data.total) };
}
