// Host 与浏览器共用的 RPC 描述与校验器。此文件必须保持无 import、纯 ESM。
export const PACKAGE_ID = 'dsh-audio-cinema';
export const NAMESPACE = 'cinema';
export const STREAM_PREFIX = '/audio-cinema/stream/';
export const MAX_MUSIC_SOURCES = 100;
export const MAX_CONFIG_BYTES = 512 * 1024;
export const MAX_BACKUP_BYTES = 4 * 1024 * 1024;
export const QUALITYS = ['128k', '320k', 'flac', 'flac24bit'];
export const PLAY_MODES = ['list', 'single', 'shuffle'];
export const FILM_PLAY_PREFIX = '/audio-cinema/film/play/';
export const FILM_PART_PREFIX = '/audio-cinema/film/part/';
export const FILM_SCOPES = ['site', 'all'];

const clip = (value, max) => value.slice(0, max);

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function object(value, name) {
  if (!isObject(value)) throw new TypeError(`${name}格式无效`);
  return value;
}

function text(value, name, min, max) {
  if (typeof value !== 'string') throw new TypeError(`${name}无效`);
  const trimmed = value.trim();
  if (trimmed.length < min || value.length > max) throw new TypeError(`${name}无效`);
  return trimmed;
}

function optionalText(value, name, max) {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.length > max) throw new TypeError(`${name}无效`);
  return value;
}

function int(value, name, min, max, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new TypeError(`${name}无效`);
  return value;
}

function httpUrl(value, name, max) {
  if (typeof value !== 'string' || value.length > max) throw new TypeError(`${name}无效`);
  let url;
  try { url = new URL(value); } catch { throw new TypeError(`${name}无效`); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new TypeError(`${name}仅支持 http/https`);
  return value;
}

/** 归一化并校验一首歌曲；raw 是音源原始字段的受控副本，用于后续解析播放地址。 */
export function parseTrack(value) {
  object(value, '歌曲');
  const track = {
    id: text(value.id, '歌曲编号', 1, 200),
    title: text(value.title, '歌曲名称', 1, 300),
    artist: optionalText(value.artist, '歌手', 300),
    album: optionalText(value.album, '专辑', 300),
    cover: '',
    duration: 0,
    provider: optionalText(value.provider, '平台', 64),
    sourceId: optionalText(value.sourceId, '音源编号', 64),
    raw: {},
  };
  if (value.sourceKind === 'lx' || value.sourceKind === 'config') track.sourceKind = value.sourceKind;
  if (typeof value.cover === 'string' && /^https?:\/\//i.test(value.cover) && value.cover.length <= 2000) track.cover = value.cover;
  const duration = Number(value.duration);
  if (Number.isFinite(duration) && duration > 0 && duration < 24 * 3600) track.duration = Math.round(duration);
  if (isObject(value.raw)) {
    let size = 0;
    try { size = JSON.stringify(value.raw).length; } catch { throw new TypeError('歌曲附加信息无效'); }
    if (size > 12000) throw new TypeError('歌曲附加信息过大');
    track.raw = value.raw;
  }
  return track;
}

export function parseAction(value) {
  object(value, '操作');
  switch (value.type) {
    case 'source.import': {
      const input = object(value.input, '导入参数');
      const hasUrl = typeof input.url === 'string' && input.url.trim().length > 0;
      const hasText = typeof input.text === 'string' && input.text.trim().length > 0;
      if (!hasUrl && !hasText) throw new TypeError('请提供音源配置内容或地址');
      if (hasUrl) return { type: 'source.import', input: { url: httpUrl(input.url.trim(), '音源地址', 4096) } };
      const body = input.text.trim();
      if (body.length > MAX_BACKUP_BYTES) throw new TypeError('导入内容过大（上限 4 MB）');
      return { type: 'source.import', input: { text: body } };
    }
    case 'source.remove':
      return { type: 'source.remove', id: text(value.id, '音源编号', 1, 64) };
    case 'source.setActive':
      return { type: 'source.setActive', id: text(value.id, '音源编号', 1, 64) };
    case 'settings.update': {
      const settings = object(value.settings, '设置');
      const out = {};
      if (settings.quality !== undefined) {
        if (!QUALITYS.includes(settings.quality)) throw new TypeError('音质无效');
        out.quality = settings.quality;
      }
      if (settings.volume !== undefined) {
        if (typeof settings.volume !== 'number' || !Number.isFinite(settings.volume) || settings.volume < 0 || settings.volume > 1) throw new TypeError('音量无效');
        out.volume = Math.round(settings.volume * 100) / 100;
      }
      if (settings.playMode !== undefined) {
        if (!PLAY_MODES.includes(settings.playMode)) throw new TypeError('播放模式无效');
        out.playMode = settings.playMode;
      }
      if (Object.keys(out).length === 0) throw new TypeError('设置内容为空');
      return { type: 'settings.update', settings: out };
    }
    case 'favorite.toggle':
      return { type: 'favorite.toggle', track: parseTrack(value.track) };
    case 'history.add':
      return { type: 'history.add', track: parseTrack(value.track) };
    case 'track.cover': {
      const track = parseTrack(value.track);
      if (!track.cover) throw new TypeError('封面地址无效');
      return { type: 'track.cover', track };
    }
    case 'history.clear':
      return { type: 'history.clear' };
    default:
      throw new TypeError('未知操作');
  }
}

export function parseSearchInput(value) {
  object(value, '搜索参数');
  const out = {
    keyword: text(value.keyword, '搜索关键词', 1, 200),
    page: int(value.page, '页码', 1, 1000, 1),
    limit: int(value.limit, '每页数量', 1, 50, 30),
  };
  if (value.sourceId !== undefined && value.sourceId !== null && value.sourceId !== '') out.sourceId = text(value.sourceId, '音源编号', 1, 64);
  if (value.provider !== undefined && value.provider !== null && value.provider !== '') out.provider = text(value.provider, '平台', 1, 64);
  return out;
}

export function parseSearchResult(value) {
  object(value, '搜索结果');
  if (!Array.isArray(value.tracks) || value.tracks.length > 100) throw new TypeError('搜索结果无效');
  return {
    tracks: value.tracks.map(parseTrack),
    page: int(value.page, '页码', 1, 1000, 1),
    hasMore: value.hasMore === true,
    keyword: optionalText(value.keyword, '关键词', 200),
    sourceId: optionalText(value.sourceId, '音源编号', 64),
    provider: optionalText(value.provider, '平台', 64),
  };
}

function playlistId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,19}$/.test(value)) throw new TypeError('歌单或分类编号无效');
  return value;
}

export function parsePlaylistInput(value) {
  object(value, '歌单参数');
  const out = { id: playlistId(value.id), page: int(value.page, '页码', 1, 1000, 1) };
  if (value.provider !== undefined && value.provider !== null && value.provider !== '') {
    if (typeof value.provider !== 'string' || !/^[a-z0-9_-]{1,16}$/i.test(value.provider)) throw new TypeError('平台编号无效');
    out.provider = value.provider;
  }
  return out;
}

function parsePlaylistList(value) {
  if (!Array.isArray(value) || value.length > 100) throw new TypeError('歌单列表无效');
  return value.map((item) => ({
    id: playlistId(item.id), name: text(item.name, '歌单名称', 1, 200),
    creator: optionalText(item.creator, '创建者', 100), cover: filmLink(item.cover, '歌单封面'),
    total: int(item.total, '歌曲数', 0, Number.MAX_SAFE_INTEGER, 0),
    plays: int(item.plays, '播放量', 0, Number.MAX_SAFE_INTEGER, 0),
  }));
}

function parsePlaylistPage(value) {
  object(value, '歌单分页');
  return {
    items: parsePlaylistList(value.items),
    page: int(value.page, '页码', 1, 1000, 1),
    hasMore: value.hasMore === true,
    total: int(value.total, '歌单总数', 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

/** 平台能力声明：分类编号、排序语义与文案由宿主适配模块提供并经快照传给界面。 */
export function parsePlatformCapabilities(value) {
  if (!Array.isArray(value) || value.length > 20) throw new TypeError('平台能力声明无效');
  return value.map((item) => {
    object(item, '平台能力');
    if (typeof item.id !== 'string' || !/^[a-z0-9_-]{1,16}$/i.test(item.id)) throw new TypeError('平台编号无效');
    const out = { id: item.id, playlists: null };
    if (item.playlists !== undefined && item.playlists !== null) {
      object(item.playlists, '歌单能力');
      const rawGroups = Array.isArray(item.playlists.groups) ? item.playlists.groups : [];
      if (rawGroups.length > 30) throw new TypeError('歌单分类过多');
      const groups = rawGroups.map((group) => {
        object(group, '歌单分类');
        if (!Array.isArray(group.tags) || group.tags.length > 200) throw new TypeError('歌单分类标签无效');
        return {
          label: text(group.label, '分类名称', 1, 40),
          tags: group.tags.map((tag) => {
            object(tag, '分类标签');
            return { id: playlistId(tag.id), name: text(tag.name, '标签名称', 1, 40) };
          }),
        };
      });
      const rawSorts = Array.isArray(item.playlists.sorts) ? item.playlists.sorts : [];
      if (rawSorts.length > 10) throw new TypeError('歌单排序能力过多');
      const sorts = rawSorts.map((sort) => {
        object(sort, '排序能力');
        return {
          id: text(sort.id, '排序编号', 1, 20),
          label: text(sort.label, '排序名称', 1, 20),
          basis: text(sort.basis, '排序依据', 1, 20),
          orderText: optionalText(sort.orderText, '排序说明', 60),
          title: optionalText(sort.title, '排序提示', 200),
        };
      });
      out.playlists = {
        pageSize: int(item.playlists.pageSize, '每页数量', 1, 200, 80),
        defaultSort: optionalText(item.playlists.defaultSort, '默认排序', 20) || (sorts[0]?.id || ''),
        groups,
        sorts,
      };
    }
    return out;
  });
}

export function parseResolveInput(value) {
  object(value, '播放参数');
  const out = { track: parseTrack(value.track) };
  if (value.refresh === true) out.refresh = true;
  if (value.sourceId !== undefined && value.sourceId !== null && value.sourceId !== '') out.sourceId = text(value.sourceId, '音源编号', 1, 64);
  if (value.quality !== undefined && value.quality !== null && value.quality !== '') {
    if (!QUALITYS.includes(value.quality)) throw new TypeError('音质无效');
    out.quality = value.quality;
  }
  return out;
}

export function parseResolveResult(value) {
  object(value, '播放地址');
  if (typeof value.url !== 'string' || !value.url.startsWith(STREAM_PREFIX) || value.url.length > 4096) throw new TypeError('播放地址无效');
  const result = { url: value.url, quality: optionalText(value.quality, '音质', 16), proxied: value.proxied === true };
  if (value.provider) result.provider = optionalText(value.provider, '播放平台', 64);
  if (value.cached === true) result.cached = true;
  return result;
}

export function parseLyricInput(value) {
  return parseResolveInput(value);
}

export function parseLyricResult(value) {
  object(value, '歌词');
  const out = { lyric: null };
  if (typeof value.lyric === 'string') out.lyric = value.lyric.slice(0, 200000);
  if (typeof value.cover === 'string' && /^https?:\/\//i.test(value.cover) && value.cover.length <= 2000) out.cover = value.cover;
  if (typeof value.error === 'string' && value.error) out.error = value.error.slice(0, 300);
  return out;
}

export function parseSnapshot(value) {
  object(value, '音源数据');
  if (value.schemaVersion !== 1) throw new TypeError('音源数据版本无效');
  if (!Array.isArray(value.sources) || value.sources.length > MAX_MUSIC_SOURCES) throw new TypeError('音源列表无效');
  if (!Array.isArray(value.favorites) || value.favorites.length > 500) throw new TypeError('收藏列表无效');
  if (!Array.isArray(value.history) || value.history.length > 200) throw new TypeError('历史记录无效');
  object(value.settings, '设置');
  for (const source of value.sources) {
    object(source, '音源');
    if (typeof source.id !== 'string' || typeof source.name !== 'string' || !Array.isArray(source.qualitys) || !Array.isArray(source.providers)) throw new TypeError('音源信息无效');
  }
  return { ...value, platforms: parsePlatformCapabilities(value.platforms === undefined ? [] : value.platforms) };
}

// ── 影视模块校验器 ─────────────────────────────────────────────

function filmLink(value, name, max = 2000) {
  if (value === undefined || value === null || value === '') return '';
  try { return httpUrl(value, name, max); } catch { return ''; }
}

export function parseFilmImportInput(value) {
  object(value, '导入参数');
  const out = {};
  if (value.url !== undefined && value.url !== null && value.url !== '') {
    const raw = text(value.url, '配置地址', 1, 2000);
    let url;
    try { url = new URL(raw); } catch { throw new TypeError('配置地址无效'); }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new TypeError('配置地址仅支持 http/https');
    out.url = url.toString();
  }
  if (value.text !== undefined && value.text !== null) {
    if (typeof value.text !== 'string') throw new TypeError('配置内容无效');
    if (value.text.length > 1024 * 1024) throw new TypeError('配置内容过大（上限 1MB）');
    out.text = value.text;
  }
  if (!out.url && !out.text?.trim()) throw new TypeError('请提供配置地址或配置内容');
  return out;
}

export function parseFilmHistoryItem(value) {
  object(value, '观看记录');
  const seconds = (raw) => (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.min(raw, 86400) : 0);
  return {
    siteId: text(value.siteId, '站点 ID', 1, 120),
    siteName: optionalText(value.siteName, '站点名称', 120).slice(0, 120),
    videoId: text(value.videoId, '影片 ID', 1, 120),
    title: text(value.title, '影片名称', 1, 200),
    poster: filmLink(value.poster, '海报地址', 2000),
    year: optionalText(value.year, '年份', 20).slice(0, 20),
    category: optionalText(value.category, '分类', 60).slice(0, 60),
    lineIndex: int(value.lineIndex, '线路序号', 0, 10000, 0),
    episodeIndex: int(value.episodeIndex, '集数序号', 0, 100000, 0),
    lineName: optionalText(value.lineName, '线路名称', 80).slice(0, 80),
    episodeName: optionalText(value.episodeName, '剧集名称', 120).slice(0, 120),
    progress: seconds(value.progress),
    duration: seconds(value.duration),
  };
}

export function parseFilmFavoriteItem(value) {
  object(value, '收藏影片');
  return {
    siteId: text(value.siteId, '站点 ID', 1, 120),
    siteName: optionalText(value.siteName, '站点名称', 120).slice(0, 120),
    videoId: text(value.videoId, '影片 ID', 1, 120),
    title: text(value.title, '影片名称', 1, 200),
    poster: filmLink(value.poster, '海报地址', 2000),
    year: optionalText(value.year, '年份', 20).slice(0, 20),
    category: optionalText(value.category, '分类', 60).slice(0, 60),
  };
}

export function parseFilmAction(value) {
  object(value, '影视操作');
  const type = text(value.type, '操作类型', 1, 40);
  switch (type) {
    case 'source.import':
      return { type, input: parseFilmImportInput(value.input) };
    case 'source.remove':
      return { type, id: text(value.id, '站点 ID', 1, 120) };
    case 'source.toggle': {
      if (value.enabled !== undefined && typeof value.enabled !== 'boolean') throw new TypeError('启用状态无效');
      return { type, id: text(value.id, '站点 ID', 1, 120), ...(value.enabled !== undefined ? { enabled: value.enabled } : {}) };
    }
    case 'history.add':
      return { type, item: parseFilmHistoryItem(value.item) };
    case 'history.remove':
      return { type, id: text(value.id, '记录 ID', 1, 260) };
    case 'history.clear':
      return { type };
    case 'favorite.toggle':
      return { type, item: parseFilmFavoriteItem(value.item) };
    case 'favorite.remove':
      return { type, siteId: text(value.siteId, '站点 ID', 1, 120), videoId: text(value.videoId, '影片 ID', 1, 120) };
    case 'settings.update': {
      object(value.settings, '影视设置');
      const settings = {};
      if (value.settings.scope !== undefined) {
        if (!FILM_SCOPES.includes(value.settings.scope)) throw new TypeError('搜索范围设置无效');
        settings.scope = value.settings.scope;
      }
      if (value.settings.currentSiteId !== undefined) {
        if (value.settings.currentSiteId !== null && typeof value.settings.currentSiteId !== 'string') throw new TypeError('当前站点无效');
        settings.currentSiteId = value.settings.currentSiteId ? value.settings.currentSiteId.slice(0, 120) : null;
      }
      return { type, settings };
    }
    default:
      throw new TypeError('不支持的影视操作');
  }
}

export function parseFilmSearchInput(value) {
  object(value, '影视搜索');
  if (value.scope !== undefined && !FILM_SCOPES.includes(value.scope)) throw new TypeError('搜索范围无效');
  const out = {
    keyword: text(value.keyword, '搜索关键词', 1, 100),
    scope: value.scope ?? 'site',
    page: int(value.page, '页码', 1, 1000, 1),
  };
  // 注意：wire 只接受 JSON 安全值，可选字段缺省时不能带上 undefined 键。
  const siteId = optionalText(value.siteId, '站点 ID', 120).slice(0, 120);
  if (siteId) out.siteId = siteId;
  return out;
}

export function parseFilmDetailInput(value) {
  object(value, '影片详情参数');
  return { siteId: text(value.siteId, '站点 ID', 1, 120), videoId: text(value.videoId, '影片 ID', 1, 120) };
}

export function parseFilmPlayInput(value) {
  object(value, '播放参数');
  const lineIndex = int(value.lineIndex, '线路序号', 0, 10000, undefined);
  const episodeIndex = int(value.episodeIndex, '集数序号', 0, 100000, undefined);
  if (lineIndex === undefined || episodeIndex === undefined) throw new TypeError('线路或集数序号无效');
  return {
    siteId: text(value.siteId, '站点 ID', 1, 120),
    videoId: text(value.videoId, '影片 ID', 1, 120),
    lineIndex,
    episodeIndex,
  };
}

export function parseFilmSnapshot(value) {
  object(value, '影视数据');
  if (value.schemaVersion !== 1) throw new TypeError('影视数据版本无效');
  for (const key of ['sources', 'history', 'favorites']) {
    if (!Array.isArray(value[key])) throw new TypeError('影视数据格式无效');
  }
  object(value.settings, '影视设置');
  return value;
}

export function parseFilmActionResult(value) {
  object(value, '影视操作结果');
  parseFilmSnapshot(value.state);
  return { state: value.state, info: typeof value.info === 'string' ? value.info.slice(0, 300) : '' };
}

export function parseSourceExport(value) {
  object(value, '音源导出');
  if (value.format !== 'audiocinema-music-backup' || value.version !== 1) throw new TypeError('音源导出格式无效');
  if (!Array.isArray(value.sources) || value.sources.length > MAX_MUSIC_SOURCES) throw new TypeError('音源导出列表无效');
  return value;
}

export function parseFilmSitesExport(value) {
  object(value, '影视站点导出');
  if (value.format !== 'audiocinema-film-sites' || value.version !== 1) throw new TypeError('影视站点导出格式无效');
  if (!Array.isArray(value.sites) || value.sites.length > 100) throw new TypeError('影视站点导出列表无效');
  return value;
}

export function parseFilmSearchResult(value) {
  object(value, '影视搜索结果');
  if (!Array.isArray(value.groups) || value.groups.length > 200) throw new TypeError('影视搜索结果格式无效');
  return value;
}

export function parseFilmBrowseInput(value) {
  object(value ?? {}, '影视浏览参数');
  const out = { page: int(value.page, '页码', 1, 1000, 1) };
  const siteId = optionalText(value.siteId, '站点 ID', 120).slice(0, 120);
  if (siteId) out.siteId = siteId;
  const categoryId = optionalText(value.categoryId, '分类 ID', 64).slice(0, 64);
  if (categoryId) out.categoryId = categoryId;
  return out;
}

export function parseFilmBrowseResult(value) {
  object(value, '影视浏览结果');
  if (!Array.isArray(value.items)) throw new TypeError('影视浏览结果格式无效');
  return value;
}

export function parseFilmHomeResult(value) {
  object(value, '影视首页数据');
  if (!Array.isArray(value.items) || !Array.isArray(value.categories)) throw new TypeError('影视首页数据格式无效');
  return value;
}

export function parseFilmDetailResult(value) {
  object(value, '影片详情');
  if (!Array.isArray(value.lines)) throw new TypeError('影片详情格式无效');
  return value;
}

export function parseFilmPlayResult(value) {
  object(value, '影视播放地址');
  if (typeof value.url !== 'string' || !value.url.startsWith(FILM_PLAY_PREFIX) || value.url.length > 4096) throw new TypeError('影视播放地址无效');
  if (value.kind !== 'hls' && value.kind !== 'direct') throw new TypeError('影视播放类型无效');
  return value;
}

const codec = (name, parse) => {
  const schema = { parse };
  // 兼容旧版直接读取 schema 与新版惰性 create() 的两种 codec 形态。
  return { mode: 'strict', typeSymbol: `${PACKAGE_ID}#${name}`, schema, create: () => schema };
};

const METHODS = [
  { method: 'state', parameters: [], result: ['state:result', parseSnapshot] },
  { method: 'action', parameters: [['input', parseAction]], result: ['action:result', parseSnapshot] },
  { method: 'search', parameters: [['input', parseSearchInput]], result: ['search:result', parseSearchResult] },
  { method: 'playlists', parameters: [['input', parsePlaylistInput]], result: ['playlists:result', parsePlaylistPage] },
  { method: 'playlistTracks', parameters: [['input', parsePlaylistInput]], result: ['playlistTracks:result', parseSearchResult] },
  { method: 'resolve', parameters: [['input', parseResolveInput]], result: ['resolve:result', parseResolveResult] },
  { method: 'lyric', parameters: [['input', parseLyricInput]], result: ['lyric:result', parseLyricResult] },
  { method: 'exportSources', parameters: [], result: ['exportSources:result', parseSourceExport] },
  { method: 'filmState', parameters: [], result: ['filmState:result', parseFilmSnapshot] },
  { method: 'filmAction', parameters: [['input', parseFilmAction]], result: ['filmAction:result', parseFilmActionResult] },
  { method: 'filmExportSites', parameters: [], result: ['filmExportSites:result', parseFilmSitesExport] },
  { method: 'filmSearch', parameters: [['input', parseFilmSearchInput]], result: ['filmSearch:result', parseFilmSearchResult] },
  { method: 'filmHome', parameters: [], result: ['filmHome:result', parseFilmHomeResult] },
  { method: 'filmBrowse', parameters: [['input', parseFilmBrowseInput]], result: ['filmBrowse:result', parseFilmBrowseResult] },
  { method: 'filmDetail', parameters: [['input', parseFilmDetailInput]], result: ['filmDetail:result', parseFilmDetailResult] },
  { method: 'filmPlay', parameters: [['input', parseFilmPlayInput]], result: ['filmPlay:result', parseFilmPlayResult] },
];

export const INVOCATIONS = METHODS.map(({ method, parameters, result }) => ({
  id: `${PACKAGE_ID}#${NAMESPACE}/${method}`,
  service: NAMESPACE, namespace: NAMESPACE, method,
  invocation: { kind: 'direct' },
  parameters: parameters.map(([name, parse]) => ({ name, wire: 'input', source: 'json', codec: codec(`${method}:${name}`, parse) })),
  result: codec(result[0], result[1]),
}));
