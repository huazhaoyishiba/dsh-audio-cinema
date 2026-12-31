// 影视引擎（宿主侧）：站点源管理、CMS 搜索/详情适配、HLS/直链同源代理会话。
// 与音乐引擎完全独立：不共享存储、票据或网络实现，避免两套状态互相覆盖。
import { createHash, randomBytes } from 'node:crypto';
import * as t0 from './adapters/t0-xml.mjs';
import * as t1 from './adapters/t1-json.mjs';
import { fetchCms } from './cms.mjs';
import { rewritePlaylist, isPlaylist } from './m3u8.mjs';
import { FILM_PLAY_PREFIX, FILM_PART_PREFIX } from '../protocol.mjs';

const MAX_SOURCES = 50;
const MAX_HISTORY = 100;
const MAX_FAVORITES = 300;
const MAX_IMPORT_CHARS = 1024 * 1024;
const MAX_SESSIONS = 24;
const MAX_RESOURCES_PER_SESSION = 8192;
const MAX_PLAYLIST_CHARS = 4 * 1024 * 1024;
const SEARCH_CONCURRENCY = 4;
const SEARCH_SITE_TIMEOUT_MS = 8000;
const FILM_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const ADAPTERS = new Map([
  [0, { label: 'T0 XML', module: t0 }],
  [1, { label: 'T1 JSON', module: t1 }],
]);

const TYPE_LABELS = {
  2: 'T4 DRPYJS0', 6: 'T4 DRPYS', 7: 'T3 DRPY', 8: 'T4 CATVOD', 9: 'T3 XBPQ',
  10: 'T3 XYQ', 11: 'T3 APPYSV2', 12: 'T3 PY', 13: 'T3 ALIST',
  14: 'T3 CATOPEN', 15: 'T3 APPGET', 16: 'T3 APPQI', 17: 'T3 APPFOX',
};

function typeLabel(type) {
  const adapter = ADAPTERS.get(type);
  if (adapter) return adapter.label;
  return TYPE_LABELS[type] ?? `T${type} 类型`;
}

function makeSiteId(api, name) {
  return `f${createHash('sha1').update(`${api}|${name}`).digest('hex').slice(0, 12)}`;
}

function emptyState() {
  return { schemaVersion: 1, sources: [], history: [], favorites: [], settings: { scope: 'site', currentSiteId: null } };
}

function cleanString(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

// zyfun（SQLite 备份）里布尔列可能是 0/1、true/false 或字符串。
function flagFalse(value) {
  return value === false || value === 0 || value === '0' || value === 'false';
}

function normalizeImportSite(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('站点配置项不是对象');
  const apiRaw = typeof raw.api === 'string' ? raw.api : (typeof raw.url === 'string' ? raw.url : '');
  const apiText = apiRaw.trim();
  if (!apiText) throw new Error('缺少接口地址 api');
  if (apiText.length > 2000) throw new Error('接口地址过长');
  let parsed;
  try { parsed = new URL(apiText); } catch { throw new Error('接口地址格式无效'); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') throw new Error('接口地址仅支持 http/https');
  const api = parsed.toString();
  const name = (typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : parsed.hostname).slice(0, 60);
  let type = 1;
  if (raw.type !== undefined && raw.type !== null && raw.type !== '') {
    const numeric = Number(raw.type);
    if (!Number.isInteger(numeric) || numeric < 0) throw new Error('type 字段无效');
    type = numeric;
  }
  const supported = ADAPTERS.has(type);
  let ext = '';
  if (typeof raw.ext === 'string') ext = raw.ext.slice(0, 4000);
  else if (raw.ext && typeof raw.ext === 'object') { try { ext = JSON.stringify(raw.ext).slice(0, 4000); } catch { ext = ''; } }
  let playUrl = '';
  const playRaw = typeof raw.playUrl === 'string' ? raw.playUrl.trim() : '';
  if (/^https?:\/\//i.test(playRaw)) { try { playUrl = new URL(playRaw).toString().slice(0, 2000); } catch { playUrl = ''; } }
  else if (/^json:/i.test(playRaw)) {
    // zyfun 的 json: 解析前缀：播放时请求「去掉前缀的地址 + 剧集播放值」，取返回 JSON 的 url。
    const inner = playRaw.slice(5).trim();
    if (/^https?:\/\//i.test(inner)) playUrl = `json:${inner}`.slice(0, 2000);
  }
  const search = !(flagFalse(raw.search) || flagFalse(raw.searchable));
  return {
    id: makeSiteId(api, name), name, api, playUrl, search,
    group: cleanString(raw.group, 40), type, ext,
    categories: cleanString(raw.categories, 500),
    isActive: supported && !flagFalse(raw.isActive), createdAt: Date.now(),
  };
}

/** 解析导入文本：zyfun 备份（{tbl_site:[...]}，含 data / db 包装）、zyfun 风格站点 JSON（单对象 / 数组 / {site:[...]} / {sites:[...]}）或单个站点接口地址。 */
function parseImportContent(text, now) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) throw new Error('导入内容为空');
  if (trimmed.length > MAX_IMPORT_CHARS) throw new Error('导入配置过大（上限 1MB）');
  let list;
  let preferredRawId = null;
  if (!trimmed.includes('\n') && /^https?:\/\/\S+$/i.test(trimmed)) {
    list = [{ api: trimmed }];
  } else {
    let data;
    try { data = JSON.parse(trimmed.replace(/^\uFEFF/, '')); } catch { throw new Error('无法解析导入内容：请粘贴合法的 JSON 配置或站点接口地址'); }
    if (Array.isArray(data)) list = data;
    else if (data && typeof data === 'object') {
      if (data.format === 'audiocinema-film-sites' && typeof data.currentSiteId === 'string') preferredRawId = data.currentSiteId;
      // zyfun 的「完整备份」导出的是各数据表到行数组的映射，站点在 tbl_site。
      const containers = [data, data.data, data.db].filter((item) => item && typeof item === 'object');
      const backup = containers.find((item) => Array.isArray(item.tbl_site));
      if (backup) list = backup.tbl_site;
      else if (Array.isArray(data.site)) list = data.site;
      else if (Array.isArray(data.sites)) list = data.sites;
      else if (Array.isArray(data.data?.site)) list = data.data.site;
      else if (typeof data.api === 'string' || typeof data.url === 'string') list = [data];
      else throw new Error('配置里没有找到站点列表（支持 zyfun 备份的 tbl_site，或 site / sites 数组、单个站点对象）');
    } else throw new Error('配置格式无效');
  }
  if (!list.length) throw new Error('配置里没有站点');
  const sites = [];
  const errors = [];
  let preferredCurrentSiteId = null;
  for (const entry of list.slice(0, MAX_SOURCES * 4)) {
    try {
      const site = normalizeImportSite(entry);
      site.createdAt = now();
      sites.push(site);
      if (preferredRawId && typeof entry?.id === 'string' && entry.id === preferredRawId) preferredCurrentSiteId = site.id;
    } catch (error) {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }
  return { sites, errors, preferredCurrentSiteId };
}

function coerceSite(raw) {
  if (!raw || typeof raw !== 'object') return null;
  try {
    const site = normalizeImportSite(raw);
    const supported = ADAPTERS.has(site.type);
    site.createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : 0;
    site.isActive = supported && raw.isActive === true;
    return site;
  } catch { return null; }
}

function coerceState(raw) {
  const base = emptyState();
  if (!raw || typeof raw !== 'object') return base;
  for (const item of Array.isArray(raw.sources) ? raw.sources : []) {
    const site = coerceSite(item);
    if (site) base.sources.push(site);
    if (base.sources.length >= MAX_SOURCES) break;
  }
  for (const item of Array.isArray(raw.history) ? raw.history : []) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.siteId !== 'string' || typeof item.videoId !== 'string' || typeof item.title !== 'string') continue;
    const id = `${item.siteId}|${item.videoId}`;
    base.history.push({ ...item, id, updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0 });
    if (base.history.length >= MAX_HISTORY) break;
  }
  for (const item of Array.isArray(raw.favorites) ? raw.favorites : []) {
    if (!item || typeof item !== 'object') continue;
    if (typeof item.siteId !== 'string' || typeof item.videoId !== 'string' || typeof item.title !== 'string') continue;
    const id = `${item.siteId}|${item.videoId}`;
    base.favorites.push({ ...item, id, updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : 0 });
    if (base.favorites.length >= MAX_FAVORITES) break;
  }
  const settings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  base.settings.scope = settings.scope === 'all' ? 'all' : 'site';
  base.settings.currentSiteId = typeof settings.currentSiteId === 'string' && base.sources.some((site) => site.id === settings.currentSiteId)
    ? settings.currentSiteId : null;
  return base;
}

function decorateSite(site) {
  const adapter = ADAPTERS.get(site.type);
  const supported = !!adapter;
  return {
    id: site.id, name: site.name, api: site.api, playUrl: site.playUrl, search: site.search,
    group: site.group, type: site.type, ext: site.ext, categories: site.categories,
    isActive: site.isActive && supported, createdAt: site.createdAt,
    supported, adapter: adapter ? adapter.label : typeLabel(site.type),
    unsupportedReason: supported ? '' : `暂不支持 ${typeLabel(site.type)}，目前仅支持 T0 XML 与 T1 JSON`,
  };
}

function snapshot(state) {
  return {
    schemaVersion: 1,
    sources: state.sources.map(decorateSite),
    history: state.history.map((entry) => ({ ...entry })),
    favorites: state.favorites.map((entry) => ({ ...entry })),
    settings: { ...state.settings },
    limits: { maxSources: MAX_SOURCES, maxHistory: MAX_HISTORY, maxFavorites: MAX_FAVORITES },
  };
}

async function mapPool(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

function textResult(status, body, extraHeaders = {}) {
  return { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders }, body };
}

function copyStreamHeaders(upstream) {
  const headers = {};
  for (const name of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
    const value = upstream.headers.get(name);
    if (value) headers[name] = value;
  }
  return { ...headers, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
}

const PLAYLIST_HEADERS = { 'Content-Type': 'application/vnd.apple.mpegurl; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export function createFilmEngine({
  load,
  save,
  fetchImpl = globalThis.fetch,
  timeoutMs = 15000,
  now = Date.now,
  streamTtlMs = 6 * 3600 * 1000,
}) {
  let state = null;
  let tail = Promise.resolve();
  const sessions = new Map();

  async function ready() {
    await tail;
    if (!state) {
      state = coerceState(await load());
      state.settings.currentSiteId = pickCurrent(state, state.settings.currentSiteId);
    }
    return state;
  }

  function mutate(work) {
    const run = tail.then(async () => {
      if (!state) state = coerceState(await load());
      const next = structuredClone(state);
      const info = await work(next);
      next.settings.currentSiteId = pickCurrent(next, next.settings.currentSiteId);
      next.schemaVersion = 1;
      await save(next);
      state = next;
      return { state: snapshot(next), info: typeof info === 'string' ? info : '' };
    });
    tail = run.then(() => {}, () => {});
    return run;
  }

  function activeSupported(stateValue) {
    return stateValue.sources.filter((site) => site.isActive && ADAPTERS.has(site.type));
  }

  function pickCurrent(stateValue, preferred) {
    const candidates = activeSupported(stateValue);
    const found = preferred ? candidates.find((site) => site.id === preferred) : null;
    return (found ?? candidates[0])?.id ?? null;
  }

  function requireSite(stateValue, id) {
    const site = stateValue.sources.find((entry) => entry.id === id);
    if (!site) throw new Error('站点不存在或已移除，请重新选择站点源');
    if (!ADAPTERS.has(site.type)) throw new Error(`该站点类型（${typeLabel(site.type)}）暂不支持`);
    if (!site.isActive) throw new Error(`站点「${site.name}」已停用，请先在「站点源」里启用`);
    return site;
  }

  function adapterOptions(limit) {
    return { fetchImpl, timeoutMs: Math.max(1000, Math.min(timeoutMs, limit)) };
  }

  // ── 站点源与本地数据 ───────────────────────────────────────

  async function dispatch(action) {
    switch (action.type) {
      case 'source.import': {
        let text = action.input.text ?? '';
        if (action.input.url) {
          try {
            const fetched = await fetchCms(action.input.url, { fetchImpl, timeoutMs: Math.min(timeoutMs, 10000), maxChars: MAX_IMPORT_CHARS });
            text = fetched.text;
          } catch (error) {
            throw new Error(`无法获取配置：${error instanceof Error ? error.message : String(error)}`);
          }
        }
        const parsed = parseImportContent(text, now);
        if (!parsed.sites.length) throw new Error(`没有可导入的站点：${parsed.errors[0] ?? '配置为空'}`);
        const skippedErrors = [...parsed.errors];
        return mutate((next) => {
          let added = 0;
          let updated = 0;
          let unsupported = 0;
          let overflow = 0;
          for (const candidate of parsed.sites) {
            const index = next.sources.findIndex((site) => site.id === candidate.id);
            if (index >= 0) {
              const old = next.sources[index];
              next.sources[index] = { ...candidate, createdAt: old.createdAt || candidate.createdAt, isActive: old.isActive && candidate.isActive };
              updated++;
            } else {
              if (next.sources.length >= MAX_SOURCES) { overflow++; continue; }
              next.sources.push({ ...candidate });
              added++;
            }
            if (!ADAPTERS.has(candidate.type)) unsupported++;
          }
          const preferred = parsed.preferredCurrentSiteId
            && next.sources.some((site) => site.id === parsed.preferredCurrentSiteId && site.isActive && ADAPTERS.has(site.type))
            ? parsed.preferredCurrentSiteId : next.settings.currentSiteId;
          next.settings.currentSiteId = pickCurrent(next, preferred);
          const parts = [`已导入 ${added} 个新站点`, `更新 ${updated} 个已有站点`];
          if (unsupported) parts.push(`${unsupported} 个类型暂不支持，已停用`);
          if (skippedErrors.length) parts.push(`跳过 ${skippedErrors.length} 个无效项（${skippedErrors[0].slice(0, 40)}）`);
          if (overflow) parts.push(`${overflow} 个超出数量上限（最多 ${MAX_SOURCES} 个）`);
          return parts.join('，');
        });
      }
      case 'source.remove':
        return mutate((next) => {
          const index = next.sources.findIndex((site) => site.id === action.id);
          if (index < 0) throw new Error('站点不存在或已移除');
          const [removed] = next.sources.splice(index, 1);
          if (next.settings.currentSiteId === action.id || next.settings.currentSiteId === undefined) {
            next.settings.currentSiteId = pickCurrent(next, null);
          }
          return `已移除站点「${removed.name}」`;
        });
      case 'source.toggle':
        return mutate((next) => {
          const site = next.sources.find((entry) => entry.id === action.id);
          if (!site) throw new Error('站点不存在或已移除');
          const enabled = typeof action.enabled === 'boolean' ? action.enabled : !site.isActive;
          if (enabled && !ADAPTERS.has(site.type)) throw new Error(`该站点类型（${typeLabel(site.type)}）暂不支持，无法启用`);
          site.isActive = enabled;
          if (enabled && !next.settings.currentSiteId) next.settings.currentSiteId = site.id;
          return enabled ? `已启用「${site.name}」` : `已停用「${site.name}」`;
        });
      case 'history.add':
        return mutate((next) => {
          const item = action.item;
          const id = `${item.siteId}|${item.videoId}`;
          next.history = [{ ...item, id, updatedAt: now() }, ...next.history.filter((entry) => entry.id !== id)].slice(0, MAX_HISTORY);
          return '';
        });
      case 'history.remove':
        return mutate((next) => {
          const before = next.history.length;
          next.history = next.history.filter((entry) => entry.id !== action.id);
          return before === next.history.length ? '' : '已移除观看记录';
        });
      case 'history.clear':
        return mutate((next) => { next.history = []; return '已清空观看历史'; });
      case 'favorite.toggle':
        return mutate((next) => {
          const item = action.item;
          const id = `${item.siteId}|${item.videoId}`;
          const exists = next.favorites.some((entry) => entry.id === id);
          if (exists) {
            next.favorites = next.favorites.filter((entry) => entry.id !== id);
            return '已取消收藏';
          }
          next.favorites = [{ ...item, id, updatedAt: now() }, ...next.favorites.filter((entry) => entry.id !== id)].slice(0, MAX_FAVORITES);
          return '已收藏';
        });
      case 'favorite.remove':
        return mutate((next) => {
          const id = `${action.siteId}|${action.videoId}`;
          next.favorites = next.favorites.filter((entry) => entry.id !== id);
          return '已取消收藏';
        });
      case 'settings.update':
        return mutate((next) => {
          if (action.settings.scope) next.settings.scope = action.settings.scope;
          if (action.settings.currentSiteId !== undefined) {
            const wanted = action.settings.currentSiteId;
            if (wanted) requireSite(next, wanted);
            next.settings.currentSiteId = wanted;
          }
          return '';
        });
      default:
        throw new Error('不支持的影视操作');
    }
  }

  // ── 搜索与详情 ─────────────────────────────────────────────

  async function search(input) {
    const current = await ready();
    let targets;
    if (input.scope === 'all') {
      targets = current.sources.filter((site) => site.isActive && ADAPTERS.has(site.type) && site.search !== false);
      if (!targets.length) throw new Error('还没有启用且支持搜索的站点源，请先到「站点源」添加并启用');
    } else {
      const wanted = input.siteId || current.settings.currentSiteId;
      const site = wanted ? current.sources.find((entry) => entry.id === wanted) : activeSupported(current)[0];
      if (!site) throw new Error('还没有可用的站点源，请先到「站点源」添加接口地址或导入配置');
      if (!ADAPTERS.has(site.type)) throw new Error(`该站点类型（${typeLabel(site.type)}）暂不支持搜索`);
      if (!site.isActive) throw new Error(`站点「${site.name}」已停用，请先在「站点源」里启用`);
      if (site.search === false) throw new Error(`站点「${site.name}」的配置未开启搜索`);
      targets = [site];
    }
    const started = now();
    const groups = await mapPool(targets, SEARCH_CONCURRENCY, async (site) => {
      const base = { siteId: site.id, siteName: site.name, type: site.type, adapter: typeLabel(site.type), page: input.page };
      try {
        const adapter = ADAPTERS.get(site.type).module;
        const result = await adapter.searchSite(site, input.keyword, input.page, adapterOptions(SEARCH_SITE_TIMEOUT_MS));
        return {
          ...base, ok: true, page: result.page, hasMore: !!result.hasMore, total: result.total ?? result.items.length,
          items: result.items.map((item) => ({ ...item, siteId: site.id, siteName: site.name })),
        };
      } catch (error) {
        return { ...base, ok: false, hasMore: false, total: 0, items: [], error: (error instanceof Error ? error.message : String(error)).slice(0, 200) };
      }
    });
    return {
      keyword: input.keyword, scope: input.scope, page: input.page, groups,
      total: groups.reduce((sum, group) => sum + group.items.length, 0),
      tookMs: Math.max(0, now() - started),
    };
  }

  async function detail(input) {
    const current = await ready();
    const site = requireSite(current, input.siteId);
    const adapter = ADAPTERS.get(site.type).module;
    const result = await adapter.detailSite(site, input.videoId, adapterOptions(15000));
    return {
      siteId: site.id, siteName: site.name, type: site.type, adapter: typeLabel(site.type),
      id: result.id, name: result.name, poster: result.poster, year: result.year,
      category: result.category, remarks: result.remarks, summary: result.summary,
      lines: result.lines,
    };
  }

  /** 分类浏览用：优先指定/当前站点，否则取第一个启用且受支持的站点。 */
  function browseSiteFor(current, siteId) {
    const wanted = siteId || current.settings?.currentSiteId;
    let site = wanted ? current.sources.find((entry) => entry.id === wanted) : null;
    if (!site) site = current.sources.find((entry) => entry.isActive && ADAPTERS.has(entry.type)) || null;
    if (!site) throw new Error('还没有可用的站点源，请先添加支持 T0 XML 或 T1 JSON 的站点');
    if (!ADAPTERS.has(site.type)) throw new Error(`该站点类型（${typeLabel(site.type)}）暂不支持分类浏览`);
    if (!site.isActive) throw new Error(`站点「${site.name}」已停用，请先在「站点源」里启用`);
    return site;
  }

  /** 与 zyfun 的 formatCategories 一致：站点配置里的 categories 是「要排除的分类名」列表（逗号分隔，[] 内逗号不拆）。 */
  function parseCategoryExcludes(text) {
    const result = [];
    let buffer = '';
    let depth = 0;
    for (const ch of String(text ?? '')) {
      if (ch === '[') {
        depth += 1;
        if (depth === 1) { if (buffer.trim()) result.push(buffer.trim()); buffer = ''; continue; }
      }
      if (ch === ']') {
        depth -= 1;
        if (depth === 0) { if (buffer.trim()) result.push(buffer.trim()); buffer = ''; continue; }
      }
      if (depth === 0 && (ch === ',' || ch === '，')) {
        if (buffer.trim()) result.push(buffer.trim());
        buffer = '';
        continue;
      }
      buffer += ch;
    }
    if (buffer.trim()) result.push(buffer.trim());
    return [...new Set(result)];
  }

  /** 影视首页：当前站点取分类 + 第一页最近更新；当前站点不可用时自动尝试其它启用站点。 */
  async function home() {
    const current = await ready();
    const ordered = [];
    const wanted = current.settings?.currentSiteId;
    if (wanted) {
      const first = current.sources.find((entry) => entry.id === wanted && entry.isActive && ADAPTERS.has(entry.type));
      if (first) ordered.push(first);
    }
    for (const entry of current.sources) {
      if (entry.isActive && ADAPTERS.has(entry.type) && !ordered.includes(entry)) ordered.push(entry);
    }
    if (!ordered.length) throw new Error('还没有可用的站点源，请先添加支持 T0 XML 或 T1 JSON 的站点');
    let lastError = null;
    for (const site of ordered.slice(0, 3)) {
      try {
        const adapter = ADAPTERS.get(site.type).module;
        const { categories, firstPage } = await adapter.homeSite(site, adapterOptions(15000));
        const excludes = new Set(parseCategoryExcludes(site.categories || ''));
        const seenIds = new Set();
        const cats = [];
        for (const entry of (Array.isArray(categories) ? categories : [])) {
          if (!entry || entry.id === undefined || entry.id === '' || !entry.name) continue;
          const id = String(entry.id);
          if (excludes.has(String(entry.name).trim()) || seenIds.has(id)) continue;
          seenIds.add(id);
          cats.push(entry);
          if (cats.length >= 80) break;
        }
        return {
          siteId: site.id, siteName: site.name, adapter: typeLabel(site.type),
          categories: cats,
          page: firstPage.page ?? 1, hasMore: !!firstPage.hasMore,
          total: firstPage.total ?? firstPage.items.length, items: Array.isArray(firstPage.items) ? firstPage.items : [],
        };
      } catch (error) { lastError = error; }
    }
    throw lastError || new Error('影视首页数据加载失败');
  }

  /** 影视分类浏览 / 分页：指定站点 + 分类 + 页码取列表。 */
  async function browse(input = {}) {
    const current = await ready();
    const site = browseSiteFor(current, input.siteId);
    const adapter = ADAPTERS.get(site.type).module;
    const page = Math.max(1, Number(input.page) || 1);
    const categoryId = typeof input.categoryId === 'string' ? input.categoryId.trim().slice(0, 64) : '';
    const result = await adapter.browseSite(site, { categoryId, page }, adapterOptions(15000));
    return {
      siteId: site.id, siteName: site.name, adapter: typeLabel(site.type), categoryId,
      page: result.page ?? page, hasMore: !!result.hasMore,
      total: result.total ?? result.items.length, items: Array.isArray(result.items) ? result.items : [],
    };
  }

  // ── 播放会话与同源代理 ─────────────────────────────────────

  async function fetchMedia(url, { headers = {}, range, signal, timeoutMs: mediaTimeout = 20000 } = {}) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, mediaTimeout);
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const requestHeaders = { 'User-Agent': FILM_UA, Accept: '*/*', ...(range ? { Range: range } : {}), ...headers };
      return await fetchImpl(url, { method: 'GET', headers: requestHeaders, redirect: 'follow', signal: controller.signal });
    } catch (error) {
      if (timedOut) throw new Error('请求视频资源超时');
      if (signal?.aborted) throw new Error('请求已取消');
      throw new Error(error instanceof Error && error.message ? error.message : '网络请求失败');
    } finally {
      clearTimeout(timer);
    }
  }

  /** 从播放页 HTML/JSON 文本里找可播放的媒体地址：m3u8 优先，其次常见直链扩展名。 */
  function sniffMediaCandidates(text, baseUrl) {
    const source = String(text ?? '')
      .replace(/\\u002[fF]/g, '/')
      .replace(/\\\//g, '/')
      .replace(/&amp;/g, '&');
    const candidates = [];
    const add = (raw) => {
      const candidate = String(raw ?? '').trim().replace(/[),;}]+$/, '');
      if (!candidate) return;
      let absolute;
      try { absolute = new URL(candidate, baseUrl).toString(); } catch { return; }
      if (!/^https?:\/\//i.test(absolute) || candidates.includes(absolute)) return;
      candidates.push(absolute);
    };
    for (const match of source.matchAll(/https?:\/\/[^\s"'<>\\]+/gi)) {
      if (/\.m3u8(?:\?|$)/i.test(match[0])) add(match[0]);
    }
    for (const match of source.matchAll(/["']([^"'\s<>\\]+\.m3u8(?:\?[^"'\s<>\\]*)?)["']/gi)) add(match[1]);
    for (const match of source.matchAll(/https?:\/\/[^\s"'<>\\]+/gi)) {
      if (/\.(mp4|m4v|webm|mov)(?:\?|$)/i.test(match[0])) add(match[0]);
    }
    return candidates;
  }

  async function detectMedia(url) {
    let path = '';
    try { path = new URL(url).pathname.toLowerCase(); } catch { throw new Error('视频地址格式无效'); }
    if (path.includes('.m3u8')) return { url, kind: 'hls' };
    if (/\.(mp4|m4v|webm|mkv|mov|ts|flv|avi|ogv|mp3|m4a|aac)$/.test(path)) return { url, kind: 'direct' };
    let response;
    try {
      response = await fetchMedia(url, { headers: { Range: 'bytes=0-1023' }, timeoutMs: Math.min(timeoutMs, 8000) });
    } catch (error) {
      throw new Error(`无法访问视频地址：${error.message}`);
    }
    try {
      if (!response.ok) throw new Error(`视频地址返回 HTTP ${response.status}`);
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      let finalUrl = url;
      try { finalUrl = response.url || url; } catch { /* 保持入参地址 */ }
      let finalPath = '';
      try { finalPath = new URL(finalUrl).pathname.toLowerCase(); } catch { /* 保持空 */ }
      if (contentType.includes('mpegurl') || finalPath.endsWith('.m3u8')) return { url: finalUrl, kind: 'hls' };
      // 返回网页 / JSON 说明这不是媒体直链：不少站点的「yun」线路给的是播放页，页面里内嵌了 index.m3u8。
      // 先在页面里嗅探候选地址并校验播放列表真的可用；找不到再明确报暂不支持，绝不把 HTML 当视频喂给播放器。
      if (contentType.includes('text/html') || contentType.includes('application/xhtml') || contentType.includes('application/json')) {
        let text = '';
        try { text = await response.text(); } catch { /* 读不到正文按无候选处理 */ }
        if (text.length > 512 * 1024) text = text.slice(0, 512 * 1024);
        for (const candidate of sniffMediaCandidates(text, finalUrl)) {
          if (/\.m3u8(?:\?|$)/i.test(candidate)) {
            let playlist;
            try { playlist = await fetchMedia(candidate, { timeoutMs: Math.min(timeoutMs, 8000) }); }
            catch { continue; }
            if (!playlist.ok) { await playlist.body?.cancel().catch(() => {}); continue; }
            let body = '';
            try { body = await playlist.text(); } catch { /* 视为不可用候选 */ }
            if (body.includes('#EXTM3U')) return { url: candidate, kind: 'hls' };
            continue;
          }
          return { url: candidate, kind: 'direct' };
        }
        throw new Error('该线路返回的是网页而非视频流，需要播放解析器嗅探，当前暂不支持；请换用直链或 HLS 线路');
      }
      return { url: finalUrl, kind: 'direct' };
    } finally {
      await response.body?.cancel().catch(() => {});
    }
  }

  function pruneSessions() {
    const cutoff = now();
    for (const [id, session] of sessions) if (session.expiresAt <= cutoff) sessions.delete(id);
    while (sessions.size >= MAX_SESSIONS) {
      const oldest = sessions.keys().next().value;
      sessions.delete(oldest);
    }
  }

  function getSession(id) {
    const session = sessions.get(id);
    if (!session) return null;
    if (session.expiresAt <= now()) { sessions.delete(id); return null; }
    return session;
  }

  // 先完成整份清单的登记，再替换旧版本。不同清晰度和音轨可能共享分片。
  function servePlaylist(session, text, baseUrl, manifestUrl) {
    const pending = new Map();
    const tokens = new Set();
    let overflow = false;
    const rewritten = rewritePlaylist(text, baseUrl, (url, { playlist }) => {
      const key = `${playlist ? 'p' : 'r'}|${url}`;
      let token = session.urlToToken.get(key) || pending.get(key)?.token;
      if (!token) {
        if (pending.size >= MAX_RESOURCES_PER_SESSION) { overflow = true; return null; }
        token = randomBytes(9).toString('base64url');
        pending.set(key, { token, url, playlist, key });
      }
      tokens.add(token);
      return `${FILM_PART_PREFIX}${session.id}/${token}`;
    });
    // 只保留主清单仍能到达的子清单，避免直播地址轮换后长期占用配额。
    const retained = new Set();
    const manifests = new Map();
    const reachable = new Set([session.mediaUrl]);
    for (const url of reachable) {
      const entries = url === manifestUrl ? tokens : session.manifests.get(url);
      if (!entries) continue;
      manifests.set(url, entries);
      for (const token of entries) {
        retained.add(token);
        const entry = session.resources.get(token);
        if (entry?.playlist) reachable.add(entry.url);
      }
    }
    if (!reachable.has(manifestUrl)) return textResult(404, '子播放列表已更新，请刷新播放列表');
    if (overflow || retained.size > MAX_RESOURCES_PER_SESSION) {
      return textResult(502, '播放列表资源数量超过上限，请切换线路');
    }
    for (const resource of pending.values()) {
      session.resources.set(resource.token, resource);
      session.urlToToken.set(resource.key, resource.token);
    }
    session.manifests = manifests;
    // 直播窗口滚动时保留最近的旧分片，直到需要回收空间。
    if (session.resources.size > MAX_RESOURCES_PER_SESSION) {
      for (const [token, entry] of session.resources) {
        if (retained.has(token)) continue;
        session.resources.delete(token);
        session.urlToToken.delete(entry.key);
        if (session.resources.size <= MAX_RESOURCES_PER_SESSION) break;
      }
    }
    return { status: 200, headers: PLAYLIST_HEADERS, body: rewritten };
  }

  /** 按 zyfun 的播放约定把剧集播放值转成真实地址：直链原样返回，json: 前缀走接口取 url，其余与 playUrl 拼接后交给嗅探判断。 */
  async function resolveEpisodeUrl(site, rawUrl) {
    const value = String(rawUrl ?? '').trim();
    if (!value) throw new Error('该剧集没有可播放的地址');
    if (/^https?:\/\//i.test(value)) return value;
    const playUrl = site.playUrl || '';
    if (/^json:/i.test(playUrl)) {
      const target = playUrl.slice(5).trim() + value;
      if (!/^https?:\/\//i.test(target)) throw new Error('播放解析地址无效');
      let payload;
      try {
        const fetched = await fetchCms(target, { fetchImpl, timeoutMs: Math.min(timeoutMs, 10000), maxChars: 512 * 1024 });
        payload = JSON.parse(String(fetched.text ?? '').replace(/^\uFEFF/, '').trim());
      } catch (error) {
        throw new Error(`解析播放地址失败：${error instanceof Error ? error.message : String(error)}`);
      }
      const candidate = payload?.url ?? payload?.data?.url ?? payload?.data?.data?.url;
      if (typeof candidate !== 'string' || !/^https?:\/\//i.test(candidate)) throw new Error('播放解析接口没有返回可用的视频地址');
      return candidate;
    }
    if (/^https?:\/\//i.test(playUrl)) return playUrl + value;
    throw new Error('该剧集地址需要播放解析器转换，但站点未配置 playUrl，当前暂不支持');
  }

  async function play(input) {
    const current = await ready();
    const site = requireSite(current, input.siteId);
    const info = await detail({ siteId: input.siteId, videoId: input.videoId });
    const line = info.lines[input.lineIndex];
    if (!line) throw new Error('播放线路不存在，请重新选择剧集');
    const episode = line.episodes[input.episodeIndex];
    if (!episode) throw new Error('该集不存在，请重新选择剧集');
    const sourceUrl = await resolveEpisodeUrl(site, episode.url);
    const { url: mediaUrl, kind } = await detectMedia(sourceUrl);
    pruneSessions();
    const id = randomBytes(24).toString('base64url');
    sessions.set(id, {
      id, siteId: info.siteId, videoId: info.videoId, mediaUrl, kind,
      createdAt: now(), expiresAt: now() + streamTtlMs,
      resources: new Map(), urlToToken: new Map(), manifests: new Map(),
    });
    return {
      sessionId: id,
      url: `${FILM_PLAY_PREFIX}${id}/${kind === 'hls' ? 'master.m3u8' : 'media'}`,
      kind, title: info.name, episodeName: episode.name, lineName: line.name, episodeIndex: input.episodeIndex,
    };
  }

  async function servePlay(session, { range, signal }) {
    if (session.kind === 'direct') {
      let upstream;
      try { upstream = await fetchMedia(session.mediaUrl, { range, signal }); }
      catch (error) { return textResult(502, `视频加载失败：${error.message}`); }
      if (!upstream.ok) {
        const status = upstream.status;
        const contentRange = upstream.headers.get('content-range');
        await upstream.body?.cancel().catch(() => {});
        const outStatus = status === 404 ? 404 : status === 416 ? 416 : 502;
        return textResult(outStatus, `视频地址请求失败（HTTP ${status}）`, contentRange ? { 'Content-Range': contentRange } : {});
      }
      return { status: upstream.status, headers: copyStreamHeaders(upstream), body: upstream.body };
    }
    let upstream;
    try { upstream = await fetchMedia(session.mediaUrl, { signal, timeoutMs: 15000 }); }
    catch (error) { return textResult(502, `播放列表加载失败：${error.message}`); }
    if (!upstream.ok) {
      const status = upstream.status;
      await upstream.body?.cancel().catch(() => {});
      return textResult(status === 404 ? 404 : 502, `播放列表请求失败（HTTP ${status}）`);
    }
    let text;
    try { text = await upstream.text(); } catch { return textResult(502, '播放列表读取失败'); }
    if (text.length > MAX_PLAYLIST_CHARS) return textResult(502, '播放列表过大');
    if (!isPlaylist(text)) return textResult(502, '播放地址返回的不是有效的 HLS 播放列表');
    const finalUrl = upstream.url || session.mediaUrl;
    return servePlaylist(session, text, finalUrl, session.mediaUrl);
  }

  async function servePart(session, resource, { range, signal }) {
    if (resource.playlist) {
      let upstream;
      try { upstream = await fetchMedia(resource.url, { signal, timeoutMs: 15000 }); }
      catch (error) { return textResult(502, `子播放列表加载失败：${error.message}`); }
      if (!upstream.ok) {
        const status = upstream.status;
        await upstream.body?.cancel().catch(() => {});
        return textResult(status === 404 ? 404 : 502, `子播放列表请求失败（HTTP ${status}）`);
      }
      let text;
      try { text = await upstream.text(); } catch { return textResult(502, '子播放列表读取失败'); }
      if (text.length > MAX_PLAYLIST_CHARS) return textResult(502, '子播放列表过大');
      if (!isPlaylist(text)) return textResult(502, '子播放列表内容无效');
      const finalUrl = upstream.url || resource.url;
      return servePlaylist(session, text, finalUrl, resource.url);
    }
    let upstream;
    try { upstream = await fetchMedia(resource.url, { range, signal }); }
    catch (error) { return textResult(502, `视频分片加载失败：${error.message}`); }
    if (!upstream.ok) {
      const status = upstream.status;
      const contentRange = upstream.headers.get('content-range');
      await upstream.body?.cancel().catch(() => {});
      const outStatus = status === 404 ? 404 : status === 416 ? 416 : 502;
      return textResult(outStatus, `视频分片请求失败（HTTP ${status}）`, contentRange ? { 'Content-Range': contentRange } : {});
    }
    return { status: upstream.status, headers: copyStreamHeaders(upstream), body: upstream.body };
  }

  /** 同源代理入口：pathname 以 FILM_PLAY_PREFIX / FILM_PART_PREFIX 开头。 */
  async function serve(pathname, { range, signal } = {}) {
    let rest = '';
    let isPlay = false;
    if (pathname.startsWith(FILM_PLAY_PREFIX)) { rest = pathname.slice(FILM_PLAY_PREFIX.length); isPlay = true; }
    else if (pathname.startsWith(FILM_PART_PREFIX)) { rest = pathname.slice(FILM_PART_PREFIX.length); }
    else return textResult(404, '资源不存在');
    const [rawId = '', token = ''] = rest.split('/');
    if (!/^[A-Za-z0-9_-]{32,64}$/.test(rawId)) return textResult(404, '播放会话不存在或已过期');
    const session = getSession(rawId);
    if (!session) return textResult(404, '播放会话不存在或已过期，请重新播放');
    if (isPlay) return servePlay(session, { range, signal });
    const resource = session.resources.get(token);
    if (!resource) return textResult(404, '视频分片地址已失效，请重新播放');
    return servePart(session, resource, { range, signal });
  }

  /** 导出全部站点配置（含暂时停用/不支持的站点），可直接通过「导入站点」恢复。 */
  async function exportSites() {
    const current = await ready();
    if (!current.sources.length) throw new Error('还没有可导出的影视站点');
    return {
      format: 'audiocinema-film-sites',
      version: 1,
      exportedAt: new Date(now()).toISOString(),
      currentSiteId: current.settings.currentSiteId ?? null,
      sites: current.sources.map((site) => ({
        id: site.id, name: site.name, api: site.api, playUrl: site.playUrl, search: site.search,
        group: site.group, type: site.type, ext: site.ext, categories: site.categories,
        isActive: site.isActive,
      })),
    };
  }

  return {
    async ensure() { await ready(); },
    async state() { return snapshot(await ready()); },
    exportSites,
    dispatch, search, detail, home, browse, play, serve,
    sessionCount: () => sessions.size,
  };
}
