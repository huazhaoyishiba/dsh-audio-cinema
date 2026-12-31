// 内置曲库搜索：按落雪音乐（lx-music-desktop 2.x，Apache-2.0）五个平台适配器的请求与解析规则移植，
// 只用于在落雪自定义源之外补足「搜索」这一步；播放地址仍由用户导入的 LX 脚本解析。
// 移植来源：lx-music-desktop 2.x 的 src/renderer/utils/musicSdk/{kw,kg,tx,wy,mg}/musicSearch.js 及其 utils/crypto。
// 出处与修改说明见随包 NOTICE；原项目版权归 lx-music-desktop contributors 所有（Apache-2.0）。
import { createHash, createCipheriv } from 'node:crypto';
import { UpstreamError, upstreamText } from '../upstream.mjs';
import { parseDuration, sanitizeRaw } from '../template.mjs';
import { fetchKwPic } from './lx-media.mjs';

export const LX_SEARCH_PROVIDERS = ['kw', 'kg', 'tx', 'wy', 'mg'];
const MAX_SEARCH_BYTES = 8 * 1024 * 1024;
const DEFAULT_LIMITS = { kw: 30, kg: 30, tx: 50, wy: 30, mg: 20 };

const decodeMap = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', middot: '·', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’' };

/** 解码上游返回的 HTML 实体（只做字符还原，不执行任何内容）。 */
export function decodeName(value) {
  if (value === undefined || value === null) return '';
  return String(value).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      try { return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole; } catch { return whole; }
    }
    return decodeMap[body.toLowerCase()] ?? whole;
  });
}

export function formatPlayTime(seconds) {
  if (seconds === undefined || seconds === null || seconds === '') return '';
  const total = Number(seconds);
  if (!Number.isFinite(total) || total < 0) return '';
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function sizeFormate(size) {
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = Number(size);
  if (!Number.isFinite(value) || value <= 0) return '';
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
  return `${value.toFixed(2)}${units[unit]}`;
}

export function formatSingerName(singers, key = 'name') {
  if (!Array.isArray(singers)) return '';
  return singers.map((item) => item?.[key]).filter((name) => typeof name === 'string' && name.trim() !== '').join('、');
}

export function md5(str) {
  return createHash('md5').update(str).digest('hex');
}

function parseJson(text, name) {
  try { return JSON.parse(text); }
  catch { throw new UpstreamError(`${name}搜索返回的不是合法 JSON`); }
}

function toTypes(list, push) {
  const types = [];
  const _types = {};
  for (const entry of list) {
    if (!entry) continue;
    push(entry, types, _types);
  }
  return { types, _types };
}

const KW_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/69.0.3497.100 Safari/537.36';
const KG_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/69.0.3497.100 Safari/537.36';
const WY_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/60.0.3112.90 Safari/537.36';
const MG_UA = 'Mozilla/5.0 (Linux; U; Android 11.0.0; zh-cn; MI 11 Build/OPR1.170623.032) AppleWebKit/534.30 (KHTML, like Gecko) Version/4.0 Mobile Safari/534.30';

const QUALITY_BY_BITRATE = { 4000: 'flac24bit', 2000: 'flac', 320: '320k', 128: '128k' };

async function fillKwCovers(list, ctx) {
  let cursor = 0;
  const worker = async () => {
    while (cursor < list.length) {
      const item = list[cursor];
      cursor += 1;
      if (!item.songmid || ctx.signal?.aborted) continue;
      try {
        const img = await fetchKwPic(item.songmid, {
          fetchImpl: ctx.fetchImpl,
          timeoutMs: Math.min(Number(ctx.timeoutMs) || 5000, 4000),
          signal: ctx.signal,
        });
        if (img) item.img = img;
      } catch {
        // 单条封面缺失不影响搜索结果，播放时还会再尝试补取。
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, list.length) }, () => worker()));
}

async function searchKw(keyword, page, limit, ctx) {
  const url = `http://search.kuwo.cn/r.s?client=kt&all=${encodeURIComponent(keyword)}&pn=${page - 1}&rn=${limit}&uid=794762570&ver=kwplayer_ar_9.2.2.1&vipver=1&show_copyright_off=1&newver=1&ft=music&cluster=0&strategy=2012&encoding=utf8&rformat=json&vermerge=1&mobi=1&issubtitle=1`;
  let result = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const text = await upstreamText(ctx.fetchImpl, url, { headers: { 'User-Agent': KW_UA }, timeoutMs: ctx.timeoutMs, maxBytes: MAX_SEARCH_BYTES, signal: ctx.signal });
    result = parseJson(text, '蜗牛音乐');
    if (!(String(result?.TOTAL) !== '0' && String(result?.SHOW) === '0')) break;
  }
  if (!result) throw new UpstreamError('蜗牛音乐搜索失败');
  const rawList = Array.isArray(result.abslist) ? result.abslist : [];
  const list = [];
  for (const info of rawList) {
    if (!info || !info.MUSICRID) continue;
    const minfo = typeof info.N_MINFO === 'string' ? info.N_MINFO : '';
    if (!minfo) continue;
    const found = [];
    for (const entry of minfo.split(';')) {
      const match = entry.match(/level:(\w+),bitrate:(\d+),format:(\w+),size:([\w.]+)/);
      if (!match) continue;
      const type = QUALITY_BY_BITRATE[Number(match[2])];
      if (!type) continue;
      found.push({ type, size: match[4] });
    }
    if (found.length === 0) continue;
    const { types, _types } = toTypes(found, (entry, ts, map) => { ts.push({ type: entry.type, size: entry.size }); map[entry.type] = { size: entry.size }; });
    types.reverse();
    const duration = parseInt(info.DURATION, 10) || 0;
    list.push({
      songmid: String(info.MUSICRID).replace('MUSIC_', ''),
      name: decodeName(info.SONGNAME),
      singer: decodeName(info.ARTIST).replace(/&/g, '、'),
      albumName: decodeName(info.ALBUM),
      albumId: decodeName(info.ALBUMID),
      source: 'kw',
      interval: formatPlayTime(duration),
      img: null,
      lrc: null,
      types,
      _types,
      typeUrl: {},
    });
  }
  if (ctx.covers && list.length > 0) await fillKwCovers(list, ctx);
  const total = parseInt(result.TOTAL, 10) || 0;
  return { list, total, allPage: Math.ceil(total / limit), limit };
}

async function searchKg(keyword, page, limit, ctx) {
  const url = `http://songsearch.kugou.com/song_search_v2?platform=AndroidFilter&iscorrection=1&keyword=${encodeURIComponent(keyword)}&hifiquality=0&pagesize=${limit}&PrivilegeFilter=0&page=${page}`;
  const text = await upstreamText(ctx.fetchImpl, url, { headers: { 'User-Agent': KG_UA }, timeoutMs: ctx.timeoutMs, maxBytes: MAX_SEARCH_BYTES, signal: ctx.signal });
  const result = parseJson(text, '枸杞音乐');
  // 酷狗 v2 搜索：错误码在顶层（旧版参考里曾包一层 result，这里两种都兼容）。
  const kgError = result?.error_code ?? result?.result?.error_code;
  if (kgError === undefined || Number(kgError) !== 0) {
    throw new UpstreamError(`枸杞音乐搜索失败：${result?.error_msg || result?.result?.error_msg || kgError || '未知错误'}`);
  }
  const rawLists = Array.isArray(result?.data?.lists) ? result.data.lists : [];
  const list = [];
  const seen = new Set();
  for (const group of rawLists) {
    if (!group) continue;
    const items = Array.isArray(group.Grp) && group.Grp.length > 0 ? [group, ...group.Grp] : [group];
    for (const item of items) {
      if (!item) continue;
      const dedupeKey = String(item.Audioid || item.FileHash || `${item.OriSongName ?? item.SongName ?? ''}|${item.Duration ?? ''}`);
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      const candidates = [];
      if (item.FileSize && item.FileHash) candidates.push({ type: '128k', size: sizeFormate(item.FileSize), hash: item.FileHash });
      if (item.HQFileSize && item.HQFileHash) candidates.push({ type: '320k', size: sizeFormate(item.HQFileSize), hash: item.HQFileHash });
      if (item.SQFileSize && item.SQFileHash) candidates.push({ type: 'flac', size: sizeFormate(item.SQFileSize), hash: item.SQFileHash });
      if (item.ResFileSize && item.ResFileHash) candidates.push({ type: 'flac24bit', size: sizeFormate(item.ResFileSize), hash: item.ResFileHash });
      const { types, _types } = toTypes(candidates, (entry, ts, map) => { ts.push({ type: entry.type, size: entry.size, hash: entry.hash }); map[entry.type] = { size: entry.size, hash: entry.hash }; });
      const duration = Number(item.Duration) || 0;
      const suffix = item.Suffix ? ` ${item.Suffix}` : '';
      const unionCover = typeof item.trans_param?.union_cover === 'string'
        ? item.trans_param.union_cover.replace('{size}', '400')
        : '';
      list.push({
        singer: decodeName(formatSingerName(item.Singers, 'name')),
        name: decodeName(`${item.OriSongName ?? item.SongName ?? ''}${suffix}`).trim(),
        albumName: decodeName(item.AlbumName),
        albumId: item.AlbumID ?? '',
        songmid: String(item.Audioid ?? ''),
        albumAudioId: item.MixSongID ?? '',
        source: 'kg',
        interval: formatPlayTime(duration),
        _interval: duration,
        hash: item.FileHash ?? '',
        img: /^https?:\/\//i.test(unionCover) ? unionCover : null,
        lrc: null,
        types,
        _types,
        typeUrl: {},
      });
    }
  }
  const total = parseInt(result?.data?.total, 10) || list.length;
  return { list, total, allPage: Math.ceil(total / limit), limit };
}

export function zzcSign(data) {
  const hash = createHash('sha1').update(data).digest('hex');
  const part1 = [23, 14, 6, 36, 16, 40, 7, 19].map((index) => hash[index]).join('');
  const part2 = [16, 1, 32, 12, 19, 27, 8, 5].map((index) => hash[index]).join('');
  const scramble = [89, 39, 179, 150, 218, 82, 58, 252, 177, 52, 186, 123, 120, 64, 242, 133, 143, 161, 121, 179];
  const bytes = scramble.map((value, index) => value ^ parseInt(hash.slice(index * 2, index * 2 + 2), 16));
  const b64 = Buffer.from(bytes).toString('base64').replace(/[\\/+=]/g, '');
  return `zzc${part1}${b64}${part2}`.toLowerCase();
}

function txSearchId() {
  let id = '';
  while (id.length < 32) id += Math.random().toString(16).slice(2).toUpperCase();
  id = id.slice(0, 32);
  return `${id}${String(Math.floor(Math.random() * 100000)).padStart(5, '0')}`;
}

function txHeaders() {
  return {
    'User-Agent': 'QQMusic 14090508(android 12)',
    'Content-Type': 'application/json',
    Referer: 'https://y.qq.com/',
  };
}

function buildTxPayload(keyword, page, limit) {
  return {
    comm: {
      _channelid: '0', _os_version: '6.2.9200-2', ct: '19', cv: '2151', guid: '1F70E520B2EAA7D25E11760783C53CA9',
      patch: '118', psrf_access_token_expiresAt: 0, psrf_qqaccess_token: '', psrf_qqopenid: '', psrf_qqunionid: '',
      tmeAppID: 'qqmusic', tmeLoginType: 0, uin: '0', wid: '7223299733393904640',
    },
    'music.search.SearchCgiService': {
      module: 'music.search.SearchCgiService',
      method: 'DoSearchForQQMusicDesktop',
      param: { grp: 1, num_per_page: limit, page_num: page, query: keyword, remoteplace: 'txt.newclient.top', search_type: 0, searchid: txSearchId() },
    },
  };
}

async function searchTx(keyword, page, limit, ctx) {
  let lastError = null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const bodyText = JSON.stringify(buildTxPayload(keyword, page, limit));
    const url = `https://u.y.qq.com/cgi-bin/musics.fcg?sign=${zzcSign(bodyText)}`;
    let payload;
    try {
      const text = await upstreamText(ctx.fetchImpl, url, { method: 'POST', headers: txHeaders(), body: bodyText, timeoutMs: ctx.timeoutMs, maxBytes: MAX_SEARCH_BYTES, signal: ctx.signal });
      payload = parseJson(text, '秋叶音乐');
    } catch (error) {
      lastError = error;
      if (ctx.signal?.aborted) break;
      continue;
    }
    const service = payload?.['music.search.SearchCgiService'] ?? payload?.req;
    if (!service || Number(payload.code) !== 0 || Number(service.code) !== 0) {
      lastError = new UpstreamError(`秋叶音乐搜索失败：${service?.message ?? payload?.message ?? payload?.code ?? '响应异常'}`);
      continue;
    }
    const data = service.data ?? {};
    const rawList = Array.isArray(data.body?.song?.list) ? data.body.song.list : (Array.isArray(data.song?.list) ? data.song.list : []);
    const list = [];
    for (const item of rawList) {
      if (!item || !item.file?.media_mid) continue;
      const candidates = [];
      const file = item.file;
      if (file.size_128mp3) candidates.push({ type: '128k', size: sizeFormate(file.size_128mp3) });
      if (file.size_320mp3) candidates.push({ type: '320k', size: sizeFormate(file.size_320mp3) });
      if (file.size_flac) candidates.push({ type: 'flac', size: sizeFormate(file.size_flac) });
      if (file.size_hires) candidates.push({ type: 'flac24bit', size: sizeFormate(file.size_hires) });
      const { types, _types } = toTypes(candidates, (entry, ts, map) => { ts.push({ type: entry.type, size: entry.size }); map[entry.type] = { size: entry.size }; });
      const albumMid = item.album?.mid ?? '';
      const albumName = item.album?.name ?? '';
      const singerMid = Array.isArray(item.singer) && item.singer[0]?.mid;
      const img = albumMid === '' || albumMid === '空'
        ? (singerMid ? `https://y.gtimg.cn/music/photo_new/T001R500x500M000${singerMid}.jpg` : '')
        : `https://y.gtimg.cn/music/photo_new/T002R500x500M000${albumMid}.jpg`;
      list.push({
        singer: formatSingerName(item.singer, 'name'),
        name: item.title ?? '',
        albumName,
        albumId: albumMid,
        source: 'tx',
        interval: item.interval ? formatPlayTime(item.interval) : null,
        songId: item.id,
        albumMid,
        strMediaMid: file.media_mid,
        songmid: item.mid,
        img,
        lrc: null,
        types,
        _types,
        typeUrl: {},
      });
    }
    const total = parseInt(data.meta?.sum ?? data.body?.song?.total ?? list.length, 10) || 0;
    return { list, total, allPage: Math.ceil(total / limit), limit };
  }
  throw lastError ?? new UpstreamError('秋叶音乐搜索失败');
}

/** 网易云 eapi 参数加密（AES-128-ECB + 接口路径校验摘要），返回大写十六进制串。 */
export function eapiParams(apiPath, data) {
  const text = JSON.stringify(data);
  const digest = md5(`nobody${apiPath}use${text}md5forencrypt`);
  const message = `${apiPath}-36cd479b6b5-${text}-36cd479b6b5-${digest}`;
  const cipher = createCipheriv('aes-128-ecb', Buffer.from('e82ckenh8dichen8'), null);
  cipher.setAutoPadding(true);
  return Buffer.concat([cipher.update(message, 'utf8'), cipher.final()]).toString('hex').toUpperCase();
}

async function searchWy(keyword, page, limit, ctx) {
  const apiPath = '/api/search/song/list/page';
  const data = { keyword, needCorrect: '1', channel: 'typing', offset: limit * (page - 1), scene: 'normal', total: page === 1, limit };
  const params = eapiParams(apiPath, data);
  const text = await upstreamText(ctx.fetchImpl, 'https://interface.music.163.com/eapi/batch', {
    method: 'POST',
    headers: { 'User-Agent': WY_UA, Origin: 'https://music.163.com', Referer: 'https://music.163.com/', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ params }).toString(),
    timeoutMs: ctx.timeoutMs,
    maxBytes: MAX_SEARCH_BYTES,
    signal: ctx.signal,
  });
  const payload = parseJson(text, '云朵音乐');
  const result = payload?.result ?? payload;
  if (result?.code !== 200) throw new UpstreamError(`云朵音乐搜索失败：${payload?.message ?? result?.message ?? result?.code ?? '响应异常'}`);
  const resources = Array.isArray(result.data?.resources) ? result.data.resources : [];
  const list = [];
  for (const resource of resources) {
    const song = resource?.baseInfo?.simpleSongData;
    if (!song) continue;
    // eapi/batch 的 simpleSongData 自带 privilege 与各档位文件大小（旧版结构把 privilege 放在外层）。
    const privilege = song.privilege ?? resource.privilege ?? {};
    const maxbr = Number(privilege.maxbr) || 0;
    const candidates = [];
    if (privilege.maxBrLevel === 'hires' && song.hr?.size) candidates.push({ type: 'flac24bit', size: sizeFormate(song.hr.size) });
    if (maxbr >= 999000 && song.sq?.size) candidates.push({ type: 'flac', size: sizeFormate(song.sq.size) });
    if (maxbr >= 320000 && song.h?.size) candidates.push({ type: '320k', size: sizeFormate(song.h.size) });
    if (maxbr >= 128000 && song.l?.size) candidates.push({ type: '128k', size: sizeFormate(song.l.size) });
    const { types, _types } = toTypes(candidates, (entry, ts, map) => { ts.push({ type: entry.type, size: entry.size }); map[entry.type] = { size: entry.size }; });
    types.reverse();
    const ar = Array.isArray(song.ar) ? song.ar : [];
    const al = song.al ?? {};
    list.push({
      singer: ar.map((item) => item?.name).filter(Boolean).join('、'),
      name: song.name ?? '',
      albumName: al.name ?? '',
      albumId: al.id ?? '',
      source: 'wy',
      interval: formatPlayTime((Number(song.dt) || 0) / 1000),
      songmid: song.id,
      img: al.picUrl ?? null,
      lrc: null,
      types,
      _types,
      typeUrl: {},
    });
  }
  const total = parseInt(result.data?.totalCount ?? list.length, 10) || 0;
  return { list, total, allPage: Math.ceil(total / limit), limit };
}

function mgSignature(time, data) {
  const deviceId = '963B7AA0D21511ED807EE5846EC87D20';
  const signatureMd5 = '6cdc72a439cef99a3418d2a78aa28c73';
  return md5(`${data}${signatureMd5}yyapp2d16148780a1dcc7408e06336b98cfd50${deviceId}${time}`);
}

async function searchMg(keyword, page, limit, ctx) {
  const time = Date.now().toString();
  const switchValue = '{"song":1,"album":0,"singer":0,"tagSong":1,"mvSong":0,"bestShow":1,"songlist":0,"lyricSong":0}';
  const query = `isCorrect=0&isCopyright=1&searchSwitch=${encodeURIComponent(switchValue)}&pageSize=${limit}&text=${encodeURIComponent(keyword)}&pageNo=${page}&sort=0&sid=USS`;
  // 注意：咪咕签名签的是关键词明文，而不是整段 query。
  const sign = mgSignature(time, keyword);
  const url = `https://jadeite.migu.cn/music_search/v3/search/searchAll?${query}`;
  const text = await upstreamText(ctx.fetchImpl, url, {
    headers: { uiVersion: 'A_music_3.6.1', deviceId: '963B7AA0D21511ED807EE5846EC87D20', timestamp: time, sign, channel: '0146921', 'User-Agent': MG_UA },
    timeoutMs: ctx.timeoutMs,
    maxBytes: MAX_SEARCH_BYTES,
    signal: ctx.signal,
  });
  const result = parseJson(text, '蜜糖音乐');
  if (result?.code !== '000000') throw new UpstreamError(`蜜糖音乐搜索失败：${result?.info ?? result?.code ?? '响应异常'}`);
  const songData = result.songResultData ?? {};
  const groups = Array.isArray(songData.resultList) ? songData.resultList : [];
  const list = [];
  const seen = new Set();
  const formatMap = { PQ: '128k', HQ: '320k', SQ: 'flac', ZQ24: 'flac24bit' };
  for (const group of groups) {
    const entries = Array.isArray(group) ? group : [group];
    for (const entry of entries) {
      const song = entry?.data ?? entry;
      if (!song || !song.songId || !song.copyrightId) continue;
      if (seen.has(song.copyrightId)) continue;
      seen.add(song.copyrightId);
      const formats = Array.isArray(song.audioFormats) ? song.audioFormats : [];
      const candidates = [];
      for (const format of formats) {
        const type = formatMap[format?.formatType];
        if (!type) continue;
        candidates.push({ type, size: sizeFormate(format.asize ?? format.isize) });
      }
      const { types, _types } = toTypes(candidates, (item, ts, map) => { ts.push({ type: item.type, size: item.size }); map[item.type] = { size: item.size }; });
      let img = song.img3 || song.img2 || song.img1 || null;
      if (img && !/^https?:\/\//i.test(img)) img = `http://d.musicapp.migu.cn${img.startsWith('/') ? '' : '/'}${img}`;
      list.push({
        singer: formatSingerName(song.singerList),
        name: song.name ?? '',
        albumName: song.album ?? '',
        albumId: song.albumId ?? '',
        songmid: song.songId,
        copyrightId: song.copyrightId,
        source: 'mg',
        interval: formatPlayTime(Number(song.duration) || 0),
        img,
        lrc: null,
        lrcUrl: song.lrcUrl,
        mrcUrl: song.mrcurl,
        trcUrl: song.trcUrl,
        types,
        _types,
        typeUrl: {},
      });
    }
  }
  const total = parseInt(songData.totalCount, 10) || 0;
  return { list, total, allPage: Math.ceil(total / limit), limit };
}

/** 平台曲库搜索；返回落雪结构的结果项（类型与 LX musicSdk 的 handleResult 输出一致）。 */
export async function searchLx(provider, { keyword, page = 1, limit, fetchImpl = globalThis.fetch, timeoutMs = 15000, signal, covers = true } = {}) {
  if (!LX_SEARCH_PROVIDERS.includes(provider)) throw new UpstreamError(`不支持的音乐平台：${provider}`);
  const size = Math.max(1, Math.min(100, Number(limit) || DEFAULT_LIMITS[provider]));
  const pageNo = Math.max(1, Number(page) || 1);
  const ctx = { fetchImpl, timeoutMs, signal, covers };
  const cleanKeyword = String(keyword ?? '').trim();
  if (!cleanKeyword) throw new UpstreamError('请输入搜索关键词');
  switch (provider) {
    case 'kw': return searchKw(cleanKeyword, pageNo, size, ctx);
    case 'kg': return searchKg(cleanKeyword, pageNo, size, ctx);
    case 'tx': return searchTx(cleanKeyword, pageNo, size, ctx);
    case 'wy': return searchWy(cleanKeyword, pageNo, size, ctx);
    case 'mg': return searchMg(cleanKeyword, pageNo, size, ctx);
    default: throw new UpstreamError(`不支持的音乐平台：${provider}`);
  }
}

const PLAYABLE_QUALITY = new Set(['128k', '320k', 'flac', 'flac24bit']);

/** 落雪结果项 → 音影院歌曲条目（raw 保留原字段，供 LX 脚本读取 hash/songmid/copyrightId 等）。 */
export function lxItemToTrack(provider, item, sourceId) {
  if (!item || typeof item !== 'object') return null;
  const title = String(item.name ?? '').trim();
  if (!title) return null;
  const songKey = provider === 'kg' ? item.hash : (provider === 'mg' ? `${item.songmid}:${item.copyrightId ?? ''}` : item.songmid);
  if (songKey === undefined || songKey === null || songKey === '') return null;
  let img = item.img ? String(item.img) : '';
  if (img && !/^https?:\/\//i.test(img)) img = /^\/\//.test(img) ? `https:${img}` : '';
  const raw = sanitizeRaw(item);
  const available = Array.isArray(item.types) ? item.types.map((entry) => entry?.type).filter((type) => PLAYABLE_QUALITY.has(type)) : [];
  return {
    id: `${provider}:${songKey}`.slice(0, 200),
    title: title.slice(0, 300),
    artist: String(item.singer ?? '').slice(0, 300),
    album: String(item.albumName ?? '').slice(0, 300),
    cover: img.slice(0, 2000),
    duration: parseDuration(item.interval ?? ''),
    provider,
    sourceId,
    sourceKind: 'lx',
    raw,
    lxQualitys: available,
  };
}
