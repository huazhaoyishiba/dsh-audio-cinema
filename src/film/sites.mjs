import { createHash } from 'node:crypto';
import * as t0 from './adapters/t0-xml.mjs';
import * as t1 from './adapters/t1-json.mjs';
const MAX_SOURCES = 50;
const MAX_HISTORY = 100;
const MAX_FAVORITES = 300;
const MAX_IMPORT_CHARS = 1024 * 1024;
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


export { MAX_SOURCES, MAX_HISTORY, MAX_FAVORITES, MAX_IMPORT_CHARS, ADAPTERS, typeLabel,
  parseImportContent, coerceState, snapshot, activeSupported, pickCurrent, requireSite };
