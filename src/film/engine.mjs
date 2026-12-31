// 影视引擎（宿主侧）：站点源管理、CMS 搜索/详情适配、HLS/直链同源代理会话。
// 与音乐引擎完全独立：不共享存储、票据或网络实现，避免两套状态互相覆盖。
import { fetchCms } from './cms.mjs';
import { createMediaProxy } from './media-proxy.mjs';
import { MAX_SOURCES, MAX_HISTORY, MAX_FAVORITES, MAX_IMPORT_CHARS, ADAPTERS, typeLabel,
  parseImportContent, coerceState, snapshot, activeSupported, pickCurrent, requireSite } from './sites.mjs';

const SEARCH_CONCURRENCY = 4;
const SEARCH_SITE_TIMEOUT_MS = 8000;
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
  const media = createMediaProxy({ fetchImpl, timeoutMs, now, streamTtlMs });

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

  async function play(input) {
    const current = await ready();
    const site = requireSite(current, input.siteId);
    const info = await detail({ siteId: input.siteId, videoId: input.videoId });
    return media.open(site, info, input.lineIndex, input.episodeIndex);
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
    dispatch, search, detail, home, browse, play, serve: media.serve,
    sessionCount: media.sessionCount,
  };
}
